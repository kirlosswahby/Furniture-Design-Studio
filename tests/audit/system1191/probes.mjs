import assert from 'node:assert/strict';
import { templates } from '../../../src/domain/templates.js';
import { stockFromParts } from '../../../src/domain/material-catalog.js';
import fs from 'node:fs';
import { createCatalogTemplate } from '../../../src/domain/kitchen.js';
import { initialCatalog } from '../../../src/domain/material-catalog.js';
import { defaultBindCabinet, bindFreeMaterials } from '../../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  freeRegions,
  configureCell,
  setPartSettings,
  freeSpaces,
} from '../../../src/engine/free-layout.js';
import { setInternalDrawers } from '../../../src/engine/design-components.js';
import { calculateFreeDesign } from '../../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../../src/engine/workspace.js';
import { prepareManufacturing } from '../../../src/application/manufacturing-preflight.js';
import { cellConfigurations } from '../../../src/engine/cell-configuration.js';
const cat = initialCatalog(),
  make = (id) => fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), cat));
const cfg = {
  count: 2,
  left: 25,
  right: 0,
  recess: 3,
  slide: 12.5,
  rear: 30,
  topOffset: 30,
  bottomOffset: 30,
  heights: '',
  bottomMode: 'groove',
  bottomGroove: 8,
  bottomRise: 10,
};
const results = [];
function probe(name, fn) {
  try {
    results.push({ name, ...fn() });
  } catch (e) {
    results.push({ name, error: e.message, stack: e.stack });
  }
}
probe('internal slide profile material rebind', () => {
  let s = make('base1');
  s.accessorySet.slide.mounting = {
    version: 1,
    reference: 'Synthetic existing profile',
    sideClearance: 12.5,
    rearClearance: 30,
  };
  s = setInternalDrawers(s, freeRegions(s)[0].id, cfg);
  const a = structuredClone(s.accessorySet);
  a.slide.code = 'ACC-9001';
  a.slide.mounting = {
    version: 1,
    reference: 'Synthetic audit profile',
    sideClearance: 14,
    rearClearance: 35,
  };
  let message = '';
  try {
    bindFreeMaterials(s, s.materialSet, a);
  } catch (e) {
    message = e.message;
  }
  let alternateError = '';
  try {
    setInternalDrawers(s, freeRegions(s)[0].id, { ...cfg, slide: 14, rear: 35 });
  } catch (e) {
    alternateError = e.message;
  }
  const combined = structuredClone(s);
  combined.accessorySet = a;
  combined.designerTools.innerDrawers[0].slide = 14;
  combined.designerTools.innerDrawers[0].rear = 35;
  const atomic = bindFreeMaterials(combined, combined.materialSet, a);
  return {
    atomicUpdateAccepted: !!atomic,
    rejected: !!message,
    message,
    alternateError,
    oldSide: s.designerTools.innerDrawers[0].slide,
    newSide: a.slide.mounting.sideClearance,
  };
});
probe('inner false-return fallback on body drawer material thickness', () => {
  let s = make('base1');
  s.materialSet.drawers = structuredClone(s.materialSet.body);
  s.materialSet.drawers.T = 25;
  s.materialSet.drawers.code = 'MAT-9025';
  s = setInternalDrawers(s, freeRegions(s)[0].id, cfg);
  const b = s.panels.find((p) => p.meta?.innerDrawer && p.id.endsWith('SideL'));
  return { T: b.w };
});
probe('internal effective form settings inspect saved', () => {
  let s = make('base1');
  s = setInternalDrawers(s, freeRegions(s)[0].id, {
    ...cfg,
    slide: 14,
    rear: 45,
    topOffset: 20,
    bottomOffset: 25,
  });
  return { saved: s.designerTools.innerDrawers[0] };
});
probe('groove vs manual drill in removed wood', () => {
  let s = make('drawer3');
  const side = s.panels.find((p) => p.meta?.orient === 'drawerSide'),
    bottom = s.panels.find((p) => p.meta?.drawerGroove);
  const hole = {
    id: 'audit-hole',
    kind: 'drill',
    side: 'front',
    u: 100,
    v: bottom.y - side.y + bottom.h / 2,
    diameter: 4,
    depth: 5,
    note: 'Synthetic hole in routed strip',
  };
  s = setPartSettings(s, side.id, { machining: [hole] });
  const u = {
      id: 'u',
      code: 'U01',
      name: 'Synthetic',
      revision: 1,
      data: { documentType: 'free', state: s },
    },
    p = { id: 'p', code: 'P001', name: 'Synthetic', units: [u], orders: [] };
  const checked = prepareManufacturing(p, [u], cat);
  return {
    accepted: checked.ok,
    issues: checked.issues,
    side: side.id,
    hole,
    groove: { rise: bottom.y - side.y, width: bottom.h, depth: 8 },
  };
});
probe('internal group and outer source shelf collision', () => {
  let s = make('base1');
  const a = freeRegions(s)[0];
  s = configureCell(s, a.id, { mode: 'drawer', drawers: 3, bottomMode: 'groove', bottomGroove: 8 });
  return {
    regions: freeRegions(s).map((x) => x.id),
    configs: cellConfigurations(s, freeSpaces(s)[0].id),
  };
});

probe('R02 original templates vs registered default stock dimensions', () => {
  const blocked = [];
  let totalRows = 0;
  for (const t of templates) {
    const s = make(t[1]),
      rows = collectWorkspaceCuts(
        { code: 'P001' },
        { code: 'U01', name: t[1], data: { documentType: 'free', state: s } },
      ),
      stock = stockFromParts(rows);
    totalRows += rows.length;
    const oversized = rows.filter(
      (p) =>
        p.cut &&
        !stock.some(
          (sh) =>
            sh.materialId === p.materialId &&
            [false, true].some((rot) => {
              if (rot && (p.allowRotation === false || p.rotationAllowed === false)) return false;
              if (
                p.grain !== 'free' &&
                sh.grain !== 'free' &&
                rot !== ((p.grain === 'W') !== (sh.grain === 'W'))
              )
                return false;
              return (rot ? p.W : p.L) <= sh.L - 20 + 1e-5 && (rot ? p.L : p.W) <= sh.W - 20 + 1e-5;
            }),
        ),
    );
    if (oversized.length)
      blocked.push({
        template: t[1],
        parts: oversized.map((p) => ({ id: p.id, name: p.name, L: p.L, W: p.W, T: p.T })),
      });
  }
  return { templates: templates.length, totalRows, trim: 10, blocked };
});
fs.mkdirSync('work/system1191', { recursive: true });
fs.writeFileSync('work/system1191/probes.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));

assert.ok(
  results.every((r) => !r.error),
  'Unexpected exception while collecting diagnostic findings',
);
