/** Optional editing preferences. All physical effects are materialized through explicit apply. */
export function validateManufacturingDefaults(value) {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('إعدادات التصنيع العامة غير صالحة.');
  const enums = {
    mount: ['inset', 'overlay'],
    shelfType: ['fixed', 'adjustable'],
    drawerBottomMode: ['inside', 'under', 'groove'],
  };
  const numeric = [
    'FT',
    'G',
    'doorGap',
    'faceGap',
    'shelfRecess',
    'slideClearance',
    'drawerT',
    'drawerDepth',
    'drawerBottomT',
    'drawerBottomGroove',
    'drawerBottomRise',
    'drawerTopOffset',
    'drawerBottomOffset',
    'drawerRearClearance',
  ];
  for (const [k, v] of Object.entries(value)) {
    if (enums[k]) {
      if (!enums[k].includes(v)) throw Error('اختيار تصنيع عام غير صالح: ' + k);
    } else if (
      !numeric.includes(k) ||
      !Number.isFinite(v) ||
      v < 0 ||
      (['FT', 'drawerT', 'drawerBottomT'].includes(k) && v < 3)
    )
      throw Error('قيمة تصنيع عامة غير صالحة: ' + k);
  }
}
