import test from 'node:test';
import assert from 'node:assert/strict';
import { packSequence, comparePlans } from '../../src/engine/nesting-packer.js';
import { runNesting, seededRandom } from '../../src/engine/nesting-search.js';
import { repeatKey, gridChoices } from '../../src/engine/nesting-repeat-grid.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
const settings = {
  sheetL: 1000,
  sheetW: 1000,
  trim: 0,
  kerf: 3,
  quality: 'advanced',
  offcutMin: 100,
};
const piece = (code, L = 300, W = 240, extra = {}) => ({
  code,
  L,
  W,
  T: 18,
  material: 'MDF',
  grain: 'free',
  cut: true,
  ...extra,
});
// Independent full-span cut replay: no tree or splitRect implementation is reused.
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
test('repeat identity keeps raw dimensions, material, thickness and both rotation permissions separate', () => {
  const p = piece('A');
  for (const extra of [
    { L: 301 },
    { W: 241 },
    { T: 8 },
    { material: 'HDF' },
    { grain: 'L' },
    { allowRotation: false },
    { rotationAllowed: false },
    { stockGroup: 'other' },
  ])
    assert.notEqual(repeatKey(p), repeatKey({ ...p, ...extra }));
  assert.equal(repeatKey({ ...p, grainMatch: { group: 'X' } }), null);
});
for (const n of [2, 5, 7, 13, 29])
  for (const mode of [1, 2, 3, 4])
    test(`grid quantity ${n}, mode ${mode}: exact identities, kerf and executable cuts`, () => {
      const rows = Array.from({ length: n }, (_, i) =>
        piece('U' + i, 300, 240, {
          unit: 'UNIT' + i,
          finalL: 302,
          finalW: 241,
          edgeMm: 1,
          edges: { top: true, bottom: true, left: true },
        }),
      );
      const original = structuredClone(rows);
      const p = packSequence(rows, settings, { repeatBatch: mode });
      validateSheetPlan(p, rows, settings);
      independent(p, rows, settings);
      assert.deepEqual(rows, original);
    });
test('exact grid edge needs only internal kerf; 1mm over needs another sheet', () => {
  const rows = [
    piece('A', 500, 1000, { grain: 'L', allowRotation: false }),
    piece('B', 497, 1000, { grain: 'L', allowRotation: false }),
  ];
  const p = packSequence(rows, settings, { repeatBatch: 1 });
  assert.equal(p.length, 1);
  independent(p, rows, settings);
  const identical = [piece('C', 498.5, 1000), piece('D', 498.5, 1000)];
  assert.equal(packSequence(identical, settings, { repeatBatch: 1 }).length, 1);
  assert.equal(
    packSequence(
      identical.map((p) => ({ ...p, L: 499 })),
      settings,
      { repeatBatch: 1 },
    ).length,
    2,
  );
});
test('grain, material, thickness and stock limits survive mixed grids', () => {
  const rows = Array.from({ length: 16 }, (_, i) =>
    piece('M' + i, 320, 240, {
      grain: i % 3 ? 'L' : 'W',
      T: i % 2 ? 18 : 8,
      material: i % 2 ? 'MDF' : 'HDF',
    }),
  );
  const s = { ...settings, trim: 10 };
  const plan = packSequence(rows, s, { repeatBatch: 1 });
  validateSheetPlan(plan, rows, s);
  independent(plan, rows, s);
  assert.throws(() =>
    packSequence(
      rows,
      { ...s, stock: [{ id: 'one', L: 1000, W: 1000, quantity: 1 }] },
      { repeatBatch: 1 },
    ),
  );
});
test('bounded shapes never overproduce a partial quantity', () => {
  for (let n = 2; n < 60; n++)
    for (const shape of gridChoices(
      { l: 100, w: 80, rotated: false },
      { w: 1000, h: 1000 },
      n,
      3,
    )) {
      if (!shape.batchCount) continue;
      assert(shape.batchCount <= n);
      assert.equal(shape.l, shape.columns * 100 + (shape.columns - 1) * 3);
      assert.equal(shape.w, shape.rows * 80 + (shape.rows - 1) * 3);
    }
});
test('reference remains callable; advanced never replaces it with worse and fast is unchanged', () => {
  const rows = Array.from({ length: 25 }, (_, i) =>
    piece('R' + i, [601, 340, 180][i % 3], [297, 240, 180][i % 3]),
  );
  const opts = { iterations: 30, timeMs: Infinity, seed: 1901 };
  const a = runNesting(rows, settings, { ...opts, repeatBlocks: false }),
    b = runNesting(rows, settings, { ...opts, repeatBlocks: true });
  assert(comparePlans(b.layouts, a.layouts, settings) <= 0);
  assert(b.repeatAttempts > 0);
  independent(b.layouts, rows, settings);
  assert.deepEqual(
    runNesting(rows, settings, { ...opts, fast: true, repeatBlocks: true }).layouts,
    runNesting(rows, settings, { ...opts, fast: true, repeatBlocks: false }).layouts,
  );
});
test('invalid repeat cut/quantity is rejected rather than accepted as a packing', () => {
  const rows = Array.from({ length: 7 }, (_, i) => piece('R' + i));
  const plan = packSequence(rows, settings, { repeatBatch: 1 });
  const bad = structuredClone(plan);
  bad[0].cuts[0].at += 1;
  assert.throws(() => validateSheetPlan(bad, rows, settings));
  const missing = structuredClone(plan);
  missing[0].placements.pop();
  assert.throws(() => validateSheetPlan(missing, rows, settings));
});
test('ordered grain-match strips remain atomic beside ordinary repeats', () => {
  const rows = [
    ...Array.from({ length: 3 }, (_, i) =>
      piece('G' + i, 200, 150, {
        grain: 'L',
        grainMatch: { id: 'G', axis: 'L', index: i, count: 3 },
      }),
    ),
    ...Array.from({ length: 7 }, (_, i) => piece('R' + i, 200, 150)),
  ];
  const p = packSequence(rows, settings, { repeatBatch: 1 });
  validateSheetPlan(p, rows, settings);
  independent(p, rows, settings);
  const match = p
    .flatMap((s) => s.placements)
    .filter((p) => p.code.startsWith('G'))
    .sort((a, b) => a.code.localeCompare(b.code));
  for (let i = 1; i < 3; i++) {
    assert.equal(match[i].x - match[i - 1].x, 203);
    assert.equal(match[i].y, match[0].y);
  }
});

test('repeat candidate measurably improves reusable offcuts for fixed seed29', () => {
  const rng = seededRandom(29),
    dims = Array.from({ length: 6 }, () => [
      180 + Math.floor(rng() * 700),
      100 + Math.floor(rng() * 400),
    ]);
  const rows = dims.flatMap(([L, W], g) =>
    Array.from({ length: 3 + Math.floor(rng() * 12) }, (_, i) =>
      piece(`S${g}-${i}`, L, W, { grain: g % 3 === 0 ? 'L' : 'free' }),
    ),
  );
  const s = { ...settings, sheetL: 2440, sheetW: 1220, trim: 10 },
    opts = { iterations: 80, timeMs: Infinity, seed: 1901 };
  const a = runNesting(rows, s, { ...opts, repeatBlocks: false }),
    b = runNesting(rows, s, { ...opts, repeatBlocks: true });
  assert(comparePlans(b.layouts, a.layouts, s) < 0);
  assert.equal(a.layouts.length, b.layouts.length);
  assert(b.repeatImprovements > 0);
  validateSheetPlan(b.layouts, rows, s);
  independent(b.layouts, rows, s);
});
