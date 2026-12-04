import json, sys
import numpy as np
from PIL import Image
from collections import deque, Counter
S = sys.argv[1]
G = json.load(open(S + '/vic-tas/vic-georef.json'))
a, b, c, d = G['p']
img = np.asarray(Image.open(S + '/vic-tas/vic-cad.png').convert('RGB')).astype(int)
H, W, _ = img.shape
R, Gc, B = img[..., 0], img[..., 1], img[..., 2]
yellow = (R >= 253) & (Gc >= 253) & (abs(B - 207) <= 4)
# connected components of yellow (4-neighbour)
lab = np.zeros((H, W), int); n = 0; sizes = {}
for y0 in range(H):
    for x0 in range(W):
        if yellow[y0, x0] and not lab[y0, x0]:
            n += 1; q = deque([(y0, x0)]); lab[y0, x0] = n; k = 0
            while q:
                y, x = q.popleft(); k += 1
                for yy, xx in ((y+1,x),(y-1,x),(y,x+1),(y,x-1)):
                    if 0 <= yy < H and 0 <= xx < W and yellow[yy, xx] and not lab[yy, xx]:
                        lab[yy, xx] = n; q.append((yy, xx))
            sizes[n] = k
seeds = {'Millewa':(67,60),'Weeah':(70,230),'Karkarooc':(180,215),'Tatchera':(275,250),'Gunbower':(395,230),'Lowan':(75,380),'Borung':(172,390),
 'Kara Kara':(240,400),'Gladstone':(300,340),'Bendigo':(378,365),'Rodney':(450,365),'Moira':(535,330),'Bogong':(650,300),'Benambra':(760,280),
 'Delatite':(600,400),'Talbot':(338,450),'Dalhousie':(445,440),'Anglesey':(510,410),'Wonnangatta':(610,425),'Dargo':(720,500),'Tambo':(785,480),
 'Croajingolong':(870,420),'Follett':(35,440),'Dundas':(120,440),'Ripon':(250,450),'Normanby':(90,500),'Villiers':(170,510),'Hampden':(250,510),
 'Grenville':(318,545),'Grant':(380,555),'Bourke':(430,455),'Evelyn':(520,520),'Mornington':(500,535),'Tanjil':(650,545),'Buln Buln':(600,620),
 'Heytesbury':(235,575),'Polwarth':(330,600)}
name_of = {}
for nm, (x, y) in seeds.items():
    # nearest yellow pixel to the seed
    best = None
    for r in range(0, 25):
        ys, xs = np.where(yellow[max(0,y-r):y+r+1, max(0,x-r):x+r+1])
        if len(ys): best = (ys[0]+max(0,y-r), xs[0]+max(0,x-r)); break
    L = lab[best]
    if L in name_of: print('SEED CLASH', nm, name_of[L])
    name_of[L] = nm; print(nm, sizes[L]) if sizes[L] < 2000 else None
big = sorted([(s, l) for l, s in sizes.items()], reverse=True)[:45]
print('components named', len(name_of), 'largest unnamed:', [(s, l) for s, l in big if l not in name_of][:8])
feats = []
for o in ('0', '1000', '2000'):
    feats += json.load(open(S + '/vic-tas/vp-' + o + '.geojson', encoding='utf8'))['features']
def pip(px, py, ring):
    inside = False; j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > py) != (yj > py) and px < (xj - xi) * (py - yi) / (yj - yi) + xi: inside = not inside
        j = i
    return inside
out = {}
for f in feats:
    g = f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    cnt = Counter(); tot = 0
    for p in polys:
        xs = [q[0] for q in p[0]]; ys = [q[1] for q in p[0]]
        step = max((max(xs)-min(xs)), (max(ys)-min(ys))) / 14 or 0.001
        lon = min(xs) + step/2
        while lon < max(xs):
            lat = min(ys) + step/2
            while lat < max(ys):
                if pip(lon, lat, p[0]) and not any(pip(lon, lat, h) for h in p[1:]):
                    px, py = int(round(a*lon+b)), int(round(c*lat+d))
                    if 0 <= px < W and 0 <= py < H:
                        L = lab[py, px]; tot += 1
                        if L in name_of: cnt[name_of[L]] += 1
                lat += step
            lon += step
    nm = f['properties']['parish_name']
    out[nm] = {'code': f['properties']['parish_code'], 'samples': tot, 'by': dict(cnt)}
json.dump(out, open(S + '/vic-tas/vic-map-membership.json', 'w'), indent=0)
clear = sum(1 for v in out.values() if v['by'] and max(v['by'].values()) >= 0.9 * sum(v['by'].values()))
print('parishes', len(out), 'clear(>=90%)', clear, 'no-samples', sum(1 for v in out.values() if not v['by']))
