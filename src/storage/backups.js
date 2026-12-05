import { hasFrameAssembly } from '../domain/frame-assembly.js';
import { hasFactoryFeatures } from '../domain/factory-features.js';
import { hasNestingFeatures } from '../domain/nesting-features.js';
import { validateCosting, manufacturingCost } from '../engine/manufacturing-cost.js';
import { hasRefinements } from '../domain/design-options.js';
import { hasDesignOptions } from '../domain/design-options.js';
import { hasDrawerGroove } from '../domain/drawer-bottom.js';
import { hasDesignerFeatures } from '../domain/designer-tools.js';
import { hasKitchenFeatures, validateFitting } from '../domain/fittings.js';
import { validateProjectRooms, validateRoom } from '../domain/room.js';
import { validateAccessoryRows } from '../domain/material-catalog.js';
import { validateWorkspaceDocument } from '../engine/workspace.js';
import { clone } from '../domain/numbers.js';
import { validateDesignData } from '../domain/design.js';
import { validateFreeData } from '../engine/free-designer.js';
import { validateOrderCuts, validateSheetPlan } from '../engine/nesting.js';
import { projectSerial } from '../application/codes.js';
/** Read supported old envelopes; never guess unknown future versions. */
export const backupVersions = Object.freeze({ unit: 16, library: 12, project: 17, free: 19 });
function version(data, key, current) {
  if (data[key] !== undefined && data[key] !== current)
    throw Error('إصدار ملف غير مدعوم: ' + data[key]);
}
/** Select only the envelope version; retain every stored item and design field verbatim. */
export function unitBackupVersion(items) {
  if (hasFrameAssembly(items)) return 16;
  if (hasRefinements(items)) return 15;
  if (items.some((x) => hasDesignOptions(x.data))) return 14;
  if (items.some((x) => hasDrawerGroove(x.data))) return 13;
  if (items.some((x) => hasKitchenFeatures(x.data))) return 12;
  if (items.some((x) => x.data.model.materialSet?.version === 2)) return 11;
  if (items.some((x) => x.data.model.materialSet)) return 9;
  return 8;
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
    if (hasFrameAssembly(item.data) && !(data.version >= 16))
      throw Error('التركيب المستقل يحتاج غلاف وحدات16.');
    if (hasRefinements(item.data) && !(data.version >= 15))
      throw Error('ضبط الأدراج والضلف يحتاج وحدات15.');
    if (hasDesignOptions(item.data) && !(data.version >= 14))
      throw Error('إعدادات العمق والظهر تحتاج غلاف وحدات14.');
    if (hasDrawerGroove(item.data) && !(data.version >= 13))
      throw Error('المفحار يحتاج غلاف وحدات13.');
    if (hasKitchenFeatures(item.data) && !(data.version >= 12))
      throw Error('التجهيز والركنة يحتاجان غلاف وحدات12.');
    return clone(item);
  });
}
export function decodeLibraryBackup(text) {
  const data = JSON.parse(text);
  if (
    data.libraryVersion !== undefined &&
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(data.libraryVersion)
  )
    throw Error('إصدار مكتبة غير مدعوم.');
  if (!Array.isArray(data.templates) || (!data.templates.length && !data.freeDesigns?.length))
    throw Error('المكتبة فارغة أو غير صالحة.');
  if (hasDrawerGroove([data.templates, data.freeDesigns]) && !(data.libraryVersion >= 9))
    throw Error('المفحار يحتاج غلاف مكتبة9.');
  if (hasFrameAssembly([data.templates, data.freeDesigns]) && !(data.libraryVersion >= 12))
    throw Error('التركيب المستقل يحتاج غلاف مكتبة12.');
  if (hasRefinements([data.templates, data.freeDesigns]) && !(data.libraryVersion >= 11))
    throw Error('الضبط الجديد يحتاج مكتبة11.');
  if (hasDesignOptions([data.templates, data.freeDesigns]) && !(data.libraryVersion >= 10))
    throw Error('إعدادات العمق والظهر تحتاج غلاف مكتبة10.');
  const regular = data.templates.map((item) => {
    validateDesignData(item?.data);
    if (hasKitchenFeatures(item.data) && !(data.libraryVersion >= 7))
      throw Error('التجهيز والركنة يحتاجان غلاف مكتبة7.');
    return clone(item);
  });
  if (data.freeDesigns !== undefined && !Array.isArray(data.freeDesigns))
    throw Error('بيانات التصميمات الحرة غير صالحة.');
  const free = (data.freeDesigns || []).map((item) => {
    if (!item || typeof item.name !== 'string' || typeof item.id !== 'string')
      throw Error('تعريف تصميم حر في المكتبة غير صالح.');
    return {
      ...clone(item),
      kind: 'free',
      state: validateFreeData(item.state),
      inLibrary: true,
    };
  });
  if (
    free.some((f) => hasKitchenFeatures({ documentType: 'free', state: f.state })) &&
    !(data.libraryVersion >= 7)
  )
    throw Error('التجهيز والركنة يحتاجان غلاف مكتبة7.');
  if (free.some((f) => hasDesignerFeatures(f.state)) && !(data.libraryVersion >= 8))
    throw Error('أدوات التصميم تحتاج غلاف مكتبة8.');
  return [...regular, ...free];
}
export function decodeFreeBackup(text) {
  const data = JSON.parse(text);
  if (
    data.freeDesignerVersion !== undefined &&
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].includes(
      data.freeDesignerVersion,
    )
  )
    throw Error('إصدار تصميم حر غير مدعوم.');
  const s = validateFreeData(data.item?.state || data.state);
  if (hasFrameAssembly(s) && !(data.freeDesignerVersion >= 19))
    throw Error('التركيب المستقل يحتاج غلاف حر19.');
  if (hasRefinements(s) && !(data.freeDesignerVersion >= 18))
    throw Error('ضبط الأدراج والضلف يحتاج حر18.');
  if (hasDesignOptions(s) && !(data.freeDesignerVersion >= 17))
    throw Error('إعدادات العمق والظهر تحتاج غلاف حر17.');
  if (hasDrawerGroove(s) && !(data.freeDesignerVersion >= 16))
    throw Error('المفحار يحتاج غلاف تصميم حر16.');
  if (hasKitchenFeatures({ documentType: 'free', state: s }) && !(data.freeDesignerVersion >= 14))
    throw Error('التجهيز والركنة يحتاجان غلاف تصميم حر14.');
  if (hasDesignerFeatures(s) && !(data.freeDesignerVersion >= 15))
    throw Error('أدوات التصميم تحتاج غلاف تصميم حر15.');
  return s;
}
function uniqueUnitIdentities(units) {
  const codes = new Set(),
    ids = new Set();
  for (const u of units) {
    if (typeof u.code !== 'string' || !u.code.trim() || codes.has(u.code))
      throw Error('كود وحدة مكرر أو مفقود في المشروع أو الأمر.');
    codes.add(u.code);
    if (u.id !== undefined && u.id !== null) {
      if (typeof u.id !== 'string' || !u.id || ids.has(u.id))
        throw Error('معرف وحدة مكرر أو غير صالح.');
      ids.add(u.id);
    }
  }
}
export function decodeProjectBackup(
  text,
  existing = [],
  makeId = (prefix) => prefix + Date.now() + Math.random().toString(36).slice(2, 8),
) {
  const data = JSON.parse(text);
  if (hasFrameAssembly(data.projects) && !(data.projectVersion >= 17))
    throw Error('التركيب المستقل يحتاج غلاف مشاريع17.');
  if (hasNestingFeatures(data.projects) && !(data.projectVersion >= 16))
    throw Error('اتصال ثمرة الواجهات والتوزيع اليدوي يحتاجان مشاريع16.');
  if (hasFactoryFeatures(data.projects) && !(data.projectVersion >= 15))
    throw Error('التكلفة ومراجعة الشريط تحتاج مشاريع15.');
  if (hasRefinements(data.projects) && data.projectVersion < 14)
    throw Error('الضبط الجديد يحتاج مشاريع14.');
  if (hasDesignOptions(data.projects) && !(data.projectVersion >= 13))
    throw Error('إعدادات العمق والظهر تحتاج غلاف مشاريع13.');
  if (hasDrawerGroove(data.projects) && !(data.projectVersion >= 12))
    throw Error('المفحار يحتاج غلاف مشاريع12.');
  if (
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].includes(data.projectVersion) ||
    !Array.isArray(data.projects)
  )
    throw Error('إصدار أو هيكل نسخة المشاريع غير صالح.');
  const imported = [];
  for (const p of data.projects) {
    if (typeof p.name !== 'string' || !Array.isArray(p.units) || !Array.isArray(p.orders))
      throw Error('بيانات مشروع غير مكتملة.');
    const copy = clone(p);
    const newCode = projectSerial([...existing, ...imported]);
    for (const u of copy.units) {
      u.data = validateWorkspaceDocument(u.data);
      if (typeof u.code !== 'string' || typeof u.name !== 'string')
        throw Error('بيانات وحدة مشروع غير صالحة.');
    }
    uniqueUnitIdentities(copy.units);
    uniqueUnitIdentities(copy.orders.map((o) => ({ code: o.code })));
    validateProjectRooms(copy);
    if (
      (copy.units.some((u) => hasKitchenFeatures(u.data)) ||
        copy.orders.some((o) => o.units?.some((u) => u.fitting || u.blindCorner))) &&
      data.projectVersion < 10
    )
      throw Error('التجهيز والركنة يحتاجان نسخة مشاريع10.');
    if (
      data.projectVersion < 9 &&
      (copy.rooms?.some((r) => r.version === 2) ||
        copy.orders.some((o) => o.roomSnapshot?.version === 2))
    )
      throw Error('الأجهزة تحتاج نسخة مشاريع9.');
    if (
      data.projectVersion < 11 &&
      (copy.units.some((u) => hasDesignerFeatures(u.data)) ||
        copy.orders.some(
          (o) => o.units?.some((u) => u.designerVersion) || o.parts?.some((p) => p.grainMatch),
        ))
    )
      throw Error('أدوات التصميم وتتابع العروق تحتاج نسخة مشاريع11.');
    copy.id = makeId('projimport');
    copy.code = newCode;
    for (const order of copy.orders) {
      order.id = makeId('orderimport');
      order.projectCode = newCode;
      if (!Array.isArray(order.parts) || !order.settings || !Array.isArray(order.units))
        throw Error('أمر تصنيع غير صالح.');
      validateCosting(order.costing);
      if (
        order.revisionOf !== undefined &&
        (typeof order.revisionOf !== 'string' ||
          order.revisionOf === order.code ||
          !copy.orders.some((o) => o.code === order.revisionOf))
      )
        throw Error('مرجع مراجعة التصنيع غير صالح.');
      uniqueUnitIdentities(order.units);
      for (const u of order.units) validateFitting(u.fitting);
      if (order.roomSnapshot) validateRoom(order.roomSnapshot, order.units);
      const mapping = new Map();
      for (const part of order.parts) {
        const old = part.code;
        if (typeof old !== 'string') throw Error('كود قطعة غير صالح.');
        part.code = old.replace(/^P\d+-/, newCode + '-');
        mapping.set(old, part.code);
      }
      for (const sheet of order.layouts || [])
        for (const node of sheet.tree?.nodes || [])
          if (node.partCode) {
            if (!mapping.has(node.partCode)) throw Error('شجرة تشير إلى قطعة غير موجودة.');
            node.partCode = mapping.get(node.partCode);
          }
      for (const sheet of order.layouts || [])
        for (const place of sheet.placements || []) {
          if (!mapping.has(place.code)) throw Error('مخطط قص يشير إلى قطعة غير موجودة.');
          place.code = mapping.get(place.code);
        }
      if (order.accessories !== undefined) validateAccessoryRows(order.accessories);
      validateOrderCuts(order.parts);
      if (order.layouts?.length) validateSheetPlan(order.layouts, order.parts, order.settings);
      if (order.costing) manufacturingCost(order);
    }
    imported.push(copy);
  }
  if (!imported.length) throw Error('لا توجد مشاريع صالحة.');
  return imported;
}
