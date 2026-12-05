/** Optional, versioned cabinet joint intent. Absence preserves legacy calculations. */
export function validateFrameAssembly(value) {
  if (value === undefined) return;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.version !== 1 ||
    !['between', 'cover'].includes(value.top) ||
    !['between', 'cover'].includes(value.bottom) ||
    Object.keys(value).some((k) => !['version', 'top', 'bottom'].includes(k))
  )
    throw Error('إعداد تركيب الرأس والقاعدة غير صالح أو إصداره غير مدعوم.');
}
export function frameModes(model) {
  validateFrameAssembly(model.frameAssembly);
  return (
    model.frameAssembly || {
      version: 1,
      top: model.assembly === 'top' ? 'cover' : 'between',
      bottom: model.assembly === 'top' ? 'cover' : 'between',
    }
  );
}
export function hasFrameAssembly(value) {
  if (!value || typeof value !== 'object') return false;
  if (value.frameAssembly !== undefined) {
    validateFrameAssembly(value.frameAssembly);
    return true;
  }
  return Object.values(value).some(hasFrameAssembly);
}
export function capturedFrameAssembly(data) {
  const m = data.model || data.state?.sourceDocument?.model || data.state?.bodyConfig;
  return m?.frameAssembly ? { frameAssembly: structuredClone(m.frameAssembly) } : {};
}
