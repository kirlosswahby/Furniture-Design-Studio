import test from 'node:test';
import assert from 'node:assert/strict';
import { templates } from '../../src/domain/templates.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import {
  initialCatalog,
  saveCatalogItem,
  stockFromParts,
} from '../../src/domain/material-catalog.js';
import { validateMachining, validateMounting } from '../../src/domain/machining.js';
import { allocateDrawerHeights } from '../../src/engine/drawer-allocation.js';
import { drawerCapacity } from '../../src/engine/drawer-capacity.js';
import { defaultBindCabinet, bindFreeMaterials } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  freeSpaces,
  freeRegions,
  configureCell,
  setPartSettings,
  addCellShelves,
} from '../../src/engine/free-layout.js';
import { cellConfigurations } from '../../src/engine/cell-configuration.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { calculateDesign, collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { reviewDesign, clearances, assemblySteps } from '../../src/engine/workshop.js';
import { displayScene } from '../../src/rendering/free-scene.js';
import { elevation, drillDiagram } from '../../src/rendering/workshop-drawings.js';
import { accessoryBill } from '../../src/engine/accessories.js';
import { validateOrderCuts, nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
import { decodeFreeBackup, decodeProjectBackup } from '../../src/storage/backups.js';
const catalog = initialCatalog(),
  state = (id = 'studyDeskDrawBoth') =>
    fromCabinetDocument(defaultBindCabinet(createTemplateDesign(id), catalog));
const rows = (s) =>
  collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'Synthetic', data: { documentType: 'free', state: s } },
  );
const faceHeights = (s, side) =>
  s.panels
    .filter((p) => p.id.startsWith('TP_deskPed' + (side === 'left' ? 'L' : 'R') + 'DrawerFace'))
    .map((p) => p.h);
for (const t of templates.filter((t) => t[1].startsWith('studyDesk')))
  test('desk support-defined areas and safe seat: ' + t[1], () => {
    const s = state(t[1]),
      areas = freeSpaces(s),
      banks = areas.filter((a) => a.deskSide),
      seat = areas.find((a) => a.seating);
    assert.ok(seat);
    assert.equal(
      new Set(banks.map((a) => a.deskSide)).size,
      s.panels.filter((p) => /Ped[LR]Bottom$/.test(p.id)).length,
    );
    assert.ok(areas.every((a) => a.w > 0 && a.h > 0));
    assert.equal(new Set(areas.map((a) => a.id)).size, areas.length);
    const r = calculateFreeDesign(s);
    assert.deepEqual(r.issues, []);
    assert.deepEqual(r.collisions, []);
    assert.throws(() => configureCell(s, seat.id, { mode: 'drawer', drawers: 2 }), /الجلوس/);
    for (const bank of banks)
      assert.equal(
        cellConfigurations(s, bank.id)[0].mode,
        s.sourceDocument.model.deskCells[bank.deskSide].mode,
      );
  });
test('one bank changes width/heights while opposite parts and seating stay valid', () => {
  const s = state(),
    before = structuredClone(s),
    left = freeSpaces(s).find((a) => a.deskSide === 'left');
  assert.equal(left.w, 344);
  assert.equal(cellConfigurations(s, left.id)[0].drawers, 3);
  const next = configureCell(s, left.id, {
    mode: 'drawer',
    width: 420,
    drawers: 2,
    heights: '150,0',
  });
  assert.deepEqual(
    next.panels.filter((p) => p.id.startsWith('TP_deskPedR')),
    s.panels.filter((p) => p.id.startsWith('TP_deskPedR')),
  );
  assert.deepEqual(faceHeights(next, 'left'), [150, 477]);
  assert.equal(freeSpaces(next).find((a) => a.seating).w, 700);
  assert.deepEqual(s, before);
  assert.deepEqual(calculateFreeDesign(next).collisions, []);
  assert.equal(freeRegions(next).filter((r) => r.deskSide).length, 2);
  const round = validateFreeData(
    decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 12, state: next })),
  );
  assert.deepEqual(rows(round), rows(next));
});
test('bank drawer depth and slide clearance are independent and invalid seating widths are rejected', () => {
  const s = state(),
    left = freeSpaces(s).find((a) => a.deskSide === 'left'),
    r = s.panels.filter((p) => p.id.startsWith('TP_deskPedR'));
  const next = configureCell(s, left.id, { mode: 'drawer', depth: 450, slide: 10, rear: 40 });
  assert.deepEqual(
    next.panels.filter((p) => p.id.startsWith('TP_deskPedR')),
    r,
  );
  assert.ok(
    next.panels
      .filter((p) => p.id.startsWith('TP_deskPedL') && p.meta?.orient === 'drawerSide')
      .every((p) => p.d === 450),
  );
  const narrow = structuredClone(s);
  narrow.sourceDocument.model.W = 1200;
  narrow.W = 1200;
  assert.throws(() => configureCell(narrow, left.id, { width: 550 }), /مساحة الجلوس/);
});
test('open shelf banks remain independently editable when they acquire nested leaves', () => {
  const s = state('studyDeskWide'),
    left = freeRegions(s).find((a) => a.deskSide === 'left');
  const next = configureCell(s, left.id, { mode: 'drawer', drawers: 2, heights: '' });
  assert.equal(faceHeights(next, 'left').length, 2);
  assert.ok(
    next.panels.filter((p) => p.id.startsWith('TP_deskPedR') && p.meta.role === 'shelf').length > 0,
  );
});
for (const [raw, count, available, expected] of [
  ['200,0', 2, 620, [200, 420]],
  ['0,150,150', 3, 624, [324, 150, 150]],
  ['', 3, 624, [208, 208, 208]],
  ['150', 3, 624, [150, 237, 237]],
  ['0,0', 2, 625, [312.5, 312.5]],
])
  test('automatic drawer balance ' + JSON.stringify(raw), () =>
    assert.deepEqual(allocateDrawerHeights(raw, count, available).heights, expected),
  );
for (const raw of ['800,0', '-1,0', '100,100,100', '1,2,3,4', 'NaN,0'])
  test('invalid drawer allocation is explicit ' + raw, () =>
    assert.throws(() => allocateDrawerHeights(raw, 3, 624)),
  );
test('capacity comes from generated front geometry for desks and ordinary units', () => {
  const s = state(),
    a = freeSpaces(s).find((a) => a.deskSide === 'left'),
    cfg = cellConfigurations(s, a.id)[0];
  assert.equal(drawerCapacity(s, a.id, cfg), 624);
  const ordinary = state('drawer3'),
    area = freeRegions(ordinary)[0],
    c = cellConfigurations(ordinary, area.id)[0];
  assert.ok(drawerCapacity(ordinary, area.id, c) > 0);
});
const hinge = {
  version: 1,
  reference: 'Synthetic fixture only',
  cupDiameter: 35,
  cupDepth: 12,
  cupCenterFromEdge: 37,
  hingeEndOffset: 100,
  mount: 'any',
};
const bar = {
  version: 1,
  reference: 'Synthetic fixture only',
  holePitch: 64,
  holeDiameter: 5,
  holeDepth: 18,
};
const slide = {
  version: 1,
  reference: 'Synthetic fixture only',
  sideClearance: 10,
  rearClearance: 40,
};
const accessory = (kind, mounting) => ({
  ...catalog.accessories.find((a) => a.kind === kind),
  mounting,
});
test('hardware profiles require all explicit physical dimensions and an identified reference', () => {
  for (const [kind, m] of [
    ['hinge', hinge],
    ['bar', bar],
    ['slide', slide],
  ])
    assert.doesNotThrow(() => validateMounting(m, kind));
  assert.throws(() => validateMounting({ ...hinge, reference: '' }, 'hinge'));
  assert.throws(() => validateMounting({ ...hinge, cupDepth: -1 }, 'hinge'));
  assert.throws(() => validateMounting(slide, 'leg'));
  const c = saveCatalogItem(catalog, 'accessory', {
    ...accessory('hinge', hinge),
    name: 'Synthetic hinge',
  });
  assert.equal(c.version, 2);
  assert.equal(c.accessories.at(-1).code, 'ACC-0005');
  assert.throws(() =>
    saveCatalogItem(
      c,
      'accessory',
      { ...c.accessories.at(-1), mounting: { ...hinge, cupDepth: 13 } },
      'ACC-0005',
    ),
  );
});
test('hinge cups, bar drilling and rendered hardware centers share geometry and cut datum', () => {
  const s = state('base2'),
    next = bindFreeMaterials(s, s.materialSet, {
      ...s.accessorySet,
      hinge: accessory('hinge', hinge),
      bar: accessory('bar', bar),
    }),
    r = reviewDesign(next),
    rs = rows(next),
    mesh = displayScene(next, (p) => p);
  assert.ok(!r.issues.some((i) => i.severity === 'error'));
  assert.equal(r.machining.length, 8);
  for (const p of r.parts.filter((p) => p.meta.role === 'face')) {
    const ops = r.machining.filter((o) => o.partId === p.id),
      cups = mesh.filter((q) => q.owner?.id === p.id && q.hardware === 'hinge-cup');
    assert.equal(cups.length, 2);
    const holes = ops.filter((o) => o.id.startsWith('hinge-cup'));
    for (const o of holes)
      assert.ok(
        cups.some(
          (q) =>
            Math.abs(q.x + q.w / 2 - p.x - o.v) < 0.01 &&
            Math.abs(q.y + q.h / 2 - p.y - o.u) < 0.01,
        ),
      );
    assert.equal(holes[0].depth, 12);
    assert.equal(holes[0].u, 100);
    assert.equal(holes[0].cutU, 99);
  }
  validateOrderCuts(rs);
  const options = { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10, stock: stockFromParts(rs) },
    plan = nestOrder(rs, options);
  validateSheetPlan(plan, rs, options);
  const tampered = structuredClone(rs);
  tampered.find((p) => p.machining).machining[0].cutU += 1;
  assert.throws(() => validateOrderCuts(tampered));
  const sourceRows = collectProjectUnitCuts(
    { code: 'P001' },
    { code: 'U01', name: 'Native', data: next.sourceDocument },
  );
  validateOrderCuts(sourceRows);
  assert.equal(sourceRows.flatMap((p) => p.machining || []).length, 8);
});
test('bank configuration reports its own inset mounting and preserves the other bank', () => {
  const s = state(),
    left = freeSpaces(s).find((a) => a.deskSide === 'left');
  const next = configureCell(s, left.id, { mount: 'inset' });
  assert.equal(cellConfigurations(next, left.id)[0].mount, 'inset');
  assert.equal(next.sourceDocument.model.mount, s.sourceDocument.model.mount);
  assert.deepEqual(
    next.sourceDocument.model.deskCells.right,
    s.sourceDocument.model.deskCells.right,
  );
});
test('automatic and manual drill codes cannot collide', () => {
  const s = state('base2'),
    next = bindFreeMaterials(s, s.materialSet, {
      ...s.accessorySet,
      hinge: accessory('hinge', hinge),
    }),
    p = next.panels.find((p) => p.meta.role === 'face');
  const bad = setPartSettings(next, p.id, {
    machining: [
      {
        id: 'hinge-cup-0',
        kind: 'drill',
        side: 'front',
        u: 300,
        v: 100,
        diameter: 5,
        depth: 8,
        note: '',
      },
    ],
  });
  assert.ok(reviewDesign(bad).issues.some((i) => i.message.includes('كود ثقب مكرر')));
  assert.throws(() => rows(bad));
});
test('slide profile recalculates actual boxes and rejects later mismatched clearances', () => {
  const s = state('drawer3'),
    next = bindFreeMaterials(s, s.materialSet, {
      ...s.accessorySet,
      slide: accessory('slide', slide),
    });
  assert.equal(next.sourceDocument.model.slideClearance, 10);
  assert.equal(next.sourceDocument.model.drawerRearClearance, 40);
  assert.deepEqual(calculateFreeDesign(next).issues, []);
  const bad = structuredClone(next);
  bad.sourceDocument.model.slideClearance = 12.5;
  assert.throws(() => calculateFreeDesign(bad), /مواصفات المجرى/);
});
test('deep or outside drilling is rejected and valid manual joints propagate to BOM and imports', () => {
  const s = state('base2'),
    p = s.panels.find((p) => p.layoutKind === 'sideL'),
    partner = s.panels.find((p) => p.layoutKind === 'bottom'),
    op = {
      id: 'M1',
      kind: 'drill',
      u: 100,
      v: 100,
      diameter: 5,
      depth: 8,
      side: 'back',
      note: 'Synthetic',
    },
    ref = {
      ...catalog.accessories[0],
      kind: 'other',
      name: 'Synthetic connector',
      code: 'ACC-0005',
      price: 2,
    };
  const next = setPartSettings(s, p.id, {
      machining: [op],
      joint: {
        type: 'dowel',
        partnerId: partner.id,
        note: 'Fixture',
        quantity: 4,
        accessoryRef: ref,
      },
    }),
    r = rows(next);
  validateOrderCuts(r);
  assert.equal(accessoryBill(next, next.panels).find((a) => a.code === ref.code).total, 8);
  assert.equal(r.find((q) => q.id === p.id).machining[0].u, 100);
  for (const patch of [{ depth: 19 }, { u: 0 }, { v: 9999 }]) {
    const bad = setPartSettings(s, p.id, { machining: [{ ...op, ...patch }] });
    assert.ok(reviewDesign(bad).issues.some((i) => i.severity === 'error'));
    assert.throws(() => rows(bad));
  }
  const project = {
    id: 'p',
    code: 'P001',
    name: 'Synthetic',
    units: [{ id: 'u', code: 'U01', name: 'A', data: { documentType: 'free', state: next } }],
    orders: [],
  };
  assert.deepEqual(
    rows(
      decodeProjectBackup(JSON.stringify({ projectVersion: 6, projects: [project] }))[0].units[0]
        .data.state,
    ),
    r,
  );
  assert.throws(() => validateMachining([{ ...op, u: NaN }]));
  assert.throws(() => validateMachining([op, op]));
});
test('dimension drawings, clearances and assembly cover parts without mutating design', () => {
  const s = state('baseShelves2'),
    before = structuredClone(s),
    r = reviewDesign(s),
    p = s.panels.find((p) => p.meta.role === 'shelf');
  const c = clearances(r.parts, p);
  assert.ok(c['رأسي'].before >= 0);
  assert.ok(elevation(r.parts, 'front', p.id).includes('data-drawing-part'));
  assert.ok(drillDiagram(p, [500, 400, 18], []).includes('L=500'));
  const ids = assemblySteps(r.parts).flatMap((s) => s.partIds);
  assert.equal(ids.length, r.parts.length);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(s, before);
});
