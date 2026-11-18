import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom, validateRoom, validateProjectRooms } from '../../src/domain/room.js';
import {
  roomUnitGeometry,
  roomPoint,
  roomBox,
  roomBounds,
  boxesIntersect,
  wallBoxes,
  roomIssues,
  alignRoomUnit,
} from '../../src/engine/room-geometry.js';
import {
  createProjectRoom,
  addRoomUnit,
  setRoomPose,
  resizeRoomUnit,
  duplicateRoomUnit,
  removeRoomUnit,
} from '../../src/application/room-workspace.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
const doc = (id = 'drawer3') => defaultBindCabinet(createTemplateDesign(id), initialCatalog()),
  project = () =>
    createProjectRoom(
      { id: 'P', code: 'P001', name: 'Synthetic', units: [], orders: [] },
      'R',
      'Kitchen',
    ),
  ids = (n) => ({ unit: 'U' + n, instance: 'I' + n, date: '2026-11-18T00:00:00Z' }),
  place = (p = project(), n = 1, data = doc()) => addRoomUnit(p, 'R', data, 'Unit ' + n, ids(n));
test('room dimensions and invalid inputs', () => {
  const r = newRoom('R');
  assert.deepEqual([r.width, r.depth, r.height], [4000, 3000, 2800]);
  assert.deepEqual(validateRoom(r, []), r);
  for (const patch of [
    { width: NaN },
    { depth: -1 },
    { height: 30001 },
    { wallThickness: 0 },
    { snap: { enabled: true, step: 0 } },
  ])
    assert.throws(() => validateRoom({ ...r, ...patch }, []));
});
for (const wall of ['north', 'south', 'west', 'east'])
  test('actual wall gaps around window and door: ' + wall, () => {
    const r = newRoom('R');
    r.openings = [
      { id: 'w', type: 'window', wall, start: 500, width: 1000, height: 1000, sill: 900 },
      { id: 'd', type: 'door', wall, start: 2000, width: 800, height: 2100, sill: 0 },
    ];
    validateRoom(r, []);
    const boxes = wallBoxes(r, wall),
      volume = boxes.reduce((n, p) => n + p.w * p.h * p.d, 0),
      length = ['north', 'south'].includes(wall) ? r.width : r.depth;
    assert.equal(volume, (length * r.height - 1000 * 1000 - 800 * 2100) * r.wallThickness);
    for (const p of boxes) assert.ok(p.w > 0 && p.h > 0 && p.d > 0);
  });
test('outside, overlapping and unknown openings rejected without mutation', () => {
  const r = newRoom('R'),
    base = { id: 'd', type: 'door', wall: 'north', start: 100, width: 900, height: 2100, sill: 0 };
  for (const patch of [
    { start: 3500 },
    { sill: 2000 },
    { wall: 'roof' },
    { width: 0 },
    { type: 'unknown' },
  ])
    assert.throws(() => validateRoom({ ...r, openings: [{ ...base, ...patch }] }, []));
  assert.throws(() =>
    validateRoom({ ...r, openings: [base, { ...base, id: 'b', start: 200 }] }, []),
  );
  assert.equal(r.openings.length, 0);
});
test('floor anchor accounts for negative plinth height and keeps body dimensions', () => {
  const d = doc('base2');
  d.model.baseType = 'plinth';
  d.model.baseHeight = 100;
  const g = roomUnitGeometry(d),
    b = roomBounds(g.parts, { x: 0, y: 0, z: 0, rotation: 0 }, g.minY);
  assert.equal(g.minY, -100);
  assert.equal(b.minY, 0);
  assert.equal(b.maxY, 820);
  assert.ok(g.parts.length > 0);
});
for (const angle of [0, 90, 180, 270, 37.5])
  test('move/rotate does not change manufacturing ' + angle, () => {
    const p = place(),
      before = structuredClone(p),
      cuts = collectWorkspaceCuts(p, p.units[0]),
      n = setRoomPose(p, 'R', 'I1', { x: 200.25, y: 150, z: 600.5, rotation: angle });
    assert.deepEqual(collectWorkspaceCuts(n, n.units[0]), cuts);
    assert.deepEqual(p, before);
    const v = roomPoint([0, -100, 0], n.rooms[0].instances[0], -100);
    assert.deepEqual(v, [200.25, 150, 600.5]);
  });
test('OBB narrow phase avoids AABB false positives and detects actual boxes', () => {
  const shape = { x: 0, y: 0, z: 0, w: 1000, h: 500, d: 50 },
    a = roomBox(shape, { x: 500, y: 0, z: 500, rotation: 45 }, 0),
    b = roomBox(shape, { x: 700, y: 0, z: 700, rotation: 45 }, 0);
  assert.ok(a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ);
  assert.equal(boxesIntersect(a, b), false);
  assert.ok(boxesIntersect(a, roomBox(shape, { x: 510, y: 0, z: 500, rotation: 45 }, 0)));
});
test('collisions use furniture parts and leave an empty desk center empty', () => {
  const r = newRoom('R'),
    p1 = { id: 'a', x: 500, y: 0, z: 500, rotation: 0 },
    p2 = { id: 'b', x: 800, y: 0, z: 500, rotation: 0 },
    parts = [
      { x: 0, y: 0, z: 0, w: 50, h: 700, d: 500 },
      { x: 950, y: 0, z: 0, w: 50, h: 700, d: 500 },
      { x: 0, y: 700, z: 0, w: 1000, h: 20, d: 500 },
    ];
  assert.ok(
    !roomIssues(r, [
      { pose: p1, name: 'desk', parts, minY: 0 },
      { pose: p2, name: 'object', parts: [{ x: 0, y: 0, z: 0, w: 100, h: 300, d: 100 }], minY: 0 },
    ]).some((i) => i.kind === 'unit'),
  );
  assert.ok(
    roomIssues(r, [
      { pose: p1, name: 'desk', parts, minY: 0 },
      {
        pose: { ...p2, x: 500 },
        name: 'object',
        parts: [{ x: 0, y: 0, z: 0, w: 100, h: 300, d: 100 }],
        minY: 0,
      },
    ]).some((i) => i.kind === 'unit'),
  );
});
test('three additions make 72 unique manufacturing rows and independent source documents', () => {
  const d = doc(),
    before = structuredClone(d);
  let p = project();
  for (let i = 1; i <= 3; i++) p = place(p, i, d);
  const rows = p.units.flatMap((u) => collectWorkspaceCuts(p, u));
  assert.equal(rows.length, 72);
  assert.equal(new Set(rows.map((p) => p.code)).size, 72);
  assert.deepEqual(d, before);
  assert.equal(new Set(p.units.map((u) => u.id)).size, 3);
  assert.equal(new Set(p.units.map((u) => u.code)).size, 3);
});
for (const free of [false, true])
  test('resize copy only, retain captured orders and source ' + free, () => {
    const d = doc(),
      data = free ? { documentType: 'free', state: fromCabinetDocument(d) } : d;
    let p = place(place(project(), 1, data), 2, data);
    p.orders = [{ id: 'old', parts: [{ value: 'captured' }] }];
    const before = structuredClone(p),
      n = resizeRoomUnit(p, 'R', 'I1', { W: 700 }, 'now');
    const g = roomUnitGeometry(n.units[0].data);
    assert.ok(g.parts.some((p) => p.x + p.w >= 699));
    assert.deepEqual(n.units[1], p.units[1]);
    assert.deepEqual(n.orders, p.orders);
    assert.deepEqual(p, before);
    assert.equal(n.units[0].revision, 2);
    assert.throws(() => resizeRoomUnit(p, 'R', 'I1', { W: 20 }, 'now'));
    assert.throws(() => resizeRoomUnit(p, 'R', 'I1', { scale: 2 }, 'now'));
  });
test('duplicate/remove update quantity without modifying original captured order', () => {
  const p = place(),
    n = duplicateRoomUnit(p, 'R', 'I1', ids(2));
  assert.equal(n.units.length, 2);
  assert.equal(n.rooms[0].instances.length, 2);
  const x = removeRoomUnit(n, 'R', 'I2');
  assert.equal(x.units.length, 1);
  assert.deepEqual(x.units[0], p.units[0]);
  assert.deepEqual(p.units.length, 1);
});
test('room export/import reindexes project code, preserves room refs and rejects orphans', () => {
  const p = place();
  const read = decodeProjectBackup(
    JSON.stringify({ projectVersion: 8, projects: [p] }),
    [p],
    (x) => x + 'new',
  )[0];
  assert.equal(read.code, 'P002');
  assert.deepEqual(read.rooms, p.rooms);
  assert.equal(read.rooms[0].instances[0].unitId, read.units[0].id);
  const bad = structuredClone(p);
  bad.rooms[0].instances[0].unitId = 'missing';
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 8, projects: [bad] })));
  const duplicate = structuredClone(p);
  duplicate.rooms.push({ ...structuredClone(p.rooms[0]), id: 'R2' });
  assert.throws(() => validateProjectRooms(duplicate));
});
test('alignment considers actual rear/front and exact 10mm gap at rotated bounds', () => {
  const p = place(),
    u = p.units[0],
    g = roomUnitGeometry(u.data),
    pose = { ...p.rooms[0].instances[0], rotation: 90 },
    entries = [{ pose, parts: g.parts, minY: g.minY }],
    r = p.rooms[0];
  const north = alignRoomUnit(r, entries, pose.id, 'north', 10),
    b = roomBounds(g.parts, north, g.minY);
  assert.ok(Math.abs(b.maxZ - r.depth + 10) < 0.001);
  const west = alignRoomUnit(r, entries, pose.id, 'west', 10),
    c = roomBounds(g.parts, west, g.minY);
  assert.ok(Math.abs(c.minX - 10) < 0.001);
});
test('synthetic kitchen is 15 valid independent units with no placement collision', async () => {
  const { createKitchenExample } = await import('../../src/application/room-example.js'),
    c = initialCatalog(),
    before = structuredClone(c),
    p = createKitchenExample({ id: 'demo', code: 'P001' }, c),
    r = p.rooms[0];
  assert.equal(p.units.length, 15);
  validateProjectRooms(p);
  const entries = r.instances.map((pose) => {
    const u = p.units.find((u) => u.id === pose.unitId),
      g = roomUnitGeometry(u.data);
    return { pose, name: u.name, parts: g.parts, minY: g.minY };
  });
  assert.deepEqual(roomIssues(r, entries), []);
  const rows = p.units.flatMap((u) => collectWorkspaceCuts(p, u));
  assert.equal(new Set(rows.map((r) => r.code)).size, rows.length);
  assert.deepEqual(c, before);
});
test('analytic rotation and ambiguous referenced IDs', () => {
  const p = roomPoint([100, 200, 300], { x: 10, y: 20, z: 30, rotation: 90 }, 0);
  for (const [actual, expected] of p.map((v, i) => [v, [310, 220, -70][i]]))
    assert.ok(Math.abs(actual - expected) < 1e-8);
  const pr = place(),
    r = pr.rooms[0];
  assert.throws(() => validateRoom(r, [...pr.units, structuredClone(pr.units[0])]));
});
test('empty designs cannot create invisible placed units', async () => {
  const { newFreeDesign } = await import('../../src/engine/free-layout.js'),
    p = project(),
    before = structuredClone(p);
  assert.throws(() => place(p, 1, { documentType: 'free', state: newFreeDesign() }), /بلا قطع/);
  assert.deepEqual(p, before);
});
test('room front view keeps X right and orthographic top keeps Z up', async () => {
  const { lookAt, orthographic, multiply } = await import('../../src/rendering/room-math.js');
  const front = lookAt([0, 0, -10], [0, 0, 0]);
  assert.ok(front[0] > 0);
  const top = multiply(
    orthographic(-100, 100, -100, 100, 1, 1000),
    lookAt([0, 200, 0], [0, 0, 0], [0, 0, 1]),
  );
  const project = (v) =>
    [0, 1].map((row) => [...v, 1].reduce((n, x, i) => n + top[i * 4 + row] * x, 0));
  assert.ok(project([10, 0, 0])[0] > 0);
  assert.ok(project([0, 0, 10])[1] > 0);
  assert.deepEqual(project([10, 0, 10]), project([10, 50, 10]));
});
test('hardware box interference is reported as potential without inventing a wood collision', () => {
  const wood = { x: 0, y: 0, z: 0, w: 100, h: 100, d: 100 },
    handle = { x: 100, y: 40, z: 0, w: 30, h: 20, d: 20, hardware: 'handle' },
    a = {
      pose: { id: 'a', x: 500, y: 0, z: 500, rotation: 0 },
      name: 'A',
      parts: [wood],
      visual: [wood, handle],
      minY: 0,
    },
    b = { pose: { id: 'b', x: 620, y: 0, z: 500, rotation: 0 }, name: 'B', parts: [wood], minY: 0 };
  const issues = roomIssues(newRoom('R'), [a, b]);
  assert.ok(issues.some((i) => i.kind === 'hardware'));
  assert.ok(!issues.some((i) => i.kind === 'unit'));
});
test('illustrative internal hinge plates do not create false external layout collisions', () => {
  const wood = { x: 0, y: 0, z: 0, w: 100, h: 100, d: 100 },
    hinge = { x: 100, y: 40, z: 0, w: 30, h: 20, d: 20, hardware: 'hinge' },
    a = {
      pose: { id: 'a', x: 500, y: 0, z: 500, rotation: 0 },
      name: 'A',
      parts: [wood],
      visual: [wood, hinge],
      minY: 0,
    },
    b = { pose: { id: 'b', x: 620, y: 0, z: 500, rotation: 0 }, name: 'B', parts: [wood], minY: 0 };
  assert.deepEqual(roomIssues(newRoom('R'), [a, b]), []);
});
