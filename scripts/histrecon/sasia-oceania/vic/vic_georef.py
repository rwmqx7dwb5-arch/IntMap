import json, sys, math
import numpy as np
from PIL import Image, ImageDraw
S = sys.argv[1]
img = np.asarray(Image.open(S + '/vic-tas/vic-cad.png').convert('RGB')).astype(int)
H, W, _ = img.shape
R, G, B = img[..., 0], img[..., 1], img[..., 2]
sea = (B > 200) & (R < 190)
nb = (R > 230) & (G > 190) & (G < 225) & (B < 185)          # orange neighbours
yellow = (R > 245) & (G > 245) & (B > 180) & (B < 225)
vic = ~sea & ~nb
feats = []
for o in ('0', '1000', '2000'):
    feats += json.load(open(S + '/vic-tas/vp-' + o + '.geojson', encoding='utf8'))['features']
def polys(f):
    g = f['geometry']; return [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
def raster(fx, fy):
    im = Image.new('1', (W, H), 0); d = ImageDraw.Draw(im)
    for f in feats:
        for p in polys(f):
            d.polygon([(fx(x), fy(y)) for x, y in p[0]], fill=1)
    return np.asarray(im)
ys, xs = np.where(vic)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
lon0, lon1, lat0, lat1 = 140.9617, 149.9763, -39.1592, -33.9806
best = None
for proj in ('eq', 'merc'):
    fl = (lambda la: la) if proj == 'eq' else (lambda la: math.degrees(math.log(math.tan(math.pi / 4 + math.radians(la) / 2))))
    a = (x1 - x0) / (lon1 - lon0); b = x0 - a * lon0
    c = (y1 - y0) / (fl(lat0) - fl(lat1)); d = y0 - c * fl(lat1)
    p = [a, b, c, d]
    def iou(p):
        m = raster(lambda x: p[0] * x + p[1], lambda y: p[2] * fl(y) + p[3])
        return (m & vic).sum() / (m | vic).sum()
    cur = iou(p); step = [a * 0.01, 2.0, c * 0.01, 2.0]
    for it in range(6):
        improved = True
        while improved:
            improved = False
            for k in range(4):
                for s in (1, -1):
                    q = list(p); q[k] += s * step[k]; v = iou(q)
                    if v > cur: p, cur, improved = q, v, True
        step = [t / 2 for t in step]
    print(proj, 'IoU', round(cur, 4), p)
    if best is None or cur > best[0]: best = (cur, proj, p)
json.dump({'iou': best[0], 'proj': best[1], 'p': best[2], 'W': W, 'H': H}, open(S + '/vic-tas/vic-georef.json', 'w'))
