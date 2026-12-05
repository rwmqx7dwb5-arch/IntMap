"""Reassemble political county areas from ONS historical census boundary sets."""
import json
import re
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer, datadir
from shapely import is_ccw, make_valid, normalize, transform, union_all
from shapely.geometry import LinearRing, MultiPolygon, Polygon, mapping
from shapely.strtree import STRtree


def faces(geometry):
    if geometry.geom_type == 'Polygon':
        return [geometry] if not geometry.is_empty else []
    if geometry.geom_type in ('MultiPolygon', 'GeometryCollection'):
        return [polygon for part in geometry.geoms for polygon in faces(part)]
    return []


def native_polygon(rings):
    outer, holes = [], []
    for coordinates in rings:
        ring = LinearRing(coordinates)
        target = holes if is_ccw(ring) else outer
        target.extend(faces(make_valid(Polygon(ring))))
    if not outer:
        raise ValueError('No outer rings in ONS boundary')
    assigned = [[] for _ in outer]
    index = STRtree(outer)
    for hole in holes:
        parents = index.query(hole, predicate='covered_by')
        if not len(parents):
            raise ValueError('ONS inner ring is outside all exterior rings')
        parent = min(parents, key=lambda i: outer[i].area)
        assigned[parent].append(hole)
    return union_all([polygon.difference(union_all(assigned[i])) for i, polygon in enumerate(outer)])


def read_layer(folder, config):
    document = json.loads((folder / config['file']).read_text(encoding='utf8'))
    if document['spatialReference']['wkid'] != 27700 or len(document['features']) != config['count']:
        raise ValueError('Unexpected ONS feature count or coordinate reference: ' + config['file'])
    for item in document['features']:
        attrs = item['attributes']
        name = attrs[config['name']].strip()
        yield str(attrs[config['id']]), name, native_polygon(item['geometry']['rings'])


def remove_conflicting_strips(rows, max_area):
    geoms = [polygon for _, _, polygon in rows]
    tree = STRtree(geoms)
    overlaps = [[] for _ in geoms]
    for left, right in tree.query(geoms, predicate='intersects').T:
        if left >= right:
            continue
        conflict = geoms[left].intersection(geoms[right])
        if conflict.area > 0.01:
            overlaps[left].append(conflict)
            overlaps[right].append(conflict)
    total = sum(union_all(parts).area for parts in overlaps) / 2
    if total > max_area:
        raise ValueError(f'Conflicting area {total:.1f} m² exceeds the reviewed source overlap')
    return [(key, name, geom.difference(union_all(overlaps[i]))) for i, (key, name, geom) in enumerate(rows)]


def convert_period(folder, period, to_wgs):
    counties = [row for config in period['counties'] for row in read_layer(folder, config)]
    independent = [row for config in period['independent'] for row in read_layer(folder, config)]
    if period.get('london'):
        # The 1981 statistical tables split the Greater London Council's territory in two.
        member_names = {'INNER LONDON', 'OUTER LONDON'}
        parts = [geom for _, name, geom in counties if name in member_names]
        if len(parts) != len(member_names):
            raise ValueError('ONS must supply both components of Greater London')
        counties = [row for row in counties if row[1] not in member_names]
        counties.append(('greater-london', 'Greater London', union_all(parts)))
    counties = remove_conflicting_strips(counties, period['maxOverlapM2'])
    independent_area = union_all([geom for _, _, geom in independent])
    county_remainders = [(key, name, geom.difference(independent_area)) for key, name, geom in counties]
    # An independently supplied geometry can also appear as a whole administrative aggregate.
    duplicates = sum(geom.area < 0.01 for _, _, geom in county_remainders)
    if duplicates != period['duplicates']:
        raise ValueError('The edition has a different number of duplicated county areas')
    regions = [row for row in county_remainders if row[2].area >= 0.01] + independent
    if len({key for key, _, _ in regions}) != len(regions) or not all(geom.is_valid for _, _, geom in regions):
        raise ValueError('Historical administrative geometries must be distinct and valid')
    union = union_all([geom for _, _, geom in regions])
    dates = period.get('changes', {})
    result = []
    for key, name, geom in sorted(regions):
        display = re.sub(r' AND (THE )?ISLES OF SCILLY$', '', name, flags=re.I)
        effective = dates.get(display.upper(), period['start'])
        projected = transform(normalize(MultiPolygon(faces(geom))), to_wgs, interleaved=False)
        result.append({'id': key, 'name': display, 'start': effective,
                       'coordinates': mapping(projected)['coordinates']})
    return {'units': result, 'extent': transform(union, to_wgs, interleaved=False).bounds,
            'areaKm2': union.area / 1_000_000}


def convert_districts(folder, config, to_wgs):
    rows = list(read_layer(folder, config['geometry']))
    for key in config['independent']:
        if sum(code == key for code, _, _ in rows) != 1:
            raise ValueError('Missing independently administered unit: ' + key)
    rows = remove_conflicting_strips(
        [(code, name, area) for code, name, area in rows if code not in config['independent']],
        config['maxOverlapM2'],
    )
    codes = {code for code, _, _ in rows}
    if len(codes) != len(rows) or not (config['earliest'].keys() | config['names'].keys()) <= codes:
        raise ValueError('District codes differ from the reviewed edition')
    extent = union_all([geom for _, _, geom in rows])
    regions = []
    for code, name, geom in sorted(rows):
        if not geom.is_valid or geom.is_empty:
            raise ValueError('Invalid district boundary: ' + code)
        projection = transform(normalize(MultiPolygon(faces(geom))), to_wgs, interleaved=False)
        regions.append({'id': code, 'name': name, 'coordinates': mapping(projection)['coordinates']})
    return {'units': regions, 'extent': transform(extent, to_wgs, interleaved=False).bounds,
            'areaKm2': extent.area / 1_000_000}


if __name__ == '__main__':
    root, config_path = map(Path, sys.argv[1:3])
    config = json.loads(config_path.read_text(encoding='utf8'))
    datadir.append_data_dir(root)
    projection = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False, only_best=True)

    def wgs84(easting, northing):
        lon, lat = projection.transform(easting, northing, errcheck=True)
        return np.round(lon, 8), np.round(lat, 8)

    result = (convert_districts(root, config, wgs84) if sys.argv[3:] == ['--districts']
              else [convert_period(root, period, wgs84) for period in config['periods']])
    sys.stdout.write(json.dumps(result, ensure_ascii=True, separators=(',', ':')))
