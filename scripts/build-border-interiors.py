"""Build dated regional interiors from pinned official N03 archives.

Run with Python 3.11+, Shapely 2.1+ and pyproj. --cache is optional and may contain
the verified ZIPs named by their SHA-256 or by their observation day. This is the
offline preparation step. The regular CShapes gate reads the shipped result.
"""
import argparse
import gzip
import hashlib
import io
import json
import pathlib
import re
import subprocess
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from pyproj import Transformer
from shapely import difference, intersection, make_valid, normalize, set_precision, transform, union_all
from shapely.geometry import MultiPolygon, Polygon, mapping, shape

ROOT = pathlib.Path(__file__).resolve().parents[1]
REVIEW = ROOT / "scripts/cshapes/review.json"
NE_INDEX = ROOT / "data/ne-countries/index.json"
NE_DETAIL = ROOT / "data/ne-countries/ne_10m_admin_0_countries.json.gz"

# GEOS operations use a common centimetre grid to close numerical seams along
# matching annual outlines. This constrains computation, not surveyed accuracy.
METRE_GRID = 0.01
DEGREE_GRID = 1e-8


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def iso_day(k):
    return date.fromisoformat(str(k)).isoformat()


def polygons(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygons(part)


def parts(geometry):
    """Drop the lines and points an area overlay can leave behind."""
    return MultiPolygon(list(polygons(geometry)))


def open_edition(observation, region_code, project, cache):
    checksum = observation["sha256"]
    cache_path = cache / (checksum + ".zip") if cache else None
    dated_path = cache / (str(observation["day"]) + ".zip") if cache else None
    if cache_path and cache_path.is_file():
        data = cache_path.read_bytes()
        if sha256(data) != checksum:
            raise ValueError(f"Cached edition checksum differs on {observation['day']}")
    else:
        data = dated_path.read_bytes() if dated_path and dated_path.is_file() else b""
        if sha256(data) != checksum:
            with urllib.request.urlopen(observation["url"], timeout=90) as response:
                data = response.read()
            if sha256(data) != checksum:
                raise ValueError(f"Upstream edition checksum differs on {observation['day']}")
            if cache_path:
                cache_path.write_bytes(data)

    with zipfile.ZipFile(io.BytesIO(data)) as zipped:
        names = [n for n in zipped.namelist() if n.lower().endswith(".geojson")]
        if len(names) != 1:
            raise ValueError(f"Expected one GeoJSON in {observation['url']}")
        features = json.load(zipped.open(names[0]))["features"]
    # The archived prefecture has rows with no municipal code. Retain their
    # geometry but verify that the available administrative codes identify this
    # regional edition and that every row has an areal geometry.
    codes = [f["properties"].get("N03_007") for f in features]
    prefixes = {str(code)[:2] for code in codes if code}
    if prefixes != {region_code}:
        raise ValueError(f"Unexpected N03 region on {observation['day']}: {prefixes}")
    regional_parts = []
    for feature in features:
        geometry = transform(shape(feature["geometry"]), project, interleaved=False)
        repaired = list(polygons(make_valid(geometry)))
        if not repaired:
            raise ValueError(f"Missing administrative area on {observation['day']}")
        regional_parts.extend(repaired)
    merged = union_all(regional_parts, grid_size=METRE_GRID)
    if merged.is_empty or not merged.is_valid:
        raise ValueError(f"Invalid dissolved edition on {observation['day']}")
    print(f"{observation['day']} {len(features)} source areas, {merged.area / 1e6:.6f} sq km", flush=True)
    return merged


def decode_ne_polygon(rings, scale):
    def decode_ring(flat):
        x, y = 0, 0
        for i in range(0, len(flat), 2):
            x += flat[i]
            y += flat[i + 1]
            yield x / scale, y / scale

    shell, *holes = [list(decode_ring(ring)) for ring in rings]
    return Polygon(shell, holes)


def national_outlines(config, project, reference):
    if reference is None:
        raise ValueError(f"{config['owner']} has no unique outline in final CShapes snapshot")
    historical_polys = []
    for shell, *holes in reference["polygons"]:
        historical_polys.append(Polygon(shell, holes))
    historical = union_all(list(polygons(make_valid(transform(MultiPolygon(historical_polys),
                                                               project, interleaved=False)))),
                           grid_size=METRE_GRID)

    ne_bytes = NE_DETAIL.read_bytes()
    ne = json.loads(gzip.decompress(ne_bytes))
    matching = [f for f in ne["features"] if f["p"]["ADM0_A3"] == config["modernId"] and f["c"]]
    if len(matching) != 1:
        raise ValueError(f"{config['modernId']} has no unique Natural Earth outline")
    modern_polys = [decode_ne_polygon(poly, ne["q"]) for poly in matching[0]["c"]]
    modern = union_all(list(polygons(make_valid(transform(MultiPolygon(modern_polys),
                                                           project, interleaved=False)))),
                       grid_size=METRE_GRID)
    ne_gov = json.loads(NE_INDEX.read_text(encoding="utf-8"))["gov"]
    modern_source = {"source": ne_gov["publisher"], "url": ne_gov["url"], "asOf": ne_gov["asOf"]}
    inputs = {
        "cshapes": reference["basis"],
        "modern": {"sha256": sha256(ne_bytes), "id": config["modernId"]},
    }
    return historical, modern, modern_source, inputs


def geography(projected, unproject):
    if projected.is_empty:
        return None
    wgs84 = transform(projected, unproject, interleaved=False)
    rounded = set_precision(make_valid(wgs84), DEGREE_GRID)
    areal = parts(rounded)
    if areal.is_empty:
        return None
    if not areal.is_valid:
        raise ValueError("Invalid areal output after geographic quantization")
    return normalize(areal)


def serialized(geometry):
    if geometry is None:
        return None
    one = geometry.geoms[0] if len(geometry.geoms) == 1 else geometry
    return mapping(one)


def governance(config, observations, cshapes, modern_source):
    return {
        "publisher": config["source"],
        "url": config["url"],
        "licence": cshapes["licence"],
        "licenceUrl": cshapes["licenceUrl"],
        "attribution": True,
        "paidBy": cshapes["paidBy"],
        "retrievedAt": config["retrievedAt"],
        "generatedAt": config["generatedAt"],
        "asOf": iso_day(observations[-1]["day"]),
        "builtBy": "scripts/build-border-interiors.py",
        "cadence": "static",
        "cadenceBasis": {
            "kind": "derived",
            "observed": "The bundle is computed from individually pinned official editions and the two shipped national reference outlines.",
            "expires": "Rebuild when adding an edition, revising the reviewed spatial extent or replacing a reference outline.",
            "canon": "scripts/cshapes/review.json localCourses",
        },
        "period": {"start": iso_day(observations[0]["day"]), "end": iso_day(observations[-1]["day"])},
        "extent": f"The public N03 editions of {config['localId']} and the intersections with the two national references.",
        "method": config["observationBasis"],
        "resolution": "Annual January snapshots, centimetre overlay arithmetic and geographic outputs encoded to 1e-8 degrees.",
        "completeness": "Includes the area supported by the named regional editions. Edition variation is retained without attributing a legal change.",
        "accuracy": "Set intersections on source outlines. National references are cartographic and do not offer parcel-scale accuracy.",
        "schema": "Regional boundary editions version 1. interior and variation are Polygon/MultiPolygon. modern is the interior's overlap with Natural Earth.",
        "quality": {"key": "observation day", "rows": len(observations), "missing": 0, "outOfRange": 0, "duplicates": 0},
        "priority": {"rank": [config["source"], cshapes["publisher"], modern_source["source"]],
                     "over": "Each reference corroborates only its own edition and purpose. Applied local instruments take priority for a dated change."},
        "upstreams": [
            {"publisher": config["source"], "url": config["url"], "licence": config["licence"],
             "licenceUrl": "https://creativecommons.org/licenses/by/4.0/", "attribution": True,
             "paidBy": "MLIT Japan — National Land Numerical Information (N03), annual boundary observations",
             "citation": "Derived from MLIT Japan, National Land Numerical Information (N03), regional administrative editions, processed by IntMap."},
            cshapes,
            {"publisher": modern_source["source"], "url": modern_source["url"], "licence": "public domain",
             "licenceUrl": "https://www.naturalearthdata.com/about/terms-of-use/", "attribution": False},
        ],
    }


def build(config, cache, cshapes_credit, national_reference):
    # GeoJSON stores lon/lat. N03's published datum is JGD2011; the two national
    # references arrive already in WGS84. Output is GeoJSON in WGS84.
    crs = config["projection"]
    project_n03 = Transformer.from_crs("EPSG:6668", crs, always_xy=True).transform
    project = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform
    unproject = Transformer.from_crs(crs, "EPSG:4326", always_xy=True).transform
    region_code = config["localId"].split("-")[-1]
    observations = config["observations"]
    days = [o["day"] for o in observations]
    if len(days) < 2 or sorted(set(days)) != days or not re.fullmatch(r"\d{2}", region_code):
        raise ValueError(f"Expected distinct, increasing official editions for {config['localId']}")
    with ThreadPoolExecutor(max_workers=2) as executor:
        editions = list(executor.map(lambda o: open_edition(o, region_code, project_n03, cache), observations))
    union = union_all(editions, grid_size=METRE_GRID)
    common = editions[0]
    for edition in editions[1:]:
        common = parts(intersection(common, edition, grid_size=METRE_GRID))
    historical, modern, modern_source, inputs = national_outlines(config, project, national_reference)
    anchored = parts(intersection(common, historical, grid_size=METRE_GRID))
    corroborated = parts(intersection(anchored, modern, grid_size=METRE_GRID))
    variation = parts(difference(union, common, grid_size=METRE_GRID))
    interior = geography(anchored, unproject)
    if interior is None:
        raise ValueError(f"No regional interior has the final CShapes owner {config['owner']}")
    modern_part = geography(corroborated, unproject)
    modern_matches = modern_part is not None and modern_part.equals(interior)
    doc = {
        "v": 1,
        "id": config["id"],
        "bbox": geography(union, unproject).bounds,
        "gov": governance(config, observations, cshapes_credit, modern_source),
        "observations": observations,
        "inputs": inputs,
        "projection": crs,
        "modernSource": modern_source,
        "modernMatchesInterior": modern_matches,
        "interior": serialized(interior),
        "modern": None if modern_matches else serialized(modern_part),
        "variation": serialized(geography(variation, unproject)),
    }
    print(f"{config['localId']} {anchored.area / 1e6:.6f} sq km anchored, "
          f"{corroborated.area / 1e6:.6f} sq km corroborated, {variation.area / 1e6:.6f} sq km edition variation",
          flush=True)
    data = (json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()
    return gzip.compress(data, compresslevel=9, mtime=0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=pathlib.Path, help="directory of pinned upstream ZIPs")
    parser.add_argument("--check", action="store_true", help="rebuild from the pinned archives and compare expanded bytes")
    args = parser.parse_args()
    if args.cache:
        args.cache.mkdir(parents=True, exist_ok=True)
    entries = [entry for entry in json.loads(REVIEW.read_text(encoding="utf-8"))["localCourses"]
               if entry.get("interiorFile")]
    national_reference = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", """
          import { readFileSync } from 'node:fs';
          import { CSHAPES_SOURCE as credit } from './scripts/build-cshapes.mjs';
          import { regionalCShapesReference } from './scripts/build-border-continuity.mjs';
          const text = readFileSync('data/cshapes.js', 'utf8');
          const data = JSON.parse(text.slice(text.indexOf('=') + 1).trim().replace(/;$/, ''));
          const references = process.argv.slice(1).map(Number).map(owner => regionalCShapesReference(data, owner));
          console.log(JSON.stringify({ credit, references }));
         """, *[str(entry["owner"]) for entry in entries]],
        cwd=ROOT, encoding="utf-8"))
    for config, reference in zip(entries, national_reference["references"], strict=True):
        file = ROOT / config["interiorFile"]
        result = build(config, args.cache, national_reference["credit"], reference)
        if args.check:
            if gzip.decompress(file.read_bytes()) != gzip.decompress(result):
                raise ValueError(f"{file.name} is stale")
        else:
            file.write_bytes(result)
        print(f"{file.name} {len(result):,} compressed bytes", flush=True)


if __name__ == "__main__":
    main()
