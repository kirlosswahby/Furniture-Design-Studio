import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  decodeUnitBackup,
  decodeLibraryBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
import { calculateDesign, collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { createTemplateDesign } from '../../src/application/templates.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
const fixtures = JSON.parse(readFileSync(new URL('../fixtures/v1.0.13.json', import.meta.url)));
for (const c of fixtures.cases.slice(0, 58))
  test('template initialization unchanged: ' + c.name, () => {
    const design = createTemplateDesign(c.name);
    assert.deepEqual(calculateDesign(design), calculateDesign(c.input));
  });
test('legacy exported unit and single-design envelopes remain readable', () => {
  const input = fixtures.cases[0].input;
  assert.deepEqual(
    decodeUnitBackup(
      JSON.stringify({ version: 8, items: [{ id: 'u', name: 'name', data: input }] }),
    )[0].data,
    input,
  );
  assert.equal(
    decodeUnitBackup(JSON.stringify({ version: 8, data: input }), 'old.json')[0].name,
    'old',
  );
  assert.equal(
    decodeLibraryBackup(
      JSON.stringify({ libraryVersion: 1, templates: [{ name: 'x', data: input }] }),
    ).length,
    1,
  );
});
test('future envelopes and malformed entries fail before persistence', () => {
  assert.throws(() => decodeUnitBackup('{'));
  assert.throws(() => decodeUnitBackup(JSON.stringify({ version: 999, items: [] })));
  assert.throws(() => decodeUnitBackup(JSON.stringify({ items: [{ data: {} }] })));
  assert.throws(() => decodeLibraryBackup(JSON.stringify({ templates: [{}] })));
});
test('project import updates all references, validates the old plan, and is atomic', () => {
  const data = createTemplateDesign('drawer3'),
    unit = { id: 'uuid', code: 'U01', name: 'Drawer', revision: 1, data },
    project = { id: 'p', code: 'P001', name: 'Project', units: [unit], orders: [] },
    parts = collectProjectUnitCuts(project, unit),
    settings = {
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 10,
      grainLock: false,
      mode: 'workshop',
    };
  project.orders = [
    {
      id: 'o',
      code: 'M001',
      projectCode: 'P001',
      projectName: 'Project',
      units: [{ id: 'uuid', code: 'U01', revision: 1 }],
      parts,
      settings,
      layouts: nestOrder(parts, settings),
    },
  ];
  const existing = structuredClone([project]),
    text = JSON.stringify({ projectVersion: 1, projects: [project] });
  let serial = 0;
  const [copy] = decodeProjectBackup(text, existing, (prefix) => prefix + serial++);
  assert.equal(copy.code, 'P002');
  assert.ok(copy.orders[0].parts.every((p) => p.code.startsWith('P002-')));
  assert.ok(
    copy.orders[0].layouts.every((s) => s.placements.every((p) => p.code.startsWith('P002-'))),
  );
  assert.equal(
    validateSheetPlan(copy.orders[0].layouts, copy.orders[0].parts, settings).pieces,
    24,
  );
  assert.deepEqual(existing, [project]);
  const malformed = JSON.parse(text);
  malformed.projects.push({ name: 'broken' });
  assert.throws(() => decodeProjectBackup(JSON.stringify(malformed), existing));
  assert.deepEqual(existing, [project]);
});
test('version 3 stock and guillotine tree survive project reindexing', () => {
  const data = createTemplateDesign('base2'),
    unit = { id: 'u', code: 'U01', name: 'Unit', revision: 1, data },
    project = { id: 'p', code: 'P001', name: 'Stock project', units: [unit], orders: [] };
  const parts = collectProjectUnitCuts(project, unit),
    settings = {
      sheetL: 2440,
      sheetW: 1220,
      trim: 10,
      kerf: 3,
      engineVersion: 2,
      quality: 'fast',
      objective: 'cost',
      stock: [{ id: 'A', L: 2440, W: 1220, quantity: 20, cost: 10, grain: 'W' }],
    };
  project.orders = [
    {
      id: 'o',
      code: 'M001',
      units: [{ id: 'u', code: 'U01' }],
      parts,
      settings,
      layouts: nestOrder(parts, settings),
    },
  ];
  const text = JSON.stringify({ projectVersion: 3, projects: [project] });
  const [copy] = decodeProjectBackup(text, [project]);
  assert.deepEqual(copy.orders[0].settings, settings);
  assert.ok(copy.orders[0].layouts.some((s) => s.tree));
  for (const sh of copy.orders[0].layouts)
    for (const n of sh.tree?.nodes || []) if (n.partCode) assert.ok(n.partCode.startsWith('P002-'));
  validateSheetPlan(copy.orders[0].layouts, copy.orders[0].parts, settings);
  const broken = JSON.parse(text);
  broken.projects[0].orders[0].layouts[0].cuts = [];
  assert.throws(() => decodeProjectBackup(JSON.stringify(broken)));
  assert.throws(() =>
    decodeProjectBackup(JSON.stringify({ ...JSON.parse(text), projectVersion: 11 })),
  );
});
