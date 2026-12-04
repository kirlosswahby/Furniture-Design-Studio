import { packSequence, comparePlans } from './nesting-packer.js';
import { stockOptions, validateSheetPlan } from './nesting-contract.js';
/** A local alternative, never a translation of parts through an existing cut tree. */
export function* compactBottomCandidates(base, rows, settings, deadline = Infinity) {
  const stocks = stockOptions(settings),
    byCode = new Map(rows.map((p) => [p.code, p]));
  for (let si = 0; si < base.length && Date.now() < deadline; si++) {
    const sh = base[si];
    if (sh.placements.length < 4 || sh.placements.length > 150) continue;
    const bottom = [...sh.placements]
      .sort((a, b) => b.y + b.W - (a.y + a.W) || a.L * a.W - b.L * b.W)
      .slice(0, 3);
    if (!bottom.every((p) => Math.abs(p.y - bottom[0].y) < 1e-6)) continue;
    const ids = new Set(bottom.map((p) => p.code)),
      items = sh.placements.map((p) => byCode.get(p.code)),
      product = stocks.find((s) => s.id === sh.stockId);
    const width = (ps) => Math.max(...ps.map((p) => p.x + p.L)) - Math.min(...ps.map((p) => p.x));
    const orders = [
      items,
      [...items].sort((a, b) => Number(ids.has(a.code)) - Number(ids.has(b.code))),
      [...items].sort((a, b) => b.W - a.W),
      [...items].sort((a, b) => b.L - a.L),
    ];
    for (const order of orders)
      for (const split of [1, 0, 2, 3])
        for (const score of [0, 1, 2]) {
          if (Date.now() >= deadline) return;
          try {
            const candidate = packSequence(
              order,
              { ...settings, stock: [{ ...product, quantity: 1 }] },
              { split, score, maxSheets: 1 },
            );
            const sheet = candidate[0];
            if (candidate.length !== 1 || sheet.cuts.length > sh.cuts.length) continue;
            sheet.id = sh.id;
            const map = new Map(sheet.placements.map((p) => [p.code, p]));
            if (
              sh.placements.some(
                (p) =>
                  !ids.has(p.code) &&
                  (!map.get(p.code) ||
                    ['x', 'y', 'L', 'W', 'rotated'].some((k) => map.get(p.code)[k] !== p[k])),
              )
            )
              continue;
            const after = bottom.map((p) => map.get(p.code));
            if (
              after.some((p, i) => !p || p.y !== bottom[i].y || p.rotated !== bottom[i].rotated) ||
              width(after) >= width(bottom) - 1e-6
            )
              continue;
            const original = new Map(sh.placements.map((p) => [p.code, p]));
            sheet.placements = sheet.placements.map((p) => ({ ...original.get(p.code), ...p }));
            const plan = base.map((s, i) => (i === si ? sheet : s));
            validateSheetPlan(plan, rows, settings);
            if (comparePlans(plan, base, settings) >= 0) continue;
            yield plan;
          } catch {}
        }
  }
}
