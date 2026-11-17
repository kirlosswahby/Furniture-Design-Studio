import { accessoryBill } from '../../src/engine/accessories.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  freeRegions,
  freeSpaces,
  configureCell,
  resolveFreeLayout,
  configureSharedFront,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { resizePiece } from '../../src/engine/piece-resize.js';
import { slidingSettings } from '../../src/engine/sliding-front.js';
import { reviewDesign } from '../../src/engine/workshop.js';
import { displayScene } from '../../src/rendering/free-scene.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
const state = (id = 'baseShelves2') =>
  fromCabinetDocument(defaultBindCabinet(createTemplateDesign(id), initialCatalog()));
const rows = (s) =>
  collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'Synthetic', data: { documentType: 'free', state: s } },
  );
for (const anchor of ['auto', 'high', 'low', 'center'])
  test('resize desk rear rail preserves edge bands: ' + anchor, () => {
    const s = state('studyDeskDrawBoth'),
      p = s.panels.find((p) => p.templateId === 'deskRearRail');
    assert.ok(p);
    const next = resizePiece(s, p.id, 'h', p.h + 40, anchor),
      q = next.panels.find((q) => q.id === p.id);
    assert.equal(q.h, p.h + 40);
    assert.deepEqual(q.edges, p.edges);
    assert.equal(q.y, p.y - (anchor === 'low' ? 0 : anchor === 'center' ? 20 : 40));
    if (anchor === 'auto') assert.deepEqual(calculateFreeDesign(next).collisions, []);
    assert.deepEqual(
      s.panels.find((q) => q.id === p.id),
      p,
    );
  });
test('shelf front trim preserves all edge choices and subtracts band once', () => {
  const s = state(),
    p = s.panels.find((p) => p.layoutKind === 'shelf');
  const n = resizePiece(s, p.id, 'd', p.d - 50, 'high'),
    q = n.panels.find((q) => q.id === p.id);
  assert.equal(q.z + q.d, p.z + p.d);
  assert.deepEqual(q.edges, p.edges);
  const r = rows(n).find((r) => r.id === p.id),
    c = calculateFreeDesign(n).cuts.find((c) => c.id === p.id);
  assert.equal(r.L, c.cut[0]);
  assert.equal(r.W, c.cut[1]);
});
for (const count of [2, 3, 4, 6])
  test('sliding coverage/overlap and stable fit ' + count, () => {
    const s = state(),
      area = freeRegions(s)[0],
      n = configureCell(s, area.id, {
        mode: 'sliding',
        slidingCount: count,
        trackCount: 2,
        handle: 'none',
      });
    const fs = n.panels.filter((p) => p.meta?.sliding).sort((a, b) => a.x - b.x);
    assert.equal(fs.length, count);
    assert.ok(Math.abs(fs.at(-1).x + fs.at(-1).w - area.x - area.w + 2) < 0.01);
    for (let i = 1; i < count; i++)
      assert.ok(Math.abs(fs[i - 1].x + fs[i - 1].w - fs[i].x - 30) < 0.01);
    const r = calculateFreeDesign(n);
    assert.deepEqual(r.issues, []);
    assert.deepEqual(r.collisions, []);
    assert.deepEqual(resolveFreeLayout(n).panels, n.panels);
    const shelf = n.panels.find((p) => p.id === 'TP_shelf_b0t0c0_0');
    assert.equal(shelf.z, 82);
    assert.equal(shelf.z + shelf.d, 560);
    const next = configureCell(n, area.id, { trackDepth: 100 });
    assert.equal(next.panels.find((p) => p.id === shelf.id).z, 102);
    for (const p of s.panels.filter((p) =>
      ['top', 'bottom', 'rail', 'sideL', 'sideR'].includes(p.layoutKind),
    ))
      assert.deepEqual(
        next.panels.find((q) => q.id === p.id),
        p,
      );
    const decoded = validateFreeData(
      decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 13, state: n })),
    );
    assert.deepEqual(rows(decoded), rows(n));
  });
test('invalid system dimensions and count reject clearly', () => {
  for (const p of [
    { slidingCount: 1 },
    { trackCount: 7 },
    { trackDepth: NaN },
    { slidingOverlap: -1 },
  ])
    assert.throws(() => slidingSettings(p));
  const s = state(),
    id = freeRegions(s)[0].id;
  for (const p of [{ trackDepth: 30 }, { slidingOverlap: 500 }, { slidingTopGap: 900 }])
    assert.throws(() => configureCell(s, id, { mode: 'sliding', ...p }));
});
test('sliding has no hinges/drilling, optional kit BOM and raw cut nesting stays valid', () => {
  const s = state(),
    ref = {
      ...initialCatalog().accessories[0],
      kind: 'sliding',
      code: 'ACC-0005',
      name: 'Synthetic sliding kit',
      lengthMm: null,
      price: 20,
    };
  const n = configureCell(s, freeRegions(s)[0].id, {
    mode: 'sliding',
    handle: 'none',
    slidingRef: ref,
  });
  const r = calculateFreeDesign(n);
  const faceIds = n.panels.filter((p) => p.meta?.sliding).map((p) => p.id),
    mesh = displayScene(n, (p) => p);
  assert.ok(!mesh.some((p) => faceIds.includes(p.owner?.id) && p.hardware?.startsWith('hinge')));
  assert.equal(mesh.filter((p) => p.hardware === 'sliding-track').length, 2);
  assert.equal(accessoryBill(n, r.parts).find((a) => a.code === ref.code)?.quantity, 1);
  assert.ok(!reviewDesign(n).machining.some((o) => faceIds.includes(o.partId)));
  const cuts = rows(n),
    settings = { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10, stock: stockFromParts(cuts) };
  validateSheetPlan(nestOrder(cuts, settings), cuts, settings);
});
test('shared sliding spans internal cells and trims dividers without changing head/base', () => {
  const s = state(),
    ids = freeSpaces(s).map((c) => c.id),
    n = configureSharedFront(s, ids, { mode: 'sliding', handle: 'none' });
  assert.equal(n.panels.filter((p) => p.meta?.sliding).length, 2);
  assert.ok(!n.panels.some((p) => p.templatePart && p.meta?.role === 'face'));
  assert.ok(
    n.panels.filter((p) => ['shelf', 'divider'].includes(p.layoutKind)).every((p) => p.z === 82),
  );
  assert.deepEqual(calculateFreeDesign(n).collisions, []);
  assert.deepEqual(resolveFreeLayout(n).panels, n.panels);
});
test('fixed boards are not silently resized for sliding', () => {
  const s = state(),
    p = s.panels.find((p) => p.layoutKind === 'shelf');
  const fixed = resizePiece(s, p.id, 'd', p.d - 1, 'high');
  assert.throws(() => configureCell(fixed, freeRegions(fixed)[0].id, { mode: 'sliding' }), /مثبتة/);
});
test('reserved clearance is configurable including zero, not hard-coded inset gap', () => {
  for (const clearance of [0, 7]) {
    const s = state(),
      n = configureCell(s, freeRegions(s)[0].id, { mode: 'sliding', trackClearance: clearance });
    assert.equal(n.panels.find((p) => p.id === 'TP_shelf_b0t0c0_0').z, 80 + clearance);
  }
});
test('shared sliding preserves band choices in automatic-edge workspace', () => {
  const s = resolveFreeLayout({ ...state(), autoEdgeVersion: 1 }),
    n = configureSharedFront(
      s,
      freeSpaces(s).map((c) => c.id),
      { mode: 'sliding', handle: 'none' },
    );
  for (const p of s.panels.filter((p) => ['shelf', 'divider'].includes(p.layoutKind)))
    assert.deepEqual(n.panels.find((q) => q.id === p.id).edges, p.edges);
});
test('whole split shelf uses logical board dimensions when anchored at far edge', async () => {
  const { createFreeCabinet, addSpaceBoards, logicalBoards } = await import(
    '../../src/engine/free-layout.js'
  );
  const s = addSpaceBoards(
      addSpaceBoards(createFreeCabinet(), null, 'shelf', 1),
      null,
      'divider',
      1,
    ),
    p = s.panels.find((p) => p.layoutKind === 'shelf'),
    raw = logicalBoards(s).find((b) => b.id === p.sourceId);
  const n = resizePiece(s, p.id, 'w', raw.w - 20, 'high'),
    q = logicalBoards(n).find((b) => b.id === p.sourceId);
  assert.equal(q.x + q.w, raw.x + raw.w);
  assert.equal(q.w, raw.w - 20);
});
test('explicit front anchor uses actual recessed single-part front', () => {
  const s = state(),
    n = configureCell(s, freeRegions(s)[0].id, { mode: 'sliding', handle: 'none' }),
    p = n.panels.find((p) => p.id === 'TP_shelf_b0t0c0_0');
  const x = resizePiece(n, p.id, 'd', p.d - 20, 'low'),
    q = x.panels.find((q) => q.id === p.id);
  assert.equal(q.z, p.z);
  assert.equal(q.d, p.d - 20);
});
