import test from 'node:test';
import assert from 'node:assert/strict';
import { newRoom, validateRoom } from '../../src/domain/room.js';
import { roomBackupVersion } from '../../src/domain/room-appliances.js';
import {
  createProjectRoom,
  addRoomUnit,
  addRoomAppliance,
  updateRoomAppliance,
  removeRoomItem,
  setRoomPose,
  roomUnits,
} from '../../src/application/room-workspace.js';
import {
  applianceBox,
  roomBox,
  roomBounds,
  roomNudge,
  roomIssues,
  contactSurfaces,
} from '../../src/engine/room-geometry.js';
import { applianceGeometry } from '../../src/rendering/room-appliances.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import { rayTriangle } from '../../src/rendering/room-math.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
const device = (patch = {}) => ({
    id: 'A',
    type: 'fridge',
    name: 'Device',
    color: '#d9dfe3',
    W: 700,
    H: 1800,
    D: 700,
    x: 500,
    y: 0,
    z: 2300,
    rotation: 0,
    ...patch,
  }),
  project = () =>
    createProjectRoom(
      { id: 'P', code: 'P001', name: 'Synthetic', units: [], orders: [] },
      'R',
      'Kitchen',
    ),
  add = (p = project(), a = device()) => addRoomAppliance(p, 'R', a),
  entry = (a) => ({ pose: a, name: a.name, parts: [applianceBox(a)], minY: 0 });
test('devices are independent envelopes with no project manufacturing units', () => {
  const before = project(),
    p = add(before);
  assert.equal(p.rooms[0].version, 2);
  assert.equal(p.rooms[0].appliances.length, 1);
  assert.deepEqual(p.units, []);
  assert.deepEqual(roomUnits(p, 'R'), []);
  assert.deepEqual(before, project());
  assert.equal(roomBackupVersion([p]), 9);
  assert.equal(roomBackupVersion([before]), 8);
});
test('device save/import is self contained and rejects old or unsupported envelope', () => {
  const p = add(),
    incoming = decodeProjectBackup(JSON.stringify({ projectVersion: 9, projects: [p] }));
  assert.deepEqual(incoming[0].rooms, p.rooms);
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 8, projects: [p] })));
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 11, projects: [p] })));
  const old = newRoom('R');
  assert.deepEqual(validateRoom(old, []), old);
  assert.throws(() => validateRoom({ ...old, appliances: [device()] }, []));
});
test('device resize, pose, delete are immutable and retain captured orders', () => {
  const p = add();
  p.orders = [{ id: 'captured', parts: [{ code: 'unchanged' }] }];
  const before = structuredClone(p),
    resized = updateRoomAppliance(p, 'R', 'A', { W: 800, H: 1900, D: 750 }),
    moved = setRoomPose(resized, 'R', 'A', { x: 10.5, z: 30, rotation: 37.5 }),
    removed = removeRoomItem(moved, 'R', 'A');
  assert.deepEqual(
    [
      resized.rooms[0].appliances[0].W,
      resized.rooms[0].appliances[0].H,
      resized.rooms[0].appliances[0].D,
    ],
    [800, 1900, 750],
  );
  assert.equal(moved.rooms[0].appliances[0].x, 10.5);
  assert.deepEqual(removed.orders, p.orders);
  assert.equal(removed.rooms[0].appliances.length, 0);
  assert.deepEqual(p, before);
});
test('invalid devices and cross-kind duplicate IDs reject transactionally', () => {
  const p = add(),
    before = structuredClone(p);
  for (const patch of [
    { W: 0 },
    { D: NaN },
    { H: 10001 },
    { x: Infinity },
    { rotation: NaN },
    { type: 'invented' },
    { color: 'red' },
    { name: '' },
    { unitId: 'U' },
  ])
    assert.throws(() => add(project(), device(patch)));
  assert.throws(() => add(p));
  assert.throws(() => updateRoomAppliance(p, 'R', 'A', { type: 'cooker' }));
  assert.deepEqual(p, before);
});
for (const type of ['fridge', 'cooker', 'generic'])
  test('schematic device geometry matches exact nominal dimensions: ' + type, () => {
    for (const size of [100, 700, 10000]) {
      const a = device({ type, W: size, H: size * 0.8 + 100, D: size * 0.6 + 100 }),
        g = applianceGeometry(a),
        b = roomBounds(g.visual, { x: 0, y: 0, z: 0, rotation: 0 }, 0);
      assert.ok(g.visual.every((p) => !p.wood && !p.hardware));
      assert.deepEqual([b.minX, b.minY, b.minZ], [0, 0, 0]);
      for (const [actual, expected] of [
        [b.maxX, a.W],
        [b.maxY, a.H],
        [b.maxZ, a.D],
      ])
        assert.ok(Math.abs(actual - expected) < 1e-6);
    }
  });
for (const [wall, pose, delta] of [
  ['north', { x: 500, z: 2300 }, { x: 50, z: 0 }],
  ['south', { x: 500, z: 0 }, { x: -50, z: 0 }],
  ['west', { x: 0, z: 1000 }, { x: 0, z: 50 }],
  ['east', { x: 3300, z: 1000 }, { x: 0, z: -50 }],
])
  test('wall-relative keyboard motion preserves wall gap: ' + wall, () => {
    const r = newRoom('R'),
      a = device(pose),
      e = entry(a),
      p = roomNudge(r, e, 1);
    assert.deepEqual(p, { x: a.x + delta.x, z: a.z + delta.z });
    const reverse = roomNudge(r, entry({ ...a, ...p }), -1);
    assert.deepEqual(reverse, { x: a.x, z: a.z });
  });
test('rotated wall sliding preserves exact gap and disabled Snap uses 1mm', () => {
  const r = newRoom('R'),
    a = device({ rotation: 90, x: 1000, z: 3000 }),
    e = entry(a);
  const before = roomBounds(e.parts, a, 0),
    patch = roomNudge(r, e, 1),
    after = roomBounds(e.parts, { ...a, ...patch }, 0);
  assert.ok(Math.abs(before.maxZ - after.maxZ) < 1e-8);
  r.snap.enabled = false;
  assert.equal(roomNudge(r, e, 1).x, a.x + 1);
});
test('collision surfaces identify right and left involved sides, not entire units', () => {
  const shape = { x: 0, y: 0, z: 0, w: 100, h: 500, d: 400 },
    a = roomBox(shape, { x: 500, y: 0, z: 500, rotation: 0 }, 0),
    b = roomBox(shape, { x: 590, y: 0, z: 500, rotation: 0 }, 0),
    sa = contactSurfaces(a, b, 'a'),
    sb = contactSurfaces(b, a, 'b');
  assert.ok(sa.normal[0] === 1 && sa.normal[1] === 0 && sa.normal[2] === 0);
  assert.ok(sa.points.every((p) => p[0] === 600));
  assert.ok(sb.normal[0] === -1 && sb.points.every((p) => p[0] === 590));
  const r = newRoom('R'),
    issues = roomIssues(r, [
      entry(device({ W: 100, H: 500, D: 400, x: 500, z: 500 })),
      entry(device({ id: 'B', W: 100, H: 500, D: 400, x: 590, z: 500 })),
    ]);
  assert.equal(issues[0].kind, 'unit');
  assert.equal(issues[0].surfaces.length, 2);
});
test('device wall and furniture interference use full nominal volume', () => {
  const a = device({ x: -30 }),
    r = newRoom('R');
  assert.ok(roomIssues(r, [entry(a)]).some((i) => i.kind === 'wall' && i.surfaces.length));
  const b = device({ id: 'B', x: 100, z: 2300 });
  assert.ok(roomIssues(r, [entry(device()), entry(b)]).some((i) => i.kind === 'unit'));
});
for (const type of ['base2', 'drawer3'])
  test(
    'shared front motion retains materials, local texture points and all cut dimensions: ' + type,
    () => {
      const data = defaultBindCabinet(createTemplateDesign(type), initialCatalog()),
        state = fromCabinetDocument(data),
        before = structuredClone(state),
        meshes = displayScene(state, (p) => p),
        outputs = meshes.map((p) =>
          displayPartMesh(p, state, { doorsOpen: true, drawersOpen: true }),
        );
      assert.deepEqual(state, before);
      assert.ok(
        outputs.some(
          (m) =>
            JSON.stringify(m.mesh.points) !==
            JSON.stringify(displayPartMesh(meshes[outputs.indexOf(m)], state, {}).mesh.points),
        ),
      );
      const p = addRoomUnit(project(), 'R', data, 'Unit', {
          unit: 'U',
          instance: 'I',
          date: 'now',
        }),
        cuts = collectWorkspaceCuts(p, p.units[0]),
        withDevice = add(p);
      assert.deepEqual(collectWorkspaceCuts(withDevice, withDevice.units[0]), cuts);
      assert.equal(roomUnits(withDevice, 'R').length, 1);
    },
  );
test('ray selection tests actual displayed triangles and rejects empty triangle-box space', () => {
  assert.equal(rayTriangle([0.2, 0.2, -10], [0, 0, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0]), 10);
  assert.equal(rayTriangle([0.9, 0.9, -10], [0, 0, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0]), null);
  assert.equal(rayTriangle([0.2, 0.2, -10], [0, 0, -1], [0, 0, 0], [1, 0, 0], [0, 1, 0]), null);
});
test('door and drawer switches independently preserve other groups and fixed hardware', () => {
  const data = defaultBindCabinet(createTemplateDesign('drawer3'), initialCatalog()),
    state = fromCabinetDocument(data),
    original = displayScene(state, (p) => p);
  for (const p of original) {
    const closed = displayPartMesh(p, state, {}).mesh.points,
      doorsOnly = displayPartMesh(p, state, { doorsOpen: true }).mesh.points;
    assert.deepEqual(doorsOnly, closed);
    if (p.fixed)
      assert.deepEqual(displayPartMesh(p, state, { drawersOpen: true }).mesh.points, closed);
  }
});
test('sliding front presentation reuses its track direction and leaves cuts untouched', async () => {
  const { configureCell, freeRegions } = await import('../../src/engine/free-layout.js'),
    data = defaultBindCabinet(createTemplateDesign('baseShelves2'), initialCatalog()),
    state0 = fromCabinetDocument(data),
    state = configureCell(state0, freeRegions(state0)[0].id, {
      mode: 'sliding',
      slidingCount: 2,
      trackCount: 2,
      handle: 'none',
    }),
    before = structuredClone(state),
    faces = displayScene(state, (p) => p).filter((p) => p.meta?.sliding && !p.fixed),
    mesh = displayPartMesh(faces[0], state, { doorsOpen: true }).mesh,
    closed = displayPartMesh(faces[0], state, {}).mesh;
  assert.ok(Math.abs(mesh.points[0][0] - closed.points[0][0]) > 100);
  assert.equal(mesh.points[0][2], closed.points[0][2]);
  assert.deepEqual(state, before);
});
test('boundary and ceiling issues have localized surfaces and exact touch is allowed', () => {
  const r = newRoom('R');
  for (const pose of [{ x: -20 }, { y: 2600 }, { z: -30 }, { x: 3800 }]) {
    const issues = roomIssues(r, [entry(device(pose))]);
    assert.ok(issues.some((i) => ['boundary', 'height'].includes(i.kind) && i.surfaces.length));
  }
  const a = device({ x: 500 }),
    b = device({ id: 'B', x: 1200 });
  assert.ok(!roomIssues(r, [entry(a), entry(b)]).some((i) => i.kind === 'unit'));
});
