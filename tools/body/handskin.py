"""Ruce s vlastní texturou: v textuře těla mají ruce jen asi 1,3 px na mm, na vrásky
nad klouby a rýhy v dlani je to málo. Plošky rukou (z UV MakeHumanu) se proto přeskládají
do vlastní čtvercové UV (materiál Kuze_ruce, asi 10 px na mm ve 2048²).

Výstupy (volá build_skin_noise.py, aby šumy a pihy navazovaly na tělo):
  src/assets/hand_uv.bin                Int32 n, Int32 index plošky těla[n], Float32 uv[n·4·2] (0–1, v nahoru jako OBJ)
  src/assets/skin/hand_regions.png      R nehty, G dlaňová strana (světlejší kůže), B hřbet kloubů
  src/assets/skin/hand_noise_1/2.png    stejné šumy jako tělo (skvrnitost, pihy, znaménka, skvrny)
  src/assets/skin/hand_wrinkles.png     R vrásky nad klouby (věk), G rýhy v dlani a v ohybech prstů, B rýhy na zápěstí
"""
import numpy as np
from PIL import Image
from skinbake import raster, dilate, save

S2 = 2048

def joints(V0, F, G):
  J = {}
  for f, g in zip(F, G):
    if g.startswith('joint-'): J.setdefault(g, set()).update(f)
  return {k: V0[list(v)].mean(0) for k, v in J.items()}

def hand_faces(V0, bodyF, J):
  """Plošky obou rukou: za zápěstím ve směru předloktí (s malým přesahem na zápěstí)."""
  out = np.zeros(len(bodyF), bool)
  c = V0[bodyF].mean(1)
  for s in 'lr':
    W, E = J[f'joint-{s}-hand'], J[f'joint-{s}-elbow']
    d = (W - E) / np.linalg.norm(W - E)
    out |= ((c - W) @ d > -28) & (np.linalg.norm(c - W, axis=1) < 260)
  return out

def islands(fuv):
  """Ostrůvky UV: plošky spojené sdíleným rohem UV."""
  par = {}
  def find(a):
    while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
    return a
  for f in fuv:
    for k in range(1, 4): par[find(f[k])] = find(f[0])
  lab = np.array([find(f[0]) for f in fuv])
  return [np.where(lab == u)[0] for u in np.unique(lab)]

def pack(vt, fuv, hand):
  """Přeskládá ostrůvky rukou do čtverce 0–1: police, ostrůvky lze otočit o 90°;
  zkouší se víc pořadí a otočení a bere se největší společné měřítko."""
  idx = np.where(hand)[0]; isl = islands(fuv[idx])
  boxes = []
  for faces in isl:
    p = vt[fuv[idx[faces]]].reshape(-1, 2); lo, hi = p.min(0), p.max(0)
    boxes.append((faces, lo, hi - lo))
  pad = 0.006
  def shelf(order, rot, sc):
    pos, x, y, row = {}, pad, pad, 0
    for j in order:
      w, h = (boxes[j][2][::-1] if rot[j] else boxes[j][2]) * sc
      if x + w + pad > 1: x, y, row = pad, y + row + pad, 0
      if x + w + pad > 1: return None
      pos[j] = (x, y); x += w + pad; row = max(row, h)
    return pos if y + row + pad <= 1 else None
  def best_scale(order, rot):
    lo_s, hi_s = 0.1, 50.0
    for _ in range(30):
      m = (lo_s + hi_s) / 2
      if shelf(order, rot, m): lo_s = m
      else: hi_s = m
    return lo_s
  r = np.random.default_rng(1); best = (0, None, None)
  n = len(boxes)
  for it in range(600):
    rot = r.random(n) < 0.5 if it else np.zeros(n, bool)
    hts = [(boxes[j][2][::-1] if rot[j] else boxes[j][2])[1] for j in range(n)]
    order = sorted(range(n), key=lambda j: -hts[j]) if it % 2 == 0 else list(r.permutation(n))
    sc = best_scale(order, rot)
    if sc > best[0]: best = (sc, order, rot)
  sc, order, rot = best; pos = shelf(order, rot, sc)
  uv = np.zeros((len(idx), 4, 2), np.float32)
  for j, (faces, lo, size) in enumerate(boxes):
    q = vt[fuv[idx[faces]]] - lo
    if rot[j]: q = np.stack([size[1] - q[..., 1], q[..., 0]], -1)  # otočení o 90°
    uv[faces] = q * sc + pos[j]
  return idx, uv, sc

def frame(J, s):
  """Souřadnice dlaně: počátek zápěstí, a k prostřednímu kotníku, b napříč k palci, n ven z dlaně."""
  W = J[f'joint-{s}-hand']; M3 = J[f'joint-{s}-finger-3-1']; I2 = J[f'joint-{s}-finger-2-1']; P5 = J[f'joint-{s}-finger-5-1']
  L = np.linalg.norm(M3 - W); a = (M3 - W) / L
  b = I2 - P5; b -= a * (b @ a); b /= np.linalg.norm(b)
  n = np.cross(a, b)
  if (J[f'joint-{s}-finger-1-4'] - W) @ n < 0: n = -n  # palec leží na dlaňové straně
  return W, a, b, n, L

def bake_hands(V0, bodyF, vt, fuv, J, noise_fn, body_regions_g):
  """noise_fn(P) → (img1, img2) šumy jako u těla; body_regions_g: maska nehtů v UV těla (obraz)."""
  hand = hand_faces(V0, bodyF, J)
  idx, huv, sc = pack(vt, fuv, hand)
  print('ruce: plošek', len(idx), 'měřítko UV', round(sc, 2), '×')
  with open('src/assets/hand_uv.bin', 'wb') as f:
    f.write(np.int32(len(idx)).tobytes()); f.write(idx.astype(np.int32).tobytes()); f.write(huv.astype(np.float32).tobytes())
  Fq = bodyF[idx]
  tris = np.concatenate([Fq[:, [0, 1, 2]], Fq[:, [0, 2, 3]]]); tuv = np.concatenate([huv[:, [0, 1, 2]], huv[:, [0, 2, 3]]])
  # normály vrcholů (pro rozlišení dlaně a hřbetu)
  N = np.zeros_like(V0)
  for k in range(4):
    a, b, c = bodyF[:, k], bodyF[:, (k + 1) % 4], bodyF[:, (k + 3) % 4]
    np.add.at(N, a, np.cross(V0[b] - V0[a], V0[c] - V0[a]))
  N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
  ouv = np.concatenate([vt[fuv[idx]][:, [0, 1, 2]], vt[fuv[idx]][:, [0, 2, 3]]])
  pos, cov = raster(tuv, V0[tris], S2); pos = dilate(pos, cov, 8)
  nrm, _ = raster(tuv, N[tris], S2); nrm = dilate(nrm, cov, 8)
  old, _ = raster(tuv, np.concatenate([ouv, np.zeros(ouv.shape[:2] + (1,))], 2), S2); old = dilate(old, cov, 8)
  P = pos.reshape(-1, 3); Nn = nrm.reshape(-1, 3); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-9
  # šumy jako tělo (navazují na zápěstí)
  n1, n2 = noise_fn(P)
  save(n1.reshape(S2, S2, 3), 'src/assets/skin/hand_noise_1.png'); save(n2.reshape(S2, S2, 3), 'src/assets/skin/hand_noise_2.png')
  # nehty z masky těla (přes původní UV)
  bg = body_regions_g; H0 = bg.shape[0]
  ou = np.clip((old[..., 0] * H0).astype(int), 0, H0 - 1); ov = np.clip(((1 - old[..., 1]) * H0).astype(int), 0, H0 - 1)
  nails = bg[ov, ou].reshape(-1)
  reg = np.zeros((S2 * S2, 3), np.float32); reg[:, 0] = nails
  wr = np.zeros((S2 * S2, 3), np.float32)
  side = np.where(P[:, 0] > 0, 0, 1)  # l = +x
  for si, s in enumerate('lr'):
    m = side == si; Ps, Ns = P[m], Nn[m]
    W, a, b, n, L = frame(J, s)
    palm = np.clip((Ns @ n - 0.1) / 0.5, 0, 1)        # dlaňová strana
    back = np.clip((-(Ns @ n) - 0.1) / 0.5, 0, 1)     # hřbet
    reg[m, 1] = palm
    q = Ps - W; u, v = q @ a / L, q @ b / L
    knuck = np.zeros(len(Ps)); crease = np.zeros(len(Ps)); wrist = np.zeros(len(Ps))
    rng = np.random.default_rng(3 if s == 'l' else 4)
    def line_dist(pts):
      """Vzdálenost (v jednotkách L) od lomené čáry v souřadnicích dlaně (u, v), a parametr 0–1."""
      pts = np.array(pts, float); best = np.full(len(u), 1e9); tt = np.zeros(len(u))
      seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); cum = np.r_[0, np.cumsum(seg)]
      for k in range(len(pts) - 1):
        p0, p1 = pts[k], pts[k + 1]; d = p1 - p0; l2 = d @ d
        w = np.clip(((u - p0[0]) * d[0] + (v - p0[1]) * d[1]) / l2, 0, 1)
        dist = np.hypot(u - (p0[0] + w * d[0]), v - (p0[1] + w * d[1]))
        better = dist < best; best[better] = dist[better]; tt[better] = (cum[k] + w[better] * seg[k]) / cum[-1]
      return best, tt
    def add_line(pts, width_mm, depth, target):
      d, t = line_dist(pts); dmm = d * L
      # měkký profil (bez hrany) a hloubka kolísající podél čáry
      ph = rng.uniform(0, 6.3, 3)
      var = 0.65 + 0.35 * np.sin(t * 9 + ph[0]) * np.sin(t * 4.3 + ph[1])
      prof = np.exp(-(dmm / width_mm) ** 2) * np.sin(np.pi * np.clip(t, 0, 1)) ** 0.7 * depth * var
      np.maximum(target, prof, out=target)
    # polohy kotníků v souřadnicích dlaně
    mcp = {k: ((J[f'joint-{s}-finger-{k}-1'] - W) @ a / L, (J[f'joint-{s}-finger-{k}-1'] - W) @ b / L) for k in range(1, 6)}
    vi, vm, vr, vp = mcp[2][1], mcp[3][1], mcp[4][1], mcp[5][1]; ui = mcp[2][0]; up = mcp[5][0]
    # rýhy v dlani (srdeční, hlavová, životní) a na zápěstí
    pm = np.zeros(len(Ps))
    add_line([(up - 0.18, vp - 0.12), (up - 0.15, vr), (ui - 0.1, (vm + vr) / 2), (ui - 0.06, (vi + vm) / 2 + 0.02)], 1.3, 0.9, pm)
    add_line([(ui - 0.22, vi + 0.1), (ui - 0.3, vm), (up - 0.38, vr), (up - 0.45, vp + 0.02)], 1.3, 0.8, pm)
    add_line([(ui - 0.22, vi + 0.1), (0.55, vi + 0.02), (0.35, vi - 0.08), (0.15, (vi + vm) / 2 - 0.05), (0.02, vm - 0.05)], 1.4, 0.9, pm)
    for k in range(10):  # drobné rýžky po dlani
      c = np.array([rng.uniform(0.2, 0.75), rng.uniform(vp, vi)]); ang = rng.uniform(0, np.pi); dv = np.array([np.cos(ang), np.sin(ang)]) * rng.uniform(0.05, 0.12)
      add_line([c - dv, c + dv], 0.8, 0.25, pm)
    crease = pm * palm
    add_line([(-0.03, vp - 0.05), (-0.04, (vp + vi) / 2), (-0.03, vi + 0.15)], 1.1, 0.8, wrist)
    add_line([(-0.11, vp - 0.02), (-0.12, (vp + vi) / 2), (-0.11, vi + 0.12)], 1.0, 0.55, wrist)
    wrist *= palm
    # klouby prstů: hřbet (příčné vrásky, s věkem) a ohyby na dlani
    for f in range(1, 6):
      seq = [J[f'joint-{s}-finger-{f}-{k}'] for k in range(1, 5)]
      for k in (1, 2, 3) if f > 1 else (2, 3):
        Jk = seq[k - 1]; d0 = seq[k] - Jk; dprev = Jk - (seq[k - 2] if k > 1 else W)
        dd = d0 / np.linalg.norm(d0) + dprev / np.linalg.norm(dprev); dd /= np.linalg.norm(dd)
        q2 = Ps - Jk; sp = q2 @ dd; r = np.linalg.norm(q2 - np.outer(sp, dd), axis=1)
        near = np.exp(-(r / 11) ** 4)
        # hřbet: soustředné vrásky, prostřední klouby nejvíc
        nl, span = (6, 4.5) if k == 2 else (4, 3.2) if k == 3 else (3, 3.0)
        # úhel kolem prstu: vrásky se trhají a vlní nepravidelně, každá jinak dlouhá a hluboká
        side_v = np.cross(dd, n); side_v /= np.linalg.norm(side_v) + 1e-9
        ang = q2 @ side_v
        lines = np.zeros(len(Ps))
        gaps = np.sort(rng.uniform(-1, 1, nl)) * span * 0.95
        for j in range(nl):
          ph = rng.uniform(0, 6.3, 3)
          wig = 0.45 * np.sin(ang * 0.55 + ph[0]) + 0.25 * np.sin(ang * 1.3 + ph[1])
          length = rng.uniform(4.5, 9.0)
          brk = np.clip(1 - (np.abs(ang - rng.uniform(-2, 2)) / length) ** 2, 0, 1)
          strength = rng.uniform(0.45, 1.0) * (1 - 0.5 * abs(gaps[j]) / span)
          lines = np.maximum(lines, strength * brk * np.exp(-((sp + wig - gaps[j]) / 0.7) ** 2))
        env = np.exp(-(sp / (span * 1.1)) ** 2) * near * back
        knuck = np.maximum(knuck, lines * env * (1.0 if k == 2 else 0.75))
        # dlaň: ohybová rýha (u kotníku prstu je rýha posunutá do prstu)
        off = 0.35 * np.linalg.norm(d0) if k == 1 else 0.0
        pr = np.exp(-((sp - off) / 0.8) ** 2) + (0.6 * np.exp(-((sp - off - 1.9) / 0.7) ** 2) if k == 2 else 0)
        crease = np.maximum(crease, pr * near * palm)
    reg[m, 2] = np.clip(back * sum(np.exp(-(np.linalg.norm(Ps - J[f'joint-{s}-finger-{f}-{k}'], axis=1) / 7) ** 2) for f in range(2, 6) for k in (1, 2)), 0, 1)
    wr[m, 0] = np.clip(knuck, 0, 1); wr[m, 1] = np.clip(crease, 0, 1); wr[m, 2] = np.clip(wrist, 0, 1)
  save(reg.reshape(S2, S2, 3), 'src/assets/skin/hand_regions.png')
  save(wr.reshape(S2, S2, 3), 'src/assets/skin/hand_wrinkles.png')
  print('ruce hotovo')
