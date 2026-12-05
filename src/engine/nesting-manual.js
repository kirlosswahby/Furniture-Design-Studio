import { allowedOrientations, validateSheetPlan, replayCuts } from './nesting-contract.js';
import { provePlacement } from './guillotine-layout.js';

/** Layout edit only: captured cut rows, band axes, unit geometry and all other
 * placements remain byte-for-byte unchanged. A matched facade rotates atomically. */
export function rotateManualLayout(order, code) {
  validateSheetPlan(order.layouts, order.parts, order.settings);
  const row = order.parts.find((p) => p.code === code);
  if (!row) throw Error('القطعة غير موجودة.');
  const group = row.facadeMatch || row.grainMatch,
    key = row.facadeMatch ? 'facadeMatch' : 'grainMatch',
    members = group ? order.parts.filter((p) => p[key]?.id === group.id) : [row],
    codes = new Set(members.map((p) => p.code)),
    layouts = structuredClone(order.layouts),
    sh = layouts.find((s) => s.placements.some((p) => p.code === code)),
    selected = sh.placements.filter((p) => codes.has(p.code));
  if (selected.length !== members.length) throw Error('مجموعة الواجهة غير مكتملة على اللوح.');
  for (const p of selected) {
    const r = members.find((r) => r.code === p.code);
    if (!allowedOrientations(r, order.settings, sh).some((o) => o.rotated !== p.rotated))
      throw Error(
        'لا يصلح: التدوير يخالف اتجاه العروق أو منع الدوران. الواجهة المتصلة تُدار كمجموعة كاملة.',
      );
  }
  const x0 = Math.min(...selected.map((p) => p.x)),
    y0 = Math.min(...selected.map((p) => p.y)),
    w = Math.max(...selected.map((p) => p.x + p.L)) - x0,
    h = Math.max(...selected.map((p) => p.y + p.W)) - y0,
    clockwise = !selected[0].rotated;
  for (const p of selected) {
    const x = p.x - x0,
      y = p.y - y0,
      l = p.L,
      ww = p.W;
    p.x = x0 + (clockwise ? h - y - ww : y);
    p.y = y0 + (clockwise ? x : w - x - l);
    p.L = ww;
    p.W = l;
    p.rotated = !p.rotated;
  }
  const proof = provePlacement(
    {
      x: order.settings.trim,
      y: order.settings.trim,
      w: sh.L - 2 * order.settings.trim,
      h: sh.W - 2 * order.settings.trim,
    },
    sh.placements,
    order.settings.kerf,
    { limit: 20000, deadline: Date.now() + 750 },
  );
  Object.assign(sh, proof, { schemaVersion: 2 });
  sh.free = replayCuts(sh, order.settings);
  validateSheetPlan(layouts, order.parts, order.settings);
  return { layouts, codes: [...codes], group: !!group };
}
