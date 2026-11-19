import test from 'node:test';
import assert from 'node:assert/strict';
import { templates } from '../../src/domain/templates.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import {
  calculateDesign,
  createCalculationContext,
  collectProjectUnitCuts,
} from '../../src/engine/cabinet.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  configureCell,
  createFreeCabinet,
  freeSpaces,
  addCellShelves,
  resizeFreeDesign,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import { manufacturingPieceMarks } from '../../src/rendering/manufacturing-marks.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
import { roomObstructionParts, roomIssues } from '../../src/engine/room-geometry.js';
import { newRoom } from '../../src/domain/room.js';
const eps = (a, b) => assert.ok(Math.abs(a - b) < 0.011, `${a} ≠ ${b}`);
for (const assembly of ['sides', 'top'])
  test('independent frame, groove and edgebanding arithmetic ' + assembly, () => {
    const d = createTemplateDesign('base1');
    Object.assign(d.model, {
      W: 600,
      H: 720,
      D: 560,
      T: 18,
      B: 8,
      E: 1,
      assembly,
      openTop: false,
      back: 'groove',
      groove: 8,
      setback: 10,
    });
    d.overrides = { left: { sides: { top: true, bottom: false, left: false, right: false } } };
    const r = calculateDesign(d);
    assert.equal(r.error, '');
    const side = r.parts.find((p) => p.id === 'left'),
      top = r.parts.find((p) => p.id === 'top'),
      back = r.parts.find((p) => p.id === 'back');
    eps(side.h, assembly === 'sides' ? 720 : 684);
    eps(top.w, assembly === 'sides' ? 564 : 600);
    assert.deepEqual([back.x, back.y, back.z, back.w, back.h, back.d], [10, 10, 542, 580, 700, 8]);
    const cut = r.cuts.find((p) => p.id === 'left');
    eps(cut.cut[0], side.h - 1);
    eps(cut.cut[1], 560);
    eps(cut.cut[2], 18);
  });
test('independent inset/overlay front, box, drawer bottom and net-height calculation', () => {
  for (const mount of ['inset', 'overlay'])
    for (const bottomMode of ['inside', 'under']) {
      const d = createTemplateDesign('drawer3');
      Object.assign(d.model, { mount, drawerBottomMode: bottomMode, openTop: false });
      const r = calculateDesign(d);
      assert.equal(r.error, '');
      const faces = r.parts.filter((p) => p.kind === 'face'),
        box = r.parts.find((p) => p.id.endsWith('_0SideL')),
        end = r.parts.find((p) => p.id.endsWith('_0Front')),
        bottom = r.parts.find((p) => p.id.endsWith('_0Bottom'));
      const net = mount === 'overlay' ? 710 : 674;
      faces.forEach((p) => {
        eps(p.h, net / 3);
        eps(p.w, mount === 'overlay' ? 596 : 560);
      });
      eps(box.x, 30.5);
      eps(end.w, 503);
      eps(box.d, mount === 'inset' ? 512 : 530);
      eps(bottom.d, box.d - (bottomMode === 'inside' ? 36 : 0));
      eps(bottom.w, bottomMode === 'inside' ? 503 : 539);
      const context = createCalculationContext(d);
      context.build();
      context.actualDrawerHeights(0, 0, 0).forEach((h, i) => eps(h, faces[i].h));
    }
});
test('unsafe reinforcement/divider/front/drawer combinations cannot issue cuts; valid reinforcement remains available', () => {
  for (const id of ['base2', 'drawer3'])
    for (const mount of ['overlay', 'inset']) {
      const d = createTemplateDesign(id);
      Object.assign(d.model, { openTop: false, extraRails: 1, mount });
      assert.match(calculateDesign(d).error, /تداخل فعلي/);
      assert.throws(
        () => collectProjectUnitCuts({ code: 'P001' }, { code: 'U01', data: d }),
        /تداخل فعلي/,
      );
    }
  const d = createTemplateDesign('base1');
  d.bayTiers[0][0].columns[0].mode = 'open';
  Object.assign(d.model, { openTop: false, extraRails: 1 });
  assert.equal(calculateDesign(d).error, '');
});
test('shared frame adapters cannot suppress a known invalid source assembly', () => {
  const d = createTemplateDesign('base2');
  Object.assign(d.model, { openTop: false, extraRails: 1 });
  assert.throws(() => fromCabinetDocument(d), /تداخل فعلي/);
});
test('edge marks follow raw-cut L/W physical datums with one marked edge, including clockwise rotation', () => {
  const positions = {
    top: ['left', 'top'],
    bottom: ['right', 'bottom'],
    left: ['top', 'right'],
    right: ['bottom', 'left'],
  };
  for (const [key, expected] of Object.entries(positions))
    for (const rotated of [false, true]) {
      const svg = manufacturingPieceMarks(
        { edges: { [key]: true } },
        { x: 0, y: 0, L: rotated ? 300 : 699, W: rotated ? 699 : 300, rotated },
        1,
      );
      const n = Object.fromEntries(
        [...svg.matchAll(/(x1|x2|y1|y2)="([\d.]+)"/g)].map((m) => [m[1], +m[2]]),
      );
      const side = expected[+rotated];
      if (['left', 'right'].includes(side)) {
        eps(n.x1, n.x2);
        eps(n.x1, side === 'left' ? 3 : (rotated ? 300 : 699) - 3);
      } else {
        eps(n.y1, n.y2);
        eps(n.y1, side === 'top' ? 3 : (rotated ? 699 : 300) - 3);
      }
    }
});
test('project import rejects duplicate unit codes/IDs without damaging valid older identity-less units', () => {
  const d = createTemplateDesign('base1'),
    units = [
      { code: 'U01', id: 'a', name: 'one', data: d },
      { code: 'U01', id: 'b', name: 'two', data: d },
    ];
  const payload = () =>
    JSON.stringify({ projectVersion: 1, projects: [{ name: 'Example', units, orders: [] }] });
  assert.throws(() => decodeProjectBackup(payload()), /مكرر/);
  units[1].code = 'U02';
  units[1].id = 'a';
  assert.throws(() => decodeProjectBackup(payload()), /مكرر/);
  delete units[0].id;
  delete units[1].id;
  assert.equal(decodeProjectBackup(payload())[0].units.length, 2);
});
test('room collisions include actual generated slide mesh names', () => {
  const slide = { x: 0, y: 0, z: 0, w: 10, h: 20, d: 100, hardware: 'slide-fixed' },
    m = { ...slide, hardware: 'slide-moving' },
    hinge = { ...slide, hardware: 'hinge' };
  assert.deepEqual(roomObstructionParts([slide, m, hinge]), [slide, m]);
  const issues = roomIssues(newRoom('R'), [
    {
      name: 'Example',
      pose: { id: 'A', x: 3995, y: 0, z: 100, rotation: 0 },
      minY: 0,
      parts: [{ x: 0, y: 0, z: 0, w: 5, h: 100, d: 100 }],
      visual: [slide],
    },
  ]);
  assert.ok(issues.some((i) => i.kind === 'hardware'));
});
for (const row of templates)
  test('actual closed 3D vertices vs independent physical dimensions and cuts: ' + row[1], () => {
    const d = defaultBindCabinet(createCatalogTemplate(row[1]), initialCatalog()),
      s = fromCabinetDocument(d),
      before = structuredClone(s),
      r = calculateFreeDesign(s);
    assert.deepEqual(r.issues, []);
    assert.deepEqual(r.collisions, []);
    const meshes = displayScene(s, (p) => p, { hardware: false }).filter((m) => m.wood);
    assert.equal(meshes.length, r.parts.length);
    for (const p of r.parts) {
      const match = meshes.find((m) => m.id === p.id);
      assert.ok(match);
      const points = displayPartMesh(match, s, {}).mesh.points;
      for (const [i, axis, size] of [
        [0, 'x', 'w'],
        [1, 'y', 'h'],
        [2, 'z', 'd'],
      ]) {
        eps(Math.min(...points.map((q) => q[i])), p[axis]);
        eps(Math.max(...points.map((q) => q[i])), p[axis] + p[size]);
      }
      const cut = r.cuts.find((c) => c.id === p.id),
        e = p.edges;
      eps(cut.cut[0], cut.final[0] - s.E * (+!!e.top + +!!e.bottom));
      eps(cut.cut[1], cut.final[1] - s.E * (+!!e.left + +!!e.right));
    }
    displayScene(s, (p) => p, { open: true, hideBack: true, hardware: true });
    assert.deepEqual(s, before);
  });

test('independent signed triangle volume confirms actual 8 mm back groove removal from a side', () => {
  const d = createTemplateDesign('base1');
  Object.assign(d.model, { openTop: false, back: 'groove', groove: 8, setback: 10 });
  const s = fromCabinetDocument(d),
    side = displayScene(s, (p) => p, { hardware: false }).find((p) => p.templateId === 'left');
  const mesh = displayPartMesh(side, s, {}).mesh;
  let volume = 0;
  for (const face of mesh.faces)
    for (let i = 1; i < face.length - 1; i++) {
      const a = mesh.points[face[0]],
        b = mesh.points[face[i]],
        c = mesh.points[face[i + 1]];
      volume +=
        (a[0] * (b[1] * c[2] - b[2] * c[1]) +
          a[1] * (b[2] * c[0] - b[0] * c[2]) +
          a[2] * (b[0] * c[1] - b[1] * c[0])) /
        6;
    }
  eps(Math.abs(volume), 720 * 18 * 560 - 8 * 8 * 700);
});

for (const T of [12, 25])
  test('independent material and individual shelf thickness arithmetic T=' + T, () => {
    const d = createTemplateDesign('base1');
    Object.assign(d.model, { W: 1000, H: 900, D: 600, T, FT: 25, back: 'groove', openTop: false });
    const cell = d.bayTiers[0][0].columns[0];
    cell.shelves = 2;
    d.partConfig['shelf_b0t0c0_0'] = { thickness: 31 };
    const r = calculateDesign(d);
    assert.equal(r.error, '');
    const shelf = r.parts.find((p) => p.id === 'shelf_b0t0c0_0');
    eps(shelf.w, 1000 - 2 * T);
    eps(shelf.h, 31);
    eps(shelf.y, T + (900 - 2 * T) / 3 - 31 / 2);
    const back = r.parts.find((p) => p.id === 'back');
    eps(back.w, 1000 - 2 * T + 16);
    eps(back.h, 900 - 2 * T + 16);
  });
