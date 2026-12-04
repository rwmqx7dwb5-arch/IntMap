"""Build local administrative transfers from a dated municipal survey (pyshp, shapely)."""
import copy
import hashlib
import io
import json
import math
import pathlib
import urllib.parse
import urllib.request
import zipfile

import shapefile
from pyproj import Transformer
from shapely import intersection, line_merge, set_precision, transform, union_all
from shapely.geometry import MultiPolygon, Polygon, box, mapping, shape

ROOT = pathlib.Path(__file__).resolve().parents[1]
SOURCE = "https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-v2_2.html"
N03 = "https://nlftp.mlit.go.jp/ksj/gml/data/N03/N03-2000/N03-001001_{}_GML.zip"
# The municipality and the two parents are published JIS / ISO 3166-2 identifiers.
# The city dates the change and records an earlier boundary agreement in 1965.
# The geometry is used only from its survey date.
TRANSFERS = [{
    "id": "JP-20431-20050213", "municipality": "20431",
    "parents": ["JP-20", "JP-21"], "since": 20001001, "effective": 20050213,
    "dateSource": "https://www.city.nakatsugawa.lg.jp/soshikikarasagasu/yamaguchi/local/1152.html",
}]


IGN_SURVEY = "https://www.data.gouv.fr/datasets/admin-express-admin-express-cog-admin-express-cog-carto-admin-express-cog-carto-pe-admin-express-cog-carto-plus-pe"
IGN_WFS = "https://data.geopf.fr/wfs"
IGN_LAYER = "ADMINEXPRESS-COG.2026:departement"
IGN_ARCHIVE = "https://www.data.gouv.fr/datasets/admin-express-cog-2017-2018-france-entiere"
LEGIFRANCE = "https://www.legifrance.gouv.fr/jorf/id/"
PRECISION = 10**8
FRENCH_DEPARTMENTS = {
    "02": "e0ab11d3917a568612029fcd296624d603699c3b1176c1ddfeed041250df6f2d",
    "14": "8481dfc1e2339e5dc6c562c1beb67ec667a3bd7ea788b17686f6032c1f1c4983",
    "50": "c06ee19e95e4b6285c52d070c46f1b5f497879722870ba21e0863ece971386fc",
    "51": "5d1b4e10635ed184c55e6f3a59cdeb01af578092018c247b1305ce740b6d6749",
}
FRENCH_TRANSFERS = [
    {
        "municipality": "51664", "effective": 20161231, "parents": ["FR-02", "FR-51"],
        "decree": "JORFTEXT000033724076", "snapshot": "fra-ign-commune-transfers-2026.geojson",
        "snapshotSHA256": "007b6f4b420a4394d2997b6b90b10d55316045dfce5600208f01cf546d5f6f5b",
        "parcelSource": IGN_SURVEY,
    },
    {
        "municipality": "14513", "effective": 20180101, "parents": ["FR-14", "FR-50"],
        "decree": "JORFTEXT000036266882", "snapshot": "fra-ign-pont-farcy-2017.geojson",
        "snapshotSHA256": "b42f4e02153101f5312de3e8c0a4e986bdfdf9591382eeea90a467b4d505beaf",
        "parcelSource": IGN_ARCHIVE,
    },
]

def municipalities(prefecture):
    with urllib.request.urlopen(N03.format(prefecture), timeout=45) as response:
        archive = zipfile.ZipFile(io.BytesIO(response.read()))
    members = {pathlib.Path(n).suffix: io.BytesIO(archive.read(n))
               for n in archive.namelist() if n.endswith((".shp", ".dbf"))}
    reader = shapefile.Reader(shp=members[".shp"], dbf=members[".dbf"], encoding="cp932")
    return list(reader.iterShapeRecords())


def geometry(g):
    return json.loads(json.dumps(mapping(g)), parse_float=lambda x: round(float(x), 8))

def pool_vertices(changes):
    """Each surveyed coordinate is stored once across parents, dates, and boundary strokes."""
    indices = {}
    def pack(coords):
        if not isinstance(coords[0], (tuple, list)):
            point = tuple(coords)
            return indices.setdefault(point, len(indices))
        return [pack(part) for part in coords]
    for c in changes:
        for version in c["versions"]:
            for geom in [*version["units"], version["line"], version["liveLine"]]:
                geom["coordinates"] = pack(geom["coordinates"])
    return list(indices)


def shape_of_row(fill, code, day):
    rows = [r for r in fill["feats"] if r[10] == code and
            r[2]*10000+r[3]*100+r[4] <= day < r[5]*10000+r[6]*100+r[7]]
    if len(rows) != 1:
        raise ValueError("Each parent must resolve to one base polygon on the effective day")
    return MultiPolygon([Polygon(fill["rings"][p[0]], [fill["rings"][i] for i in p[1:]])
                         for p in rows[0][8]])


def surveyed_window(old, surveyed, base):
    # Clip on crossings shared by BOTH source lines. Cutting at the bounding box of
    # the transferred village can leave the coarse line kilometres from its successor.
    bounds = old.bounds
    intersections = surveyed.intersection(base)
    points = [p for p in getattr(intersections, "geoms", [intersections]) if p.geom_type == "Point"]
    for axis in [1, 0]:
        xy = lambda p: p.coords[0][axis]
        lower = sorted((p for p in points if xy(p) < bounds[axis]), key=xy, reverse=True)
        upper = sorted((p for p in points if xy(p) > bounds[axis+2]), key=xy)
        for a in lower:
            for b in upper:
                lo, hi = list(bounds[:2]), list(bounds[2:])
                lo[axis], hi[axis] = xy(a), xy(b)
                perp = 1 - axis
                # The lateral sides fall outside the connected shared course.
                lo[perp] = min(lo[perp], a.coords[0][perp], b.coords[0][perp])
                hi[perp] = max(hi[perp], a.coords[0][perp], b.coords[0][perp])
                width = hi[perp] - lo[perp]
                lo[perp] -= width
                hi[perp] += width
                window = box(*lo, *hi)
                if all(line.intersection(window.boundary).hausdorff_distance(a.union(b)) < 1e-8
                       for line in [surveyed, base]):
                    return window
    raise ValueError("No continuous splice supported by both surveys; review the source lines")


def build(config, fill):
    groups = [municipalities(code.split("-")[1]) for code in config["parents"]]
    old = union_all([shape(r.shape.__geo_interface__) for r in groups[0]
                     if r.record.N03_007 == config["municipality"]])
    if old.is_empty:
        raise ValueError("The predecessor is absent from the selected survey")
    bounds = old.bounds
    width = max(bounds[2] - bounds[0], bounds[3] - bounds[1])
    survey_extent = box(bounds[0]-width*2, bounds[1]-width*2, bounds[2]+width*2, bounds[3]+width*2)
    patches = []
    for parts in groups:
        local = [intersection(shape(r.shape.__geo_interface__), survey_extent) for r in parts
                 if survey_extent.intersects(box(*r.shape.bbox))]
        patches.append(union_all(local))
    coarse = [shape_of_row(fill, code, config["effective"]) for code in config["parents"]]
    coarse_line = coarse[0].boundary.intersection(coarse[1].boundary)
    surveyed = patches[0].boundary.intersection(patches[1].boundary).difference(survey_extent.boundary)
    area = surveyed_window(old, surveyed, coarse_line.intersection(survey_extent))
    before = [p.intersection(area) for p in patches]
    after = [before[0].difference(old), before[1].union(old).intersection(area)]
    versions = []
    for pair in [before, after]:
        parts = [p for p in pair]
        common = parts[0].boundary.intersection(parts[1].boundary)
        lines = line_merge(common)
        if lines.is_empty or not area.difference(union_all(parts)).area < 1e-12:
            raise ValueError("The evidence does not fully cover the local rectangle")
        versions.append({"units": [geometry(x) for x in parts], "line": geometry(lines)})
    # On current tiles the surrounding detail is already surveyed. Keep it up
    # to the edges of the transfer. Expand only enough to clear tangencies at
    # the village's extremities and meet two shared outgoing segments.
    boundary = [shape(v["line"]) for v in versions]
    rings = old.boundary.geoms if old.boundary.geom_type == "MultiLineString" else [old.boundary]
    distances = [((a[0]-b[0])**2 + (a[1]-b[1])**2)**0.5 for ring in rings
                 for a, b in zip(ring.coords, list(ring.coords)[1:])]
    step = max(distances)
    for margin in range(1, int(width / step) + 2):
        pad = margin * step
        live = box(bounds[0]-pad, bounds[1]-pad, bounds[2]+pad, bounds[3]+pad)
        cuts = [line.intersection(live.boundary) for line in boundary]
        if area.covers(live) and all(cut.geom_type == "MultiPoint" and len(cut.geoms) == 2 for cut in cuts) and cuts[0].equals_exact(cuts[1], 1e-7, normalize=True):
            break
    else:
        live = area
    for v in versions:
        v["liveLine"] = geometry(shape(v["line"]).intersection(live))
    return {**config, "level": 4, "bbox": list(area.bounds), "liveBbox": list(live.bounds), "versions": versions,
            "survey": SOURCE, "source": "MLIT N03", "files": [N03.format(code.split("-")[1]) for code in config["parents"]]}


def official_departments():
    codes = ",".join(f"'{code}'" for code in FRENCH_DEPARTMENTS)
    query = urllib.parse.urlencode({
        "SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": IGN_LAYER,
        "OUTPUTFORMAT": "application/json", "SRSNAME": "EPSG:2154", "PROPERTYNAME": "code_insee,geometrie",
        "CQL_FILTER": f"code_insee IN ({codes})", "SORTBY": "code_insee",
    })
    with urllib.request.urlopen(f"{IGN_WFS}?{query}", timeout=45) as response:
        doc = json.load(response)
    if doc["crs"]["properties"]["name"] != "urn:ogc:def:crs:EPSG::2154":
        raise ValueError("Expected IGN department outlines in Lambert-93")
    to_wgs84 = Transformer.from_crs(2154, 4326, always_xy=True)
    outlines = {}
    for feature in doc["features"]:
        code = feature["properties"]["code_insee"]
        geom = feature["geometry"]
        # The service timestamp changes on each read. Pin the published geometry instead.
        pin = hashlib.sha256(json.dumps(geom, separators=(",", ":"), sort_keys=True).encode("ascii")).hexdigest()
        if pin != FRENCH_DEPARTMENTS[code] or code in outlines:
            raise ValueError(f"IGN {IGN_LAYER} {code} differs from its reviewed geometry")
        outlines[code] = transform(shape(geom), to_wgs84.transform, interleaved=False)
    if outlines.keys() != FRENCH_DEPARTMENTS.keys():
        raise ValueError("The IGN source did not return all four requested departments")
    return outlines


def polygon_parts(geom):
    if geom.geom_type == "Polygon":
        return [geom]
    return [part for child in getattr(geom, "geoms", ()) for part in polygon_parts(child)]


def changed_parts(parcel, recorded, corrected):
    # A true shared crossing closes each difference component. Choose those that meet the commune
    # over an area, so a detached coarse outline never leaves an artificial gap or enclave.
    return [p for p in polygon_parts(corrected.difference(recorded)) if p.intersection(parcel).area > 0]


def rounded_window(geom):
    west, south, east, north = geom.bounds
    # Leave the cut strictly outside the components at the published coordinate precision.
    return box((math.floor(west * PRECISION) - 1) / PRECISION, (math.floor(south * PRECISION) - 1) / PRECISION,
               (math.ceil(east * PRECISION) + 1) / PRECISION, (math.ceil(north * PRECISION) + 1) / PRECISION)


def french_window(parcel, coarse, current):
    donor, recipient = coarse
    official_donor, official_recipient = current
    changed = (changed_parts(parcel, recipient, official_recipient.intersection(donor))
               + changed_parts(parcel, donor, official_donor.intersection(recipient)))
    if not changed:
        raise ValueError("The recorded departments no longer disagree with IGN on this commune")
    window = rounded_window(union_all([parcel, *changed]))
    overlaps = polygon_parts(donor.intersection(recipient))
    # Include complete overlapping components if the local cut meets them. Ending midway through
    # an overlapping section would create a seam on the artificial frame.
    while touching := [p for p in overlaps if p.intersects(window)]:
        changed.extend(touching)
        overlaps = [p for p in overlaps if p not in touching]
        window = rounded_window(union_all([parcel, *changed]))
    return window, union_all(changed)


def build_french(config, fill, outlines):
    code, effective = config["municipality"], config["effective"]
    target = ROOT / "scripts/histrecon/atoms/data" / config["snapshot"]
    raw = target.read_bytes()
    if hashlib.sha256(raw).hexdigest() != config["snapshotSHA256"]:
        raise ValueError(f"IGN snapshot {target.name} differs from its reviewed geometry")
    parcel, = [shape(f["geometry"]) for f in json.loads(raw)["features"] if f["properties"]["code_insee"] == code]
    parents = config["parents"]
    coarse = [shape_of_row(fill, p, effective) for p in parents]
    departments = [p.split("-")[1] for p in parents]
    current = [outlines[p] for p in departments]
    window, changed = french_window(parcel, coarse, current)
    baseline = [p.intersection(window) for p in coarse]
    revised = [union_all(polygon_parts(base.difference(changed)) + polygon_parts(authority.intersection(changed)))
               for base, authority in zip(baseline, current)]
    # Only the material differences change owner. No gaps, overlap or shifted join may survive the splice.
    if (any(p.is_empty or not p.is_valid for p in revised)
            or revised[0].intersection(revised[1]).area > 1e-12
            or window.difference(union_all(revised)).area > 1e-12):
        raise ValueError(f"IGN splice {code} does not divide the window into two disjoint department faces")
    for base, after, coarse_parent, authority in zip(baseline, revised, coarse, current):
        seam = base.intersection(window.boundary).symmetric_difference(after.intersection(window.boundary))
        joined = coarse_parent.difference(window).union(after)
        if seam.length > 1e-8 or not joined.is_valid or after.intersection(coarse_parent.difference(window)).length <= 0:
            raise ValueError(f"IGN splice {code} is disconnected from its surrounding department")
        if after.intersection(parcel).symmetric_difference(authority.intersection(parcel)).area > 1e-10:
            raise ValueError(f"IGN splice {code} disagrees with current official ownership on the commune")
    # Quantize the partition as a whole. Rounding the two rings independently can turn an
    # IGN crossing into a self-touch or separate ends that must stay joined.
    grid = 1 / PRECISION
    frame = set_precision(window, grid)
    receiving_face = set_precision(revised[1], grid)
    revised = [frame.difference(receiving_face), receiving_face]
    if any(p.is_empty or not p.is_valid for p in revised):
        raise ValueError(f"IGN splice {code} must remain valid at the published precision")
    line = line_merge(revised[0].boundary.intersection(revised[1].boundary).difference(frame.boundary))
    if (line.is_empty or line.geom_type != "LineString" or not line.is_simple
            or not frame.boundary.covers(line.boundary)):
        raise ValueError(f"IGN splice {code} must have a continuous boundary joined to the frame at both ends")
    version = {"units": [geometry(p) for p in revised], "line": geometry(line), "liveLine": geometry(line)}
    # This record only opens on the effective day. The unused first slot preserves the shared
    # two-version format without asserting the pre-transfer boundary, which the dossier carries.
    return {
        "id": f"FR-{code}-{effective}", "municipality": code, "parents": parents,
        "since": effective, "effective": effective, "dateSource": LEGIFRANCE + config["decree"],
        "level": 4, "bbox": list(window.bounds), "liveBbox": list(window.bounds),
        "versions": [copy.deepcopy(version), version], "survey": IGN_SURVEY,
        "source": "IGN ADMIN EXPRESS COG 2026",
        "files": [config["parcelSource"], IGN_WFS + "?SERVICE=WFS&REQUEST=GetCapabilities"],
        "pins": {"layer": IGN_LAYER, "crs": "EPSG:2154",
                 "departments": {p: FRENCH_DEPARTMENTS[p] for p in departments},
                 "communeSnapshot": target.relative_to(ROOT).as_posix(), "sha256": config["snapshotSHA256"]},
    }


if __name__ == "__main__":

    fill_file = "data/hist-admin-fill.js"
    fill = json.loads((ROOT / fill_file).read_text(encoding="utf-8").split("=", 1)[1].strip().rstrip(";"))
    changes = [build(c, fill) for c in TRANSFERS]
    outlines = official_departments()
    changes.extend(build_french(c, fill, outlines) for c in FRENCH_TRANSFERS)
    parents = {}
    for code in {code for c in changes for code in c["parents"]}:
        rows = [(i, row) for i, row in enumerate(fill["feats"]) if row[10] == code]
        if not rows:
            raise ValueError(f"No historical row identified by ISO code {code}")
        parents[code] = {"name": rows[0][1][0], "names": rows[0][1][9],
                         "file": fill_file, "rows": [i for i, _ in rows]}
    result = {"parents": dict(sorted(parents.items())), "changes": changes, "points": pool_vertices(changes)}
    print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
