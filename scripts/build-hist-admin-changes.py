"""Build local administrative transfers from a dated municipal survey (pyshp, shapely)."""
import io
import json
import pathlib
import urllib.request
import zipfile

import shapefile
from shapely import intersection, line_merge, union_all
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


if __name__ == "__main__":

    fill_file = "data/hist-admin-fill.js"
    fill = json.loads((ROOT / fill_file).read_text(encoding="utf-8").split("=", 1)[1].strip().rstrip(";"))
    changes = [build(c, fill) for c in TRANSFERS]
    parents = {}
    for code in {code for c in changes for code in c["parents"]}:
        rows = [(i, row) for i, row in enumerate(fill["feats"]) if row[10] == code]
        if not rows:
            raise ValueError(f"No historical row identified by ISO code {code}")
        parents[code] = {"name": rows[0][1][0], "names": rows[0][1][9],
                         "file": fill_file, "rows": [i for i, _ in rows]}
    result = {"parents": dict(sorted(parents.items())), "changes": changes, "points": pool_vertices(changes)}
    print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
