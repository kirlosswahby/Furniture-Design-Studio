import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  configureCell,
  freeSpaces,
  addCellShelves,
  addSpaceBoards,
  resizeFreeDesign,
  setAssemblyClearances,
  editFreeBoard,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { unionSurface, subtractBox } from '../../src/rendering/free-scene.js';
const faces = (s) => s.panels.filter((p) => p.meta?.role === 'face');
const sound = (s) => {
  const r = calculateFreeDesign(s);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
};
test('wardrobe outer door survives three inner cells and a nested subdivision with stable identity', () => {
  let s = setAssemblyClearances(createFreeCabinet({ H: 1800 }), 0),
    root = freeSpaces(s)[0].id;
  s = configureCell(s, root, {
    mode: 'door',
    mount: 'full-overlay',
    clearanceVersion: 2,
    gap: 2,
    betweenGap: 2,
  });
  const door = structuredClone(faces(s)[0]);
  s = addCellShelves(s, root, 2, 30);
  assert.equal(freeSpaces(s).length, 3);
  assert.deepEqual(faces(s)[0], door);
  const mid = freeSpaces(s)[1].id;
  s = addSpaceBoards(s, mid, 'divider', 1);
  assert.equal(freeSpaces(s).length, 4);
  assert.deepEqual(faces(s)[0], door);
  const child = freeSpaces(s).find((c) => c.x > 18 && c.h < 600);
  s = addCellShelves(s, child.id, 1, 45);
  assert.equal(freeSpaces(s).length, 5);
  assert.deepEqual(faces(s)[0], door);
  sound(s);
  assert.deepEqual(validateFreeData(s), s);
  s = resizeFreeDesign(s, { H: 2000 });
  assert.equal(faces(s)[0].h, 1996);
  sound(s);
});
test('inset outside door stays but real shelf collision remains visible until appropriate shelf recess', () => {
  let s = createFreeCabinet(),
    root = freeSpaces(s)[0].id;
  s = configureCell(s, root, { mode: 'door', mount: 'inset' });
  s = addCellShelves(s, root, 1, 0);
  assert.ok(calculateFreeDesign(s).collisions.length);
  let good = configureCell(createFreeCabinet(), root, { mode: 'door', mount: 'inset' });
  good = addCellShelves(good, root, 1, 25);
  sound(good);
});
test('region image seams on adjacent coplanar slabs cancel while real outer contour remains', () => {
  const p = { x: 0, y: 0, z: 0, w: 10, h: 10, d: 10 },
    geometry = unionSurface([
      { ...p, w: 3 },
      { ...p, x: 3, w: 7 },
    ]);
  const front = geometry.faces
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.every((k) => geometry.points[k][2] === 0));
  assert.equal(front.length, 2);
  assert.equal(
    front.reduce((n, { i }) => n + geometry.edgeMasks[i].filter(Boolean).length, 0),
    6,
  );
  for (const { f, i } of front)
    for (let k = 0; k < 4; k++) {
      const a = geometry.points[f[k]],
        b = geometry.points[f[(k + 1) % 4]];
      if (a[0] === 3 && b[0] === 3) assert.equal(geometry.edgeMasks[i][k], false);
    }
});
test('pocket surface removes internal slab walls without changing wood bounding dimensions', () => {
  const p = { x: 0, y: 0, z: 0, w: 18, h: 750, d: 500 };
  const geometry = unionSurface(subtractBox(p, { x: 10, y: 10, z: 482, w: 880, h: 730, d: 8 }));
  assert.ok(geometry.faces.length);
  assert.equal(Math.max(...geometry.points.map((p) => p[0])), 18);
  assert.equal(Math.max(...geometry.points.map((p) => p[2])), 500);
});
test('corrupt imported shelf recess is rejected before the document is replaced', () => {
  let s = addCellShelves(createFreeCabinet(), freeSpaces(createFreeCabinet())[0].id, 1, 30);
  s.layout.boards.find((p) => p.layoutKind === 'shelf').cellRecess = -5;
  assert.throws(() => validateFreeData(s));
});
