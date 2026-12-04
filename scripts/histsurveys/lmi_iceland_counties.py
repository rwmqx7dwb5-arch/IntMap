"""Dissolve the 1948 National Land Survey municipalities into their legal districts."""
import json
import sys
from collections import defaultdict
from pathlib import Path

from pyproj import Transformer
from shapely import MultiPolygon, coverage_is_valid, make_valid, transform, union_all
from shapely.geometry import Point, Polygon, mapping, shape


def polygon_parts(geometry):
    if geometry.geom_type == 'Polygon':
        yield geometry
    elif geometry.geom_type in ('MultiPolygon', 'GeometryCollection'):
        for part in geometry.geoms:
            yield from polygon_parts(part)


def restored_archipelago(geometry, coast):
    # The gridded AMS mosaic is already georeferenced in EPSG:3057.
    west, north, step = coast['raster']
    water = Polygon([(west + (x + 0.5) * step, north - (y + 0.5) * step)
                     for x, y in coast['waterClipPixels']])
    surtsey = Point(*Transformer.from_crs(4326, 3057, always_xy=True).transform(-20.6037, 63.3027))
    parts = list(polygon_parts(geometry))
    dated_island = [part for part in parts if part.covers(surtsey)]
    if len(dated_island) != 1 or not water.is_valid:
        raise ValueError('Vestmannaeyjar is inconsistent with the surveyed coastline')
    restored = MultiPolygon([part for part in parts if part not in dated_island]).difference(water)
    removed_km2 = (geometry.area - restored.area) / 1e6
    if not 3.5 <= removed_km2 <= 3.7:
        raise ValueError(f'Unexpected post-1948 coastline area: {removed_km2:.3f} km²')
    return restored


def convert(archive, review):
    source = json.loads(archive.read_text(encoding='utf8'))
    if source['crs']['properties']['name'] != 'urn:ogc:def:crs:EPSG::3057':
        raise ValueError('Expected the Icelandic National Grid EPSG:3057')
    municipalities = {}
    for feature in source['features']:
        properties = feature['properties']
        code = str(properties['nrsveitarfelags'])
        if code in municipalities or not properties['ar'].startswith('1948-12-31T'):
            raise ValueError(f'Unexpected municipality record: {code}')
        municipalities[code] = make_valid(shape(feature['geometry']))
    if len(municipalities) != 229:
        raise ValueError(f'Expected 229 municipalities, found {len(municipalities)}')

    municipalities['8000'] = restored_archipelago(municipalities['8000'], review['vestmannaeyjar'])
    project = Transformer.from_crs(3057, 4326, always_xy=True).transform
    country = MultiPolygon([part for geometry in municipalities.values() for part in polygon_parts(geometry)])
    sovereign_bounds = transform(country, project, interleaved=False).bounds
    groups = {}
    rows = []

    for start, end in zip(review['changeDates'], review['changeDates'][1:]):
        members = defaultdict(list)
        for code in municipalities:
            town = review['independentTowns'].get(code)
            independent = town and town['start'] <= start
            group = code if independent else review['countyCodeByMunicipality'].get(code, code[:-2])
            members[group].append(code)
        geometry_by_group = {}
        for group, codes in members.items():
            reviewed = review['unconfirmedBefore'].get(group)
            if reviewed and start < reviewed:
                continue
            geometry = MultiPolygon(list(polygon_parts(union_all([municipalities[code] for code in codes]))))
            if geometry.is_empty or not geometry.is_valid:
                raise ValueError(f'Invalid {group} geometry at {start}')
            geometry_by_group[group] = geometry
            # The same group and municipality set carries the same boundary on both sides of an unrelated law.
            key = (group, tuple(sorted(codes)))
            if key in groups:
                groups[key]['end'] = end
                continue
            name = review['countyNames'][group] if group in review['countyNames'] else review['independentTowns'][group]['name']
            row = {'id': f'1948/{group}/{start}', 'name': name, 'start': start, 'end': end,
                   'coordinates': mapping(transform(geometry, project, interleaved=False))['coordinates']}
            groups[key] = row
            rows.append(row)
        if not coverage_is_valid(list(geometry_by_group.values())):
            raise ValueError(f'Districts overlap or have invalid shared edges at {start}')
    return {'units': rows, 'sovereign_bounds': sovereign_bounds}


if __name__ == '__main__':
    archive, review = map(Path, sys.argv[1:])
    result = convert(archive, json.loads(review.read_text(encoding='utf8')))
    sys.stdout.write(json.dumps(result, ensure_ascii=True, separators=(',', ':')))
