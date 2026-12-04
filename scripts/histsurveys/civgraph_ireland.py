"""Dissolve documented county and county borough membership in Civgraph ward maps."""
import json
from pathlib import Path
import sys

import numpy as np
from pyogrio.raw import read
from pyproj import Transformer
import shapely as shp
from shapely.geometry import mapping

from cso_ireland import polygon_parts


def county_geometry(source, county_names):
    columns = ['COUNTY', 'CONTAE', 'WARDORDED']
    _, ids, _, counties = read(source, columns=['COUNTY'], read_geometry=False, return_fids=True)
    meta, _, wkb, data = read(source, columns=columns, fids=ids[np.isin(counties[0], county_names)])
    source_crs = meta['crs']
    if source_crs is None:
        raise ValueError(f'{source}: missing coordinate reference system')
    project = Transformer.from_crs(source_crs, 4326, always_xy=True).transform
    attrs = dict(zip(meta['fields'], data))
    geom = shp.make_valid(shp.from_wkb(wkb), method='structure', keep_collapsed=False)
    for county in county_names:
        same = attrs['COUNTY'] == county
        names = set(attrs['CONTAE'][same])
        if len(names) != 1 or set(attrs['WARDORDED'][same]) - {'DED', 'WARD'}:
            raise ValueError(f'{source}: missing county or inconsistent labels for {county}')
        irish_name = names.pop()
        county_area = shp.union_all(geom[same & (attrs['WARDORDED'] == 'DED')])
        borough_area = shp.union_all(geom[same & (attrs['WARDORDED'] == 'WARD')])
        for tier, area in [('county', county_area.difference(borough_area)), ('borough', borough_area)]:
            if area.is_empty and tier == 'borough':
                continue
            outline = shp.MultiPolygon(list(polygon_parts(area)))
            if outline.is_empty or not outline.is_valid:
                raise ValueError(f'{source}: invalid dissolved {county} {tier}')
            outline = shp.transform(outline, project, interleaved=False)
            yield {'county': county, 'irish': irish_name, 'tier': tier, 'coords': mapping(outline)['coordinates']}


if __name__ == '__main__':
    path, *counties = sys.argv[1:]
    sys.stdout.write(json.dumps(list(county_geometry(Path(path), counties)), ensure_ascii=True, separators=(',', ':')))
