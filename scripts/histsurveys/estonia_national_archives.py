"""Convert the National Archives of Estonia county editions from L-EST97."""
import json
from pathlib import Path
import sys

from pyogrio.raw import read
from pyproj import Transformer
from shapely import MultiPolygon, from_wkb, make_valid, transform
from shapely.geometry import mapping, shape

from cso_ireland import polygon_parts


def boundaries(archive, tartu_file):
    meta, _, geometries, attributes = read(f'zip://{archive.resolve().as_posix()}!{archive.stem}.shp')
    if meta['crs'] != 'EPSG:3301' or list(meta['fields']) != ['ID', 'NIMI'] or len(geometries) != 11:
        raise ValueError(f'Unexpected county edition in {archive.name}')
    counties = {str(name): make_valid(from_wkb(g)) for name, g in zip(attributes[1], geometries)}
    project = Transformer.from_crs(3301, 4326, always_xy=True).transform
    # Both published editions contain all counties, even those withheld from
    # the first-level output. Their bounds enclose the historical country.
    country = MultiPolygon([part for county in counties.values() for part in polygon_parts(county)])
    sovereign_bounds = transform(country, project, interleaved=False).bounds
    dropped = []
    if tartu_file:
        city = shape(json.loads(tartu_file.read_text(encoding='utf-8'))['boundary'])
        if not 21.40 <= city.area / 1e6 <= 21.60:
            raise ValueError('The Tartu city plan disagrees with the contemporary 21.49 km2 official area')
        if not city.is_valid or not counties['Tartu'].covers(city):
            raise ValueError('The surveyed Tartu city must be contained in the archive county outline')
        counties['Tartu'] = counties['Tartu'].difference(city)
        counties['Tartu linn'] = city
        del counties['Harju']
        dropped.append('Harju, 1939: published county polygon includes Tallinn; the municipality layer combines Tallinn with Nõmme before their legal merger.')

    units = []
    for name, original in sorted(counties.items()):
        geom = MultiPolygon(list(polygon_parts(original)))
        if not geom.is_valid or geom.is_empty:
            raise ValueError(f'Invalid county geometry for {name}')
        native = name if name.endswith(' linn') else name + ' maakond'
        units.append({'id': f'{archive.stem}/{name}', 'name': native,
                      'coordinates': mapping(transform(geom, project, interleaved=False))['coordinates']})
    return {'units': units, 'dropped': dropped, 'sovereign_bounds': sovereign_bounds}


if __name__ == '__main__':
    archive, *others = map(Path, sys.argv[1:])
    data = boundaries(archive, others[0] if others else None)
    sys.stdout.write(json.dumps(data, separators=(',', ':')))
