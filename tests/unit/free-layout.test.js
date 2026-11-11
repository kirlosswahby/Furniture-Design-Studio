import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  addSpaceBoards,
  changeAssembly,
  freeSpaces,
  resolveFreeLayout,
  logicalBoards,
  editFreeBoard,
  removeFreeBoard,
  duplicateFreeBoard,
  resizeFreeDesign,
  selectedBoard,
  fitInteriorDepths,
  detachFreeSegments,
  layoutPreview,
} from '../../src/engine/free-layout.js';
import {
  calculateFreeDesign,
  validateFreeData,
  createFreeContext,
} from '../../src/engine/free-designer.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
const shelf = (s) => s.panels.filter((p) => p.layoutKind === 'shelf'),
  div = (s) => s.panels.filter((p) => p.layoutKind === 'divider');
const crossed = () =>
  addSpaceBoards(addSpaceBoards(createFreeCabinet(), null, 'shelf', 1), null, 'divider', 1);
function sound(s) {
  const result = calculateFreeDesign(s);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.collisions, []);
  assert.equal(new Set(s.panels.map((p) => p.id)).size, s.panels.length);
  assert.ok(result.cuts.every((p) => p.cut.every((v) => v > 0 && Number.isFinite(v))));
  return result;
}
test('full-height divider cuts a real shelf into 423+18+423 mm', () => {
  const s = crossed();
  assert.deepEqual(
    shelf(s).map((p) => [p.x, p.w, p.d]),
    [
      [18, 423, 490],
      [459, 423, 490],
    ],
  );
  assert.deepEqual(
    div(s).map((p) => [p.x, p.w, p.y, p.h]),
    [[441, 18, 18, 714]],
  );
  assert.equal(s.panels.length, 8);
  assert.equal(freeSpaces(s).length, 4);
  sound(s);
});
test('shelf-continuous mode splits divider into 348+18+348 mm', () => {
  const s = changeAssembly(crossed(), 'shelf-continuous', 0);
  assert.deepEqual(
    shelf(s).map((p) => [p.x, p.w, p.y, p.h]),
    [[18, 864, 366, 18]],
  );
  assert.deepEqual(
    div(s).map((p) => [p.y, p.h]),
    [
      [18, 348],
      [384, 348],
    ],
  );
  assert.equal(freeSpaces(s).length, 4);
  sound(s);
});
test('assembly switching is reversible and preserves logical sources', () => {
  const original = crossed(),
    next = changeAssembly(changeAssembly(original, 'shelf-continuous', 0), 'divider-continuous', 0);
  assert.deepEqual(shelf(next), shelf(original));
  assert.deepEqual(div(next), div(original));
  sound(next);
});
test('1 mm joint clearance deducts each side exactly once', () => {
  const s = changeAssembly(crossed(), 'divider-continuous', 1);
  assert.deepEqual(
    shelf(s).map((p) => p.w),
    [422, 422],
  );
  assert.equal(shelf(s).reduce((n, p) => n + p.w, 0) + 18 + 2, 864);
  sound(s);
  assert.equal(freeSpaces(s).length, 4);
});
test('a selected space gets equal openings and linked support bounds', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'divider', 1);
  const left = freeSpaces(s).find((c) => c.x === 18);
  s = addSpaceBoards(s, left.id, 'shelf', 2);
  assert.equal(shelf(s).length, 2);
  assert.ok(shelf(s).every((p) => p.x === 18 && p.w === 423));
  const ys = shelf(s).map((p) => p.y);
  assert.deepEqual(ys, [244, 488]);
  assert.equal(freeSpaces(s).length, 4);
  sound(s);
});
test('resize propagates through linked cells and preserves part IDs', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'divider', 1);
  s = addSpaceBoards(s, freeSpaces(s).find((c) => c.x === 18).id, 'shelf', 1);
  const ids = s.panels.map((p) => p.id);
  s = resizeFreeDesign(s, { W: 1200, H: 900, D: 650, T: 20 });
  assert.deepEqual(
    s.panels.map((p) => p.id),
    ids,
  );
  assert.equal(div(s)[0].x, 590);
  assert.equal(shelf(s)[0].w, 570);
  assert.equal(shelf(s)[0].d, 640);
  assert.equal(shelf(s)[0].h, 20);
  sound(s);
});
test('moving a divider recomputes shelf pieces, not the source shelf width', () => {
  let s = crossed(),
    id = div(s)[0].id;
  const before = shelf(s).map((p) => p.id);
  s = editFreeBoard(s, id, { x: 500 });
  assert.deepEqual(
    shelf(s).map((p) => p.w),
    [482, 364],
  );
  assert.deepEqual(
    shelf(s).map((p) => p.id),
    before,
  );
  sound(s);
});
test('independent thickness follows space and updates adjoining cuts', () => {
  let s = crossed(),
    sid = shelf(s)[0].id;
  s = editFreeBoard(s, sid, { h: 30 });
  assert.ok(shelf(s).every((p) => p.h === 30));
  assert.equal(logicalBoards(s).find((p) => p.id === selectedBoard(s, sid).id).w, 864);
  sound(s);
  s = changeAssembly(s, 'shelf-continuous', 0);
  assert.deepEqual(
    div(s).map((p) => p.h),
    [342, 342],
  );
  sound(s);
});
test('material overrides and banding survive splitting; new internal edges are unbanded', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1),
    id = shelf(s)[0].id;
  s = editFreeBoard(s, id, {
    grain: 'W',
    material: 'back',
    edges: { top: true, bottom: true, left: true, right: true },
  });
  s = addSpaceBoards(s, null, 'divider', 1);
  const parts = shelf(s);
  assert.ok(parts.every((p) => p.grain === 'W' && p.material === 'back'));
  assert.deepEqual(
    parts.map((p) => [p.edges.top, p.edges.bottom]),
    [
      [true, false],
      [false, true],
    ],
  );
  const c = createFreeContext(s);
  assert.deepEqual(c.freeCut(parts[0]), [422, 488, 18]);
  sound(s);
});
test('delete divider rejoins original shelf, retaining its ID', () => {
  const s = crossed(),
    result = removeFreeBoard(s, div(s)[0].id);
  assert.equal(shelf(result).length, 1);
  assert.equal(shelf(result)[0].id, shelf(s)[0].sourceId);
  assert.equal(shelf(result)[0].w, 864);
  sound(result);
});
test('delete a support preserves independently inserted child coordinates', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'divider', 1);
  s = addSpaceBoards(s, freeSpaces(s)[0].id, 'shelf', 1);
  const before = shelf(s)[0];
  const out = removeFreeBoard(s, div(s)[0].id);
  assert.deepEqual([shelf(out)[0].x, shelf(out)[0].w], [before.x, before.w]);
  sound(out);
});
test('detaching segments preserves physical geometry and permits independent edits', () => {
  let s = crossed();
  const original = shelf(s).map((p) => [p.id, p.x, p.y, p.w, p.h, p.d]);
  s = detachFreeSegments(s, shelf(s)[0].id);
  assert.deepEqual(
    shelf(s).map((p) => [p.id, p.x, p.y, p.w, p.h, p.d]),
    original,
  );
  s = editFreeBoard(s, shelf(s)[0].id, { name: 'رف مستقل' });
  assert.equal(shelf(s).filter((p) => p.name === 'رف مستقل').length, 1);
  sound(s);
});
test('legacy import is not silently converted; explicit repair splits intersections', () => {
  const legacy = createFreeCabinet();
  delete legacy.layout;
  legacy.panels = legacy.panels.map((p) => ({ ...p, sourceId: undefined }));
  legacy.panels.push(
    {
      id: 'FP006',
      name: 'Old shelf',
      x: 18,
      y: 366,
      z: 0,
      w: 864,
      h: 18,
      d: 500,
      role: 'horizontal',
      material: 'body',
      grain: 'L',
      fit: 'manual',
      edges: {},
    },
    {
      id: 'FP007',
      name: 'Old partition',
      x: 441,
      y: 18,
      z: 0,
      w: 18,
      h: 714,
      d: 500,
      role: 'side',
      material: 'body',
      grain: 'L',
      fit: 'manual',
      edges: {},
    },
  );
  legacy.nextId = 8;
  const old = structuredClone(legacy),
    read = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 1, state: legacy }));
  assert.equal(read.layout, undefined);
  assert.deepEqual(legacy, old);
  let repaired = fitInteriorDepths(changeAssembly(read, 'divider-continuous', 0));
  assert.equal(shelf(repaired).length, 2);
  sound(repaired);
});
test('linked JSON round trip is deterministic and input is never mutated', () => {
  const s = crossed(),
    original = structuredClone(s);
  const loaded = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 2, item: { state: s } }));
  assert.deepEqual(loaded, s);
  assert.deepEqual(resolveFreeLayout(s), s);
  assert.deepEqual(s, original);
  assert.equal(layoutPreview(createFreeCabinet(), s).after, 8);
});
test('invalid policies, gaps, counts, references and cycles are rejected', () => {
  const s = crossed();
  assert.throws(() => changeAssembly(s, 'unknown', 0));
  assert.throws(() => changeAssembly(s, 'divider-continuous', -1));
  assert.throws(() => addSpaceBoards(s, null, 'shelf', 999));
  assert.throws(() => addSpaceBoards(s, 'missing', 'shelf', 1));
  const b = structuredClone(s);
  b.layout.boards.find((p) => p.layoutKind === 'shelf').bounds.left = 'missing';
  assert.throws(() => validateFreeData(b));
  const c = structuredClone(s),
    p = c.layout.boards.find((p) => p.layoutKind === 'shelf');
  p.bounds.bottom = p.id;
  assert.throws(() => validateFreeData(c), /دورة/);
});
test('duplicating is a separate board with no overlap', () => {
  const s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1);
  const next = duplicateFreeBoard(s, shelf(s)[0].id);
  assert.equal(next.layout.boards.length, 7);
  sound(next);
});
for (const policy of ['divider-continuous', 'shelf-continuous'])
  for (const n of [1, 2, 3])
    test(`grid geometry ${policy} ${n}`, () => {
      let s = createFreeCabinet({ W: 1200, H: 1800, D: 500 });
      s = addSpaceBoards(s, null, 'shelf', n);
      s = addSpaceBoards(s, null, 'divider', n);
      s = changeAssembly(s, policy, 0.5);
      assert.equal(freeSpaces(s).length, (n + 1) ** 2);
      assert.equal(s.panels.length, 5 + n + n * (n + 1));
      sound(s);
    });
test('repeated whole-unit additions use available space instead of overlapping the previous member', () => {
  let s = createFreeCabinet();
  for (let i = 0; i < 4; i++) {
    s = addSpaceBoards(s, null, 'shelf', 1);
    sound(s);
  }
  for (let i = 0; i < 3; i++) {
    s = addSpaceBoards(s, null, 'divider', 1);
    sound(s);
  }
  assert.equal(freeSpaces(s).length, 20);
});
test('seeded layouts remain collision-free after resize, policy switches and nested splitting', () => {
  let seed = 93;
  const r = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 60; i++) {
    let s = createFreeCabinet({
      W: 900 + Math.floor(r() * 700),
      H: 800 + Math.floor(r() * 1100),
      D: 350 + Math.floor(r() * 300),
      T: 12 + Math.floor(r() * 18),
      B: 4 + Math.floor(r() * 9),
      E: 0.5,
    });
    s = addSpaceBoards(s, null, 'shelf', 1 + Math.floor(r() * 3));
    s = addSpaceBoards(s, null, 'divider', 1 + Math.floor(r() * 3));
    s = changeAssembly(
      s,
      i % 2 ? 'divider-continuous' : 'shelf-continuous',
      Math.floor(r() * 10) / 10,
    );
    sound(s);
    const count = freeSpaces(s).length,
      target = freeSpaces(s)[0];
    s = addSpaceBoards(s, target.id, 'divider', 1);
    assert.equal(freeSpaces(s).length, count + 1);
    sound(s);
    s = resizeFreeDesign(s, { W: s.W + 150, H: s.H + 100, D: s.D + 40 });
    sound(s);
    const before = structuredClone(s);
    resolveFreeLayout(s);
    assert.deepEqual(s, before);
  }
});
