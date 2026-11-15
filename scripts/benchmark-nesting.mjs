import { performance } from 'node:perf_hooks';
import { writeFile, mkdir } from 'node:fs/promises';
import { nestOrder as legacyNestOrder } from '../tests/fixtures/nesting-v1.9.0.mjs';
import { runNesting } from '../src/engine/nesting-search.js';
import { planMetrics, comparePlans } from '../src/engine/nesting-packer.js';
import { validateSheetPlan, replayCuts } from '../src/engine/nesting-contract.js';
import {
  cases,
  settings as defaults,
  randomRows,
  reductionRows,
  piece,
} from '../tests/benchmarks/nesting-cases.mjs';
await mkdir('docs', { recursive: true });
const results = [];
for (const c of cases()) {
  const settings = { ...defaults, ...c.settings };
  let old;
  const start = performance.now();
  try {
    old = legacyNestOrder(c.rows, settings);
    validateSheetPlan(old, c.rows, settings);
    old = old.map((sh) => ({ ...sh, free: replayCuts(sh, settings) }));
  } catch (e) {
    console.log('OLD FAILED', c.name, e.message);
  }
  const beforeMs = performance.now() - start,
    now = performance.now(),
    r = runNesting(c.rows, settings, {
      iterations: 240,
      timeMs: Infinity,
      seed: 1901,
      fast: false,
    });
  validateSheetPlan(r.layouts, c.rows, settings);
  const afterMs = performance.now() - now;
  if (old && comparePlans(r.layouts, old, settings) > 0) throw Error('Regression ' + c.name);
  const data = {
    name: c.name,
    settings,
    pieces: c.rows.filter((p) => p.cut).length,
    before: old ? { ...planMetrics(old, settings), ms: beforeMs } : null,
    after: { ...planMetrics(r.layouts, settings), ms: afterMs },
    attempts: r.attempts,
    evacuations: r.evacuations,
  };
  results.push(data);
  console.log(JSON.stringify(data));
}
const stability = [];
for (const seed of [11, 47, 89, 137, 211, 18]) {
  const settings = { ...defaults, ...(seed === 18 ? { sheetL: 1000, sheetW: 1000 } : {}) };
  const rows = seed === 18 ? reductionRows(seed) : randomRows(seed);
  const fastStarted = performance.now(),
    fast = runNesting(rows, settings, { fast: true, timeMs: Infinity });
  const fastMetrics = {
    ...planMetrics(fast.layouts, settings),
    ms: performance.now() - fastStarted,
  };
  const runs = [];
  for (const searchSeed of [1901, 1902, 1903]) {
    const t = performance.now(),
      r = runNesting(rows, settings, {
        iterations: 100,
        timeMs: Infinity,
        seed: searchSeed,
        fast: false,
      });
    validateSheetPlan(r.layouts, rows, settings);
    if (comparePlans(r.layouts, fast.layouts, settings) > 0) throw Error('Advanced regression');
    if (comparePlans(r.layouts, fast.layouts, settings) > 0) throw Error('Advanced regression');
    runs.push({ seed: searchSeed, ...planMetrics(r.layouts, settings), ms: performance.now() - t });
  }
  stability.push({ inputSeed: seed, fast: fastMetrics, runs });
}
const stockExperiments = [];
for (const objective of ['area', 'count', 'cost']) {
  const settings = {
      ...defaults,
      stock: [
        { id: 'small', L: 650, W: 650, quantity: 2, cost: 10 },
        { id: 'big', L: 1300, W: 1300, quantity: 1, cost: 15 },
      ],
      objective,
    },
    rows = [piece('A', 600, 600, 'L'), piece('B', 600, 600, 'L')];
  const started = performance.now(),
    result = runNesting(rows, settings, { iterations: 100, timeMs: Infinity, seed: 1901 });
  validateSheetPlan(result.layouts, rows, settings);
  stockExperiments.push({
    objective,
    stock: settings.stock,
    ...planMetrics(result.layouts, settings),
    ms: performance.now() - started,
    stockUsed: result.layouts.map((s) => s.stockId),
  });
}
await writeFile(
  'docs/nesting-benchmark.json',
  JSON.stringify(
    {
      node: process.version,
      seed: 1901,
      iterations: 240,
      defaults,
      results,
      stability,
      stockExperiments,
    },
    null,
    2,
  ),
);
