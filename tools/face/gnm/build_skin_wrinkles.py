"""Mapy vrásek hlavy (výška rýhy 0–1, RGB PNG 2048², UV hlavy GNM).
  src/assets/skin/head_wrinkles_1.png  vrásky věkem: R čelo (příčné vrásky, mezi obočím), G oči (vějířky, pod očima), B ústa (nosoretní rýha, koutky, nad rtem, brada)
  src/assets/skin/head_wrinkles_2.png  vrásky z mimiky: R zdvižené obočí, G zamračení, B úsměv
  src/assets/skin/head_detail.png      stálé tvary: R žlábek pod nosem (výška, 0,5 = rovina)
Vrásky jsou křivky zadané v čelním pohledu (x, y v mm na šabloně GNM), promítnuté
na povrch obličeje; rýha má gaussovský průřez a ke koncům se ztrácí.
usage: /tmp/gvenv/bin/python tools/face/gnm/build_skin_wrinkles.py (z kořene repozitáře)"""
import sys, numpy as np
from scipy.spatial import cKDTree
from gnm.shape import gnm_numpy
sys.path.insert(0, 'tools/face/gnm')
from skinbake import raster, dilate, save
from build_skin_noise import fbm, surface_points

S2 = 2048
rng = np.random.default_rng(11)
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
Q = np.asarray(g.quads); qu = np.asarray(g.quad_uvs); tile = np.asarray(g.quad_udim_tiles)
M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
skin = M('skin'); qs = np.where(skin[Q].all(1) & (tile == 1001))[0]
V = np.asarray(g.template_vertex_positions) * 1000
quads, quv = Q[qs], qu[qs]

# povrch obličeje z čelního pohledu: pro (x, y) nejbližší bod s největším z
face = surface_points(V, quads, 600000, rng)
face = face[face[:, 2] > 45]
ft = cKDTree(face[:, :2])
def onsurf(xy):
  out = []
  for p in xy:
    idx = ft.query_ball_point(p, 1.2)
    if not idx: idx = [ft.query(p)[1]]
    c = face[idx]; out.append(c[np.argmax(c[:, 2])])
  return np.array(out)

def curve(pts, step=0.25):
  """Hladká křivka (Catmull-Rom) přes body (x, y) → hustě navzorkované 3D body na povrchu a parametr 0–1."""
  P = np.array(pts, float)
  if len(P) == 2: P = np.array([P[0], (P[0] + P[1]) / 2, P[1]])
  ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
  out = []
  for i in range(1, len(ext) - 2):
    p0, p1, p2, p3 = ext[i - 1:i + 3]
    for t in np.linspace(0, 1, 40, endpoint=False):
      out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
  out.append(P[-1]); out = np.array(out)
  L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]
  n = max(2, int(L[-1] / step)); s = np.linspace(0, L[-1], n)
  xy = np.stack([np.interp(s, L, out[:, 0]), np.interp(s, L, out[:, 1])], 1)
  # jemné zvlnění, aby čára nebyla jako od pravítka
  tg = np.gradient(xy, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9
  nrm = np.stack([-tg[:, 1], tg[:, 0]], 1); ph = rng.uniform(0, 6.3, 3)
  wig = 0.35 * np.sin(s / 2.3 + ph[0]) + 0.2 * np.sin(s / 0.9 + ph[1]) + 0.1 * np.sin(s / 0.45 + ph[2])
  return onsurf(xy + nrm * wig[:, None]), s / L[-1]

# poloha každého texelu (mm)
tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]); tuv = np.concatenate([quv[:, [0, 1, 2]], quv[:, [0, 2, 3]]])
pos, cov = raster(tuv, V[tris], S2); pos = dilate(pos, cov, 6)

P = pos.reshape(-1, 3)
sel = np.where((P[:, 2] > 40) & (P[:, 1] > 170))[0]  # jen obličej
Ps = P[sel]
breakup = fbm(Ps, 22, 2, 5)  # pomalé zeslabování podél vrásky, aby nebyla jako nakreslená
breakup = np.clip((breakup - 0.2) / 0.6, 0, 1)
WIDEN = 1.8  # měkčí, širší průřez: vráska je hlavně stín v barvě, reliéf jen jemný

def groove(lines):
  """lines: [(body xy, šířka mm, hloubka)] → výška rýh 0–1 pro texely obličeje."""
  h = np.zeros(len(Ps))
  for pts, w, depth in lines:
    C, t = curve(pts)
    d, i = cKDTree(C).query(Ps, distance_upper_bound=3.5 * w * WIDEN * 1.2)
    ok = np.isfinite(d)
    tt = np.clip(t[np.minimum(i[ok], len(t) - 1)], 0, 1)
    taper = np.sin(np.pi * tt) ** 0.8
    ww = w * WIDEN * (0.6 + 0.55 * np.sin(np.pi * tt))  # uprostřed širší, ke koncům tenčí
    h[ok] = np.maximum(h[ok], depth * taper * np.exp(-(d[ok] / ww) ** 2))
  return h

def both(lines):
  """Křivky zadané pro levou stranu (x > 0) zrcadlí i na pravou."""
  out = []
  for pts, w, d in lines:
    out.append((pts, w, d)); out.append(([(-x, y) for x, y in pts], w, d))
  return out

EYE = np.array([30.8, 303.1]); CAN = np.array([45.5, 303.5])  # střed oka, vnější koutek
def fan(angles, r0, r1, bend, w, d):
  res = []
  for a, k in zip(angles, range(len(angles))):
    a = np.radians(a)
    dvec = np.array([np.cos(a), np.sin(a)]); nvec = np.array([-dvec[1], dvec[0]])
    pts = [CAN + dvec * r0, CAN + dvec * (r0 + r1) / 2 + nvec * bend, CAN + dvec * r1 * (0.85 + 0.3 * (k % 2))]
    res.append(([tuple(p) for p in pts], w, d))
  return res
def arcs(radii, a0, a1, w, d, cy=0):
  res = []
  for r in radii:
    a = np.radians(np.linspace(a0, a1, 6))
    res.append(([(EYE[0] + r * np.cos(x), EYE[1] + cy + r * np.sin(x)) for x in a], w, d))
  return res
def forehead(ys, L, w, d):
  res = []
  for k, y in enumerate(ys):
    xs = np.linspace(-L, L, 9)
    res.append(([(x, y + 1.3 * np.sin(x / 13 + k * 1.7) + 0.0035 * x * x) for x in xs], w, d))
  return res

# ---- vrásky věkem ----
age_fore = forehead([333, 341, 349, 357], 42, 1.5, 1.0) + both([([(5.5, 311), (6.5, 318), (7.5, 326)], 1.0, 0.8)])
age_eyes = both(fan([-38, -15, 8, 28], 2.5, 15, 0.8, 1.1, 0.5) + arcs([13.5, 16.5], -150, -35, 0.9, 0.3, -1))
age_mouth = both([
  ([(19, 265), (25, 256), (30, 246), (33.5, 234), (35, 226)], 1.3, 0.9),  # nosoretní rýha: ostrá rýha
  ([(20, 265), (26.5, 256), (31.5, 246), (35, 234), (36.5, 226)], 4.0, 0.45),  # a měkký stín vedle ní
  ([(27.5, 226), (28.5, 216), (29, 205)], 2.0, 0.8),                # od koutků dolů
  ([(5, 240.5), (5.8, 248)], 0.8, 0.25), ([(10, 240), (11, 247.5)], 0.8, 0.3),
  ([(15, 239), (16.3, 246)], 0.8, 0.25), ([(20, 237), (21.8, 243.5)], 0.8, 0.2),
]) + [([(-13, 211), (0, 208.5), (13, 211)], 2.2, 0.7)]               # rýha nad bradou
# ---- vrásky z mimiky ----
raise_ = forehead([330, 336, 342, 348, 354, 360], 48, 1.4, 1.0)
frown = both([([(4.5, 310), (5.5, 318), (7, 328)], 1.3, 1.0), ([(10, 313), (12, 322)], 1.0, 0.6),
              ([(9, 290), (12.5, 284)], 0.8, 0.5), ([(10, 286), (14, 280)], 0.8, 0.45)]) + [([(-7, 308), (0, 307), (7, 308)], 1.2, 0.8)]
smile = both(fan([-45, -28, -10, 6, 22, 38], 2, 19, 1.2, 1.2, 0.6) + arcs([12.5, 15, 17.5], -160, -30, 1.0, 0.45, -1)
             + [([(19, 265), (25.5, 256), (31, 245), (35, 232), (36, 222)], 1.5, 1.0),
                ([(20.5, 265), (27.5, 256), (33, 245), (37, 232), (38, 222)], 4.5, 0.6)])

def bake(groups, path):
  img = np.zeros((S2 * S2, 3), np.float32)
  for c, lines in enumerate(groups):
    h = groove(lines)
    img[sel, c] = h * (0.35 + 0.65 * breakup)
  save(img.reshape(S2, S2, 3), path)
  print(path, 'hotovo')

bake([age_fore, age_eyes, age_mouth], 'src/assets/skin/head_wrinkles_1.png')
bake([raise_, frown, smile], 'src/assets/skin/head_wrinkles_2.png')

# ---- stálé tvary v textuře: žlábek pod nosem (filtrum) ----
# head_detail.png R: výška 0,5 = rovina, víc = vystouplé (sloupky filtra), méně = žlábek.
SUB_Y, LIP_Y = 252.4, 239.6  # pod nosem (subnasale) a horní okraj rtu uprostřed, šablona GNM
x, y = Ps[:, 0], Ps[:, 1]
t = np.clip((y - LIP_Y) / (SUB_Y - LIP_Y), -0.3, 1.3)
ss = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
lipv = np.where(M('upper_lip'))[0]
dl = cKDTree(V[lipv]).query(Ps)[0]  # vzdálenost od okraje rtu (vrcholy rtu v síti)
env = ss(2.5, 6.0, dl) * ss(-0.1, 0.1, t) * (1 - ss(0.6, 0.92, t)) * (1 - ss(9, 13, np.abs(x))) * ss(117, 123, Ps[:, 2])  # u rtu i u nosu plynule mizí, do rtu nezasahuje
tc = np.clip(t, 0, 1); xc = 5.6 - 2.0 * tc  # sloupky se k nosu sbíhají
# široký mělký žlábek mezi sloupky a měkké sloupky (ne ostré hrany)
H = env * (0.35 * np.exp(-((np.abs(x) - xc) / 2.8) ** 2) - 0.45 * np.exp(-(x / (1.1 * xc)) ** 2))  # mělký, do U, bez ostrého dna
img = np.zeros((S2 * S2, 3), np.float32); img[:, 0] = 0.5; img[sel, 0] = 0.5 + 0.5 * H
save(img.reshape(S2, S2, 3), 'src/assets/skin/head_detail.png')
print('head_detail hotovo')
