import { allowedOrientations, EPS } from './nesting-contract.js';
/** MaxRects-BSSF/BAF proposal only. Final placements are rebuilt by the guillotine decoder. */
export function maxRectsSequence(items, settings, style = 0) {
  let left = [...items],
    result = [];
  while (left.length) {
    let free = [
        {
          x: 0,
          y: 0,
          w: settings.sheetL + settings.kerf - 2 * settings.trim,
          h: settings.sheetW + settings.kerf - 2 * settings.trim,
        },
      ],
      placed = false;
    while (true) {
      let best = null;
      for (let i = 0; i < left.length; i++)
        for (const r of free)
          for (const o of allowedOrientations(left[i], settings)) {
            const w = o.l + settings.kerf,
              h = o.w + settings.kerf;
            if (w > r.w + EPS || h > r.h + EPS) continue;
            const score = style ? r.w * r.h - w * h : Math.min(r.w - w, r.h - h);
            if (!best || score < best.score) best = { i, x: r.x, y: r.y, w, h, score };
          }
      if (!best) break;
      const p = left.splice(best.i, 1)[0];
      result.push(p);
      placed = true;
      const b = best,
        next = [];
      for (const r of free) {
        if (b.x >= r.x + r.w || b.x + b.w <= r.x || b.y >= r.y + r.h || b.y + b.h <= r.y) {
          next.push(r);
          continue;
        }
        if (b.x > r.x) next.push({ ...r, w: b.x - r.x });
        if (b.x + b.w < r.x + r.w) next.push({ ...r, x: b.x + b.w, w: r.x + r.w - b.x - b.w });
        if (b.y > r.y) next.push({ ...r, h: b.y - r.y });
        if (b.y + b.h < r.y + r.h) next.push({ ...r, y: b.y + b.h, h: r.y + r.h - b.y - b.h });
      }
      free = next.filter(
        (r, i) =>
          !next.some(
            (q, j) =>
              i !== j &&
              q.x <= r.x &&
              q.y <= r.y &&
              q.x + q.w >= r.x + r.w - EPS &&
              q.y + q.h >= r.y + r.h - EPS &&
              (q.w * q.h > r.w * r.h + EPS || j < i),
          ),
      );
    }
    if (!placed) {
      result.push(...left);
      break;
    }
  }
  return result;
}
