"""Compare GeoArrow column projection and FlatGeobuf window reads on the same points.

Optional wheels: pyarrow, geoarrow-pyarrow, pyogrio. No external data or server.
"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
from struct import pack
from tempfile import TemporaryDirectory
from threading import Thread
from time import perf_counter

import geoarrow.pyarrow as ga
import pyarrow as pa
import pyogrio


class MeasuredFile(BytesIO):
    bytes_read = 0

    def read(self, size=-1):
        body = super().read(size)
        self.bytes_read += len(body)
        return body


def arrow_projection(body, indices):
    source = MeasuredFile(body)
    options = pa.ipc.IpcReadOptions(included_fields=indices)
    start = perf_counter()
    table = pa.ipc.open_file(source, options=options).read_all()
    return table, {"bytes": source.bytes_read, "ms": round((perf_counter() - start) * 1000, 2)}


def range_handler(files, reads):
    class RangeHandler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def send_file(self, write):
            body = files.get(self.path)
            if body is None:
                self.send_error(404)
                return
            match = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
            first, last = 0, len(body) - 1
            if match:
                first = int(match[1])
                last = min(last, int(match[2] or last))
                if first > last:
                    self.send_error(416)
                    return
            self.send_response(206 if match else 200)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(last - first + 1))
            if match:
                self.send_header("Content-Range", f"bytes {first}-{last}/{len(body)}")
            self.end_headers()
            if write:
                body_slice = body[first : last + 1]
                reads[self.path] = reads.get(self.path, 0) + len(body_slice)
                self.wfile.write(body_slice)

        def do_HEAD(self):
            self.send_file(False)

        def do_GET(self):
            self.send_file(True)

    return RangeHandler


def main():
    coords = [(-155 + (i % 32) * 10, 35 + (i // 32) / 10000) for i in range(8192)]
    ids = [str(9007199254740992 + i) for i in range(len(coords))]
    wkb = [pack("<BIdd", 1, 1, x, y) for x, y in coords]
    native = ga.as_geoarrow(ga.with_crs(ga.array(wkb), "OGC:CRS84"))
    table = pa.table({"id": ids, "geometry": native})
    encoded = pa.BufferOutputStream()
    with pa.ipc.new_file(encoded, table.schema) as writer:
        writer.write_table(table)
    arrow = encoded.getvalue().to_pybytes()
    projected, attr = arrow_projection(arrow, [0])
    full, full_metrics = arrow_projection(arrow, [0, 1])
    assert projected["id"].to_pylist() == ids and projected.column_names == ["id"]
    geometry = full["geometry"].combine_chunks()
    assert geometry.type == native.type
    assert list(zip(geometry.storage.field("x").to_pylist(), geometry.storage.field("y").to_pylist())) == coords
    measured = ga.as_geoarrow(ga.with_crs(ga.array(["POINT ZM (139 35 40 1.5)"]), "OGC:CRS84"))
    with pa.ipc.new_file(encoded := pa.BufferOutputStream(), pa.schema([("shape", measured.type)])) as writer:
        writer.write_table(pa.table({"shape": measured}))
    restored = pa.ipc.open_file(encoded.getvalue()).read_all()["shape"].combine_chunks()
    assert restored.type == measured.type and restored.storage.to_pylist() == [{"x": 139., "y": 35., "z": 40., "m": 1.5}]

    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "points.fgb"
        pyogrio.write_arrow(pa.table({"id": ids, "geometry": wkb}), path, driver="FlatGeobuf",
                            geometry_name="geometry", geometry_type="Point", crs="EPSG:4326")
        body = path.read_bytes()
    reads = {}
    handler = range_handler({"/full.fgb": body, "/window.fgb": body}, reads)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever)
        thread.start()
        results = {}
        try:
            for kind in ("full", "window"):
                url = f"http://127.0.0.1:{server.server_port}/{kind}.fgb"
                bbox = (-155.1, 34.9, -154.9, 36) if kind == "window" else None
                start = perf_counter()
                meta, selected = pyogrio.read_arrow(f"/vsicurl/{url}", bbox=bbox, columns=["id"])
                elapsed = (perf_counter() - start) * 1000
                original_ids = ids[::32] if bbox else ids
                geometry_column = meta["geometry_name"] or "wkb_geometry"
                rows = {row["id"]: row[geometry_column] for row in selected.to_pylist()}
                assert rows == {identifier: wkb[int(identifier) - int(ids[0])] for identifier in original_ids}
                results[kind] = {"rows": len(rows), "bytes": reads[f"/{kind}.fgb"], "ms": round(elapsed, 2)}
        finally:
            server.shutdown()
            thread.join()
    print(json.dumps({"features": len(ids), "geoarrow": {"fileBytes": len(arrow), "attributes": attr,
        "full": full_metrics}, "flatgeobuf": {"fileBytes": len(body), **results}}, indent=2))


if __name__ == "__main__":
    main()
