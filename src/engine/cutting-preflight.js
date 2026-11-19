import { validateOrderCuts, validateSheetPlan, stockOptions } from './nesting-contract.js';

// Numeric comparison only, matching existing two-decimal cut rounding. Not a shop tolerance.
export const PREFLIGHT_EPS = 0.011;
// Physical gaps/vertices are unrounded millimetres; do not grant a 0.01mm shop allowance.
export const GEOMETRY_EPS = 1e-5;
export const preflightIssue = (code, message, partIds = [], evidence = {}) => ({
  code,
  severity: 'error',
  message,
  partIds,
  evidence,
});
const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= PREFLIGHT_EPS;

/** Independent physical-axis check; never calculate a replacement manufacturing size. */
export function physicalPanelSize(p) {
  const role = p.meta?.role,
    axis = p.meta?.orient;
  if (axis === 'verticalRail') return [p.w, p.h, p.d];
  if (axis === 'drawerSide') return [p.d, p.h, p.w];
  if (axis === 'drawerEnd') return [p.w, p.h, p.d];
  if (axis === 'drawerBottom') return [p.w, p.d, p.h];
  if (role === 'side' || role === 'divider') return [p.h, p.d, p.w];
  if (['bottom', 'top', 'shelf', 'rail'].includes(role)) return [p.w, p.d, p.h];
  if (['back', 'face'].includes(role)) return [p.h, p.w, p.d];
  if (role === 'plinth') return [p.w, p.h, p.d];
  if (role === 'leg') return [p.h, p.w, p.d];
  if (p.role === 'side') return [p.h, p.d, p.w];
  if (p.role === 'horizontal') return [p.w, p.d, p.h];
  if (p.role === 'vertical') return [p.h, p.w, p.d];
  return [NaN, NaN, NaN];
}

/** Measurements must be recomputed from physical parts, not inferred from non-overlap. */
export function auditClearances(measurements) {
  return measurements
    .filter(
      (m) =>
        !Number.isFinite(m.actual) ||
        !Number.isFinite(m.required) ||
        (m.exact
          ? Math.abs(m.actual - m.required) > GEOMETRY_EPS
          : m.actual < m.required - GEOMETRY_EPS),
    )
    .map((m) =>
      preflightIssue(
        'CLEARANCE',
        `${m.label}: الفعلي ${Number(m.actual).toFixed(2)} مم؛ ${m.exact ? 'المحدد' : 'الحد الأدنى'} ${Number(m.required).toFixed(2)} مم.`,
        m.partIds,
        m,
      ),
    );
}

/** Audits only: input parts/rows and captured historical orders are never changed. */
export function auditCuttingAssembly({
  parts,
  rows,
  expectedRows = rows,
  meshes,
  measurements = [],
}) {
  const issues = [],
    seen = new Set(),
    rowMap = new Map();
  for (const row of rows) {
    if (!row.id || rowMap.has(row.id))
      issues.push(preflightIssue('PART_ID', 'هوية قطعة مكررة أو مفقودة.', [row.id]));
    rowMap.set(row.id, row);
  }
  if (parts.length !== rows.length)
    issues.push(preflightIssue('PART_COUNT', 'عدد الأجزاء لا يطابق بيان القطعيات.'));
  for (const p of parts) {
    const row = rowMap.get(p.id);
    if (!['x', 'y', 'z', 'w', 'h', 'd'].every((k) => Number.isFinite(p[k])))
      issues.push(
        preflightIssue('PHYSICAL_GEOMETRY', 'موضع أو أبعاد هندسية غير صالحة: ' + p.id, [p.id]),
      );
    if (seen.has(p.id) || !row) {
      issues.push(preflightIssue('PART_ID', 'قطعة مكررة أو بلا صف قطعيات: ' + p.id, [p.id]));
      continue;
    }
    seen.add(p.id);
    const final = physicalPanelSize(p),
      E = Number(row.edgeMm),
      e = row.edges || {};
    if (
      !final.every((v) => Number.isFinite(v) && v > 0) ||
      ![row.finalL, row.finalW, row.T].every((v, i) => near(v, final[i]))
    )
      issues.push(
        preflightIssue(
          'FINAL_GEOMETRY',
          'المقاس النهائي أو السمك لا يطابق هندسة القطعة ' + p.id,
          [p.id],
          { final, row: [row.finalL, row.finalW, row.T] },
        ),
      );
    const cut = [final[0] - E * (+!!e.top + +!!e.bottom), final[1] - E * (+!!e.left + +!!e.right)];
    if (
      !Number.isFinite(E) ||
      E < 0 ||
      !cut.every((v) => v > 0) ||
      !near(cut[0], row.L) ||
      !near(cut[1], row.W)
    )
      issues.push(
        preflightIssue(
          'EDGE_DEDUCTION',
          'خصم شريط الحرف أو اتجاه محاوره غير مطابق: ' + p.id,
          [p.id],
          { expected: cut, actual: [row.L, row.W] },
        ),
      );
    const expected = expectedRows.find((r) => r.id === p.id);
    if (
      !expected ||
      [
        'code',
        'cut',
        'L',
        'W',
        'T',
        'finalL',
        'finalW',
        'materialId',
        'stockGroup',
        'grain',
        'edgeMm',
      ].some((k) => row[k] !== expected[k]) ||
      ['top', 'bottom', 'left', 'right'].some((k) => !!row.edges?.[k] !== !!expected.edges?.[k])
    )
      issues.push(
        preflightIssue('CUT_SYNC', 'بيان القطعيات لا يطابق لقطة التصميم: ' + p.id, [p.id]),
      );
    if (
      (p.edges &&
        ['top', 'bottom', 'left', 'right'].some((k) => !!p.edges[k] !== !!row.edges?.[k])) ||
      (p.grain && row.grain !== p.grain) ||
      row.cut !== (!p.excludeFromCut && !p.legRef) ||
      (p.woodRef && (row.materialId !== p.woodRef.code || !near(row.T, p.woodRef.T)))
    )
      issues.push(
        preflightIssue(
          'PHYSICAL_METADATA',
          'حواف/عروق/خامة أو استثناء القطعة لا يطابق هندستها: ' + p.id,
          [p.id],
        ),
      );
    if (meshes && !p.legRef) {
      const points = meshes.get(p.id);
      if (
        !points?.length ||
        ['x', 'y', 'z'].some(
          (axis, i) =>
            Math.abs(Math.min(...points.map((q) => q[i])) - p[axis]) > GEOMETRY_EPS ||
            Math.abs(Math.max(...points.map((q) => q[i])) - p[axis] - p[['w', 'h', 'd'][i]]) >
              GEOMETRY_EPS ||
            points.some((q) => !Number.isFinite(q[i])),
        )
      )
        issues.push(
          preflightIssue(
            'DISPLAY_GEOMETRY',
            'هندسة عرض القطعة لا تطابق موضعها أو مقاسها: ' + p.id,
            [p.id],
          ),
        );
    }
  }
  try {
    validateOrderCuts(rows);
  } catch (e) {
    issues.push(preflightIssue('CUT_CONTRACT', e.message));
  }
  issues.push(...auditClearances(measurements));
  return issues;
}

/** Called after packing and again before printing a sheet plan. Never writes the order. */
export function preflightNesting(order, settings = order.settings) {
  try {
    const audit = validateSheetPlan(order.layouts, order.parts, settings);
    return { ok: true, issues: [], audit };
  } catch (e) {
    return { ok: false, issues: [preflightIssue('NESTING', e.message)] };
  }
}

/** Search budget/price fields do not invalidate a physically identical historical plan. */
export function sameCutSettings(a, b) {
  const physical = (s) => ({
    L: Number(s.sheetL),
    W: Number(s.sheetW),
    kerf: Number(s.kerf),
    trim: Number(s.trim),
    grainLock: !!s.grainLock,
    stock: stockOptions(s)
      .map((p) =>
        Object.fromEntries(
          ['id', 'L', 'W', 'quantity', 'grain', 'materialId', 'material', 'stockGroup', 'T'].map(
            (k) => [k, k === 'T' && p[k] != null ? Number(p[k]) : (p[k] ?? null)],
          ),
        ),
      )
      .sort((x, y) => x.id.localeCompare(y.id)),
  });
  return JSON.stringify(physical(a)) === JSON.stringify(physical(b));
}
