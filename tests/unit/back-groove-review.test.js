import test from 'node:test';
import assert from 'node:assert/strict';
import { machiningGrooveIssues, localGrooves } from '../../src/engine/groove-review.js';
import { backStockReview, backSplitProposals } from '../../src/engine/back-stock-review.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  setPartSettings,
  configureBody,
} from '../../src/engine/free-layout.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { reviewDesign } from '../../src/engine/workshop.js';
const cat = initialCatalog(),
  make = (id) => fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), cat));
for (const id of ['wardrobe3', 'wardrobe4'])
  test('back proposals use real raw stock and preserve source ' + id, () => {
    const s = make(id),
      before = structuredClone(s),
      rows = backStockReview(s);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].fits, false);
    const proposals = backSplitProposals(s);
    assert.ok(proposals.length);
    assert.equal(proposals[0].count, 2);
    for (const p of proposals) {
      assert.ok(p.rows.every((r) => r.fits));
      assert.equal(p.rows.length, p.count);
      assert.ok(p.rows.every((r) => r.raw[1] <= 1200 && r.raw[0] <= 2420));
      assert.equal(p.seams.length, p.count - 1);
      const next = configureBody(s, { backSections: p.count });
      assert.equal(next.panels.filter((p) => p.layoutKind === 'back').length, p.count);
    }
    assert.deepEqual(s, before);
  });
test('stock checks grain, trim, no unknown stock proof, no double band deduction', () => {
  const s = make('base1'),
    before = structuredClone(s);
  const b = s.panels.find((p) => p.layoutKind === 'back');
  const r = backStockReview(s)[0];
  assert.equal(r.fits, true);
  assert.equal(r.raw[0], r.final[0]);
  assert.throws(() => backStockReview(s, -1));
  assert.deepEqual(s, before);
  // Pure synthetic boundary: current final dimensions are retained, only reference stock changes.
  const t = structuredClone(s);
  delete t.materialSet;
  delete t.sourceDocument.model.materialSet;
  t.partSettings ??= {};
  t.partSettings[b.id] = {
    woodRef: { ...b.woodRef, sheetL: r.raw[0] + 20, sheetW: r.raw[1] + 20 },
  };
  assert.equal(backStockReview(t, 10)[0].fits, true);
  assert.equal(backStockReview(t, 10.1)[0].fits, false);
});
const host = {
  id: 'host',
  name: 'Synthetic side',
  role: 'side',
  layoutKind: 'sideL',
  x: 0,
  y: 0,
  z: 0,
  w: 18,
  h: 500,
  d: 500,
};
const back = { id: 'back', layoutKind: 'back', x: 10, y: 0, z: 480, w: 500, h: 500, d: 8 };
const state = { backConfig: { mode: 'groove' }, panels: [host, back] };
const op = {
  id: 'h1',
  kind: 'drill',
  side: 'back',
  u: 100,
  v: 484,
  diameter: 4,
  depth: 5,
  note: '',
};
test('independent cylinder/void depth proof, opposite face, tangency and corner', () => {
  const before = structuredClone(state);
  assert.deepEqual(localGrooves(state, host)[0], {
    sourceId: 'back',
    u: 0,
    v: 480,
    t: 10,
    L: 500,
    W: 8,
    depth: 8,
    thickness: 18,
    normal: 'x',
    face: 'back',
  });
  assert.equal(machiningGrooveIssues(state, host, [op]).length, 1);
  assert.equal(machiningGrooveIssues(state, host, [{ ...op, side: 'front', depth: 5 }]).length, 0);
  assert.equal(machiningGrooveIssues(state, host, [{ ...op, side: 'front', depth: 10 }]).length, 0);
  assert.equal(machiningGrooveIssues(state, host, [{ ...op, side: 'front', depth: 11 }]).length, 1);
  assert.equal(machiningGrooveIssues(state, host, [{ ...op, v: 478 }]).length, 0);
  assert.equal(machiningGrooveIssues(state, host, [{ ...op, v: 478.1 }]).length, 1);
  assert.equal(
    machiningGrooveIssues({ ...state, backConfig: { mode: 'overlay' } }, host, [op]).length,
    0,
  );
  assert.deepEqual(state, before);
});
test('drawer groove warning is operation scoped and never blocks wood cuts', () => {
  let s = make('drawer3');
  const b = s.panels.find((p) => p.meta?.drawerGroove),
    p = s.panels.find((p) => p.meta?.orient === 'drawerSide' && p.id.endsWith('SideL'));
  assert.deepEqual(localGrooves(s, b), [], 'Drawer bottom is intact; only its hosts are routed');
  const grooves = localGrooves(s, p),
    g = grooves[0];
  assert.ok(g);
  const h = {
    id: 'audit-hole',
    kind: 'drill',
    side: g.face,
    u: 100,
    v: b.y - p.y + b.h / 2,
    diameter: 4,
    depth: 5,
    note: 'Synthetic test',
  };
  s = setPartSettings(s, p.id, { machining: [h] });
  const before = structuredClone(s);
  const u = {
    id: 'u',
    code: 'U01',
    revision: 1,
    name: 'Synthetic',
    data: { documentType: 'free', state: s },
  };
  const pre = prepareManufacturing({ id: 'p', code: 'P001' }, [u], cat);
  assert.equal(pre.ok, true);
  assert.ok(pre.rows.length);
  assert.ok(
    pre.issues.some(
      (i) =>
        i.code === 'DRILL_GROOVE' && i.severity === 'warning' && i.operationId === 'audit-hole',
    ),
  );
  assert.ok(reviewDesign(s).issues.some((i) => i.code === 'DRILL_GROOVE'));
  assert.deepEqual(s, before);
  // Wrong box never creates a routed volume.
  const unrelated = { ...b, id: 'unrelatedBottom' };
  assert.equal(
    localGrooves({ ...s, backConfig: { mode: 'overlay' } }, p, [p, unrelated]).length,
    0,
  );
});

test('split proposals never discard custom back operation/wood/band identity', () => {
  const s = make('wardrobe4'),
    id = s.panels.find((p) => p.layoutKind === 'back').id;
  s.partSettings = { [id]: { edges: { top: true } } };
  const before = structuredClone(s);
  assert.deepEqual(backSplitProposals(s), []);
  assert.deepEqual(s, before);
});

test('back grain changes fit even when area is sufficient', () => {
  const s = make('wardrobe4'),
    p = s.panels.find((p) => p.layoutKind === 'back');
  const w = { ...p.woodRef, code: 'MAT-9008', sheetL: 2400, sheetW: 1900, sheetGrain: 'L' };
  const along = setPartSettings(s, p.id, { woodRef: w, grain: 'L' });
  const across = setPartSettings(s, p.id, { woodRef: w, grain: 'W' });
  assert.equal(backStockReview(along)[0].fits, true);
  assert.equal(backStockReview(across)[0].fits, false);
});
test('top-panel groove uses Y thickness and X/Z coordinates, independent of camera', () => {
  const p = {
    id: 'top',
    name: 'Synthetic top',
    role: 'horizontal',
    layoutKind: 'top',
    x: 0,
    y: 0,
    z: 0,
    w: 600,
    h: 18,
    d: 500,
  };
  const b = { id: 'back', layoutKind: 'back', x: 0, y: 10, z: 480, w: 600, h: 500, d: 8 };
  const state = { panels: [p, b], backConfig: { mode: 'groove' } };
  const g = localGrooves(state, p)[0];
  assert.equal(g.normal, 'y');
  assert.equal(g.depth, 8);
  assert.equal(
    machiningGrooveIssues(state, p, [{ ...op, u: 100, v: 484, side: 'back' }]).length,
    1,
  );
  assert.equal(
    machiningGrooveIssues(state, p, [{ ...op, u: 100, v: 484, side: 'front' }]).length,
    0,
  );
});

test('source geometry overrides and removed back IDs are never discarded by suggestions', () => {
  for (const patch of [
    { overrides: { back: { w: 1700 } } },
    { deletedParts: ['back0'] },
    { cutExcluded: ['back0'] },
  ]) {
    const s = make('wardrobe4');
    Object.assign(s.sourceDocument, patch);
    assert.deepEqual(backSplitProposals(s), []);
  }
});
