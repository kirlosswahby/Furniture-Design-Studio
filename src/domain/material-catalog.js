import { validateMounting } from './machining.js';
import { finishById } from './appearance.js';
const clone = (v) => structuredClone(v);
export const catalogKey = 'furnitureStudioMaterialsV1';
export function initialCatalog() {
  const wood = (n, name, core, T, finishId) => ({
    code: 'MAT-' + String(n).padStart(4, '0'),
    name,
    core,
    T,
    finishId,
    sheetL: 2440,
    sheetW: 1220,
    sheetGrain: finishId.startsWith('solid-') ? 'free' : 'L',
    price: null,
    active: true,
    revision: 1,
  });
  const accessory = (n, name, kind, extra = {}) => ({
    code: 'ACC-' + String(n).padStart(4, '0'),
    name,
    kind,
    price: null,
    unit: kind === 'slide' ? 'pair' : 'piece',
    lengthMm: null,
    color: '#53616e',
    active: true,
    revision: 1,
    ...extra,
  });
  return {
    version: 1,
    nextWood: 6,
    nextAccessory: 5,
    woods: [
      wood(1, 'كونتر HPL بني 18 مم', 'كونتر HPL', 18, 'walnut'),
      wood(2, 'MDF بني 8 مم', 'MDF', 8, 'walnut'),
      wood(3, 'كونتر HPL جراي 18 مم', 'كونتر HPL', 18, 'solid-greige'),
      wood(4, 'كونتر HPL أبيض 18 مم', 'كونتر HPL', 18, 'solid-white'),
      wood(5, 'MDF أبيض 8 مم', 'MDF', 8, 'solid-white'),
    ],
    accessories: [
      accessory(1, 'مقبض معدني', 'bar'),
      accessory(2, 'مقبض زرار معدني', 'knob'),
      accessory(3, 'مفصلة عادية', 'hinge'),
      accessory(4, 'مجرى درج عادي — حسب مقاس الصندوق', 'slide'),
    ],
  };
}
function common(x, prefix) {
  if (
    !x ||
    typeof x !== 'object' ||
    Array.isArray(x) ||
    typeof x.code !== 'string' ||
    !new RegExp('^' + prefix + '-[0-9]{4,}$').test(x.code) ||
    typeof x.name !== 'string' ||
    !x.name.trim() ||
    x.name.length > 160 ||
    typeof x.active !== 'boolean' ||
    !Number.isInteger(x.revision) ||
    x.revision < 1 ||
    (x.price !== null && (!Number.isFinite(x.price) || x.price < 0))
  )
    throw Error('بند كتالوج غير صالح.');
}
export function validateWood(x) {
  common(x, 'MAT');
  if (
    typeof x.core !== 'string' ||
    !x.core.trim() ||
    !Number.isFinite(x.T) ||
    x.T < 3 ||
    x.T > 150 ||
    !finishById(x.finishId) ||
    ![x.sheetL, x.sheetW].every((n) => Number.isFinite(n) && n >= 100 && n <= 6000) ||
    !['L', 'W', 'free'].includes(x.sheetGrain)
  )
    throw Error('بيانات لوح الخشب غير صالحة.');
  return clone(x);
}
export function validateAccessory(x) {
  common(x, 'ACC');
  validateMounting(x.mounting, x.kind);
  if (
    !['bar', 'knob', 'hinge', 'slide', 'sliding', 'leg', 'other', 'edgeBand'].includes(x.kind) ||
    x.unit !== (x.kind === 'slide' ? 'pair' : x.kind === 'edgeBand' ? 'meter' : 'piece') ||
    (x.lengthMm !== null &&
      (!Number.isFinite(x.lengthMm) || x.lengthMm <= 0 || x.lengthMm > 2000)) ||
    !/^#[0-9a-f]{6}$/i.test(x.color)
  )
    throw Error('بيانات الإكسسوار غير صالحة.');
  if (
    x.kind === 'edgeBand' &&
    (![x.widthMm, x.thicknessMm].every((n) => Number.isFinite(n) && n > 0) ||
      x.widthMm > 200 ||
      x.thicknessMm > 10 ||
      !finishById(x.finishId) ||
      x.mounting)
  )
    throw Error('مواصفات شريط الحرف غير صالحة.');
  return clone(x);
}
export function validateCatalog(c) {
  if (
    !c ||
    ![1, 2, 3, 4].includes(c.version) ||
    !Array.isArray(c.woods) ||
    !Array.isArray(c.accessories) ||
    c.woods.length > 2000 ||
    c.accessories.length > 2000 ||
    !Number.isInteger(c.nextWood) ||
    c.nextWood < 1 ||
    !Number.isInteger(c.nextAccessory) ||
    c.nextAccessory < 1
  )
    throw Error('كتالوج الخامات غير صالح.');
  const seen = new Set();
  for (const [list, check] of [
    [c.woods, validateWood],
    [c.accessories, validateAccessory],
  ])
    for (const x of list) {
      check(x);
      if (seen.has(x.code)) throw Error('كود كتالوج مكرر.');
      seen.add(x.code);
    }
  if (c.accessories.some((a) => a.kind === 'edgeBand') && c.version < 4)
    throw Error('شريط الحرف يحتاج كتالوج إصدار4.');
  const result = clone(c);
  result.nextWood = Math.max(c.nextWood, ...c.woods.map((x) => Number(x.code.slice(4)) + 1));
  result.nextAccessory = Math.max(
    c.nextAccessory,
    ...c.accessories.map((x) => Number(x.code.slice(4)) + 1),
  );
  return result;
}
export function saveCatalogItem(input, kind, patch, code = null) {
  const c = validateCatalog(input),
    list = kind === 'wood' ? c.woods : c.accessories,
    key = kind === 'wood' ? 'nextWood' : 'nextAccessory',
    prefix = kind === 'wood' ? 'MAT' : 'ACC',
    old = code ? list.find((x) => x.code === code) : null;
  if (code && !old) throw Error('البند غير موجود.');
  if (old) {
    const fields =
      kind === 'wood'
        ? ['core', 'T', 'finishId', 'sheetGrain']
        : [
            'kind',
            'lengthMm',
            'color',
            ...(old.kind === 'edgeBand' ? ['widthMm', 'thicknessMm', 'finishId'] : []),
          ];
    if (
      fields.some((k) => patch[k] !== old[k]) ||
      JSON.stringify(patch.mounting) !== JSON.stringify(old.mounting)
    )
      throw Error(
        'تغيير مواصفات البند يحتاج إضافة بند جديد بكود مستقل؛ يمكنك تعديل الاسم والسعر والمقاس المتاح للوح.',
      );
  }
  const item = {
    ...patch,
    code: old?.code || prefix + '-' + String(c[key]++).padStart(4, '0'),
    revision: (old?.revision || 0) + 1,
  };
  (kind === 'wood' ? validateWood : validateAccessory)(item);
  if (old) list[list.indexOf(old)] = item;
  else list.push(item);
  if (item.kind === 'edgeBand') c.version = 4;
  else if (item.kind === 'sliding') c.version = Math.max(c.version, 3);
  else if (item.mounting) c.version = Math.max(c.version, 2);
  return validateCatalog(c);
}
export const isPlinth = (p) =>
  p?.layoutKind === 'plinth' || p?.kind === 'plinth' || p?.meta?.role === 'plinth';
export function materialGroup(p) {
  if (isPlinth(p)) return 'front';
  if (p.meta?.orient === 'drawerBottom') return 'bottom';
  if (
    p.layoutKind === 'back' ||
    p.kind === 'back' ||
    p.meta?.role === 'back' ||
    (p.material === 'back' && !p.cellId)
  )
    return 'back';
  if (p.layoutKind === 'face' || p.kind === 'face' || p.meta?.role === 'face') return 'front';
  if (p.meta?.role === 'drawerbox' || p.sourceKind === 'drawerbox' || p.kind === 'drawerbox')
    return 'drawers';
  return 'body';
}
export function validateMaterialSet(set) {
  if (!set || ![1, 2].includes(set.version)) throw Error('ربط الخامات غير مدعوم.');
  for (const k of ['body', 'front', 'back', 'bottom']) validateWood(set[k]);
  if (set.drawers) validateWood(set.drawers);
  return clone(set);
}
export function validateAccessorySet(set) {
  if (!set || set.version !== 1) throw Error('ربط الإكسسوارات غير مدعوم.');
  for (const k of ['bar', 'knob', 'hinge', 'slide']) {
    validateAccessory(set[k]);
    if (set[k].kind !== k) throw Error('نوع إكسسوار لا يطابق موضعه.');
  }
  return clone(set);
}
export function defaultMaterialSet(c = initialCatalog()) {
  const get = (code) =>
    clone(
      c.woods.find((w) => w.code === code) || initialCatalog().woods.find((w) => w.code === code),
    );
  return {
    version: 2,
    body: get('MAT-0004'),
    front: get('MAT-0001'),
    back: get('MAT-0005'),
    bottom: get('MAT-0005'),
  };
}
export function defaultAccessorySet(c = initialCatalog()) {
  const get = (kind) =>
    clone(
      c.accessories.find((x) => x.kind === kind && x.active) ||
        initialCatalog().accessories.find((x) => x.kind === kind),
    );
  return {
    version: 1,
    bar: get('bar'),
    knob: get('knob'),
    hinge: get('hinge'),
    slide: get('slide'),
  };
}
export function woodFor(state, p) {
  if (p.legRef) return null;
  if (p.meta?.role === 'leg' && !p.woodRef) return null;
  if (p.woodRef === null) return null;
  const group = isPlinth(p) && state.materialSet?.version !== 2 ? 'body' : materialGroup(p);
  return (
    (p.woodRef && !p.woodInherited ? p.woodRef : null) ||
    state.materialSet?.[group] ||
    (group === 'drawers' ? state.materialSet?.body : null) ||
    null
  );
}
export function stockIdentity(wood) {
  return JSON.stringify([wood.code, wood.core, wood.T, wood.finishId, wood.sheetGrain]);
}
export function woodLabel(w) {
  return w.code + ' · ' + w.name;
}
export function decorateWood(state, p) {
  if (p.legRef) return { ...p, woodRef: null, materialName: p.legRef.code + ' · ' + p.legRef.name };
  const w = woodFor(state, p);
  return w
    ? {
        ...p,
        woodRef: clone(w),
        woodInherited: !p.woodRef || !!p.woodInherited,
        materialName: woodLabel(w),
        materialId: w.code,
        stockGroup: stockIdentity(w),
        finishId: w.finishId,
      }
    : p;
}
export function woodOrderFields(w) {
  return w ? { materialId: w.code, stockGroup: stockIdentity(w), woodRef: clone(w) } : {};
}
export function stockFromParts(rows) {
  const seen = new Set(),
    stocks = [];
  for (const p of rows.filter((p) => p.cut && p.woodRef)) {
    const w = p.woodRef,
      key = stockIdentity(w);
    if (seen.has(key)) continue;
    seen.add(key);
    stocks.push({
      id: w.code + '-' + stocks.length,
      L: w.sheetL,
      W: w.sheetW,
      grain: w.sheetGrain,
      T: w.T,
      material: woodLabel(w),
      materialId: w.code,
      stockGroup: key,
      quantity: null,
      cost: w.price,
    });
  }
  return stocks;
}
export function validateAccessoryRows(rows) {
  if (!Array.isArray(rows) || rows.length > 20000) throw Error('بيان إكسسوارات غير صالح.');
  for (const r of rows) {
    validateAccessory(r.reference);
    if (
      r.code !== r.reference.code ||
      typeof r.name !== 'string' ||
      r.name.length > 160 ||
      r.unit !== r.reference.unit ||
      !Number.isInteger(r.quantity) ||
      r.quantity <= 0 ||
      r.price !== r.reference.price ||
      (r.lengthMm !== null &&
        (!Number.isFinite(r.lengthMm) || r.lengthMm <= 0 || r.lengthMm > 2000)) ||
      !Array.isArray(r.parts) ||
      r.parts.some((id) => typeof id !== 'string') ||
      (r.price === null
        ? r.total !== null
        : !Number.isFinite(r.total) || Math.abs(r.total - r.price * r.quantity) > 0.000001)
    )
      throw Error('كميات أو أسعار الإكسسوارات غير متطابقة.');
  }
  return rows;
}

export function upgradeMaterialDefaults(input, catalog = initialCatalog()) {
  const set = validateMaterialSet(input);
  if (set.version === 2) return set;
  const seeds = initialCatalog(),
    current = defaultMaterialSet(catalog);
  for (const k of ['body', 'back', 'bottom', 'drawers']) {
    const old = seeds.woods.find(
      (w) => w.code === (['back', 'bottom'].includes(k) ? 'MAT-0002' : 'MAT-0001'),
    );
    if (set[k] && stockIdentity(set[k]) === stockIdentity(old))
      set[k] = clone(current[k] || current.body);
  }
  set.version = 2;
  return set;
}
