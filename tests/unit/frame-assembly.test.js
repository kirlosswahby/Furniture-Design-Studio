import { roomUnitGeometry, roomBounds } from '../../src/engine/room-geometry.js';
import { mirrorDesign } from '../../src/engine/mirror-design.js';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const legacyHashes = JSON.parse(
  readFileSync(new URL('../fixtures/frame-legacy1261.json', import.meta.url)),
);
import assert from 'node:assert/strict';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { templates } from '../../src/domain/templates.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
import {
  fromCabinetDocument,
  configureBody,
  createFreeCabinet,
  resizeFreeDesign,
  freeSpaces,
  addSpaceBoards,
  setBoardBinding,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { displayScene } from '../../src/rendering/free-scene.js';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import {
  unitBackupVersion,
  decodeUnitBackup,
  decodeFreeBackup,
  decodeLibraryBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
import {
  hasFrameAssembly,
  frameModes,
  capturedFrameAssembly,
} from '../../src/domain/frame-assembly.js';
import { roomBackupVersion } from '../../src/domain/room-appliances.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
const eps = (a, b) => assert(Math.abs(a - b) < 0.011, `${a} != ${b}`);
const flag = (top = 'cover', bottom = 'between') => ({ version: 1, top, bottom });
function sample(top = 'cover', bottom = 'between', back = 'groove', base = 'none') {
  const d = createTemplateDesign('baseShelves2');
  Object.assign(d.model, {
    W: 1000,
    H: 2200,
    D: 550,
    T: 18,
    B: 8,
    E: 1,
    hasTop: true,
    openTop: false,
    hasBack: 'yes',
    back,
    groove: 8,
    setback: 10,
    baseType: base,
    baseHeight: 100,
    frameAssembly: flag(top, bottom),
    interiorRearGap: 0,
  });
  return d;
}
function good(d) {
  const r = calculateDesign(d);
  assert.equal(r.error, '');
  return r;
}
function expectFrame(d, lt = 18, rt = 18, tt = 18, bt = 18) {
  const r = good(d),
    m = d.model,
    map = new Map(r.parts.map((p) => [p.id, p])),
    lo = m.hasLeft ? lt : 0,
    ro = m.hasRight ? rt : 0,
    to = m.hasTop ? tt : 0,
    bo = m.hasBottom ? bt : 0,
    base = m.baseType === 'integrated' ? m.baseHeight : 0,
    sy = m.frameAssembly.bottom === 'cover' ? base + bo : 0,
    st = m.H - (m.frameAssembly.top === 'cover' ? to : 0);
  for (const id of ['left', 'right'])
    if (map.has(id)) {
      const p = map.get(id);
      eps(p.y, sy);
      eps(p.h, st - sy);
      eps(p.w, id === 'left' ? lt : rt);
    }
  for (const [id, t, y] of [
    ['top', tt, m.H - to],
    ['bottom', bt, base],
  ])
    if (map.has(id)) {
      const p = map.get(id),
        cap = m.frameAssembly[id] === 'cover';
      eps(p.x, cap ? 0 : lo);
      eps(p.w, cap ? m.W : m.W - lo - ro);
      eps(p.h, t);
      eps(p.y, y);
    }
  if (map.has('back')) {
    const p = map.get('back');
    if (m.back === 'groove') {
      eps(p.x, lo - m.groove);
      eps(p.y, base + bo - m.groove);
      eps(p.w, m.W - lo - ro + 2 * m.groove);
      eps(p.h, m.H - to - base - bo + 2 * m.groove);
    } else {
      eps(p.w, m.W);
      eps(p.h, m.H - base);
    }
  }
  for (const p of r.parts) {
    const c = r.cuts.find((q) => q.id === p.id);
    assert(c);
    const e = c.edges;
    eps(c.cut[0], c.final[0] - m.E * (+e.top + +e.bottom));
    eps(c.cut[1], c.final[1] - m.E * (+e.left + +e.right));
  }
  return r;
}
for (const top of ['between', 'cover'])
  for (const bottom of ['between', 'cover'])
    for (const back of ['overlay', 'groove'])
      for (const base of ['none', 'plinth', 'integrated', 'legs']) {
        test(`independent frame ${top}/${bottom}, ${back}, ${base}: real support planes, raw cuts and source/workspace identity`, () => {
          const d = sample(top, bottom, back, base);
          if (base === 'integrated' && bottom === 'cover') {
            assert.match(calculateDesign(d).error, /وزرة/);
            return;
          }
          const r = expectFrame(d),
            s = fromCabinetDocument(d),
            f = calculateFreeDesign(s);
          assert.deepEqual(f.issues, []);
          assert.deepEqual(f.collisions, []);
          for (const p of r.parts) {
            const q = f.parts.find((q) => q.id === 'TP_' + p.id);
            assert(q);
            for (const k of ['x', 'y', 'z', 'w', 'h', 'd']) eps(q[k], p[k]);
          }
          const rows = collectWorkspaceCuts(
            { code: 'P001' },
            { code: 'U01', name: 'synthetic', data: { documentType: 'free', state: s } },
          );
          for (const c of r.cuts) {
            const q = rows.find((q) => q.id === 'TP_' + c.id);
            assert.deepEqual([q.L, q.W, q.T], c.cut);
            assert.deepEqual(q.edges, c.edges);
          }
        });
      }
test('approved numerical wardrobe example: top1000, sides2182, bottom964; cap edge deduction once', () => {
  const r = expectFrame(sample()),
    p = (id) => r.parts.find((p) => p.id === id),
    c = (id) => r.cuts.find((p) => p.id === id);
  assert.equal(p('top').w, 1000);
  assert.equal(p('left').h, 2182);
  assert.equal(p('bottom').w, 964);
  assert.deepEqual(c('top').final, [1000, 550, 18]);
  assert.deepEqual(c('top').cut, [998, 548, 18]);
  assert.equal(c('left').edges.bottom, false); // high Y end covered by cap
  assert.equal(c('bottom').edges.top, false); // X ends meet sides
});
test('individual frame thickness drives actual clear openings, back, drawers and inset fronts', () => {
  const d = sample();
  d.partConfig = {
    left: { thickness: 22 },
    right: { thickness: 16 },
    top: { thickness: 25 },
    bottom: { thickness: 20 },
  };
  Object.assign(d.model, { bays: 1, bayExact: '', ratios: '', mount: 'inset', shelves: 0 });
  d.bayModes = ['drawer'];
  d.bayShelves = [0];
  d.bayDrawers = [3];
  d.bayTiers = [
    [{ height: null, columns: [{ mode: 'drawer', drawers: 3, shelves: 0, heights: '' }] }],
  ];
  const r = expectFrame(d, 22, 16, 25, 20),
    fronts = r.parts.filter((p) => p.kind === 'face');
  assert.equal(fronts.length, 3);
  fronts.forEach((p) => {
    eps(p.x, 24);
    eps(p.w, 958);
  });
  eps(Math.min(...fronts.map((p) => p.y)), 22);
  eps(Math.max(...fronts.map((p) => p.y + p.h)), 2173);
  const s = fromCabinetDocument(d),
    f = calculateFreeDesign(s);
  assert.deepEqual(f.collisions, []);
  assert.deepEqual(f.issues, []);
});
for (const panel of ['hasTop', 'hasBottom', 'hasLeft', 'hasRight'])
  for (const top of ['between', 'cover'])
    for (const bottom of ['between', 'cover'])
      test(`absent ${panel} with ${top}/${bottom} preserves intent and open dimensions`, () => {
        const d = sample(top, bottom, 'overlay');
        d.model[panel] = false;
        expectFrame(d);
      });
test('continuous rails obey independent top joint and grooved back, no divider/rail collision', () => {
  for (const top of ['between', 'cover']) {
    const d = sample(top);
    d.model.openTop = true;
    const r = good(d),
      s = fromCabinetDocument(d);
    assert.deepEqual(calculateFreeDesign(s).collisions, []);
    for (const id of ['frontRail', 'rearRail']) {
      const p = r.parts.find((p) => p.id === id);
      eps(p.w, top === 'cover' ? 1000 : 964);
      eps(p.y, 2182);
    }
    const scene = displayScene(s, (p) => p, { hardware: true });
    assert(scene.some((p) => p.owner?.id === 'TP_rearRail'));
  }
});
test('manual band overrides, saved geometry, IDs and fixed board constraints survive joint changes', () => {
  const d = sample('between');
  d.overrides = { top: { sides: { top: false, bottom: true, left: false, right: true } } };
  const before = JSON.stringify(d),
    s = fromCabinetDocument(d),
    next = configureBody(s, { frameAssembly: flag() });
  assert.equal(JSON.stringify(d), before);
  assert.equal(next.sourceDocument.model.frameAssembly.top, 'cover');
  const r = calculateFreeDesign(next),
    cut = r.parts.find((c) => c.id === 'TP_top');
  assert.deepEqual(cut.edges, d.overrides.top.sides);
  assert.equal(r.parts.find((p) => p.id === 'TP_top').w, 1000);
  let fixed = setBoardBinding(s, 'TP_left', 'fixed');
  fixed = configureBody(fixed, { frameAssembly: flag() });
  assert(
    calculateFreeDesign(fixed).collisions.length > 0,
    'explicit fixed side is not silently shortened',
  );
  const saved = JSON.parse(JSON.stringify(next));
  assert.deepEqual(calculateFreeDesign(saved).cuts, r.cuts);
  assert.deepEqual(calculateFreeDesign(resizeFreeDesign(next, { W: 1100 })).issues, []);
});
test('free body: independent assembly, leaf additions and explicit legacy defaults restore intent', () => {
  let s = configureBody(createFreeCabinet(), { frameAssembly: flag(), baseType: 'none' });
  assert.equal(s.panels.find((p) => p.id === 'BD_top').w, s.W);
  s = addSpaceBoards(s, freeSpaces(s)[0].id, 'shelf', 1);
  const r = calculateFreeDesign(s);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  s = configureBody(s, { assembly: 'sides' });
  assert(!hasFrameAssembly(s));
  assert.equal(s.panels.find((p) => p.id === 'BD_top').w, s.W - 2 * s.T);
});
test('frame validation rejects unsupported modes, versions, too-deep grooves, conflicting rails and desk opt-in', () => {
  for (const f of [null, {}, flag('bad'), { ...flag(), version: 2 }, { ...flag(), extra: 1 }]) {
    const d = sample();
    d.model.frameAssembly = f;
    assert(calculateDesign(d).error);
  }
  const d = sample();
  d.partConfig = { top: { thickness: 6 } };
  assert.match(calculateDesign(d).error, /مفحار/);
  d.model.openTop = true;
  d.partConfig = { frontRail: { thickness: 20 }, rearRail: { thickness: 18 } };
  assert.match(calculateDesign(d).error, /شريحتا/);
  const desk = createTemplateDesign('studyDeskDrawBoth');
  desk.model.frameAssembly = flag();
  assert.match(calculateDesign(desk).error, /المكتب/);
});
test('versioned unit/free/library/project backups protect frame semantics and captured orders; exact roundtrip', () => {
  const d = sample(),
    s = fromCabinetDocument(d),
    item = { id: 'synthetic', name: 'test', data: d },
    project = {
      id: 'P',
      code: 'P001',
      name: 'test',
      units: [{ ...item, code: 'U01', revision: 1 }],
      orders: [],
    };
  assert.equal(unitBackupVersion([item]), 16);
  assert.equal(roomBackupVersion([project]), 17);
  const units = decodeUnitBackup(JSON.stringify({ version: 16, items: [item] }));
  assert.deepEqual(units, [item]);
  const free = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 19, state: s }));
  assert.deepEqual(free, s);
  const lib = decodeLibraryBackup(
    JSON.stringify({
      libraryVersion: 12,
      templates: [item],
      freeDesigns: [{ id: 'F', name: 'free', state: s }],
    }),
  );
  assert.deepEqual(lib[0], item);
  assert.deepEqual(lib[1].state, s);
  const imported = decodeProjectBackup(JSON.stringify({ projectVersion: 17, projects: [project] }));
  assert.deepEqual(imported[0].units[0].data, d);
  const rows = collectWorkspaceCuts(project, {
    ...project.units[0],
    data: { documentType: 'free', state: s },
  });
  assert(rows.length > 0);
  for (const [fn, payload] of [
    [decodeUnitBackup, { version: 15, items: [item] }],
    [decodeFreeBackup, { freeDesignerVersion: 18, state: s }],
    [decodeLibraryBackup, { libraryVersion: 11, templates: [item] }],
    [decodeProjectBackup, { projectVersion: 16, projects: [project] }],
  ])
    assert.throws(() => fn(JSON.stringify(payload)), /التركيب/);
  assert.deepEqual(capturedFrameAssembly(d), { frameAssembly: flag() });
  assert(hasFrameAssembly([{ orders: [{ units: [capturedFrameAssembly(d)] }] }]));
});
test('real preflight → cuts → stock → guillotine plan, independent geometry proof, room transform does not change cuts', () => {
  const d = createCatalogTemplate('drawer3');
  Object.assign(d.model, { frameAssembly: flag(), openTop: false, baseType: 'none' });
  const project = {
    id: 'P',
    code: 'P001',
    name: 'frame',
    units: [{ id: 'U', code: 'U01', name: 'drawers', revision: 1, data: d }],
    orders: [],
  };
  const p = prepareManufacturing(project, project.units, initialCatalog());
  assert(p.ok, JSON.stringify(p.report));
  const settings = {
    stock: stockFromParts(p.rows),
    sheetL: 2440,
    sheetW: 1220,
    kerf: 3,
    trim: 5,
    quality: 'fast',
    mode: 'workshop',
    engineVersion: 2,
  };
  const plan = runNesting(p.rows, settings);
  validateSheetPlan(plan.layouts, p.rows, settings);
  independent(plan.layouts, p.rows, settings);
  const s = fromCabinetDocument(d),
    before = calculateFreeDesign(s).cuts;
  displayScene(s, (p) => ({ ...p, x: p.x + 3000, z: p.z + 1500 }), { hardware: true });
  assert.deepEqual(calculateFreeDesign(s).cuts, before);
});
for (const [, id] of templates)
  test('unselected legacy factory retains exact parts, edges and cuts: ' + id, async () => {
    const d = createTemplateDesign(id),
      before = JSON.stringify(d);
    assert.equal(
      createHash('sha256')
        .update(JSON.stringify(calculateDesign(d)))
        .digest('hex'),
      legacyHashes[id],
    );
    assert.equal(JSON.stringify(d), before);
    assert(!hasFrameAssembly(d));
    assert.deepEqual(frameModes(d.model).top, d.model.assembly === 'top' ? 'cover' : 'between');
  });
for (const [, id] of templates.filter(([, id]) => !id.startsWith('studyDesk'))) {
  for (const top of ['between', 'cover'])
    for (const bottom of ['between', 'cover'])
      test('template joint integration: ' + id + ' ' + top + '/' + bottom, () => {
        const d = createTemplateDesign(id);
        d.model.frameAssembly = flag(top, bottom);
        const r = calculateDesign(d);
        if (d.model.baseType === 'integrated' && bottom === 'cover') {
          assert.match(r.error, /وزرة/);
          return;
        }
        assert.equal(r.error, '');
        const s = fromCabinetDocument(d),
          f = calculateFreeDesign(s);
        assert.deepEqual(f.issues, []);
        assert.deepEqual(f.collisions, []);
        assert.equal(f.parts.length, r.parts.length);
      });
}
for (const mount of ['inset', 'overlay'])
  for (const method of ['inside', 'under', 'groove'])
    test(
      'drawer construction ' +
        method +
        ' with ' +
        mount +
        ' and mixed joint respects cut/cell clearances',
      () => {
        const d = createCatalogTemplate('drawer3');
        Object.assign(d.model, {
          frameAssembly: flag(),
          openTop: false,
          baseType: 'none',
          mount,
          drawerBottomMode: method,
          drawerBottomGroove: 8,
        });
        const project = { code: 'P001' },
          unit = { id: 'U', code: 'U01', name: 'drawer sample', revision: 1, data: d };
        const r = prepareManufacturing(project, [unit], initialCatalog());
        assert(r.ok, JSON.stringify(r.report));
        const s = fromCabinetDocument(d),
          f = calculateFreeDesign(s);
        assert.deepEqual(f.issues, []);
        assert.deepEqual(f.collisions, []);
        const boxes = f.parts.filter((p) => p.meta?.role === 'drawerbox');
        assert(boxes.length > 0);
      },
    );
test('24 decimal legacy inputs retain exact prior result including intermediate precision', () => {
  const cases = JSON.parse(
    readFileSync(new URL('../fixtures/frame-decimals1261.json', import.meta.url)),
  );
  for (const c of cases) {
    const d = createTemplateDesign(c.id);
    Object.assign(d.model, c.model);
    assert.equal(
      createHash('sha256')
        .update(JSON.stringify(calculateDesign(d)))
        .digest('hex'),
      c.hash,
    );
  }
});

test('room transforms and mirror use real independently assembled parts without altering manufactured dimensions', () => {
  const d = sample(),
    s = fromCabinetDocument(d),
    snapshot = JSON.stringify(s),
    geometry = roomUnitGeometry({ documentType: 'free', state: s });
  const a = roomBounds(geometry.parts, { x: 0, y: 0, z: 0, rotation: 0 }, geometry.minY),
    b = roomBounds(geometry.parts, { x: 3000, y: 250, z: 1500, rotation: 90 }, geometry.minY);
  eps(a.maxX - a.minX, 1000);
  eps(a.maxY - a.minY, 2200);
  eps(b.maxX - b.minX, a.maxZ - a.minZ);
  eps(b.maxZ - b.minZ, 1000);
  eps(b.maxY - b.minY, 2200);
  assert.equal(JSON.stringify(s), snapshot);
  const mirrored = mirrorDesign(s),
    r = calculateFreeDesign(mirrored);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  assert.deepEqual(mirrored.sourceDocument.model.frameAssembly, flag());
  assert.deepEqual(
    r.cuts.map((c) => c.cut).sort(),
    calculateFreeDesign(s)
      .cuts.map((c) => c.cut)
      .sort(),
  );
});
test('dimension locks resize against individual support thicknesses and retain independent assembly', async () => {
  const { setCellDimension } = await import('../../src/engine/free-layout.js');
  const d = sample();
  d.partConfig = {
    left: { thickness: 22 },
    right: { thickness: 16 },
    top: { thickness: 25 },
    bottom: { thickness: 20 },
  };
  let s = fromCabinetDocument(d),
    a = freeSpaces(s)[0];
  s = setCellDimension(s, a.id, 'W', a.w);
  s = resizeFreeDesign(s, { W: 1100, H: 2400 });
  const r = calculateFreeDesign(s);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  eps(freeSpaces(s).find((q) => q.id === a.id).w, a.w);
  assert.equal(s.panels.find((p) => p.id === 'TP_top').w, 1100);
  assert.equal(s.panels.find((p) => p.id === 'TP_left').h, 2375);
});
test('unsupported future envelopes and stripped joint metadata never silently change assembly', () => {
  const d = sample(),
    s = fromCabinetDocument(d),
    item = { id: 'U', name: 'sample', data: d };
  for (const [read, payload] of [
    [decodeUnitBackup, { version: 17, items: [item] }],
    [decodeLibraryBackup, { libraryVersion: 13, templates: [item] }],
    [decodeFreeBackup, { freeDesignerVersion: 20, state: s }],
    [decodeProjectBackup, { projectVersion: 18, projects: [] }],
  ])
    assert.throws(() => read(JSON.stringify(payload)));
  const before = JSON.stringify(s);
  assert.throws(() =>
    configureBody(s, { frameAssembly: { version: 2, top: 'cover', bottom: 'between' } }),
  );
  assert.equal(JSON.stringify(s), before);
});
