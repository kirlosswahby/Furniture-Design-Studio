import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import {
  auditCuttingAssembly,
  auditClearances,
  preflightNesting,
  sameCutSettings,
} from '../../src/engine/cutting-preflight.js';
import { clearanceMeasurements } from '../../src/engine/clearance-preflight.js';
import { templates } from '../../src/domain/templates.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet, defaultBindFree } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  createFreeCabinet,
  configureBack,
  configureCell,
  freeSpaces,
  freeRegions,
  addSpaceBoards,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { accessoryBill } from '../../src/engine/accessories.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import { nestOrder } from '../../src/engine/nesting.js';
import { backupCases } from '../fixtures/backup-roundtrip.mjs';
const catalog = initialCatalog(),
  project = { id: 'project-test', code: 'P001', orders: [] };
const unit = (data) => ({ id: 'unit-test', code: 'U01', name: 'Synthetic', revision: 1, data });
const bound = (id) => defaultBindCabinet(createCatalogTemplate(id), catalog);
const prepare = (data) => prepareManufacturing(project, [unit(data)], catalog);
const asFree = (s) => ({ documentType: 'free', state: s });
for (const row of templates)
  for (const free of [false, true])
    test('preflight preserves cuts/BOM and input ' + row[1] + ' free=' + free, () => {
      const d = bound(row[1]),
        data = free ? asFree(fromCabinetDocument(d)) : d,
        u = unit(data),
        before = structuredClone({ project, u, catalog });
      const expected = collectWorkspaceCuts(project, u),
        actual = prepare(data);
      assert.ok(actual.ok, JSON.stringify(actual.issues));
      assert.deepEqual(actual.rows, expected);
      const parts = free ? calculateFreeDesign(data.state).parts : calculateDesign(data).parts;
      assert.deepEqual(
        actual.accessories,
        accessoryBill(free ? data.state : data.model, parts).map((a) => ({
          ...a,
          unitCode: u.code,
          unitName: u.name,
        })),
      );
      assert.deepEqual({ project, u, catalog }, before);
    });
for (const back of ['overlay', 'groove'])
  for (const mode of ['open', 'door', 'drawer', 'sliding'])
    for (const mount of ['inset', 'full-overlay'])
      test(`measured cell gaps ${back}/${mode}/${mount}`, () => {
        let s = createFreeCabinet({ W: 900, H: 1200, D: 600 });
        s = configureBack(s, { mode: back, groove: 8, setback: 10 });
        if (['open', 'door'].includes(mode)) s = addSpaceBoards(s, freeSpaces(s)[0].id, 'shelf', 2);
        s = configureCell(s, freeSpaces(s)[0].id, {
          mode,
          mount,
          drawers: 2,
          doors: 1,
          clearanceVersion: 2,
        });
        const r = prepare(asFree(defaultBindFree(s, catalog)));
        assert.ok(r.ok, JSON.stringify(r.issues));
        assert.ok(r.measurements.length > 0);
      });
function fixture() {
  const s = fromCabinetDocument(bound('baseShelves2')),
    r = calculateFreeDesign(s);
  const rows = collectWorkspaceCuts(project, unit(asFree(s)));
  const meshes = new Map(
    displayScene({ ...s, panels: r.parts }, (p) => p, { hardware: false })
      .filter((p) => p.wood)
      .map((p) => [p.id, displayPartMesh(p, s, {}).mesh.points]),
  );
  return { s, parts: r.parts, rows, meshes };
}
test('independent physical dimensions: frame 600 x 720 x 560, one L-low band only', () => {
  const d = createTemplateDesign('base1');
  Object.assign(d.model, { W: 600, H: 720, D: 560, T: 18, E: 1, openTop: false });
  d.overrides.left = { sides: { top: true, bottom: false, left: false, right: false } };
  const r = prepare(d);
  assert.ok(r.ok, JSON.stringify(r.issues));
  const side = r.rows.find((p) => p.id === 'left');
  assert.deepEqual([side.finalL, side.finalW, side.L, side.W, side.T], [720, 560, 719, 560, 18]);
});
test('cut rounding allowance is not used to accept a physical clearance smaller than specified', () => {
  assert.equal(
    auditClearances([{ actual: 1.9999, required: 2, label: 'synthetic', partIds: ['A'] }]).length,
    1,
  );
  assert.equal(
    auditClearances([{ actual: 2 - 1e-10, required: 2, label: 'floating', partIds: ['A'] }]).length,
    0,
  );
});
for (const change of [
  'double-band',
  'wrong-edge',
  'wrong-thickness',
  'missing-row',
  'duplicate-row',
  'wrong-grain',
  'wrong-mesh',
  'nonfinite-final',
  'nonfinite-position',
])
  test('reject deliberate ' + change, () => {
    const f = fixture(),
      expectedRows = structuredClone(f.rows),
      p = f.rows.find((p) => p.cut && p.edges.top);
    if (change === 'double-band') p.L -= p.edgeMm;
    if (change === 'wrong-edge') {
      p.edges.top = false;
      p.edges.left = true;
    }
    if (change === 'wrong-thickness') p.T += 1;
    if (change === 'missing-row') f.rows.pop();
    if (change === 'duplicate-row') f.rows.push(structuredClone(p));
    if (change === 'wrong-grain') p.grain = p.grain === 'L' ? 'W' : 'L';
    if (change === 'wrong-mesh')
      f.meshes.set(
        p.id,
        f.meshes.get(p.id).map((q) => [q[0] + 1, q[1], q[2]]),
      );
    if (change === 'nonfinite-final') p.finalL = NaN;
    if (change === 'nonfinite-position') f.parts.find((q) => q.id === p.id).x = NaN;
    const r = auditCuttingAssembly({ ...f, expectedRows });
    assert.ok(r.length, change);
  });
test('non-overlapping fixed source front with only 1mm clearance fails the declared 2mm requirement', () => {
  const s = fromCabinetDocument(bound('base1'));
  s.sourceDocument.model.mount = 'inset';
  // Resolve after changing the declared mounting mode, then apply an explicit fixed piece edit.
  let q = fromCabinetDocument(s.sourceDocument);
  const b = q.layout.boards.find((p) => p.meta?.role === 'face');
  b.binding = 'fixed';
  b.x -= 1;
  const result = calculateFreeDesign(q);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.collisions, []);
  const r = prepare(asFree(q));
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((e) => e.code === 'CLEARANCE'));
  const left = r.measurements.find((m) => m.label === 'حد خلوص الواجهة الخاصة x');
  assert.equal(left.actual, -1);
});
test('actual inset shelf/front gap is 2mm; 1mm fails without overlap', () => {
  let s = createFreeCabinet({ W: 600, H: 720, D: 560 });
  s = configureCell(s, freeSpaces(s)[0].id, {
    mode: 'door',
    mount: 'inset',
    gap: 2,
    clearanceVersion: 2,
  });
  s = addSpaceBoards(s, freeRegions(s)[0].id, 'shelf', 1);
  const parts = calculateFreeDesign(s).parts,
    shelf = parts.find((p) => p.layoutKind === 'shelf'),
    front = parts.find((p) => p.cellId && p.meta?.role === 'face');
  assert.equal(shelf.z - front.z - front.d, 2);
  shelf.z -= 1;
  shelf.d += 1;
  const m = clearanceMeasurements(s, parts);
  assert.ok(auditClearances(m).some((e) => e.evidence.actual === 1 && e.evidence.required === 2));
});
test('support moves into a 2mm inset clearance but stays 1mm clear: measured support check fails', () => {
  const d = bound('base1');
  d.model.mount = 'inset';
  const s = fromCabinetDocument(d),
    parts = calculateFreeDesign(s).parts;
  const left = parts.find((p) => p.layoutKind === 'sideL');
  left.w += 1;
  const issues = auditClearances(clearanceMeasurements(s, parts));
  assert.ok(
    issues.some((e) => e.evidence.label === 'خلوص فعلي مع الدعامة x' && e.evidence.actual === 1),
  );
});
test('drawer side clearance is measured as 12.5mm and a 1mm box shift is rejected without overlap', () => {
  const s = fromCabinetDocument(bound('drawer3')),
    parts = calculateFreeDesign(s).parts;
  const side = parts.find((p) => p.id.endsWith('_0SideL'));
  assert.equal(side.x - 18, 12.5);
  side.x += 1;
  const issues = auditClearances(clearanceMeasurements(s, parts));
  assert.ok(issues.some((e) => e.evidence.exact && e.evidence.label === 'خلوص فعلي مع الدعامة x'));
});
test('a smaller explicitly fixed door retaining all minimum clearances remains valid', () => {
  const s = fromCabinetDocument(bound('base1'));
  const p = s.layout.boards.find((p) => p.meta?.role === 'face');
  p.binding = 'fixed';
  p.x += 1;
  p.w -= 2;
  const r = prepare(asFree(s));
  assert.ok(r.ok, JSON.stringify(r.issues));
});
test('missing generic supplier/drilling patterns and unknown accessory prices do not block valid cuts', () => {
  const r = prepare(bound('drawer3'));
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.ok(r.accessories.length);
  assert.ok(r.rows.every((p) => !p.machining?.length));
});
test('fitting without cutout reference is advisory and does not invent a cut', () => {
  const d = backupCases().find((c) => c.key === 'fitting').items[0].data;
  delete d.model.fitting.cutout;
  const r = prepare(d);
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.ok(r.issues.some((e) => e.severity === 'warning'));
  assert.ok(r.rows.every((p) => !p.code.includes('fitting')));
});
test('invalid assembly blocks issuing but leaves unit, saved orders and dimensions unchanged', () => {
  const d = bound('base2');
  Object.assign(d.model, { openTop: false, extraRails: 1 });
  const u = unit(d),
    p = { ...project, orders: [{ id: 'old', parts: [{ L: 111 }], status: 'unchanged' }] };
  const before = structuredClone({ p, u });
  const r = prepareManufacturing(p, [u], catalog);
  assert.equal(r.ok, false);
  assert.deepEqual({ p, u }, before);
});
test('mixed units retain unique full codes and deliberate duplicate unit identity is rejected', () => {
  const a = unit(bound('base1')),
    b = { ...unit(bound('drawer3')), id: 'second', code: 'U02' };
  const r = prepareManufacturing(project, [a, b], catalog);
  assert.ok(r.ok);
  assert.equal(new Set(r.rows.map((p) => p.code)).size, r.rows.length);
  assert.equal(prepareManufacturing(project, [a, a], catalog).ok, false);
});
test('all five backup fixtures including explicit joints and drilling remain issuable', () => {
  for (const c of backupCases()) {
    const units = c.items.map((x, i) => ({ ...unit(x.data), id: 'id-' + i, code: 'U' + i })),
      before = structuredClone(units);
    const r = prepareManufacturing(project, units, catalog);
    assert.ok(r.ok, JSON.stringify(r.issues));
    assert.deepEqual(units, before);
  }
});
test('all 567 catalogue size variations pass the new free-workspace gate', () => {
  let accepted = 0;
  for (const t of templates)
    for (const axis of ['W', 'H', 'D'])
      for (const factor of [0.9, 1, 1.1]) {
        const d = bound(t[1]);
        d.model[axis] *= factor;
        const r = prepare(asFree(fromCabinetDocument(d)));
        assert.ok(r.ok, t[1] + '/' + axis + '/' + factor + JSON.stringify(r.issues));
        accepted++;
      }
  assert.equal(accepted, 567);
});
test('search quality and price do not stale a physically identical historical cut plan', () => {
  const a = {
    sheetL: 2440,
    sheetW: 1220,
    kerf: 3,
    trim: 10,
    stock: [{ id: 'S', L: 2440, W: 1220, cost: null }],
  };
  const b = { ...structuredClone(a), quality: 'advanced', engineVersion: 2 };
  b.stock[0].cost = 123;
  assert.ok(sameCutSettings(a, b));
  b.kerf = 4;
  assert.equal(sameCutSettings(a, b), false);
});
test('three frozen pilot cases keep 7/23/9 parts and the first shelf retains its declared 2mm rear clearance', () => {
  for (const [name, n] of [
    ['01-grooved-back', 7],
    ['02-three-drawers', 23],
    ['03-blind-corner', 9],
  ]) {
    const text = readFileSync(
      new URL('../../pilot/v1.18.2/' + name + '.unit.json', import.meta.url),
      'utf8',
    );
    const r = prepare(JSON.parse(text).items[0].data);
    assert.ok(r.ok, JSON.stringify(r.issues));
    assert.equal(r.rows.length, n);
    if (name.startsWith('01'))
      assert.ok(
        r.measurements.some(
          (m) => m.label === 'خلوص فعلي مع الدعامة z' && m.actual === 2 && m.required === 2,
        ),
      );
  }
});
function packed() {
  const r = prepare(bound('base1')),
    settings = {
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 10,
      grainLock: false,
      mode: 'workshop',
      stock: stockFromParts(r.rows),
    };
  return { parts: r.rows, settings, layouts: nestOrder(r.rows, settings) };
}
test('valid 3mm kerf nesting passes and order is not mutated', () => {
  const o = packed(),
    before = structuredClone(o);
  assert.ok(preflightNesting(o).ok);
  assert.deepEqual(o, before);
});
for (const change of [
  'missing',
  'duplicate',
  'size',
  'grain',
  'kerf',
  'tree',
  'material',
  'rotation',
])
  test('pre-export nesting rejects deliberate ' + change, () => {
    const o = packed(),
      p = o.layouts[0].placements[0];
    if (change === 'missing') o.layouts[0].placements.pop();
    if (change === 'duplicate') o.layouts[0].placements.push(structuredClone(p));
    if (change === 'size') p.L -= 1;
    if (change === 'grain') o.layouts[0].grain = o.layouts[0].grain === 'L' ? 'W' : 'L';
    if (change === 'kerf') o.settings.kerf = 20;
    if (change === 'tree') o.layouts[0].cuts[0].at += 1;
    if (change === 'material') o.layouts[0].T += 1;
    if (change === 'rotation') p.rotated = !p.rotated;
    assert.equal(preflightNesting(o).ok, false, change);
  });
