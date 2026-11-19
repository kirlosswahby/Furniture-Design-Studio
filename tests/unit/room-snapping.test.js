import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom } from '../../src/domain/room.js';
import {
  roomBounds,
  roomWallDistances,
  nearestRoomWall,
  snapRoomPose,
} from '../../src/engine/room-geometry.js';
const r = newRoom('R'),
  box = { x: 0, y: 0, z: 0, w: 600, h: 720, d: 560 };
const entry = (id, x, z, y = 0, rotation = 0) => ({
  pose: { id, x, y, z, rotation },
  parts: [box],
  minY: 0,
});
test('magnet closes exact gap even when wall plane is off grid, without touching data', () => {
  const e = entry('A', 500, 2427.5),
    before = structuredClone(e),
    out = snapRoomPose(r, [e], 'A', { x: 550, z: 2427.5 });
  assert.equal(out.pose.z, 2440);
  assert.equal(out.pose.x, 550);
  assert.deepEqual(out.guides, ['north']);
  assert.deepEqual(e, before);
});
test('all four walls and rotations use actual transformed physical bounds', () => {
  for (const rotation of [0, 90, 180, 270])
    for (const wall of ['north', 'south', 'west', 'east']) {
      const e = entry('A', 1000, 1000, 0, rotation),
        b = roomBounds(e.parts, e.pose, 0);
      const patch = {
        north: { z: e.pose.z + r.depth - b.maxZ - 7 },
        south: { z: e.pose.z - b.minZ + 7 },
        west: { x: e.pose.x - b.minX + 7 },
        east: { x: e.pose.x + r.width - b.maxX - 7 },
      }[wall];
      const out = snapRoomPose(r, [e], 'A', patch);
      assert.ok(Math.abs(roomWallDistances(r, { ...e, pose: out.pose })[wall]) < 1e-8);
    }
});
test('nonzero installation gap and a wall lock survive tangential grid moves', () => {
  const e = entry('A', 500, 2430);
  const out = snapRoomPose(r, [e], 'A', { x: 617, z: 2000 }, { lockedWall: 'north', gap: 10 });
  assert.equal(out.pose.x, 617);
  assert.equal(out.pose.z, 2430);
  assert.equal(nearestRoomWall(r, { ...e, pose: out.pose })[0], 'north');
});
test('unit adjacency respects height and cross-axis intersection', () => {
  const a = entry('A', 100, 1000),
    b = entry('B', 715, 1000),
    c = entry('C', 715, 1000, 1000);
  assert.equal(snapRoomPose(r, [a, b], 'A', {}).pose.x, 115);
  assert.equal(snapRoomPose(r, [a, c], 'A', {}).pose.x, 100);
  assert.equal(snapRoomPose(r, [a, entry('D', 715, 2000)], 'A', {}).pose.x, 100);
});
test('external handles are included and magnet tolerances do not force far relocation', () => {
  const e = entry('A', 500, 2448);
  e.footprint = [box, { x: 0, y: 100, z: 560, w: 50, h: 20, d: 12 }];
  assert.equal(snapRoomPose(r, [e], 'A', {}).pose.z, 2428);
  assert.equal(snapRoomPose(r, [entry('A', 500, 2000)], 'A', {}).pose.z, 2000);
  assert.throws(() => snapRoomPose(r, [e], 'A', {}, { tolerance: NaN }));
});
