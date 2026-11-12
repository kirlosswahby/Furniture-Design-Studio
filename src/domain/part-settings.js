const keys = ['materialName', 'grain', 'edges', 'excludeFromCut', 'shelfType'];
/** Only manufacturing metadata may override resolved parts; geometry remains in the layout. */
export function validatePartSettings(p) {
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).some((k) => !keys.includes(k))
  )
    throw Error('إعداد قطعة غير معروف.');
  if (
    p.materialName !== undefined &&
    (typeof p.materialName !== 'string' || !p.materialName.trim() || p.materialName.length > 120)
  )
    throw Error('اسم خامة غير صالح.');
  if (p.grain !== undefined && !['L', 'W', 'free'].includes(p.grain))
    throw Error('اتجاه عروق غير صالح.');
  if (p.excludeFromCut !== undefined && typeof p.excludeFromCut !== 'boolean')
    throw Error('اختيار القص غير صالح.');
  if (p.shelfType !== undefined && !['fixed', 'adjustable'].includes(p.shelfType))
    throw Error('نوع الرف غير صالح.');
  if (
    p.edges !== undefined &&
    (!p.edges ||
      typeof p.edges !== 'object' ||
      Array.isArray(p.edges) ||
      Object.entries(p.edges).some(
        ([k, v]) => !['top', 'bottom', 'left', 'right'].includes(k) || typeof v !== 'boolean',
      ))
  )
    throw Error('حواف القطعة غير صالحة.');
}
