import { validateAccessory } from '../domain/material-catalog.js';
import { validateSheetPlan, validateOrderCuts } from './nesting-contract.js';
const money = (n) => {
  if (!Number.isFinite(n)) throw Error('إجمالي تكلفة خارج النطاق الرقمي.');
  return Math.round((n + Number.EPSILON) * 100) / 100;
};
/** Prices are order-local estimates, independent of manufacturing geometry. */
export function validateCosting(value) {
  if (value === undefined) return;
  if (
    !value ||
    value.version !== 1 ||
    typeof value.prices !== 'object' ||
    !value.prices ||
    Array.isArray(value.prices) ||
    !value.extras ||
    typeof value.extras !== 'object'
  )
    throw Error('بيانات تكلفة التصنيع غير صالحة.');
  if (
    Array.isArray(value.extras) ||
    Object.keys(value.extras).some(
      (k) => !['cutting', 'transport', 'installation', 'waste'].includes(k),
    )
  )
    throw Error('مصروف تصنيع غير معروف.');
  if (value.bands) {
    if (typeof value.bands !== 'object' || Array.isArray(value.bands))
      throw Error('خامات الشريط غير صالحة.');
    for (const b of Object.values(value.bands)) {
      validateAccessory(b);
      if (b.kind !== 'edgeBand') throw Error('البند المختار ليس شريط حرف.');
    }
  }
  for (const n of [...Object.values(value.prices), ...Object.values(value.extras)])
    if (n !== null && (!Number.isFinite(n) || n < 0)) throw Error('السعر أو المصروف غير صالح.');
}
export function manufacturingCost(order, costing = order.costing) {
  validateCosting(costing);
  validateOrderCuts(order.parts);
  const lines = new Map();
  const add = (key, name, code, unit, quantity, price, extra = {}) => {
    if (!lines.has(key)) lines.set(key, { key, name, code, unit, quantity: 0, price, ...extra });
    lines.get(key).quantity += quantity;
  };
  let nestingReady = false;
  if (order.layouts?.length) {
    validateSheetPlan(order.layouts, order.parts, order.settings);
    nestingReady = true;
    for (const sh of order.layouts) {
      const row = order.parts.find((p) => sh.placements.some((q) => q.code === p.code));
      const key = JSON.stringify([
        'sheet',
        sh.materialId || sh.material,
        sh.T,
        sh.stockId,
        sh.L,
        sh.W,
      ]);
      add(
        key,
        `${sh.material} · ${sh.T} مم · ${sh.L} × ${sh.W}`,
        sh.materialId || 'غير محدد',
        'لوح',
        1,
        order.settings.stock?.length
          ? (order.settings.stock.find((s) => s.id === sh.stockId)?.cost ?? null)
          : row?.woodRef?.sheetL === sh.L && row?.woodRef?.sheetW === sh.W
            ? row.woodRef.price
            : null,
      );
    }
  }
  if (!nestingReady)
    for (const p of order.parts.filter((p) => p.cut)) {
      const key = JSON.stringify([
        'pending-sheet',
        p.materialId || p.material,
        p.T,
        p.stockGroup || '',
      ]);
      if (!lines.has(key))
        lines.set(key, {
          key,
          name: `${p.material} · ${p.T} مم · مقاس اللوح حسب المخزون`,
          code: p.materialId || 'غير محدد',
          unit: 'لوح',
          quantity: null,
          price: null,
          pending: true,
        });
    }
  for (const a of order.accessories || []) {
    const key = JSON.stringify(['accessory', a.code, a.lengthMm, a.price ?? null]);
    add(
      key,
      a.name + (a.lengthMm ? ` · ${a.lengthMm} مم` : ''),
      a.code,
      a.unit === 'pair' ? 'زوج' : 'قطعة',
      a.quantity,
      a.price ?? null,
    );
  }
  for (const p of order.parts) {
    if (!p.cut) continue;
    const e = p.edges || {};
    if (!['top', 'bottom', 'left', 'right'].some((k) => e[k])) continue;
    const t = p.edgeMm,
      finalL = Number.isFinite(p.finalL)
        ? p.finalL
        : Number.isFinite(t)
          ? p.L + (Number(!!e.top) + Number(!!e.bottom)) * t
          : NaN,
      finalW = Number.isFinite(p.finalW)
        ? p.finalW
        : Number.isFinite(t)
          ? p.W + (Number(!!e.left) + Number(!!e.right)) * t
          : NaN;
    if (!Number.isFinite(finalL) || !Number.isFinite(finalW))
      throw Error(
        'المقاسات النهائية غير متاحة لحساب شريط القطعة ' +
          p.code +
          '؛ أصدر أمرًا حديثًا من التصميم.',
      );
    const length =
      (Number(!!e.top) + Number(!!e.bottom)) * finalW +
      (Number(!!e.left) + Number(!!e.right)) * finalL;
    const finish = p.woodRef?.finishId || p.materialId || p.material;
    const key = JSON.stringify(['band', finish, p.T, p.edgeMm]);
    add(
      key,
      `شريط حرف · ${finish} · لوح ${p.T} مم · سمك الشريط ${p.edgeMm} مم`,
      'غير معيّن',
      'متر طولي',
      length / 1000,
      null,
      { band: true, finishId: finish, boardT: p.T, edgeMm: p.edgeMm },
    );
  }
  for (const line of lines.values()) {
    const assignment = costing?.bands?.[line.key];
    if (line.band && assignment) {
      if (
        assignment.kind !== 'edgeBand' ||
        assignment.thicknessMm !== line.edgeMm ||
        assignment.widthMm < line.boardT ||
        assignment.finishId !== line.finishId
      )
        throw Error('الشريط المختار لا يطابق سمك أو لون الحافة.');
      line.code = assignment.code;
      line.name = assignment.name;
      line.price = assignment.price;
    }
    if (!line.pending && Object.hasOwn(costing?.prices || {}, line.key))
      line.price = costing.prices[line.key];
    line.total = line.pending || line.price === null ? null : money(line.price * line.quantity);
  }
  const rows = [...lines.values()],
    extras = costing?.extras || {};
  const subtotal = money(rows.reduce((n, l) => n + (l.total ?? 0), 0)),
    extraTotal = money(Object.values(extras).reduce((n, v) => n + (v ?? 0), 0));
  return {
    lines: rows,
    nestingReady,
    missing: rows.filter((l) => !l.pending && l.price === null).length,
    subtotal,
    extraTotal,
    total: money(subtotal + extraTotal),
    complete: nestingReady && rows.every((l) => l.price !== null),
  };
}
/** Capture only an unambiguous registered physical band for a newly issued order. */
export function initialOrderCosting(order, catalog) {
  const result = { version: 1, prices: {}, extras: {}, bands: {} };
  for (const line of manufacturingCost({
    ...order,
    accessories: [],
    layouts: [],
    costing: undefined,
  }).lines.filter((l) => l.band)) {
    const matches = catalog.accessories.filter(
      (a) =>
        a.active &&
        a.kind === 'edgeBand' &&
        a.finishId === line.finishId &&
        a.thicknessMm === line.edgeMm &&
        a.widthMm >= line.boardT,
    );
    if (matches.length === 1) result.bands[line.key] = structuredClone(matches[0]);
  }
  return result;
}
