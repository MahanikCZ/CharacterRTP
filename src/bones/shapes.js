/**
 * Společná vzdálenostní pole (mm) pro procedurální kosti: destička,
 * kapsle, elipsoid, trojúhelník a hladké sjednocení. Bez závislostí,
 * běží i ve Web Workeru.
 */

export function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export function capsule(x, y, z, a, b, r1, r2 = r1) {
  const pax = x - a[0], pay = y - a[1], paz = z - a[2];
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz || 1e-9;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / l2));
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}

/** Elipsoid se středem c a poloosami r (přibližná vzdálenost). */
export function ellipsoid(x, y, z, c, r) {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
  const k0 = Math.sqrt(px * px + py * py + pz * pz);
  const qx = px / r[0], qy = py / r[1], qz = pz / r[2];
  const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}

/**
 * Zploštělá destička podél úsečky a→b (zaoblený kvádr, který se k b zužuje).
 * up určuje směr „výšky“ průřezu (h1→h2), třetí směr je tloušťka (t1→t2).
 */
export function plate(x, y, z, a, b, up, h1, h2, t1, t2) {
  let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const L = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6;
  ux /= L; uy /= L; uz /= L;
  const du = up[0] * ux + up[1] * uy + up[2] * uz;
  let vx = up[0] - du * ux, vy = up[1] - du * uy, vz = up[2] - du * uz;
  const lv = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
  vx /= lv; vy /= lv; vz /= lv;
  const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const pu = px * ux + py * uy + pz * uz, pv = px * vx + py * vy + pz * vz, pw = px * wx + py * wy + pz * wz;
  const s = Math.min(1, Math.max(0, pu / L));
  const h = h1 + (h2 - h1) * s, t = t1 + (t2 - t1) * s;
  const r = Math.min(h, t) * 0.85;
  const qx = Math.abs(pu - L / 2) - L / 2, qy = Math.abs(pv) - h + r, qz = Math.abs(pw) - t + r;
  const ax = qx > 0 ? qx : 0, ay = qy > 0 ? qy : 0, az = qz > 0 ? qz : 0;
  const inside = qx > qy ? (qx > qz ? qx : qz) : (qy > qz ? qy : qz);
  return Math.sqrt(ax * ax + ay * ay + az * az) + (inside < 0 ? inside : 0) - r;
}

/** Přidá destičku hladkým sjednocením; je-li bod zjevně daleko, přeskočí výpočet. */
export function addPlate(d, k, x, y, z, a, b, up, h1, h2, t1, t2) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
  const hx = (b[0] - a[0]) / 2, hy = (b[1] - a[1]) / 2, hz = (b[2] - a[2]) / 2;
  const h = h1 > h2 ? h1 : h2, t = t1 > t2 ? t1 : t2;
  const R = Math.sqrt(hx * hx + hy * hy + hz * hz + h * h + t * t);
  if (Math.sqrt((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2) - R >= d + k) return d;
  return smin(d, plate(x, y, z, a, b, up, h1, h2, t1, t2), k);
}

/** Přidá kapsli (kužel se zaoblenými konci) hladkým sjednocením, se zrychlením. */
export function addCapsule(d, k, x, y, z, a, b, r1, r2 = r1) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2;
  const R = Math.sqrt(((b[0] - a[0]) / 2) ** 2 + ((b[1] - a[1]) / 2) ** 2 + ((b[2] - a[2]) / 2) ** 2) + Math.max(r1, r2);
  if (Math.sqrt((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2) - R >= d + k) return d;
  return smin(d, capsule(x, y, z, a, b, r1, r2), k);
}

/** Vzdálenost k trojúhelníku abc (bez tloušťky; tloušťka se odečte zvlášť). */
export function triangle(x, y, z, a, b, c) {
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const p = [x, y, z];
  const ba = sub(b, a), pa = sub(p, a), cb = sub(c, b), pb = sub(p, b), ac = sub(a, c), pc = sub(p, c);
  const n = cross(ba, ac);
  const inside = Math.sign(dot(cross(ba, n), pa)) + Math.sign(dot(cross(cb, n), pb)) + Math.sign(dot(cross(ac, n), pc)) < 2;
  let d2;
  if (inside) {
    const e = (v, w) => { const t = clamp(dot(v, w) / dot(v, v)); const q = [v[0] * t - w[0], v[1] * t - w[1], v[2] * t - w[2]]; return dot(q, q); };
    d2 = Math.min(e(ba, pa), e(cb, pb), e(ac, pc));
  } else {
    d2 = (dot(n, pa) ** 2) / dot(n, n);
  }
  return Math.sqrt(d2);
}
