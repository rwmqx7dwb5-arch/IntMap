"""Read the 1926 CSO survey, pin its source geometries, and separate county boroughs."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

from pyproj import Transformer
from shapely import make_valid, orient_polygons, transform
from shapely.geometry import MultiPolygon, mapping, shape

SERVICE = 'https://services-eu1.arcgis.com/BuS9rtTsYEV5C0xh/ArcGIS/rest/services/'
COUNTIES = 'Census_1926_County_ITM/FeatureServer/2'
URBAN = 'Census_1926_URD_ITM/FeatureServer/1'
COUNTY_FIELDS = ('OBJECTID', 'geo_code', 'geo_label')
URBAN_FIELDS = (*COUNTY_FIELDS, 'geo_code_county')
COUNTY_PIN = 'fbff7cc49fb5afb294bcdd610f6c69f0655f99fac5487611bc8c9be886c9dcf0'
URBAN_PIN = '28d2904250c6417b6346b84f7d7a9cc250d5413f0fcead9d722a55e0129ea4e3'


def query(layer, **args):
    with urlopen(SERVICE + layer + '/query?' + urlencode(args), timeout=180) as response:
        return json.load(response)


def geometry_query(layer, fields, **args):
    doc = query(layer, outFields=','.join(fields), outSR=2157, f='geojson', **args)
    if doc.get('crs', {}).get('properties', {}).get('name') != 'EPSG:2157':
        raise ValueError(f'Expected Irish Transverse Mercator coordinates for {layer}')
    return doc['features']


def verified(features, fields, expected):
    records = [{ 'properties': {k: f['properties'][k] for k in fields},
                 'geometry': f['geometry'] } for f in features]
    records.sort(key=lambda f: f['properties']['OBJECTID'])
    raw = json.dumps(records, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()
    if sha256(raw).hexdigest() != expected:
        raise ValueError('CSO feature geometries and labels do not match the reviewed SHA-256')
    return records


def source():
    ids = sorted(query(COUNTIES, where='1=1', returnIdsOnly='true', f='json')['objectIds'])

    def county_group(group):
        return geometry_query(COUNTIES, COUNTY_FIELDS, where='1=1', objectIds=','.join(map(str, group)))

    # Avoid discarded large ArcGIS responses and retain all islands without clipping.
    groups = [ids[offset:offset + 3] for offset in range(0, len(ids), 3)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        counties = [row for batch in pool.map(county_group, groups) for row in batch]
    boroughs = geometry_query(URBAN, URBAN_FIELDS, where="geo_code IN ('CK01','LK01','WD01')")
    return counties, boroughs


def polygon_parts(geom):
    if geom.geom_type == 'Polygon':
        yield geom
    elif hasattr(geom, 'geoms'):
        for item in geom.geoms:
            yield from polygon_parts(item)


def reconcile(counties, boroughs):
    counties = verified(counties, COUNTY_FIELDS, COUNTY_PIN)
    boroughs = verified(boroughs, URBAN_FIELDS, URBAN_PIN)
    project = Transformer.from_crs(2157, 4326, always_xy=True).transform
    area = {f['properties']['geo_code']: make_valid(shape(f['geometry'])) for f in counties}
    out = []

    def add(code, name, geom):
        polygons = MultiPolygon(list(polygon_parts(geom)))
        if not polygons.is_valid or polygons.is_empty:
            raise ValueError(f'Invalid CSO county or borough geometry: {code}')
        outline = orient_polygons(transform(polygons, project, interleaved=False))
        out.append({'id': code, 'name': name, 'coords': mapping(outline)['coordinates']})

    for borough in boroughs:
        props = borough['properties']
        city = make_valid(shape(borough['geometry']))
        parent = props['geo_code_county']
        if not area[parent].covers(city):
            raise ValueError(f'{parent} fails to contain its independently administered county borough')
        area[parent] = area[parent].difference(city)
        name = props['geo_label'].split(',')[0].removesuffix(' City') + ' County Borough'
        add(props['geo_code'], name, city)

    for county in counties:
        props = county['properties']
        code = props['geo_code']
        name = props['geo_label'].removesuffix(' (excl city)').split(' (formerly')[0]
        if name.startswith('Co '):
            name = 'County ' + name[3:]
        add(code, 'Dublin County Borough' if code == 'DA' else name, area[code])
    if len(out) != 31 or len({row['id'] for row in out}) != 31:
        raise ValueError('Expected 27 administrative counties and four county boroughs')
    return out


def main(destination):
    records = reconcile(*source())
    target = Path(destination)
    temporary = target.with_suffix(f'.{os.getpid()}.tmp')
    temporary.write_text(json.dumps(records, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    temporary.replace(target)


if __name__ == '__main__':
    main(sys.argv[1])
