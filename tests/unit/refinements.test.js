import { receivesBackGroove } from '../../src/engine/free-geometry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import {
  fromCabinetDocument,
  removeFreeBoard,
  addSpaceBoards,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import {
  configureBack,
  configureCell,
  freeRegions,
  resizeFreeDesign,
  setBoardBinding,
  editFreeBoard,
  setPartSettings,
  resolveFreeLayout,
} from '../../src/engine/free-layout.js';
function kitchen() {
  let s = fromCabinetDocument(createTemplateDesign('base2'));
  for (const p of s.panels.filter((p) => p.layoutKind === 'divider')) s = removeFreeBoard(s, p.id);
  return s;
}
test('kitchen divider added after shelf ends below continuous rails and follows resizing', () => {
  let s = addSpaceBoards(addSpaceBoards(kitchen(), null, 'shelf', 1), null, 'divider', 1);
  const p = s.panels.find((p) => p.layoutKind === 'divider'),
    rail = s.panels.find((p) => p.id === 'TP_frontRail');
  assert.equal(p.y + p.h, rail.y);
  assert.deepEqual(calculateFreeDesign(s).collisions, []);
  s = editFreeBoard(s, p.id, { x: p.x + 10 });
  s = resizeFreeDesign(s, { H: 900 });
  assert.equal(s.panels.find((q) => q.id === p.id).y + s.panels.find((q) => q.id === p.id).h, 882);
});
test('fixed divider geometry does not silently fit after resizing', () => {
  let s = addSpaceBoards(kitchen(), null, 'divider', 1);
  const p = s.panels.find((p) => p.layoutKind === 'divider');
  s = setBoardBinding(s, p.id, 'fixed');
  s = resizeFreeDesign(s, { H: 500 });
  assert.equal(s.panels.find((q) => q.id === p.id).h, p.h);
  assert.ok(calculateFreeDesign(s).collisions.length);
});
test('grooved back accepts rear rail; auto rear bands differ from overlay and manual edits survive', () => {
  let s = configureBack(kitchen(), { mode: 'groove', groove: 8, setback: 10 });
  s = resolveFreeLayout({ ...s, autoEdgeVersion: 1 });
  assert.deepEqual(calculateFreeDesign(s).issues, []);
  assert.equal(
    receivesBackGroove(
      s,
      s.panels.find((p) => p.id === 'TP_rearRail'),
    ),
    true,
  );
  assert.equal(
    receivesBackGroove(
      s,
      s.panels.find((p) => p.id === 'TP_frontRail'),
    ),
    false,
  );
  const side = s.panels.find((p) => p.layoutKind === 'sideL');
  assert.equal(side.edges.right, true);
  s = setPartSettings(s, side.id, { edges: { ...side.edges, right: false } });
  s = resizeFreeDesign(s, { H: 850 });
  assert.equal(s.panels.find((p) => p.id === side.id).edges.right, false);
  assert.deepEqual(validateFreeData(s), s);
  let overlay = resolveFreeLayout({ ...kitchen(), autoEdgeVersion: 1 });
  assert.equal(overlay.panels.find((p) => p.layoutKind === 'sideL').edges.right, false);
});
test('source front can be replaced with free drawers without duplicate doors', () => {
  let s = fromCabinetDocument(createTemplateDesign('base1'));
  const r = freeRegions(s)[0];
  assert.ok(r.sourceFaces.length);
  s = configureCell(s, r.id, {
    mode: 'drawer',
    drawers: 2,
    mount: 'full-overlay',
    gap: 2,
    clearanceVersion: 2,
  });
  assert.ok(!s.panels.some((p) => p.templatePart && p.meta?.role === 'face'));
  assert.equal(s.panels.filter((p) => p.cellId && p.meta?.role === 'face').length, 2);
  assert.deepEqual(calculateFreeDesign(s).collisions, []);
  assert.deepEqual(validateFreeData(s), s);
});
test('rail joint clearance is deducted once at the linked divider ceiling', () => {
  let s = kitchen();
  s.layout.gap = 1;
  s = addSpaceBoards(s, null, 'divider', 1);
  const p = s.panels.find((p) => p.layoutKind === 'divider');
  assert.equal(p.y + p.h, 701);
});
test('partial manual band override leaves rear band free to follow back assembly', () => {
  let s = resolveFreeLayout({ ...kitchen(), autoEdgeVersion: 1 });
  const p = s.panels.find((p) => p.layoutKind === 'sideL');
  s = setPartSettings(s, p.id, { edges: { left: false } });
  s = configureBack(s, { mode: 'groove', groove: 8, setback: 10 });
  assert.equal(s.panels.find((q) => q.id === p.id).edges.left, false);
  assert.equal(s.panels.find((q) => q.id === p.id).edges.right, true);
});
