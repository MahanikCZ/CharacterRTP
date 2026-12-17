"""Pack GNM Head (Apache 2.0, Google) into src/assets/gnm_head.bin for the editor.
Format like skull.bin: [uint32 header length][JSON header][binary blocks].
usage: python build_asset.py [out]"""
import json, sys, numpy as np
from gnm.shape import gnm_numpy, semantic_sampler as ss
from gnm.shape.semantic_sampler import _create_combined_one_hot_labels
out = sys.argv[1] if len(sys.argv) > 1 else 'src/assets/gnm_head.bin'
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
T = np.asarray(g.template_vertex_positions, np.float64) * 1000
B = np.asarray(g.vertex_identity_basis, np.float64) * 1000
E = np.asarray(g.expression_basis, np.float64) * 1000
H = np.array([n.startswith('head_') for n in g.identity_names]); NH = H.sum()
V = T.shape[0]
blocks, hdr, off = [], {}, 0
def add(name, arr, **meta):
  global off
  a = np.ascontiguousarray(arr); b = a.tobytes()
  hdr[name] = dict(dtype=str(a.dtype), off=off, len=int(a.size), shape=list(a.shape), **meta)
  blocks.append(b); off += len(b)
  pad = (-off) % 8
  if pad: blocks.append(b'\0' * pad); off += pad
# topology
Q = np.asarray(g.quads).astype(np.uint16)
groups = ['skin', 'sclera', 'cornea', 'iris', 'pupil', 'teeth', 'gums', 'tongue']
skin, intr, ext, irs, pup = M('skin'), M('eye_interiors'), M('eye_exteriors'), M('irises') | M('pupils'), M('pupils')
qg = np.full(len(Q), 255, np.uint8)
def setg(mask, k): qg[(qg == 255) & mask] = k
allv = lambda m: m[Q].all(1); anyv = lambda m: m[Q].any(1)
setg(allv(skin), 0); setg(allv(ext), 2); setg(allv(pup), 4); setg(allv(intr) & anyv(irs), 3); setg(allv(intr), 1)
setg(allv(M('teeth')), 5); setg(allv(M('gums')), 6); setg(allv(M('tongue')), 7)
print('unassigned quads', (qg == 255).sum())
add('quads', Q); add('quad_group', qg)
flags = (M('skin_exterior') * 1 | M('nose_region') * 2 | (M('upper_lip') | M('lower_lip')) * 4 | M('left_eye') * 8 | M('right_eye') * 16 | M('ears') * 32).astype(np.uint8)
add('vflags', flags)
add('template', T.astype(np.float32))
# zuby: číslo podle FDI (11–18 horní pravé, 21–28 horní levé, 31–38 dolní levé, 41–48 dolní pravé; levá = +x)
tm = M('teeth'); par = {}
def root(a):
  while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
  return a
for q in Q[tm[Q].all(1)]:
  for k in range(1, 4): par[root(q[k])] = root(q[0])
tv = np.where(tm)[0]; comps = {}
for v in tv: comps.setdefault(root(v), []).append(v)
tooth = np.zeros(V, np.uint8); upper = M('upper_teeth_and_gums')
quad = {}
for c in comps.values():
  c = np.array(c); cen = T[c].mean(0); up = upper[c].all(); left = cen[0] > 0
  qd = (2 if left else 1) if up else (3 if left else 4)
  quad.setdefault(qd, []).append((cen[2], c))
for qd, lst in quad.items():
  for k, (_, c) in enumerate(sorted(lst, key=lambda t: -t[0])): tooth[c] = qd * 10 + k + 1
print('teeth per quadrant', {q: len(l) for q, l in quad.items()})
add('tooth_id', tooth)
# class bases (decoder at latent 0) as full meshes, offsets from template
idS = ss.IdentitySampler()
G_ = ['FEMALE', 'MALE']; E_ = ['WHITE', 'BLACK', 'ASIAN', 'MIDDLE_EASTERN']
lab = lambda gn, et: _create_combined_one_hot_labels(np.array([[getattr(ss.Gender, gn), getattr(ss.Ethnicity, et)]]), 2, 4)
bases = []
for gn in G_:
  for et in E_:
    i0 = idS._decoder.predict([np.zeros((1, 64), 'float32'), lab(gn, et)])[0].astype(np.float64)
    bases.append(np.einsum('i,ivc->vc', i0, B))
bases = np.array(bases); print('base offset max', np.abs(bases).max())
add('class_base', np.round(bases / 0.002).astype(np.int16), scale=0.002, gender=G_, ethnicity=E_)
# identity basis (head comps), int16 per component
Bh = B[H]; sc = np.abs(Bh).reshape(NH, -1).max(1) / 32000
add('id_basis', np.round(Bh / sc[:, None, None]).astype(np.int16)); add('id_scale', sc.astype(np.float32))
pool = np.load('/tmp/gnm_pool.npz')['ids']; add('id_sigma', (pool.std(0)[H] + 1e-6).astype(np.float32))
# feature directions (head comps, raw identity units)
dirs = json.load(open('/tmp/gnm_feature_dirs.json'))
for k, v in dirs.items(): add('dir_' + k, np.array(v, np.float32))
# expression basis, sparse per component
idx, val, starts, esc = [], [], [0], []
for k in range(E.shape[0]):
  nz = np.where(np.abs(E[k]).max(1) > 1e-4)[0]
  s = np.abs(E[k, nz]).max() / 32000 if len(nz) else 1.0
  idx.append(nz.astype(np.uint16)); val.append(np.round(E[k, nz] / s).astype(np.int16)); starts.append(starts[-1] + len(nz)); esc.append(s)
add('ex_idx', np.concatenate(idx)); add('ex_val', np.concatenate(val)); add('ex_start', np.array(starts, np.uint32)); add('ex_scale', np.array(esc, np.float32))
# semantic expression presets (mean of samples)
exS = ss.ExpressionSampler(); names = []; P = []
for e in ['HAPPY', 'SMILE_WIDE', 'SURPRISE', 'PUCKER', 'FUNNELER', 'LIPS_ROLL_IN', 'BLOW', 'SUCK', 'SNARL', 'DISGUST', 'CORNERS_DOWN',
          'MOUTH_LEFT', 'MOUTH_RIGHT', 'SQUINT', 'WINK_LEFT', 'WINK_RIGHT', 'COMPRESS_FACE', 'STRETCH_FACE', 'PLATYSMA', 'TONGUE_CENTER']:
  s = np.asarray(exS.sample_expression(getattr(ss.Expression, e), num_samples=64, rng=np.random.default_rng(1)))
  P.append(s.mean(0)); names.append(e.lower())
K = json.load(open('/tmp/gnm_shape_keys.json'))
for k, v in K.items(): P.append(np.array(v)); names.append(k)
add('presets', np.array(P, np.float32), names=names)
hb = json.dumps(dict(hdr, meta=dict(vertices=V, groups=groups, flags=['exterior', 'nose', 'lips', 'eye_l', 'eye_r', 'ears'],
     license='GNM Head model, Copyright Google LLC, Apache License 2.0, https://github.com/google/GNM', units='mm'))).encode()
hb += b' ' * ((-(4 + len(hb))) % 8)  # bloky musí začínat na násobku 8 bajtů
with open(out, 'wb') as f:
  f.write(np.uint32(len(hb)).tobytes()); f.write(hb)
  for b in blocks: f.write(b)
print('written', out, (4 + len(hb) + off) / 1e6, 'MB')
