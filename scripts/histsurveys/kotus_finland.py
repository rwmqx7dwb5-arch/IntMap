"""Assemble nine Finnish provinces from the unchanged Kotus parish source coordinates."""
from collections import defaultdict
import json
from pathlib import Path
import sys

from pyogrio.raw import read
from pyproj import CRS, Transformer
from shapely import MultiPolygon, from_wkb, make_valid, transform, union_all
from shapely.geometry import mapping

from cso_ireland import polygon_parts


def province_geometries(path, review):
    meta, ids, geometries, values = read(path, columns=['PITäjÄ', 'NIMI'], encoding='latin1', return_fids=True)
    if not CRS.from_user_input(meta['crs']).equals(CRS.from_epsg(3067), ignore_axis_order=True):
        raise ValueError('Kotus source must use ETRS-TM35FIN')
    properties = dict(zip(meta['fields'], values))
    assignments = {record[0]: record[1:] for record in review['memberships']}
    if len(ids) != len(assignments) or set(ids) != assignments.keys():
        raise ValueError('The Kotus source and its reviewed membership roster differ')
    groups = defaultdict(list)
    for index, oid in enumerate(ids):
        name, code, province = assignments[oid]
        if (name, code) != (properties['NIMI'][index] or '', properties['PITäjÄ'][index] or ''):
            raise ValueError(f'Unexpected Kotus parish identity at feature {oid}')
        if province:
            groups[province].append(make_valid(from_wkb(geometries[index]), method='structure', keep_collapsed=False))
    if groups.keys() != review['provinces'].keys():
        raise ValueError('The reviewed Kotus provincial roster is incomplete')
    project = Transformer.from_crs(3067, 4326, always_xy=True).transform
    for key in sorted(groups):
        geom = MultiPolygon(list(polygon_parts(union_all(groups[key]))))
        if geom.is_empty or not geom.is_valid:
            raise ValueError(f'Invalid union for province {key}')
        coords = mapping(transform(geom, project, interleaved=False))['coordinates']
        yield {'id': key, 'coords': coords}


if __name__ == '__main__':
    source, manifest = map(Path, sys.argv[1:])
    review = json.loads(manifest.read_text(encoding='utf-8'))
    output = list(province_geometries(source, review))
    sys.stdout.write(json.dumps(output, separators=(',', ':')))
