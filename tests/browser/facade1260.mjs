import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
import { decodeProjectBackup } from '../../src/storage/backups.js';

const parts = [
    {
      code: 'P001-U01-a',
      id: 'a',
      unit: 'U01',
      name: 'قطعة ثابتة',
      cut: true,
      L: 220,
      W: 130,
      T: 18,
      finalL: 220,
      finalW: 130,
      material: 'Test stock',
      grain: 'free',
      edges: {},
      edgeMm: 0,
      operations: [],
      allowRotation: false,
    },
    {
      code: 'P001-U01-b',
      id: 'b',
      unit: 'U01',
      name: 'قطعة قابلة للتدوير',
      cut: true,
      L: 160,
      W: 100,
      T: 18,
      finalL: 160,
      finalW: 100,
      material: 'Test stock',
      grain: 'free',
      edges: {},
      edgeMm: 0,
      operations: [],
    },
  ],
  settings = { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 5, mode: 'workshop', quality: 'fast' },
  unit = {
    id: 'u',
    code: 'U01',
    name: 'Three drawers',
    revision: 1,
    data: createCatalogTemplate('drawer3'),
  },
  project = {
    id: 'p',
    code: 'P001',
    name: 'Synthetic layout controls',
    units: [unit],
    orders: [
      {
        id: 'o',
        code: 'M001',
        projectCode: 'P001',
        projectName: 'Synthetic layout controls',
        parts,
        units: [{ id: 'u', code: 'U01', name: unit.name, revision: 1 }],
        accessories: [],
        settings,
        layouts: runNesting(parts, settings).layouts,
      },
    ],
  };
const release = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert(v, m);
  checks++;
};
async function scenario(url, file = false) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 } }),
    p = await ctx.newPage(),
    errors = [];
  p.on('dialog', (d) => d.accept());
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(
    ({ project, cat }) => {
      if (localStorage.getItem('facade1260Seeded')) return;
      localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify([project]));
      localStorage.setItem('furnitureStudioMaterialsV1', JSON.stringify(cat));
      localStorage.setItem('facade1260Seeded', '1');
    },
    { project, cat: initialCatalog() },
  );
  const read = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0]);
  try {
    if (file) await ctx.setOffline(true);
    await p.goto(url);
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    const before = await read();
    await p.locator('[data-nest-part="P001-U01-b"]').click();
    check(await p.locator('#factoryLayoutDialog').isVisible(), 'piece options visible on board');
    await p.locator('#layoutRotate').click();
    check(
      await p.locator('#layoutEditApply').isEnabled(),
      'valid rotation gets an explicit preview',
    );
    check(
      (await p.locator('#layoutEditStatus').textContent()).includes('التدوير صالح'),
      'success explains actual validation',
    );
    check(JSON.stringify(await read()) === JSON.stringify(before), 'preview never saves');
    check(await p.locator('#layoutPin').isChecked(), 'manual layout lock is visible');
    await p.locator('#layoutEditApply').click();
    const after = await read(),
      order = after.orders[0];
    check(order.settings.manualLayoutLocked === true, 'manual pin persists');
    check(
      JSON.stringify(order.parts) === JSON.stringify(before.orders[0].parts),
      'cut rows are unchanged',
    );
    check(
      JSON.stringify(after.units) === JSON.stringify(before.units),
      'design geometry is unchanged',
    );
    check(
      order.layouts[0].placements.find((p) => p.code.endsWith('-b')).rotated !==
        before.orders[0].layouts[0].placements.find((p) => p.code.endsWith('-b')).rotated,
      'physical layout rotates90',
    );
    check(
      JSON.stringify(order.layouts[0].placements.find((p) => p.code.endsWith('-a'))) ===
        JSON.stringify(before.orders[0].layouts[0].placements.find((p) => p.code.endsWith('-a'))),
      'other piece remains fixed',
    );
    validateSheetPlan(order.layouts, order.parts, order.settings);
    independent(order.layouts, order.parts, order.settings);
    checks += 2;
    await p.locator('#factoryLayoutUndo').click();
    check(
      JSON.stringify((await read()).orders[0]) === JSON.stringify(before.orders[0]),
      'undo restores exact original order',
    );
    await p.locator('[data-nest-part="P001-U01-a"]').click();
    await p.locator('#layoutRotate').click();
    check(await p.locator('#layoutEditApply').isDisabled(), 'rotation ban refuses apply');
    check(
      (await p.locator('#layoutEditStatus').textContent()).includes('منع الدوران'),
      'failure reason visible',
    );
    await p.locator('#layoutEditClose').click();
    check(
      JSON.stringify((await read()).orders[0]) === JSON.stringify(before.orders[0]),
      'refusal writes nothing',
    );
    await p.locator('[data-nest-part="P001-U01-b"]').click();
    await p.locator('#layoutRotate').click();
    await p.locator('#layoutEditApply').click();
    const pinned = (await read()).orders[0];
    if (!file) await ctx.setOffline(false);
    await p.reload();
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    check(await p.locator('#factoryLayoutUnlock').isVisible(), 'pin survives reload');
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(
      () => !document.querySelector('#optimizeSheets').disabled,
      {},
      { timeout: 20000 },
    );
    check(
      JSON.stringify((await read()).orders[0].layouts[0].placements) ===
        JSON.stringify(pinned.layouts[0].placements),
      'Worker preserves manual placements while pinned',
    );
    const locked = JSON.stringify((await read()).orders[0]);
    await p.locator('#sheetTrim').fill('20');
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(
      () => !document.querySelector('#optimizeSheets').disabled,
      {},
      { timeout: 20000 },
    );
    check(
      JSON.stringify((await read()).orders[0]) === locked,
      'incompatible settings cannot replace a pinned layout',
    );
    await p.locator('#factoryLayoutUnlock').click();
    check(
      (await read()).orders[0].settings.manualLayoutLocked === false,
      'explicit unlock persists',
    );
    // Exercise actual new-order preflight and embedded Worker on real template geometry.
    await p.locator('#createOrder').click();
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders.length === 2,
    );
    const issued = (await read()).orders[1];
    check(
      issued.settings.facadeMatch === true && issued.settings.workshopPolicy === 2,
      'new order enables facade continuity and workshop policy',
    );
    check(
      issued.parts.filter((p) => p.facadeMatch).length === 3,
      'all three actual drawer faces are captured as one pattern',
    );
    check((await p.locator('#sheetTrim').inputValue()) === '5', 'new-order trim default5');
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(
      () => !document.querySelector('#optimizeSheets').disabled,
      {},
      { timeout: 20000 },
    );
    const packed = (await read()).orders[1];
    check(packed.layouts.length > 0, 'embedded offline Worker completes');
    const csvEvent = p.waitForEvent('download');
    await p.locator('#factoryExportCsv').click();
    const csv = await readFile(await (await csvEvent).path(), 'utf8');
    check(
      csv.includes('مجموعة ثمرة الواجهة') && csv.includes(':FACADE'),
      'CSV retains the facade grouping and raw origins',
    );
    validateSheetPlan(packed.layouts, packed.parts, packed.settings);
    independent(packed.layouts, packed.parts, packed.settings);
    checks += 2;
    const backup = { projectVersion: 16, projects: [await read()] };
    const restored = decodeProjectBackup(
      JSON.stringify(backup),
      [],
      (prefix) => prefix + '1260',
    )[0];
    check(
      restored.orders[1].parts.filter((p) => p.facadeMatch).length === 3,
      'project16 round-trip keeps facade data and proof',
    );
    check(
      restored.orders[0].settings.manualLayoutLocked === false,
      'manual lock choice round-trips',
    );
    check(errors.length === 0, 'no browser errors');
  } finally {
    await ctx.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_26_0.html');
  try {
    await scenario(pathToFileURL(release).href, true);
    console.log('PASS: v1.26.0 direct file offline manual/facade gate');
  } catch (e) {
    if (
      /ERR_ACCESS_DENIED|ERR_BLOCKED_BY_ADMINISTRATOR/.test(String(e)) &&
      !process.env.FDS_REQUIRE_FILE_LAUNCH
    )
      console.log('BLOCKED: local direct file launch policy; strict Windows/Linux CI required');
    else throw e;
  }
  console.log(`PASS: ${checks} facade1260 browser assertions`);
} finally {
  await browser.close();
  await server.close();
}
