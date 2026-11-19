import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialCatalog,
  validateCatalog,
  saveCatalogItem,
  defaultMaterialSet,
  stockIdentity,
  stockFromParts,
  validateAccessoryRows,
} from '../../src/domain/material-catalog.js';
import { materialCatalog } from '../../src/storage/material-catalog.js';
import { createStorageRepository } from '../../src/storage/repository.js';
import { templates } from '../../src/domain/templates.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import {
  defaultBindCabinet,
  bindFreeMaterials,
  selectPieceWood,
  selectPieceAccessory,
} from '../../src/engine/material-binding.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { catalogDocument } from '../../src/application/catalog-document.js';
import { nestOrder, validateSheetPlan, validateOrderCuts } from '../../src/engine/nesting.js';
import { accessoryBill } from '../../src/engine/accessories.js';
import { decodeFreeBackup, decodeProjectBackup } from '../../src/storage/backups.js';
const catalog = initialCatalog(),
  state = (id = 'drawer3') =>
    fromCabinetDocument(defaultBindCabinet(createTemplateDesign(id), catalog));
const rows = (s) =>
  collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'Unit', data: { documentType: 'free', state: s } },
  );
const settings = (rs) => ({
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 10,
  grainLock: false,
  stock: stockFromParts(rs),
});
test('requested five wood SKUs and four hardware types have stable codes and unknown prices', () => {
  assert.equal(catalog.woods.length, 5);
  assert.equal(catalog.accessories.length, 4);
  assert.deepEqual(
    catalog.woods.map((w) => w.T),
    [18, 8, 18, 18, 8],
  );
  assert.deepEqual(
    catalog.woods.map((w) => w.code),
    ['MAT-0001', 'MAT-0002', 'MAT-0003', 'MAT-0004', 'MAT-0005'],
  );
  assert.ok(catalog.woods.every((w) => w.price === null));
  assert.deepEqual(
    catalog.accessories.map((a) => a.kind),
    ['bar', 'knob', 'hinge', 'slide'],
  );
});
test('new codes never collide or change after archiving, editing price or importing counters', () => {
  let c = saveCatalogItem(catalog, 'wood', {
    ...catalog.woods[0],
    name: 'White custom',
    price: 100,
    finishId: 'solid-white',
  });
  assert.equal(c.woods.at(-1).code, 'MAT-0006');
  const saved = structuredClone(c);
  c = saveCatalogItem(c, 'wood', { ...c.woods[0], price: 125, active: false }, 'MAT-0001');
  assert.equal(c.woods[0].code, 'MAT-0001');
  assert.equal(c.woods[0].price, 125);
  assert.equal(saved.woods[0].price, null);
  c.nextWood = 1;
  c = saveCatalogItem(c, 'wood', { ...catalog.woods[0], name: 'Another' });
  assert.equal(c.woods.at(-1).code, 'MAT-0007');
  assert.throws(() => saveCatalogItem(c, 'wood', { ...c.woods[0], T: 16 }, 'MAT-0001'), /بند جديد/);
});
test('catalog rejects bad prices, duplicate codes and invalid physical specifications', () => {
  for (const patch of [
    { T: NaN },
    { T: 0 },
    { sheetL: -1 },
    { finishId: 'bad' },
    { price: -1 },
    { price: Infinity },
    { active: 'yes' },
  ]) {
    const c = structuredClone(catalog);
    Object.assign(c.woods[0], patch);
    assert.throws(() => validateCatalog(c));
  }
  const c = structuredClone(catalog);
  c.woods.push(c.woods[0]);
  assert.throws(() => validateCatalog(c));
  assert.doesNotThrow(() =>
    saveCatalogItem(catalog, 'wood', { ...catalog.woods[0], price: 0 }, 'MAT-0001'),
  );
});
test('bad catalog storage/import is reported and never overwritten by seeds', () => {
  const map = new Map(),
    storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) },
    repo = createStorageRepository(storage),
    store = materialCatalog(repo);
  assert.equal(store.read().woods.length, 5);
  assert.equal(map.size, 0);
  store.save('wood', { ...catalog.woods[0], price: 150 }, 'MAT-0001');
  const raw = [...map.values()][0];
  assert.throws(() => store.import('{bad'));
  assert.equal([...map.values()][0], raw);
  map.set('furnitureStudioMaterialsV1', '{corrupt');
  assert.throws(() => store.read());
  assert.equal(map.get('furnitureStudioMaterialsV1'), '{corrupt');
});
for (const t of templates)
  test('default 18/8 binding is valid and consistent for ' + t[1], () => {
    const s = state(t[1]),
      r = calculateFreeDesign(s);
    assert.deepEqual(r.issues, []);
    assert.deepEqual(r.collisions, []);
    for (let i = 0; i < r.parts.length; i++) {
      const p = r.parts[i],
        thin = p.meta?.orient === 'drawerBottom' || p.layoutKind === 'back';
      assert.equal(
        p.woodRef.code,
        thin
          ? 'MAT-0005'
          : p.meta?.role === 'face' || p.meta?.role === 'plinth'
            ? 'MAT-0001'
            : 'MAT-0004',
      );
      assert.equal(r.cuts[i].final[2], p.woodRef.T);
    }
  });
test('desk rear rail is independently measured as W-2T by rail height by T, not 110 mm thick', () => {
  const d = defaultBindCabinet(createTemplateDesign('studyDeskSimple'), catalog),
    r = calculateDesign(d),
    cut = r.cuts.find((c) => c.id === 'deskRearRail');
  assert.deepEqual(cut.final, [d.model.W - 2 * d.model.T, d.model.deskRearRailHeight, 18]);
  assert.deepEqual(cut.cut, [1064, 109, 18]);
  // The designated historical calculation remains available for comparison and old captured orders.
  assert.equal(
    calculateDesign(createTemplateDesign('studyDeskSimple')).cuts.find(
      (c) => c.id === 'deskRearRail',
    ).final[2],
    110,
  );
});
test('white body, brown fronts and 8 mm brown bottom/back use exactly three stock identities', () => {
  const s = state(),
    next = bindFreeMaterials(
      s,
      {
        ...s.materialSet,
        body: catalog.woods[3],
        back: catalog.woods[1],
        bottom: catalog.woods[1],
      },
      s.accessorySet,
    ),
    rs = rows(next),
    plan = nestOrder(rs, settings(rs));
  assert.deepEqual(
    rs.reduce((n, p) => ((n[p.materialId] = (n[p.materialId] || 0) + 1), n), {}),
    { 'MAT-0004': 17, 'MAT-0001': 3, 'MAT-0002': 4 },
  );
  validateSheetPlan(plan, rs, settings(rs));
  assert.equal(new Set(plan.map((p) => p.materialId)).size, 3);
  for (const sh of plan)
    for (const p of sh.placements)
      assert.equal(rs.find((r) => r.code === p.code).materialId, sh.materialId);
  assert.deepEqual(calculateFreeDesign(next).cuts, calculateFreeDesign(s).cuts);
});
test('per-piece wood is physical, controls 3D metadata and persists without changing geometry', () => {
  const s = state(),
    p = s.panels.find((p) => p.layoutKind === 'sideL'),
    next = selectPieceWood(s, p.id, catalog.woods[2]);
  const q = next.panels.find((q) => q.id === p.id);
  assert.equal(q.woodRef.code, 'MAT-0003');
  assert.equal(q.finishId, 'solid-greige');
  for (const k of ['x', 'y', 'z', 'w', 'h', 'd']) assert.equal(q[k], p[k]);
  assert.equal(rows(next).find((r) => r.id === p.id).materialId, 'MAT-0003');
  assert.throws(() => selectPieceWood(s, p.id, catalog.woods[1]), /سمك/);
  assert.equal(
    selectPieceWood(next, p.id, null).panels.find((p) => p.id === q.id).woodRef.code,
    'MAT-0004',
  );
});
test('changing body SKU thickness recalculates side, shelves and drawer construction together', () => {
  const s = state(),
    c = saveCatalogItem(catalog, 'wood', { ...catalog.woods[0], T: 16, name: 'HPL 16' }),
    wood = c.woods.at(-1),
    next = bindFreeMaterials(s, { ...s.materialSet, body: wood }, s.accessorySet),
    r = calculateFreeDesign(next);
  assert.equal(next.T, 16);
  assert.equal(next.sourceDocument.model.drawerT, 16);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  assert.equal(next.panels.find((p) => p.layoutKind === 'sideL').w, 16);
  assert.equal(next.panels.find((p) => p.layoutKind === 'bottom').w, 600 - 32);
  assert.equal(next.sourceDocument.model.FT, 18);
  assert.equal(next.B, 8);
  assert.equal(next.sourceDocument.model.drawerBottomT, 8);
});
test('same SKU with renamed labels and prices packs together, different decor never does', () => {
  const s = state('base2'),
    rs = rows(s);
  const w = { ...catalog.woods[0], name: 'Renamed', price: 123, revision: 2 };
  const second = rs
    .filter((r) => r.materialId === 'MAT-0001')
    .map((r, i) => ({ ...r, code: 'other-' + i, material: 'MAT-0001 · Renamed', woodRef: w }));
  const all = [...rs, ...second],
    plan = nestOrder(all, settings(all));
  validateSheetPlan(plan, all, settings(all));
  assert.equal(
    new Set(plan.filter((s) => s.T === 18 && s.materialId === 'MAT-0001').map((s) => s.stockGroup))
      .size,
    1,
  );
  const bad = structuredClone(all);
  bad[0].woodRef.T = 8;
  assert.throws(() => validateOrderCuts(bad));
});
test('new orders capture current catalogue prices while previously captured orders retain their snapshots', () => {
  const s = state(),
    unit = { documentType: 'free', state: s },
    oldRows = rows(s),
    oldSnapshot = structuredClone(oldRows),
    updated = saveCatalogItem(catalog, 'wood', { ...catalog.woods[0], price: 200 }, 'MAT-0001'),
    fresh = catalogDocument(unit, updated),
    freshRows = rows(fresh.state);
  assert.equal(freshRows.find((r) => r.materialId === 'MAT-0001').woodRef.price, 200);
  assert.equal(s.materialSet.body.price, null);
  assert.deepEqual(oldRows, oldSnapshot);
  assert.equal(stockIdentity(catalog.woods[0]), stockIdentity(updated.woods[0]));
});
test('hardware bill matches rendered logical handles, hinge counts and pairs of slides with actual length', () => {
  const s = state(),
    bill = accessoryBill(s, s.panels);
  assert.equal(bill.find((r) => r.code === 'ACC-0001').quantity, 3);
  assert.equal(bill.find((r) => r.code === 'ACC-0004').quantity, 3);
  assert.equal(bill.find((r) => r.code === 'ACC-0004').unit, 'pair');
  assert.equal(bill.find((r) => r.code === 'ACC-0004').lengthMm, 530);
  assert.ok(bill.every((r) => r.total === null));
  const doors = state('base2'),
    b = accessoryBill(doors, doors.panels);
  const faces = doors.panels.filter((p) => p.meta?.role === 'face');
  assert.equal(
    b.find((r) => r.code === 'ACC-0003').quantity,
    faces.reduce((n, p) => n + (p.h > 1000 ? 3 : 2), 0),
  );
  const bad = structuredClone(s);
  bad.accessorySet.slide.lengthMm = 600;
  assert.throws(() => accessoryBill(bad, bad.panels), /أطول/);
  assert.ok(calculateFreeDesign(bad).issues.some((e) => e.includes('أطول')));
});
test('new material envelopes preserve snapshots; older envelopes remain readable', () => {
  const s = state(),
    saved = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 10, state: s }));
  assert.deepEqual(saved.materialSet, s.materialSet);
  const p = {
    name: 'Catalog',
    id: 'p',
    code: 'P001',
    units: [{ id: 'u', code: 'U01', name: 'A', data: { documentType: 'free', state: s } }],
    orders: [],
  };
  const [copy] = decodeProjectBackup(JSON.stringify({ projectVersion: 4, projects: [p] }), [p]);
  assert.deepEqual(copy.units[0].data.state.materialSet, s.materialSet);
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 11, projects: [p] })));
});

test('50 mm cabinet feet stay physical: real timber or ready hardware, never HPL 18', () => {
  const d = createTemplateDesign('base2');
  d.model.baseType = 'legs';
  d.model.baseHeight = 100;
  const raw = fromCabinetDocument(defaultBindCabinet(d, catalog)),
    ids = raw.panels.filter((p) => p.meta?.role === 'leg').map((p) => p.id);
  assert.equal(ids.length, 4);
  assert.ok(
    rows(raw)
      .filter((r) => ids.includes(r.id))
      .every((r) => r.T === 50 && !r.materialId && r.cut),
  );
  const c = saveCatalogItem(catalog, 'wood', {
      ...catalog.woods[0],
      T: 50,
      name: 'Solid timber 50',
    }),
    wood = c.woods.at(-1);
  const acc = saveCatalogItem(c, 'accessory', {
    ...catalog.accessories[0],
    kind: 'leg',
    lengthMm: 100,
    price: 30,
    name: 'Ready foot 100',
  }).accessories.at(-1);
  let s = raw;
  for (const id of ids) s = selectPieceAccessory(s, id, acc);
  assert.ok(
    rows(s)
      .filter((r) => ids.includes(r.id))
      .every((r) => !r.cut && r.T === 50 && !r.materialId),
  );
  const bill = accessoryBill(s, s.panels).find((r) => r.code === acc.code);
  assert.equal(bill.quantity, 4);
  assert.equal(bill.total, 120);
  assert.equal(accessoryBill({}, s.panels).find((r) => r.code === acc.code).quantity, 4);
  assert.deepEqual(calculateFreeDesign(s).issues, []);
  assert.equal(s.sourceDocument.partConfig.leg00.legRef.code, acc.code);
  const reopened = fromCabinetDocument(s.sourceDocument);
  assert.equal(
    accessoryBill(reopened, reopened.panels).find((r) => r.code === acc.code).quantity,
    4,
  );
  for (const id of ids) s = selectPieceWood(s, id, wood);
  assert.ok(
    rows(s)
      .filter((r) => ids.includes(r.id))
      .every((r) => r.cut && r.T === 50 && r.materialId === wood.code),
  );
  assert.ok(!accessoryBill(s, s.panels).some((r) => r.code === acc.code));
  assert.equal(s.sourceDocument.partConfig.leg00.woodRef.code, wood.code);
  assert.ok(!s.sourceDocument.partConfig.leg00.legRef);
  const fake = structuredClone(s.sourceDocument);
  fake.partConfig.left = { legRef: acc };
  assert.match(calculateDesign(fake).error, /إكسسوار/);
  assert.throws(() => selectPieceAccessory(raw, ids[0], { ...acc, lengthMm: 120 }), /ارتفاع/);
  assert.throws(() => selectPieceAccessory(raw, 'TP_left', acc), /لوح/);
});
test('captured accessory imports reject forged quantities, totals and untrusted numeric text', () => {
  const bill = accessoryBill(state(), state().panels);
  assert.doesNotThrow(() => validateAccessoryRows(bill));
  for (const patch of [
    { quantity: '<img>' },
    { quantity: 0 },
    { total: 10 },
    { price: 2 },
    { lengthMm: '<img>' },
    { unit: 'other' },
  ]) {
    const changed = structuredClone(bill);
    Object.assign(changed[0], patch);
    assert.throws(() => validateAccessoryRows(changed));
  }
});
test('catalogue material cannot use an unidentified or grain-free sheet for grained stock', () => {
  const rs = rows(state()),
    options = settings(rs),
    bad = { ...options, stock: options.stock.map((s) => ({ ...s, grain: 'free' })) };
  assert.throws(() => nestOrder(rs, bad));
  const missing = { ...options, stock: options.stock.map(({ materialId, ...s }) => s) };
  assert.throws(() => nestOrder(rs, missing));
});

test('valid grained stock remains usable when a cheaper invalid grain-free alternative exists', () => {
  const rs = rows(state()),
    opt = settings(rs),
    bad = opt.stock
      .filter((s) => s.grain !== 'free')
      .map((s) => ({ ...s, id: 'bad-' + s.id, grain: 'free', cost: 0 }));
  const options = { ...opt, stock: [...bad, ...opt.stock] },
    plan = nestOrder(rs, options);
  validateSheetPlan(plan, rs, options);
  assert.ok(plan.every((s) => !s.stockId.startsWith('bad-')));
});
