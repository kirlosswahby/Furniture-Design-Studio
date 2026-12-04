import { splitRect, validateSheetPlan, replayCuts, stockOptions, EPS } from './nesting-contract.js';
/** Rebuild the proof tree when trim shrinks; never reuse old cut coordinates with a new root. */
export function adaptTrimIncumbent(plan, rows, previous, settings) {
  if (!previous || !(settings.trim < previous.trim) || settings.kerf !== previous.kerf)
    throw Error('لا يمكن نقل مرجع الهامش بهذه الإعدادات.');
  validateSheetPlan(plan, rows, previous);
  const delta = previous.trim - settings.trim,
    stocks = stockOptions(settings);
  const result = plan.map((input) => {
    const sh = structuredClone(input);
    if (!sh.tree) {
      const nodes = [
        {
          x: previous.trim,
          y: previous.trim,
          w: sh.L - 2 * previous.trim,
          h: sh.W - 2 * previous.trim,
        },
      ];
      for (const c of sh.cuts) {
        const at = nodes.findIndex(
          (n) =>
            !n.axis &&
            Math.abs(n.x - c.x) < EPS &&
            Math.abs(n.y - c.y) < EPS &&
            Math.abs((c.axis === 'V' ? n.h : n.w) - c.length) < EPS,
        );
        if (at < 0) throw Error('قص مرجعي غير قابل للاسترجاع.');
        const n = nodes[at],
          children = splitRect(n, c.axis, c.at, previous.kerf).map((r) => {
            nodes.push({ x: r.x, y: r.y, w: r.w, h: r.h });
            return nodes.length - 1;
          });
        Object.assign(n, { axis: c.axis, at: c.at, children });
      }
      for (const p of sh.placements) {
        const n = nodes.find(
          (n) =>
            !n.axis &&
            Math.abs(n.x - p.x) < EPS &&
            Math.abs(n.y - p.y) < EPS &&
            Math.abs(n.w - p.L) < EPS &&
            Math.abs(n.h - p.W) < EPS,
        );
        if (!n || n.partCode) throw Error('تعذر عزل قطعة مرجعية.');
        n.partCode = p.code;
      }
      sh.tree = { root: 0, nodes };
      sh.schemaVersion = 2;
    }
    const oldRoot = sh.tree.nodes[sh.tree.root];
    if (!oldRoot) throw Error('المرجع يحتاج شجرة قص كاملة.');
    const product = stocks.find((s) => s.id === sh.stockId && s.L === sh.L && s.W === sh.W);
    if (!product) throw Error('تغير مقاس المخزون.');
    const nodes = [
        {
          x: settings.trim,
          y: settings.trim,
          w: sh.L - 2 * settings.trim,
          h: sh.W - 2 * settings.trim,
        },
      ],
      cuts = [];
    let leaf = 0;
    const cut = (axis, at) => {
      const r = nodes[leaf],
        children = splitRect(r, axis, at, settings.kerf).map((q) => {
          nodes.push({ x: q.x, y: q.y, w: q.w, h: q.h });
          return nodes.length - 1;
        });
      r.axis = axis;
      r.at = at;
      r.children = children;
      cuts.push({
        axis,
        at,
        x: r.x,
        y: r.y,
        length: axis === 'V' ? r.h : r.w,
        step: cuts.length + 1,
      });
      leaf = children[0];
    };
    if (nodes[leaf].w - oldRoot.w > EPS) cut('V', settings.trim + oldRoot.w);
    if (nodes[leaf].h - oldRoot.h > EPS) cut('H', settings.trim + oldRoot.h);
    const mapping = new Map([[sh.tree.root, leaf]]);
    for (let i = 0; i < sh.tree.nodes.length; i++)
      if (i !== sh.tree.root) {
        mapping.set(i, nodes.length);
        nodes.push({});
      }
    sh.tree.nodes.forEach((n, i) => {
      const next = { ...n, x: n.x - delta, y: n.y - delta };
      if (n.axis) next.at = n.at - delta;
      if (n.children) next.children = n.children.map((c) => mapping.get(c));
      nodes[mapping.get(i)] = next;
    });
    sh.tree = { root: 0, nodes };
    sh.cuts = [
      ...cuts,
      ...sh.cuts.map((c) => ({ ...c, x: c.x - delta, y: c.y - delta, at: c.at - delta })),
    ].map((c, i) => ({ ...c, step: i + 1 }));
    sh.placements = sh.placements.map((p) => ({ ...p, x: p.x - delta, y: p.y - delta }));
    sh.grain = product.grain;
    sh.cost = product.cost;
    sh.free = replayCuts(sh, settings);
    return sh;
  });
  validateSheetPlan(result, rows, settings);
  return result;
}
