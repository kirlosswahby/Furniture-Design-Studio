import test from 'node:test';
import assert from 'node:assert/strict';
import {
  finishes,
  appearanceOf,
  appearanceForFinish,
  validateAppearance,
} from '../../src/domain/appearance.js';
import { withAppearance } from '../../src/application/appearance.js';
import { texturePixels } from '../../src/rendering/wood-texture.js';
import {
  surfaceTransform,
  materialAxes,
  visualGroup,
} from '../../src/rendering/material-surface.js';
import { fromCabinetDocument, configureBody } from '../../src/engine/free-layout.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { nestOrder } from '../../src/engine/nesting.js';
import { decodeFreeBackup, decodeProjectBackup } from '../../src/storage/backups.js';
const appearance = { version: 1, body: 'solid-white', front: 'walnut', grainScale: 1 };
const state = () => fromCabinetDocument(createTemplateDesign('base2'));
test('palette has unique grain and solid choices, and legacy finishes map predictably', () => {
  assert.equal(new Set(finishes.map((f) => f.id)).size, finishes.length);
  assert.ok(finishes.filter((f) => f.kind === 'wood').length >= 6);
  assert.ok(finishes.some((f) => f.id === 'solid-white'));
  assert.ok(finishes.some((f) => f.id === 'solid-brown'));
  for (const finish of ['wood', 'white', 'gray', 'dark'])
    assert.doesNotThrow(() => validateAppearance(appearanceForFinish(finish)));
  assert.equal(appearanceOf({ finish: 'white' }).body, 'solid-white');
  assert.equal(appearanceOf({ finish: 'dark' }).front, 'solid-brown');
});
test('unknown visual IDs, future versions and invalid grain scales fail before storage', () => {
  for (const bad of [
    null,
    [],
    { ...appearance, version: 2 },
    { ...appearance, body: 'unknown' },
    { ...appearance, grainScale: NaN },
    { ...appearance, grainScale: 0.1 },
    { ...appearance, grainScale: 3 },
    { ...appearance, material: 'PLY' },
  ])
    assert.throws(() => validateAppearance(bad));
  const s = state();
  s.appearance = { ...appearance, body: 'bad' };
  assert.throws(() => validateFreeData(s));
  const d = createTemplateDesign('base2');
  d.model.appearance = { ...appearance, version: 2 };
  assert.throws(() => fromCabinetDocument(d));
});
test('appearance is immutable visual metadata; geometry, cut dimensions, grain and nesting are unchanged', () => {
  const s = state(),
    copy = structuredClone(s),
    next = withAppearance(s, appearance),
    a = calculateFreeDesign(s),
    b = calculateFreeDesign(next);
  assert.deepEqual(s, copy);
  assert.deepEqual(a.parts, b.parts);
  assert.deepEqual(a.cuts, b.cuts);
  assert.deepEqual(a.issues, b.issues);
  assert.deepEqual(a.collisions, b.collisions);
  const project = { code: 'P001' },
    unit = { code: 'U01', name: 'Unit', revision: 1, data: { documentType: 'free', state: s } },
    old = collectWorkspaceCuts(project, unit),
    newRows = collectWorkspaceCuts(project, {
      ...unit,
      data: { documentType: 'free', state: next },
    });
  assert.deepEqual(old, newRows);
  const settings = {
    sheetL: 2440,
    sheetW: 1220,
    kerf: 3,
    trim: 10,
    grainLock: false,
    mode: 'workshop',
  };
  assert.deepEqual(nestOrder(old, settings), nestOrder(newRows, settings));
  assert.deepEqual(next.sourceDocument.model.appearance, appearance);
});
test('source regeneration, free JSON and project reindexing retain body and front appearances', () => {
  const s = configureBody(withAppearance(state(), appearance), {
    baseType: 'legs',
    baseHeight: 100,
  });
  assert.deepEqual(s.appearance, appearance);
  assert.deepEqual(s.sourceDocument.model.appearance, appearance);
  const saved = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 9, state: s }));
  assert.deepEqual(saved.appearance, appearance);
  const project = {
    id: 'p',
    code: 'P001',
    name: 'Palette',
    units: [{ id: 'u', code: 'U01', name: 'Unit', data: { documentType: 'free', state: s } }],
    orders: [],
  };
  const [copy] = decodeProjectBackup(JSON.stringify({ projectVersion: 2, projects: [project] }), [
    project,
  ]);
  assert.deepEqual(copy.units[0].data.state.appearance, appearance);
});
test('body/front roles and manufacturing axes include shelves, vertical sides and drawer boxes', () => {
  assert.equal(visualGroup({ layoutKind: 'face' }), 'front');
  assert.equal(visualGroup({ meta: { role: 'face', drawer: 0 } }), 'front');
  assert.equal(visualGroup({ kind: 'face' }), 'front');
  assert.equal(visualGroup({ meta: { role: 'drawerbox' } }), 'body');
  for (const [p, axes] of [
    [{ role: 'side' }, ['y', 'z']],
    [{ role: 'horizontal' }, ['x', 'z']],
    [{ role: 'vertical' }, ['y', 'x']],
    [{ meta: { role: 'side' } }, ['y', 'z']],
    [{ meta: { role: 'shelf' } }, ['x', 'z']],
    [{ meta: { orient: 'drawerSide' } }, ['z', 'y']],
    [{ meta: { orient: 'drawerBottom' } }, ['x', 'z']],
    [{ meta: { role: 'plinth' } }, ['x', 'y']],
  ])
    assert.deepEqual(materialAxes(p), axes);
});
const quad = [
    [0, 0, 0],
    [0, 700, 0],
    [400, 700, 0],
    [400, 0, 0],
  ],
  project = (q) => ({ x: 40 + q[0] * 2 + q[2] * 0.5, y: 30 - q[1] * 3 + q[2] * 0.2 });
test('grain L and W rotate the texture relative to real part axes', () => {
  const screen = quad.map(project),
    a = surfaceTransform(quad, screen, { role: 'vertical', grain: 'L' }),
    b = surfaceTransform(quad, screen, { role: 'vertical', grain: 'W' });
  assert.ok(a.a > 0 && a.d < 0 && a.b === 0 && a.c === 0);
  assert.ok(b.b < 0 && b.c > 0 && b.a === 0 && b.d === 0);
  assert.equal(a.e, 40);
  assert.equal(a.f, 30);
  assert.equal(b.e, 40);
  assert.equal(b.f, 30);
});
test('routed coplanar tiles share exactly one texture origin and do not reset grain at seams', () => {
  const piece = { role: 'vertical', grain: 'L' },
    a = surfaceTransform(quad, quad.map(project), piece),
    tile = [
      [200, 100, 0],
      [200, 500, 0],
      [400, 500, 0],
      [400, 100, 0],
    ],
    b = surfaceTransform(tile, tile.map(project), piece);
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, k);
});
test('texture follows door rotation and explodes with the owner without changing size', () => {
  const q = quad.map((v) => ({ x: 150 + v[0] * 0.5, y: 200 - v[1] * 2 + v[0] * 0.2 })),
    a = surfaceTransform(quad, q, { role: 'vertical', grain: 'L' });
  assert.ok(Math.abs(a.a - (0.5 * 280) / 256) < 1e-9);
  assert.equal(a.e, 150);
  assert.equal(a.f, 200);
  const scaled = surfaceTransform(quad, q, { role: 'vertical', grain: 'L' }, 1.5);
  assert.equal(scaled.a, a.a * 1.5);
  assert.equal(scaled.d, a.d * 1.5);
  assert.equal(scaled.e, a.e);
  assert.equal(
    surfaceTransform(
      quad,
      quad.map(() => ({ x: 0, y: 0 })),
      { role: 'vertical' },
    ),
    null,
  );
});
test('generated samples are deterministic, visibly grained and different from solid colours', () => {
  const a = texturePixels('walnut', 64, 192),
    b = texturePixels('walnut', 64, 192);
  assert.deepEqual(a, b);
  const solid = texturePixels('solid-brown', 64, 192);
  for (let i = 4; i < solid.data.length; i += 4) assert.equal(solid.data[i], solid.data[0]);
  const unique = new Set();
  let across = 0,
    along = 0;
  for (let y = 1; y < 191; y++)
    for (let x = 1; x < 63; x++) {
      const i = (y * 64 + x) * 4;
      unique.add(a.data[i]);
      across += Math.abs(a.data[i] - a.data[i - 4]);
      along += Math.abs(a.data[i] - a.data[i - 64 * 4]);
    }
  assert.ok(unique.size > 15);
  assert.ok(across > along, 'fibres have stronger variation across than along their length');
  assert.notDeepEqual(a.data, texturePixels('oak-natural', 64, 192).data);
});
