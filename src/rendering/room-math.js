export const sub = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0),
  cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm = (a) => {
    const n = Math.hypot(...a) || 1;
    return a.map((v) => v / n);
  };
export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++)
      for (let k = 0; k < 4; k++) out[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
  return out;
}
export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2),
    m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}
/** Furniture coordinates are X right, Y up, Z into the cabinet; keep front views unmirrored. */
export function orthographic(left, right, bottom, top, near, far) {
  return new Float32Array([
    2 / (right - left),
    0,
    0,
    0,
    0,
    2 / (top - bottom),
    0,
    0,
    0,
    0,
    -2 / (far - near),
    0,
    -(right + left) / (right - left),
    -(top + bottom) / (top - bottom),
    -(far + near) / (far - near),
    1,
  ]);
}
export function lookAt(eye, target, up = [0, 1, 0]) {
  const z = norm(sub(eye, target)),
    x = norm(cross(z, up)),
    y = cross(x, z);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ]);
}
export function rayBox(origin, dir, b) {
  let lo = -Infinity,
    hi = Infinity;
  for (const [i, min, max] of [
    [0, b.minX, b.maxX],
    [1, b.minY, b.maxY],
    [2, b.minZ, b.maxZ],
  ]) {
    if (Math.abs(dir[i]) < 1e-9) {
      if (origin[i] < min || origin[i] > max) return null;
      continue;
    }
    const a = (min - origin[i]) / dir[i],
      c = (max - origin[i]) / dir[i];
    lo = Math.max(lo, Math.min(a, c));
    hi = Math.min(hi, Math.max(a, c));
  }
  return hi >= Math.max(0, lo) ? Math.max(0, lo) : null;
}
/** Two-sided ray/triangle intersection for displayed, opened and hidden fronts. */
export function rayTriangle(origin, dir, a, b, c) {
  const e1 = sub(b, a),
    e2 = sub(c, a),
    h = cross(dir, e2),
    det = dot(e1, h);
  if (Math.abs(det) < 1e-9) return null;
  const inv = 1 / det,
    s = sub(origin, a),
    u = dot(s, h) * inv;
  if (u < -1e-8 || u > 1 + 1e-8) return null;
  const q = cross(s, e1),
    v = dot(dir, q) * inv;
  if (v < -1e-8 || u + v > 1 + 1e-8) return null;
  const t = dot(e2, q) * inv;
  return t >= 0 ? t : null;
}
