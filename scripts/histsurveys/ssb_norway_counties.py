"""Dissolve Statistics Norway's dated municipalities by county on the mapped land."""
from collections import defaultdict
from dataclasses import dataclass
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from pyogrio import list_layers
from pyogrio.raw import read
from pyproj import Transformer
from shapely import coverage_is_valid, coverage_union_all, from_wkb, get_parts
from shapely import make_valid, normalize, set_precision, transform, union_all
from shapely.geometry import MultiPolygon
from shapely.geometry.polygon import orient
from shapely.strtree import STRtree

NORWEGIAN_GRID = 25833
WGS84 = Transformer.from_crs(NORWEGIAN_GRID, 4326, always_xy=True)
DATE_SLICES = re.compile(r"Hist_kommune_flate_(\d{4})(?:til(\d{4}))?")
UNRESOLVED_CODE = "99"


@dataclass
class County:
    code: str
    name: str
    start: str
    end: str
    geometry: object
    bounds_with_sea: object


def geodatabase(archive, directory):
    with ZipFile(archive) as z:
        z.extractall(directory)
    target, = Path(directory).glob("*.gdb")
    return target


def polygon_parts(geometry):
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygon_parts(part)


def county_outline(geometries):
    if all(geom.is_valid for geom in geometries) and coverage_is_valid(geometries):
        return coverage_union_all(geometries)
    return union_all([part for geom in geometries for part in polygon_parts(make_valid(geom))])


def roster(path, date):
    codes = json.loads(Path(path).read_text(encoding="utf-8"))["codes"]
    return {row["code"]: row["name"] for row in codes
            if row["code"] != UNRESOLVED_CODE and
            row["validFromInRequestedRange"] <= date < row["validToInRequestedRange"]}


def coast_index(db):
    _, _, geometries, _ = read(db, layer="ArealdekkeFlate", where="OBJTYPE = 'Hav'", columns=["OBJTYPE"], force_2d=True)
    sea = [part for geometry in from_wkb(geometries) for part in polygon_parts(make_valid(geometry))]
    if not sea:
        raise ValueError("No sea surface in the fixed Kartverket coastline")
    return STRtree(sea)


def land_only(geometry, sea):
    sea_parts = sea.geometries.take(sea.query(geometry, predicate="intersects"))
    land = geometry.difference(union_all(sea_parts)) if len(sea_parts) else geometry
    if land.is_empty:
        raise ValueError("County vanished when clipping the mapped sea")
    return MultiPolygon(list(polygon_parts(set_precision(land, 0.1))))


def annual_spans(db):
    for layer, _ in list_layers(db):
        match = DATE_SLICES.fullmatch(layer)
        if match is None:
            raise ValueError(f"Unexpected Statistics Norway layer {layer}")
        first, last = match.groups()
        yield int(first), int(last or first), layer


def merge_periods(db, sea, kl, years):
    prior = {}
    records = []
    period_years = []
    for first, last, layer in sorted(annual_spans(db)):
        if years and not any(first <= y <= last for y in years):
            continue
        period_years.extend(range(first, last + 1))
        _, _, geometries, (codes,) = read(db, layer=layer, force_2d=True, columns=["KOMMUNENR"])
        if len(set(codes)) != len(codes):
            raise ValueError(f"Duplicate municipal ID in {layer}")
        groups = defaultdict(list)
        for code, geom in zip(codes, from_wkb(geometries), strict=True):
            groups[code[:2]].append(geom)
        start, end = f"{first}-01-01", f"{last + 1}-01-01"
        versions = [(start, roster(kl, start))]
        for year in range(first + 1, last + 1):
            date = f"{year}-01-01"
            current = roster(kl, date)
            if current != versions[-1][1]:
                versions.append((date, current))
        for i, (begin, counties) in enumerate(versions):
            until = versions[i + 1][0] if i + 1 < len(versions) else end
            if set(counties) != set(groups):
                raise ValueError(f"Unexpected municipalities in {layer} for {begin}: {set(counties) ^ set(groups)}")
            for code, name in counties.items():
                territory = normalize(county_outline(groups[code]))
                predecessor = prior.get(code)
                same_outline = predecessor is not None and predecessor.bounds_with_sea.equals(territory)
                if same_outline and predecessor.end == begin and predecessor.name == name:
                    predecessor.end = until
                    continue
                outline = predecessor.geometry if same_outline else normalize(land_only(territory, sea))
                county = County(code, name, begin, until, outline, territory)
                prior[code] = county
                records.append(county)
    if not years and period_years != list(range(1986, 2020)):
        raise ValueError("Incomplete municipal series")
    return records


def record(unit):
    projected = set_precision(transform(unit.geometry, WGS84.transform, interleaved=False), 0.000001)
    polygon = MultiPolygon([orient(part) for part in get_parts(projected)])
    return {"id": f"{unit.code}:{unit.start}", "name": unit.name,
            "start": unit.start, "end": unit.end, "coords": polygon.__geo_interface__["coordinates"]}


def main(ssb, kartverket, klass, years):
    with TemporaryDirectory(prefix="intmap-norway-") as tmp:
        root = Path(tmp)
        counties = geodatabase(ssb, root / "county")
        coast = geodatabase(kartverket, root / "coast")
        result = merge_periods(counties, coast_index(coast), klass, years)
        print(json.dumps([record(unit) for unit in result], ensure_ascii=True, separators=(",", ":")))


if __name__ == "__main__":
    main(*sys.argv[1:4], set(map(int, sys.argv[4:])))
