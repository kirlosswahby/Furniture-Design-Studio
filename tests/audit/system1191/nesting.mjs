import fs from 'node:fs';
import assert from 'node:assert/strict';
import { runNesting } from '../../../src/engine/nesting-search.js';
import { independentPlan as independent } from './oracle.mjs';
const results = [];
const random = (seed) => () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
};
for (let seed = 1; seed <= 90; seed++) {
  const rand = random(4611900 + seed),
    kerf = [0, 1, 3, 4.5][seed % 4],
    trim = [0, 8, 12][seed % 3];
  const rows = Array.from({ length: 20 + (seed % 11) }, (_, i) => {
    const T = [8, 18, 25][i % 3],
      grain = ['L', 'W', 'free'][Math.floor(rand() * 3)];
    return {
      code: 'A' + i,
      L: 60 + Math.floor(rand() * 700),
      W: 60 + Math.floor(rand() * 500),
      T,
      material: 'Synthetic ' + T,
      materialId: 'AUDIT-' + T,
      grain,
      allowRotation: rand() > 0.25,
      cut: true,
    };
  });
  const stock = [8, 18, 25].flatMap((T) =>
    ['L', 'W'].flatMap((grain) => [
      {
        id: T + grain + 'small',
        materialId: 'AUDIT-' + T,
        T,
        L: 1220,
        W: 1220,
        quantity: 1,
        cost: 750,
        grain,
      },
      {
        id: T + grain + 'large',
        materialId: 'AUDIT-' + T,
        T,
        L: 2440,
        W: 1220,
        quantity: null,
        cost: 1300,
        grain,
      },
    ]),
  );
  const settings = {
    sheetL: 2440,
    sheetW: 1220,
    stock,
    kerf,
    trim,
    grainLock: false,
    seed: 4611900 + seed,
    objective: ['area', 'count', 'cost'][seed % 3],
    mode: 'workshop',
  };
  try {
    const fast = runNesting(
      rows,
      { ...settings, quality: 'fast' },
      { timeMs: 100, iterations: 10 },
    );
    const advanced = runNesting(
      rows,
      { ...settings, quality: 'advanced' },
      { timeMs: 100, iterations: 20, incumbent: fast.layouts },
    );
    independent(fast.layouts, rows, settings);
    independent(advanced.layouts, rows, settings);
    const metric = (x) =>
      settings.objective === 'count'
        ? x.length
        : settings.objective === 'cost'
          ? x.reduce((n, s) => n + s.cost, 0)
          : x.reduce((n, s) => n + s.L * s.W, 0);
    assert.ok(metric(advanced.layouts) <= metric(fast.layouts) + 1e-5);
    results.push({
      seed: settings.seed,
      pass: true,
      pieces: rows.length,
      objective: settings.objective,
      kerf,
      trim,
      fastSheets: fast.layouts.length,
      advancedSheets: advanced.layouts.length,
      fastMetric: metric(fast.layouts),
      advancedMetric: metric(advanced.layouts),
    });
  } catch (e) {
    results.push({ seed: settings.seed, pass: false, error: e.message, stack: e.stack });
  }
}

const faults = [];
const baseRows = [
  { code: 'fault-A', L: 300, W: 200, T: 18, material: 'Audit wood', grain: 'L', cut: true },
  { code: 'fault-B', L: 310, W: 205, T: 18, material: 'Audit wood', grain: 'L', cut: true },
];
const baseSettings = { sheetL: 1220, sheetW: 2440, kerf: 3, trim: 10, grainLock: true };
const good = runNesting(baseRows, baseSettings, { timeMs: 100, iterations: 5 }).layouts;
for (const name of [
  'missing',
  'duplicate',
  'out-of-bounds',
  'wrong-dimensions',
  'wrong-grain',
  'wrong-thickness',
  'wrong-material',
  'insufficient-kerf',
]) {
  const plan = structuredClone(good),
    first = plan[0].placements[0];
  if (name === 'missing') plan[0].placements.pop();
  if (name === 'duplicate') plan[0].placements.push(structuredClone(first));
  if (name === 'out-of-bounds') first.x = -1;
  if (name === 'wrong-dimensions') first.L += 1;
  if (name === 'wrong-grain') first.rotated = !first.rotated;
  if (name === 'wrong-thickness') plan[0].T = 8;
  if (name === 'wrong-material') plan[0].material = 'Other';
  const settings = name === 'insufficient-kerf' ? { ...baseSettings, kerf: 4 } : baseSettings;
  let rejected = false;
  try {
    independent(plan, baseRows, settings);
  } catch {
    rejected = true;
  }
  assert.ok(rejected, name);
  faults.push({ name, detected: true });
}
fs.mkdirSync('work/system1191', { recursive: true });
fs.writeFileSync('work/system1191/nesting.json', JSON.stringify({ results, faults }, null, 2));
console.log(
  JSON.stringify(
    {
      cases: results.length,
      passed: results.filter((r) => r.pass).length,
      pieces: results.filter((r) => r.pass).reduce((n, r) => n + r.pieces, 0),
      intentionalFaultsDetected: faults.length,
      failures: results.filter((r) => !r.pass),
    },
    null,
    2,
  ),
);
