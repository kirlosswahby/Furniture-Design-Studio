import { clearanceMeasurements } from '../../src/engine/clearance-preflight.js';
import {
  createFreeCabinet,
  addSpaceBoards,
  freeSpaces,
  configureSharedFront,
} from '../../src/engine/free-layout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fitDrawerVertical, drawerSupportGaps } from '../../src/engine/drawer-vertical.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { fromCabinetDocument, resolveFreeLayout } from '../../src/engine/free-layout.js';
import { setSelectedDoorHinge } from '../../src/engine/door-selection.js';
import { decodeFreeBackup, unitBackupVersion } from '../../src/storage/backups.js';
test('vertical fit preserves maximum box height and changes no lateral dimensions', () => {
  assert.deepEqual(
    fitDrawerVertical({
      by: 32,
      height: 267.3,
      under: 8,
      floor: 18,
      ceiling: 1309.2,
      faceBottom: 2,
      faceTop: 329.3,
      minHeight: 23,
    }),
    { by: 46, height: 267.3 },
  );
  assert.throws(() =>
    fitDrawerVertical({
      by: 0,
      height: 50,
      under: 8,
      floor: 0,
      ceiling: 50,
      faceBottom: 0,
      faceTop: 50,
      minHeight: 23,
    }),
  );
});
test('selected native door retains identity and leaves the neighbouring hinge unchanged', () => {
  const s = fromCabinetDocument(createTemplateDesign('base2'));
  const id = s.panels.find((p) => p.meta?.role === 'face').id;
  const next = setSelectedDoorHinge(s, id, 'left');
  assert.equal(next.panels.find((p) => p.id === id).meta.hinge, 'left');
  assert.deepEqual(
    next.panels
      .filter((p) => p.id !== id)
      .map((p) => [p.id, p.x, p.y, p.z, p.w, p.h, p.d, p.meta?.hinge]),
    s.panels
      .filter((p) => p.id !== id)
      .map((p) => [p.id, p.x, p.y, p.z, p.w, p.h, p.d, p.meta?.hinge]),
  );
  assert.throws(() => decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 17, state: next })));
  assert.deepEqual(
    decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 18, state: next })).panels,
    next.panels,
  );
  const native = createTemplateDesign('drawer3');
  native.model.drawerVerticalMin = 20;
  assert.equal(unitBackupVersion([{ data: native }]), 15);
});

test('shared door direction keeps its full cell coverage and shelf IDs', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1);
  s = configureSharedFront(
    s,
    freeSpaces(s).map((c) => c.id),
    { mode: 'door', mount: 'overlay', doors: 1, gap: 2 },
  );
  const id = s.panels.find((p) => p.meta?.role === 'face').id;
  const n = setSelectedDoorHinge(s, id, 'left');
  assert.deepEqual(n.layout.cells, s.layout.cells);
  assert.deepEqual(
    n.panels.map((p) => p.id),
    s.panels.map((p) => p.id),
  );
  assert.equal(n.panels.find((p) => p.id === id).meta.hinge, 'left');
});

test('preflight measures a19mm gap as failure even without any overlap', () => {
  let s = fromCabinetDocument(createTemplateDesign('drawer3'));
  s.sourceDocument.model.drawerVerticalMin = 20;
  s = resolveFreeLayout(s);
  assert.ok(drawerSupportGaps(s.panels).every((g) => g.gap >= 20 - 0.001));
  const ps = structuredClone(s.panels);
  const first = ps.filter((p) => p.meta?.role === 'drawerbox').sort((a, b) => a.y - b.y)[0];
  const key = first.id.replace(/(SideL|SideR|Front|Back|Bottom)$/, '');
  for (const p of ps.filter((p) => p.meta?.role === 'drawerbox' && p.id.startsWith(key))) p.y -= 1;
  assert.ok(
    clearanceMeasurements(s, ps).some(
      (m) => m.label.includes('خلوص رأسي') && m.actual < 20 && m.required === 20,
    ),
  );
});

test('component copy preserves a shared per-leaf hinge rather than reverting to cell default', async () => {
  const { captureComponent, applyComponent } = await import(
    '../../src/engine/design-components.js'
  );
  let s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1);
  s = configureSharedFront(
    s,
    freeSpaces(s).map((c) => c.id),
    { mode: 'door', mount: 'overlay', doors: 1, gap: 2 },
  );
  const face = s.panels.find((p) => p.meta?.role === 'face');
  s = setSelectedDoorHinge(s, face.id, 'left');
  const component = captureComponent(s, s.layout.cells[0].space, 'Synthetic');
  assert.deepEqual(component.leafHinges, ['left']);
  let n = createFreeCabinet();
  n = applyComponent(n, freeSpaces(n)[0].id, component);
  assert.equal(n.panels.find((p) => p.meta?.role === 'face').meta.hinge, 'left');
  const blocked = structuredClone(s);
  blocked.panels.find((p) => p.id === face.id).meta.blindFixed = true;
  assert.throws(() => setSelectedDoorHinge(blocked, face.id, 'right'));
});

test('desk bank drawers use the same vertical fit without altering slide clearance', () => {
  const d = createTemplateDesign('studyDeskDrawBoth');
  d.model.workshopVersion = 1;
  d.model.drawerVerticalMin = 20;
  d.model.deskCells.left.drawerBottomMode = 'under';
  d.model.deskCells.left.drawerBottomOffset = 5;
  const s = fromCabinetDocument(d);
  assert.ok(drawerSupportGaps(s.panels).every((g) => g.gap >= 20 - 0.001));
  assert.equal(s.sourceDocument.model.deskCells.left.drawerBottomOffset, 5);
  const sides = s.panels.filter((p) => p.meta?.orient === 'drawerSide');
  assert.ok(sides.every((p) => p.w === 18));
});
