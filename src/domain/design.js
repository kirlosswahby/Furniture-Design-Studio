import { validateDesignOptions } from './design-options.js';
import { validateFitting } from './fittings.js';
import { validateBlind, validateKitchen } from './kitchen.js';
import { validateMachining, validateJoint } from './machining.js';
import {
  validateMaterialSet,
  validateAccessorySet,
  validateWood,
  validateAccessory,
} from './material-catalog.js';
import { validateAppearance } from './appearance.js';
import { clone } from './numbers.js';
import { defaults, templates } from './templates.js';
export function newCell(mode = 'door', shelves = 0, drawers = 3) {
  return {
    mode,
    shelves,
    drawers,
    heights: '',
    shelfPositions: '',
    shelfDepth: '',
    doorCount: 1,
    hinge: 'right',
    shelfSlots: null,
  };
}
export function deskCellDefault(mode = 'door') {
  return {
    mode,
    shelves: 2,
    drawers: 3,
    hasBack: true,
    baseStyle: 'raised',
    baseHeight: 80,
    shelfDepth: 0,
    shelfPositions: [],
    drawerHeights: '',
    hinge: 'right',
  };
}
export function deskDefaultsForTemplate(id) {
  let left = deskCellDefault('open'),
    right = deskCellDefault('open');
  if (id === 'studyDeskDoor') left.mode = 'door';
  if (id === 'studyDeskDrawBoth') left.mode = right.mode = 'drawer';
  if (id === 'studyDeskDrawDoor') {
    left.mode = 'drawer';
    right.mode = 'door';
  }
  if (id === 'studyDeskDrawShelf') {
    left.mode = 'drawer';
    right.mode = 'open';
  }
  if (id === 'studyDeskDoorBoth') left.mode = right.mode = 'door';
  if (id === 'studyDeskDrawOne') left.mode = 'drawer';
  left.hinge = 'left';
  right.hinge = 'right';
  return { left, right };
}
export function validateDesignData(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    !data.model ||
    !Array.isArray(data.bayModes) ||
    typeof data.template !== 'string' ||
    !templates.some((t) => t[1] === data.template)
  )
    throw Error('بيانات الوحدة غير مكتملة أو نوع القالب غير معروف.');
  const d = clone(data),
    m = { ...clone(defaults), ...d.model };
  validateDesignOptions(m);
  validateBlind(m);
  if (m.kitchenProfile) {
    if (m.kitchenProfile.version !== 1) throw Error('افتراضيات مطبخ غير مدعومة.');
    validateKitchen(m.kitchenProfile);
  }
  validateFitting(m.fitting);
  if (m.materialSet) validateMaterialSet(m.materialSet);
  if (m.accessorySet) validateAccessorySet(m.accessorySet);
  if (m.appearance !== undefined) validateAppearance(m.appearance);
  for (const k of Object.keys(defaults))
    if (typeof defaults[k] === 'number' && (typeof m[k] !== 'number' || !Number.isFinite(m[k])))
      throw Error('قيمة غير صالحة في الوحدة: ' + k);
  if (!Number.isInteger(m.bays) || m.bays < 1 || m.bays > 8 || d.bayModes.length !== m.bays)
    throw Error('تقسيمات الوحدة غير صالحة.');
  if (d.bayTiers !== undefined) {
    if (!Array.isArray(d.bayTiers) || d.bayTiers.length !== m.bays)
      throw Error('مستويات الوحدة غير مكتملة.');
    for (const tiers of d.bayTiers) {
      if (!Array.isArray(tiers) || !tiers.length || tiers.length > 12)
        throw Error('عدد المستويات غير صالح.');
      for (const t of tiers) {
        if (!Array.isArray(t.columns) || !t.columns.length || t.columns.length > 4)
          throw Error('خلايا المستوى غير صالحة.');
        for (const c of t.columns) {
          if (
            !c ||
            !['door', 'open', 'drawer'].includes(c.mode) ||
            !Number.isInteger(+c.shelves) ||
            +c.shelves < 0 ||
            +c.shelves > 12 ||
            !Number.isInteger(+c.drawers) ||
            +c.drawers < 1 ||
            +c.drawers > 12
          )
            throw Error('بيانات خلية غير صالحة.');
          if (
            c.shelfSlots !== null &&
            c.shelfSlots !== undefined &&
            (!Array.isArray(c.shelfSlots) || c.shelfSlots.length > 12)
          )
            throw Error('بيانات أرفف غير صالحة.');
        }
      }
    }
  }
  for (const key of ['cutExcluded', 'deletedParts'])
    if (
      d[key] !== undefined &&
      (!Array.isArray(d[key]) || d[key].some((x) => typeof x !== 'string'))
    )
      throw Error('قائمة قطع غير صالحة.');
  for (const cfg of Object.values(d.partConfig || {})) {
    if (cfg.machining) validateMachining(cfg.machining);
    if (cfg.joint) {
      validateJoint(cfg.joint);
      if (cfg.joint.accessoryRef) validateAccessory(cfg.joint.accessoryRef);
    }
    if (cfg.woodRef && cfg.legRef) throw Error('القطعة لا تجمع خامة خشب وإكسسوارًا جاهزًا.');
    if (cfg.woodRef) validateWood(cfg.woodRef);
    if (cfg.legRef) {
      validateAccessory(cfg.legRef);
      if (cfg.legRef.kind !== 'leg') throw Error('إكسسوار جزء غير صالح.');
    }
  }
  if (m.workshopVersion !== undefined && m.workshopVersion !== 1)
    throw Error('إصدار أدوات التصنيع غير مدعوم.');
  d.model = m;
  return d;
}

// Keep all v1.0.13 and legacy fields; never mutate the caller's document.
export function normalizeDesign(s) {
  let model,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    bayTiers,
    partConfig,
    cutExcluded,
    deletedParts,
    template,
    category,
    overrides;
  const isStudyDesk = () => template.startsWith('studyDesk');
  function legacyTiers(i) {
    let z = bayZones[i];
    if (!z)
      return [
        {
          height: null,
          columns: [
            {
              ...newCell(bayModes[i] || 'door', bayShelves[i] || 0, bayDrawers[i] || 3),
              heights: bayDrawerHeights[i] || '',
            },
          ],
        },
      ];
    return [
      {
        height: z.height,
        columns: [newCell(z.bottom || 'door', z.bottomShelves || 0, z.bottomCount || 2)],
      },
      { height: null, columns: [newCell(z.top || 'open', z.topShelves || 0, z.topCount || 2)] },
    ];
  }
  function deskSides() {
    if (
      [
        'studyDeskWide',
        'studyDeskDrawBoth',
        'studyDeskDrawDoor',
        'studyDeskDrawShelf',
        'studyDeskDoorBoth',
      ].includes(template)
    )
      return ['left', 'right'];
    if (template === 'studyDeskSimple') return [];
    return [model.deskPedSide === 'right' ? 'right' : 'left'];
  }
  function deskCell(side) {
    if (!model.deskCells) model.deskCells = deskDefaultsForTemplate(template);
    const c = model.deskCells[side] || (model.deskCells[side] = deskCellDefault());
    return c;
  }
  model = clone(s.model);
  bayModes = [...s.bayModes].map((v) => (v.startsWith('drawer') ? 'drawer' : v));
  bayShelves = Array.isArray(s.bayShelves)
    ? [...s.bayShelves]
    : Array(model.bays).fill(model.shelves || 0);
  bayDrawers = Array.isArray(s.bayDrawers)
    ? [...s.bayDrawers]
    : s.bayModes.map((v) => (v.startsWith('drawer') ? Number(v.slice(6)) : 3));
  bayZones = Array.isArray(s.bayZones) ? clone(s.bayZones) : Array(model.bays).fill(null);
  bayDrawerHeights = Array.isArray(s.bayDrawerHeights)
    ? [...s.bayDrawerHeights]
    : Array(model.bays).fill('');
  model = { ...clone(defaults), ...model };
  bayTiers = Array.isArray(s.bayTiers)
    ? clone(s.bayTiers)
    : Array.from({ length: model.bays }, (_, i) => legacyTiers(i));
  partConfig = clone(s.partConfig || {});
  cutExcluded = new Set(s.cutExcluded || []);
  deletedParts = new Set(s.deletedParts || []);
  template = s.template;
  category = s.template?.startsWith('studyDesk') ? 'desk' : s.category;
  if (isStudyDesk() && !model.deskCells) {
    model.deskCells = deskDefaultsForTemplate(template);
    for (const side of deskSides()) {
      const c = deskCell(side);
      if (template === 'studyDeskDoor') c.mode = 'door';
      else c.mode = 'open';
      c.shelves = model[side === 'left' ? 'deskShelvesLeft' : 'deskShelvesRight'] ?? 2;
      c.shelfPositions =
        model[side === 'left' ? 'deskShelfPositionsLeft' : 'deskShelfPositionsRight'] || [];
    }
  }
  overrides = clone(s.overrides || {});
  return {
    model,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    bayTiers,
    partConfig,
    cutExcluded: [...cutExcluded],
    deletedParts: [...deletedParts],
    template,
    category,
    overrides,
  };
}
export function captureDesign(state) {
  return clone({
    ...state,
    cutExcluded: [...state.cutExcluded],
    deletedParts: [...state.deletedParts],
  });
}
