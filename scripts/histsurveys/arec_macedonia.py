"""Convert the cadastral edition using the national MGI 1901 datum operation."""
import json
import sys
from pathlib import Path

from pyproj import Transformer
from shapely import get_parts, make_valid, transform, union_all
from shapely.geometry import MultiPolygon, shape
from shapely.geometry.polygon import orient

# The E-kat file includes the 7,000,000 m zone prefix. Use the North Macedonia
# operation (EPSG:6206) compiled with zone 7 as documented by the national survey
# authors, ica-abs.copernicus.org/articles/6/297/2023/. A default PROJ selection
# for the broader Balkans area displaces Centar by 1.6 km against the city's GIS.
NATIONAL_GRID = (
    "+proj=tmerc +lat_0=0 +lon_0=21 +k=0.9999 +x_0=7500000 +y_0=0 "
    "+ellps=bessel +towgs84=521.748,229.489,590.921,4.029,4.488,-15.521,-9.78 "
    "+units=m +no_defs"
)
TO_WGS84 = Transformer.from_crs(NATIONAL_GRID, 4326, always_xy=True)

# MaticenBro, matched to Article 7 of the Law on the City of Skopje and to
# MUNICIPALITY_CODE_OLD in the city's independently served municipality layer.
CAPITAL = {"0094", "0108", "0027", "0035", "0043", "0051", "0116", "0060", "0078", "0086"}


def polygon_parts(geometry):
    if geometry.geom_type == "Polygon":
        yield orient(geometry)
    elif hasattr(geometry, "geoms"):
        for part in get_parts(geometry):
            yield from polygon_parts(part)


def coordinates(geometry):
    wgs84 = transform(geometry, TO_WGS84.transform, interleaved=False)
    return MultiPolygon(list(polygon_parts(wgs84))).__geo_interface__["coordinates"]


def records(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if data["crs"]["properties"]["name"] != "urn:ogc:def:crs:EPSG::6316":
        raise ValueError("New cadastral coordinate edition")
    polygons = {}
    units = []
    waters = set()
    for feature in data["features"]:
        prop = feature["properties"]
        number = prop["MaticenBro"]
        if not number:
            waters.add(prop["NAMEMK"])
            continue
        if number in polygons:
            raise ValueError(f"Duplicate municipal register number {number}")
        geometry = make_valid(shape(feature["geometry"]))
        polygons[number] = union_all(list(polygon_parts(geometry)))
        units.append({"id": number, "name": prop["NAMEMK"], "latin": prop["NAME"],
                      "coords": coordinates(polygons[number])})
    if len(units) != 80 or waters != {"ЕЗЕРО ШПИЉЕ", "ОХРИДСКО ЕЗЕРО"} or not CAPITAL <= polygons.keys():
        raise ValueError("The edition must contain all 80 registered municipalities and two water areas")
    city = union_all([polygons[number] for number in sorted(CAPITAL)])
    if not 570_000_000 < city.area < 573_000_000:
        raise ValueError("The union of Skopje's municipalities does not agree with the city's stated area")
    units.append({"id": "city-of-skopje", "name": "Град Скопје", "latin": "City of Skopje", "coords": coordinates(city)})
    return units


if __name__ == "__main__":
    print(json.dumps(records(sys.argv[1]), separators=(",", ":")))
