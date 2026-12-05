"""Dissolve the original ISTAT province polygons along the published regional roster."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from pyogrio.raw import read
from pyproj import CRS
from pyproj.transformer import TransformerGroup
from shapely import from_wkb, make_valid, normalize, transform, union_all
from shapely.geometry import MultiPolygon, mapping


def province_shapes(path, work):
    with ZipFile(path) as source:
        base, = [name[:-4] for name in source.namelist() if name.lower().endswith('.shp')]
        stem = work / path.stem
        for suffix in ('.shp', '.shx', '.dbf', '.prj'):
            stem.with_suffix(suffix).write_bytes(source.read(base + suffix))
    metadata, _, wkb, (codes,) = read(stem.with_suffix('.shp'), columns=['COD_PROV'])
    if CRS.from_user_input(metadata['crs']).to_epsg() != 23032 or len(set(codes)) != len(codes):
        raise ValueError(f'Unexpected CRS or duplicate province code in {path.name}')
    return {int(code): make_valid(from_wkb(raw)) for code, raw in zip(codes, wkb)}


def polygons(shape):
    if shape.geom_type == 'Polygon':
        return [shape] if not shape.is_empty else []
    if shape.geom_type in ('MultiPolygon', 'GeometryCollection'):
        return [polygon for child in shape.geoms for polygon in polygons(child)]
    return []


def regions(path, year, roster, work):
    provinces = province_shapes(path, work)
    groups = {key: list(codes) for key, _, codes in roster['regions']}
    for entry in roster['addedProvinces']:
        if entry['from'] <= year:
            groups[entry['region']].append(entry['code'])
    membership = [code for codes in groups.values() for code in codes]
    if len(set(membership)) != len(membership) or set(membership) != provinces.keys():
        raise ValueError(f'The reviewed regional roster does not match {path.name}')
    shapes = {key: normalize(MultiPolygon(polygons(union_all([provinces[code] for code in codes]))))
              for key, codes in groups.items()}
    if any(g.is_empty or not g.is_valid for g in shapes.values()):
        raise ValueError(f'Invalid regional polygon in {path.name}')
    return shapes


def compile_editions(roster, paths):
    with TemporaryDirectory(prefix='intmap-istat-regions-') as work:
        editions = [regions(path, entry['year'], roster, Path(work))
                    for path, entry in zip(paths, roster['editions'], strict=True)]
    original, *later = editions
    if any(not geometry.equals(edition[key]) for edition in later for key, geometry in original.items()):
        raise ValueError('At least one regional boundary differs between the reviewed census editions')
    # The archive projection files and its 2008 source geometry agree on ED50.
    # EPSG 1133 reproduces the datum conversion in ISTAT's paired 2008 editions.
    options = TransformerGroup(23032, 4326, always_xy=True, allow_ballpark=False).transformers
    datum_operation = {'authority': 'EPSG', 'code': 1133}
    projection = next(option.transform for option in options if
                      any(step.to_json_dict().get('id') == datum_operation for step in option.operations))
    extent = transform(union_all(list(original.values())), projection, interleaved=False).bounds
    return {
        'extent': extent,
        'units': [{'id': key, 'name': name,
                   'coordinates': mapping(transform(original[key], projection, interleaved=False))['coordinates']}
                  for key, name, _ in roster['regions']],
    }


if __name__ == '__main__':
    config, *archives = map(Path, sys.argv[1:])
    result = compile_editions(json.loads(config.read_text(encoding='utf8')), archives)
    sys.stdout.write(json.dumps(result, ensure_ascii=True, separators=(',', ':')))
