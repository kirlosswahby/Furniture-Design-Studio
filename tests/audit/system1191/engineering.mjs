import { independentPlan } from './oracle.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { templates } from '../../../src/domain/templates.js';
import { createCatalogTemplate } from '../../../src/domain/kitchen.js';
import { initialCatalog, stockFromParts } from '../../../src/domain/material-catalog.js';
import {
  defaultBindCabinet,
  bindCabinetMaterials,
  bindFreeMaterials,
} from '../../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  resizeFreeDesign,
  configureCell,
  configureBack,
  freeRegions,
  freeSpaces,
  setPartSettings,
  createFreeCabinet,
  addSpaceBoards,
  setCellDimension,
} from '../../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../../src/engine/workspace.js';
import { displayScene, displayPartMesh } from '../../../src/rendering/free-scene.js';
import { prepareManufacturing } from '../../../src/application/manufacturing-preflight.js';
import {
  decodeProjectBackup,
  decodeFreeBackup,
  decodeLibraryBackup,
} from '../../../src/storage/backups.js';
import { accessoryBill } from '../../../src/engine/accessories.js';
import { mirrorDesign } from '../../../src/engine/mirror-design.js';
import {
  setInternalDrawers,
  captureComponent,
  applyComponent,
  setGrainGroup,
} from '../../../src/engine/design-components.js';
import {
  createProjectRoom,
  addRoomUnit,
  setRoomPose,
  resizeRoomUnit,
  duplicateRoomUnit,
  removeRoomUnit,
} from '../../../src/application/room-workspace.js';
import { addInstallationPiece } from '../../../src/application/installation-pieces.js';
import { roomPoint, roomUnitGeometry } from '../../../src/engine/room-geometry.js';
import { runNesting } from '../../../src/engine/nesting-search.js';
const cat = initialCatalog(),
  results = [],
  examples = [],
  project = {
    id: 'audit',
    code: 'P001',
    name: 'Synthetic comprehensive audit',
    units: [],
    orders: [],
  };
let checkedParts = 0;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.011, `${msg || ''} ${a} != ${b}`);
const unit = (s) => ({
  id: 'u',
  code: 'U01',
  name: 'Audit',
  revision: 1,
  data: { documentType: 'free', state: s },
});
function run(section, name, fn) {
  try {
    const detail = fn();
    results.push({ section, name, status: 'pass', ...detail });
  } catch (e) {
    results.push({ section, name, status: 'investigate', message: e.message, stack: e.stack });
  }
}
const make = (id) => fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), cat));
// Independent physical axes, independent band deduction and closed display vertex bounds.
function verify(s) {
  const before = JSON.stringify(s),
    r = calculateFreeDesign(s);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  const rows = collectWorkspaceCuts(project, unit(s));
  assert.equal(new Set(rows.map((x) => x.code)).size, r.parts.length);
  const scene = displayScene({ ...s, panels: r.parts }, (x) => x, { hardware: false });
  assert.equal(scene.length, r.parts.length);
  for (const p of r.parts) {
    let final;
    if (p.meta?.orient === 'verticalRail') final = [p.w, p.h, p.d];
    else if (
      p.meta?.orient === 'drawerBottom' ||
      ['top', 'bottom', 'shelf', 'rail'].includes(p.meta?.role)
    )
      final = [p.w, p.d, p.h];
    else if (p.meta?.orient === 'drawerSide') final = [p.d, p.h, p.w];
    else if (p.meta?.orient === 'drawerEnd' || p.meta?.orient === 'verticalRail')
      final = [p.w, p.h, p.d];
    else if (['side', 'divider'].includes(p.meta?.role) || p.role === 'side')
      final = [p.h, p.d, p.w];
    else if (p.meta?.role === 'plinth' || p.meta?.role === 'leg') final = [p.w, p.h, p.d];
    else final = p.role === 'horizontal' ? [p.w, p.d, p.h] : [p.h, p.w, p.d];
    const row = rows.find((x) => x.id === p.id);
    near(row.finalL, final[0], 'L');
    near(row.finalW, final[1], 'W');
    near(row.T, final[2], 'T');
    near(row.L, final[0] - s.E * (Number(!!p.edges.top) + Number(!!p.edges.bottom)), 'rawL');
    near(row.W, final[1] - s.E * (Number(!!p.edges.left) + Number(!!p.edges.right)), 'rawW');
    const mesh = displayPartMesh(
      scene.find((x) => x.id === p.id),
      s,
      {},
    ).mesh;
    for (const [i, k, d] of [
      [0, 'x', 'w'],
      [1, 'y', 'h'],
      [2, 'z', 'd'],
    ]) {
      near(Math.min(...mesh.points.map((q) => q[i])), p[k], 'mesh low');
      near(Math.max(...mesh.points.map((q) => q[i])), p[k] + p[d], 'mesh high');
    }
    checkedParts++;
  }
  assert.equal(JSON.stringify(s), before);
  const rt = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 16, state: s }));
  assert.deepEqual(collectWorkspaceCuts(project, unit(rt)), rows);
  const pre = prepareManufacturing(project, [unit(s)], cat);
  assert.ok(pre.ok, JSON.stringify(pre.issues));
  return rows;
}
for (const t of templates)
  for (const [tag, factor, T] of [
    ['original', 1, 18],
    ['larger', 1.15, 18],
    ['thin', 1, 12],
    ['thick', 1, 25],
  ])
    run('catalog', t[1] + '/' + tag, () => {
      let d = defaultBindCabinet(createCatalogTemplate(t[1]), cat);
      if (T !== 18) {
        const set = structuredClone(d.model.materialSet);
        for (const [i, k] of ['body', 'front', 'drawers'].entries()) {
          set[k] = { ...(set[k] || set.body), T, code: 'MAT-' + (9100 + T * 10 + i) };
        }
        d = bindCabinetMaterials(d, set, d.model.accessorySet);
      }
      let s = fromCabinetDocument(d);
      if (factor !== 1)
        s = resizeFreeDesign(s, {
          W: Math.round(s.W * factor),
          H: Math.round(s.H * factor),
          D: Math.round(s.D * factor),
        });
      const rows = verify(s);
      return { parts: rows.length };
    });
// Numerical closed forms independent from generator tables.
for (const mount of ['inset', 'overlay'])
  for (const assembly of ['sides', 'top'])
    for (const T of [12, 18, 25])
      for (const mode of ['under', 'groove'])
        run('arithmetic', `${mount}/${assembly}/T${T}/${mode}`, () => {
          const d = createCatalogTemplate('drawer3');
          Object.assign(d.model, {
            W: 900,
            H: 1000,
            D: 600,
            T,
            FT: 18,
            drawerT: T,
            drawerDepth: 450,
            drawerBottomT: 8,
            drawerBottomMode: mode,
            drawerBottomGroove: 8,
            drawerBottomOffset: 40,
            assembly,
            mount,
            hasBack: 'no',
            baseType: 'none',
            openTop: false,
          });
          const set = structuredClone(
            defaultBindCabinet(createCatalogTemplate('drawer3'), cat).model.materialSet,
          );
          for (const [i, k] of ['body', 'drawers'].entries())
            set[k] = { ...(set[k] || set.body), T, code: 'MAT-' + (9500 + T * 10 + i) };
          set.front = { ...set.front, T: 18 };
          const bound = bindCabinetMaterials(
              d,
              set,
              defaultBindCabinet(createCatalogTemplate('drawer3'), cat).model.accessorySet,
            ),
            s = fromCabinetDocument(bound);
          verify(s);
          const box = s.panels.find((p) => p.meta?.orient === 'drawerSide'),
            floor = s.panels.find((p) => p.meta?.orient === 'drawerBottom');
          const outerW = 900 - 2 * T - 25;
          near(floor.w, outerW - (mode === 'groove' ? 2 * T - 16 : 0));
          near(floor.d, 450 - (mode === 'groove' ? 2 * T - 16 : 0));
          near(floor.y, box.y + (mode === 'groove' ? 10 : -8));
          return { boxWidth: outerW, bottom: [floor.w, floor.d, floor.h] };
        });
for (const T of [12, 18, 25])
  for (const g of [4, 8])
    for (const backMode of ['groove', 'overlay'])
      run('back', `T${T}/g${g}/${backMode}`, () => {
        const d = createCatalogTemplate('base1');
        Object.assign(d.model, {
          W: 900,
          H: 1000,
          D: 600,
          openTop: false,
          back: backMode,
          groove: g,
          baseType: 'none',
          hasBack: 'yes',
        });
        const bound = defaultBindCabinet(d, cat),
          set = structuredClone(bound.model.materialSet);
        set.body = { ...set.body, T, code: 'MAT-' + (9800 + T) };
        let s = fromCabinetDocument(bindCabinetMaterials(bound, set, bound.model.accessorySet));
        s = configureBack(s, { mode: backMode, groove: g, setback: 10 });
        const b = s.panels.find((p) => p.layoutKind === 'back');
        near(b.w, backMode === 'groove' ? 900 - 2 * T + 2 * g : 900);
        near(b.h, backMode === 'groove' ? 1000 - 2 * T + 2 * g : 1000);
        verify(s);
        return { back: [b.w, b.h, b.d] };
      });
for (const mount of ['inset', 'full-overlay'])
  for (const doors of [1, 2])
    run('front', `${mount}/${doors}`, () => {
      let s = make('base1');
      const area = freeRegions(s)[0];
      s = configureCell(s, area.id, {
        mode: 'door',
        mount,
        doors,
        gap: 2,
        betweenGap: 3,
        clearanceVersion: 2,
      });
      verify(s);
      const faces = s.panels.filter((p) => p.meta?.role === 'face').sort((a, b) => a.x - b.x);
      assert.equal(faces.length, doors);
      for (let i = 1; i < faces.length; i++) near(faces[i].x - faces[i - 1].x - faces[i - 1].w, 3);
      return { widths: faces.map((p) => p.w) };
    });
for (const count of [2, 3, 4])
  run('sliding', 'tracks' + count, () => {
    let s = make('base1');
    const a = freeRegions(s)[0];
    s = configureCell(s, a.id, {
      mode: 'sliding',
      slidingCount: count,
      trackCount: count,
      trackDepth: count * 18 + (count - 1) * 4,
      trackClearance: 2,
      slidingOverlap: 30,
      handle: 'none',
    });
    verify(s);
    const f = s.panels.filter((p) => p.meta?.sliding).sort((a, b) => a.x - b.x);
    near(f.at(-1).x + f.at(-1).w - f[0].x, a.w - 4);
    for (let i = 1; i < f.length; i++) near(f[i - 1].x + f[i - 1].w - f[i].x, 30);
    return { pieces: f.length };
  });
for (const count of [1, 2, 3])
  for (const mode of ['under', 'groove'])
    run('internal', 'count' + count + '/' + mode, () => {
      let s = make('base1');
      s = setInternalDrawers(s, freeRegions(s)[0].id, {
        count,
        left: 25,
        right: 0,
        recess: 3,
        slide: 12.5,
        rear: 30,
        topOffset: 30,
        bottomOffset: 30,
        heights: '',
        bottomMode: mode,
        bottomGroove: 8,
        bottomRise: 10,
      });
      verify(s);
      const mirrored = mirrorDesign(s);
      verify(mirrored);
      const restored = mirrorDesign(mirrored);
      const a = s.panels.map((p) => [p.id, p.x, p.y, p.z, p.w, p.h, p.d]).sort(),
        b = restored.panels.map((p) => [p.id, p.x, p.y, p.z, p.w, p.h, p.d]).sort();
      assert.deepEqual(b, a);
      return { boxPieces: s.panels.filter((p) => p.meta?.innerDrawer).length };
    });
for (const W of [1800, 2100, 2400])
  run('locks', 'W' + W, () => {
    const d = createCatalogTemplate('base3');
    d.model.W = 1800;
    let s = fromCabinetDocument(defaultBindCabinet(d, cat));
    s = setCellDimension(s, freeSpaces(s)[0].id, 'W', 400, true);
    s = resizeFreeDesign(s, { W });
    near(freeSpaces(s)[0].w, 400);
    verify(s);
    return { openings: freeSpaces(s).map((a) => a.w) };
  });
run('component', 'shelves-independent-target', () => {
  let s = make('base1');
  s = addSpaceBoards(s, freeRegions(s)[0].id, 'shelf', 2);
  const c = captureComponent(s, freeRegions(s)[0].id, 'Synthetic component');
  let target = defaultBindCabinet(createCatalogTemplate('baseOpen'), cat);
  let out = applyComponent(
    fromCabinetDocument(target),
    freeSpaces(fromCabinetDocument(target))[0].id,
    c,
  );
  verify(out);
  return { shelves: c.shelves };
});
run('room-project', 'two copies-resize-pose-snapshot-roundtrip', () => {
  const original = make('drawer3'),
    library = JSON.stringify(original);
  let p = createProjectRoom(project, 'r', 'Synthetic room');
  p = addRoomUnit(p, 'r', { documentType: 'free', state: original }, 'First', {
    unit: 'a',
    instance: 'ia',
    date: '2026-11-26',
  });
  p = duplicateRoomUnit(p, 'r', 'ia', { unit: 'b', instance: 'ib', date: '2026-11-26' });
  const oldSecond = JSON.stringify(p.units[1]);
  const cut = collectWorkspaceCuts(p, p.units[0]);
  p = setRoomPose(p, 'r', 'ia', { x: 1000, y: 400, z: 1600, rotation: 90 });
  assert.deepEqual(collectWorkspaceCuts(p, p.units[0]), cut);
  const q = roomPoint([100, 200, 50], p.rooms[0].instances[0], 0);
  assert.deepEqual(q, [1050, 600, 1500]);
  p = resizeRoomUnit(p, 'r', 'ia', { W: 900 }, '2026-11-26');
  assert.equal(JSON.stringify(p.units[1]), oldSecond);
  assert.equal(JSON.stringify(original), library);
  const prepared = prepareManufacturing(p, p.units, cat);
  assert.ok(prepared.ok);
  const settings = {
    stock: stockFromParts(prepared.rows),
    kerf: 3,
    trim: 10,
    sheetL: 2440,
    sheetW: 1220,
    seed: 46119,
  };
  const packed = runNesting(prepared.rows, settings, { timeMs: 100, iterations: 8 });
  independentPlan(packed.layouts, prepared.rows, settings);
  p.orders.push({
    id: 'order',
    code: 'M001',
    date: '2026-11-26T00:00:00Z',
    units: p.units.map((u) => ({ id: u.id, code: u.code, revision: u.revision })),
    parts: prepared.rows,
    accessories: prepared.accessories,
    settings,
    layouts: packed.layouts,
  });
  const snap = JSON.stringify(p.orders[0]);
  p = removeRoomUnit(p, 'r', 'ia');
  assert.equal(JSON.stringify(p.orders[0]), snap);
  const rt = decodeProjectBackup(JSON.stringify({ projectVersion: 12, projects: [p] }));
  assert.equal(rt[0].units.length, 1);
  return { pieces: prepared.rows.length, sheets: packed.layouts.length, orderPreserved: true };
});

run('hardware', 'independent quantities and current prices', () => {
  const catalog = structuredClone(cat);
  for (const a of catalog.accessories)
    a.price = a.kind === 'bar' ? 100 : a.kind === 'hinge' ? 50 : a.kind === 'slide' ? 200 : 25;
  const s = fromCabinetDocument(defaultBindCabinet(createCatalogTemplate('drawer3'), catalog));
  const bill = accessoryBill(s, s.panels);
  assert.equal(
    bill.filter((a) => a.reference.kind === 'bar').reduce((n, a) => n + a.quantity, 0),
    3,
  );
  assert.equal(
    bill.filter((a) => a.reference.kind === 'slide').reduce((n, a) => n + a.quantity, 0),
    3,
  );
  assert.equal(
    bill.reduce((n, a) => n + a.total, 0),
    900,
  );
  const prepared = prepareManufacturing(project, [unit(s)], catalog);
  assert.ok(prepared.ok);
  assert.equal(
    prepared.accessories.reduce((n, a) => n + a.total, 0),
    900,
  );
  return { total: 900, handles: 3, slidePairs: 3 };
});
for (let seed = 0; seed < 10; seed++)
  run('asymmetric-mirror', 'seed' + seed, () => {
    const d = createCatalogTemplate('base3');
    d.model.W = 1800;
    d.model.H = 1500;
    d.model.bayExact = [300 + seed * 10, 550, 878 - seed * 10].join(',');
    d.bayTiers[0][0].columns[0].shelves = 2;
    d.bayTiers[1][0].columns[0].mode = 'drawer';
    d.bayTiers[1][0].columns[0].drawers = 2;
    let s = fromCabinetDocument(defaultBindCabinet(d, cat));
    const shelf = s.panels.find((p) => p.layoutKind === 'shelf');
    s = setPartSettings(s, shelf.id, {
      grain: seed % 2 ? 'free' : 'L',
      edges: { top: true, bottom: false, left: false, right: !!(seed % 2) },
    });
    const before = verify(s),
      out = mirrorDesign(s),
      after = verify(out);
    const expected = s.panels
      .map((p) => [s.W - p.x - p.w, p.y, p.z, p.w, p.h, p.d].map((v) => Number(v.toFixed(6))))
      .sort();
    const actual = out.panels
      .map((p) => [p.x, p.y, p.z, p.w, p.h, p.d].map((v) => Number(v.toFixed(6))))
      .sort();
    assert.deepEqual(actual, expected);
    const signature = (rows) => rows.map((p) => [p.L, p.W, p.T, p.materialId, p.cut]).sort();
    assert.deepEqual(signature(after), signature(before));
    return { parts: out.panels.length };
  });

run('actual-mixed-project', 'kitchen-wardrobe-desk-tv-storage-blind to physical sheets', () => {
  const ids = [
    'base2',
    'wardrobe3',
    'studyDeskDrawBoth',
    'tvDrawer',
    'storageDraw3',
    'blindBaseLeft',
  ];
  const p = {
    ...project,
    units: ids.map((id, i) => ({
      id: 'mixed-' + i,
      code: 'U' + String(i + 1).padStart(2, '0'),
      name: id,
      revision: 1,
      data: {
        documentType: 'free',
        state: (() => {
          const d = createCatalogTemplate(id);
          if (id === 'wardrobe3') d.model.backSections = 2;
          return fromCabinetDocument(defaultBindCabinet(d, cat));
        })(),
      },
    })),
  };
  const original = JSON.stringify(p);
  const prepared = prepareManufacturing(p, p.units, cat);
  assert.ok(prepared.ok, JSON.stringify(prepared.issues));
  assert.equal(new Set(prepared.rows.map((r) => r.code)).size, prepared.rows.length);
  const settings = {
    stock: stockFromParts(prepared.rows),
    kerf: 3,
    trim: 10,
    sheetL: 2440,
    sheetW: 1220,
    seed: 4611926,
    quality: 'fast',
  };
  const r = runNesting(prepared.rows, settings, { timeMs: 100, iterations: 10 });
  independentPlan(r.layouts, prepared.rows, settings);
  assert.equal(JSON.stringify(p), original);
  return {
    units: ids,
    wardrobeBackSections: 2,
    woodRows: prepared.rows.length,
    sheets: r.layouts.length,
    hardware: prepared.accessories.length,
  };
});
fs.mkdirSync('work/system1191', { recursive: true });
fs.writeFileSync(
  'work/system1191/engineering.json',
  JSON.stringify({ checkedParts, results }, null, 2),
);
console.log(
  JSON.stringify(
    {
      cases: results.length,
      passed: results.filter((r) => r.status === 'pass').length,
      checkedParts,
      investigate: results.filter((r) => r.status !== 'pass'),
    },
    null,
    2,
  ),
);

assert.equal(
  results.filter((r) => r.status !== 'pass').length,
  0,
  'Unexpected independent engineering audit failures',
);
