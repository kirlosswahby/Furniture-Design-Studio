import { prepareManufacturing, preflightMessage } from './manufacturing-preflight.js';
import { calculateFreeDesign } from '../engine/free-designer.js';
import { fromCabinetDocument, setPartSettings } from '../engine/free-layout.js';
import { orderSerial } from './codes.js';
const clone = (v) => structuredClone(v);
export function factoryEdgeContext(project, orderId, code) {
  const order = project.orders.find((o) => o.id === orderId),
    row = order?.parts.find((p) => p.code === code);
  if (!row) throw Error('القطعة غير موجودة في الأمر.');
  for (const captured of order.units) {
    const u = project.units.find(
      (u) => u.code === captured.code && (!captured.id || captured.id === u.id),
    );
    if (!u || (u.revision || 1) !== (captured.revision || 1))
      throw Error('هذا أمر سابق لتصميم تغير؛ أصدر أمرًا من التصميم الحالي قبل تعديل الشريط.');
  }
  const unit = project.units.find((u) => u.code === row.unit),
    state = unit.data.documentType === 'free' ? unit.data.state : fromCabinetDocument(unit.data),
    result = calculateFreeDesign(state);
  const panel = result.parts.find(
    (p) => p.id === (unit.data.documentType === 'free' ? row.id : 'TP_' + row.id),
  );
  if (!panel) throw Error('تعذر مطابقة القطعة مع التصميم.');
  return { order, row, unit, state, panel };
}
const geometry = (p) =>
  JSON.stringify([
    p.code,
    p.id,
    p.unit,
    p.cut,
    p.L,
    p.W,
    p.T,
    p.finalL,
    p.finalW,
    p.grain,
    p.materialId,
    p.stockGroup,
    p.edges,
    p.edgeMm,
    p.allowRotation,
    p.rotationAllowed,
    p.grainMatch,
    p.machining,
    p.joint,
  ]);
export function prepareFactoryEdgeEdit(input, orderId, code, edges, catalog) {
  const project = clone(input),
    context = factoryEdgeContext(project, orderId, code),
    { order, row, unit } = context;
  if (
    Object.keys(edges).sort().join(',') !== 'bottom,left,right,top' ||
    Object.values(edges).some((v) => typeof v !== 'boolean')
  )
    throw Error('الحواف غير صالحة.');
  if (unit.data.documentType === 'free')
    unit.data.state = setPartSettings(unit.data.state, row.id, { edges });
  else {
    unit.data.overrides ??= {};
    unit.data.overrides[row.id] = { ...unit.data.overrides[row.id], sides: { ...edges } };
  }
  unit.revision = (unit.revision || 1) + 1;
  const checked = prepareManufacturing(
    project,
    order.units.map((c) => project.units.find((u) => u.code === c.code)),
    catalog,
    { facadeMatch: order.settings.facadeMatch === true },
  );
  if (!checked.ok) throw Error(preflightMessage(checked));
  for (const fresh of checked.rows) {
    const captured = order.parts.find((p) => p.code === fresh.code);
    for (const key of ['allowRotation', 'rotationAllowed'])
      if (captured && Object.hasOwn(captured, key)) fresh[key] = captured[key];
  }
  const next = checked.rows.find((p) => p.code === code);
  if (
    !next ||
    [
      'id',
      'unit',
      'cut',
      'T',
      'finalL',
      'finalW',
      'grain',
      'materialId',
      'stockGroup',
      'edgeMm',
    ].some((k) => next[k] !== row[k])
  )
    throw Error('رفض التعديل: المقاس النهائي للقطعة يجب أن يظل ثابتًا.');
  if (
    checked.rows.length !== order.parts.length ||
    order.parts.some(
      (p) =>
        p.code !== code &&
        geometry(p) !== geometry(checked.rows.find((q) => q.code === p.code) || {}),
    )
  )
    throw Error('هذا التعديل يغير قطعًا أخرى؛ راجعه من المصمم.');
  unit.data = checked.units.find((u) => u.code === unit.code).data;
  const revised = {
    ...clone(order),
    id: 'order' + Date.now() + Math.random().toString(36).slice(2, 8),
    code: orderSerial(project.orders),
    date: new Date().toISOString(),
    revisionOf: order.code,
    parts: checked.rows,
    accessories: checked.accessories,
    units: order.units.map((c) => ({
      ...c,
      revision: project.units.find((u) => u.code === c.code).revision || 1,
    })),
    layouts: [],
    layoutSummary: null,
    settings: {
      ...clone(order.settings),
      ...(order.settings.manualLayoutLocked !== undefined ? { manualLayoutLocked: false } : {}),
    },
  };
  project.orders.push(revised);
  return {
    project,
    order: revised,
    previous: row,
    next,
    panel: context.panel,
    E: context.state.E,
    warnings: checked.issues.filter((i) => i.severity === 'warning'),
  };
}
