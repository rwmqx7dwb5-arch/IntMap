"""Package dated land/water observations for IntMap.

Input is RFC 7946 GeoJSON or a JRC categorical GeoTIFF. Install rasterio for
GeoTIFF input. The source attribution and interval are supplied explicitly.
"""
import argparse
import calendar
import hashlib
import json
import math
import re
from pathlib import Path
from tempfile import NamedTemporaryFile


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def dump(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"), sort_keys=True) + "\n").encode()


def publish(path, data):
    # Readers see a complete index, with every referenced immutable asset already present.
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
    pending = Path(tmp.name)
    try:
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)


def day(value, precision):
    match = re.fullmatch(r"(\d{4}|[+-]\d{6})-(\d{2})-(\d{2})", value)
    if not match:
        raise ValueError("Dates must use YYYY-MM-DD or the signed six-digit ISO year form")
    year, month, date = map(int, match.groups())
    if not 1 <= month <= 12 or not 1 <= date <= calendar.monthrange(year, month)[1]:
        raise ValueError(f"Invalid date: {value}")
    if (precision == "year" and month != 1) or (precision != "day" and date != 1):
        raise ValueError(f"Date does not align with {precision} precision: {value}")
    return year, month, date


def observed_polygon(geometry):
    kind = geometry.get("type")
    polygons = [geometry["coordinates"]] if kind == "Polygon" else geometry["coordinates"] if kind == "MultiPolygon" else []
    if not polygons:
        raise ValueError("An observation must be a Polygon or MultiPolygon")
    for polygon in polygons:
        if not polygon:
            raise ValueError("Empty polygon")
        for ring in polygon:
            if len(ring) < 4 or ring[0] != ring[-1]:
                raise ValueError("Unclosed polygon ring")
            for point in ring:
                if (len(point) != 2 or not all(math.isfinite(v) for v in point) or
                        not -180 <= point[0] <= 180 or not -90 <= point[1] <= 90):
                    raise ValueError("Expected EPSG:4326 longitude and latitude")
            if any(abs(a[0] - b[0]) > 180 for a, b in zip(ring, ring[1:])):
                raise ValueError("Split antimeridian crossings into separate polygons first")
    return geometry


def collection(path):
    value = json.loads(path.read_text(encoding="utf-8"))
    if value.get("type") != "FeatureCollection" or "crs" in value:
        raise ValueError("Expected an RFC 7946 FeatureCollection in WGS84")
    return value["features"]


def vector_observations(path):
    for feature in collection(path):
        yield feature["properties"]["surface"], feature["geometry"]


def raster_observations(args):
    import numpy as np
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.features import geometry_mask, shapes as vectorize
    from rasterio.vrt import WarpedVRT
    from rasterio.windows import Window, from_bounds

    # JRC monthly 2 is observed water; yearly 2 is seasonal and supplies no
    # definitive wet/dry correction. No-data never supplies a correction.
    water = 2 if args.format == "jrc-month" else 3
    with rasterio.open(args.input) as source:
        with WarpedVRT(source, crs="EPSG:4326", resampling=Resampling.nearest, nodata=0) as raster:
            bounds = args.bounds or raster.bounds
            win = from_bounds(*bounds, transform=raster.transform)
            left = math.floor(win.col_off)
            top = math.floor(win.row_off)
            right = math.ceil(win.col_off + win.width)
            bottom = math.ceil(win.row_off + win.height)
            window = Window(left, top, right - left, bottom - top).intersection(Window(0, 0, raster.width, raster.height))
            pixels = raster.read(1, window=window, masked=True).filled(0)
            if not np.isin(pixels, range(water + 1)).all():
                raise ValueError("Unknown JRC class in the selected window")
            affine = raster.window_transform(window)
            effective = pixels == water
            if args.dry_domain:
                domain = [observed_polygon(row["geometry"]) for row in collection(args.dry_domain)]
                effective |= (pixels == 1) & geometry_mask(domain, pixels.shape, affine, invert=True)
            for geometry, value in vectorize(pixels.astype("uint8"), mask=effective, transform=affine):
                yield ("water" if value == water else "land"), geometry


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path, help="Package directory, deploy as data/historical-surface")
    parser.add_argument("source", type=Path, help="JSON with name, url, version, licence and attribution")
    parser.add_argument("--format", choices=("geojson", "jrc-month", "jrc-year"), required=True)
    parser.add_argument("--from", dest="start", required=True)
    parser.add_argument("--until", required=True, help="Exclusive end of the source-supported interval")
    parser.add_argument("--precision", choices=("day", "month", "year"), required=True)
    parser.add_argument("--bounds", type=float, nargs=4, metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    parser.add_argument("--dry-domain", type=Path, help="Reviewed inland RFC 7946 domain for positive JRC land observations")
    args = parser.parse_args()
    start, until = day(args.start, args.precision), day(args.until, args.precision)
    if start >= until:
        parser.error("An observation interval must have positive length")
    if args.format == "geojson":
        if args.dry_domain or args.bounds:
            parser.error("--bounds and --dry-domain apply only to a JRC raster")
    else:
        month = args.format == "jrc-month"
        expected_end = (start[0], start[1] + 1, 1) if month and start[1] < 12 else (start[0] + 1, 1, 1)
        if args.precision != ("month" if month else "year") or until != expected_end:
            parser.error("A JRC raster applies to its own single observation month or year")
    if args.bounds:
        west, south, east, north = args.bounds
        if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
            parser.error("Invalid WGS84 bounds; split antimeridian windows first")
    meta = json.loads(args.source.read_text(encoding="utf-8"))
    if not all(isinstance(meta.get(key), str) and meta[key].strip()
               for key in ("name", "url", "version", "licence", "attribution")) or not meta["url"].startswith("https://"):
        parser.error("Source requires name, HTTPS URL, version, licence and attribution")
    if args.dry_domain and not meta.get("dryDomainSource", "").startswith("https://"):
        parser.error("The source metadata must identify the reviewed dry-domain source")
    meta["sha256"] = sha256(args.input)
    if args.dry_domain:
        meta["dryDomainSha256"] = sha256(args.dry_domain)

    observations = vector_observations(args.input) if args.format == "geojson" else raster_observations(args)
    features = []
    for kind, geometry in observations:
        if kind in ("unobserved", "seasonal"):
            continue
        if kind not in ("land", "water"):
            parser.error(f"Unsupported surface class: {kind}")
        features.append({"type": "Feature", "properties": {"surface": kind}, "geometry": observed_polygon(geometry)})
    if not features:
        print("No supported land or water observation in this input")
        return
    payload = dump({"type": "FeatureCollection", "features": features})
    digest = hashlib.sha256(payload).hexdigest()
    entry = {"from": args.start, "until": args.until, "precision": args.precision, "format": args.format,
             "source": meta, "file": f"{digest}.geojson", "sha256": digest}
    args.output.mkdir(parents=True, exist_ok=True)
    index_path = args.output / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {"version": 1, "entries": []}
    if index.get("version") != 1 or not isinstance(index.get("entries"), list):
        parser.error("Unsupported existing surface index")
    if entry in index["entries"]:
        print(f"Already packaged: {digest}")
        return
    index["entries"].append(entry)
    index["entries"].sort(key=dump)
    publish(args.output / entry["file"], payload)
    publish(index_path, dump(index))
    print(f"{len(features)} observed polygons: {digest}")


if __name__ == "__main__":
    main()
