"""MakeHuman/MPFB2 body (CC0 data, as used by Anny) with macro phenotype blending.
Macro target weights follow MakeHuman: each target is the product of the
interpolation weights of its gender, age, muscle, weight (and height/proportions).
usage: python mh_body.py  -> writes viewer JSONs to /tmp/viz/b_*.json"""
import gzip, json, os, sys, numpy as np
ROOT = os.environ.get('MPFB2', '/tmp/annyx/anny/data/mpfb2')
MD = ROOT + '/targets/macrodetails'

def load_obj(path):
  V, F, G, g = [], [], [], None
  for l in open(path):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '):
      F.append([int(t.split('/')[0]) - 1 for t in l.split()[1:]]); G.append(g)
  return np.array(V), F, G

_tcache = {}
def target(name):
  if name not in _tcache:
    p = f'{MD}/{name}.target.gz'
    a = np.loadtxt(gzip.open(p, 'rt'), comments='#', ndmin=2) if os.path.exists(p) else np.zeros((0, 4))
    if a.size == 0: a = np.zeros((0, 4))
    _tcache[name] = (a[:, 0].astype(int), a[:, 1:4])
  return _tcache[name]

def interp(v, anchors, names):
  w = dict.fromkeys(names, 0.0)
  v = min(max(v, anchors[0]), anchors[-1])
  for i in range(len(anchors) - 1):
    if anchors[i] <= v <= anchors[i + 1]:
      t = (v - anchors[i]) / (anchors[i + 1] - anchors[i]); w[names[i]] += 1 - t; w[names[i + 1]] += t; break
  return w

def age_value(years):  # MakeHuman: 1 r → 0, 11 → 0.1875, 25 → 0.5, 90 → 1
  pts = [(1, 0), (11, 0.1875), (25, 0.5), (90, 1.0)]
  if years <= 1: return 0.0
  for (a0, v0), (a1, v1) in zip(pts, pts[1:]):
    if years <= a1: return v0 + (v1 - v0) * (years - a0) / (a1 - a0)
  return 1.0

def body(V0, gender=1.0, age=25, muscle=0.5, weight=0.5, height=0.5, proportions=0.5, race=None):
  race = race or {'caucasian': 1.0}
  rs = sum(race.values()); race = {k: v / rs for k, v in race.items()}
  wg = {'female': 1 - gender, 'male': gender}
  wa = interp(age_value(age), [0, 0.1875, 0.5, 1], ['baby', 'child', 'young', 'old'])
  wm = interp(muscle, [0, 0.5, 1], ['minmuscle', 'averagemuscle', 'maxmuscle'])
  if muscle > 1: wm['maxmuscle'] = 1 + 2 * (muscle - 1)
  ww = interp(weight, [0, 0.5, 1], ['minweight', 'averageweight', 'maxweight'])
  if weight > 1: ww['maxweight'] = 1 + 2 * (weight - 1)  # mírná extrapolace pro obezitu
  wh = {'minheight': max(0, 1 - 2 * height), 'maxheight': max(0, 2 * height - 1)}
  wp = {'uncommonproportions': max(0, 1 - 2 * proportions), 'idealproportions': max(0, 2 * proportions - 1)}
  V = V0.copy()
  def add(name, w):
    if w < 1e-6: return
    i, d = target(name); V[i] += w * d
  for g, a, r in [(g, a, r) for g in wg for a in wa for r in race]: add(f'{r}-{g}-{a}', wg[g] * wa[a] * race[r])
  for g in wg:
    for a in wa:
      for m in wm:
        for w in ww:
          base = wg[g] * wa[a] * wm[m] * ww[w]
          if base < 1e-6: continue
          add(f'universal-{g}-{a}-{m}-{w}', base)
          for h in wh: add(f'height/{g}-{a}-{m}-{w}-{h}', base * wh[h])
          for p in wp: add(f'proportions/{g}-{a}-{m}-{w}-{p}', base * wp[p])
  return V

if __name__ == '__main__':
  V0, F, G = load_obj(ROOT + '/3dobjs/base.obj')
  bodyF = [f for f, g in zip(F, G) if g == 'body']
  used = np.unique(np.concatenate(bodyF)); rm = -np.ones(len(V0), int); rm[used] = np.arange(len(used))
  presets = {
    'muz': dict(gender=1, age=30), 'zena': dict(gender=0, age=28),
    'hubeny': dict(gender=1, age=25, weight=0.1, muscle=0.3), 'silny': dict(gender=1, age=32, weight=0.6, muscle=1.2),
    'obezni': dict(gender=0.0, age=45, weight=1.35, muscle=0.4), 'stary': dict(gender=1, age=78, weight=0.45, muscle=0.25),
    'dite': dict(gender=0.5, age=8), 'afr': dict(gender=1, age=28, race={'african': 1}),
  }
  col = {'afr': '#7a4b36'}
  for n, p in presets.items():
    V = body(V0, **p) * 100  # dm → mm
    V[:, 1] -= V[used, 1].min()
    json.dump({'parts': [{'positions': np.round(V[used], 2).tolist(), 'faces': [rm[f].tolist() for f in bodyF], 'color': col.get(n, '#d8a98f'), 'rough': .55}]}, open(f'/tmp/viz/b_{n}.json', 'w'))
    print(n, 'height mm', round(np.ptp(V[used, 1])))
