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


def run_sql(req, directory, inputs, filenames):
    import duckdb

    connection = duckdb.connect(config={
        "autoinstall_known_extensions": "false", "autoload_known_extensions": "false",
        "allow_community_extensions": "false", "allow_unsigned_extensions": "false",
        "threads": "2", "memory_limit": "384 MiB", "temp_directory": str(directory),
    })
    try:
        for i, data in enumerate(inputs):
            path = str(directory / f"input_{i}.json")
            with open(path, "w", encoding="utf-8") as stream:
                json.dump(rows(data), stream)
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
        return {"result": [dict(zip(names, row)) for row in result.fetchall()],
                "columns": columns, "fileTables": list(filenames)}
    finally:
        connection.close()


def execute(req, directory=WORK):
    runner = {"python": run_python, "duckdb": run_sql}.get(req.get("engine"))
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
    if req["engine"] == "duckdb":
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
