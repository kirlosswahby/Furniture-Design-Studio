import { validateAccessory } from '../domain/material-catalog.js';
export const slidingDefaults = {
  slidingCount: 2,
  trackCount: 2,
  trackDepth: 80,
  trackClearance: 2,
  slidingOverlap: 30,
  slidingSideGap: 2,
  slidingTopGap: 2,
  slidingBottomGap: 2,
};
export function slidingSettings(c) {
  const q = { ...slidingDefaults, ...c };
  for (const k of Object.keys(slidingDefaults))
    if (!Number.isFinite(q[k]) || q[k] < 0) throw Error('إعداد جرار غير صالح: ' + k);
  for (const k of ['slidingCount', 'trackCount'])
    if (!Number.isInteger(q[k]) || q[k] < 2 || q[k] > 6)
      throw Error('عدد الضلف والمسارات من2 إلى6.');
  if (q.trackCount > q.slidingCount) throw Error('عدد المسارات أكبر من عدد الضلف.');
  if (q.slidingRef) {
    validateAccessory(q.slidingRef);
    if (q.slidingRef.kind !== 'sliding') throw Error('اختر نظام ضلف جرار.');
  }
  return q;
}
export function slidingParts(s, c, cell) {
  const q = slidingSettings(c),
    T = c.thickness ?? s.materialSet?.front.T ?? s.T;
  if (q.trackDepth < q.trackCount * T + (q.trackCount - 1) * q.trackClearance)
    throw Error('حيز الجرار لا يكفي لسمك الضلف وخلوص المسارات.');
  if (
    q.slidingRef?.lengthMm !== null &&
    q.slidingRef?.lengthMm !== undefined &&
    q.slidingRef.lengthMm < cell.w - 0.01
  )
    throw Error('طول نظام الجرار المختار أقصر من الفتحة.');
  if (c.handle && c.handle !== 'none' && (q.trackDepth - T) / (q.trackCount - 1) - T < 30)
    throw Error(
      'المقبض البارز يحتاج فراغًا أكبر بين ضلف الجرار؛ اختر بدون مقبض أو راجع حيز النظام.',
    );
  const span = cell.w - 2 * q.slidingSideGap,
    w = (span + (q.slidingCount - 1) * q.slidingOverlap) / q.slidingCount,
    h = cell.h - q.slidingTopGap - q.slidingBottomGap,
    step = w - q.slidingOverlap;
  if (h <= 0 || w <= 0 || step <= 0 || q.slidingOverlap >= w / 2)
    throw Error('التراكب أو خلوصات الجرار لا تترك ضلفًا صالحة.');
  return Array.from({ length: q.slidingCount }, (_, i) => ({
    id: 'FC' + c.id + '_sliding_' + i,
    name: 'خلية ' + cell.number + ' · ضلفة جرار ' + (i + 1),
    x: cell.x + q.slidingSideGap + i * step,
    y: cell.y + q.slidingBottomGap,
    z: ((i % q.trackCount) * (q.trackDepth - T)) / (q.trackCount - 1),
    w,
    h,
    d: T,
    role: 'vertical',
    material: 'body',
    grain: 'L',
    fit: 'manual',
    anchor: null,
    layoutKind: 'cell',
    cellId: c.id,
    cellSpace: c.space,
    customThickness: true,
    edges: { top: true, bottom: true, left: true, right: true },
    meta: {
      role: 'face',
      sliding: true,
      slidingIndex: i,
      track: i % q.trackCount,
      systemDepth: q.trackDepth,
      clearance: q.trackClearance,
      slidingRef: q.slidingRef ?? null,
      systemWidth: cell.w,
      systemX: cell.x,
      systemY: cell.y,
      systemHeight: cell.h,
      hardware: {
        handle: c.handle ?? 'none',
        handleSize: c.handleSize ?? 96,
        handlePosition: c.handlePosition ?? 'center',
      },
    },
  }));
}
/** An absolute reserved front zone; recomputation never repeatedly subtracts it. */
export function fitSlidingInteriors(s) {
  const changed = new Map();
  const faces = s.panels.filter((p) => p.meta?.sliding);
  for (const p of s.panels.filter((p) => ['shelf', 'divider'].includes(p.layoutKind))) {
    let required = p.z;
    for (const f of faces)
      if (
        Math.min(p.x + p.w, f.meta.systemX + f.meta.systemWidth) - Math.max(p.x, f.meta.systemX) >
          0.01 &&
        Math.min(p.y + p.h, f.meta.systemY + f.meta.systemHeight) - Math.max(p.y, f.meta.systemY) >
          0.01
      )
        required = Math.max(required, f.meta.systemDepth + f.meta.clearance);
    if (required <= p.z + 0.01) continue;
    if (p.binding === 'fixed')
      throw Error('قطعة مثبتة تتعارض مع حيز الجرار: ' + p.name + '؛ راجع مقاسها أولًا.');
    changed.set(p.id, { ...p.edges });
    const rear = p.z + p.d;
    p.z = required;
    p.d = rear - required;
    if (p.d <= 0) throw Error('لا يوجد عمق كافٍ خلف الجرار: ' + p.name);
  }
  return changed;
}
