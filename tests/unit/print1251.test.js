import test from 'node:test';
import assert from 'node:assert/strict';
import { frontBounds } from '../../src/engine/free-cell.js';
import { sheetPrint } from '../../src/rendering/sheet-print.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { adaptTrimIncumbent } from '../../src/engine/nesting-trim-incumbent.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { comparePlans } from '../../src/engine/nesting-packer.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
const cell = { x: 18, y: 78, w: 1164, h: 704 };
const state = {
  W: 1200,
  H: 800,
  T: 18,
  layout: { cells: [] },
  panels: [
    { id: 'base', layoutKind: 'bottom', x: 18, y: 60, w: 1164, h: 18 },
    { id: 'shelf', layoutKind: 'shelf', x: 18, y: 300, w: 1164, h: 18 },
  ],
};
test('raised outer bottom full-overlay reveal is2mm, not10mm', () => {
  const b = frontBounds(state, [], cell, { mount: 'full-overlay', gap: 2, betweenGap: 2 });
  assert.equal(b.y, 62);
  assert.equal(b.y - 60, 2);
  assert.equal(78 - b.y, 16);
});
test('individual outer bottom thickness is measured from its real face', () => {
  const s = structuredClone(state);
  s.panels[0].h = 22;
  const b = frontBounds(
    s,
    [],
    { ...cell, y: 82, h: 700 },
    { mount: 'full-overlay', gap: 2, betweenGap: 2 },
  );
  assert.equal(b.y, 62);
});
test('internal divider sharing and inset fronts keep their current rules', () => {
  const cfg = { mount: 'full-overlay', gap: 2, betweenGap: 2 };
  const above = frontBounds(state, [], { ...cell, y: 318, h: 464 }, cfg),
    below = frontBounds(state, [], { ...cell, h: 222 }, cfg);
  assert.equal(above.y - (below.y + below.h), 2);
  assert.equal(frontBounds(state, [], cell, { ...cfg, mount: 'inset' }).y, 80);
});
const rows = Array.from({ length: 7 }, (_, i) => ({
  code: 'T' + i,
  L: 500,
  W: 300,
  T: 18,
  material: 'MDF',
  grain: 'free',
  cut: true,
}));
const settings = { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10, quality: 'fast', offcutMin: 100 };
for (const trim of [5, 9.5, 0])
  test(
    'reduced trim reference retains relative geometry/orientation with replayable cuts ' + trim,
    () => {
      const before = runNesting(rows, settings).layouts,
        saved = structuredClone(before),
        next = { ...settings, trim };
      const adapted = adaptTrimIncumbent(before, rows, settings, next);
      validateSheetPlan(adapted, rows, next);
      independent(adapted, rows, next);
      assert.deepEqual(before, saved);
      for (let i = 0; i < before.length; i++)
        for (const p of before[i].placements) {
          const q = adapted[i].placements.find((q) => q.code === p.code);
          assert.equal(q.rotated, p.rotated);
          assert.equal(q.x, p.x - (10 - trim));
          assert.equal(q.y, p.y - (10 - trim));
        }
      const result = runNesting(rows, next, { incumbent: before, incumbentSettings: settings });
      assert(comparePlans(result.layouts, adapted, next) <= 0);
    },
  );
test('trim reference cannot ignore changed kerf or expanded trim', () => {
  const plan = runNesting(rows, settings).layouts;
  assert.throws(() => adaptTrimIncumbent(plan, rows, settings, { ...settings, trim: 5, kerf: 4 }));
  assert.throws(() => adaptTrimIncumbent(plan, rows, settings, { ...settings, trim: 11 }));
});
test('portrait print keeps heading and inside labels without exterior code list or data mutation', () => {
  const layouts = runNesting(rows, settings).layouts,
    order = { parts: rows, layouts },
    saved = structuredClone(order),
    html = sheetPrint(order);
  assert.deepEqual(order, saved);
  assert(html.includes('size:A4 portrait'));
  assert(html.includes('rotate(90)'));
  assert(html.includes('سمك 18 مم'));
  assert(!/<p[ >]|<h1[ >]/.test(html));
  assert(html.includes('clipPath'));
  assert(html.includes('T0'));
});
