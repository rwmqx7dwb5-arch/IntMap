"""Vectorize the published 1849 district map at its own 100 m raster sampling."""
import json
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy import ndimage
from shapely import coverage_simplify, get_parts, polygonize, transform
from shapely.geometry import LineString, mapping


# Projected frame and dimensions of the 24 overlapping CartoWeb maps.
WEST, NORTH, CELL = -132000, 286000, 100
SHAPE = (6040, 3360)
# Reference points select named faces. All boundary coordinates come from the map.
SEATS = (
    ('Viana', -8.834, 41.695), ('Braga', -8.427, 41.551),
    ('Porto', -8.611, 41.154), ('Vila Real', -7.746, 41.297),
    ('Bragança', -6.757, 41.806), ('Aveiro', -8.645, 40.635),
    ('Viseu', -7.912, 40.661), ('Guarda', -7.263, 40.537),
    ('Coimbra', -8.416, 40.207), ('Castelo Branco', -7.495, 39.832),
    ('Leiria', -8.807, 39.747), ('Santarém', -8.683, 39.234),
    ('Portalegre', -7.432, 39.294), ('Lisboa', -9.137, 38.716),
    ('Évora', -7.912, 38.573), ('Beja', -7.862, 38.012),
    ('Faro', -7.933, 37.016),
)
ISLANDS = (('Leiria', -9.508, 39.416, 9),)


def pixel(x, y):
    return round((NORTH - y) / CELL), round((x - WEST) / CELL)


def point(col, row):
    return WEST + (col - 0.5) * CELL, NORTH - (row - 0.5) * CELL


def read_contours(source):
    contours = np.zeros(SHAPE, dtype=bool)
    observed = np.zeros_like(contours)
    with ZipFile(source) as archive:
        rasters = sorted(n for n in archive.namelist() if n.endswith('.png'))
        if len(rasters) != 24:
            raise ValueError('Expected all 24 atlas map tiles')
        for name in rasters:
            west, south, east, north = map(float, archive.read(name + '.bounds').decode().split(','))
            with archive.open(name) as image:
                rgb = np.asarray(Image.open(image).convert('RGB'))
            height, width = rgb.shape[:2]
            row, col = pixel(west, north)
            if (abs((east - west) / (width - 1) - CELL) > 0.01
                    or abs((north - south) / (height - 1) - CELL) > 0.01
                    or abs(WEST + col * CELL - west) > 0.1
                    or abs(NORTH - row * CELL - north) > 0.1):
                raise ValueError(name + ' does not match the projected map frame')
            patch = np.s_[row:row + height, col:col + width]
            green = rgb[:, :, 1].astype(np.int16)
            contours[patch] |= (green - rgb[:, :, 2] >= 6) & (green < 190)
            observed[patch] = True
    return contours, observed


def district_regions(contours, observed):
    components, count = ndimage.label(~contours)
    if not np.all(observed[components > 1]):
        raise ValueError('At least one bounded face crosses outside the sampled map')
    sizes = np.bincount(components.ravel())
    source = Transformer.from_crs(4326, 27493, always_xy=True)
    ranks = np.zeros(count + 1, dtype=np.int8)
    ranks[components[0, 0]] = -1
    names = [name for name, _, _ in SEATS]
    for rank, (_, lon, lat) in enumerate(SEATS, start=1):
        row, col = pixel(*source.transform(lon, lat))
        seed = components[row, col]
        if seed < 2 or ranks[seed]:
            raise ValueError('The atlas does not enclose a separate face at ' + names[rank - 1])
        ranks[seed] = rank
    for name, lon, lat, radius in ISLANDS:
        row, col = pixel(*source.transform(lon, lat))
        area = components[row - radius:row + radius + 1, col - radius:col + radius + 1]
        candidates = np.unique(area[area > 1])
        if not len(candidates):
            raise ValueError('No enclosed atlas face at ' + name + ' offshore')
        island = candidates[sizes[candidates].argmax()]
        ranks[island] = names.index(name) + 1
    region = ranks[components]
    unknown = region == 0
    # Restore the centerline between the sampled faces and fill isolated text-glyph holes.
    nearest = ndimage.distance_transform_edt(unknown, return_distances=False, return_indices=True)
    region[unknown] = region[tuple(nearest[:, unknown])]
    return region, names


def district_polygons(region, names):
    vertical = np.column_stack(np.where(region[:, 1:] != region[:, :-1]))
    horizontal = np.column_stack(np.where(region[1:, :] != region[:-1, :]))
    edges = [LineString([point(c + 1, r), point(c + 1, r + 1)]) for r, c in vertical]
    edges.extend(LineString([point(c, r + 1), point(c + 1, r + 1)]) for r, c in horizontal)
    faces = get_parts(polygonize(edges))
    simplified = coverage_simplify(faces, 80)
    to_wgs = Transformer.from_crs(27493, 4326, always_xy=True)
    districts = defaultdict(list)
    for face, outline in zip(faces, simplified):
        seed = face.representative_point()
        rank = region[pixel(seed.x, seed.y)]
        if rank > 0:
            polygons = transform(outline, to_wgs.transform, interleaved=False)
            coords = [[[round(x, 6), round(y, 6)] for x, y in ring] for ring in mapping(polygons)['coordinates']]
            districts[names[rank - 1]].append(coords)
    if set(districts) != set(names):
        raise ValueError('The mainland district roster did not survive polygonization')
    return districts


source = Path(sys.argv[1])
print(json.dumps(district_polygons(*district_regions(*read_contours(source))),
                 ensure_ascii=False, separators=(',', ':')))
