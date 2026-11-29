import { resolveFreeLayout, resizeFreeDesign } from './free-layout.js';
import { calculateFreeDesign } from './free-designer.js';
export function woodDepth(state) {
  const parts = calculateFreeDesign(state).parts.filter((p) => !p.legRef);
  const lo = Math.min(0, ...parts.map((p) => p.z)),
    hi = Math.max(state.D, ...parts.map((p) => p.z + p.d));
  return { body: state.D, total: hi - lo, extra: hi - lo - state.D };
}
export function setWoodDepth(state, value, mode) {
  if (!['body', 'overall'].includes(mode)) throw Error('مرجع العمق غير صالح.');
  if (!Number.isFinite(value) || value <= 0) throw Error('عمق غير صالح.');
  const body = mode === 'overall' ? value - woodDepth(state).extra : value;
  if (body <= 0) throw Error('العمق الكلي لا يكفي الجسم والواجهة والظهر.');
  const next = resizeFreeDesign(state, { D: body });
  next.depthInput = mode;
  if (next.sourceDocument) next.sourceDocument.model.depthInput = mode;
  const resolved = resolveFreeLayout(next);
  if (mode === 'overall' && Math.abs(woodDepth(resolved).total - value) > 0.02)
    throw Error('ألواح ثابتة تمنع الوصول للعمق الكلي المطلوب؛ راجعها دون تحريك صامت.');
  return resolved;
}
