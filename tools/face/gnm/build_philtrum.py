"""Žlábek pod nosem (filtrum) jako posun vrcholů hlavy GNM (mm, podél normály šablony).
Stejný tvar jako v textuře (build_skin_wrinkles.py → head_detail.png), tady pro hrubý tvar
sítě, textura dodá jemné přechody. Výstup: src/assets/gnm_philtrum.json {idx, d (x,y,z po vrcholech)}.
usage: /tmp/gvenv/bin/python tools/face/gnm/build_philtrum.py (z kořene repozitáře)"""
import json, numpy as np
from gnm.shape import gnm_numpy

g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
V = np.asarray(g.template_vertex_positions) * 1000
Q = np.asarray(g.quads)
skin = np.asarray(g.vertex_group_mask('skin_exterior')).astype(bool)
N = np.zeros_like(V)
for k in range(4):
  a, b, c = Q[:, k], Q[:, (k + 1) % 4], Q[:, (k + 3) % 4]
  n = np.cross(V[b] - V[a], V[c] - V[a]); np.add.at(N, a, n)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9

SUB_Y, LIP_Y = 252.4, 239.6
ss = lambda a, b, v: (lambda u: u * u * (3 - 2 * u))(np.clip((v - a) / (b - a), 0, 1))
x, y, z = V[:, 0], V[:, 1], V[:, 2]
t = (y - LIP_Y) / (SUB_Y - LIP_Y)
# okraj rtu = vrcholy skupiny upper_lip v síti; žlábek mizí podle vzdálenosti od nich,
# takže sleduje skutečný okraj rtu (u každého tvaru úst i při mimice, protože jde o stejné vrcholy)
from scipy.spatial import cKDTree
lip = np.where(np.asarray(g.vertex_group_mask('upper_lip')).astype(bool))[0]
dl = cKDTree(V[lip]).query(V)[0]
env = ss(2.5, 6.0, dl) * ss(-0.1, 0.1, t) * (1 - ss(0.6, 0.92, t)) * (1 - ss(9, 13, np.abs(x))) * ss(117, 123, z) * skin
tc = np.clip(t, 0, 1); xc = 5.6 - 2.0 * tc
H = env * (0.15 * np.exp(-((np.abs(x) - xc) / 3.0) ** 2) - 0.3 * np.exp(-(x / (1.15 * xc)) ** 2))
idx = np.where(np.abs(H) > 0.02)[0]
d = (N[idx] * H[idx, None]).round(4)
json.dump({'idx': idx.tolist(), 'd': d.reshape(-1).tolist()}, open('src/assets/gnm_philtrum.json', 'w'))
print(len(idx), 'vrcholů, rozsah', H.min().round(2), H.max().round(2), 'mm')
