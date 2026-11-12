import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  addSpaceBoards,
  independentShelves,
  editFreeBoard,
  freeSpaces,
  configureCell,
  configureBack,
  resizeFreeDesign,
  resolveFreeLayout,
} from '../../src/engine/free-layout.js';
import {
  calculateFreeDesign,
  validateFreeData,
  createFreeContext,
} from '../../src/engine/free-designer.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
const shelves = (s) => s.panels.filter((p) => p.layoutKind === 'shelf');
function sound(s) {
  const c = calculateFreeDesign(s);
  assert.deepEqual(c.issues, []);
  assert.deepEqual(c.collisions, []);
  assert.equal(new Set(c.parts.map((p) => p.id)).size, c.parts.length);
  assert.ok(c.cuts.every((p) => p.cut.every((v) => v > 0)));
  return c;
}
const split = () =>
  independentShelves(
    addSpaceBoards(addSpaceBoards(createFreeCabinet(), null, 'shelf', 1), null, 'divider', 1),
  );
test('automatic shelf separation retains 423 mm cuts and independent height, follows divider and resize', () => {
  let s = split();
  const [a, b] = shelves(s);
  assert.equal(a.w, 423);
  assert.equal(b.w, 423);
  assert.notEqual(a.sourceId, b.sourceId);
  s = editFreeBoard(s, a.id, { y: 400 });
  assert.equal(shelves(s).find((p) => p.id === b.id).y, 366);
  assert.equal(shelves(s).find((p) => p.id === a.id).y, 400);
  const divider = s.panels.find((p) => p.layoutKind === 'divider');
  s = editFreeBoard(s, divider.id, { x: 500 });
  assert.deepEqual(
    shelves(s).map((p) => p.w),
    [482, 364],
  );
  s = resizeFreeDesign(s, { W: 1000 });
  assert.deepEqual(
    shelves(s).map((p) => p.w),
    [482, 464],
  );
  sound(s);
});
test('automatic separation is idempotent and preserves internal gap once', () => {
  let s = createFreeCabinet();
  s = addSpaceBoards(s, null, 'shelf', 1);
  s.layout.gap = 1;
  s = independentShelves(addSpaceBoards(s, null, 'divider', 1));
  assert.deepEqual(
    shelves(s).map((p) => p.w),
    [422, 422],
  );
  assert.deepEqual(independentShelves(s), s);
  sound(s);
});
for (const mode of ['overlay', 'groove', 'none'])
  test('back ' + mode + ' geometry and zero false collisions', () => {
    let s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1);
    s = configureBack(s, { mode, groove: 8, setback: 10 });
    const b = s.panels.find((p) => p.layoutKind === 'back');
    if (mode === 'overlay') {
      assert.deepEqual([b.x, b.y, b.z, b.w, b.h, b.d], [0, 0, 500, 900, 750, 8]);
      assert.ok(shelves(s)[0].z + shelves(s)[0].d <= 498);
    }
    if (mode === 'groove') {
      assert.deepEqual([b.x, b.y, b.z, b.w, b.h, b.d], [10, 10, 482, 880, 730, 8]);
      assert.ok(shelves(s)[0].z + shelves(s)[0].d <= 480);
    }
    if (mode === 'none') assert.equal(b, undefined);
    sound(s);
  });
test('invalid groove depth rejected; invalid stored configuration rejected', () => {
  assert.throws(() =>
    configureBack(createFreeCabinet(), { mode: 'groove', groove: 18, setback: 10 }),
  );
  const s = createFreeCabinet();
  s.backConfig = { mode: 'groove', groove: 99, setback: 10 };
  assert.throws(() => validateFreeData(s));
});
for (const mount of ['inset', 'overlay'])
  for (const doors of [1, 2])
    test(`${doors} ${mount} doors: exact independently derived dimensions`, () => {
      let s = createFreeCabinet();
      s = configureCell(s, freeSpaces(s)[0].id, { mode: 'door', mount, doors, gap: 2 });
      const faces = s.panels.filter((p) => p.cellId);
      const totalW = mount === 'inset' ? 860 : 878,
        faceH = mount === 'inset' ? 710 : 728;
      assert.equal(faces.length, doors);
      assert.ok(faces.every((p) => p.w === (totalW - (doors - 1) * 2) / doors && p.h === faceH));
      assert.equal(faces[0].z, mount === 'inset' ? 0 : -18);
      if (doors === 2)
        assert.deepEqual(
          faces.map((p) => p.meta.hinge),
          ['left', 'right'],
        );
      sound(s);
    });
for (const mount of ['inset', 'overlay'])
  test(`drawer ${mount}: clearances, box cuts and back recess`, () => {
    let s = configureBack(createFreeCabinet(), { mode: 'groove', groove: 8, setback: 10 });
    s = configureCell(s, freeSpaces(s)[0].id, {
      mode: 'drawer',
      mount,
      drawers: 2,
      gap: 2,
      slide: 12.5,
      drawerT: 18,
      bottomT: 8,
      rear: 30,
      topOffset: 30,
      bottomOffset: 30,
    });
    const sides = s.panels.filter((p) => p.meta?.orient === 'drawerSide');
    assert.equal(sides.length, 4);
    const a = sides[0],
      c = createFreeContext(s);
    assert.equal(a.x, 30.5);
    assert.equal(a.z + a.d, 452);
    assert.deepEqual(c.freeDimensions(a), [
      mount === 'inset' ? 434 : 452,
      mount === 'inset' ? 294 : 303,
      18,
    ]);
    const ends = s.panels.filter((p) => p.meta?.orient === 'drawerEnd');
    assert.equal(ends[0].w, 803);
    assert.deepEqual(c.freeDimensions(ends[0]), [803, ends[0].h, 18]);
    sound(s);
  });
test('each cell has independent equipment; resizing preserves configs, identifiers and cut traceability', () => {
  let s = split(),
    cells = freeSpaces(s);
  s = configureCell(s, cells[0].id, { mode: 'door', mount: 'inset', gap: 2 });
  s = configureCell(s, cells.at(-1).id, { mode: 'drawer', drawers: 2, mount: 'overlay', gap: 2 });
  sound(s);
  const before = s.panels.filter((p) => p.cellId).map((p) => p.id);
  s = resizeFreeDesign(s, { W: 1000 });
  assert.deepEqual(
    s.panels.filter((p) => p.cellId).map((p) => p.id),
    before,
  );
  sound(s);
  const b = { freeDesignerVersion: 3, item: { id: 'synthetic', name: s.name, state: s } };
  assert.deepEqual(decodeFreeBackup(JSON.stringify(b)), validateFreeData(s));
  assert.deepEqual(resolveFreeLayout(s), s);
});
test('inset front automatically recesses a partial internal shelf without changing its width', () => {
  let s = createFreeCabinet();
  s = addSpaceBoards(s, null, 'shelf', 1);
  const sh = shelves(s)[0];
  s = editFreeBoard(s, sh.id, { w: 400 });
  const cell = freeSpaces(s)[0];
  s = configureCell(s, cell.id, { mode: 'door', mount: 'inset', thickness: 22 });
  const p = shelves(s)[0];
  assert.equal(p.w, 400);
  assert.equal(p.z, 24);
  assert.equal(p.z + p.d, 490);
  sound(s);
});
test('cell removal cleans generated pieces and retains frame, not mutation of source', () => {
  const s = createFreeCabinet(),
    original = structuredClone(s),
    space = freeSpaces(s)[0].id;
  const next = configureCell(s, space, { mode: 'drawer' });
  assert.deepEqual(s, original);
  const opened = configureCell(next, space, { mode: 'open' });
  assert.equal(opened.panels.length, 5);
  sound(opened);
});
test('invalid equipment import and geometry-changing edit of computed parts are rejected', () => {
  let s = createFreeCabinet();
  const id = freeSpaces(s)[0].id;
  for (const cfg of [
    { mode: 'unknown' },
    { mode: 'door', gap: -1 },
    { mode: 'drawer', drawers: 0 },
    { mode: 'drawer', slide: NaN },
    { mode: 'door', mount: 'bad' },
  ])
    assert.throws(() => configureCell(s, id, cfg));
  s = configureCell(s, id, { mode: 'door' });
  assert.throws(() => editFreeBoard(s, s.panels.find((p) => p.cellId).id, { w: 300 }));
  const bad = structuredClone(s);
  bad.layout.cells.push({ ...bad.layout.cells[0] });
  assert.throws(() => validateFreeData(bad));
});
test('custom external face thickness can exceed body thickness', () => {
  let s = createFreeCabinet();
  s = configureCell(s, freeSpaces(s)[0].id, { mode: 'door', mount: 'overlay', thickness: 24 });
  assert.equal(s.panels.find((p) => p.cellId).z, -24);
  sound(s);
});
test('under-mounted drawer bottoms retain non-overlapping physical cuts', () => {
  let s = createFreeCabinet();
  s = configureCell(s, freeSpaces(s)[0].id, { mode: 'drawer', bottomMode: 'under', bottomT: 8 });
  const bottoms = s.panels.filter((p) => p.meta?.orient === 'drawerBottom');
  assert.equal(bottoms.length, 2);
  assert.equal(bottoms[0].w, 839);
  sound(s);
});
test('equipment remains coherent in 24 independently configured grid scenarios', () => {
  for (const dividerCount of [1, 2, 3])
    for (const mode of ['door', 'drawer'])
      for (const mount of ['inset', 'overlay'])
        for (const backMode of ['groove', 'overlay']) {
          let s = configureBack(createFreeCabinet(), { mode: backMode, groove: 8, setback: 10 });
          s = independentShelves(
            addSpaceBoards(addSpaceBoards(s, null, 'shelf', 1), null, 'divider', dividerCount),
          );
          for (const cell of freeSpaces(s))
            s = configureCell(s, cell.id, {
              mode,
              mount,
              drawers: 2,
              doors: 2,
              slide: 12.5,
              gap: 2,
            });
          sound(s);
          assert.deepEqual(validateFreeData(s), s);
        }
});
test('groove exception cannot hide a displaced back overlap from imported data', () => {
  const s = configureBack(createFreeCabinet(), { mode: 'groove', groove: 8, setback: 10 });
  const back = s.layout.boards.find((p) => p.layoutKind === 'back');
  Object.assign(back, { anchor: null, x: 0, y: 18, z: 100, w: 882, h: 714, d: 8 });
  assert.ok(calculateFreeDesign(s).collisions.length > 0);
});
