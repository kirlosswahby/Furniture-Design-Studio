import test from 'node:test';
import assert from 'node:assert/strict';
import { runNesting, searchNesting } from '../../src/engine/nesting-search.js';
import {
  validateSheetPlan,
  validateOrderCuts,
  replayCuts,
} from '../../src/engine/nesting-contract.js';
import { comparePlans, planMetrics, packSequence } from '../../src/engine/nesting-packer.js';
import { nestOrder as baseline } from '../fixtures/nesting-v1.9.0.mjs';
import { randomRows } from '../benchmarks/nesting-cases.mjs';
const s = {
  sheetL: 1000,
  sheetW: 1000,
  kerf: 3,
  trim: 0,
  grainLock: false,
  quality: 'advanced',
  mode: 'workshop',
  offcutMin: 100,
};
const p = (code, L, W, extra = {}) => ({
  code,
  L,
  W,
  T: 18,
  material: 'MDF',
  grain: 'L',
  cut: true,
  ...extra,
});
const run = (rows, settings = s, opts = {}) =>
  runNesting(rows, settings, { iterations: 40, timeMs: Infinity, seed: 1901, ...opts }).layouts;
function independent(plan, rows, settings) {
  const codes = [];
  for (const sh of plan) {
    let rects = [
      {
        x: settings.trim,
        y: settings.trim,
        w: sh.L - 2 * settings.trim,
        h: sh.W - 2 * settings.trim,
      },
    ];
    for (const c of sh.cuts) {
      const i = rects.findIndex(
        (r) =>
          Math.abs(r.x - c.x) < 1e-6 &&
          Math.abs(r.y - c.y) < 1e-6 &&
          Math.abs((c.axis === 'V' ? r.h : r.w) - c.length) < 1e-6,
      );
      assert.ok(i >= 0, 'independent full-span cut');
      const r = rects.splice(i, 1)[0],
        v = c.axis === 'V',
        d = c.at - (v ? r.x : r.y),
        size = v ? r.w : r.h;
      assert.ok(d > 0 && d < size);
      rects.push({ ...r, [v ? 'w' : 'h']: d });
      if (size - d > settings.kerf)
        rects.push({
          ...r,
          [v ? 'x' : 'y']: c.at + settings.kerf,
          [v ? 'w' : 'h']: size - d - settings.kerf,
        });
    }
    for (const q of sh.placements) {
      codes.push(q.code);
      const orig = rows.find((r) => r.code === q.code);
      assert.equal(sh.material, orig.material);
      assert.equal(sh.T, orig.T);
      assert.ok(q.x >= settings.trim - 1e-7 && q.y >= settings.trim - 1e-7);
      assert.ok(
        q.x + q.L <= sh.L - settings.trim + 1e-7 && q.y + q.W <= sh.W - settings.trim + 1e-7,
      );
      assert.ok(Math.abs(q.L - (q.rotated ? orig.W : orig.L)) < 1e-7);
      assert.ok(Math.abs(q.W - (q.rotated ? orig.L : orig.W)) < 1e-7);
      const idx = rects.findIndex(
        (r) =>
          Math.abs(r.x - q.x) < 1e-6 &&
          Math.abs(r.y - q.y) < 1e-6 &&
          Math.abs(r.w - q.L) < 1e-6 &&
          Math.abs(r.h - q.W) < 1e-6,
      );
      assert.ok(idx >= 0, 'independent isolated leaf');
      rects.splice(idx, 1);
      if (orig.grain !== 'free' && (sh.grain || 'L') !== 'free')
        assert.equal(q.rotated, (orig.grain === 'W') !== ((sh.grain || 'L') === 'W'));
      for (const z of sh.placements.filter((z) => z.code !== q.code))
        assert.ok(
          q.x + q.L + settings.kerf <= z.x + 1e-6 ||
            z.x + z.L + settings.kerf <= q.x + 1e-6 ||
            q.y + q.W + settings.kerf <= z.y + 1e-6 ||
            z.y + z.W + settings.kerf <= q.y + 1e-6,
        );
    }
  }
  assert.deepEqual(
    codes.sort(),
    rows
      .filter((r) => r.cut)
      .map((r) => r.code)
      .sort(),
  );
}
test('3 mm kerf is charged once between pieces, never added to outer boundary', () => {
  const rows = [p('A', 1000, 500), p('B', 1000, 497)];
  const plan = run(rows);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].cuts.length, 1);
  assert.equal(replayCuts(plan[0], s).length, 0);
  independent(plan, rows, s);
  assert.equal(run([p('C', 1000, 1000)])[0].cuts.length, 0);
  assert.equal(run([p('D', 998, 1000)])[0].cuts.length, 1); // blade overhangs the stock by 1 mm
});
test('cut dimensions are used unchanged; double band deduction of 1 mm is rejected', () => {
  const row = p('banded', 499, 399, {
    finalL: 500,
    finalW: 400,
    edgeMm: 1,
    edges: { top: true, left: true },
  });
  const q = run([row])[0].placements[0];
  assert.equal(q.L, 499);
  assert.equal(q.W, 399);
  assert.throws(() => validateOrderCuts([{ ...row, L: 498 }]), /فرق/);
});
test('grain follows sheet direction and respects part rotation permission', () => {
  const settings = { ...s, stock: [{ id: 'W', L: 1000, W: 1000, grain: 'W', quantity: 1 }] };
  const rows = [p('A', 300, 100), p('B', 100, 300, { grain: 'W' })],
    plan = run(rows, settings);
  assert.equal(plan[0].placements.find((q) => q.code === 'A').rotated, true);
  assert.equal(plan[0].placements.find((q) => q.code === 'B').rotated, false);
  independent(plan, rows, settings);
  assert.throws(() => run([p('locked', 300, 100, { allowRotation: false })], settings));
  const locked = run([p('free', 300, 100, { grain: 'free' })], { ...s, grainLock: true });
  assert.equal(locked[0].placements[0].rotated, false);
});
test('incompatible material, thickness and stockGroup never share a sheet', () => {
  const rows = [
    p('A', 200, 200),
    p('B', 200, 200, { T: 8 }),
    p('C', 200, 200, { material: 'PLY' }),
    p('D', 200, 200, { stockGroup: 'finish B' }),
  ];
  const plan = run(rows);
  assert.equal(plan.length, 4);
  independent(plan, rows, s);
});
test('stock quantities are shared across manufacturing groups, including zero inventory', () => {
  const settings = { ...s, stock: [{ id: 'only', L: 1000, W: 1000, quantity: 1 }] };
  assert.throws(() => run([p('A', 200, 200), p('B', 200, 200, { T: 8 })], settings));
  assert.throws(() =>
    run([p('A', 200, 200)], { ...settings, stock: [{ ...settings.stock[0], quantity: 0 }] }),
  );
  const enough = { ...settings, stock: [{ ...settings.stock[0], quantity: 2 }] };
  assert.equal(run([p('A', 200, 200), p('B', 200, 200, { T: 8 })], enough).length, 2);
});
test('mixed stock explicitly trades sheet count against area and cost', () => {
  const rows = [p('A', 600, 600), p('B', 600, 600)],
    stock = [
      { id: 'small', L: 650, W: 650, cost: 10 },
      { id: 'big', L: 1300, W: 1300, cost: 30 },
    ];
  const area = run(rows, { ...s, stock, objective: 'area' }),
    count = run(rows, { ...s, stock, objective: 'count' }),
    cost = run(rows, { ...s, stock, objective: 'cost' });
  assert.equal(area.length, 2);
  assert.equal(count.length, 1);
  assert.equal(cost.length, 2);
  assert.equal(planMetrics(area, s).area, 845000);
  assert.equal(planMetrics(count, s).area, 1690000);
  assert.equal(planMetrics(cost, s).cost, 20);
  assert.throws(
    () => run(rows, { ...s, stock: [{ id: 's', L: 1000, W: 1000 }], objective: 'cost' }),
    /تكلفة/,
  );
});
test('invalid settings and aggregate piece quantities fail explicitly', () => {
  for (const stock of [
    false,
    [{ id: 's', L: 1000, W: 1000, quantity: 1.5 }],
    [{ id: 's', L: 1000, W: 1000, T: -1 }],
    [{ id: 's', L: 1000, W: 1000, grain: 'invalid' }],
  ])
    assert.throws(() => run([p('A', 100, 100)], { ...s, stock }));
  assert.throws(() => run([p('A', 100, 100, { quantity: 2 })]), /كمية/);
  assert.throws(() => run([p('A', 100, 100)], { ...s, trim: 500 }));
});
test('validator rejects damaged trees, missing cuts, duplicates, missing pieces and stock overruns', () => {
  const rows = [p('A', 500, 300), p('B', 500, 300)],
    plan = packSequence(rows, s);
  const bad = (mutate) => {
    const q = structuredClone(plan);
    mutate(q);
    assert.throws(() => validateSheetPlan(q, rows, s));
  };
  bad((q) => (q[0].tree.nodes[0].children = [0]));
  bad((q) => (q[0].cuts = []));
  bad((q) => q[0].cuts[0].at++);
  bad((q) => q[0].placements.push({ ...q[0].placements[0] }));
  bad((q) => q[0].placements.pop());
  bad((q) => (q[0].placements[0].x = -1));
  bad((q) => (q[0].material = 'different'));
  bad((q) => (q[0].T = 8));
});
test('non-slicing windmill is rejected even though pieces tile the board without overlap', () => {
  const rects = [
      [0, 0, 4, 2],
      [4, 0, 2, 4],
      [2, 4, 4, 2],
      [0, 2, 2, 4],
      [2, 2, 2, 2],
    ],
    rows = rects.map((r, i) => p(String(i), r[2], r[3]));
  const sh = {
    L: 6,
    W: 6,
    T: 18,
    material: 'MDF',
    cuts: [],
    placements: rects.map((r, i) => ({
      code: String(i),
      x: r[0],
      y: r[1],
      L: r[2],
      W: r[3],
      rotated: false,
    })),
  };
  assert.throws(
    () => validateSheetPlan([sh], rows, { ...s, sheetL: 6, sheetW: 6, kerf: 0 }),
    /تعزل/,
  );
});
test('same seed and fixed iteration budget produce identical solutions', () => {
  const rows = randomRows(47, 22),
    settings = { ...s, sheetL: 2440, sheetW: 1220, trim: 10 };
  assert.deepEqual(run(rows, settings), run(rows, settings));
});
test('fast result and an incumbent are retained unless the comparator proves improvement', () => {
  const rows = randomRows(211, 26),
    settings = { ...s, sheetL: 2440, sheetW: 1220, trim: 10 },
    fast = run(rows, settings, { fast: true }),
    advanced = run(rows, settings, { incumbent: fast });
  assert.ok(comparePlans(advanced, fast, settings) <= 0);
  const retained = run(rows, { ...settings, quality: 'fast' }, { incumbent: advanced, fast: true });
  assert.ok(comparePlans(retained, advanced, settings) <= 0);
  const invalid = structuredClone(advanced);
  invalid[0].placements[0].x = -1;
  assert.doesNotThrow(() => run(rows, settings, { incumbent: invalid }));
});
test('every published search improvement is valid and monotone; stopping retains last best', () => {
  const rows = randomRows(19, 20),
    settings = { ...s, sheetL: 2440, sheetW: 1220 },
    it = searchNesting(rows, settings, { iterations: 20, timeMs: Infinity });
  let best,
    improvements = 0;
  for (const step of it)
    if (step.layouts) {
      validateSheetPlan(step.layouts, rows, settings);
      if (best) assert.ok(comparePlans(step.layouts, best, settings) <= 0);
      best = step.layouts;
      improvements++;
      if (improvements === 4) break;
    }
  assert.ok(best);
  independent(best, rows, settings);
});
for (let seed = 1; seed <= 20; seed++)
  test('independent random manufacturing invariants seed ' + seed, () => {
    const settings = { ...s, sheetL: 2440, sheetW: 1220, trim: 10 },
      rows = randomRows(seed, 25).map((r, i) => ({ ...r, T: i % 7 === 0 ? 8 : 18 })),
      plan = run(rows, settings, { iterations: 25, seed });
    independent(plan, rows, settings);
    validateSheetPlan(plan, rows, settings);
    const old = baseline(rows, settings).map((sh) => ({ ...sh, free: replayCuts(sh, settings) }));
    assert.ok(comparePlans(plan, old, settings) <= 0);
  });
test('same-size cost objective keeps sheet count first and prefers cheaper stock on a tie', () => {
  const rows = [p('A', 500, 500)],
    settings = {
      ...s,
      objective: 'cost',
      stock: [
        { id: 'expensive', L: 1000, W: 1000, cost: 30 },
        { id: 'cheap', L: 1000, W: 1000, cost: 10 },
      ],
    };
  const plan = run(rows, settings);
  assert.equal(plan.length, 1);
  assert.equal(planMetrics(plan, settings).cost, 10);
  const damaged = structuredClone(plan);
  damaged[0].grain = 'W';
  assert.throws(() => validateSheetPlan(damaged, rows, settings), /عروق اللوح/);
});
