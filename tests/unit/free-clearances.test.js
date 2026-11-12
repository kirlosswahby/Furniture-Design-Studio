import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  freeSpaces,
  addSpaceBoards,
  configureCell,
  configureBack,
  setAssemblyClearances,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { displayScene, subtractBox } from '../../src/rendering/free-scene.js';
const config = { mode: 'door', mount: 'inset', clearanceVersion: 2, gap: 2, betweenGap: 2 };
const faces = (s) => s.panels.filter((p) => p.meta?.role === 'face');
const sound = (s) => {
  const c = calculateFreeDesign(s);
  assert.deepEqual(c.issues, []);
  assert.deepEqual(c.collisions, []);
  return c;
};
test('400x600 opening yields 396x596 inset face, double doors 197+2+197', () => {
  let s = createFreeCabinet({ W: 436, H: 636 });
  const cell = freeSpaces(s)[0];
  assert.deepEqual([cell.w, cell.h], [400, 600]);
  s = configureCell(s, cell.id, config);
  assert.deepEqual([faces(s)[0].w, faces(s)[0].h], [396, 596]);
  s = configureCell(s, cell.id, { ...config, doors: 2 });
  assert.deepEqual(
    faces(s).map((f) => f.w),
    [197, 197],
  );
  assert.equal(faces(s)[1].x - faces(s)[0].x - faces(s)[0].w, 2);
  sound(s);
});
for (const axis of ['divider', 'shelf'])
  for (const mount of ['overlay', 'full-overlay'])
    test(`adjacent ${axis} ${mount} final shared gap is 2, not 4`, () => {
      let s = addSpaceBoards(createFreeCabinet(), null, axis, 1);
      for (const c of freeSpaces(s)) s = configureCell(s, c.id, { ...config, mount });
      const f = faces(s).sort((a, b) => (axis === 'divider' ? a.x - b.x : a.y - b.y));
      assert.equal(axis === 'divider' ? f[1].x - f[0].x - f[0].w : f[1].y - f[0].y - f[0].h, 2);
      if (mount === 'full-overlay') {
        assert.equal(f[0].x, 2);
        assert.equal(f[0].y, 2);
      }
      sound(s);
    });
test('perimeter and internal gap independently control fronts and drawer boxes', () => {
  let s = createFreeCabinet();
  s = configureCell(s, freeSpaces(s)[0].id, {
    ...config,
    mode: 'drawer',
    drawers: 2,
    gap: 2,
    betweenGap: 3,
  });
  const f = faces(s).sort((a, b) => a.y - b.y);
  assert.equal(f[0].y, 20);
  assert.equal(f[1].y - f[0].y - f[0].h, 3);
  sound(s);
});
test('grooved back enters all four frame members; visual subtraction keeps cut dimensions', () => {
  const s = configureBack(createFreeCabinet(), { mode: 'groove', groove: 8, setback: 10 });
  const back = s.panels.find((p) => p.layoutKind === 'back'),
    frame = s.panels.filter((p) => ['sideL', 'sideR', 'top', 'bottom'].includes(p.layoutKind));
  for (const p of frame) {
    const pieces = subtractBox(p, back);
    const volume = pieces.reduce((sum, p) => sum + p.w * p.h * p.d, 0);
    assert.equal(
      p.w * p.h * p.d - volume,
      ['sideL', 'sideR'].includes(p.layoutKind) ? 8 * 730 * 8 : 864 * 8 * 8,
    );
    assert.ok(pieces.every((q) => Math.min(q.w, q.h, q.d) > 0));
  }
  assert.deepEqual([back.w, back.h], [880, 730]);
  sound(s);
});
test('hardware and opening are display-only; hinges handles and slide tracks are generated', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'divider', 1);
  const c = freeSpaces(s);
  s = configureCell(s, c[0].id, { ...config });
  s = configureCell(s, c[1].id, { ...config, mode: 'drawer', drawers: 2 });
  const before = structuredClone(s),
    cuts = calculateFreeDesign(s).cuts,
    scene = displayScene(s, (p) => p, { hardware: true });
  assert.ok(scene.some((p) => p.hardware === 'hinge'));
  assert.ok(scene.some((p) => p.hardware === 'handle'));
  assert.ok(scene.some((p) => p.hardware === 'slide-fixed'));
  assert.ok(scene.some((p) => p.hardware === 'slide-moving'));
  assert.ok(displayScene(s, (p) => p, { hardware: false }).every((p) => !p.hardware));
  assert.deepEqual(s, before);
  assert.deepEqual(calculateFreeDesign(s).cuts, cuts);
  sound(s);
});
test('large handle positions stay on a short front and never alter its manufacturing size', () => {
  for (const position of ['top', 'bottom', 'center', 'auto']) {
    let s = createFreeCabinet({ W: 400, H: 186 });
    s = configureCell(s, freeSpaces(s)[0].id, {
      ...config,
      handle: 'bar',
      handleSize: 400,
      handlePosition: position,
    });
    const face = faces(s)[0],
      before = structuredClone(s);
    const handles = displayScene(s, (p) => p).filter((p) => p.hardware === 'handle');
    assert.ok(handles.length);
    for (const p of handles) {
      assert.ok(p.x >= face.x && p.x + p.w <= face.x + face.w);
      assert.ok(p.y >= face.y && p.y + p.h <= face.y + face.h);
    }
    assert.deepEqual(s, before);
    sound(s);
  }
});
