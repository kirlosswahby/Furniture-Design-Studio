import { calculateFreeDesign } from './free-designer.js';
import { configureBody } from './free-layout.js';
import { allowedOrientations } from './nesting-contract.js';
export function backStockReview(state, trim = 10) {
  if (!Number.isFinite(trim) || trim < 0 || trim > 1000)
    throw Error('تشذيب مراجعة الظهر غير صالح.');
  const r = calculateFreeDesign(state);
  if (r.issues.length || r.collisions.length)
    throw Error([...r.issues, ...r.collisions].join(' | '));
  return r.parts.flatMap((p, i) => {
    if (p.layoutKind !== 'back' || p.excludeFromCut) return [];
    const [L, W, T] = r.cuts[i].cut,
      wood = p.woodRef;
    const fits = wood
      ? allowedOrientations(
          { ...p, L, W, T },
          { grainLock: false },
          { grain: wood.sheetGrain },
        ).some((o) => o.l <= wood.sheetL - 2 * trim + 1e-5 && o.w <= wood.sheetW - 2 * trim + 1e-5)
      : null;
    return [
      { id: p.id, name: p.name, part: p, final: r.cuts[i].final, raw: [L, W, T], wood, fits, trim },
    ];
  });
}
/** Explicit equal-width existing-engine proposals, no joinery/allowance invention. */
export function backSplitProposals(state, trim = 10) {
  const current = backStockReview(state, trim);
  if (!current.some((p) => p.fits === false)) return [];
  const m = state.sourceDocument?.model || state.bodyConfig;
  if (!m) return []; // Manual backs retain their explicit geometry.
  // Renamed split IDs cannot inherit unreviewed drilling, grain, bands or wood overrides.
  if (
    current.some(
      (r) =>
        Object.keys(state.partSettings?.[r.id] || {}).length ||
        Object.keys(state.sourceDocument?.partConfig?.[r.id.replace(/^TP_/, '')] || {}).length,
    )
  )
    return [];
  const source = state.sourceDocument;
  if (
    [
      ...Object.keys(source?.overrides || {}),
      ...Object.keys(source?.partConfig || {}),
      ...(source?.deletedParts || []),
      ...(source?.cutExcluded || []),
    ].some((id) => /^back\d*$/.test(id))
  )
    return [];
  const proposals = [];
  for (let n = 2; n <= 4; n++) {
    if (n <= Number(m.backSections || 1)) continue;
    try {
      const next = configureBody(state, { backSections: n }),
        rows = backStockReview(next, trim);
      if (!rows.length || rows.some((p) => p.fits !== true)) continue;
      const ordered = [...rows].sort((a, b) => a.part.x - b.part.x);
      const seams = ordered.slice(1).map((row) => {
        const b = row.part,
          x = b.x;
        const supports = next.panels
          .filter(
            (p) =>
              p.layoutKind === 'divider' &&
              p.x <= x + 1e-5 &&
              p.x + p.w >= x - 1e-5 &&
              p.z + p.d >= b.z - 1e-5 &&
              p.z <= b.z + b.d + 1e-5 &&
              Math.min(p.y + p.h, b.y + b.h) > Math.max(p.y, b.y) + 1e-5,
          )
          .map((p) => ({
            id: p.id,
            height: Math.min(p.y + p.h, b.y + b.h) - Math.max(p.y, b.y),
            leftBearing: Math.max(0, x - p.x),
            rightBearing: Math.max(0, p.x + p.w - x),
          }));
        return { x, supports };
      });
      proposals.push({ count: n, rows, seams });
    } catch {
      /* Existing engine can reject topology/part overrides; never bypass it. */
    }
  }
  return proposals;
}
