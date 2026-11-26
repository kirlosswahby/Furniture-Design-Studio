import { clone } from '../domain/numbers.js';
import {
  validateMaterialSet,
  validateAccessorySet,
  defaultMaterialSet,
  defaultAccessorySet,
  decorateWood,
  validateWood,
  validateAccessory,
  woodFor,
  isPlinth,
  upgradeMaterialDefaults,
} from '../domain/material-catalog.js';
import { resolveFreeLayout } from './free-layout.js';
import { calculateFreeDesign } from './free-designer.js';
import { calculateDesign } from './cabinet.js';
import { edgeAxes } from './free-edges.js';
export function bindCabinetMaterials(input, set, accessories) {
  const d = clone(input);
  if (d.template.startsWith('studyDesk')) d.model.workshopVersion = 1;
  for (const cfg of Object.values(d.partConfig || {})) if (!cfg.woodRef) delete cfg.material;
  set = validateMaterialSet({ ...set, version: 2 });
  d.model.materialSet = set;
  d.model.appearance = {
    version: 1,
    body: set.body.finishId,
    front: set.front.finishId,
    grainScale: d.model.appearance?.grainScale ?? 1,
  };
  if (accessories) d.model.accessorySet = validateAccessorySet(accessories);
  Object.assign(d.model, {
    T: set.body.T,
    FT: set.front.T,
    B: set.back.T,
    drawerT: (set.drawers || set.body).T,
    drawerBottomT: set.bottom.T,
    ...(accessories?.slide?.mounting
      ? {
          slideClearance: accessories.slide.mounting.sideClearance,
          drawerRearClearance: accessories.slide.mounting.rearClearance,
        }
      : {}),
  });
  if (accessories?.slide?.mounting)
    for (const c of Object.values(d.model.deskCells || {})) {
      delete c.slideClearance;
      delete c.drawerRearClearance;
    }
  const result = calculateDesign(d);
  if (result.error) throw Error(result.error);
  return result.document;
}
function updateBoardThickness(b, T) {
  const axis = ['x', 'y', 'z'].find((k) => !edgeAxes(b).includes(k)),
    size = { x: 'w', y: 'h', z: 'd' }[axis];
  if (b.templatePart) return;
  if (axis === 'z' && b.z < 0) b.z += b.d - T;
  b[size] = T;
}
export function bindFreeMaterials(input, set, accessories) {
  const s = clone(input);
  for (const cfg of Object.values(s.partSettings || {})) if (!cfg.woodRef) delete cfg.materialName;
  set = validateMaterialSet({ ...set, version: 2 });
  s.materialSet = set;
  s.appearance = {
    version: 1,
    body: set.body.finishId,
    front: set.front.finishId,
    grainScale: s.appearance?.grainScale ?? 1,
  };
  if (accessories) s.accessorySet = validateAccessorySet(accessories);
  s.T = set.body.T;
  s.B = set.back.T;
  if (s.sourceDocument)
    s.sourceDocument = bindCabinetMaterials(s.sourceDocument, set, accessories || s.accessorySet);
  if (s.bodyConfig)
    Object.assign(s.bodyConfig, {
      T: s.T,
      B: s.B,
      FT: set.front.T,
      drawerT: (set.drawers || set.body).T,
      drawerBottomT: set.bottom.T,
    });
  for (const c of s.layout?.cells || [])
    Object.assign(c, {
      thickness: set.front.T,
      drawerT: (set.drawers || set.body).T,
      bottomT: set.bottom.T,
      ...(accessories?.slide?.mounting
        ? {
            slide: accessories.slide.mounting.sideClearance,
            rear: accessories.slide.mounting.rearClearance,
          }
        : {}),
    });
  if (accessories?.slide?.mounting)
    for (const cfg of s.designerTools?.innerDrawers || []) {
      cfg.slide = accessories.slide.mounting.sideClearance;
      cfg.rear = Math.max(cfg.rear, accessories.slide.mounting.rearClearance);
    }
  for (const b of s.layout?.boards || s.panels) {
    if (b.woodRef && !b.woodInherited) continue;
    const ref = woodFor(s, b);
    if (ref) updateBoardThickness(b, ref.T);
  }
  const next = s.layout
      ? resolveFreeLayout(s)
      : { ...s, panels: s.panels.map((p) => decorateWood(s, p)) },
    r = calculateFreeDesign(next);
  if (r.issues.length || r.collisions.length)
    throw Error([...r.issues, ...r.collisions].join(' | '));
  return next;
}
export function defaultBindFree(input, catalog) {
  if (input.materialSet)
    return input.materialSet.version === 2
      ? input.sourceDocument?.template.startsWith('studyDesk') &&
        !input.sourceDocument.model.workshopVersion
        ? bindFreeMaterials(input, input.materialSet, input.accessorySet)
        : input
      : bindFreeMaterials(
          input,
          upgradeMaterialDefaults(input.materialSet, catalog),
          input.accessorySet,
        );
  return bindFreeMaterials(input, defaultMaterialSet(catalog), defaultAccessorySet(catalog));
}
export function defaultBindCabinet(input, catalog) {
  if (input.model.materialSet)
    return input.model.materialSet.version === 2
      ? input.template.startsWith('studyDesk') && !input.model.workshopVersion
        ? bindCabinetMaterials(input, input.model.materialSet, input.model.accessorySet)
        : input
      : bindCabinetMaterials(
          input,
          upgradeMaterialDefaults(input.model.materialSet, catalog),
          input.model.accessorySet,
        );
  return bindCabinetMaterials(input, defaultMaterialSet(catalog), defaultAccessorySet(catalog));
}
export function selectPieceWood(input, id, wood) {
  const s = clone(input),
    p = s.panels.find((p) => p.id === id);
  if (!p) throw Error('اختر قطعة أولًا.');
  if (wood) {
    validateWood(wood);
    const c = calculateFreeDesign(s),
      i = c.parts.findIndex((p) => p.id === id);
    if (
      !(isPlinth(p) && s.materialSet?.version === 2 && p.binding !== 'fixed') &&
      Math.abs(c.cuts[i].final[2] - wood.T) > 0.01
    )
      throw Error(
        'سمك الخامة ' +
          wood.T +
          ' مم لا يطابق سمك القطعة ' +
          c.cuts[i].final[2] +
          ' مم؛ اختر خامة مطابقة لسمك القطعة، أو غيّر سمك المجموعة من التجميع.',
      );
  }
  s.partSettings ??= {};
  const settings = (s.partSettings[id] ??= {});
  delete settings.materialName;
  if (settings.legRef) settings.excludeFromCut = false;
  delete settings.legRef;
  if (p.templatePart && p.templateId && s.sourceDocument) {
    s.sourceDocument.partConfig ??= {};
    const cfg = (s.sourceDocument.partConfig[p.templateId] ??= {});
    delete cfg.legRef;
    delete cfg.material;
    if (wood) cfg.woodRef = clone(wood);
    else delete cfg.woodRef;
    s.sourceDocument.cutExcluded = (s.sourceDocument.cutExcluded || []).filter(
      (id) => id !== p.templateId,
    );
  }
  if (wood) settings.woodRef = clone(wood);
  else delete settings.woodRef;
  const next = resolveFreeLayout(s);
  if (isPlinth(p) && Math.abs(p.d - next.panels.find((q) => q.id === id).d) > 0.01) {
    const checked = calculateFreeDesign(next);
    if (checked.issues.length || checked.collisions.length)
      throw Error([...checked.issues, ...checked.collisions].join(' | '));
  }
  return next;
}

export function selectPieceAccessory(input, id, ref) {
  const s = clone(input),
    p = s.panels.find((p) => p.id === id);
  validateAccessory(ref);
  if (p?.meta?.role !== 'leg' || ref.kind !== 'leg')
    throw Error('لا يمكن اعتبار لوح خشب إكسسوارًا جاهزًا.');
  if (ref.lengthMm !== null && Math.abs(ref.lengthMm - p.h) > 0.01)
    throw Error('ارتفاع الرجل الجاهزة لا يطابق ارتفاع الرجل في التصميم.');
  s.partSettings ??= {};
  s.partSettings[id] = {
    ...s.partSettings[id],
    legRef: clone(ref),
    woodRef: null,
    excludeFromCut: true,
  };
  if (p.templatePart && p.templateId && s.sourceDocument) {
    s.sourceDocument.partConfig ??= {};
    s.sourceDocument.partConfig[p.templateId] = {
      ...s.sourceDocument.partConfig[p.templateId],
      legRef: clone(ref),
      woodRef: null,
    };
    s.sourceDocument.cutExcluded = [
      ...new Set([...(s.sourceDocument.cutExcluded || []), p.templateId]),
    ];
  }
  return resolveFreeLayout(s);
}
