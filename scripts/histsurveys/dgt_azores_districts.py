"""Group official Azorean municipality polygons by the documented historic districts."""
import json
import sys
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from pyogrio.raw import read
from pyproj import Transformer
from shapely import from_wkb, get_parts, make_valid, transform, union_all
from shapely.geometry import MultiPolygon, shape

LAYERS = (
    ("ArqAcores_GCentral_GOriental_CAOP2024.gpkg", "raa_cen_ori_municipios", "EPSG:5015", 16),
    ("ArqAcores_GOcidental_CAOP2024.gpkg", "raa_oci_municipios", "EPSG:5014", 3),
)
ISLANDS = {
    "ponta-delgada": ("Ilha de Santa Maria", "Ilha de São Miguel"),
    "angra": ("Ilha Terceira", "Ilha da Graciosa", "Ilha de São Jorge"),
    "horta": ("Ilha do Faial", "Ilha do Pico", "Ilha das Flores", "Ilha do Corvo"),
}
COAST = Path(__file__).with_name("dgt-capelinhos-1957.json")


def reproject(geometry, source):
    to_wgs84 = Transformer.from_crs(source, 4326, always_xy=True)
    return transform(geometry, to_wgs84.transform, interleaved=False)


def load_islands(source):
    islands = defaultdict(list)
    with ZipFile(source) as archive, TemporaryDirectory() as temp:
        for file, layer, crs, expected in LAYERS:
            path = Path(temp, file)
            path.write_bytes(archive.read(file))
            meta, _, records, columns = read(path, layer=layer, columns=["distrito_ilha"])
            if meta["crs"] != crs or len(records) != expected:
                raise ValueError(f"Unrecognized CAOP layer {layer}")
            for island, geometry in zip(columns[0], from_wkb(records), strict=True):
                geometry = make_valid(geometry)
                if island == "Ilha do Faial":
                    trace = json.loads(COAST.read_text(encoding="utf-8"))
                    original_area = geometry.area
                    mapped = geometry.difference(shape(trace["oldCoast"]))
                    geometry = union_all([mapped, *map(shape, trace["islets"])])
                    removed_km2 = (original_area - mapped.area) / 1e6
                    if not (0.5 < removed_km2 < 0.7):
                        raise ValueError(f"Capelinhos correction must remove roughly 0.56 km², got {removed_km2}")
                islands[island].append(reproject(geometry, crs))
    if set(islands) != {island for group in ISLANDS.values() for island in group}:
        raise ValueError("The CAOP edition must identify all nine statutory islands")
    return {island: union_all(parts) for island, parts in islands.items()}


def coordinates(geometry):
    parts = [part for part in get_parts(geometry) if part.geom_type == "Polygon"]
    return MultiPolygon(parts).__geo_interface__["coordinates"]


def polygons(source):
    islands = load_islands(source)
    districts = {district: union_all([islands[name] for name in group]) for district, group in ISLANDS.items()}
    districts["angra-before-horta"] = union_all([districts["angra"], districts["horta"]])
    return {name: coordinates(geometry) for name, geometry in districts.items()}


if __name__ == "__main__":
    print(json.dumps(polygons(sys.argv[1]), ensure_ascii=False, separators=(",", ":")))

