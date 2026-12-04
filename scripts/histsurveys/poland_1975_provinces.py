"""Extract the regional faces from the pinned, geographically registered map."""
import json
import math
import sys
from pathlib import Path
from xml.etree import ElementTree

from shapely import make_valid, transform, union_all
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import polygonize
from svg.path import Close, CubicBezier, Line, Move, parse_path

SVG = "{http://www.w3.org/2000/svg}"
EDITION = Path(__file__).with_name("poland-1975-province-review.json")


def rings(path):
    points = []
    for segment in parse_path(path):
        if isinstance(segment, Move):
            if points:
                raise ValueError("Unclosed subpath in a regional outline")
            points = [segment.end]
        elif isinstance(segment, Close):
            if len(points) >= 3:
                yield [(point.real, point.imag) for point in points]
            points = []
        elif isinstance(segment, Line):
            points.append(segment.end)
        elif isinstance(segment, CubicBezier):
            # The control polygon bounds the length of a cubic curve.
            length = abs(segment.control1 - segment.start) + abs(segment.control2 - segment.control1) + abs(segment.end - segment.control2)
            steps = max(1, math.ceil(length / 1.5))
            points.extend(segment.point(index / steps) for index in range(1, steps + 1))
        else:
            raise ValueError(f"Unexpected map path segment {type(segment).__name__}")
    if points:
        raise ValueError("Unclosed regional outline")


def fill(path):
    loops = [(make_valid(poly), 1 if poly.exterior.is_ccw else -1)
             for poly in map(Polygon, rings(path)) if poly.area > 0.08]
    if len(loops) == 1:
        return union_all(list(polygon_parts(loops[0][0])))
    edges = union_all([part.boundary for region, _ in loops for part in polygon_parts(region)])
    faces = polygonize(edges.geoms if hasattr(edges, "geoms") else [edges])
    kept = []
    for face in faces:
        sample = face.representative_point()
        if sum(winding for region, winding in loops if region.covers(sample)):
            kept.append(face)
    if not kept:
        raise ValueError("An archived region failed polygonisation")
    return union_all(kept)


def polygon_parts(geometry):
    if geometry.geom_type == "Polygon":
        yield orient(geometry)
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygon_parts(part)


def rows(svg):
    review = json.loads(EDITION.read_text(encoding="utf-8"))
    tree = ElementTree.parse(svg).getroot()
    width, height = int(tree.get("width")), int(tree.get("height"))
    west, south, east, north = review["viewport"]
    paths = {node.get("id"): node.get("d") for node in tree.iter(SVG + "path")}
    seen = []
    result = []
    # When the originally vectorised strokes touch imperfectly, the last painted outline
    # settles the overlap, as it did in the source. Retain the archived land extent.
    for row in reversed(review["regions"]):
        original = union_all([fill(paths[identifier]) for identifier in row["paths"]])
        geometry = original.difference(union_all(seen))
        seen.append(original)

        def coordinates(x, y):
            return west + x * (east - west) / width, north - y * (north - south) / height

        positioned = transform(geometry, coordinates, interleaved=False)
        parts = list(polygon_parts(make_valid(positioned)))
        if not parts:
            raise ValueError(f"Region {row['name']} vanished")
        result.append({"id": row["paths"][0], "name": row["name"],
                       "coords": MultiPolygon(parts).__geo_interface__["coordinates"]})
    return list(reversed(result))


if __name__ == "__main__":
    print(json.dumps(rows(sys.argv[1]), separators=(",", ":")))

