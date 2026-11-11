import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  calculateDesign,
  createCalculationContext,
  collectProjectUnitCuts,
} from '../../src/engine/cabinet.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { normalizeDesign } from '../../src/domain/design.js';
const fixture = JSON.parse(readFileSync(new URL('../fixtures/v1.0.13.json', import.meta.url)));
const get = (id) => structuredClone(fixture.cases.find((c) => c.name === id).input);
for (const item of fixture.cases)
  test('v1.0.13 exact manufacturing parity: ' + item.name, () => {
    const before = JSON.stringify(item.input),
      result = calculateDesign(item.input);
    assert.equal(JSON.stringify(item.input), before, 'input was mutated');
    assert.equal(result.error, item.error);
    assert.equal(result.parts.length, item.expectedPartCount);
    assert.equal(
      createHash('sha256')
        .update(JSON.stringify({ parts: result.parts, cuts: result.cuts, error: result.error }))
        .digest('hex'),
      item.expectedHash,
    );
  });
test('independent arithmetic: bay width, door size and edge banding', () => {
  const r = calculateDesign(get('base2'));
  assert.equal(r.error, '');
  assert.deepEqual(createCalculationContext(get('base2')).bayWidthInfo().widths, [273, 273]);
  const faces = r.parts.filter((p) => p.kind === 'face');
  assert.deepEqual(
    faces.map((p) => [p.x, p.w, p.h]),
    [
      [2, 297, 716],
      [301, 297, 716],
    ],
  );
  assert.deepEqual(r.cuts.find((p) => p.id === faces[0].id).cut, [714, 295, 18]);
});
test('independent arithmetic: telescopic side clearances', () => {
  const r = calculateDesign(get('drawer3')),
    sides = r.parts.filter((p) => /box_b0t0c0_0Side/.test(p.id));
  assert.equal(sides[1].x + sides[1].w - sides[0].x, 564 - 2 * 12.5);
  assert.equal(sides[0].d, 530);
  assert.ok(Math.abs(sides[0].h - 176.66666666666666) < 1e-8);
});
test('calculations interleave without leaking document state', () => {
  const a = get('base2'),
    b = get('studyDeskDrawBoth'),
    before = calculateDesign(a);
  calculateDesign(b);
  assert.deepEqual(calculateDesign(a), before);
  const context = createCalculationContext(a);
  context.build();
  calculateDesign(b);
  assert.deepEqual(context.result(), before);
});
test('unit cut collection is independent of editor and does not mutate input', () => {
  const a = get('per-part-overrides'),
    before = structuredClone(a),
    rows = collectProjectUnitCuts(
      { code: 'P001' },
      { code: 'U01', name: 'Test', revision: 2, data: a },
    );
  assert.deepEqual(a, before);
  assert.equal(rows.find((p) => p.id === 'back').cut, false);
  assert.equal(rows.find((p) => p.id === 'drawerFace_b0t0c0_0').grain, 'W');
  assert.ok(rows.every((p) => p.code.startsWith('P001-U01-') && p.unitRevision === 2));
});
test('legacy JSON without modern tier fields normalizes without mutation', () => {
  const a = get('base2');
  delete a.bayTiers;
  delete a.partConfig;
  delete a.cutExcluded;
  const b = structuredClone(a);
  const normalized = normalizeDesign(a);
  assert.equal(normalized.bayTiers.length, 2);
  assert.deepEqual(a, b);
  assert.equal(calculateDesign(a).error, '');
});
const settings = {
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 10,
  grainLock: false,
  mode: 'workshop',
};
for (const item of fixture.cases.slice(0, 58))
  test('nesting constraints: ' + item.name, () => {
    const rows = collectProjectUnitCuts(
      { code: 'P001' },
      { code: 'U01', name: 'u', data: item.input },
    );
    const impossible = rows.some(
      (p) =>
        p.cut &&
        p.grain !== 'free' &&
        (p.grain === 'W' ? p.W > 2420 || p.L > 1200 : p.L > 2420 || p.W > 1200),
    );
    if (impossible) {
      assert.throws(() => nestOrder(rows, settings));
      return;
    }
    const plan = nestOrder(rows, settings);
    assert.equal(validateSheetPlan(plan, rows, settings).pieces, rows.filter((p) => p.cut).length);
    let codes = [];
    for (const sh of plan)
      for (const [i, a] of sh.placements.entries()) {
        assert.ok(a.x >= 10 && a.y >= 10 && a.x + a.L <= 2430.00001 && a.y + a.W <= 1210.00001);
        codes.push(a.code);
        for (const b of sh.placements.slice(0, i)) {
          const xGap = Math.max(b.x - a.x - a.L, a.x - b.x - b.L),
            yGap = Math.max(b.y - a.y - a.W, a.y - b.y - b.W);
          assert.ok(xGap >= 2.99999 || yGap >= 2.99999, 'independent overlap/kerf check');
        }
      }
    assert.equal(new Set(codes).size, rows.filter((p) => p.cut).length);
  });
test('free designer geometry, cut dimensions and collision detection are pure', () => {
  const s = {
    name: 'free',
    W: 900,
    H: 750,
    D: 500,
    T: 18,
    B: 8,
    E: 1,
    panels: [
      {
        id: 'FP001',
        name: 'Renamed shelf',
        x: 18,
        y: 350,
        z: 0,
        w: 864,
        h: 18,
        d: 500,
        role: 'horizontal',
        material: 'body',
        grain: 'L',
        fit: 'manual',
        edges: { left: true },
      },
      {
        id: 'FP002',
        name: 'Renamed divider',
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
    ],
    nextId: 3,
  };
  const original = structuredClone(s),
    r = calculateFreeDesign(s);
  assert.deepEqual(s, original);
  assert.equal(r.issues.length, 0);
  assert.equal(r.collisions.length, 1);
  assert.deepEqual(r.cuts[0].cut, [864, 499, 18]);
});

test('seeded property checks: widths, part identity, positive cuts and repeatability', () => {
  let seed = 413;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < 200; i++) {
    const input = get('base2'),
      m = input.model;
    m.bays = 1 + Math.floor(random() * 8);
    m.T = 12 + Math.floor(random() * 14);
    m.W = 2 * m.T + (m.bays - 1) * m.T + m.bays * (80 + Math.floor(random() * 400));
    m.H = 500 + Math.floor(random() * 1600);
    m.D = 300 + Math.floor(random() * 400);
    m.E = Math.floor(random() * 3) / 2;
    m.assembly = random() < 0.5 ? 'sides' : 'top';
    m.mount = random() < 0.5 ? 'overlay' : 'inset';
    input.bayModes = Array(m.bays).fill('door');
    input.bayShelves = Array(m.bays).fill(0);
    input.bayDrawers = Array(m.bays).fill(3);
    input.bayZones = Array(m.bays).fill(null);
    input.bayDrawerHeights = Array(m.bays).fill('');
    input.bayTiers = Array.from({ length: m.bays }, () => [
      { height: null, columns: [{ mode: 'door', shelves: 0, drawers: 3, doorCount: 1 }] },
    ]);
    const r = calculateDesign(input);
    assert.equal(r.error, '');
    assert.equal(new Set(r.parts.map((p) => p.id)).size, r.parts.length);
    assert.ok(r.cuts.every((p) => p.cut.every((v) => Number.isFinite(v) && v > 0)));
    const widths = createCalculationContext(input).bayWidthInfo().widths;
    assert.ok(Math.abs(widths.reduce((a, b) => a + b, 0) - (m.W - (m.bays + 1) * m.T)) < 1e-6);
    assert.deepEqual(calculateDesign(input), r);
  }
});
