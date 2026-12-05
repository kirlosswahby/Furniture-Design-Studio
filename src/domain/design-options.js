import { validateFrameAssembly } from './frame-assembly.js';
/** Explicit manufacturing feature; undefined retains legacy source formulas. */
export function rearGap(model) {
  return model.interiorRearGap ?? 2;
}
export function hasDesignOptions(v) {
  if (!v || typeof v !== 'object') return false;
  if (v.interiorRearGap !== undefined || v.depthInput !== undefined) return true;
  return Object.values(v).some((x) => x && typeof x === 'object' && hasDesignOptions(x));
}
export function validateDesignOptions(v) {
  validateFrameAssembly(v.frameAssembly);
  if (v.drawerVerticalMin !== undefined && v.drawerVerticalMin !== 20)
    throw Error('الخلوص الرأسي التلقائي غير مدعوم.');
  if (v.refinementVersion !== undefined && v.refinementVersion !== 1)
    throw Error('إصدار ضبط الضلفة غير مدعوم.');
  if (
    v.interiorRearGap !== undefined &&
    (!Number.isFinite(v.interiorRearGap) || v.interiorRearGap < 0 || v.interiorRearGap > 1000)
  )
    throw Error('خلوص الظهر غير صالح.');
  if (v.depthInput !== undefined && !['body', 'overall'].includes(v.depthInput))
    throw Error('مرجع العمق غير صالح.');
}

export function interiorBackLimit(m, D = m.D, B = m.B) {
  if (m.hasBack !== 'yes') return D;
  return m.back === 'groove' ? D - m.setback - B - rearGap(m) : D - (m.interiorRearGap ?? 0);
}

export function hasRefinements(v) {
  if (!v || typeof v !== 'object') return false;
  if (v.partSettings && Object.values(v.partSettings).some((p) => p?.hinge !== undefined))
    return true;
  if (Array.isArray(v.leafHinges)) return true;
  if (v.drawerVerticalMin !== undefined || v.refinementVersion === 1) return true;
  return Object.values(v).some((x) => x && typeof x === 'object' && hasRefinements(x));
}
