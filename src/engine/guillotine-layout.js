import { EPS, splitRect } from './nesting-contract.js';

/** Prove an existing placement by full-span cuts, without moving any rectangle.
 * A kerf can overhang a waste boundary, never a part. Bounded backtracking also
 * considers the beginning of the next part minus kerf (unequal gap allowances). */
export function provePlacement(
  bounds,
  placements,
  kerf,
  { limit = 12000, deadline = Infinity } = {},
) {
  let visits = 0;
  const failed = new Set();
  const inside = (p, r) =>
    p.x >= r.x - EPS &&
    p.y >= r.y - EPS &&
    p.x + p.L <= r.x + r.w + EPS &&
    p.y + p.W <= r.y + r.h + EPS;
  if (!placements.every((p) => inside(p, bounds)))
    throw Error('المساحة غير كافية داخل حدود اللوح.');
  const solve = (r, ps) => {
    if (++visits > limit || Date.now() > deadline)
      throw Error('تعذر إثبات القص ضمن ميزانية التحقق.');
    if (!ps.length) return { ...r };
    if (
      ps.length === 1 &&
      Math.abs(ps[0].x - r.x) < EPS &&
      Math.abs(ps[0].y - r.y) < EPS &&
      Math.abs(ps[0].L - r.w) < EPS &&
      Math.abs(ps[0].W - r.h) < EPS
    )
      return { ...r, partCode: ps[0].code };
    const key = JSON.stringify([r.x, r.y, r.w, r.h, ps.map((p) => p.code)]);
    if (failed.has(key)) return null;
    const choices = [];
    for (const axis of ['V', 'H']) {
      const v = axis === 'V',
        low = v ? r.x : r.y,
        size = v ? r.w : r.h;
      const ats = [
        ...new Set(ps.flatMap((p) => [v ? p.x + p.L : p.y + p.W, (v ? p.x : p.y) - kerf])),
      ];
      for (const at of ats) {
        if (at <= low + EPS || at >= low + size - EPS) continue;
        const children = splitRect(r, axis, at, kerf),
          groups = children.map(() => []);
        let valid = true;
        for (const p of ps) {
          const i = children.findIndex((c) => inside(p, c));
          if (i < 0) {
            valid = false;
            break;
          }
          groups[i].push(p);
        }
        if (valid)
          choices.push({
            axis,
            at,
            children,
            groups,
            score:
              Math.max(...groups.map((g) => g.length)) + (groups.some((g) => !g.length) ? 0.1 : 0),
          });
      }
    }
    choices.sort((a, b) => a.score - b.score);
    for (const c of choices) {
      const children = c.children.map((q, i) => solve(q, c.groups[i]));
      if (children.every(Boolean)) return { ...r, axis: c.axis, at: c.at, children };
    }
    failed.add(key);
    return null;
  };
  const result = solve(bounds, placements);
  if (!result)
    throw Error('التوزيع لا يسمح بتسلسل قصات Guillotine صحيح؛ قد يتداخل سلاح القطع مع قطعة.');
  const nodes = [],
    cuts = [],
    free = [];
  const flatten = (r) => {
    const id = nodes.length,
      node = { x: r.x, y: r.y, w: r.w, h: r.h };
    nodes.push(node);
    if (r.axis) {
      Object.assign(node, { axis: r.axis, at: r.at });
      cuts.push({
        axis: r.axis,
        at: r.at,
        x: r.x,
        y: r.y,
        length: r.axis === 'V' ? r.h : r.w,
        step: cuts.length + 1,
      });
      node.children = r.children.map(flatten);
    } else if (r.partCode) node.partCode = r.partCode;
    else free.push({ ...node, node: id });
    return id;
  };
  flatten(result);
  return { tree: { root: 0, nodes }, cuts, free };
}
