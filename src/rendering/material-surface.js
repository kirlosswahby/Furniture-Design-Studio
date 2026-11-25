import { finishById } from '../domain/appearance.js';
import { edgeAxes } from '../engine/free-edges.js';
import { finishTexture } from './wood-texture.js';
export function visualGroup(p) {
  return p.layoutKind === 'face' || p.meta?.role === 'face' || p.kind === 'face' ? 'front' : 'body';
}
export function materialAxes(p) {
  const r = p.meta?.role;
  return edgeAxes({
    ...p,
    role:
      p.role ||
      (['side', 'divider'].includes(r)
        ? 'side'
        : ['bottom', 'top', 'shelf', 'rail'].includes(r)
          ? 'horizontal'
          : 'vertical'),
  });
}
/** Affine texture mapping for the existing orthographic renderer, anchored in part-local millimetres. */
export function surfaceTransform(local, screen, p, grainScale = 1) {
  const axes = materialAxes(p),
    grain = axes[p.grain === 'W' ? 1 : 0],
    ranges = [0, 1, 2].map(
      (i) => Math.max(...local.map((q) => q[i])) - Math.min(...local.map((q) => q[i])),
    ),
    plane = [0, 1, 2].filter((i) => ranges[i] > 1e-7),
    g = { x: 0, y: 1, z: 2 }[grain];
  if (plane.length !== 2) return null;
  const end = !plane.includes(g),
    v = end ? plane[1] : g,
    u = plane.find((i) => i !== v),
    a = local[0];
  for (let i = 1; i < local.length - 1; i++)
    for (let j = i + 1; j < local.length; j++) {
      const b = local[i],
        c = local[j],
        bu = b[u] - a[u],
        bv = b[v] - a[v],
        cu = c[u] - a[u],
        cv = c[v] - a[v],
        det = bu * cv - cu * bv;
      if (Math.abs(det) < 1e-9) continue;
      const B = { x: screen[i].x - screen[0].x, y: screen[i].y - screen[0].y },
        C = { x: screen[j].x - screen[0].x, y: screen[j].y - screen[0].y },
        ux = (B.x * cv - C.x * bv) / det,
        uy = (B.y * cv - C.y * bv) / det,
        vx = (C.x * bu - B.x * cu) / det,
        vy = (C.y * bu - B.y * cu) / det;
      if (Math.abs(ux * vy - uy * vx) < 1e-9) return null;
      const mmU = (280 * grainScale) / 256,
        mmV = ((end ? 280 : 1200) * grainScale) / 768;
      return {
        a: ux * mmU,
        b: uy * mmU,
        c: vx * mmV,
        d: vy * mmV,
        e:
          screen[0].x -
          ux * (a[u] + (p.grainOffset?.[['x', 'y', 'z'][u]] || 0)) -
          vx * (a[v] + (p.grainOffset?.[['x', 'y', 'z'][v]] || 0)),
        f:
          screen[0].y -
          uy * (a[u] + (p.grainOffset?.[['x', 'y', 'z'][u]] || 0)) -
          vy * (a[v] + (p.grainOffset?.[['x', 'y', 'z'][v]] || 0)),
        end,
      };
    }
  return null;
}
/** The caller supplies one closed path for all coplanar tiles, so routed surfaces have no seams. */
export function paintMaterial(
  ctx,
  { appearance, part, index, local, screen, invalid = false, bounds },
) {
  if (part.hardware || part.kind === 'accessory' || (part.color && !invalid)) return false;
  const finish = finishById(part.woodRef?.finishId || appearance[visualGroup(part)]);
  if (!finish) return false;
  ctx.save();
  ctx.fillStyle = finish.base;
  ctx.fill();
  ctx.clip();
  const b = bounds || {
    x: Math.min(...screen.map((q) => q.x)),
    y: Math.min(...screen.map((q) => q.y)),
    X: Math.max(...screen.map((q) => q.x)),
    Y: Math.max(...screen.map((q) => q.y)),
  };
  if (finish.kind === 'wood') {
    const matrix = surfaceTransform(local, screen, part, appearance.grainScale);
    if (matrix) {
      const pattern = ctx.createPattern(finishTexture(finish.id), 'repeat');
      pattern.setTransform(
        new DOMMatrix([matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f]),
      );
      ctx.fillStyle = pattern;
      ctx.fillRect(b.x - 1, b.y - 1, b.X - b.x + 2, b.Y - b.y + 2);
    }
  }
  const shade = [0, 0.05, 0.1, 0.07, 0, 0.15][index] ?? 0.1;
  if (shade) {
    ctx.fillStyle = `rgba(0,0,0,${shade})`;
    ctx.fillRect(b.x - 1, b.y - 1, b.X - b.x + 2, b.Y - b.y + 2);
  }
  if (invalid) {
    ctx.fillStyle = 'rgba(235,55,45,0.65)';
    ctx.fillRect(b.x - 1, b.y - 1, b.X - b.x + 2, b.Y - b.y + 2);
  }
  ctx.restore();
  return true;
}
