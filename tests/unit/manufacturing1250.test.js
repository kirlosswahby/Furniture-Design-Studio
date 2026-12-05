import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialCatalog,
  saveCatalogItem,
  validateCatalog,
} from '../../src/domain/material-catalog.js';
import { manufacturingCost } from '../../src/engine/manufacturing-cost.js';
import {
  createFreeCabinet,
  configureCell,
  freeSpaces,
  addSpaceBoards,
  setPartSettings,
  resolveFreeLayout,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
test('new shelf behind overlay door gets exposed front band, retaining later manual choice', () => {
  let s = createFreeCabinet({ W: 600, H: 720, D: 560 });
  s.autoEdgeVersion = 1;
  const c = freeSpaces(s)[0];
  s = configureCell(s, c.id, { mode: 'door', mount: 'overlay', gap: 2, doors: 1 });
  s = addSpaceBoards(s, c.id, 'shelf', 1);
  const p = s.panels.find((p) => p.layoutKind === 'shelf');
  assert.equal(p.edges.left, true);
  const r = calculateFreeDesign(s),
    i = r.parts.findIndex((q) => q.id === p.id);
  assert.equal(
    r.cuts[i].final[1] - r.cuts[i].cut[1],
    s.E * (Number(p.edges.left) + Number(p.edges.right)),
  );
  s = setPartSettings(s, p.id, { edges: { left: false } });
  assert.equal(resolveFreeLayout(s).panels.find((q) => q.id === p.id).edges.left, false);
});
test('catalogue band uses stable code, metre price and protected v4 without modifying old catalogue', () => {
  const old = initialCatalog();
  const c = saveCatalogItem(old, 'band', {
    name: 'شريط أبيض',
    kind: 'edgeBand',
    unit: 'meter',
    lengthMm: null,
    color: '#53616e',
    widthMm: 22,
    thicknessMm: 1,
    finishId: 'solid-white',
    price: 5,
    active: true,
  });
  assert.equal(old.version, 1);
  assert.equal(c.version, 4);
  assert.equal(c.accessories.at(-1).code, 'ACC-0005');
  assert.throws(() => validateCatalog({ ...c, version: 3 }));
});
test('band metres use final edge lengths, distinguish missing prices from zero and add manual fees once', () => {
  const order = {
    parts: [
      {
        code: 'X',
        cut: true,
        L: 598,
        W: 399,
        finalL: 600,
        finalW: 400,
        T: 18,
        edgeMm: 1,
        edges: { top: true, bottom: true, left: true },
        material: 'white',
        grain: 'free',
      },
    ],
    accessories: [],
    layouts: [],
  };
  const r = manufacturingCost(order);
  assert.equal(r.lines.find((l) => l.band).quantity, 1.4);
  assert.equal(r.complete, false);
  assert.equal(r.missing, 1);
  const c = {
    version: 1,
    prices: { [r.lines.find((l) => l.band).key]: 5 },
    extras: { cutting: 20, transport: 10, installation: 30, waste: 0 },
  };
  assert.equal(manufacturingCost(order, c).total, 67);
  assert.equal(
    manufacturingCost(order, { ...c, prices: { [r.lines.find((l) => l.band).key]: 0 } }).missing,
    0,
  );
  assert.throws(() => manufacturingCost(order, { ...c, extras: { cutting: -1 } }));
});
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { prepareFactoryEdgeEdit } from '../../src/application/factory-edge-edit.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
for (const free of [false, true])
  test('factory band revision keeps final dimensions and previous order intact ' + free, () => {
    const cat = initialCatalog(),
      doc = createCatalogTemplate('baseShelves2');
    let data = free ? { documentType: 'free', state: fromCabinetDocument(doc) } : doc;
    const project = {
      id: 'P',
      code: 'P001',
      units: [{ id: 'U', code: 'U01', name: 'Test', revision: 1, data }],
      orders: [],
    };
    const checked = prepareManufacturing(project, project.units, cat);
    assert.equal(checked.ok, true);
    project.units = checked.units;
    const old = {
      id: 'O',
      code: 'M001',
      units: [{ id: 'U', code: 'U01', revision: 1 }],
      parts: checked.rows,
      accessories: checked.accessories,
      settings: { sheetL: 2440, sheetW: 1220, trim: 10, kerf: 3 },
      layouts: [],
    };
    project.orders.push(old);
    const row = old.parts.find((p) => p.cut && p.kind === 'shelf') || old.parts.find((p) => p.cut);
    const edges = { ...row.edges, left: !row.edges.left };
    const saved = structuredClone(project);
    const result = prepareFactoryEdgeEdit(project, 'O', row.code, edges, cat);
    assert.deepEqual(project, saved);
    assert.deepEqual(result.project.orders[0], old);
    assert.equal(result.project.units[0].revision, 2);
    assert.equal(result.next.finalL, row.finalL);
    assert.equal(result.next.finalW, row.finalW);
    assert.equal(result.next.edges.left, edges.left);
    assert.equal(result.order.revisionOf, 'M001');
    assert.equal(result.order.code, 'M002');
    assert.throws(() =>
      prepareFactoryEdgeEdit(
        { ...project, units: project.units.map((u) => ({ ...u, revision: 2 })) },
        'O',
        row.code,
        edges,
        cat,
      ),
    );
  });
import { decodeProjectBackup } from '../../src/storage/backups.js';
import { compactBottomCandidates } from '../../src/engine/nesting-bottom-compact.js';
import {
  cases as nestingCases,
  settings as nestingSettings,
} from '../benchmarks/nesting-cases.mjs';
import { runNesting } from '../../src/engine/nesting-search.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
import { planMetrics, comparePlans } from '../../src/engine/nesting-packer.js';
import { proposeMovableFrontEdges } from '../../src/engine/free-layout.js';
test('new template edge proposal preserves an explicit native manual unbanded shelf', () => {
  const d = createCatalogTemplate('baseShelves2');
  const raw = fromCabinetDocument(d);
  const shelf = raw.panels.find((p) => p.meta?.role === 'shelf');
  d.overrides[shelf.id.replace(/^TP_/, '')] = {
    sides: { top: false, bottom: false, left: false, right: false },
  };
  const s = proposeMovableFrontEdges({ ...fromCabinetDocument(d), autoEdgeVersion: 1 });
  assert.equal(s.panels.find((p) => p.id === shelf.id).edges.left, false);
});
test('costing, price overrides and revision lineage round-trip with protected15 envelope', () => {
  const cat = initialCatalog(),
    p = {
      id: 'P',
      code: 'P001',
      name: 'Cost pilot',
      units: [
        { id: 'U', code: 'U01', name: 'Unit', revision: 1, data: createCatalogTemplate('base2') },
      ],
      orders: [],
    };
  const r = prepareManufacturing(p, p.units, cat);
  p.units = r.units;
  p.orders.push({
    id: 'O',
    code: 'M001',
    units: [{ id: 'U', code: 'U01', revision: 1 }],
    parts: r.rows,
    accessories: r.accessories,
    settings: { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10 },
    layouts: [],
    costing: { version: 1, prices: {}, extras: { cutting: 42 }, bands: {} },
  });
  const imported = decodeProjectBackup(JSON.stringify({ projectVersion: 15, projects: [p] }));
  assert.deepEqual(imported[0].orders[0].costing, p.orders[0].costing);
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 14, projects: [p] })));
  const bad = structuredClone(p);
  bad.orders[0].costing.extras = { hiddenFee: 99 };
  assert.throws(() => decodeProjectBackup(JSON.stringify({ projectVersion: 15, projects: [bad] })));
});
test('bottom compaction retains all other placements, stock and grain with no extra cuts', () => {
  const c = nestingCases()[0],
    s = { ...nestingSettings, ...c.settings },
    before = runNesting(c.rows, s, {
      timeMs: Infinity,
      iterations: 160,
      compactBottom: false,
    }).layouts;
  let best = before,
    count = 0;
  for (const plan of compactBottomCandidates(before, c.rows, s, Infinity)) {
    count++;
    independent(plan, c.rows, s);
    assert.equal(plan.length, before.length);
    const changed = [];
    for (let i = 0; i < plan.length; i++)
      for (const p of before[i].placements) {
        const q = plan[i].placements.find((q) => q.code === p.code);
        assert(q);
        assert.equal(q.y, p.y);
        assert.equal(q.rotated, p.rotated);
        assert.equal(q.L, p.L);
        assert.equal(q.W, p.W);
        if (q.x !== p.x) changed.push(p.code);
      }
    assert(changed.length <= 3);
    assert(planMetrics(plan, s).cuts <= planMetrics(before, s).cuts);
    assert(comparePlans(plan, before, s) < 0);
    if (comparePlans(plan, best, s) < 0) best = plan;
  }
  assert(count > 0);
  assert(planMetrics(best, s).cuts < planMetrics(before, s).cuts);
});
test('drawer-bottom band editing uses existing engine, under mode and8mm wood without changing other cuts', () => {
  const cat = initialCatalog(),
    p = {
      id: 'P',
      code: 'P001',
      name: 'Drawer',
      units: [
        {
          id: 'U',
          code: 'U01',
          name: 'Three drawers',
          revision: 1,
          data: createCatalogTemplate('drawer3'),
        },
      ],
      orders: [],
    },
    r = prepareManufacturing(p, p.units, cat);
  assert(r.ok);
  p.units = r.units;
  p.orders.push({
    id: 'O',
    code: 'M001',
    units: [{ id: 'U', code: 'U01', revision: 1 }],
    parts: r.rows,
    accessories: r.accessories,
    settings: { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10 },
    layouts: [],
  });
  const bottom = r.rows.find((x) => x.kind === 'drawerbox' && x.T === 8);
  assert(bottom);
  const out = prepareFactoryEdgeEdit(
    p,
    'O',
    bottom.code,
    { ...bottom.edges, left: !bottom.edges.left },
    cat,
  );
  assert.equal(out.next.T, 8);
  assert.equal(out.next.finalL, bottom.finalL);
  assert.equal(out.next.finalW, bottom.finalW);
  assert.equal(out.next.W, bottom.W + (bottom.edges.left ? bottom.edgeMm : -bottom.edgeMm));
});
test('malformed band assignments and unsupported cost versions cannot be stored as valid costing', () => {
  for (const v of [
    { version: 2, prices: {}, extras: {} },
    { version: 1, prices: [], extras: {} },
    { version: 1, prices: {}, extras: { waste: -1 } },
    { version: 1, prices: {}, extras: [], bands: {} },
    { version: 1, prices: {}, extras: {}, bands: { a: initialCatalog().accessories[0] } },
  ])
    assert.throws(() => manufacturingCost({ parts: [], layouts: [] }, v));
});
import { nestingLabel } from '../../src/rendering/nesting-label.js';
test('sheet label has bounded clip rectangle, two name lines and safe full title', () => {
  const html = nestingLabel(
    { name: 'رف طويل جدا اسم للتجربة <script>bad</script> & أكثر من كلمة' },
    { code: 'P001-U01-FP01', x: 10, y: 20, L: 200, W: 80 },
    1,
    'screen0-1',
  );
  assert(html.includes('clipPathUnits="userSpaceOnUse"'));
  assert(html.includes('width="198"'));
  assert(html.includes('height="78"'));
  assert(!html.includes('<script>'));
  assert(html.includes('&lt;script&gt;'));
  assert((html.match(/<text /g) || []).length <= 4);
  assert(html.includes('class="nest-cut-size"'));
  assert(html.includes('200 × 80 مم'));
});
test('order-only rotation prohibitions survive an edge-band review', () => {
  const cat = initialCatalog(),
    p = {
      id: 'P',
      code: 'P001',
      name: 'Rotation',
      units: [
        { id: 'U', code: 'U01', name: 'Unit', revision: 1, data: createCatalogTemplate('base2') },
      ],
      orders: [],
    },
    r = prepareManufacturing(p, p.units, cat);
  p.units = r.units;
  for (const row of r.rows) {
    row.allowRotation = false;
    row.rotationAllowed = false;
  }
  p.orders.push({
    id: 'O',
    code: 'M001',
    units: [{ id: 'U', code: 'U01', revision: 1 }],
    parts: r.rows,
    accessories: r.accessories,
    settings: { sheetL: 2440, sheetW: 1220, trim: 10, kerf: 3 },
    layouts: [],
  });
  const row = r.rows[0],
    out = prepareFactoryEdgeEdit(p, 'O', row.code, { ...row.edges, left: !row.edges.left }, cat);
  assert(out.order.parts.every((r) => r.allowRotation === false && r.rotationAllowed === false));
});
import { initialOrderCosting } from '../../src/engine/manufacturing-cost.js';
test('new-order automatic band pricing requires one exact physical match and captures a snapshot', () => {
  let cat = saveCatalogItem(initialCatalog(), 'band', {
    name: 'White band',
    kind: 'edgeBand',
    unit: 'meter',
    lengthMm: null,
    color: '#53616e',
    widthMm: 22,
    thicknessMm: 1,
    finishId: 'solid-white',
    price: 6,
    active: true,
  });
  const p = {
      id: 'P',
      code: 'P001',
      units: [{ id: 'U', code: 'U01', name: 'Test', data: createCatalogTemplate('base2') }],
      orders: [],
    },
    r = prepareManufacturing(p, p.units, cat),
    o = { parts: r.rows, accessories: r.accessories, layouts: [] };
  const value = initialOrderCosting(o, cat);
  assert(Object.keys(value.bands).length > 0);
  cat.accessories.at(-1).price = 999;
  assert.equal(Object.values(value.bands)[0].price, 6);
  cat = saveCatalogItem(cat, 'band', {
    name: 'Other width',
    kind: 'edgeBand',
    unit: 'meter',
    lengthMm: null,
    color: '#53616e',
    widthMm: 24,
    thicknessMm: 1,
    finishId: 'solid-white',
    price: 7,
    active: true,
  });
  assert.equal(Object.keys(initialOrderCosting(o, cat).bands).length, 0);
});
test('displayed money rows add to the estimated total without losing fractional band lengths', () => {
  const parts = ['A', 'B', 'C'].map((code) => ({
      code,
      cut: true,
      L: 333,
      W: 99,
      finalL: 333,
      finalW: 100,
      T: 18,
      edgeMm: 1,
      edges: { left: true },
      material: code,
      grain: 'free',
    })),
    order = { parts, layouts: [], accessories: [] };
  const bands = manufacturingCost(order).lines.filter((l) => l.band);
  const costing = {
    version: 1,
    prices: Object.fromEntries(bands.map((l) => [l.key, 1])),
    extras: {},
  };
  const result = manufacturingCost(order, costing);
  assert(result.lines.filter((l) => l.band).every((l) => l.total === 0.33));
  assert.equal(result.total, 0.99);
});
