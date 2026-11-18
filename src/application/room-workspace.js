import { newRoom, validateRoom, validateProjectRooms } from '../domain/room.js';
import { unitSerial } from './codes.js';
import {
  validateWorkspaceDocument,
  collectWorkspaceCuts,
  isFreeDocument,
} from '../engine/workspace.js';
import { resizeFreeDesign } from '../engine/free-layout.js';
import { roomItems } from '../domain/room-appliances.js';
export function createProjectRoom(project, id, name) {
  const p = structuredClone(project);
  p.rooms ??= [];
  p.rooms.push(newRoom(id, name));
  validateProjectRooms(p);
  return p;
}
export function addRoomUnit(project, roomId, data, name, ids) {
  const p = structuredClone(project),
    r = p.rooms?.find((r) => r.id === roomId);
  if (!r) throw Error('المساحة غير موجودة.');
  const checked = validateWorkspaceDocument(data),
    u = {
      id: ids.unit,
      code: unitSerial(p.units),
      name,
      revision: 1,
      data: checked,
      created: ids.date,
    };
  // Validation here catches real model errors while retaining the original library document.
  if (!collectWorkspaceCuts(p, u).length)
    throw Error('الوحدة بلا قطع؛ اختر تصميمًا يحتوي أجزاء فعلية.');
  p.units.push(u);
  r.instances.push({ id: ids.instance, unitId: u.id, x: 100, y: 0, z: 100, rotation: 0 });
  validateProjectRooms(p);
  return p;
}
export function setRoomPose(project, roomId, id, patch) {
  const p = {
      ...project,
      rooms: project.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              instances: r.instances.map((i) => ({ ...i })),
              ...(r.appliances ? { appliances: r.appliances.map((a) => ({ ...a })) } : {}),
            }
          : r,
      ),
    },
    r = p.rooms.find((r) => r.id === roomId),
    i = r && roomItems(r).find((i) => i.id === id);
  if (!i) throw Error('الوحدة الموضوعة غير موجودة.');
  if (Object.keys(patch).some((k) => !['x', 'y', 'z', 'rotation'].includes(k)))
    throw Error('خاصية موضع غير صالحة.');
  Object.assign(i, patch);
  validateRoom(r, p.units);
  return p;
}
export function resizeRoomUnit(project, roomId, id, patch, date) {
  const p = structuredClone(project),
    r = p.rooms?.find((r) => r.id === roomId),
    i = r?.instances.find((i) => i.id === id),
    u = p.units.find((u) => u.id === i?.unitId);
  if (!u) throw Error('اختر وحدة.');
  if (
    Object.keys(patch).some((k) => !['W', 'H', 'D'].includes(k)) ||
    Object.values(patch).some((v) => !Number.isFinite(v) || v <= 0)
  )
    throw Error('أبعاد غير صالحة.');
  if (isFreeDocument(u.data)) u.data.state = resizeFreeDesign(u.data.state, patch);
  else Object.assign(u.data.model, patch);
  u.data = validateWorkspaceDocument(u.data);
  collectWorkspaceCuts(p, u);
  u.revision = (u.revision || 1) + 1;
  u.modified = date;
  return p;
}
export function duplicateRoomUnit(project, roomId, id, ids) {
  const r = project.rooms.find((r) => r.id === roomId),
    i = r.instances.find((i) => i.id === id),
    u = project.units.find((u) => u.id === i?.unitId);
  if (!u) throw Error('اختر وحدة.');
  const p = addRoomUnit(project, roomId, u.data, 'نسخة من ' + u.name, ids),
    n = p.rooms.find((r) => r.id === roomId).instances.at(-1);
  Object.assign(n, { x: i.x + 100, y: i.y, z: i.z + 100, rotation: i.rotation });
  return p;
}
export function removeRoomUnit(project, roomId, id) {
  const p = structuredClone(project),
    r = p.rooms.find((r) => r.id === roomId),
    i = r.instances.find((i) => i.id === id);
  if (!i) throw Error('اختر وحدة.');
  r.instances = r.instances.filter((i) => i.id !== id);
  // The placed unit is a dedicated project copy; captured manufacturing orders stay untouched.
  p.units = p.units.filter((u) => u.id !== i.unitId);
  validateProjectRooms(p);
  return p;
}
export function roomUnits(project, roomId) {
  const r = project.rooms?.find((r) => r.id === roomId);
  if (!r) throw Error('المساحة غير موجودة.');
  return r.instances.map((i) => {
    const u = project.units.find((u) => u.id === i.unitId);
    if (!u) throw Error('مرجع وحدة مفقود.');
    return u;
  });
}
export function addRoomAppliance(project, roomId, data) {
  const p = structuredClone(project),
    r = p.rooms?.find((r) => r.id === roomId);
  if (!r) throw Error('المساحة غير موجودة.');
  r.version = 2;
  r.appliances ??= [];
  r.appliances.push(structuredClone(data));
  validateProjectRooms(p);
  return p;
}
export function updateRoomAppliance(project, roomId, id, patch) {
  const p = structuredClone(project),
    r = p.rooms?.find((r) => r.id === roomId),
    a = r?.appliances?.find((a) => a.id === id);
  if (!a) throw Error('اختر جهازًا.');
  if (Object.keys(patch).some((k) => !['W', 'H', 'D', 'name', 'color'].includes(k)))
    throw Error('خاصية جهاز غير صالحة.');
  Object.assign(a, patch);
  validateProjectRooms(p);
  return p;
}
export function removeRoomItem(project, roomId, id) {
  const r = project.rooms?.find((r) => r.id === roomId);
  if (!r?.appliances?.some((a) => a.id === id)) return removeRoomUnit(project, roomId, id);
  const p = structuredClone(project);
  p.rooms.find((r) => r.id === roomId).appliances = r.appliances.filter((a) => a.id !== id);
  validateProjectRooms(p);
  return p;
}
