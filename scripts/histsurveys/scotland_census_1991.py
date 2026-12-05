"""Build the 1991 Scottish legal tiers from the National Records output areas."""
import csv
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
from pyproj import Transformer, datadir
from shapely import normalize, transform, union_all
from shapely.geometry import MultiPolygon, mapping
from ons_england_wales_counties import faces, native_polygon


def read_districts(folder, edition):
    with zipfile.ZipFile(folder / 'CATT_lookup_tables.zip') as crosswalk:
        with crosswalk.open('1991OA_CATT2.CSV') as data:
            codes = [row['OA_1991'] for row in csv.DictReader(io.TextIOWrapper(data, encoding='ascii'))]
    districts = {code[2:]: code[:4] for code in codes}
    if len(districts) != len(codes):
        raise ValueError('An output-area code has multiple geographical assignments')

    partition, seen = defaultdict(list), set()
    for batch in edition['areas']:
        document = json.loads((folder / f"{batch['first']}.json").read_bytes())
        features = document['features']
        ids = [f['attributes']['objectid'] for f in features]
        if document['spatialReference']['wkid'] != 27700 or len(ids) != batch['count']:
            raise ValueError('Unexpected National Records of Scotland batch')
        if ids != sorted(set(ids)) or ids[0] != batch['first'] or ids[-1] != batch['last'] or seen.intersection(ids):
            raise ValueError('Output area IDs are repeated or outside the pinned batch')
        seen.update(ids)
        for feature in features:
            attrs = feature['attributes']
            code = attrs['o91_code']
            if code == edition['unassigned']['code'] and attrs['objectid'] == edition['unassigned']['id']:
                continue
            district = districts.get(code)
            if district is None:
                raise ValueError('Output area has no reviewed district: ' + code)
            partition[district].append(native_polygon(feature['geometry']['rings']))

    expected = {district for parent in edition['regions'].values() for district in parent['members']}
    if len(seen) != edition['rawAreas'] or set(partition) != expected:
        raise ValueError('Incomplete Scottish census geography')
    return {code: union_all(shapes) for code, shapes in partition.items()}


def assemble(folder, edition):
    datadir.append_data_dir(folder)
    projection = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False, only_best=True)

    def wgs84(easting, northing):
        lon, lat = projection.transform(easting, northing, errcheck=True)
        return np.round(lon, 8), np.round(lat, 8)

    districts = read_districts(folder, edition)
    output = {'regions': [], 'districts': []}

    def emit(target, code, name, geom):
        if geom.is_empty or not geom.is_valid:
            raise ValueError('Invalid legal area: ' + name)
        projected = transform(normalize(MultiPolygon(faces(geom))), wgs84, interleaved=False)
        output[target].append({'id': code, 'name': name, 'coordinates': mapping(projected)['coordinates']})

    for code, region in edition['regions'].items():
        members = region['members']
        emit('regions', code, region['name'], union_all([districts[member] for member in members]))
        if len(members) > 1:
            for member, name in members.items():
                emit('districts', member, name, districts[member])

    output['extent'] = transform(union_all(list(districts.values())), wgs84, interleaved=False).bounds
    return output


if __name__ == '__main__':
    folder, manifest = map(Path, sys.argv[1:])
    config = json.loads(manifest.read_text(encoding='utf8'))
    sys.stdout.write(json.dumps(assemble(folder, config), ensure_ascii=True, separators=(',', ':')))
