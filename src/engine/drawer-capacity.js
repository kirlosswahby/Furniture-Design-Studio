import { configureCell, freeSpaces, freeRegions } from './free-layout.js';
import { calculateFreeDesign } from './free-designer.js';
/** Ask the existing generator for available face height, rather than recreating its clearances in UI. */
export function drawerCapacity(state, id, settings) {
  const area = freeSpaces(state)
    .concat(freeRegions(state))
    .find((a) => a.id === id);
  if (!area || area.seating) throw Error('اختر وحدة تخزين صالحة.');
  const candidate = configureCell(state, id, { ...settings, mode: 'drawer', heights: '' }),
    r = calculateFreeDesign(candidate);
  if (r.issues.length) throw Error(r.issues.join(' | '));
  const faces = r.parts.filter(
    (p) =>
      p.meta?.role === 'face' &&
      p.meta.drawer !== undefined &&
      p.x + p.w / 2 > area.x &&
      p.x + p.w / 2 < area.x + area.w &&
      p.y + p.h / 2 > area.y &&
      p.y + p.h / 2 < area.y + area.h,
  );
  if (faces.length !== settings.drawers) throw Error('تعذر مطابقة عدد الأدراج مع الخلية المختارة.');
  return faces.reduce((n, p) => n + p.h, 0);
}
