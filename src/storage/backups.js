import { clone } from '../domain/numbers.js';
import { validateDesignData } from '../domain/design.js';
import { validateFreeData } from '../engine/free-designer.js';
import { validateOrderCuts, validateSheetPlan } from '../engine/nesting.js';
import { projectSerial } from '../application/codes.js';
/** Envelope versions are preserved. Unknown future versions are never guessed. */
export const backupVersions = Object.freeze({ unit: 8, library: 1, project: 1, free: 2 });
function version(data, key, current) {
  if (data[key] !== undefined && data[key] !== current)
    throw Error('إصدار ملف غير مدعوم: ' + data[key]);
}
export function decodeUnitBackup(text, filename = 'design.json') {
  const data = JSON.parse(text);
  if (
    data.version !== undefined &&
    (!Number.isInteger(data.version) || data.version < 1 || data.version > backupVersions.unit)
  )
    throw Error('إصدار ملف وحدات غير مدعوم.');
  const incoming = Array.isArray(data.items)
    ? data.items
    : data.data?.model
      ? [{ name: filename.replace(/\.json$/i, ''), data: data.data }]
      : null;
  if (!incoming?.length) throw Error('لا توجد وحدات في الملف.');
  return incoming.map((item) => {
    if (!item?.data) throw Error('بيانات وحدة ناقصة.');
    validateDesignData(item.data);
    return clone(item);
  });
}
export function decodeLibraryBackup(text) {
  const data = JSON.parse(text);
  version(data, 'libraryVersion', backupVersions.library);
  if (!Array.isArray(data.templates) || !data.templates.length)
    throw Error('المكتبة فارغة أو غير صالحة.');
  return data.templates.map((item) => {
    validateDesignData(item?.data);
    return clone(item);
  });
}
export function decodeFreeBackup(text) {
  const data = JSON.parse(text);
  if (data.freeDesignerVersion !== undefined && ![1, 2].includes(data.freeDesignerVersion))
    throw Error('إصدار تصميم حر غير مدعوم.');
  return validateFreeData(data.item?.state || data.state);
}
export function decodeProjectBackup(
  text,
  existing = [],
  makeId = (prefix) => prefix + Date.now() + Math.random().toString(36).slice(2, 8),
) {
  const data = JSON.parse(text);
  if (data.projectVersion !== backupVersions.project || !Array.isArray(data.projects))
    throw Error('إصدار أو هيكل نسخة المشاريع غير صالح.');
  const imported = [];
  for (const p of data.projects) {
    if (typeof p.name !== 'string' || !Array.isArray(p.units) || !Array.isArray(p.orders))
      throw Error('بيانات مشروع غير مكتملة.');
    const copy = clone(p);
    const newCode = projectSerial([...existing, ...imported]);
    for (const u of copy.units) {
      u.data = validateDesignData(u.data);
      if (typeof u.code !== 'string' || typeof u.name !== 'string')
        throw Error('بيانات وحدة مشروع غير صالحة.');
    }
    copy.id = makeId('projimport');
    copy.code = newCode;
    for (const order of copy.orders) {
      order.id = makeId('orderimport');
      order.projectCode = newCode;
      if (!Array.isArray(order.parts) || !order.settings || !Array.isArray(order.units))
        throw Error('أمر تصنيع غير صالح.');
      const mapping = new Map();
      for (const part of order.parts) {
        const old = part.code;
        if (typeof old !== 'string') throw Error('كود قطعة غير صالح.');
        part.code = old.replace(/^P\d+-/, newCode + '-');
        mapping.set(old, part.code);
      }
      for (const sheet of order.layouts || [])
        for (const place of sheet.placements || []) {
          if (!mapping.has(place.code)) throw Error('مخطط قص يشير إلى قطعة غير موجودة.');
          place.code = mapping.get(place.code);
        }
      validateOrderCuts(order.parts);
      if (order.layouts?.length) validateSheetPlan(order.layouts, order.parts, order.settings);
    }
    imported.push(copy);
  }
  if (!imported.length) throw Error('لا توجد مشاريع صالحة.');
  return imported;
}
