import fs from 'node:fs';
import assert from 'node:assert/strict';
import { cases, settings, piece } from '../tests/benchmarks/nesting-cases.mjs';
import { runNesting, seededRandom } from '../src/engine/nesting-search.js';
import { planMetrics, comparePlans } from '../src/engine/nesting-packer.js';
import { validateSheetPlan } from '../src/engine/nesting-contract.js';
import { independent } from '../tests/benchmarks/repeat-cut-oracle.mjs';
import { createTemplateDesign } from '../src/domain/template-design.js';
import { collectProjectUnitCuts } from '../src/engine/cabinet.js';
const suite = cases();
suite.splice(1, 0, {
  name: 'ست وحدات أرفف متطابقة',
  rows: Array.from({ length: 6 }, (_, i) =>
    collectProjectUnitCuts(
      { code: 'P001' },
      { code: 'U' + i, name: 'Repeated shelves', data: createTemplateDesign('baseShelves2') },
    ),
  ).flat(),
});
suite.push({
  name: 'كميات متبقية 7 و13 و5',
  rows: [
    [7, 601, 297],
    [13, 340, 240],
    [5, 180, 180],
  ].flatMap(([n, L, W], g) => Array.from({ length: n }, (_, i) => piece(`TAIL${g}-${i}`, L, W))),
});
for (const seed of [11, 29, 47, 83, 101]) {
  const rng = seededRandom(seed);
  const dims = Array.from({ length: 6 }, () => [
    180 + Math.floor(rng() * 700),
    100 + Math.floor(rng() * 400),
  ]);
  suite.push({
    name: `تكرار عشوائي ${seed}`,
    rows: dims.flatMap(([L, W], g) =>
      Array.from({ length: 3 + Math.floor(rng() * 12) }, (_, i) =>
        piece(`S${g}-${i}`, L, W, g % 3 === 0 ? 'L' : 'free'),
      ),
    ),
  });
}
for (const objective of ['area', 'cost', 'count'])
  suite.push({
    name: `مخزون متعدد ${objective}`,
    rows: Array.from({ length: 19 }, (_, i) => piece('ST' + i, 460, 300)),
    settings: {
      objective,
      stock: [
        { id: 'small', L: 1000, W: 1000, quantity: 4, cost: 10 },
        { id: 'large', L: 2440, W: 1220, quantity: 4, cost: 32 },
      ],
    },
  });
const results = [];
for (const c of suite) {
  const s = { ...settings, ...c.settings };
  const opts = { seed: 1901, timeMs: 1500, iterations: 80 };
  const samples = [];
  for (let repeat = 0; repeat < 3; repeat++) {
    const run = (flag) => runNesting(c.rows, s, { ...opts, repeatBlocks: flag });
    let before, after;
    if (repeat % 2) {
      after = run(true);
      before = run(false);
    } else {
      before = run(false);
      after = run(true);
    }
    validateSheetPlan(before.layouts, c.rows, s);
    validateSheetPlan(after.layouts, c.rows, s);
    independent(before.layouts, c.rows, s);
    independent(after.layouts, c.rows, s);
    assert(comparePlans(after.layouts, before.layouts, s) <= 0, c.name);
    samples.push({ before, after });
  }
  const { before, after } = samples[0];
  for (const sample of samples) {
    assert.deepEqual(planMetrics(sample.before.layouts, s), planMetrics(before.layouts, s));
    assert.deepEqual(planMetrics(sample.after.layouts, s), planMetrics(after.layouts, s));
  }
  const median = (key) => samples.map((x) => x[key].elapsedMs).sort((a, b) => a - b)[1];
  const row = {
    name: c.name,
    pieces: c.rows.length,
    before: { ...planMetrics(before.layouts, s), ms: median('before') },
    after: { ...planMetrics(after.layouts, s), ms: median('after') },
    repeatAttempts: after.repeatAttempts,
    repeatImprovements: after.repeatImprovements,
    valid: true,
    timingSamples: samples.map((x) => ({
      beforeMs: x.before.elapsedMs,
      afterMs: x.after.elapsedMs,
    })),
  };
  results.push(row);
  console.log(
    c.name,
    row.before.sheets,
    row.after.sheets,
    row.before.reusableArea,
    row.after.reusableArea,
    row.before.ms,
    row.after.ms,
    row.repeatImprovements,
  );
}
fs.writeFileSync(
  'docs/experiments/repeat-nesting-results.json',
  JSON.stringify({ seed: 1901, timeBudgetMs: 1500, iterations: 80, results }, null, 2) + '\n',
);
