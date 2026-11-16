import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialCatalog,
  defaultMaterialSet,
  saveCatalogItem,
  stockFromParts,
} from '../../src/domain/material-catalog.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import {
  defaultBindCabinet,
  defaultBindFree,
  bindFreeMaterials,
  selectPieceWood,
} from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  createFreeCabinet,
  configureBody,
  setBoardBinding,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { calculateDesign, collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { displayScene } from '../../src/rendering/free-scene.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
import { decodeFreeBackup, decodeProjectBackup } from '../../src/storage/backups.js';
const catalog = initialCatalog();
const rows = (s) =>
  collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'Synthetic', data: { documentType: 'free', state: s } },
  );
const source = (baseType = 'plinth') => {
  const d = createTemplateDesign('base2');
  d.model.baseType = baseType;
  d.model.baseHeight = 100;
  return d;
};
const state = () => fromCabinetDocument(defaultBindCabinet(source(), catalog));
const custom = (T) =>
  saveCatalogItem(catalog, 'wood', {
    ...catalog.woods[0],
    name: 'Synthetic brown ' + T,
    T,
  }).woods.at(-1);
test('approved allocation is white 18/8 with brown fronts and a versioned plinth rule', () => {
  const m = defaultMaterialSet(catalog);
  assert.equal(m.version, 2);
  assert.equal(m.body.code, 'MAT-0004');
  assert.equal(m.front.code, 'MAT-0001');
  assert.equal(m.back.code, 'MAT-0005');
  assert.equal(m.bottom.code, 'MAT-0005');
  const s = state();
  assert.ok(
    s.panels.filter((p) => p.meta?.role === 'plinth').every((p) => p.woodRef.code === 'MAT-0001'),
  );
  assert.ok(
    s.panels
      .filter((p) => ['sideL', 'sideR'].includes(p.layoutKind))
      .every((p) => p.woodRef.code === 'MAT-0004'),
  );
});
for (const type of ['plinth', 'integrated'])
  for (const kind of ['source', 'generated'])
    test('front thickness drives ' + type + ' plinth geometry and cuts in ' + kind, () => {
      const s =
        kind === 'source'
          ? fromCabinetDocument(defaultBindCabinet(source(type), catalog))
          : defaultBindFree(
              configureBody(createFreeCabinet(), { baseType: type, baseHeight: 100 }),
              catalog,
            );
      const front = custom(20),
        next = bindFreeMaterials(s, { ...s.materialSet, front }, s.accessorySet),
        r = calculateFreeDesign(next),
        rr = rows(next);
      assert.deepEqual(r.issues, []);
      assert.deepEqual(r.collisions, []);
      assert.equal(next.T, 18);
      const ps = r.parts.filter((p) => p.meta?.role === 'plinth');
      assert.equal(ps.length, 2);
      for (const p of ps) {
        assert.equal(p.d, 20);
        assert.equal(p.woodRef.code, front.code);
        assert.equal(rr.find((c) => c.id === p.id).T, 20);
        assert.equal(
          p.meta.position === 'rear' ? p.z + p.d : p.z,
          p.meta.position === 'rear'
            ? next.D
            : (next.sourceDocument?.model.baseRecess ?? next.bodyConfig.baseRecess),
        );
      }
      assert.ok(rr.filter((p) => ['side', 'shelf'].includes(p.kind)).every((p) => p.T === 18));
    });
test('a plinth override changes rendered material, geometry, manufacturing stock and survives reopen', () => {
  const s = state(),
    p = s.panels.find((p) => p.meta?.role === 'plinth'),
    wood = custom(16),
    next = selectPieceWood(s, p.id, wood),
    r = rows(next),
    q = next.panels.find((q) => q.id === p.id);
  assert.equal(q.d, 16);
  assert.equal(q.finishId, wood.finishId);
  assert.equal(q.woodRef.code, wood.code);
  assert.equal(r.find((c) => c.id === p.id).T, 16);
  assert.equal(r.find((c) => c.id === p.id).materialId, wood.code);
  assert.equal(displayScene(next, (p) => p).find((q) => q.id === p.id).woodRef.code, wood.code);
  assert.equal(next.sourceDocument.partConfig[p.templateId].woodRef.code, wood.code);
  const reopened = validateFreeData(
    decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 11, state: next })),
  );
  assert.deepEqual(rows(reopened), r);
  const fromSource = fromCabinetDocument(next.sourceDocument);
  assert.equal(fromSource.panels.find((q) => q.id === p.id).d, 16);
  const opt = { sheetL: 2440, sheetW: 1220, trim: 10, kerf: 3, stock: stockFromParts(r) },
    plan = nestOrder(r, opt);
  validateSheetPlan(plan, r, opt);
  assert.ok(plan.some((s) => s.materialId === wood.code));
  const inherited = selectPieceWood(next, p.id, null);
  assert.equal(inherited.panels.find((q) => q.id === p.id).d, 18);
  assert.equal(inherited.panels.find((q) => q.id === p.id).woodRef.code, 'MAT-0001');
});
test('generated body plinth overrides also survive layout regeneration and source-independent storage', () => {
  const s = defaultBindFree(
      configureBody(createFreeCabinet(), { baseType: 'plinth', baseHeight: 100 }),
      catalog,
    ),
    p = s.panels.find((p) => p.meta?.role === 'plinth'),
    wood = custom(16),
    next = selectPieceWood(s, p.id, wood);
  assert.equal(next.panels.find((q) => q.id === p.id).d, 16);
  assert.equal(validateFreeData(next).panels.find((q) => q.id === p.id).d, 16);
  assert.equal(selectPieceWood(next, p.id, null).panels.find((q) => q.id === p.id).d, 18);
});
test('whole-front changes preserve explicit plinth overrides and reset-to-inherit follows current front', () => {
  const s = state(),
    p = s.panels.find((p) => p.meta?.role === 'plinth'),
    overridden = selectPieceWood(s, p.id, catalog.woods[2]),
    next = bindFreeMaterials(overridden, { ...s.materialSet, front: custom(20) }, s.accessorySet);
  assert.equal(next.panels.find((q) => q.id === p.id).woodRef.code, 'MAT-0003');
  assert.equal(next.panels.find((q) => q.id === p.id).d, 18);
  const restored = selectPieceWood(next, p.id, null);
  assert.equal(restored.panels.find((q) => q.id === p.id).d, 20);
  assert.equal(
    restored.panels.find((q) => q.id === p.id).woodRef.code,
    next.materialSet.front.code,
  );
});
test('legacy brown defaults upgrade once without mutating originals or captured orders', () => {
  const d = source();
  d.model.materialSet = {
    version: 1,
    body: catalog.woods[0],
    front: catalog.woods[0],
    back: catalog.woods[1],
    bottom: catalog.woods[1],
  };
  const before = structuredClone(d),
    oldRows = collectProjectUnitCuts({ code: 'P001' }, { code: 'U01', name: 'Old', data: d }),
    snapshot = structuredClone(oldRows),
    next = defaultBindCabinet(d, catalog);
  assert.deepEqual(d, before);
  assert.deepEqual(oldRows, snapshot);
  assert.equal(next.model.materialSet.body.code, 'MAT-0004');
  assert.equal(next.model.materialSet.back.code, 'MAT-0005');
  assert.equal(next.model.materialSet.version, 2);
  const s = defaultBindFree(fromCabinetDocument(d), catalog);
  assert.equal(s.materialSet.body.code, 'MAT-0004');
  assert.deepEqual(defaultBindFree(s, catalog), s);
  const deliberate = bindFreeMaterials(
    s,
    { ...s.materialSet, body: catalog.woods[0] },
    s.accessorySet,
  );
  assert.equal(defaultBindFree(deliberate, catalog).materialSet.body.code, 'MAT-0001');
  const proj = {
    name: 'Legacy',
    id: 'p',
    code: 'P001',
    units: [{ id: 'u', code: 'U01', name: 'A', data: d }],
    orders: [],
  };
  assert.equal(
    decodeProjectBackup(JSON.stringify({ projectVersion: 4, projects: [proj] }))[0].units[0].data
      .model.materialSet.version,
    1,
  );
});
test('custom legacy group selections and per-piece materials are preserved by the default upgrade', () => {
  const d = source();
  d.model.materialSet = {
    version: 1,
    body: catalog.woods[2],
    front: catalog.woods[3],
    back: catalog.woods[1],
    bottom: catalog.woods[1],
  };
  d.partConfig.plinthFront = { woodRef: catalog.woods[2] };
  const next = defaultBindCabinet(d, catalog);
  assert.equal(next.model.materialSet.body.code, 'MAT-0003');
  assert.equal(next.model.materialSet.front.code, 'MAT-0004');
  assert.equal(next.partConfig.plinthFront.woodRef.code, 'MAT-0003');
  assert.equal(calculateDesign(next).error, '');
});
test('plinth thickness cannot introduce overlapping front/rear strips', () => {
  const d = source();
  d.model.D = 100;
  d.model.openTop = false;
  const s = fromCabinetDocument(defaultBindCabinet(d, catalog)),
    before = structuredClone(s);
  assert.throws(
    () => bindFreeMaterials(s, { ...s.materialSet, front: custom(30) }, s.accessorySet),
    /تتداخل/,
  );
  assert.deepEqual(s, before);
});

test('fixed plinth geometry is not silently resized by an individual or group material assignment', () => {
  const s = state(),
    p = s.panels.find((p) => p.meta?.role === 'plinth'),
    fixed = setBoardBinding(s, p.id, 'fixed'),
    before = structuredClone(fixed);
  assert.throws(() => selectPieceWood(fixed, p.id, custom(16)), /سمك/);
  assert.throws(
    () => bindFreeMaterials(fixed, { ...fixed.materialSet, front: custom(20) }, fixed.accessorySet),
    /سمك/,
  );
  assert.deepEqual(fixed, before);
});
test('historical material version1 retains body-thickness plinth until explicitly upgraded', () => {
  const d = source();
  d.model.FT = 20;
  d.model.materialSet = {
    version: 1,
    body: catalog.woods[3],
    front: custom(20),
    back: catalog.woods[4],
    bottom: catalog.woods[4],
  };
  const old = calculateDesign(d);
  assert.equal(old.error, '');
  assert.equal(old.cuts.find((p) => p.id === 'plinthFront').final[2], 18);
  assert.equal(
    calculateDesign(defaultBindCabinet(d, catalog)).cuts.find((p) => p.id === 'plinthFront')
      .final[2],
    20,
  );
  assert.equal(d.model.materialSet.version, 1);
});
