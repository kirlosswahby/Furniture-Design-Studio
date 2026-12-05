import { validateSheetPlan, replayCuts, stockOptions } from './nesting-contract.js';
import { provePlacement } from './guillotine-layout.js';
/** Reduced trim keeps relative positions/orientations; re-prove the enlarged
 * rectangle directly, rather than first cutting away the newly available margin. */
export function adaptTrimIncumbent(plan, rows, previous, settings) {
  if (!previous || !(settings.trim < previous.trim) || settings.kerf !== previous.kerf)
    throw Error('لا يمكن نقل مرجع الهامش بهذه الإعدادات.');
  validateSheetPlan(plan, rows, previous);
  const delta = previous.trim - settings.trim,
    stocks = stockOptions(settings);
  const result = plan.map((input) => {
    const sh = structuredClone(input),
      product = stocks.find(
        (s) => (!sh.stockId || s.id === sh.stockId) && s.L === sh.L && s.W === sh.W,
      );
    if (!product) throw Error('تغير مقاس المخزون.');
    sh.placements = sh.placements.map((p) => ({ ...p, x: p.x - delta, y: p.y - delta }));
    Object.assign(
      sh,
      provePlacement(
        {
          x: settings.trim,
          y: settings.trim,
          w: sh.L - 2 * settings.trim,
          h: sh.W - 2 * settings.trim,
        },
        sh.placements,
        settings.kerf,
        { limit: 20000, deadline: Date.now() + 300 },
      ),
      { schemaVersion: 2, stockId: product.id, grain: product.grain, cost: product.cost },
    );
    sh.free = replayCuts(sh, settings);
    return sh;
  });
  validateSheetPlan(result, rows, settings);
  return result;
}
