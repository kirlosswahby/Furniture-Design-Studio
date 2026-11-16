import { validateAccessory } from '../domain/material-catalog.js';
export const hingeCount = (height) => (height > 1000 ? 3 : 2);
export function effectiveHardware(state, p) {
  const set = state.accessorySet || state.model?.accessorySet,
    local = p.meta?.hardware || {},
    kind = local.handle || 'bar',
    ref = set?.[kind];
  return {
    ...local,
    handle: kind,
    handleSize: ref?.lengthMm ?? local.handleSize ?? 96,
    handleColor: ref?.color || '#384653',
    hingeColor: set?.hinge?.color || '#aeb9c4',
    slideColor: set?.slide?.color || '#8393a2',
    slideLength: set?.slide?.lengthMm ?? null,
  };
}
export function handleLength(p, hw) {
  return Math.min(
    hw.handleSize || 96,
    Math.max(16, (p.meta?.drawer === undefined ? p.h : p.w) - 20),
  );
}
export function accessoryBill(state, parts) {
  const set = state.accessorySet || state.model?.accessorySet;
  if (!set && !parts.some((p) => p.legRef)) return [];
  const rows = new Map(),
    add = (ref, qty, part, lengthMm = null) => {
      const key = ref.code + ':' + (lengthMm ?? '');
      const row = rows.get(key) || {
        code: ref.code,
        name: ref.name,
        unit: ref.unit,
        quantity: 0,
        lengthMm,
        price: ref.price,
        reference: structuredClone(ref),
        parts: [],
        sizing: ref.kind === 'slide' && ref.lengthMm === null ? 'represented' : 'specified',
      };
      row.quantity += qty;
      row.parts.push(part.id);
      rows.set(key, row);
    };
  for (const p of parts.filter((p) => p.legRef)) {
    validateAccessory(p.legRef);
    if (p.legRef.lengthMm !== null && Math.abs(p.legRef.lengthMm - p.h) > 0.01)
      throw Error('ارتفاع الرجل الجاهزة لا يطابق التصميم.');
    add(p.legRef, 1, p, p.h);
  }
  for (const p of (set ? parts : []).filter(
    (p) => p.meta?.role === 'face' || p.kind === 'face' || p.layoutKind === 'face',
  )) {
    const h = effectiveHardware(state, p);
    if (h.handle !== 'none') {
      const len = h.handle === 'bar' ? handleLength(p, h) : null;
      if (h.handle === 'bar' && set.bar.lengthMm && Math.abs(len - set.bar.lengthMm) > 0.01)
        throw Error('المقبض المختار لا يناسب أبعاد الواجهة: ' + p.name);
      add(set[h.handle], 1, p, len);
    }
    if (p.meta?.drawer === undefined) add(set.hinge, hingeCount(p.h), p);
    else {
      const group =
          p.motionGroup || (p.cellId ? 'FC' + p.cellId + '_' : '') + (p.meta?.boxPrefix || ''),
        side = parts.find(
          (q) =>
            (q.motionGroup === group || q.id.startsWith(group || '!')) &&
            q.meta?.orient === 'drawerSide',
        );
      if (!side) throw Error('تعذر ربط مجرى الدرج بصندوقه: ' + p.id);
      const length = set.slide.lengthMm ?? side.d;
      if (length > side.d + 0.01) throw Error('المجرى المختار أطول من صندوق الدرج: ' + p.name);
      add(set.slide, 1, p, length);
    }
  }
  return [...rows.values()].map((r) => ({
    ...r,
    total: r.price === null ? null : r.quantity * r.price,
  }));
}
