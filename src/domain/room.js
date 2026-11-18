import { finishById } from './appearance.js';
import { validateAppliance, roomItems } from './room-appliances.js';
export const roomWalls = ['north', 'south', 'west', 'east'];
export function newRoom(id, name = 'مساحة جديدة') {
  return {
    version: 1,
    id,
    name,
    width: 4000,
    depth: 3000,
    height: 2800,
    wallThickness: 120,
    floorFinish: 'oak-natural',
    wallColor: '#e1ddd5',
    snap: { enabled: true, step: 50 },
    openings: [],
    instances: [],
  };
}
export function validateRoom(r, units) {
  const finite = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  if (
    !r ||
    ![1, 2].includes(r.version) ||
    typeof r.id !== 'string' ||
    !r.id ||
    typeof r.name !== 'string' ||
    !r.name.trim() ||
    r.name.length > 160
  )
    throw Error('بيانات المساحة غير صالحة.');
  for (const k of ['width', 'depth', 'height'])
    if (!finite(r[k], 500, 30000)) throw Error('أبعاد المساحة بين500 و30000 مم.');
  if (
    !finite(r.wallThickness, 20, 1000) ||
    !/^#[0-9a-f]{6}$/i.test(r.wallColor) ||
    !finishById(r.floorFinish)
  )
    throw Error('إعدادات حوائط أو أرضية غير صالحة.');
  if (!r.snap || typeof r.snap.enabled !== 'boolean' || !finite(r.snap.step, 1, 1000))
    throw Error('إعدادات Snap غير صالحة.');
  if (
    !Array.isArray(r.instances) ||
    r.instances.length > 100 ||
    !Array.isArray(r.openings) ||
    r.openings.length > 100
  )
    throw Error('المساحة تقبل حتى100 وحدة و100 فتحة.');
  if (
    r.appliances !== undefined &&
    (!Array.isArray(r.appliances) || r.version !== 2 || roomItems(r).length > 100)
  )
    throw Error('قائمة الأجهزة أو إصدار المساحة غير صالح.');
  const ids = new Set(),
    references = new Set();
  for (const i of r.instances) {
    if (
      !i ||
      typeof i.id !== 'string' ||
      !i.id ||
      ids.has(i.id) ||
      typeof i.unitId !== 'string' ||
      references.has(i.unitId) ||
      units.filter((u) => u.id === i.unitId).length !== 1
    )
      throw Error('وحدة موضوعة مكررة أو مرجعها مفقود.');
    for (const k of ['x', 'y', 'z'])
      if (!finite(i[k], -50000, 50000)) throw Error('إحداثيات الوحدة غير صالحة.');
    if (!finite(i.rotation, -36000, 36000)) throw Error('زاوية الوحدة غير صالحة.');
    ids.add(i.id);
    references.add(i.unitId);
  }
  for (const a of r.appliances || []) {
    validateAppliance(a);
    if (ids.has(a.id) || Object.hasOwn(a, 'unitId'))
      throw Error('معرف جهاز مكرر أو مختلط بوحدة تصنيع.');
    for (const k of ['x', 'y', 'z'])
      if (!finite(a[k], -50000, 50000)) throw Error('إحداثيات الجهاز غير صالحة.');
    if (!finite(a.rotation, -36000, 36000)) throw Error('زاوية الجهاز غير صالحة.');
    ids.add(a.id);
  }
  const holes = new Set();
  for (const o of r.openings) {
    const length = ['north', 'south'].includes(o.wall) ? r.width : r.depth;
    if (
      !o ||
      !roomWalls.includes(o.wall) ||
      !['door', 'window'].includes(o.type) ||
      typeof o.id !== 'string' ||
      !o.id ||
      holes.has(o.id) ||
      !finite(o.start, 0, length) ||
      !finite(o.width, 50, length) ||
      o.start + o.width > length + 0.01 ||
      !finite(o.sill, 0, r.height) ||
      !finite(o.height, 50, r.height) ||
      o.sill + o.height > r.height + 0.01
    )
      throw Error('فتحة الباب أو الشباك خارج حدود الحائط.');
    if (
      r.openings.some(
        (q) =>
          q !== o &&
          q.wall === o.wall &&
          Math.min(q.start + q.width, o.start + o.width) - Math.max(q.start, o.start) > 0.01 &&
          Math.min(q.sill + q.height, o.sill + o.height) - Math.max(q.sill, o.sill) > 0.01,
      )
    )
      throw Error('فتحات متداخلة في نفس الحائط.');
    holes.add(o.id);
  }
  return structuredClone(r);
}
export function validateProjectRooms(project) {
  if (project.rooms === undefined) return;
  if (!Array.isArray(project.rooms) || project.rooms.length > 30)
    throw Error('قائمة المساحات غير صالحة.');
  const ids = new Set(),
    placed = new Set();
  for (const r of project.rooms) {
    validateRoom(r, project.units);
    if (ids.has(r.id)) throw Error('معرف مساحة مكرر.');
    ids.add(r.id);
    for (const i of r.instances) {
      if (placed.has(i.unitId)) throw Error('نسخة الوحدة موضوعة أكثر من مرة؛ انسخها بهوية مستقلة.');
      placed.add(i.unitId);
    }
  }
}
