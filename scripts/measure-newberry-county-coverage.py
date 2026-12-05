#!/usr/bin/env python3
"""Compare county coverage by current state reference, using already-generated shards."""

import argparse
from datetime import date
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import STRtree, intersection, make_valid, transform, union_all
from shapely.geometry import Polygon, shape


def read_bundle(data):
    return json.loads(data.split(b"=", 1)[1].strip().removesuffix(b";"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def contains_date(row, day):
    return tuple(row[2:5]) <= day < tuple(row[5:8])


def geometry(row, bundle):
    rings = bundle["rings"]
    return shape({
        "type": "MultiPolygon",
        "coordinates": [[rings[i] for i in part] for part in row[8]],
    })


def polygonal(geom):
    if geom.geom_type in ("Polygon", "MultiPolygon"):
        return geom
    if geom.geom_type == "GeometryCollection":
        return union_all([polygonal(part) for part in geom.geoms])
    return Polygon()


def to_equal_area(geometry):
    def project(x, y):
        # Keep the Aleutians on the same side of the antimeridian as mainland
        # Alaska. The domain of this check is the 50 states and DC.
        return PROJECT.transform(np.where(x > 0, x - 360, x), y)

    projected = transform(geometry, project, interleaved=False)
    return projected if projected.is_valid else polygonal(make_valid(projected))


PROJECT = Transformer.from_crs(4326, 6933, always_xy=True, force_over=True)


def sorted_states(path):
    features = json.loads(path.read_bytes())["features"]
    states = sorted((feature["properties"]["st"], feature["properties"]["name"], feature["geometry"])
                    for feature in features)
    if len(states) != 51 or len({state[0] for state in states}) != 51:
        raise ValueError("State reference must contain 50 states and the District of Columbia")
    return [(code, name, to_equal_area(shape(geom))) for code, name, geom in states]


def overlaps(bundle, day, states, reference_tree, accumulators):
    for row in bundle["feats"]:
        if not contains_date(row, day):
            continue
        raw = geometry(row, bundle)
        if raw.is_empty or raw.bounds[3] < 18 or raw.bounds[1] > 72:
            continue
        x0, _, x1, _ = raw.bounds
        if x0 > -64 and (x1 < 170 or x0 >= 180):
            continue
        poly = to_equal_area(raw)
        for index in reference_tree.query(poly, predicate="intersects"):
            clip = intersection(states[index][2], poly, grid_size=1)
            if clip.area > 0:
                accumulators[index].append(polygonal(clip))


def verified_shards(directory, day, manifest):
    cursor = date(*day).isoformat()
    for shard in manifest["shards"]:
        if not shard["start"] <= cursor < shard["end"]:
            continue
        source = directory / shard["file"]
        if manifest["compression"] == "gzip":
            with gzip.open(source.with_suffix(".js.gz"), "rb") as stream:
                data = stream.read()
        else:
            data = source.read_bytes()
        if digest(data) != shard["sha256"]:
            raise ValueError("Shard failed SHA-256 verification: " + shard["file"])
        yield read_bundle(data)


def audit(day, state_file, baseline_file, directory):
    states = sorted_states(state_file)
    reference_tree = STRtree([row[2] for row in states])
    baseline_data = baseline_file.read_bytes()
    baseline_clips = [[] for _ in states]
    county_clips = [[] for _ in states]
    overlaps(read_bundle(baseline_data), day, states, reference_tree, baseline_clips)
    manifest = json.loads((directory / "newberry-manifest.json").read_bytes())
    for bundle in verified_shards(directory, day, manifest):
        overlaps(bundle, day, states, reference_tree, county_clips)
    comparisons = {}
    for (code, name, region), before, additional in zip(states, baseline_clips, county_clips):
        existing = union_all(before, grid_size=1)
        added = union_all(additional, grid_size=1)
        candidate = union_all([existing, added], grid_size=1)
        comparisons[code] = {
            "state": name,
            "referenceKm2": round(region.area / 1e6, 2),
            "existingKm2": round(existing.area / 1e6, 2),
            "newberryOnlyKm2": round(added.area / 1e6, 2),
            "unionKm2": round(candidate.area / 1e6, 2),
            "existingPercent": round(existing.area / region.area * 100, 3),
            "unionPercent": round(candidate.area / region.area * 100, 3),
        }
    return {
        "date": date(*day).isoformat(),
        "definition": "Area within the same present-day state reference polygon, including any water that reference includes.",
        "projection": "EPSG:6933 with longitudes continuous across Alaska’s antimeridian",
        "overlayGridMeters": 1,
        "inputArchiveSha256": manifest["archiveSha256"],
        "previewInput": manifest["candidateOnly"],
        "referenceSha256": digest(state_file.read_bytes()),
        "baselineSha256": digest(baseline_data),
        "states": comparisons,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day", type=date.fromisoformat)
    parser.add_argument("state_reference", type=Path)
    parser.add_argument("baseline_bundle", type=Path)
    parser.add_argument("shards_directory", type=Path)
    args = parser.parse_args()
    day = args.day.year, args.day.month, args.day.day
    print(json.dumps(audit(day, args.state_reference, args.baseline_bundle, args.shards_directory), indent=2))
