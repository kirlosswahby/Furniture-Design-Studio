import test from 'node:test';
import assert from 'node:assert/strict';
import {
  unitLabel,
  lengthNumber,
  lengthText,
  cutSizeText,
  dimensionsText,
} from '../../src/rendering/manufacturing-units.js';
import { nestingLabel } from '../../src/rendering/nesting-label.js';
import { sheetPrint } from '../../src/rendering/sheet-print.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';

test('independent unit conversions retain decimal precision and explicitly name the unit', () => {
  assert.equal(lengthText(112, 'cm'), '11,2 سم');
  assert.equal(lengthText(1201.2, 'cm'), '120,12 سم');
  assert.equal(lengthText(18, 'cm'), '1,8 سم');
  assert.equal(lengthText(3, 'cm'), '0,3 سم');
  assert.equal(lengthText(112.03, 'cm'), '11,203 سم');
  assert.equal(lengthText(0.125, 'cm'), '0,0125 سم');
  assert.equal(cutSizeText(1201.2, 500, 'cm'), '120,12 × 50 سم');
  assert.equal(dimensionsText(112, 500, 18, 'cm'), '11,2 × 50 × 1,8 سم');
  assert.equal(lengthNumber(112.03, 'mm'), '112.03');
  assert.equal(lengthNumber(0, 'cm'), '0');
  assert.equal(lengthNumber(null, 'cm'), '—');
  assert.equal(unitLabel(), 'مم');
  assert.throws(() => lengthNumber(112, 'inch'));
});
test('label dimensions consume raw placement extents, never final sizes or another band deduction', () => {
  const part = {
      code: 'P001-U01-X',
      name: 'رف',
      L: 112,
      W: 500,
      finalL: 114,
      finalW: 502,
      edgeMm: 1,
      edges: { top: true, bottom: true, left: true, right: true },
    },
    placement = { code: part.code, x: 5, y: 5, L: 112, W: 500, rotated: false },
    before = structuredClone({ part, placement }),
    html = nestingLabel(part, placement, 0.5, 'test', 'cm');
  assert(html.includes('11,2 × 50 سم'));
  assert(!html.includes('11,4 × 50,2'));
  assert(html.includes('font-weight="700"'));
  assert(html.includes('clip-path="url(#nestLabeltest)"'));
  assert.deepEqual({ part, placement }, before);
});
test('rotated parts are labeled in displayed horizontal/vertical axes exactly once', () => {
  const part = { code: 'R', name: 'جانب', L: 1201.2, W: 112 },
    p = { code: 'R', x: 10, y: 10, L: 112, W: 1201.2, rotated: true },
    html = nestingLabel(part, p, 0.4, 'rotated', 'cm');
  assert(html.includes('11,2 × 120,12 سم'));
  assert(html.includes('data-mm-l="112"'));
  assert(html.includes('rotate(-90)'));
  assert(p.rotated);
});
test('name/code/dimensions stay clipped with full safe tooltip for long and narrow parts', () => {
  for (const [L, W] of [
    [200, 80],
    [1000, 18],
    [18, 1000],
    [120, 8],
    [8, 120],
  ]) {
    const html = nestingLabel(
      { name: 'اسم قطعة عربي طويل جدًا <script>hidden()</script>' },
      { code: 'P001-U01-FCC_face_b0t0c0_0', x: 10, y: 20, L, W },
      0.5,
      `${L}-${W}`,
      'cm',
    );
    assert(html.includes('class="nest-cut-size"'));
    assert(html.includes('&lt;script&gt;'));
    assert(!html.includes('<script>'));
    assert((html.match(/<text /g) || []).length <= 4);
    assert(html.includes('clipPathUnits="userSpaceOnUse"'));
  }
});
const rows = [
    { code: 'A', name: 'لوح', L: 1201.2, W: 112, T: 18, material: 'MDF', grain: 'free', cut: true },
    { code: 'B', name: 'قاعدة', L: 500, W: 200, T: 18, material: 'MDF', grain: 'free', cut: true },
  ],
  settings = { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 5, quality: 'fast' },
  order = { parts: rows, settings, layouts: runNesting(rows, settings).layouts };
test('portrait paper turn labels projected extents without altering actual orientation or cut proof', () => {
  const before = structuredClone(order),
    mm = sheetPrint(order, 'mm'),
    cm = sheetPrint(order, 'cm');
  assert(cm.includes('244 × 122 سم'));
  assert(cm.includes('سمك 1,8 سم'));
  assert(mm.includes('2440 × 1220 مم'));
  assert(cm.includes('أفقي × رأسي'));
  assert(cm.includes('data-display-unit="cm"'));
  assert(cm.includes('rotate(90)'));
  assert.deepEqual(order, before);
  validateSheetPlan(order.layouts, rows, settings);
  independent(order.layouts, rows, settings);
});
