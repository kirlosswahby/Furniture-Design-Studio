import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCatalogTemplate,
  kitchenDefaults,
  kitchenElevation,
  validateKitchen,
} from '../../src/domain/kitchen.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { templates } from '../../src/domain/templates.js';
import {
  newFitting,
  withFitting,
  fittingOf,
  hasKitchenFeatures,
} from '../../src/domain/fittings.js';
import { fromCabinetDocument, resizeFreeDesign } from '../../src/engine/free-layout.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { accessoryBill } from '../../src/engine/accessories.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import { fittingVolumes, fittingIssues } from '../../src/engine/fitting-space.js';
import { fittingMeshes } from '../../src/rendering/fittings.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import {
  decodeUnitBackup,
  decodeFreeBackup,
  decodeLibraryBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
import { roomBackupVersion } from '../../src/domain/room-appliances.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
const doc = (id) => defaultBindCabinet(createCatalogTemplate(id), initialCatalog()),
  state = (id) => fromCabinetDocument(doc(id)),
  rows = (s) =>
    collectWorkspaceCuts(
      { code: 'P001' },
      { code: 'U01', name: 'Synthetic', data: { documentType: 'free', state: s } },
    );
test('original catalog has coordinated defaults in both destinations, historical factory remains unchanged', () => {
  const old = createTemplateDesign('wall2'),
    fresh = createCatalogTemplate('wall2');
  assert.equal(old.model.H, 700);
  assert.equal(fresh.model.H, 800);
  assert.equal(fresh.model.D, 350);
  assert.equal(kitchenElevation(kitchenDefaults), 1500);
  const b = createCatalogTemplate('base2');
  assert.equal(b.model.H, 720);
  assert.equal(b.model.baseHeight, 150);
  assert.equal(b.model.baseType, 'plinth');
  assert.equal(720 + 150 + 30, 900);
  const expectedDesk = createTemplateDesign('studyDeskDrawBoth');
  Object.assign(expectedDesk.model, { drawerBottomMode: 'groove', drawerBottomGroove: 8 });
  assert.deepEqual(createCatalogTemplate('studyDeskDrawBoth'), expectedDesk);
  assert.equal(createCatalogTemplate('sink').model.bays, 1);
  assert.equal(createCatalogTemplate('sink').bayTiers[0][0].columns[0].doorCount, 2);
});
test('preferences configure new originals without modifying existing documents', () => {
  const before = doc('base2'),
    kept = structuredClone(before),
    prefs = { ...kitchenDefaults, baseH: 740, wallH: 900, gap: 550 };
  assert.equal(createCatalogTemplate('base2', prefs).model.H, 740);
  assert.equal(createCatalogTemplate('wall2', prefs).model.H, 900);
  assert.deepEqual(before, kept);
  for (const p of [{ baseH: NaN }, { wallD: 0 }, { gap: 10000 }, { worktopD: 450, baseD: 560 }])
    assert.throws(() => validateKitchen({ ...kitchenDefaults, ...p }));
});
for (const t of templates.filter((t) => t[0] === 'kitchen'))
  test('current original calculations valid: ' + t[1], () => {
    const d = doc(t[1]),
      r = calculateDesign(d),
      s = fromCabinetDocument(d),
      free = calculateFreeDesign(s);
    assert.equal(r.error, '');
    assert.deepEqual(free.issues, []);
    assert.deepEqual(free.collisions, []);
    assert.ok(free.cuts.length);
    assert.ok(free.cuts.every((c) => c.cut.every((v) => v > 0)));
  });
for (const prefix of ['blindBase', 'blindWall'])
  test(
    'mirrored blind units have one connected bay, rectangular boards and matching dimensions ' +
      prefix,
    () => {
      const a = state(prefix + 'Left'),
        b = state(prefix + 'Right'),
        ap = calculateFreeDesign(a).parts,
        bp = calculateFreeDesign(b).parts;
      assert.equal(a.sourceDocument.model.bays, 1);
      assert.ok(!ap.some((p) => p.layoutKind === 'divider'));
      assert.equal(ap.filter((p) => p.layoutKind === 'shelf').length, 1);
      assert.equal(ap.find((p) => p.layoutKind === 'shelf').w, a.W - 2 * a.T);
      assert.equal(ap.filter((p) => p.meta?.blindFixed).length, 2);
      assert.equal(ap.filter((p) => p.meta?.role === 'face' && !p.meta.blindFixed).length, 1);
      assert.deepEqual(
        rows(a).map((r) => [r.L, r.W, r.T]),
        rows(b).map((r) => [r.L, r.W, r.T]),
      );
      for (const p of ap.filter((p) => p.meta?.role === 'face')) {
        const q = bp.find((q) => q.id === p.id);
        assert.ok(Math.abs(p.x + q.x + p.w - a.W) < 0.01);
      }
      const bom = accessoryBill(a, ap);
      assert.equal(
        bom.filter((x) => x.reference.kind === 'hinge').reduce((n, x) => n + x.quantity, 0),
        2,
      );
      assert.equal(
        bom.filter((x) => x.reference.kind === 'bar').reduce((n, x) => n + x.quantity, 0),
        1,
      );
      for (const p of displayScene(a, (p) => p).filter((p) => p.meta?.blindFixed))
        assert.deepEqual(
          displayPartMesh(p, a, { open: true }).mesh.points,
          displayPartMesh(p, a, {}).mesh.points,
        );
    },
  );
test('blind resize regenerates boards and rejects insufficient access', () => {
  const s = state('blindBaseLeft'),
    next = resizeFreeDesign(s, { W: 1200 }),
    r = calculateFreeDesign(next);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  assert.equal(r.parts.find((p) => p.id === 'TP_blindDoor').w, 596);
  assert.throws(() => resizeFreeDesign(s, { W: 700 }));
  assert.equal(s.W, 1100);
});
for (const type of ['sinkSingle', 'sinkDouble', 'hoodBuilt', 'hoodUnder'])
  test('equipment is separate display geometry and retains exact wood cuts ' + type, () => {
    const id = type.startsWith('sink') ? 'sink' : 'hood',
      s = state(id),
      before = structuredClone(s),
      f = newFitting(type, s),
      next = withFitting(s, f),
      meshes = fittingMeshes(next);
    assert.ok(meshes.length > 3);
    assert.ok(meshes.every((m) => !m.wood && m.fixture && m.fixed));
    assert.deepEqual(rows(next), rows(s));
    assert.deepEqual(s, before);
    assert.deepEqual(fittingOf(next), f);
    assert.deepEqual(fittingOf(next.sourceDocument), f);
    assert.ok(fittingVolumes(next).length === 1);
    assert.ok(
      fittingIssues(next, calculateFreeDesign(next).parts).some((s) => s.includes('لم تُحدد')),
    );
    if (type === 'sinkDouble')
      assert.equal(meshes.filter((p) => p.id.startsWith('fixture_floor')).length, 2);
    assert.deepEqual(rows(withFitting(next, null)), rows(s));
  });
test('fixture references, size, cutout and preserved dimensions on resize validate', () => {
  const s = state('sink'),
    f = newFitting('sinkSingle', s);
  for (const patch of [
    { W: NaN },
    { type: 'invented' },
    { cutout: { W: 700, D: 300, x: 0, z: 0, reference: 'source' } },
    { cutout: { W: 400, D: 300, x: 0, z: 0, reference: '' } },
  ])
    assert.throws(() => withFitting(s, { ...f, ...patch }));
  const n = withFitting(s, {
      ...f,
      cutout: { W: 560, D: 320, x: 120, z: 120, reference: 'User supplied template' },
    }),
    resized = resizeFreeDesign(n, { W: 400 });
  assert.equal(fittingOf(resized).W, 600);
  assert.ok(
    fittingIssues(resized, calculateFreeDesign(resized).parts).some((s) => s.includes('يتجاوز')),
  );
  assert.equal(rows(n).length, rows(s).length);
});
test('new features self-contained backup envelopes and older documents remain readable', () => {
  const d = withFitting(doc('sink'), newFitting('sinkSingle', doc('sink').model)),
    free = fromCabinetDocument(d),
    p = {
      id: 'P',
      code: 'P001',
      name: 'Synthetic',
      units: [{ id: 'U', code: 'U01', name: 'Sink', data: d }],
      orders: [],
    };
  assert.ok(hasKitchenFeatures(d));
  assert.equal(roomBackupVersion([p]), 10);
  assert.deepEqual(decodeUnitBackup(JSON.stringify({ version: 12, data: d }))[0].data, d);
  assert.throws(() => decodeUnitBackup(JSON.stringify({ version: 11, data: d })));
  assert.deepEqual(
    decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 14, state: free })),
    validateFreeData(free),
  );
  assert.throws(() => decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 13, state: free })));
  assert.equal(
    decodeLibraryBackup(
      JSON.stringify({ libraryVersion: 7, templates: [{ name: 'Sink', data: d }] }),
    ).length,
    1,
  );
  assert.throws(() =>
    decodeLibraryBackup(
      JSON.stringify({ libraryVersion: 6, templates: [{ name: 'Sink', data: d }] }),
    ),
  );
  assert.deepEqual(
    decodeProjectBackup(JSON.stringify({ projectVersion: 10, projects: [p] }))[0].units[0].data,
    d,
  );
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 9, projects: [p] })));
  assert.equal(
    decodeUnitBackup(JSON.stringify({ version: 8, data: createTemplateDesign('base2') })).length,
    1,
  );
});
test('blind board nesting retains every rectangular part and replayable guillotine cuts', () => {
  const parts = rows(state('blindBaseLeft')).filter((p) => p.cut),
    settings = {
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 0,
      mode: 'workshop',
      grainLock: false,
      offcutMin: 100,
    },
    result = nestOrder(parts, settings);
  validateSheetPlan(result, parts, settings);
  assert.equal(result.flatMap((s) => s.placements).length, parts.length);
});
