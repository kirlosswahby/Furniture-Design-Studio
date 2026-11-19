import fs from 'node:fs';
import assert from 'node:assert/strict';
import { runNesting } from '../../src/engine/nesting-search.js';
import {
  cases,
  randomRows,
  settings as standard,
  piece,
} from '../../tests/benchmarks/nesting-cases.mjs';
// Oracle does not import the application's validation, orientation or rectangle-split functions.
function independent(plan, rows, s) {
  const expected = new Map(rows.filter((p) => p.cut).map((p) => [p.code, p])),
    seen = new Set(),
    usage = new Map();
  for (const sheet of plan) {
    let free = [{ x: s.trim, y: s.trim, w: sheet.L - 2 * s.trim, h: sheet.W - 2 * s.trim }];
    for (const cut of sheet.cuts) {
      const vertical = cut.axis === 'V';
      assert.ok(vertical || cut.axis === 'H');
      const at = free.findIndex(
        (r) =>
          Math.abs(r.x - cut.x) < 1e-6 &&
          Math.abs(r.y - cut.y) < 1e-6 &&
          Math.abs((vertical ? r.h : r.w) - cut.length) < 1e-6,
      );
      assert.ok(at >= 0, 'full-span executable cut');
      const r = free.splice(at, 1)[0],
        distance = cut.at - (vertical ? r.x : r.y),
        size = vertical ? r.w : r.h;
      assert.ok(distance > 0 && distance < size);
      free.push(vertical ? { ...r, w: distance } : { ...r, h: distance });
      if (size - distance - s.kerf > 1e-6)
        free.push(
          vertical
            ? { ...r, x: cut.at + s.kerf, w: size - distance - s.kerf }
            : { ...r, y: cut.at + s.kerf, h: size - distance - s.kerf },
        );
    }
    const isolatedLeaves = new Set();
    for (const [pi, p] of sheet.placements.entries()) {
      const orig = expected.get(p.code);
      assert.ok(orig && !seen.has(p.code));
      seen.add(p.code);
      assert.equal(Number(sheet.T), Number(orig.T));
      assert.equal(sheet.materialId || sheet.material, orig.materialId || orig.material);
      assert.equal(sheet.stockGroup || '', orig.stockGroup || '');
      assert.ok(
        Math.abs(p.L - (p.rotated ? orig.W : orig.L)) < 1e-6 &&
          Math.abs(p.W - (p.rotated ? orig.L : orig.W)) < 1e-6,
      );
      assert.ok(
        p.x >= s.trim - 1e-6 &&
          p.y >= s.trim - 1e-6 &&
          p.x + p.L <= sheet.L - s.trim + 1e-6 &&
          p.y + p.W <= sheet.W - s.trim + 1e-6,
      );
      assert.ok(!(p.rotated && (orig.allowRotation === false || orig.rotationAllowed === false)));
      const grain = sheet.grain || s.sheetGrain || 'L';
      if (orig.grain !== 'free' && grain !== 'free')
        assert.equal(p.rotated, (orig.grain === 'W') !== (grain === 'W'));
      const leaf = free.findIndex(
        (r) =>
          Math.abs(r.x - p.x) < 1e-6 &&
          Math.abs(r.y - p.y) < 1e-6 &&
          Math.abs(r.w - p.L) < 1e-6 &&
          Math.abs(r.h - p.W) < 1e-6,
      );
      assert.ok(leaf >= 0 && !isolatedLeaves.has(leaf), 'distinct leaf isolates exact part');
      isolatedLeaves.add(leaf);
      for (const q of sheet.placements.slice(0, pi)) {
        const gapX = Math.max(q.x - p.x - p.L, p.x - q.x - q.L),
          gapY = Math.max(q.y - p.y - p.W, p.y - q.y - q.W);
        assert.ok(
          gapX >= s.kerf - 1e-6 || gapY >= s.kerf - 1e-6,
          'independent overlap and kerf separation',
        );
      }
      if (orig.woodRef && orig.woodRef.sheetGrain !== 'free') assert.notEqual(grain, 'free');
    }
    const product = s.stock?.find((p) => p.id === sheet.stockId);
    if (s.stock?.length) assert.ok(product, 'known stock identity');
    if (product) {
      assert.equal(product.L, sheet.L);
      assert.equal(product.W, sheet.W);
      const n = (usage.get(product.id) || 0) + 1;
      usage.set(product.id, n);
      if (product.quantity != null) assert.ok(n <= product.quantity);
    }
  }
  assert.equal(seen.size, expected.size);
}
fs.mkdirSync('work/audit', { recursive: true });
const batch = cases().map((c) => ({ ...c, settings: { ...standard, ...c.settings } }));
for (let seed = 1; seed <= 30; seed++)
  batch.push({
    name: 'random-' + seed,
    rows: randomRows(seed, 25),
    settings: {
      ...standard,
      seed,
      quality: seed % 2 ? 'fast' : 'advanced',
      timeMs: 100,
      iterations: 20,
    },
  });
batch.push({
  name: 'exact-boundaries-3mm',
  rows: [piece('A', 1000, 600), piece('B', 997, 600)],
  settings: { ...standard, sheetL: 2000, sheetW: 600, trim: 0 },
});
const results = [];
for (const c of batch) {
  const start = performance.now();
  try {
    const r = runNesting(c.rows, c.settings, { timeMs: 100, iterations: 20 });
    independent(r.layouts, c.rows, c.settings);
    results.push({
      name: c.name,
      pass: true,
      pieces: c.rows.filter((p) => p.cut).length,
      sheets: r.layouts.length,
      ms: Math.round(performance.now() - start),
    });
  } catch (e) {
    results.push({ name: c.name, pass: false, error: e.message });
  }
}
fs.writeFileSync(
  process.env.FDS_AUDIT_OUTPUT || 'work/audit/nesting.json',
  JSON.stringify(results, null, 2),
);
console.log(JSON.stringify(results, null, 2));

assert.equal(results.filter((r) => !r.pass).length, 0, 'independent nesting audit failures');
