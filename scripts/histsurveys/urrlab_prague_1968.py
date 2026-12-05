"""Reconstruct Prague's 1968 perimeter from the census and city boundary records."""
import json
from pathlib import Path
import sys

from pyproj import Transformer
from shapely import get_parts, make_valid, transform
from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.geometry.polygon import orient

FORWARD = Transformer.from_crs(4326, 5514, always_xy=True)
INVERSE = Transformer.from_crs(5514, 4326, always_xy=True)


def features(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))["features"]


def local(geometry):
    return make_valid(transform(geometry, FORWARD.transform, interleaved=False))


def prague(rows):
    feature, = (row for row in rows if row["properties"]["KRAJ"] == 31)
    return local(shape(feature["geometry"]))


def main(early_file, later_file, planning_file):
    early = prague(features(early_file))
    later = prague(features(later_file))
    line, = features(planning_file)
    points = line["geometry"]["coordinates"]
    if line["properties"]["ROK"] != "1960-1967" or points[0] != points[-1]:
        raise ValueError("Expected the historical city perimeter")
    planning = local(Polygon(points))
    airport, = (p for p in get_parts(planning.difference(early))
                if 6_500_000 <= p.area <= 7_150_000)
    # The one large discrepancy is the land west of Ruzyně that the city's
    # planning report dates to 1970 (6.96 km²). It also occurs in the 1970 census.
    if airport.intersection(later).area / airport.area < 0.995:
        raise ValueError("The 1970 census does not corroborate the airport addition")
    original = later.difference(airport)
    if not 287_000_000 < original.area < 291_000_000:
        raise ValueError("Reconstruction does not match the 1968 reported area")
    wgs84 = transform(original, INVERSE.transform, interleaved=False)
    result = MultiPolygon([orient(p) for p in get_parts(wgs84)])
    print(json.dumps(result.__geo_interface__["coordinates"], separators=(",", ":")))


if __name__ == "__main__":
    main(*sys.argv[1:])
