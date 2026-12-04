"""Assemble nine Finnish provinces from the unchanged Kotus parish source coordinates."""
from collections import defaultdict
import json
from pathlib import Path
import sys

from pyogrio.raw import read
from pyproj import CRS, Transformer
from shapely import MultiPolygon, from_wkb, make_valid, transform, union_all
from shapely.geometry import Polygon, mapping, shape

from cso_ireland import polygon_parts


def reviewed_parishes(path, review):
    meta, ids, geometries, values = read(path, columns=['PITäjÄ', 'NIMI'], encoding='latin1', return_fids=True)
    if not CRS.from_user_input(meta['crs']).equals(CRS.from_epsg(3067), ignore_axis_order=True):
        raise ValueError('Kotus source must use ETRS-TM35FIN')
    properties = dict(zip(meta['fields'], values))
    assignments = {record[0]: record[1:] for record in review['memberships']}
    if len(ids) != len(assignments) or set(ids) != assignments.keys():
        raise ValueError('The Kotus source and its reviewed membership roster differ')
    for index, oid in enumerate(ids):
        name, code, province = assignments[oid]
        if (name, code) != (properties['NIMI'][index] or '', properties['PITäjÄ'][index] or ''):
            raise ValueError(f'Unexpected Kotus parish identity at feature {oid}')
        if province:
            yield name, code, province, make_valid(from_wkb(geometries[index]), method='structure', keep_collapsed=False)


def county_geometries(parishes, review, supplemental, national_border, postwar):
    grouping = defaultdict(list)
    to_tm35 = Transformer.from_crs(4326, 3067, always_xy=True).transform
    kuusankoski = Polygon([tuple(map(float, xy.split(','))) for xy in supplemental.split()])
    kuusankoski = transform(kuusankoski, to_tm35, interleaved=False)
    if not kuusankoski.is_valid:
        raise ValueError('Invalid Kuusankoski municipality in the reviewed SAPO record')

    for _, _, province, geom in parishes:
        if province == 'Viipurin':
            # Kuusankoski formed from both parishes in 1921 and initially belonged to Uusimaa.
            grouping['Uudenmaan'].append(geom.intersection(kuusankoski))
            geom = geom.difference(kuusankoski)
        grouping[province].append(geom)

    if grouping.keys() != review['provinces'].keys():
        raise ValueError('The reviewed Kotus provincial roster is incomplete')
    prewar = {k: union_all(parts) for k, parts in grouping.items()}
    yield 1938, prewar

    _, _, country, _ = read(national_border)
    retained = from_wkb(country[0])
    if len(country) != 1 or not retained.is_valid:
        raise ValueError('Expected one valid country outline from the National Land Survey')
    eastern = ('Viipurin', 'Kuopion', 'Oulun', 'Lapin')
    counties = {k: p.intersection(retained) if k in eastern else p for k, p in prewar.items()}
    transferred = set(postwar['transferredParishes'])
    matches = [(code, g) for _, code, province, g in parishes if province == 'Uudenmaan' and code in transferred]
    if {code for code, _ in matches} != transferred:
        raise ValueError('Missing a parish named in the 1949 transfer from Uusimaa')
    transfer = union_all([g for _, g in matches] + [kuusankoski]).intersection(prewar['Uudenmaan'])
    lease = shape(postwar['leaseBoundary'])
    if not lease.is_valid:
        raise ValueError('Invalid Porkkala lease outline from NLS sheet F3')
    counties['Uudenmaan'] = counties['Uudenmaan'].difference(union_all([transfer, lease]))
    counties['Kymen'] = union_all([counties.pop('Viipurin'), transfer])
    yield 1950, counties


def province_geometries(parishes, review, supplemental, country, postwar):
    project = Transformer.from_crs(3067, 4326, always_xy=True).transform
    for year, counties in county_geometries(parishes, review, supplemental, country, postwar):
        for key, original in sorted(counties.items()):
            geom = MultiPolygon(list(polygon_parts(original)))
            if geom.is_empty or not geom.is_valid:
                raise ValueError(f'Invalid union for province {key} in {year}')
            coords = mapping(transform(geom, project, interleaved=False))['coordinates']
            yield {'id': key, 'year': year, 'coords': coords}


if __name__ == '__main__':
    source, manifest, auxiliary, country, later = map(Path, sys.argv[1:])
    review = json.loads(manifest.read_text(encoding='utf-8'))
    postwar = json.loads(later.read_text(encoding='utf-8'))
    supplemental = auxiliary.read_text(encoding='utf-8')
    output = list(province_geometries(list(reviewed_parishes(source, review)), review, supplemental, country, postwar))
    sys.stdout.write(json.dumps(output, separators=(',', ':')))
