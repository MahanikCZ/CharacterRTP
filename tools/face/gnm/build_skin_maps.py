"""UV hlavy GNM a mapy oblastí kůže (hlava i tělo) pro textury.
Výstup:
  src/assets/gnm_uv.bin          Float32 [quad][roh][u, v] (u včetně posunu dlaždice UDIM: 1001 → 0, 1002 → 1, …)
  src/assets/skin/head_regions_1.png  R nos, G tváře, B rty                  (UV hlavy, dlaždice 1001)
  src/assets/skin/head_regions_2.png  R pod očima, G víčka a okolí očí, B čelo a obočí
  src/assets/skin/head_regions_3.png  R uši, G brada, B T-zóna (čelo, nos, brada: mastnější kůže)
  src/assets/skin/body_regions_1.png  R dvorce bradavek, G nehty, B rozkrok  (UV MakeHumanu)
  src/assets/skin/body_regions_2.png  R lokty a kolena
Bez kanálu alfa: prohlížeče i enginy s ním zacházejí různě (předem vynásobená barva).
Oblasti hlavy jsou skupiny vrcholů modelu GNM, změkčené po povrchu, takže sedí
na každý tvar obličeje. usage: python build_skin_maps.py (spouštět z kořene repozitáře)"""
import sys, os, numpy as np
from PIL import Image, ImageFilter
from gnm.shape import gnm_numpy
sys.path.insert(0, 'tools/body'); import mh_body as mb

S = 1024
def raster(tris_uv, tris_val, size=S):
  """tris_uv (n,3,2) v 0–1, tris_val (n,3,c) → obraz (size,size,c) a maska pokrytí."""
  c = tris_val.shape[2]; img = np.zeros((size, size, c), np.float32); cov = np.zeros((size, size), bool)
  P = tris_uv * [size, size]; P[..., 1] = size - P[..., 1]
  for t in range(len(P)):
    p = P[t]; x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int)
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size - 1), min(y1, size - 1)
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    a, b, cc = p
    d = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1])
    if abs(d) < 1e-12: continue
    l1 = ((b[1] - cc[1]) * (xs - cc[0]) + (cc[0] - b[0]) * (ys - cc[1])) / d
    l2 = ((cc[1] - a[1]) * (xs - cc[0]) + (a[0] - cc[0]) * (ys - cc[1])) / d
    l3 = 1 - l1 - l2
    m = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
    if not m.any(): continue
    val = l1[..., None] * tris_val[t, 0] + l2[..., None] * tris_val[t, 1] + l3[..., None] * tris_val[t, 2]
    sub = img[y0:y1 + 1, x0:x1 + 1]; sub[m] = val[m]; cov[y0:y1 + 1, x0:x1 + 1] |= m
  return img, cov
def dilate(img, cov, n=8):
  """Rozšíří hodnoty za okraj ostrovů UV (aby na švech nevznikly tmavé čáry)."""
  img = img.copy(); cov = cov.copy()
  for _ in range(n):
    acc = np.zeros_like(img); cnt = np.zeros(cov.shape, np.float32)
    for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
      sh = np.roll(np.roll(img, dy, 0), dx, 1); sc = np.roll(np.roll(cov, dy, 0), dx, 1)
      acc += sh * sc[..., None]; cnt += sc
    new = (~cov) & (cnt > 0)
    img[new] = acc[new] / cnt[new][:, None]; cov |= new
  return img
def smooth_vertex(vals, quads, it=6):
  nb = [[] for _ in range(len(vals))]
  for q in quads:
    for k in range(4): nb[q[k]].append(q[(k + 1) % 4]); nb[q[(k + 1) % 4]].append(q[k])
  nb = [np.array(sorted(set(x)), int) for x in nb]
  for _ in range(it):
    vals = np.array([0.5 * vals[i] + 0.5 * vals[n].mean(0) if len(n) else vals[i] for i, n in enumerate(nb)])
  return vals
def save(img, path):
  img = np.clip(img, 0, 1)
  if img.shape[2] < 3: img = np.concatenate([img, np.zeros(img.shape[:2] + (3 - img.shape[2],), img.dtype)], 2)
  Image.fromarray((img * 255).astype(np.uint8), 'RGB').save(path, optimize=False)

# ---------- hlava ----------
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
Q = np.asarray(g.quads); qu = np.asarray(g.quad_uvs).astype(np.float32); tile = np.asarray(g.quad_udim_tiles)
uv = qu.copy(); uv[..., 0] += (tile - 1001)[:, None]
uv.astype(np.float32).tofile('src/assets/gnm_uv.bin')
M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(np.float32)
forehead = np.maximum.reduce([M('forehead_region'), M('left_brow_region'), M('middle_brow_region'), M('right_brow_region')])
regions_a = [M('nose_region'), np.maximum.reduce([M('left_cheek_region'), M('right_cheek_region'), M('left_zygomatic_region'), M('right_zygomatic_region')]),
             np.maximum(M('upper_lip'), M('lower_lip'))]
regions_b = [np.maximum(M('left_infraorbital_region'), M('right_infraorbital_region')), np.maximum(M('left_orbital_region'), M('right_orbital_region')), forehead]
regions_c = [M('ears'), M('chin_region'), np.maximum.reduce([forehead, M('nose_region'), M('chin_region')])]
skin = M('skin').astype(bool); qs = np.where(skin[Q].all(1) & (tile == 1001))[0]
for regs, name in [(regions_a, 'head_regions_1'), (regions_b, 'head_regions_2'), (regions_c, 'head_regions_3')]:
  vals = smooth_vertex(np.stack(regs, 1), Q[qs], it=8)
  vals = np.clip(vals / np.maximum(vals.max(0), 1e-6) * 1.4, 0, 1)
  tris = np.concatenate([Q[qs][:, [0, 1, 2]], Q[qs][:, [0, 2, 3]]]); tuv = np.concatenate([uv[qs][:, [0, 1, 2]], uv[qs][:, [0, 2, 3]]])
  img, cov = raster(tuv, vals[tris])
  img = dilate(img, cov)
  save(img, f'src/assets/skin/{name}.png'); print(name, 'hotovo')

# ---------- tělo ----------
R = mb.ROOT
V0, F, G = mb.load_obj(R + '/3dobjs/base.obj')
vt, fuv, grp = [], [], None
for l in open(R + '/3dobjs/base.obj'):
  if l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
  elif l.startswith('g '): grp = l.split()[1]
  elif l.startswith('f ') and grp == 'body': fuv.append([int(t.split('/')[1]) - 1 for t in l.split()[1:]])
vt = np.array(vt); bodyF = np.array([f for f, gg in zip(F, G) if gg == 'body']); fuv = np.array(fuv)
tex = lambda n: np.asarray(Image.open(f'{R}/textures/mpfb_{n}.jpg').convert('L').resize((S, S)), np.float32) / 255
aure = tex('aureolae'); nails = np.maximum(tex('fingernails'), tex('toenails')); crotch = np.maximum(tex('crotch'), tex('genitals'))
# lokty a kolena: vrcholy blízko kloubů (zadní strana lokte, přední strana kolena)
import json
rig = json.load(open(R + '/rigs/standard/rig.mixamo.json'))['bones']
gv = {}
for f, gg in zip(F, G): gv.setdefault(gg, set()).update(f)
def joint(spec): return V0[sorted(gv[spec['cube_name']]) if spec['strategy'] == 'CUBE' else spec['vertex_indices']].mean(0)
jv = np.zeros(len(V0), np.float32)
for b, side in [('mixamorig:LeftForeArm', -1), ('mixamorig:RightForeArm', -1), ('mixamorig:LeftLeg', 1), ('mixamorig:RightLeg', 1)]:
  c = joint(rig[b]['head']); d = np.linalg.norm(V0 - c, axis=1)
  front = np.sign(V0[:, 2] - c[2]) == side
  jv = np.maximum(jv, np.clip(1.4 - d / 0.7, 0, 1) * front)  # dm (MakeHuman je v decimetrech)
tris = np.concatenate([bodyF[:, [0, 1, 2]], bodyF[:, [0, 2, 3]]]); tuv = np.concatenate([vt[fuv][:, [0, 1, 2]], vt[fuv][:, [0, 2, 3]]])
jimg, cov = raster(tuv, jv[tris][..., None])
jimg = dilate(jimg, cov)[..., 0]
save(np.stack([aure, nails, crotch], -1), 'src/assets/skin/body_regions_1.png')
save(np.clip(jimg * 1.5, 0, 1)[..., None], 'src/assets/skin/body_regions_2.png'); print('body_regions hotovo')
