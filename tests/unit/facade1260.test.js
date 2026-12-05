import test from 'node:test';
import assert from 'node:assert/strict';
import { matchFacadeRows, facadeBlocks } from '../../src/engine/facade-match.js';
import { provePlacement } from '../../src/engine/guillotine-layout.js';
import { rotateManualLayout } from '../../src/engine/nesting-manual.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { validateSheetPlan, validateOrderCuts } from '../../src/engine/nesting-contract.js';
import { comparePlans, planMetrics } from '../../src/engine/nesting-packer.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
import { displayScene } from '../../src/rendering/free-scene.js';
import { surfaceTransform } from '../../src/rendering/material-surface.js';

const s = {
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 5,
  quality: 'fast',
  mode: 'workshop',
  offcutMin: 100,
};
const row = (code, L, W, extra = {}) => ({
  code,
  id: code,
  L,
  W,
  T: 18,
  material: 'wood',
  grain: 'free',
  cut: true,
  ...extra,
});
function facade() {
  return Array.from({ length: 6 }, (_, i) =>
    row('F' + i, 320, 450, {
      grain: 'L',
      facadeMatch: {
        version: 1,
        id: 'face',
        index: i,
        count: 6,
        x: (i % 3) * 325,
        y: Math.floor(i / 3) * 455,
      },
    }),
  );
}
function check(plan, rows, settings = s) {
  validateSheetPlan(plan, rows, settings);
  independent(plan, rows, settings);
}
test('2D facade retains a 2x3 assembled footprint, unequal raw gap5 and identities', () => {
  const rows = facade(),
    copy = structuredClone(rows),
    plan = runNesting(rows, s).layouts;
  check(plan, rows);
  assert.equal(plan.length, 1);
  assert.deepEqual(rows, copy);
  const ps = plan[0].placements;
  for (let i = 0; i < 6; i++) {
    assert.equal(ps[i].x - ps[0].x, (i % 3) * 325);
    assert.equal(ps[i].y - ps[0].y, Math.floor(i / 3) * 455);
  }
  assert.equal(facadeBlocks(rows)[0].L, 970);
  assert.equal(facadeBlocks(rows)[0].W, 905);
});
test('whole facade rotation on W-grained stock preserves assembled offsets and all cuts', () => {
  const rows = facade(),
    settings = { ...s, sheetL: 1220, sheetW: 2440, sheetGrain: 'W' };
  const plan = runNesting(rows, settings).layouts;
  check(plan, rows, settings);
  assert(plan[0].placements.every((p) => p.rotated));
  const ps = plan[0].placements;
  assert.equal(ps[3].x - ps[0].x, -455);
  assert.equal(ps[1].y - ps[0].y, 325);
});
test('unequal fronts, one door beside three drawers and leftover waste retain a slicing facade', () => {
  const shapes = [
      [0, 0, 900, 300],
      [0, 305, 290, 400],
      [295, 305, 300, 400],
      [600, 305, 300, 400],
    ],
    rows = shapes.map(([x, y, L, W], i) =>
      row('Q' + i, L, W, {
        grain: 'L',
        facadeMatch: { version: 1, id: 'unequal', index: i, count: 4, x, y },
      }),
    );
  for (const kerf of [0, 1, 3, 5]) {
    const settings = { ...s, kerf },
      plan = runNesting(rows, settings).layouts;
    check(plan, rows, settings);
    const ps = plan[0].placements;
    for (const p of ps) {
      const i = Number(p.code.slice(1));
      assert.equal(p.x - ps[0].x, shapes[i][0]);
      assert.equal(p.y - ps[0].y, shapes[i][1]);
    }
  }
});
test('raw origins come from finished geometry and asymmetric actual edge allowances, without second deductions', () => {
  const wood = { sheetGrain: 'L' },
    parts = [
      { id: 'a', x: 10, y: 20, z: -18, w: 452, h: 322, meta: { role: 'face' } },
      { id: 'b', x: 465, y: 20, z: -18, w: 452, h: 322, meta: { role: 'face' } },
    ];
  const rows = parts.map((p) =>
    row(p.id, 321, 451, {
      unit: 'U',
      grain: 'W',
      woodRef: wood,
      edgeMm: 1,
      finalL: 322,
      finalW: 452,
      edges: { top: p.id === 'a', bottom: p.id !== 'a', left: p.id !== 'a', right: p.id === 'a' },
    }),
  );
  const matched = matchFacadeRows(rows, parts);
  assert.equal(matched[0].L, 321);
  assert.equal(matched[0].W, 451);
  assert.equal(matched[0].facadeMatch.x, 1);
  assert.equal(matched[1].facadeMatch.x, 0);
  assert.equal(matched[1].facadeMatch.y - matched[0].facadeMatch.y, 456);
  assert(!rows[0].facadeMatch);
});
test('too-large facade and a narrower-than-kerf assembled gap reject instead of splitting', () => {
  assert.throws(() => runNesting(facade(), { ...s, sheetL: 800, sheetW: 800 }), /لوح واحد/);
  const rows = facade();
  for (const p of rows) p.facadeMatch.x = (p.facadeMatch.index % 3) * 322;
  assert.throws(() => runNesting(rows, s), /سلاح القطع/);
});
test('facade omissions, incompatible metadata and displaced members fail validation', () => {
  const rows = facade(),
    plan = runNesting(rows, s).layouts;
  assert.throws(() => validateOrderCuts(rows.slice(1)));
  const mismatch = structuredClone(rows);
  mismatch[1].T = 22;
  assert.throws(() => validateOrderCuts(mismatch));
  const moved = structuredClone(plan);
  moved[0].placements[1].x += 1;
  assert.throws(() => validateSheetPlan(moved, rows, s));
});
test('new-order opt-in captures actual template fronts; default preflight and older captures unchanged', () => {
  const project = {
    id: 'p',
    code: 'P001',
    name: 'Synthetic',
    orders: [],
    units: [
      {
        id: 'u',
        code: 'U01',
        name: 'Three drawers',
        revision: 1,
        data: createCatalogTemplate('drawer3'),
      },
    ],
  };
  const copy = structuredClone(project),
    cat = initialCatalog(),
    old = prepareManufacturing(project, project.units, cat),
    current = prepareManufacturing(project, project.units, cat, { facadeMatch: true });
  assert(old.ok);
  assert(current.ok);
  assert.deepEqual(project, copy);
  assert(old.rows.every((p) => !p.facadeMatch));
  const faces = current.rows.filter((p) => p.facadeMatch);
  assert.equal(faces.length, 3);
  assert.deepEqual(
    current.rows.map((p) => [p.code, p.L, p.W, p.T, p.finalL, p.finalW, p.edges]),
    old.rows.map((p) => [p.code, p.L, p.W, p.T, p.finalL, p.finalW, p.edges]),
  );
  const settings = {
    ...s,
    stock: stockFromParts(current.rows),
    facadeMatch: true,
    workshopPolicy: 2,
  };
  project.units = current.units;
  project.orders.push({
    id: 'o',
    code: 'M001',
    projectCode: project.code,
    parts: current.rows,
    accessories: current.accessories,
    units: current.units.map((u) => ({ code: u.code, id: u.id, revision: 1 })),
    settings,
    layouts: runNesting(current.rows, settings).layouts,
  });
  assert.throws(() =>
    decodeProjectBackup(JSON.stringify({ projectVersion: 15, projects: [project] })),
  );
  const imported = decodeProjectBackup(
    JSON.stringify({ projectVersion: 16, projects: [project] }),
    [],
    (p) => p + 'new',
  )[0];
  check(imported.orders[0].layouts, imported.orders[0].parts, settings);
  assert.deepEqual(
    imported.orders[0].parts.map((p) => p.facadeMatch),
    current.rows.map((p) => p.facadeMatch),
  );
});
test('independent desk banks stay separate across the seating gap', () => {
  const units = [
      { id: 'desk', code: 'U01', name: 'Desk', data: createCatalogTemplate('studyDeskDrawBoth') },
    ],
    checked = prepareManufacturing({ code: 'P001' }, units, initialCatalog(), {
      facadeMatch: true,
    });
  assert(checked.ok);
  const faces = checked.rows.filter((p) => p.facadeMatch),
    ids = new Set(faces.map((p) => p.facadeMatch.id));
  assert.equal(faces.length, 6);
  assert.equal(ids.size, 2);
  for (const id of ids) assert.equal(faces.filter((p) => p.facadeMatch.id === id).length, 3);
  const settings = { ...s, stock: stockFromParts(checked.rows), workshopPolicy: 2 };
  check(runNesting(checked.rows, settings).layouts, checked.rows, settings);
});
test('manual rotation keeps all dimensions and other placements fixed, replays cuts, and rotates back', () => {
  const rows = [row('a', 220, 130), row('b', 160, 100)],
    order = { parts: rows, settings: s, layouts: runNesting(rows, s).layouts },
    copy = structuredClone(order),
    rotated = rotateManualLayout(order, 'b');
  check(rotated.layouts, rows);
  assert.deepEqual(order, copy);
  assert.deepEqual(
    rotated.layouts[0].placements.find((p) => p.code === 'a'),
    order.layouts[0].placements.find((p) => p.code === 'a'),
  );
  const reverted = rotateManualLayout({ ...order, layouts: rotated.layouts }, 'b');
  check(reverted.layouts, rows);
  assert.deepEqual(reverted.layouts[0].placements, order.layouts[0].placements);
});
test('manual rotation rejects grain, explicit ban, insufficient bounds and collision without writes', () => {
  for (const extra of [{ grain: 'L' }, { allowRotation: false }, { rotationAllowed: false }]) {
    const rows = [row('a', 200, 100, extra)],
      order = { parts: rows, settings: s, layouts: runNesting(rows, s).layouts };
    assert.throws(() => rotateManualLayout(order, 'a'), /العروق|منع الدوران/);
  }
  const settings = { ...s, sheetL: 300, sheetW: 200, trim: 0 },
    rows = [row('a', 250, 100)],
    order = { parts: rows, settings, layouts: runNesting(rows, settings).layouts };
  assert.throws(() => rotateManualLayout(order, 'a'), /المساحة/);
  const ps = [
      { code: 'a', x: 0, y: 0, L: 100, W: 200, rotated: false },
      { code: 'b', x: 103, y: 0, L: 100, W: 200, rotated: false },
    ],
    collisionRows = [row('a', 100, 200), row('b', 100, 200)],
    sh = {
      id: 1,
      L: 400,
      W: 400,
      material: 'wood',
      T: 18,
      grain: 'free',
      placements: ps,
      ...provePlacement({ x: 0, y: 0, w: 400, h: 400 }, ps, 3),
    },
    cs = { ...s, sheetL: 400, sheetW: 400, sheetGrain: 'free', trim: 0 };
  assert.throws(
    () => rotateManualLayout({ parts: collisionRows, settings: cs, layouts: [sh] }, 'a'),
    /Guillotine|سلاح/,
  );
});
test('matched facade rotates as a complete group only; single-member rotation is never accepted', () => {
  const rows = facade().map((p) => ({ ...p, grain: 'free' })),
    settings = { ...s, sheetL: 2000, sheetW: 2000, sheetGrain: 'free' },
    order = { parts: rows, settings, layouts: runNesting(rows, settings).layouts },
    next = rotateManualLayout(order, 'F2');
  assert.equal(next.codes.length, 6);
  check(next.layouts, rows, settings);
  assert(
    next.layouts[0].placements.every(
      (p) => p.rotated !== order.layouts[0].placements.find((q) => q.code === p.code).rotated,
    ),
  );
});
test('manual pin preserves a validated plan and rejects incompatible physical settings', () => {
  const rows = [row('a', 220, 130)],
    settings = { ...s, manualLayoutLocked: true },
    layouts = runNesting(rows, s).layouts;
  const kept = runNesting(rows, settings, { incumbent: layouts }).layouts;
  assert.deepEqual(kept[0].placements, layouts[0].placements);
  assert.deepEqual(kept[0].cuts, layouts[0].cuts);
  assert.deepEqual(kept[0].tree, layouts[0].tree);
  assert.throws(() => runNesting(rows, { ...settings, trim: 20 }, { incumbent: layouts }));
  assert.throws(() => runNesting(rows, settings), /التوزيع اليدوي/);
});
test('workshop comparison values uniform rotations while preserving sheet/cost/area primaries', () => {
  const shape = (code, L, W, rotated) => ({ code, x: 0, y: 0, L, W, rotated }),
    make = (ps) => [
      {
        L: 1000,
        W: 1000,
        T: 18,
        material: 'wood',
        placements: ps,
        cuts: [],
        free: [{ w: 100, h: 100 }],
      },
    ],
    regular = make([shape('a', 200, 100, false), shape('b', 200, 100, false)]),
    mixed = make([shape('a', 200, 100, false), shape('b', 100, 200, true)]),
    settings = { ...s, workshopPolicy: 2 };
  assert(comparePlans(regular, mixed, settings) < 0);
  assert(comparePlans([...regular, ...regular], mixed, settings) > 0);
  const multi = {
    ...settings,
    stock: [
      { id: 'a', L: 1000, W: 1000, cost: 10 },
      { id: 'b', L: 2000, W: 2000, cost: 20 },
    ],
    objective: 'cost',
  };
  assert(
    comparePlans(
      regular,
      mixed.map((s) => ({ ...s, cost: 1 })),
      multi,
    ) < 0,
  );
  assert.equal(planMetrics(mixed, settings).mixedRotations, 1);
});
test('fixed proof detects a non-slicing pinwheel, even without overlap', () => {
  // Five rectangles tile a square with no full-span first separating cut.
  const ps = [
    { code: 'a', x: 0, y: 0, L: 6, W: 4 },
    { code: 'b', x: 6, y: 0, L: 4, W: 6 },
    { code: 'c', x: 4, y: 6, L: 6, W: 4 },
    { code: 'd', x: 0, y: 4, L: 4, W: 6 },
    { code: 'e', x: 4, y: 4, L: 2, W: 2 },
  ];
  assert.throws(() => provePlacement({ x: 0, y: 0, w: 10, h: 10 }, ps, 0), /Guillotine/);
});
test('3D facade texture uses one assembled origin without changing panels or existing manual offsets', () => {
  const parts = [0, 1].map((i) => ({
      id: 'face' + i,
      x: 30 + i * 203,
      y: 40,
      z: -18,
      w: 200,
      h: 300,
      d: 18,
      role: 'vertical',
      grain: 'L',
      meta: { role: 'face' },
      woodRef: { sheetGrain: 'L' },
    })),
    copy = structuredClone(parts),
    state = { panels: parts },
    scene = displayScene(state, (p) => p, { hardware: false });
  const local = [
    [0, 0, 0],
    [200, 0, 0],
    [200, 300, 0],
    [0, 300, 0],
  ];
  for (const p of scene) {
    const matrix = surfaceTransform(
      local,
      local.map((q) => ({ x: q[0] + p.x, y: q[1] + p.y })),
      p,
    );
    assert.equal(matrix.e, 0);
    assert.equal(matrix.f, 0);
  }
  assert.deepEqual(parts, copy);
  parts[0].grainOffset = { x: 9, y: 12, z: 0 };
  assert.deepEqual(displayScene(state, (p) => p, { hardware: false })[0].grainOffset, {
    x: 9,
    y: 12,
    z: 0,
  });
});
