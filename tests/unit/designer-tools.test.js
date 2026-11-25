import test from 'node:test';
import assert from 'node:assert/strict';
import { templates } from '../../src/domain/templates.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  createFreeCabinet,
  addSpaceBoards,
  freeSpaces,
  freeRegions,
  setCellDimension,
  clearCellLocks,
  resizeFreeDesign,
  configureCell,
  configureBack,
  setPartSettings,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import {
  captureComponent,
  applyComponent,
  setInternalDrawers,
  setGrainGroup,
} from '../../src/engine/design-components.js';
import { mirrorDesign } from '../../src/engine/mirror-design.js';
import { measureSurfaces, changeMeasuredDistance } from '../../src/engine/design-measurements.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { addInstallationPiece } from '../../src/application/installation-pieces.js';
import {
  createProjectRoom,
  addRoomUnit,
  setRoomPose,
  resizeRoomUnit,
} from '../../src/application/room-workspace.js';
import { roomUnitGeometry } from '../../src/engine/room-geometry.js';
import { accessoryBill } from '../../src/engine/accessories.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
import {
  decodeFreeBackup,
  decodeLibraryBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
const catalog = initialCatalog(),
  baseProject = { id: 'p', code: 'P001', name: 'Synthetic', units: [], orders: [] };
const make = (id = 'base2') =>
  fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), catalog));
const doc = (s) => ({ documentType: 'free', state: s });
const unit = (s) => ({ id: 'u', code: 'U01', name: 'Unit', revision: 1, data: doc(s) });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} != ${b}`);
for (const type of ['source', 'free'])
  test('locked 600mm clear opening survives resizing and JSON ' + type, () => {
    const d = createCatalogTemplate('base2');
    d.model.W = 1800;
    let s =
      type === 'source'
        ? fromCabinetDocument(d)
        : addSpaceBoards(createFreeCabinet({ W: 1800, H: 1000, D: 600 }), null, 'divider', 2);
    const before = structuredClone(s),
      id = freeSpaces(s)[0].id;
    s = setCellDimension(s, id, 'W', 600);
    close(freeSpaces(s)[0].w, 600);
    for (const W of [2100, 1900, 2400]) {
      s = resizeFreeDesign(s, { W });
      close(freeSpaces(s)[0].w, 600);
      assert.equal(calculateFreeDesign(s).collisions.length, 0);
    }
    const r = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 15, state: s }));
    close(freeSpaces(r)[0].w, 600);
    assert.deepEqual(before, type === 'source' ? fromCabinetDocument(d) : before);
    const unlocked = clearCellLocks(s, id);
    assert.equal(unlocked.designerTools.locks.length, 0);
    assert.throws(() => resizeFreeDesign(s, { W: 500 }));
  });
test('height lock retains a clear shelf opening; conflicting full-body locks reject without mutation', () => {
  let s = addSpaceBoards(createFreeCabinet({ W: 900, H: 1200, D: 600 }), null, 'shelf', 2),
    id = freeSpaces(s)[0].id;
  s = setCellDimension(s, id, 'H', 300);
  s = resizeFreeDesign(s, { H: 1500 });
  close(freeSpaces(s)[0].h, 300);
  const full = make('base1'),
    a = freeSpaces(full)[0];
  const locked = setCellDimension(full, a.id, 'W', a.w),
    before = structuredClone(locked);
  assert.throws(() => resizeFreeDesign(locked, { W: locked.W + 100 }));
  assert.deepEqual(locked, before);
});
test('all unlocked source bays share added width and source shelf locks retain height', () => {
  const d = defaultBindCabinet(createCatalogTemplate('base3'), catalog);
  d.model.W = 1800;
  let s = fromCabinetDocument(d);
  s = setCellDimension(s, freeSpaces(s)[0].id, 'W', 400);
  s = resizeFreeDesign(s, { W: 2100 });
  assert.deepEqual(
    freeSpaces(s).map((c) => Math.round(c.w)),
    [400, 814, 814],
  );
  s = make('bookcase');
  s = setCellDimension(s, freeSpaces(s)[0].id, 'H', 200);
  const before = freeSpaces(s)
    .slice(0, 5)
    .map((c) => c.h);
  s = resizeFreeDesign(s, { H: 2100 });
  const after = freeSpaces(s)
    .slice(0, 5)
    .map((c) => c.h);
  close(after[0], 200);
  assert.ok(after.slice(1).every((v, i) => v > before[i + 1]));
  assert.ok(!Object.hasOwn(s, '_solvingLocks') && !Object.hasOwn(s, '_lockPrevious'));
});
test('component retains internal-drawer settings with independent generated identities', () => {
  let s = make('base1');
  s = setInternalDrawers(s, freeRegions(s)[0].id, {
    count: 2,
    left: 25,
    right: 0,
    recess: 3,
    slide: 12.5,
    rear: 30,
    topOffset: 30,
    bottomOffset: 30,
    heights: '',
  });
  const c = captureComponent(s, freeRegions(s)[0].id, 'Internal pair'),
    target = createFreeCabinet({ W: 900, H: 1200, D: 600 }),
    out = applyComponent(target, freeSpaces(target)[0].id, c);
  assert.equal(out.designerTools.innerDrawers.length, 1);
  assert.equal(out.panels.filter((p) => p.meta?.innerDrawer).length, 10);
  assert.notEqual(out.designerTools.innerDrawers[0].space, s.designerTools.innerDrawers[0].space);
  assert.equal(calculateFreeDesign(out).collisions.length, 0);
});
test('blind access cannot accept a drawer wider than its actual door opening', () => {
  const s = make('blindBaseLeft');
  assert.throws(
    () =>
      setInternalDrawers(
        s,
        freeRegions(s).find((a) => a.sourceFaces?.includes('TP_blindDoor')).id,
        {
          count: 1,
          left: 25,
          right: 0,
          recess: 3,
          slide: 12.5,
          rear: 30,
          topOffset: 30,
          bottomOffset: 30,
          heights: '',
        },
      ),
    /فتحة الوصول/,
  );
});
test('oversized matching strip reports group instead of silently splitting members over sheets', () => {
  const rows = [0, 1].map((i) => ({
    code: 'P' + i,
    cut: true,
    L: 700,
    W: 700,
    T: 18,
    material: 'Wood',
    grain: 'L',
    grainMatch: { id: 'Wide', axis: 'W', index: i, count: 2 },
  }));
  assert.throws(
    () => nestOrder(rows, { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10 }),
    /مجموعة تتابع/,
  );
});
test('room resize uses the same locked-cell solver without touching library or captured orders', () => {
  let s = make('base2');
  s = setCellDimension(s, freeSpaces(s)[0].id, 'W', 200);
  let p = createProjectRoom(baseProject, 'R', 'Room');
  p = addRoomUnit(p, 'R', doc(s), 'Unit', { unit: 'U', instance: 'I' });
  p.orders = [{ id: 'frozen', parts: [{ L: 123 }] }];
  const before = structuredClone({ p, s });
  const next = resizeRoomUnit(p, 'R', 'I', { W: 1200 }, 'now');
  close(freeSpaces(next.units[0].data.state)[0].w, 200);
  assert.deepEqual(next.orders, p.orders);
  assert.deepEqual({ p, s }, before);
});
test('surface measurement uses actual planes, signed direction and immutable movement', () => {
  const s = addSpaceBoards(createFreeCabinet({ W: 900, H: 1000, D: 600 }), null, 'divider', 1),
    left = s.panels.find((p) => p.layoutKind === 'sideL'),
    b = s.panels.find((p) => p.layoutKind === 'divider');
  const before = structuredClone(s),
    m = measureSurfaces(s, left.id, b.id, 'x', 'max', 'min');
  close(m.distance, b.x - 18);
  const next = changeMeasuredDistance(s, m, 300);
  close(measureSurfaces(next, left.id, b.id, 'x').distance, 300);
  assert.deepEqual(s, before);
});
test('component captures a multi-shelf door and reuses independent boards/configuration in another cell', () => {
  let s = createFreeCabinet({ W: 900, H: 1200, D: 600 });
  const id = freeSpaces(s)[0].id;
  s = configureCell(s, id, { mode: 'door', mount: 'inset', clearanceVersion: 2 });
  s = addSpaceBoards(s, id, 'shelf', 3);
  const c = captureComponent(s, freeRegions(s)[0].id, 'Three shelves and door');
  assert.equal(c.shelves, 3);
  const empty = createFreeCabinet({ W: 1000, H: 1300, D: 600 }),
    before = structuredClone(empty),
    out = applyComponent(empty, freeSpaces(empty)[0].id, c);
  assert.equal(out.panels.filter((p) => p.layoutKind === 'shelf').length, 3);
  assert.equal(new Set(out.panels.map((p) => p.id)).size, out.panels.length);
  assert.deepEqual(empty, before);
  assert.equal(calculateFreeDesign(out).collisions.length, 0);
});
for (const t of templates)
  test('parametric mirror of actual geometry and inverse ' + t[1], () => {
    const s = make(t[1]),
      before = structuredClone(s),
      a = calculateFreeDesign(s),
      m = mirrorDesign(s),
      b = calculateFreeDesign(m),
      back = calculateFreeDesign(mirrorDesign(m));
    assert.deepEqual(b.issues, []);
    assert.deepEqual(b.collisions, []);
    assert.equal(a.parts.length, b.parts.length);
    for (const p of a.parts) {
      assert.ok(
        b.parts.some(
          (q) =>
            Math.abs(q.x - (s.W - p.x - p.w)) < 0.011 &&
            ['y', 'z', 'w', 'h', 'd'].every((k) => Math.abs(p[k] - q[k]) < 0.011),
        ),
        p.id,
      );
      assert.ok(
        back.parts.some((q) =>
          ['x', 'y', 'z', 'w', 'h', 'd'].every((k) => Math.abs(p[k] - q[k]) < 0.011),
        ),
        p.id,
      );
    }
    assert.deepEqual(s, before);
    const issued = prepareManufacturing(baseProject, [unit(m)], catalog);
    assert.ok(issued.ok, JSON.stringify(issued.issues));
  });
test('mirror retains a single edge choice on a split shelf and refuses to invent mirrored drilling', () => {
  let s = addSpaceBoards(createFreeCabinet({ W: 1000, H: 1000, D: 600 }), null, 'shelf', 1);
  s = addSpaceBoards(s, null, 'divider', 1);
  const p = s.panels.find((p) => p.layoutKind === 'shelf');
  s = setPartSettings(s, p.id, { edges: { top: true, bottom: false, left: false, right: false } });
  const m = mirrorDesign(s),
    target = m.panels.find(
      (q) => Math.abs(q.x - (s.W - p.x - p.w)) < 0.011 && q.layoutKind === 'shelf',
    );
  assert.ok(target);
  assert.equal(target.edges.bottom, true);
  assert.equal(target.edges.top, false);
  const d = make('base1');
  d.partSettings = {
    TP_left: {
      machining: [{ id: 'd', kind: 'drill', side: 'front', u: 100, v: 100, diameter: 5, depth: 5 }],
    },
  };
  assert.throws(() => mirrorDesign(d), /تخريم/);
});
for (const mount of ['inset', 'overlay'])
  for (const count of [2, 3])
    test(
      'internal drawers independent dimensions, BOM, collision and rear clearance ' + mount + count,
      () => {
        let s = make('base1');
        s.sourceDocument.model.mount = mount;
        s = resizeFreeDesign(s, { W: 900, H: 1200 });
        s = configureBack(s, { mode: 'groove', groove: 8, setback: 10 });
        const id = freeRegions(s)[0].id;
        const before = s.panels.length,
          cfg = {
            count,
            left: 25,
            right: 0,
            recess: 3,
            slide: 12.5,
            rear: 30,
            topOffset: 30,
            bottomOffset: 30,
            heights: count === 3 ? '200,0,0' : '',
          };
        s = setInternalDrawers(s, id, cfg);
        const r = calculateFreeDesign(s);
        assert.deepEqual(r.issues, []);
        assert.deepEqual(r.collisions, []);
        assert.equal(r.parts.length, before + count * 5);
        const side = r.parts.find((p) => p.meta?.innerDrawer && p.id.endsWith('SideL')),
          door = r.parts.find((p) => p.meta?.role === 'face'),
          back = r.parts.find((p) => p.layoutKind === 'back');
        close(side.x, 18 + 25 + 12.5);
        close(side.z, door.z + door.d + 3);
        close(side.z + side.d, back.z - 30);
        const bill = accessoryBill(s, r.parts);
        assert.equal(
          bill.filter((a) => a.reference.kind === 'slide').reduce((n, a) => n + a.quantity, 0),
          count,
        );
        assert.ok(prepareManufacturing(baseProject, [unit(s)], catalog).ok);
      },
    );
for (const axis of ['L', 'W'])
  for (const grain of ['L', 'W'])
    test('atomic grain block and independent adjacency/orientation ' + axis + grain, () => {
      const rows = [0, 1, 2].map((i) => ({
        code: 'P' + i,
        id: 'P' + i,
        cut: true,
        L: axis === 'L' ? 100 + i * 10 : 200,
        W: axis === 'W' ? 100 + i * 10 : 200,
        T: 18,
        material: 'Wood',
        grain,
        grainMatch: { id: 'G', axis, index: i, count: 3 },
      }));
      const settings = {
        sheetL: 800,
        sheetW: 600,
        kerf: 3,
        trim: 10,
        grainLock: false,
        quality: 'advanced',
        timeMs: 30,
        iterations: 3,
      };
      const layout = nestOrder(rows, settings);
      validateSheetPlan(layout, rows, settings);
      assert.equal(layout.length, 1);
      const p = layout[0].placements;
      assert.equal(p.length, 3);
      const ordered =
        grain === 'W' && axis === 'W'
          ? [...p].sort((a, b) => b.code.localeCompare(a.code))
          : [...p].sort((a, b) => a.code.localeCompare(b.code));
      const alongX = (axis === 'L') !== (grain === 'W');
      for (let i = 1; i < ordered.length; i++) {
        const a = ordered[i - 1],
          b = ordered[i];
        close(alongX ? b.x - a.x - a.L : b.y - a.y - a.W, 3);
        close(alongX ? b.y - a.y : b.x - a.x, 0);
      }
      const broken = structuredClone(layout);
      broken[0].placements[1].x += 1;
      assert.throws(() => validateSheetPlan(broken, rows, settings));
    });
test('grain groups in actual cuts survive new envelopes and reject downgrade, material mixing and missing members', () => {
  let s = make('base2');
  const ids = s.panels.filter((p) => p.meta?.role === 'face').map((p) => p.id);
  s = setGrainGroup(s, ids, 'W');
  const rows = collectWorkspaceCuts(baseProject, unit(s));
  assert.equal(rows.filter((p) => p.grainMatch).length, 2);
  assert.deepEqual(decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 15, state: s })), s);
  assert.throws(() => decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 14, state: s })));
  const lib = {
    libraryVersion: 8,
    templates: [],
    freeDesigns: [{ id: 'saved', name: 'Saved', state: s }],
  };
  assert.equal(
    decodeLibraryBackup(JSON.stringify(lib))[0].state.designerTools.grainGroups.length,
    1,
  );
  assert.throws(() => decodeLibraryBackup(JSON.stringify({ ...lib, libraryVersion: 7 })));
  const p = { ...baseProject, units: [unit(s)] };
  assert.equal(
    decodeProjectBackup(JSON.stringify({ projectVersion: 11, projects: [p] }))[0].units.length,
    1,
  );
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 10, projects: [p] })));
  const bad = structuredClone(rows);
  bad.find((p) => p.grainMatch).material = 'Other';
  assert.throws(() => nestOrder(bad, { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10 }));
});
for (const type of ['filler', 'endPanel', 'sharedPlinth'])
  test('installation unit exact physical sizes, material and pose-independent cuts ' + type, () => {
    const W = type === 'endPanel' ? 18 : 900,
      H = type === 'sharedPlinth' ? 150 : 720,
      D = type === 'endPanel' ? 560 : 18,
      p = createProjectRoom(baseProject, 'R', 'Room');
    const out = addInstallationPiece(
        p,
        'R',
        {
          type,
          name: 'Synthetic panel',
          W,
          H,
          D,
          wood: catalog.woods[0],
          pose: { x: 0, y: 0, z: 0, rotation: 0 },
        },
        { unit: 'I', instance: 'P' },
      ),
      u = out.units[0];
    assert.equal(roomUnitGeometry(u.data).parts[0].w, W);
    assert.equal(u.data.state.W, W);
    assert.ok(prepareManufacturing(out, [u], catalog).ok);
    const before = collectWorkspaceCuts(out, u),
      moved = setRoomPose(out, 'R', 'P', { x: 600, z: 700, rotation: 90 });
    assert.deepEqual(collectWorkspaceCuts(moved, moved.units[0]), before);
    assert.equal(p.units.length, 0);
  });
test('shared plinth explicitly replaces project fronts once while preserving rear plinths and old orders', () => {
  let p = createProjectRoom(baseProject, 'R', 'Room');
  for (let i = 0; i < 2; i++) {
    p = addRoomUnit(p, 'R', doc(make('base1')), 'Unit', { unit: 'U' + i, instance: 'I' + i });
    p = setRoomPose(p, 'R', 'I' + i, { x: i * 450, y: 0, z: 0 });
  }
  p.orders = [{ id: 'old', parts: [{ code: 'fixed', L: 111 }] }];
  const before = structuredClone(p),
    options = {
      type: 'sharedPlinth',
      name: 'Shared',
      W: 900,
      H: 150,
      D: 18,
      wood: catalog.woods[0],
      pose: { x: 0, y: 0, z: 50, rotation: 0 },
    };
  assert.throws(
    () => addInstallationPiece(p, 'R', options, { unit: 'X', instance: 'Y' }),
    /استبدال/,
  );
  const out = addInstallationPiece(
    p,
    'R',
    { ...options, replaceUnits: ['U0', 'U1'] },
    { unit: 'X', instance: 'Y' },
  );
  for (const u of out.units.slice(0, 2)) {
    const parts = roomUnitGeometry(u.data).parts;
    assert.equal(parts.filter((p) => p.templateId === 'plinthFront').length, 0);
    assert.equal(parts.filter((p) => p.templateId === 'plinthRear').length, 1);
  }
  assert.deepEqual(out.orders, before.orders);
  assert.deepEqual(p, before);
});
