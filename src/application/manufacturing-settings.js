import { validateManufacturingDefaults } from '../domain/manufacturing-defaults.js';
import { createTemplateDesign } from '../domain/template-design.js';
import { resolveFreeLayout } from '../engine/free-layout.js';
import { applyTemplateSource } from '../engine/template-ownership.js';
export const manufacturingFields = {
  mount: ['تركيب الواجهات', 'freeCellMount'],
  G: ['خلوص محيط الواجهة لكل جهة مم', 'freeCellGap'],
  doorGap: ['الخلوص بين الضلف مم', 'freeCellBetweenGap'],
  faceGap: ['الخلوص بين وشوش الأدراج مم', 'freeCellBetweenGap'],
  slideClearance: ['خلوص المجرى لكل جانب مم', 'freeCellSlide'],
  drawerDepth: ['عمق الصندوق مم — صفر تلقائي', 'freeCellDepth'],
  drawerRearClearance: ['الخلوص الخلفي للصندوق مم', 'freeCellRear'],
  drawerTopOffset: ['إزاحة علوية مفضلة عن الواجهة مم', 'freeCellTopOffset'],
  drawerBottomOffset: ['إزاحة سفلية مفضلة عن الواجهة مم', 'freeCellBottomOffset'],
  drawerBottomMode: ['تركيب قاع الدرج', 'freeCellBottomMode'],
  drawerBottomGroove: ['عمق مفحار القاع لكل جهة مم', 'freeCellBottomGroove'],
  drawerBottomRise: ['ارتفاع القاع داخل الصندوق مم', 'freeCellBottomRise'],
};
export const localManufacturingMap = {
  mount: 'mount',
  gap: 'G',
  slide: 'slideClearance',
  depth: 'drawerDepth',
  rear: 'drawerRearClearance',
  topOffset: 'drawerTopOffset',
  bottomOffset: 'drawerBottomOffset',
  bottomMode: 'drawerBottomMode',
  bottomGroove: 'drawerBottomGroove',
  bottomRise: 'drawerBottomRise',
};
export function generalManufacturing(state) {
  return {
    ...createTemplateDesign('base1').model,
    ...(!state.sourceDocument
      ? {
          mount: 'inset',
          G: 2,
          doorGap: 2,
          faceGap: 2,
          drawerBottomMode: 'groove',
          drawerBottomGroove: 8,
          FT: state.materialSet?.front.T ?? state.T,
          drawerT: (state.materialSet?.drawers || state.materialSet?.body)?.T ?? 18,
          drawerBottomT: state.materialSet?.bottom.T ?? 8,
          slideClearance: state.accessorySet?.slide?.mounting?.sideClearance ?? 12.5,
          drawerRearClearance: state.accessorySet?.slide?.mounting?.rearClearance ?? 30,
        }
      : {}),
    ...state.bodyConfig,
    ...state.layout?.manufacturingDefaults,
    ...(state.frontRecess !== undefined ? { shelfRecess: state.frontRecess } : {}),
    ...state.sourceDocument?.model,
  };
}
export function localDefaults(state, mode = 'door') {
  const m = generalManufacturing(state),
    out = {};
  for (const [k, v] of Object.entries(localManufacturingMap)) out[k] = m[v];
  out.mount = m.mount === 'overlay' ? 'full-overlay' : m.mount;
  out.betweenGap = mode === 'drawer' ? m.faceGap : m.doorGap;
  return out;
}
/** Explicit apply only. Existing differences are custom; equality means follow the unit.
 * Store materialized values in the existing document, so older readers retain identical geometry.
 */
export function applyGeneralManufacturing(input, patch, reset = false) {
  const s = structuredClone(input),
    old = generalManufacturing(input);
  const allowed = [
    ...Object.keys(manufacturingFields),
    'shelfRecess',
    'shelfType',
    'FT',
    'drawerT',
    'drawerBottomT',
  ];
  if (Object.keys(patch).some((k) => !allowed.includes(k))) throw Error('إعداد عام غير مدعوم.');
  validateManufacturingDefaults(patch);
  if (s.materialSet && ['FT', 'drawerT', 'drawerBottomT'].some((k) => k in patch))
    throw Error('السماكات تتبع الخامات.');
  if (s.sourceDocument) Object.assign(s.sourceDocument.model, patch);
  else {
    s.layout.manufacturingDefaults = { ...s.layout.manufacturingDefaults, ...patch };
    if (s.bodyConfig) Object.assign(s.bodyConfig, patch);
  }
  for (const c of s.layout?.cells || []) {
    if (c.mode === 'sliding') continue;
    const before = {
        ...localDefaults(input, c.mode),
        thickness: old.FT,
        drawerT: old.drawerT,
        bottomT: old.drawerBottomT,
      },
      after = {
        ...localDefaults(s, c.mode),
        thickness: generalManufacturing(s).FT,
        drawerT: generalManufacturing(s).drawerT,
        bottomT: generalManufacturing(s).drawerBottomT,
      };
    for (const [local, key] of Object.entries({
      ...localManufacturingMap,
      betweenGap: c.mode === 'drawer' ? 'faceGap' : 'doorGap',
      thickness: 'FT',
      drawerT: 'drawerT',
      bottomT: 'drawerBottomT',
    }))
      if (key in patch && (reset || c[local] === undefined || c[local] === before[local]))
        c[local] = after[local];
  }
  for (const c of Object.values(s.sourceDocument?.model.deskCells || {}))
    for (const [k, v] of Object.entries(patch))
      if (k in c && (reset || c[k] === old[k])) delete c[k];
  for (const c of s.designerTools?.innerDrawers || [])
    for (const [local, key] of Object.entries(localManufacturingMap))
      if (
        local !== 'mount' &&
        local !== 'gap' &&
        key in patch &&
        (reset || c[local] === undefined || c[local] === old[key])
      )
        c[local] = patch[key];
  if ('shelfType' in patch)
    for (const p of s.panels.filter((p) => p.layoutKind === 'shelf')) {
      const own = s.partSettings?.[p.id]?.shelfType;
      if (reset || own === undefined || own === old.shelfType) {
        s.partSettings ??= {};
        s.partSettings[p.id] = { ...s.partSettings[p.id], shelfType: patch.shelfType };
      }
    }
  if ('shelfRecess' in patch) {
    s.frontRecess = patch.shelfRecess;
    for (const b of s.layout?.boards || [])
      if (b.cellRecess !== undefined && (reset || b.cellRecess === old.shelfRecess))
        b.cellRecess = patch.shelfRecess;
  }
  if (s.sourceDocument) return resolveFreeLayout(applyTemplateSource(s, s.sourceDocument));
  return resolveFreeLayout(s);
}

/** Switching equipment carries actual customizations and resolves inherited defaults for its new type. */
export function transitionCellManufacturing(state, previous, mode) {
  const before = localDefaults(state, previous?.mode),
    after = localDefaults(state, mode),
    result = { ...after, ...previous };
  for (const key of Object.keys(after))
    if (previous?.[key] === undefined || previous[key] === before[key]) result[key] = after[key];
  return result;
}

/** Copy editable values only; ownership, bounds and IDs belong to the destination area. */
export function editableCellConfiguration(config) {
  const keys = new Set([
    'mode',
    'mount',
    'gap',
    'betweenGap',
    'thickness',
    'drawers',
    'doors',
    'hinge',
    'slide',
    'depth',
    'rear',
    'topOffset',
    'bottomOffset',
    'drawerT',
    'bottomT',
    'bottomMode',
    'bottomGroove',
    'bottomRise',
    'heights',
    'handle',
    'handleSize',
    'handlePosition',
    'clearanceVersion',
    'drawerVerticalMin',
  ]);
  return Object.fromEntries(Object.entries(config || {}).filter(([key]) => keys.has(key)));
}
