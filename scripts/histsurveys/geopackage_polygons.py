"""Read a pinned first-level survey directly from its GeoPackage."""
import json
import sqlite3
import sys
from pathlib import Path

from pyproj import Transformer
from shapely import from_wkb, make_valid, orient_polygons, transform
from shapely.geometry import MultiPolygon, mapping


def geometry(blob):
    if blob[:2] != b"GP":
        raise ValueError("Not a GeoPackage geometry")
    envelope = (blob[3] >> 1) & 7
    return from_wkb(blob[8 + (0, 32, 48, 48, 64)[envelope]:])


def polygon_parts(shape):
    if shape.geom_type == "Polygon":
        yield shape
    elif hasattr(shape, "geoms"):
        for part in shape.geoms:
            yield from polygon_parts(part)


def read_polygons(path, table, id_column, label_column):
    # These identifiers describe the pinned upstream table, never user input.
    if not all(value.isascii() and value.replace("_", "").isalnum()
               for value in (table, id_column, label_column)):
        raise ValueError("Invalid GeoPackage table or column")
    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        column, crs = db.execute(
            "SELECT column_name, srs_id FROM gpkg_geometry_columns WHERE table_name = ?",
            (table,),
        ).fetchone()
        if column != "geom":
            raise ValueError(f"Unexpected geometry column in {table}: {column}")
        rows = db.execute(
            f'SELECT "{id_column}", "{label_column}", geom FROM "{table}" ORDER BY "{id_column}"'
        ).fetchall()
    for ident, label, raw in rows:
        shape = geometry(raw)
        if not shape.is_valid:
            repaired = MultiPolygon(list(polygon_parts(make_valid(shape))))
            if repaired.is_empty or not repaired.is_valid or abs(repaired.area - shape.area) >= 1:
                raise ValueError(f"Polygon repair changes area in {table}: {ident}")
            shape = repaired
        yield ident, label, shape, crs


def coordinates(shape, crs):
    to_wgs84 = Transformer.from_crs(crs, 4326, always_xy=True).transform
    multi = MultiPolygon(list(polygon_parts(orient_polygons(shape))))
    return mapping(transform(multi, to_wgs84, interleaved=False))["coordinates"]


if __name__ == "__main__":
    path, table, identity, label = sys.argv[1:]
    rows = [
        {"id": str(ident), "name": name, "coords": coordinates(shape, crs)}
        for ident, name, shape, crs in read_polygons(Path(path), table, identity, label)
    ]
    print(json.dumps(rows, allow_nan=False, ensure_ascii=True, separators=(",", ":")))
