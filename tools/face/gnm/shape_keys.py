"""Derive animation shape keys from GNM expression space:
jaw_open (rigid jaw rotation about the condyles), eye blinks, pupil size and
15 visemes (Oculus/Ready Player Me naming) for lip sync.
Writes /tmp/gnm_shape_keys.json {name: expression vector (383)}.
usage: python shape_keys.py [render]"""
import sys, json, numpy as np
from gnm.shape import gnm_numpy, semantic_sampler as ss
g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
M = lambda n: np.asarray(g.vertex_group_mask(n)).astype(bool)
E = np.asarray(g.expression_basis, np.float64) * 1000
names = list(g.expression_names); NE = len(names)
V = np.asarray(g.template_vertex_positions, np.float64) * 1000
comp = lambda pre: np.array([n.startswith(pre) for n in names])
LOW = comp('lower_face') | comp('tongue'); EYEL = comp('left_eye'); EYER = comp('right_eye')

exS = ss.ExpressionSampler()
def preset(n, mask=None):
  v = np.asarray(exS.sample_expression(getattr(ss.Expression, n), num_samples=64, rng=np.random.default_rng(1))).mean(0)
  if mask is not None: v = v * mask
  return v

# --- jaw_open: lower jaw rotated 20° about the condyles ---
ears = np.where(M('ears'))[0]
front = ears[V[ears, 2] > np.percentile(V[ears, 2], 85)]
piv = np.array([0, V[front, 1].mean() - 8, V[front, 2].mean() + 6])
th = np.radians(20)
def rot(p, a):
  d = p - piv; y = d[:, 1] * np.cos(a) - d[:, 2] * np.sin(a); z = d[:, 1] * np.sin(a) + d[:, 2] * np.cos(a)
  return np.stack([p[:, 0], piv[1] + y, piv[2] + z], 1)
lt = np.where(M('lower_teeth_and_gums'))[0]; chin = np.where(M('chin_region'))[0]; ll = np.where(M('lower_lip'))[0]
keep = np.where(M('upper_lip') | M('nose_region') | M('upper_teeth_and_gums'))[0]
rows = [(lt, rot(V[lt], th) - V[lt], 3.0), (chin, rot(V[chin], th) - V[chin], 1.0), (ll, 0.85 * (rot(V[ll], th) - V[ll]), 1.0),
        (keep[::2], np.zeros((len(keep[::2]), 3)), 0.7)]
A = np.concatenate([w * E[:, i, :][LOW].transpose(1, 2, 0).reshape(-1, LOW.sum()) for i, t, w in rows])
b = np.concatenate([w * t.reshape(-1) for i, t, w in rows])
x = np.linalg.solve(A.T @ A + 5.0 * np.eye(LOW.sum()), A.T @ b)
jaw = np.zeros(NE); jaw[LOW] = x
got = np.einsum('e,evc->vc', jaw, E)[lt]; print('jaw: teeth target', np.linalg.norm(rows[0][1], axis=1).mean().round(1), 'got', np.linalg.norm(got, axis=1).mean().round(1))

K = {}
K['jaw_open'] = jaw
K['eye_blink_left'] = preset('WINK_LEFT', EYEL | EYER) * EYEL  # jen levé oko
K['eye_blink_right'] = preset('WINK_RIGHT', EYEL | EYER) * EYER
pup = np.zeros(NE); pup[names.index('pupils_000')] = 1.0; K['pupil_dilate'] = pup
low = lambda n, k=1.0: preset(n, LOW) * k
K['viseme_sil'] = np.zeros(NE)
K['viseme_PP'] = low('LIPS_ROLL_IN', 0.2) - 0.04 * jaw
K['viseme_FF'] = low('LIPS_ROLL_IN', 0.25) + 0.06 * jaw + low('SMILE_WIDE', 0.2)
K['viseme_TH'] = 0.25 * jaw + low('TONGUE_CENTER', 0.35)
K['viseme_DD'] = 0.3 * jaw + low('SMILE_WIDE', 0.15)
K['viseme_kk'] = 0.35 * jaw + low('SMILE_WIDE', 0.1)
K['viseme_CH'] = 0.2 * jaw + low('FUNNELER', 0.55)
K['viseme_SS'] = 0.08 * jaw + low('SMILE_WIDE', 0.35)
K['viseme_nn'] = 0.25 * jaw + low('SMILE_WIDE', 0.1)
K['viseme_RR'] = 0.2 * jaw + low('PUCKER', 0.45)
K['viseme_aa'] = 0.85 * jaw + low('HAPPY', 0.1)
K['viseme_E'] = 0.35 * jaw + low('SMILE_WIDE', 0.45)
K['viseme_I'] = 0.18 * jaw + low('SMILE_WIDE', 0.6)
K['viseme_O'] = 0.5 * jaw + low('FUNNELER', 0.8)
K['viseme_U'] = 0.12 * jaw + low('PUCKER', 0.9)
json.dump({k: v.tolist() for k, v in K.items()}, open('/tmp/gnm_shape_keys.json', 'w'))
print(list(K))
if len(sys.argv) > 1:
  sys.argv = ['x']
  exec(open('/home/user/characterrtp/tools/face/gnm/generate.py').read().split("idS=ss.IdentitySampler()")[0])
  from gnm.shape.semantic_sampler import _create_combined_one_hot_labels
  i0 = ss.IdentitySampler()._decoder.predict([np.zeros((1, 64), 'float32'), _create_combined_one_hot_labels(np.array([[1, 2]]), 2, 4)])[0]
  for k, v in K.items(): export(g(identity=i0, expression=v), f'/tmp/viz/k_{k}.json', '#d8a98f')
