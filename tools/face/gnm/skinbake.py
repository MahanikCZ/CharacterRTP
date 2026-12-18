"""Sdílené funkce pro pečení map kůže do UV (rasterizace trojúhelníků, rozšíření za okraj ostrovů, uložení)."""
import numpy as np
from PIL import Image

S = 1024
def raster(tris_uv, tris_val, size=S):
  """tris_uv (n,3,2) v 0–1, tris_val (n,3,c) → obraz (size,size,c) a maska pokrytí."""
  c = tris_val.shape[2]; img = np.zeros((size, size, c), np.float32); cov = np.zeros((size, size), bool)
  P = tris_uv * [size, size]; P[..., 1] = size - P[..., 1]
  for t in range(len(P)):
    p = P[t]; x0, y0 = np.floor(p.min(0)).astype(int); x1, y1 = np.ceil(p.max(0)).astype(int)
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size - 1), min(y1, size - 1)
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    a, b, cc = p
    d = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1])
    if abs(d) < 1e-12: continue
    l1 = ((b[1] - cc[1]) * (xs - cc[0]) + (cc[0] - b[0]) * (ys - cc[1])) / d
    l2 = ((cc[1] - a[1]) * (xs - cc[0]) + (a[0] - cc[0]) * (ys - cc[1])) / d
    l3 = 1 - l1 - l2
    m = (l1 >= -0.01) & (l2 >= -0.01) & (l3 >= -0.01)
    if not m.any(): continue
    val = l1[..., None] * tris_val[t, 0] + l2[..., None] * tris_val[t, 1] + l3[..., None] * tris_val[t, 2]
    sub = img[y0:y1 + 1, x0:x1 + 1]; sub[m] = val[m]; cov[y0:y1 + 1, x0:x1 + 1] |= m
  return img, cov
def dilate(img, cov, n=8):
  """Rozšíří hodnoty za okraj ostrovů UV (aby na švech nevznikly tmavé čáry)."""
  img = img.copy(); cov = cov.copy()
  for _ in range(n):
    acc = np.zeros_like(img); cnt = np.zeros(cov.shape, np.float32)
    for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
      sh = np.roll(np.roll(img, dy, 0), dx, 1); sc = np.roll(np.roll(cov, dy, 0), dx, 1)
      acc += sh * sc[..., None]; cnt += sc
    new = (~cov) & (cnt > 0)
    img[new] = acc[new] / cnt[new][:, None]; cov |= new
  return img
def smooth_vertex(vals, quads, it=6):
  nb = [[] for _ in range(len(vals))]
  for q in quads:
    for k in range(4): nb[q[k]].append(q[(k + 1) % 4]); nb[q[(k + 1) % 4]].append(q[k])
  nb = [np.array(sorted(set(x)), int) for x in nb]
  for _ in range(it):
    vals = np.array([0.5 * vals[i] + 0.5 * vals[n].mean(0) if len(n) else vals[i] for i, n in enumerate(nb)])
  return vals
def save(img, path):
  img = np.clip(img, 0, 1)
  if img.shape[2] < 3: img = np.concatenate([img, np.zeros(img.shape[:2] + (3 - img.shape[2],), img.dtype)], 2)
  Image.fromarray((img * 255).astype(np.uint8), 'RGB').save(path, optimize=False)

