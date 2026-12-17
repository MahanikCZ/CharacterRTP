"""Write viewer JSONs for a skull fit: skull+transparent skin and face alone.
usage: python render_fit.py skull.json fit_prefix out_prefix skincol iriscol"""
import json, sys, numpy as np
from gnm.shape import gnm_numpy
skp, fp, outp, skc, irc = sys.argv[1:6]
S = json.load(open(skp)); W = np.load(fp + '_verts.npy')
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
T = np.asarray(g.triangles); M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
skin, intr, ext, iris, pup = M('skin'), M('eye_interiors'), M('eye_exteriors'), M('irises') | M('pupils'), M('pupils')
teeth, gums, tong = M('teeth'), M('gums'), M('tongue')
G = [('skin', T[skin[T].all(1)], skc, .55), ('sclera', T[intr[T].all(1) & ~iris[T].any(1)], '#eeeae4', .3),
     ('cornea', T[ext[T].all(1)], '#ffffff', .05), ('iris', T[iris[T].any(1) & ~pup[T].all(1) & intr[T].all(1)], irc, .3),
     ('pupil', T[pup[T].all(1)], '#111111', .3), ('teeth', T[teeth[T].all(1)], '#efe9d8', .35),
     ('gums', T[gums[T].all(1)], '#b5585a', .5), ('tongue', T[tong[T].all(1)], '#b8606a', .6)]
def part(f, col, r, op=1.0, keep=None):
  u = np.unique(f); rm = -np.ones(len(W), int); rm[u] = np.arange(len(u))
  return {'positions': np.round(W[u], 2).tolist(), 'faces': rm[f].tolist(), 'color': col, 'rough': r, 'opacity': op}
skull = [{'positions': np.array(p['pos']).reshape(-1, 3).tolist(), 'faces': np.array(p['index']).reshape(-1, 3).tolist(), 'color': '#e8dcc0', 'rough': .7} for p in S['parts']]
face = [part(f, c, r, 0.12 if n == 'cornea' else 1) for n, f, c, r in G]
json.dump({'parts': face}, open(outp + '_face.json', 'w'))
json.dump({'parts': skull + [part(G[0][1], skc, .55, 0.45)] + face[1:5]}, open(outp + '_skull.json', 'w'))
