"""Pack the MakeHuman/MPFB2 body (CC0) for the editor: src/assets/mh_body.bin
Contents: base mesh (all vertices incl. joint helpers, dm→mm), body quads,
sparse macro targets (gender/age/muscle/weight/race, breast cup/firmness and
local breast shapes), Mixamo rig (joint vertex sets) and skin weights (top 4).
Height and proportion targets are left out: the editor scales bones itself.
usage: python build_body_asset.py [out]"""
import gzip, json, os, sys, glob, numpy as np
sys.path.insert(0, os.path.dirname(__file__)); import mh_body as mb
out = sys.argv[1] if len(sys.argv) > 1 else 'src/assets/mh_body.bin'
R = mb.ROOT
V0, F, G = mb.load_obj(R + '/3dobjs/base.obj')
V0 = V0 * 100  # dm → mm
bodyF = [f for f, g in zip(F, G) if g == 'body']
assert all(len(f) == 4 for f in bodyF)
groupVerts = {}
for f, g in zip(F, G): groupVerts.setdefault(g, set()).update(f)
blocks, hdr, off = [], {}, 0
def add(name, arr, **meta):
  global off
  a = np.ascontiguousarray(arr); b = a.tobytes()
  hdr[name] = dict(dtype=str(a.dtype), off=off, len=int(a.size), shape=list(a.shape), **meta)
  blocks.append(b); off += len(b)
  pad = (-off) % 8
  if pad: blocks.append(b'\0' * pad); off += pad
add('base', V0.astype(np.float32)); add('quads', np.array(bodyF, np.uint16))
# UV (MakeHuman): souřadnice vt a pro každý roh čtyřúhelníku těla index do nich
vt, fuv, grp = [], [], None
for l in open(R + '/3dobjs/base.obj'):
  if l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
  elif l.startswith('g '): grp = l.split()[1]
  elif l.startswith('f ') and grp == 'body': fuv.append([int(t.split('/')[1]) - 1 for t in l.split()[1:]])
assert len(fuv) == len(bodyF)
add('uv', np.array(vt, np.float32)); add('quad_uv', np.array(fuv, np.uint16))
# targets
names = sorted(os.path.basename(p)[:-10] for p in glob.glob(R + '/targets/macrodetails/*.target.gz'))
names = [n for n in names if n.startswith(('universal-', 'african-', 'asian-', 'caucasian-'))]
names += sorted('breast/' + os.path.basename(p)[:-10] for p in glob.glob(R + '/targets/breast/*.target.gz'))
# místní tvary trupu: zadek, boky, pas, břicho
for d in ['buttocks', 'hip', 'stomach']:
  names += sorted(d + '/' + os.path.basename(p)[:-10] for p in glob.glob(R + f'/targets/{d}/*.target.gz'))
tidx, tval, tstart, tnames = [], [], [0], []
for n in names:
  p = (R + '/targets/' + n if '/' in n else R + '/targets/macrodetails/' + n) + '.target.gz'
  rows = [l.split() for l in gzip.open(p, 'rt') if l.strip() and not l.startswith('#')]
  if not rows: continue
  a = np.array(rows, float)
  tidx.append(a[:, 0].astype(np.uint16)); tval.append(np.round(a[:, 1:4] * 100 / 0.01).astype(np.int16))
  tstart.append(tstart[-1] + len(a)); tnames.append('b:' + n[7:] if n.startswith('breast/') else ('l:' + n.split('/')[1] if '/' in n else n))
add('t_idx', np.concatenate(tidx)); add('t_val', np.concatenate(tval), scale=0.01); add('t_start', np.array(tstart, np.uint32), names=tnames)
print('targets', len(tnames), 'entries', tstart[-1])
# rig (Mixamo naming), joints as vertex sets
rig = json.load(open(R + '/rigs/standard/rig.mixamo.json'))['bones']
order, seen = [], set()
def visit(b):
  if b in seen: return
  p = rig[b]['parent']
  if p: visit(p)
  seen.add(b); order.append(b)
for b in rig: visit(b)
def jv(spec):
  if spec['strategy'] == 'CUBE': return sorted(groupVerts[spec['cube_name']])
  return spec['vertex_indices']
bones = [{'name': b, 'parent': order.index(rig[b]['parent']) if rig[b]['parent'] else -1, 'head': jv(rig[b]['head']), 'tail': jv(rig[b]['tail'])} for b in order]
# weights top-4
W = json.load(open(R + '/rigs/standard/weights.mixamo.json'))['weights']
per = [[] for _ in range(len(V0))]
for b, lst in W.items():
  bi = order.index(b)
  for v, w in lst: per[v].append((w, bi))
si = np.zeros((len(V0), 4), np.uint8); sw = np.zeros((len(V0), 4), np.uint8)
for v, l in enumerate(per):
  l = sorted(l, reverse=True)[:4]; s = sum(w for w, _ in l) or 1
  q = [round(255 * w / s) for w, _ in l]
  if q: q[0] += 255 - sum(q)
  for k, (w, bi) in enumerate(l): si[v, k] = bi; sw[v, k] = q[k]
add('skin_index', si); add('skin_weight', sw)
# neck edge loops (bottom → top) for stitching the GNM head; each starts at the
# front midline and continues toward +x (character's left)
from collections import defaultdict
ef, nb = defaultdict(list), defaultdict(set)
for fi, f in enumerate(bodyF):
  for k in range(4):
    ef[frozenset((f[k], f[(k + 1) % 4]))].append(fi); nb[f[k]].add(f[(k + 1) % 4]); nb[f[(k + 1) % 4]].add(f[k])
def walk(a, b):
  L = [a, b]
  while True:
    p, c = L[-2], L[-1]
    if len(nb[c]) != 4: return None
    fs = set(ef[frozenset((p, c))])
    nx = [n for n in nb[c] if n != p and not (set(ef[frozenset((c, n))]) & fs)]
    if len(nx) != 1: return None
    if nx[0] == L[0]: return L
    if nx[0] in L or len(L) > 400: return None
    L.append(nx[0])
neck = []
for a in [1524, 1522, 815, 809, 803, 797, 791, 787]:
  b = max(nb[a], key=lambda n: V0[n, 0] - abs(V0[n, 1] - V0[a, 1]))
  L = walk(a, b); assert L and len(L) == 42, a
  neck.append([int(v) for v in L])
headTop = int(max(set(v for f in bodyF for v in f), key=lambda i: V0[i, 1]))
hb = json.dumps(dict(hdr, meta=dict(vertices=len(V0), bones=bones, units='mm',
     neck=neck, headTop=headTop,
     eyes=[sorted(int(v) for v in groupVerts['joint-l-eye']), sorted(int(v) for v in groupVerts['joint-r-eye'])],
     license='MakeHuman / MPFB2 assets CC0 1.0 (makehumancommunity.org); macro blending as in Anny (NAVER, Apache 2.0)'))).encode()
hb += b' ' * ((-(4 + len(hb))) % 8)
with open(out, 'wb') as f:
  f.write(np.uint32(len(hb)).tobytes()); f.write(hb)
  for b in blocks: f.write(b)
print('written', out, round((4 + len(hb) + off) / 1e6, 2), 'MB', 'bones', len(bones))
