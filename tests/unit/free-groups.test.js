import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  addSpaceBoards,
  independentShelves,
  freeSpaces,
  configureSharedFront,
  removeSharedFront,
  configureCell,
  setAssemblyClearances,
  resizeFreeDesign,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { decodeLibraryBackup, decodeFreeBackup } from '../../src/storage/backups.js';
const unit = () => setAssemblyClearances(addSpaceBoards(createFreeCabinet(), null, 'shelf', 1), 0);
function sound(s) {
  const r = calculateFreeDesign(s);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.collisions, []);
  return r;
}
test('one shared front covers two vertical cells and keeps the shelf physical', () => {
  let s = unit();
  const ids = freeSpaces(s).map((c) => c.id);
  s = configureSharedFront(s, ids, { mode: 'door', mount: 'overlay', doors: 1, gap: 2 });
  assert.equal(s.panels.filter((p) => p.cellId).length, 1);
  assert.equal(s.panels.filter((p) => p.layoutKind === 'shelf').length, 1);
  const face = s.panels.find((p) => p.cellId);
  assert.equal(face.w, 878);
  assert.equal(face.h, 728);
  sound(s);
  s = resizeFreeDesign(s, { H: 900 });
  assert.equal(s.panels.find((p) => p.cellId).h, 878);
  sound(s);
  assert.deepEqual(validateFreeData(s), s);
  s = removeSharedFront(s, ids);
  assert.equal(s.panels.length, 6);
  sound(s);
});
test('non-rectangular selections rejected without mutation', () => {
  let s = independentShelves(addSpaceBoards(unit(), null, 'divider', 1));
  const original = structuredClone(s),
    cells = freeSpaces(s);
  assert.throws(() => configureSharedFront(s, [cells[0].id, cells.at(-1).id], { mode: 'door' }));
  assert.deepEqual(s, original);
});
test('front recess uses body front and rear touches back; drawer calculation remains independent', () => {
  let s = unit();
  s = configureCell(s, freeSpaces(s)[0].id, { mode: 'drawer', mount: 'overlay', drawers: 1 });
  const boxes = s.panels.filter((p) => p.cellId);
  s = setAssemblyClearances(s, 35);
  const shelf = s.panels.find((p) => p.layoutKind === 'shelf');
  assert.equal(shelf.z, 35);
  assert.equal(shelf.d, 457);
  assert.equal(shelf.z + shelf.d, 492);
  assert.deepEqual(
    s.panels.filter((p) => p.cellId),
    boxes,
  );
  sound(s);
});
test('shared inset front reports collision until user specifies sufficient independent recess', () => {
  let s = unit();
  s = configureSharedFront(
    s,
    freeSpaces(s).map((c) => c.id),
    { mode: 'door', mount: 'inset', thickness: 18 },
  );
  assert.ok(calculateFreeDesign(s).collisions.length);
  s = setAssemblyClearances(s, 20);
  sound(s);
});
test('mixed library backup validates and retains free designs and newest envelope', () => {
  let s = configureSharedFront(
    unit(),
    freeSpaces(unit()).map((c) => c.id),
    { mode: 'door', mount: 'overlay' },
  );
  const item = { id: 'f', name: 'synthetic', state: s, inLibrary: true };
  const decoded = decodeLibraryBackup(
    JSON.stringify({ libraryVersion: 2, templates: [], freeDesigns: [item] }),
  );
  assert.deepEqual(decoded[0].state, s);
  assert.deepEqual(decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 4, item })), s);
  assert.throws(() =>
    decodeLibraryBackup(
      JSON.stringify({ libraryVersion: 2, templates: [], freeDesigns: [{ state: {} }] }),
    ),
  );
});
test('shared group cannot consume only part of another shared front', () => {
  let s = independentShelves(addSpaceBoards(unit(), null, 'divider', 1));
  const cells = freeSpaces(s),
    left = cells.filter((c) => c.x === 18).map((c) => c.id);
  s = configureSharedFront(s, left, { mode: 'door', mount: 'overlay' });
  assert.throws(() =>
    configureSharedFront(s, [left[0], cells.find((c) => c.x !== 18 && c.y === 18).id], {
      mode: 'door',
      mount: 'overlay',
    }),
  );
});
test('front recess cannot consume depth behind the back', () => {
  const s = unit(),
    before = structuredClone(s);
  assert.throws(() => setAssemblyClearances(s, 499));
  assert.deepEqual(s, before);
});
