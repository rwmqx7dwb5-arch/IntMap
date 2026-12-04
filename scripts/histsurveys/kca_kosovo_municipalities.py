"""Convert the Kosovo Cadastral Agency's municipality grid to WGS 84."""
import json
import sys
from pathlib import Path

from pyproj import Transformer
from shapely import transform, union_all
from shapely.geometry import mapping, shape

def convert(archive):
    doc = json.loads(archive.read_text(encoding='utf8'))
    # The Geoportal advertises 7392 for its local copy of KOSOVAREF01.
    # Its coordinates have the standard EPSG:9141 easting of 7,500,000 m.
    if doc['crs']['properties']['name'] != 'urn:ogc:def:crs:EPSG::7392':
        raise ValueError('Unknown Kosovo cadastral reference grid')
    project = Transformer.from_crs(9141, 4326, always_xy=True).transform
    geometries, units = [], []
    for index, feature in enumerate(doc['features'], start=1):
        properties = feature['properties']
        if properties['MunID'] != index:
            raise ValueError('The 38 cadastral municipalities must have one polygon each')
        geom = shape(feature['geometry'])
        if geom.geom_type != 'MultiPolygon' or not geom.is_valid or geom.bounds[0] < 7_300_000:
            raise ValueError(f'Unexpected cadastral geometry for municipality {index}')
        geometries.append(geom)
        names = {lang: properties[field] for lang, field in
                 [('sq', 'NameALB'), ('sr', 'NameSRB'), ('en', 'NameENG'), ('tr', 'NameTR')] if properties[field]}
        units.append({'id': str(index), 'name': names['sq'], 'names': names,
                      'coordinates': mapping(transform(geom, project, interleaved=False))['coordinates']})
    if len(units) != 38:
        raise ValueError(f'Expected 38 cadastral municipalities, found {len(units)}')
    whole = union_all(geometries)
    if sum(g.area for g in geometries) - whole.area > 3.0:
        raise ValueError('Municipality polygons overlap beyond the native survey rounding')
    return {'units': units, 'sovereign_bounds': transform(whole, project, interleaved=False).bounds}

if __name__ == '__main__':
    sys.stdout.write(json.dumps(convert(Path(sys.argv[1])), ensure_ascii=True, separators=(',', ':')))

