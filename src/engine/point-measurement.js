const EPS = 1e-8;
export function pointDistance(a, b, axis = 'direct') {
  if (![a, b].every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)))
    throw Error('نقطتا قياس غير صالحتين.');
  const index = { x: 0, y: 1, z: 2 }[axis];
  if (axis !== 'direct' && index === undefined) throw Error('اتجاه قياس غير صالح.');
  return index === undefined
    ? Math.hypot(...a.map((v, i) => b[i] - v))
    : Math.abs(b[index] - a[index]);
}
/** Orthographic projected faces carry exact world vertices; never infer a depth from blank screen. */
export function pickMeasurePoint(faces, x, y, radius = 12) {
  for (const f of [...faces].reverse()) {
    if (!f.world || f.p?.wood === false) continue;
    for (let i = 1; i < f.vs.length - 1; i++) {
      const inds = [0, i, i + 1],
        [a, b, c] = inds.map((j) => f.vs[j]),
        den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (Math.abs(den) < EPS) continue;
      const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / den,
        v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / den,
        w = 1 - u - v;
      if (Math.min(u, v, w) < -EPS) continue;
      const candidates = f.world.flatMap((p, j) => [
        { point: p, screen: f.vs[j], kind: 'ركن' },
        {
          point: p.map((v, k) => (v + f.world[(j + 1) % f.world.length][k]) / 2),
          screen: {
            x: (f.vs[j].x + f.vs[(j + 1) % f.vs.length].x) / 2,
            y: (f.vs[j].y + f.vs[(j + 1) % f.vs.length].y) / 2,
          },
          kind: 'منتصف حرف',
        },
      ]);
      const near = candidates
        .map((p) => ({ ...p, d: Math.hypot(p.screen.x - x, p.screen.y - y) }))
        .filter((p) => p.d <= radius)
        .sort((a, b) => a.d - b.d)[0];
      if (near) return { ...near, partId: f.id };
      return {
        point: [0, 1, 2].map(
          (k) => u * f.world[inds[0]][k] + v * f.world[inds[1]][k] + w * f.world[inds[2]][k],
        ),
        kind: 'على سطح',
        partId: f.id,
      };
    }
  }
  return null;
}
