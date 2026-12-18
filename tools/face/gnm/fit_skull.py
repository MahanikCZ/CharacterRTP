"""Fit GNM Head identity to a skull: tissue-depth pegs + eye/nose/mouth targets.
usage: python fit_skull.py skull.json out_prefix GENDER ETHNICITY [lam]
"""
import json, sys, numpy as np
from gnm.shape import gnm_numpy, semantic_sampler as ss
from gnm.shape.semantic_sampler import _create_combined_one_hot_labels

skp, outp, gen, eth = sys.argv[1:5]
LAM = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
S = json.load(open(skp))
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
T = np.asarray(g.triangles)
B = np.asarray(g.vertex_identity_basis, dtype=np.float64) * 1000  # (I,V,3) mm
H = np.array([n.startswith('head_') for n in g.identity_names])
pool = np.load('/tmp/gnm_pool.npz')['ids']; sig = pool.std(0) + 1e-6
idS = ss.IdentitySampler()
lab = _create_combined_one_hot_labels(np.array([[getattr(ss.Gender, gen), getattr(ss.Ethnicity, eth)]]), 2, 4)
i0 = idS._decoder.predict([np.zeros((1, 64), 'float32'), lab])[0].astype(np.float64)
ext = M('skin_exterior'); skin = M('skin')
ET = T[ext[T].all(1)]
nose = np.where(M('nose_region'))[0]; lips = np.where(M('upper_lip') | M('lower_lip'))[0]
eyeL, eyeR = np.where(M('left_eye'))[0], np.where(M('right_eye'))[0]
mesh = lambda ident: np.asarray(g(identity=ident), dtype=np.float64) * 1000

def ray_hits(V, o, d):
  A, Bv, C = V[ET[:, 0]], V[ET[:, 1]], V[ET[:, 2]]
  e1, e2 = Bv - A, C - A
  pv = np.cross(d, e2); det = (e1 * pv).sum(1)
  ok = np.abs(det) > 1e-9; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
  tv = o - A; u = (tv * pv).sum(1) * inv
  qv = np.cross(tv, e1); v = (qv * d).sum(1) * inv; t = (e2 * qv).sum(1) * inv
  n = np.cross(e1, e2); facing = (n * d).sum(1) > 0
  m = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & facing & (t > -25) & (t < 60)
  if not m.any(): return None
  k = np.where(m)[0][np.argmin(np.abs(t[m]))]
  return t[k], ET[k], np.array([1 - u[k] - v[k], u[k], v[k]])

def landmarks(V):
  eL, eR = V[eyeL].mean(0), V[eyeR].mean(0)
  if eL[0] < eR[0]: eL, eR = eR, eL
  prn = nose[np.argmax(V[nose, 2])]
  cl = lips[np.argmax(V[lips, 0])]; cr = lips[np.argmin(V[lips, 0])]
  return eL, eR, prn, cl, cr

def umeyama(X, Y, w):  # Y ~ s*R@X + t
  w = w / w.sum(); mx, my = (w[:, None] * X).sum(0), (w[:, None] * Y).sum(0)
  Xc, Yc = X - mx, Y - my
  C = (w[:, None] * Yc).T @ Xc; U, D, Vt = np.linalg.svd(C)
  Sg = np.eye(3); Sg[2, 2] = np.sign(np.linalg.det(U @ Vt))
  R = U @ Sg @ Vt; s = (D * np.diag(Sg)).sum() / (w * (Xc ** 2).sum(1)).sum()
  return s, R, my - s * R @ mx

F = S['F']; pegs = [p for p in S['pegs'] if p['id'] not in ('mastoid', 'nasalside', 'rhinion')]
EL = np.array(F['eyes'][0]['E']); ER = np.array(F['eyes'][1]['E'])
if EL[0] < ER[0]: EL, ER = ER, EL
PRN = np.array(F['nose']['prn']); MY = F['mouth']['y']; MW = F['mouth']['halfW']
peg = {(p['id'], p['side']): p for p in S['pegs']}

ident = i0.copy(); V = mesh(ident)
eL, eR, prn, cl, cr = landmarks(V)
top = np.argmax(V[:, 1] * skin); back = np.argmin(np.where(skin & (V[:, 1] > eL[1] - 10), V[:, 2], 1e9))
X = np.array([eL, eR, V[prn], V[top], V[back]]); Y = np.array([EL, ER, PRN, peg[('vertex', '')]['tip'], peg[('opisthocranion', '')]['tip']])
s, R, t = umeyama(X, Y, np.array([3, 3, 2, 1, 1.]))
print('init scale', round(s, 3))
for it in range(8):
  W = (s * (R @ V.T)).T + t
  rows, tg, wt = [], [], []   # targets expressed in GNM space as (vertex weights, target point)
  hits = 0
  for p in pegs:
    o, d = np.array(p['base'], float), np.array(p['dir'], float)
    h = ray_hits(W, o, d)
    if h is None: continue
    th, tri, bc = h
    if abs(th - p['t']) > 20: continue
    hits += 1
    cur = (W[tri] * bc[:, None]).sum(0); goal = cur + d * (p['t'] - th)
    rows.append((tri, bc)); tg.append(goal); wt.append(1.0)
  eL, eR, prn, cl, cr = landmarks(W)
  rows += [(eyeL, None), (eyeR, None)]; tg += [EL, ER]; wt += [4, 4]
  rows.append((np.array([prn]), np.array([1.]))); tg.append(PRN); wt.append(2)
  for vi, sx in ((cl, 1), (cr, -1)):
    goal = W[vi].copy(); goal[0] = sx * MW; goal[1] = MY
    rows.append((np.array([vi]), np.array([1.]))); tg.append(goal); wt.append(1.5)
  # back to GNM space
  Rinv = R.T / s
  Gt = np.array([(Rinv @ (q - t)) for q in tg])
  A_rows, b_rows = [], []
  for (vi, bc), q, w in zip(rows, Gt, wt):
    if bc is None: bc = np.full(len(vi), 1 / len(vi))
    Bp = (B[:, vi, :] * bc[None, :, None]).sum(1)  # (I,3)
    cur = (V[vi] * bc[:, None]).sum(0)
    A_rows.append(w * Bp[H].T); b_rows.append(w * (q - cur))
  A = np.concatenate(A_rows); b = np.concatenate(b_rows)
  Sh = sig[H]; As = A * Sh
  # regularise toward population prior (deviation of total identity from i0)
  x0 = (ident - i0)[H] / Sh
  lhs = As.T @ As + LAM * np.eye(H.sum()); rhs = As.T @ b + LAM * (-x0) + As.T @ As @ np.zeros_like(x0)
  dx = np.linalg.solve(lhs, rhs - LAM * 0)
  # step: identity += dx*Sh
  ident[H] += dx * Sh
  V = mesh(ident)
  # re-estimate similarity on landmarks + peg hits
  W2 = (s * (R @ V.T)).T + t
  eL, eR, prn, _, _ = landmarks(V)
  Xs = [eL, eR, V[prn]]; Ys = [EL, ER, PRN]; ws = [4, 4, 2]
  for (vi, bc), q, w in zip(rows[:hits], tg[:hits], wt[:hits]):
    Xs.append((V[vi] * bc[:, None]).sum(0)); Ys.append(q); ws.append(w)
  s, R, t = umeyama(np.array(Xs), np.array(Ys), np.array(ws, float))
  W = (s * (R @ V.T)).T + t
  res = np.linalg.norm(np.array(Ys) - (s * (R @ np.array(Xs).T)).T - t, axis=1)
  print(f'it{it} hits {hits} scale {s:.3f} mean res {res.mean():.2f} max {res.max():.2f} |x|/sig max {np.abs(((ident-i0)[H]/Sh)).max():.2f}')
np.save(outp + '_identity.npy', ident)
json.dump({'s': s, 'R': R.tolist(), 't': t.tolist()}, open(outp + '_xf.json', 'w'))
np.save(outp + '_verts.npy', W)
