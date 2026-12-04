"""Extract the verified county polygons from the two pinned histmaps R datasets."""

import json
import sys
from pathlib import Path

import rdata
from pyproj import Transformer
from shapely import make_valid, orient_polygons, transform
from shapely.geometry import MultiPolygon, Polygon, mapping


def polygon_parts(geometry):
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygon_parts(part)


source_dir = Path(sys.argv[1])
shapes = rdata.read_rda(source_dir / "geom_sp.rda")["geom_sp"]
metadata = rdata.read_rda(source_dir / "geom_meta.rda")["geom_meta"]
shapes = shapes[shapes.type_id == "county"]
metadata = metadata[metadata.type_id == "county"][["geom_id", "ref_code", "name.x"]]
joined = shapes.merge(metadata, on=["geom_id", "ref_code"], validate="one_to_one")
if len(joined) != len(shapes) or len(joined) != len(metadata):
    raise ValueError("histmaps county polygons and metadata do not join completely")

to_wgs84 = Transformer.from_crs(3006, 4326, always_xy=True).transform
units = []
for row in joined.to_dict("records"):
    polygons = MultiPolygon([Polygon(p[0], p[1:]) for p in row["geometry"]])
    # A few source rings touch or cross themselves. Keep the polygonal pieces
    # of the exact repair and fail if it changes measurable county area.
    fixed = MultiPolygon(list(polygon_parts(make_valid(polygons))))
    if not fixed.is_valid or fixed.is_empty or abs(fixed.area - polygons.area) > 1000:
        raise ValueError(f"invalid county polygon {row['geom_id']}")
    shape = orient_polygons(transform(fixed, to_wgs84, interleaved=False))
    units.append({
        "id": str(int(row["geom_id"])),
        "code": row["ref_code"],
        "name": row["name.x"],
        "start": int(row["start"]),
        "end": int(row["end"]),
        "coords": mapping(shape)["coordinates"],
    })

print(json.dumps(units, ensure_ascii=True, allow_nan=False, separators=(",", ":")))
