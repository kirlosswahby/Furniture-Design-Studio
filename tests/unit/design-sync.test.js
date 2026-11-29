import { createTemplateDesign } from '../../src/domain/template-design.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { fromCabinetDocument, freeRegions } from '../../src/engine/free-layout.js';
import { updateSourceCell } from '../../src/engine/source-cell-edit.js';
import { upgradeRearGap, upgradeStoredRearGaps } from '../../src/application/rear-gap-upgrade.js';
import { pointDistance, pickMeasurePoint } from '../../src/engine/point-measurement.js';
import { woodDepth, setWoodDepth } from '../../src/engine/depth-reference.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
import { createStorageRepository, storageKeys } from '../../src/storage/repository.js';
const make = (id) =>
  fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), initialCatalog()));
test('source hinge edit preserves face identities and unrelated bay', () => {
  const s = make('base2'),
    a = freeRegions(s).find((a) => a.id === 'SOURCE_1');
  assert.ok(a);
  assert.ok(a.sourceFaces.every((id) => id.includes('_b1')));
  const before = structuredClone(s),
    n = updateSourceCell(s, a.id, { hinge: 'right' });
  assert.deepEqual(
    n.panels.map((p) => p.id),
    s.panels.map((p) => p.id),
  );
  for (const p of n.panels.filter((p) => p.meta?.role === 'face')) {
    const old = s.panels.find((q) => q.id === p.id);
    assert.equal(p.meta.hinge, a.sourceFaces.includes(p.id) ? 'right' : old.meta.hinge);
    assert.deepEqual([p.x, p.y, p.z, p.w, p.h, p.d], [old.x, old.y, old.z, old.w, old.h, old.d]);
  }
  assert.deepEqual(s, before);
});
test('rear contact migration and protected envelope', () => {
  const s = make('wardrobe3');
  s.sourceDocument.model.interiorRearGap = 2;
  const n = upgradeRearGap({ documentType: 'free', state: s }).state,
    b = n.panels.find((p) => p.layoutKind === 'back');
  for (const p of n.panels.filter((p) => p.layoutKind === 'divider'))
    assert.ok(Math.abs(p.z + p.d - b.z) < 1e-5);
  assert.throws(() => decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 16, state: n })));
  assert.equal(
    decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 17, state: n })).sourceDocument.model
      .interiorRearGap,
    0,
  );
});
test('stored upgrade backs up originals and never traverses captured orders', () => {
  const s = make('base2');
  delete s.sourceDocument.model.interiorRearGap;
  const order = {
    id: 'old',
    units: [{ data: { documentType: 'free', state: structuredClone(s) } }],
  };
  const db = new Map([
    [
      storageKeys.projects,
      JSON.stringify([
        {
          code: 'P001',
          units: [{ code: 'U01', revision: 3, data: { documentType: 'free', state: s } }],
          orders: [order],
        },
      ]),
    ],
  ]);
  const repo = createStorageRepository({
    getItem: (k) => db.get(k) ?? null,
    setItem: (k, v) => db.set(k, v),
  });
  const report = upgradeStoredRearGaps(repo);
  assert.ok(report.changed > 0);
  const p = repo.readJson(storageKeys.projects)[0];
  assert.deepEqual(p.orders, [order]);
  assert.equal(p.units[0].revision, 4);
  assert.ok(repo.readJson(report.backupKey)[storageKeys.projects]);
  assert.deepEqual(upgradeStoredRearGaps(repo), report);
});
test('overall depth uses closed wood geometry and adjusts body without handles', () => {
  const s = make('base2'),
    d = woodDepth(s);
  assert.equal(d.total, d.body + 18 + 8);
  const n = setWoodDepth(s, 600, 'overall');
  assert.equal(n.D, 574);
  assert.equal(woodDepth(n).total, 600);
  assert.equal(s.D, d.body);
});
test('point measurements and orthographic interpolation', () => {
  assert.equal(pointDistance([0, 0, 0], [3, 4, 12]), 13);
  assert.equal(pointDistance([0, 0, 0], [3, 4, 12], 'z'), 12);
  const f = {
    id: 'p',
    vs: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ],
    world: [
      [0, 0, 10],
      [200, 0, 10],
      [200, 200, 10],
      [0, 200, 10],
    ],
  };
  assert.deepEqual(
    pickMeasurePoint([f], 25, 30, 1).point.map((v) => Number(v.toFixed(6))),
    [50, 60, 10],
  );
  assert.equal(pickMeasurePoint([f], 1, 1).kind, 'ركن');
  assert.equal(pickMeasurePoint([f], 50, 1).kind, 'منتصف حرف');
  assert.equal(pickMeasurePoint([f], 150, 150), null);
});

test('all current originals with zero rear gap preserve assembly and cut validity', async () => {
  const { templates } = await import('../../src/domain/templates.js');
  const { createCatalogTemplate: current } = await import(
    '../../src/application/current-template.js'
  );
  const { calculateFreeDesign } = await import('../../src/engine/free-designer.js');
  for (const [, id] of templates) {
    const s = fromCabinetDocument(defaultBindCabinet(current(id), initialCatalog()));
    const r = calculateFreeDesign(s);
    assert.deepEqual(r.issues, [], id);
    assert.deepEqual(r.collisions, [], id);
    assert.equal(s.sourceDocument.model.interiorRearGap, 0, id);
  }
});

test('rear upgrade never changes drawer-box clearances or dimensions', async () => {
  const { calculateDesign } = await import('../../src/engine/cabinet.js');
  const d = defaultBindCabinet(createTemplateDesign('drawer3'), initialCatalog());
  const before = calculateDesign(d).parts.filter((p) => p.kind === 'drawerbox');
  const next = upgradeRearGap(d);
  assert.deepEqual(
    calculateDesign(next).parts.filter((p) => p.kind === 'drawerbox'),
    before,
  );
  assert.equal(next.model.drawerRearClearance, d.model.drawerRearClearance);
});
test('front recess update preserves an explicit independent rear gap', async () => {
  const { setAssemblyClearances } = await import('../../src/engine/free-layout.js');
  const s = make('base2');
  s.rearClearance = 4;
  const next = setAssemblyClearances(s, 25);
  assert.equal(next.rearClearance, 4);
  assert.equal(next.frontRecess, 25);
});
test('backup failure prevents any document migration write', () => {
  const original = JSON.stringify([
    { id: 'old', name: 'Old', data: createTemplateDesign('base2') },
  ]);
  const db = new Map([[storageKeys.units, original]]);
  const repo = createStorageRepository({
    getItem: (k) => db.get(k) ?? null,
    setItem: (k, v) => {
      if (k.startsWith('furnitureStudioRearGapBackup')) throw Error('Synthetic quota');
      db.set(k, v);
    },
  });
  assert.throws(() => upgradeStoredRearGaps(repo));
  assert.equal(db.get(storageKeys.units), original);
  assert.equal(db.has('furnitureStudioRearGapUpgrade120'), false);
});

test('migration advances a matching draft revision but retains pre-existing stale revisions', () => {
  for (const revision of [3, 2]) {
    const state = make('base2'),
      project = {
        id: 'p',
        code: 'P001',
        units: [{ code: 'U01', revision: 3, data: { documentType: 'free', state } }],
        orders: [],
      };
    const map = new Map([
      [storageKeys.projects, JSON.stringify([project])],
      [
        'furnitureStudioWorkspaceDraftV1',
        JSON.stringify({
          version: 1,
          state,
          projectLink: { projectId: 'p', unitCode: 'U01', unitRevision: revision },
        }),
      ],
    ]);
    const repo = createStorageRepository({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
    });
    upgradeStoredRearGaps(repo);
    assert.equal(
      repo.readJson('furnitureStudioWorkspaceDraftV1').projectLink.unitRevision,
      revision === 3 ? 4 : 2,
    );
  }
});

test('source regeneration cannot resurrect fronts owned by a free replacement', async () => {
  const { configureCell, resolveFreeLayout } = await import('../../src/engine/free-layout.js');
  const { applyTemplateSource } = await import('../../src/engine/template-ownership.js');
  let s = make('base2');
  s = configureCell(s, 'SOURCE_1', {
    mode: 'door',
    doors: 1,
    mount: 'full-overlay',
    gap: 2,
    hinge: 'left',
    thickness: 18,
    clearanceVersion: 2,
    betweenGap: 2,
  });
  const d = structuredClone(s.sourceDocument);
  d.bayTiers[1][0].columns[0].doorCount = 2;
  const next = resolveFreeLayout(applyTemplateSource(s, d));
  assert.equal(next.panels.filter((p) => p.meta?.role === 'face').length, 2);
  assert.ok(next.generatedDeleted.includes('TP_face_b1t0c0_1'));
  assert.equal(next.panels.filter((p) => p.id.startsWith('FCC')).length, 1);
});

test('opening ownership survives changing a source door to open and back', async () => {
  const { freeSpaces } = await import('../../src/engine/free-layout.js');
  const s = make('base2');
  for (const ts of s.sourceDocument.bayTiers)
    for (const t of ts) for (const c of t.columns) c.shelves = 0;
  const { resolveFreeLayout } = await import('../../src/engine/free-layout.js');
  const base = resolveFreeLayout(s);
  const open = updateSourceCell(base, 'SOURCE_1', { mode: 'open' });
  assert.ok(open);
  assert.equal(open.panels.filter((p) => p.meta?.role === 'face').length, 1);
  const area = freeSpaces(open).find((a) => a.x > open.W / 2 - 5);
  assert.ok(area);
  const closed = updateSourceCell(open, area.id, { mode: 'door' });
  assert.ok(closed);
  assert.equal(closed.panels.filter((p) => p.meta?.role === 'face').length, 2);
  assert.equal(closed.panels.filter((p) => p.id.startsWith('FCC')).length, 0);
});

test('free equipment ownership does not swallow a manually deleted front in another bay', async () => {
  const { configureCell, resolveFreeLayout } = await import('../../src/engine/free-layout.js');
  const { applyTemplateSource } = await import('../../src/engine/template-ownership.js');
  let s = make('base2');
  s = configureCell(s, 'SOURCE_1', {
    mode: 'door',
    doors: 1,
    mount: 'full-overlay',
    gap: 2,
    hinge: 'left',
    thickness: 18,
    clearanceVersion: 2,
    betweenGap: 2,
  });
  s.generatedDeleted.push('TP_face_b0t0c0_0');
  s = resolveFreeLayout(s);
  const d = structuredClone(s.sourceDocument);
  d.bayTiers[0][0].columns[0].doorCount = 2;
  const out = resolveFreeLayout(applyTemplateSource(s, d));
  assert.ok(out.panels.some((p) => p.id === 'TP_face_b0t0c0_1'));
  assert.ok(!out.panels.some((p) => p.id === 'TP_face_b0t0c0_0'));
});

test('blind fixed faces are not editable cells; access hinge preserves actual source identity', () => {
  const s = make('blindBaseLeft'),
    regions = freeRegions(s);
  assert.ok(!regions.some((r) => r.sourceFaces?.some((id) => /blindFixed|blindFiller/.test(id))));
  const access = regions.find((r) => r.sourceFaces?.includes('TP_blindDoor'));
  assert.ok(access);
  const changed = updateSourceCell(s, access.id, { hinge: 'left' });
  assert.ok(changed);
  assert.equal(changed.panels.find((p) => p.id === 'TP_blindDoor').meta.hinge, 'left');
  assert.deepEqual(
    changed.panels.map((p) => p.id),
    s.panels.map((p) => p.id),
  );
});

test('rear gap applies to source dividers with both grooved and overlay backs', async () => {
  const { calculateFreeDesign } = await import('../../src/engine/free-designer.js');
  for (const back of ['groove', 'overlay'])
    for (const gap of [0, 3, 7]) {
      const d = createTemplateDesign('base2');
      d.model.back = back;
      d.model.interiorRearGap = gap;
      const s = fromCabinetDocument(defaultBindCabinet(d, initialCatalog())),
        parts = calculateFreeDesign(s).parts,
        b = parts.find((p) => p.layoutKind === 'back');
      for (const p of parts.filter((p) => p.layoutKind === 'divider'))
        assert.ok(Math.abs(b.z - p.z - p.d - gap) < 1e-5, back + ' ' + gap);
    }
});

test('all current catalogue units pass manufacturing preparation after rear-contact update', async () => {
  const { templates } = await import('../../src/domain/templates.js');
  const { createCatalogTemplate: current } = await import(
    '../../src/application/current-template.js'
  );
  const { prepareManufacturing } = await import('../../src/application/manufacturing-preflight.js');
  for (const [, id] of templates) {
    const state = fromCabinetDocument(defaultBindCabinet(current(id), initialCatalog()));
    const u = {
      id: 'u',
      code: 'U01',
      name: id,
      revision: 1,
      data: { documentType: 'free', state },
    };
    const r = prepareManufacturing({ id: 'p', code: 'P001' }, [u], initialCatalog());
    assert.equal(r.ok, true, id + ' ' + JSON.stringify(r.issues));
    assert.ok(r.rows.length, id);
  }
});

test('rear upgrade retains old literal desk binding records without treating them as banks', () => {
  const s = make('studyDeskDrawBoth');
  s.sourceDocument.model.deskCells['${prefix}slideClearance'] = 14;
  const d = upgradeRearGap({ documentType: 'free', state: s });
  assert.equal(d.state.sourceDocument.model.deskCells['${prefix}slideClearance'], 14);
  assert.equal(d.state.sourceDocument.model.interiorRearGap, 0);
});
