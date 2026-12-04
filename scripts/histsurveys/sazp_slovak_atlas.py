"""Resolve the Atlas's Slovak districts into the historical administrative regions."""
from collections import defaultdict
import json
from pathlib import Path
import sys

from pyproj import Transformer
from shapely import make_valid, MultiPolygon, transform, unary_union
from shapely.geometry import mapping, shape

from cso_ireland import polygon_parts

WEST = 'Západoslovenský kraj'
CENTRE = 'Stredoslovenský kraj'
EAST = 'Východoslovenský kraj'


def read(cache, number):
    path = cache / f'{number}.geojson'
    document = json.loads(path.read_text(encoding='utf-8'))
    if document['type'] != 'FeatureCollection':
        raise ValueError(f'Unexpected Atlas response for layer {number}')
    project = Transformer.from_crs(4326, 5514, always_xy=True).transform
    return [(f['properties'], make_valid(transform(shape(f['geometry']), project, interleaved=False)))
            for f in document['features']]


def rows(cache):
    six = read(cache, 83)
    regions = {record['KRAJ']: geom for record, geom in read(cache, 89)}
    if len(six) != 6 or set(regions) != {WEST, CENTRE, EAST}:
        raise ValueError('Unexpected regional roster')
    for record, geom in six:
        yield f"83/{record['OBJECTID']}", record['KRAJE'] + ' kraj', 'six', geom

    # The contemporary district layer fixes the map basis before the later
    # first-level transfers. The Atlas regions independently verify each
    # district's affiliation. The later polygons omit the cited local changes.
    groups = defaultdict(list)
    districts = read(cache, 87)
    for _, geom in districts:
        owner = max(regions, key=lambda name: geom.intersection(regions[name]).area)
        if geom.intersection(regions[owner]).area < geom.area * 0.995:
            raise ValueError('A 1960 district cannot be assigned to its contemporaneous region')
        groups[owner].append(geom)
    if {name: len(items) for name, items in groups.items()} != {WEST: 13, CENTRE: 12, EAST: 9}:
        raise ValueError('Unexpected 1960 district roster by region')
    west, centre, east = [unary_union(groups[region]) for region in (WEST, CENTRE, EAST)]

    # The 13 polygons of the original independent city and the 5 districts of
    # the enlarged city are two published surveys of the same outer boundary.
    city_parts = [geom for record, geom in read(cache, 88) if record['AA'] == 'okres Bratislava-mesto']
    district_parts = [geom for _, geom in read(cache, 100)]
    city_check = unary_union(city_parts)
    city = max(groups[WEST], key=lambda district: district.intersection(city_check).area)
    if city.symmetric_difference(city_check).area > 0.6e6:
        raise ValueError('The city in the 1960 district layer disagrees with the independent-city survey')
    extended = unary_union(district_parts).intersection(west)
    if len(city_parts) != 13 or len(district_parts) != 5 or not 187e6 < city.area < 189e6 or not 367e6 < extended.area < 370e6:
        raise ValueError('The two Bratislava outlines disagree with the administrative editions')
    if city.difference(extended).area > 0.2e6:
        raise ValueError('Too much of the original city lies outside its later limits')
    surrounding = west.difference(city)
    enlarged_surrounding = west.difference(extended)

    yield '87/west', WEST, 'westernBeforeCapital', west
    yield '87/centre', CENTRE, 'other1960', centre
    yield '87/east', EAST, 'other1960', east
    yield '87-88/west', WEST, 'westernBeforeAbolition', surrounding
    yield '87-88/bratislava', 'Bratislava', 'capitalBeforeExpansion', city
    yield '87-88/west', WEST, 'westernBeforeExpansion', surrounding
    yield '87-100/west', WEST, 'westernAfterExpansion', enlarged_surrounding
    yield '87/centre', CENTRE, 'centralAfterRestoration', centre
    yield '89/east', EAST, 'eastAfterRestoration', regions[EAST]
    yield '100/bratislava', 'Bratislava', 'capitalAfterExpansion', extended


def generate(cache):
    to_wgs84 = Transformer.from_crs(5514, 4326, always_xy=True).transform
    results = []
    for id_, name, period, geom in rows(cache):
        geom = MultiPolygon(list(polygon_parts(geom)))
        if not geom.is_valid or geom.is_empty:
            raise ValueError(f'Invalid outline for {id_}')
        wgs84 = transform(geom, to_wgs84, interleaved=False)
        results.append({'id': id_, 'name': name, 'period': period, 'coords': mapping(wgs84)['coordinates']})
    return results


if __name__ == '__main__':
    sys.stdout.write(json.dumps(generate(Path(sys.argv[1])), separators=(',', ':')))
