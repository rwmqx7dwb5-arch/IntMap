"""Isolated stdin/stdout protocol for a single Atlas program request."""
import base64
import contextlib
import datetime
import decimal
import io
import json
import math
import re
import sys
from pathlib import Path

WORK = Path("/work")
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}")
EXTENSIONS = Path("/opt/intmap/extensions")
# Leave room for base64, columns, provenance, and the worker's response envelope.
SQL_FILE_MAX = 5 * 1024 * 1024


def checked_name(name):
    if not isinstance(name, str) or not NAME.fullmatch(name):
        raise ValueError("Invalid file name")
    return name


def json_value(value):
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if type(value) is int and abs(value) > (2**53 - 1):
        return str(value)
    if isinstance(value, dict):
        return {key: json_value(val) for key, val in value.items()}
    if isinstance(value, (list, tuple)):
        return [json_value(item) for item in value]
    if isinstance(value, (decimal.Decimal, datetime.date, datetime.time)):
        return str(value)
    if isinstance(value, bytes):
        return {"encoding": "base64", "content": base64.b64encode(value).decode("ascii")}
    return value


def rows(value):
    if isinstance(value, dict):
        if value.get("type") == "FeatureCollection":
            return [item.get("properties") or {} for item in value["features"]]
        if isinstance(value.get("result"), list):
            return value["result"]
    return value


def run_python(req, directory, inputs, filenames):
    values = {"INPUTS": inputs, "FILES": filenames, "rows": lambda index: rows(inputs[index])}
    stream = io.StringIO()
    with contextlib.redirect_stdout(stream):
        exec(compile(req["code"], "<atlas>", "exec"), values)
    if "result" not in values and not req.get("outputs"):
        raise ValueError("Assign a value to result or declare an output file")
    return {"result": values.get("result"), "stdout": stream.getvalue()}


def position_widths(geometry):
    if not isinstance(geometry, dict):
        return set()
    if geometry.get("type") == "GeometryCollection":
        children = geometry.get("geometries")
        return set().union(*(position_widths(child) for child in children)) if isinstance(children, list) else set()
    widths = set()
    pending = [geometry.get("coordinates")]
    while pending:
        coordinates = pending.pop()
        if not isinstance(coordinates, list) or not coordinates:
            continue
        if all(type(value) in (int, float) for value in coordinates):
            widths.add(len(coordinates))
        else:
            pending.extend(coordinates)
    return widths


def load_spatial_input(connection, index, value, directory):
    if not isinstance(value, dict) or value.get("type") != "FeatureCollection":
        return None
    intmap = value.get("intmap")
    dataset = intmap.get("dataset") if isinstance(intmap, dict) else None
    dataset = dataset if isinstance(dataset, dict) else {}
    table = f"input_{index}_geo"
    path = directory / f"{table}.ndjson"
    with path.open("w", encoding="utf-8") as stream:
        for row, feature in enumerate(value["features"]):
            geometry = feature.get("geometry")
            widths = position_widths(geometry)
            input_dimension = feature.get("coordinateLayout", dataset.get("coordinateLayout"))
            keeps_ordinates = len(widths) <= 1 and widths <= {2, 3} and input_dimension not in ("XYM", "XYZM")
            stream.write(json.dumps({
                "row_index": row, "feature_id": feature.get("id"), "properties": feature.get("properties"),
                "raw_geometry": geometry, "keeps_ordinates": keeps_ordinates,
            }) + "\n")
    connection.execute(f"""
        CREATE TABLE {table} AS
        WITH parsed AS (
            SELECT *, CASE WHEN keeps_ordinates THEN TRY(ST_GeomFromGeoJSON(raw_geometry)) END AS decoded
            FROM read_json(?, format = 'newline_delimited', columns = {{
                row_index: 'BIGINT', feature_id: 'JSON', properties: 'JSON',
                raw_geometry: 'JSON', keeps_ordinates: 'BOOLEAN'
            }})
        ), checked AS (
            SELECT *, TRY(ST_IsValid(decoded)) IS TRUE AS valid FROM parsed
        )
        SELECT row_index, feature_id, properties, raw_geometry,
            CASE WHEN valid THEN decoded END AS geometry,
            CASE WHEN raw_geometry IS NULL THEN 'missing'
                 WHEN NOT keeps_ordinates THEN 'unsupported_dimensions'
                 WHEN NOT valid THEN 'invalid'
                 ELSE 'available' END AS geometry_status
        FROM checked
    """, [str(path)])
    coordinate_reference = dataset.get("crs") or value.get("crs") or "EPSG:4326"
    coverage = dict(connection.execute(f"SELECT geometry_status, count(*) FROM {table} GROUP BY geometry_status").fetchall())
    return {"table": table, "crs": coordinate_reference, "sourceCrs": dataset.get("sourceCrs"), "coverage": coverage,
            "time": dataset.get("time"), "fields": dataset.get("fieldStatements", dataset.get("fields")),
            "provenance": dataset.get("provenance"), "model": "planar"}


def sql_batches(result, names):
    written = 0
    while batch := result.fetchmany(1024):
        for row in batch:
            value = json_value(dict(zip(names, row)))
            line = (json.dumps(value, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8")
            written += len(line)
            if written > SQL_FILE_MAX:
                raise ValueError("SQL output exceeded the transfer envelope. Partition the query with a stable key.")
            yield value, line


def spatial_rows(result, names, output):
    if output is None:
        return [value for value, _ in sql_batches(result, names)]
    with output.open("wb") as stream:
        count = 0
        for _, line in sql_batches(result, names):
            stream.write(line)
            count += 1
    return {"file": output.name, "format": "ndjson", "rows": count}


def run_sql(req, directory, inputs, filenames):
    import duckdb

    spatial = req["engine"] == "duckdb-spatial"
    connection = duckdb.connect(config={
        "autoinstall_known_extensions": "false", "autoload_known_extensions": "false",
        "allow_community_extensions": "false", "allow_unsigned_extensions": "false",
        "threads": "2", "memory_limit": "384 MiB", "temp_directory": str(directory),
        **({"extension_directories": [str(EXTENSIONS)]} if spatial else {}),
    })
    try:
        spatial_inputs = []
        if spatial:
            connection.execute("LOAD spatial")
        for i, data in enumerate(inputs):
            data_rows = rows(data)
            if spatial:
                observation = load_spatial_input(connection, i, data, directory)
                if observation:
                    spatial_inputs.append(observation)
                    if not any(data_rows):
                        connection.execute(f"CREATE TABLE input_{i} (row_index BIGINT)")
                        connection.execute(f"INSERT INTO input_{i} SELECT row_index FROM input_{i}_geo")
                        continue
            path = str(directory / f"input_{i}.json")
            with open(path, "w", encoding="utf-8") as stream:
                json.dump(data_rows, stream)
            connection.read_json(path, format="array").create(f"input_{i}")
        readers = {".json": connection.read_json, ".csv": connection.read_csv, ".parquet": connection.read_parquet}
        for i, (name, path) in enumerate(filenames.items()):
            read = readers.get(Path(name).suffix.lower())
            if read is None:
                raise ValueError("Use JSON, CSV or Parquet for a DuckDB input file")
            read(str(path)).create(f"file_{i}")
        connection.execute("SET enable_external_access = false")
        connection.execute("SET lock_configuration = true")
        statements = connection.extract_statements(req["code"])
        if len(statements) != 1 or statements[0].type != duckdb.StatementType.SELECT:
            raise ValueError("Provide one SELECT query (a WITH clause is allowed)")
        result = connection.execute(req["code"])
        columns = [{"name": name, "type": str(datatype)} for name, datatype, *_ in result.description]
        names = [column["name"] for column in columns]
        if len(set(names)) != len(names):
            raise ValueError("Give each selected column a unique name")
        output = None
        if spatial and req.get("outputs"):
            if len(req["outputs"]) != 1 or not (name := checked_name(req["outputs"][0])).endswith(".ndjson"):
                raise ValueError("Declare one .ndjson output file for a spatial SELECT")
            output = directory / name
        rows_out = spatial_rows(result, names, output) if spatial else [dict(zip(names, row)) for row in result.fetchall()]
        return {"result": rows_out, "columns": columns, "fileTables": list(filenames),
                **({"spatialInputs": spatial_inputs} if spatial else {})}
    finally:
        connection.close()


def execute(req, directory=WORK):
    runner = {"python": run_python, "duckdb": run_sql, "duckdb-spatial": run_sql}.get(req.get("engine"))
    if runner is None:
        raise ValueError("Unknown program engine")
    filenames = {}
    folder = directory / "files"
    folder.mkdir()
    for entry in req.get("files", []):
        name = checked_name(entry["name"])
        if name in filenames:
            raise ValueError("Duplicate input file name")
        path = folder / name
        encoding = entry.get("encoding", "utf8")
        if encoding == "base64":
            path.write_bytes(base64.b64decode(entry["content"], validate=True))
        elif encoding == "utf8":
            path.write_text(entry["content"], encoding="utf-8")
        else:
            raise ValueError("Use utf8 or base64 for file content")
        filenames[name] = path
    result = runner(req, directory, req.get("inputs", []), filenames)
    files = []
    for name in req.get("outputs", []):
        path = directory / checked_name(name)
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Output file {name!r} is missing")
        files.append({"name": name, "encoding": "base64", "content": base64.b64encode(path.read_bytes()).decode("ascii")})
    metrics = {"python": sys.version.split()[0]}
    if req["engine"] in ("duckdb", "duckdb-spatial"):
        import duckdb
        metrics["duckdb"] = duckdb.__version__
    if sys.platform.startswith("linux"):
        import resource
        usage = resource.getrusage(resource.RUSAGE_SELF)
        metrics.update(cpuMs=(usage.ru_utime + usage.ru_stime) * 1000, rssBytes=usage.ru_maxrss * 1024)
    return json_value({**result, "files": files, "programResources": metrics})


if __name__ == "__main__":
    try:
        result = execute(json.load(sys.stdin))
        print(json.dumps({"ok": True, "result": result}, ensure_ascii=True, allow_nan=False))
    except Exception as error:
        print(json.dumps({"ok": False, "message": str(error)}, ensure_ascii=True))
