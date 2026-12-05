import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runNesting } from '../src/engine/nesting-search.js';
import { validateSheetPlan } from '../src/engine/nesting-contract.js';
import { planMetrics } from '../src/engine/nesting-packer.js';
import { independent } from '../tests/benchmarks/repeat-cut-oracle.mjs';
import { cases, randomRows, piece } from '../tests/benchmarks/nesting-cases.mjs';
const baselineRoot = process.env.FDS_BASELINE_ROOT;
if (!baselineRoot) throw Error('Set FDS_BASELINE_ROOT to a clean v1.25.1 source checkout.');
const baseline = await import(
  pathToFileURL(path.resolve(baselineRoot, 'src/engine/nesting-search.js'))
);
const facade = Array.from({ length: 6 }, (_, i) => ({
  ...piece('F' + i, 320, 450, 'L'),
  facadeMatch: {
    version: 1,
    id: 'Facade',
    index: i,
    count: 6,
    x: (i % 3) * 325,
    y: Math.floor(i / 3) * 455,
  },
}));
const selected = [
  { name: 'واجهة عمودان × ثلاثة أدراج', rows: facade },
  {
    name: 'ظهر وقواعد أدراج متكررة',
    rows: [
      piece('B', 1760, 640, 'free', 8),
      ...Array.from({ length: 6 }, (_, i) => piece('D' + i, 530, 400, 'free', 8)),
    ],
  },
  ...cases().slice(0, 6),
  { name: 'عشوائي ثابت', rows: randomRows(1901, 35) },
];
const output = [];
for (const c of selected)
  for (const quality of ['fast', 'advanced']) {
    const settings = {
        sheetL: 2440,
        sheetW: 1220,
        trim: 5,
        kerf: 3,
        mode: 'workshop',
        quality,
        offcutMin: 100,
        timeMs: 5000,
        seed: 1901,
      },
      beforeRows = c.rows.map(({ facadeMatch, ...p }) => p);
    const measure = (fn, rows, s, incumbent) => {
      const start = performance.now(),
        plan = fn(rows, s, { seed: 1901, timeMs: 5000, iterations: 80, incumbent }).layouts,
        elapsedMs = performance.now() - start;
      validateSheetPlan(plan, rows, s);
      independent(plan, rows, s);
      return { metrics: { ...planMetrics(plan, s), elapsedMs, valid: true }, plan };
    };
    const before = measure(baseline.runNesting, beforeRows, settings),
      after = measure(runNesting, c.rows, { ...settings, workshopPolicy: 2 }, before.plan);
    output.push({
      name: c.name,
      quality,
      seed: 1901,
      budgetMs: 5000,
      kerf: 3,
      trim: 5,
      before: before.metrics,
      after: after.metrics,
    });
  }
await writeFile(
  new URL('../docs/facade1260-comparison.json', import.meta.url),
  JSON.stringify(output, null, 2) + '\n',
);
console.table(
  output.map((r) => ({
    case: r.name,
    mode: r.quality,
    sheets: r.before.sheets + ' → ' + r.after.sheets,
    mixed: r.before.mixedRotations + ' → ' + r.after.mixedRotations,
    largest:
      (r.before.largestReusable / 1e6).toFixed(3) +
      ' → ' +
      (r.after.largestReusable / 1e6).toFixed(3),
    cuts: r.before.cuts + ' → ' + r.after.cuts,
    ms: Math.round(r.before.elapsedMs) + ' → ' + Math.round(r.after.elapsedMs),
  })),
);
