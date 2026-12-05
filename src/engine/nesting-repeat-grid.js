import { groupKey, EPS } from './nesting-contract.js';
/** Only identical raw-cut rectangles with identical orientation permissions may share a grid.
 * Ordered grain-match strips remain atomic in the existing packer, never ordinary repeats.
 */
export function repeatKey(p) {
  if (p.grainMatch || p.matchMembers || p.facadeMatch || p.facadeMembers) return null;
  return JSON.stringify([
    groupKey(p),
    Number(p.L),
    Number(p.W),
    p.grain,
    p.allowRotation !== false,
    p.rotationAllowed !== false,
  ]);
}
export function repeatedGroups(items) {
  const groups = new Map();
  for (const p of items) {
    const key = repeatKey(p);
    if (key === null) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  return groups;
}
/** Bounded shape enumeration rather than a full DP/LP column-generation solver. */
export function gridChoices(op, rect, count, kerf, mode = 1) {
  const C = Math.min(count, Math.floor((rect.w + kerf + EPS) / (op.l + kerf))),
    R = Math.min(count, Math.floor((rect.h + kerf + EPS) / (op.w + kerf)));
  const shapes = [op];
  if (C < 1 || R < 1 || count < 2) return shapes;
  const columns = new Set([1, C, ...Array.from({ length: Math.min(C, 24) }, (_, i) => i + 1)]);
  for (const c of columns) {
    if (mode === 3 && c !== 1) continue;
    const maxRows = Math.min(
      R,
      Math.floor(count / c),
      mode === 2 ? 1 : Infinity,
      mode === 4 ? Math.max(1, Math.floor(8 / c)) : Infinity,
    );
    if (maxRows < 1) continue;
    const rs = new Set([1, maxRows]);
    for (const r of rs) {
      const n = c * r;
      if (n < 2 || n > count || (mode === 4 && n > 8)) continue;
      shapes.push({
        ...op,
        l: c * op.l + (c - 1) * kerf,
        w: r * op.w + (r - 1) * kerf,
        itemL: op.l,
        itemW: op.w,
        columns: c,
        rows: r,
        batchCount: n,
      });
    }
  }
  return shapes;
}
