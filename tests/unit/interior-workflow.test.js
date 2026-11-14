import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  configureCell,
  freeSpaces,
  freeRegions,
  addCellShelves,
  resolveFreeLayout,
} from '../../src/engine/free-layout.js';
import {
  editPieceDepth,
  redistributeShelves,
  equipLeaf,
} from '../../src/engine/interior-workflow.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
function base() {
  let s = createFreeCabinet();
  s.interiorVersion = 1;
  s.rearClearance = 0;
  return s;
}
function withDoor() {
  let s = base();
  return configureCell(s, freeSpaces(s)[0].id, {
    mode: 'door',
    mount: 'inset',
    thickness: 18,
    gap: 2,
    clearanceVersion: 2,
  });
}
test('new shelf behind inset door has 20mm recess and contacts the back', () => {
  let s = withDoor();
  s = addCellShelves(s, freeSpaces(s)[0].id, 1, 0);
  const p = s.panels.find((p) => p.layoutKind === 'shelf');
  assert.equal(p.z, 20);
  assert.equal(p.z + p.d, 492);
  assert.deepEqual(calculateFreeDesign(s).collisions, []);
});
test('depth reduction keeps rear plane and changes front position', () => {
  let s = addCellShelves(base(), freeSpaces(base())[0].id, 1, 0),
    p = s.panels.find((p) => p.layoutKind === 'shelf');
  s = editPieceDepth(s, p.id, 400);
  p = s.panels.find((p) => p.layoutKind === 'shelf');
  assert.equal(p.d, 400);
  assert.equal(p.z, 92);
  assert.deepEqual(validateFreeData(s), s);
});
test('redistribution produces three equal clear heights and no duplicate shelf', () => {
  let s = withDoor();
  const region = freeRegions(s)[0].id;
  s = addCellShelves(s, region, 1, 0);
  const original = s.panels.find((p) => p.layoutKind === 'shelf').id;
  s = redistributeShelves(s, region, 1);
  assert.ok(s.panels.some((p) => p.id === original));
  assert.equal(s.panels.filter((p) => p.layoutKind === 'shelf').length, 2);
  const a = freeSpaces(s);
  assert.equal(a.length, 3);
  assert.ok(Math.abs(a[0].h - a[1].h) < 0.001);
  assert.deepEqual(calculateFreeDesign(s).collisions, []);
});
for (const index of [0, 1, 2])
  test('drawer carves leaf ' + index + ' from outer door with rectangular remainder', () => {
    let s = withDoor(),
      region = freeRegions(s)[0].id;
    s = addCellShelves(s, region, 2, 0);
    const leaf = freeSpaces(s)[index];
    s = equipLeaf(s, leaf.id, {
      mode: 'drawer',
      drawers: 1,
      mount: 'inset',
      gap: 2,
      clearanceVersion: 2,
      topOffset: 30,
      bottomOffset: 30,
    });
    assert.equal(s.panels.filter((p) => p.cellId && p.meta?.drawer !== undefined).length, 1);
    assert.equal(
      s.panels.filter((p) => p.meta?.role === 'face' && p.meta.drawer === undefined).length,
      index === 1 ? 2 : 1,
    );
    assert.deepEqual(calculateFreeDesign(s).collisions, []);
    assert.deepEqual(validateFreeData(s), s);
  });
