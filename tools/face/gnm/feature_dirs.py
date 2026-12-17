"""Compute local feature directions (identity deltas, head comps) for editor sliders.
Each direction = regularised least-squares identity change that moves a facial region
by a target displacement while the rest of the face stays put. Output: /tmp/gnm_feature_dirs.json
usage: python feature_dirs.py [render]"""
import sys, json, numpy as np
from gnm.shape import gnm_numpy, semantic_sampler as ss
from gnm.shape.semantic_sampler import _create_combined_one_hot_labels
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
H = np.array([n.startswith('head_') for n in g.identity_names])
B = np.asarray(g.vertex_identity_basis, np.float64) * 1000
sig = np.load('/tmp/gnm_pool.npz')['ids'].std(0) + 1e-6
idS = ss.IdentitySampler()
lab = _create_combined_one_hot_labels(np.array([[ss.Gender.MALE, ss.Ethnicity.WHITE]]), 2, 4)
i0 = idS._decoder.predict([np.zeros((1, 64), 'float32'), lab])[0].astype(np.float64)
V = np.asarray(g(identity=i0), np.float64) * 1000
ext = M('skin_exterior'); face = np.where(ext)[0]
nose = np.where(M('nose_region'))[0]; ul, ll = M('upper_lip'), M('lower_lip'); lips = np.where(ul | ll)[0]
eyes = [np.where(M('left_eye'))[0], np.where(M('right_eye'))[0]]
ec = [V[e].mean(0) for e in eyes]
tip = nose[np.argmax(V[nose, 2])]; pt = V[tip]
eyeY = (ec[0][1] + ec[1][1]) / 2
mc = V[lips].mean(0)
chin = np.where(M('chin_region'))[0]
grp = lambda *ns: np.where(np.any([M(n) for n in ns], 0))[0]

def solve(idx, T, w, keep_w=0.25, lam=0.02):
  idx = np.asarray(idx); others = np.setdiff1d(face[::3], idx)
  rows = np.concatenate([idx, others]); W = np.concatenate([w, np.full(len(others), keep_w)])
  Tt = np.concatenate([T, np.zeros((len(others), 3))])
  A = B[:, rows, :][H].transpose(1, 2, 0).reshape(-1, H.sum()) * np.repeat(W, 3)[:, None]
  b = (Tt * W[:, None]).reshape(-1); S = sig[H]; As = A * S[None]
  x = np.linalg.solve(As.T @ As + lam * len(b) / 100 * np.eye(H.sum()), As.T @ b)
  d = x * S
  got = np.einsum('i,ivc->vc', d, B[H][:, idx, :])
  print(f'  target {np.linalg.norm(T, axis=1).mean():.2f} got {np.linalg.norm(got, axis=1).mean():.2f} resid {np.abs(got - T).mean():.2f} |x| {np.abs(x).max():.2f}')
  return d

def eye_region(r_lo=-22, r_hi=16, rx=22, inc_ball=True):
  ids, rel, side = [], [], []
  for k, c in enumerate(ec):
    r = V[face] - c
    m = (r[:, 1] > r_lo) & (r[:, 1] < r_hi) & (np.abs(r[:, 0]) < rx) & (r[:, 2] > -5)
    ids += list(face[m]); rel += list(r[m]); side += [np.sign(c[0])] * m.sum()
    if inc_ball: ids += list(eyes[k]); rel += list(V[eyes[k]] - c); side += [np.sign(c[0])] * len(eyes[k])
  return np.array(ids), np.array(rel), np.array(side)

E = {}
# --- nos ---
rn = V[nose] - pt; below_eye = np.clip((eyeY - 8 - V[nose, 1]) / (eyeY - 8 - pt[1]), 0, 1.2)
T = np.zeros((len(nose), 3)); T[:, 1] = -4 * below_eye; E['nos_delka'] = (nose, T)
f = np.clip(1 - np.linalg.norm(rn, axis=1) / 22, 0, 1) ** 1.5
T = np.zeros((len(nose), 3)); T[:, 2] = 5 * f; E['nos_vystouplost'] = (nose, T)
low = np.clip((pt[1] + 12 - V[nose, 1]) / 12, 0, 1)
T = np.zeros((len(nose), 3)); T[:, 0] = 3 * np.sign(V[nose, 0]) * np.clip(np.abs(V[nose, 0]) / 15, 0, 1) * low; E['nos_sirka'] = (nose, T)
f2 = np.clip(1 - np.linalg.norm(rn, axis=1) / 14, 0, 1)
T = np.zeros((len(nose), 3)); T[:, 1] = 3.5 * f2; T[:, 2] = -1 * f2; E['nos_spicka'] = (nose, T)
dors = np.clip(1 - np.abs(V[nose, 0]) / 9, 0, 1) * np.clip((V[nose, 1] - pt[1] - 6) / 10, 0, 1) * np.clip((eyeY - V[nose, 1]) / 10, 0, 1)
T = np.zeros((len(nose), 3)); T[:, 2] = 3.5 * dors; E['nos_hrbet'] = (nose, T)
# --- oči ---
ids, rel, side = eye_region()
fo = np.clip(1 - np.abs(rel[:, 0]) / 22, 0, 1) * np.clip(1 - np.abs(rel[:, 1]) / 22, 0, 1)
T = np.zeros((len(ids), 3)); T[:, 0] = 2.5 * side * fo; E['oci_rozestup'] = (ids, T)
T = np.zeros((len(ids), 3)); T[:, 2] = -3 * fo; E['oci_hloubka'] = (ids, T)
ids2, rel2, side2 = eye_region(-10, 12, 17, False)
lat = rel2[:, 0] * side2  # + směrem ven
T = np.zeros((len(ids2), 3)); T[:, 1] = 2.5 * np.clip(lat / 17, -1, 1) * np.clip(1 - np.abs(rel2[:, 1]) / 12, 0, 1); E['oci_sklon'] = (ids2, T)
up = rel2[:, 1] > 0
pr = np.clip(1 - np.abs(rel2[:, 0]) / 17, 0, 1) * np.clip(1 - np.abs(rel2[:, 1]) / 12, 0, 1)
T = np.zeros((len(ids2), 3)); T[:, 1] = np.where(up, 2.2, -1.2) * pr; E['oci_velikost'] = (ids2, T)
# --- obočí, lícní kosti ---
br = grp('left_brow_region', 'right_brow_region', 'middle_brow_region')
T = np.zeros((len(br), 3)); T[:, 2] = 3; E['oboci'] = (br, T)
zy = grp('left_zygomatic_region', 'right_zygomatic_region')
T = np.zeros((len(zy), 3)); T[:, 2] = 2; T[:, 0] = 2.5 * np.sign(V[zy, 0]); E['licni_kosti'] = (zy, T)
# --- rty a ústa ---
rl = V[lips] - mc
T = np.stack([rl[:, 0] * 0.15, np.zeros(len(lips)), np.zeros(len(lips))], 1); E['usta_sirka'] = (lips, T)
reg = grp('upper_lip_region', 'upper_lip', 'lower_lip', 'lower_lip_region')
T = np.zeros((len(reg), 3)); T[:, 1] = -2.5 * np.clip((pt[1] - 8 - V[reg, 1]) / 12, 0, 1); E['ret_horni_vyska'] = (reg, T)
# --- brada a čelist ---
rc = V[chin]
dep = np.clip((mc[1] - 10 - rc[:, 1]) / 25, 0, 1)
T = np.zeros((len(chin), 3)); T[:, 2] = 5 * dep; E['brada_vysunuti'] = (chin, T)
T = np.zeros((len(chin), 3)); T[:, 1] = -4 * dep; E['brada_vyska'] = (chin, T)
T = np.zeros((len(chin), 3)); T[:, 0] = rc[:, 0] * 0.2 * dep; E['brada_sirka'] = (chin, T)
jw = face[(V[face, 1] < mc[1] + 5) & (V[face, 1] > mc[1] - 45) & (np.abs(V[face, 0]) > 30) & (V[face, 2] > -40)]
fj = np.clip((np.abs(V[jw, 0]) - 30) / 25, 0, 1)
T = np.zeros((len(jw), 3)); T[:, 0] = 4 * np.sign(V[jw, 0]) * fj; E['celist_sirka'] = (jw, T)

out = json.load(open('/tmp/gnm_feature_dirs.json'))
for k, (idx, T) in E.items():
  print(k, len(idx)); out[k] = solve(idx, T, np.ones(len(idx))).tolist()
json.dump(out, open('/tmp/gnm_feature_dirs.json', 'w'))
if len(sys.argv) > 1:  # náhledy ±1.5
  sys.argv = ['x']
  exec(open('/home/user/characterrtp/tools/face/gnm/generate.py').read().split("idS=ss.IdentitySampler()")[0])
  export(g(identity=i0), '/tmp/viz/d_base.json', '#d8a98f')
  for k in E:
    for s, tag in ((1.5, 'p'), (-1.5, 'm')):
      i = i0.copy(); i[H] += s * np.array(out[k]); export(g(identity=i), f'/tmp/viz/d_{k}_{tag}.json', '#d8a98f')
