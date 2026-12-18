"""Šumy pro generátor kůže, spočítané v prostoru (3D) na povrchu postavy, takže
na švech UV nejsou vidět. Výstup (RGB PNG 1024², UV hlavy / těla):
  src/assets/skin/head_noise_1.png, body_noise_1.png  R skvrnitost (nízká frekvence), G pihy (tvar skvrny 0–1), B pořadí pihy (0–1)
  src/assets/skin/head_noise_2.png, body_noise_2.png  R znaménka (tvar), G pořadí znaménka, B stařecké skvrny (velké mapy)
Pořadí slouží k hustotě: piha je vidět, když je její pořadí menší než posuvník.
usage: python tools/face/gnm/build_skin_noise.py (z kořene repozitáře)"""
import sys, numpy as np
from scipy.spatial import cKDTree
from gnm.shape import gnm_numpy
sys.path.insert(0, 'tools/face/gnm'); sys.path.insert(0, 'tools/body')
import mh_body as mb
from skinbake import raster, dilate, save, S
rng = np.random.default_rng(7)

def fbm(P, scale, octaves=4, seed=0):
  """Hladký šum (součet vln s náhodnými směry) v bodech P (mm)."""
  r = np.random.default_rng(seed); out = np.zeros(len(P))
  amp, freq = 1.0, 1.0 / scale
  for _ in range(octaves):
    for _ in range(6):
      d = r.normal(size=3); d /= np.linalg.norm(d)
      out += amp * np.sin(P @ d * freq * 2 * np.pi + r.uniform(0, 6.3))
    amp *= 0.5; freq *= 2.1
  out -= out.min(); return out / out.max()
def spots(P, centers, radius, rank):
  """Pro každý bod: tvar nejbližší skvrny (1 uprostřed → 0 na okraji) a její pořadí."""
  t = cKDTree(centers); d, i = t.query(P)
  rr = radius[i] if np.ndim(radius) else radius
  f = np.clip(1 - (d / rr) ** 2, 0, 1)
  return f, np.where(f > 0, rank[i], 1.0)
def surface_points(V, Fq, n, rng):
  """Náhodné body na povrchu (čtyřúhelníky), rovnoměrně podle plochy."""
  a = np.linalg.norm(np.cross(V[Fq[:, 1]] - V[Fq[:, 0]], V[Fq[:, 3]] - V[Fq[:, 0]]), axis=1)
  q = rng.choice(len(Fq), n, p=a / a.sum()); u, v = rng.random(n), rng.random(n)
  p0, p1, p2, p3 = (V[Fq[q, k]] for k in range(4))
  return (1 - u)[:, None] * ((1 - v)[:, None] * p0 + v[:, None] * p3) + u[:, None] * ((1 - v)[:, None] * p1 + v[:, None] * p2)

def bake(V, quads, quv, name, n_freckles, n_moles, n_age):
  # poloha (mm) rozprostřená do UV
  tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]); tuv = np.concatenate([quv[:, [0, 1, 2]], quv[:, [0, 2, 3]]])
  pos, cov = raster(tuv, V[tris]); pos = dilate(pos, cov, 6)
  fc = surface_points(V, quads, n_freckles, rng); fcr = rng.uniform(0.6, 1.6, n_freckles); fck = rng.random(n_freckles)
  mc = surface_points(V, quads, n_moles, rng); mcr = rng.uniform(0.8, 2.2, n_moles); mck = rng.random(n_moles)
  ac = surface_points(V, quads, n_age, rng); acr = rng.uniform(3, 9, n_age); ack = rng.random(n_age)
  def noise(P):
    """Šumy v bodech P (mm): stejná funkce i pro ruce s vlastní texturou, aby navazovaly."""
    mott = fbm(P, 60, 4, 1) * 0.7 + fbm(P, 15, 3, 2) * 0.3
    ff, fr = spots(P, fc, fcr, fck)
    mf, mr = spots(P, mc, mcr, mck)
    af, ar = spots(P, ac, acr, ack)
    age = af * (ar < 0.6) * (0.6 + 0.4 * fbm(P, 4, 2, 3))
    return np.stack([mott, ff, fr], -1), np.stack([mf, mr, age], -1)
  n1, n2 = noise(pos.reshape(-1, 3))
  sh = (S, S, 3)
  save(n1.reshape(sh), f'src/assets/skin/{name}_noise_1.png')
  save(n2.reshape(sh), f'src/assets/skin/{name}_noise_2.png')
  print(name, 'hotovo')
  return noise

if __name__ == '__main__':
  g = gnm_numpy.GNM.from_remote(version=gnm_numpy.GNMMajorVersion.V3, variant=gnm_numpy.GNMVariant.HEAD)
  Q = np.asarray(g.quads); qu = np.asarray(g.quad_uvs); tile = np.asarray(g.quad_udim_tiles)
  skin = np.asarray(g.vertex_group_mask('skin')).astype(bool); qs = np.where(skin[Q].all(1) & (tile == 1001))[0]
  Vh = np.asarray(g.template_vertex_positions) * 1000
  bake(Vh, Q[qs], qu[qs], 'head', 9000, 25, 40)

  R = mb.ROOT
  V0, F, G = mb.load_obj(R + '/3dobjs/base.obj'); V0 = V0 * 100
  vt, fuv, grp = [], [], None
  for l in open(R + '/3dobjs/base.obj'):
    if l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
    elif l.startswith('g '): grp = l.split()[1]
    elif l.startswith('f ') and grp == 'body': fuv.append([int(t.split('/')[1]) - 1 for t in l.split()[1:]])
  bodyF = np.array([f for f, gg in zip(F, G) if gg == 'body'])
  noise = bake(V0, bodyF, np.array(vt)[np.array(fuv)], 'body', 40000, 120, 150)
  # ruce: vlastní textura se stejnými šumy (tools/body/handskin.py)
  from PIL import Image
  import handskin
  J = handskin.joints(V0, F, G)
  nails = np.asarray(Image.open('src/assets/skin/body_regions_1.png').convert('RGB'))[..., 1] / 255.0
  handskin.bake_hands(V0, bodyF, np.array(vt), np.array(fuv), J, noise, nails)
