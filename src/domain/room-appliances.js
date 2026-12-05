import { hasFrameAssembly } from './frame-assembly.js';
import { hasRefinements } from './design-options.js';
import { hasDesignOptions } from './design-options.js';
import { hasDrawerGroove } from './drawer-bottom.js';
import { featureProjectVersion } from './designer-tools.js';
import { hasKitchenFeatures } from './fittings.js';
/** Nominal layout envelopes, not vendor installation or manufacturing specifications. */
export const applianceTypes = Object.freeze([
  { id: 'fridge', name: 'ثلاجة', W: 700, H: 1800, D: 700 },
  { id: 'cooker', name: 'بوتاجاز قائم', W: 600, H: 900, D: 600 },
  { id: 'generic', name: 'جهاز آخر', W: 600, H: 850, D: 600 },
]);
export function validateAppliance(a) {
  if (
    !a ||
    typeof a.id !== 'string' ||
    !a.id ||
    !applianceTypes.some((t) => t.id === a.type) ||
    typeof a.name !== 'string' ||
    !a.name.trim() ||
    a.name.length > 160 ||
    !/^#[0-9a-f]{6}$/i.test(a.color)
  )
    throw Error('بيانات الجهاز غير صالحة.');
  for (const k of ['W', 'H', 'D'])
    if (!Number.isFinite(a[k]) || a[k] < 100 || a[k] > 10000)
      throw Error('أبعاد الجهاز بين100 و10000 مم.');
  return a;
}
export const roomItems = (r) => [...r.instances, ...(r.appliances || [])];
export const roomBackupVersion = (projects) =>
  hasFrameAssembly(projects)
    ? 17
    : hasRefinements(projects)
      ? 14
      : hasDesignOptions(projects)
        ? 13
        : hasDrawerGroove(projects)
          ? 12
          : featureProjectVersion(projects)
            ? 11
            : projects.some(
                  (p) =>
                    p.units?.some((u) => hasKitchenFeatures(u.data)) ||
                    p.orders?.some((o) => o.units?.some((u) => u.fitting || u.blindCorner)),
                )
              ? 10
              : projects.some(
                    (p) =>
                      p.rooms?.some((r) => r.version === 2) ||
                      p.orders?.some((o) => o.roomSnapshot?.version === 2),
                  )
                ? 9
                : 8;
