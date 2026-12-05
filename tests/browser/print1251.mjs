import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';
const cat = initialCatalog(),
  project = {
    id: 'P',
    code: 'P001',
    name: 'Portrait pilot',
    units: [
      {
        id: 'U',
        code: 'U01',
        name: 'Unit',
        revision: 1,
        data: createCatalogTemplate('baseShelves2'),
      },
    ],
    orders: [],
  };
const checked = prepareManufacturing(project, project.units, cat);
assert(checked.ok);
project.units = checked.units;
const settings = {
  stock: stockFromParts(checked.rows),
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 10,
  quality: 'fast',
};
project.orders.push({
  id: 'O',
  code: 'M001',
  projectCode: 'P001',
  projectName: project.name,
  date: '2026-12-05T00:00:00Z',
  units: project.units.map((u) => ({ id: u.id, code: u.code, revision: 1, name: u.name })),
  parts: checked.rows,
  accessories: checked.accessories,
  settings,
  layouts: runNesting(checked.rows, settings).layouts,
});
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
      localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify([project]));
      localStorage.setItem('furnitureStudioMaterialsV1', JSON.stringify(cat));
      const Real = window.Worker;
      window.Worker = class extends Real {
        postMessage(data) {
          window.printTestInput = data;
          super.postMessage(data);
        }
      };
    },
    { project, cat },
  );
  try {
    if (file) await ctx.setOffline(true);
    await p.goto(url);
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    check((await p.locator('#sheetTrim').inputValue()) === '10', 'saved trim10 stays10');
    const read = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0]);
    const before = await read();
    const popup = p.waitForEvent('popup');
    await p.locator('#factorySheetPrint').click();
    const print = await popup;
    await print.waitForLoadState();
    check(
      (await print.locator('.portrait-sheet').count()) === project.orders[0].layouts.length,
      'one portrait section per actual board',
    );
    check(
      (await print.locator('h1,p').count()) === 0,
      'no outside piece-code list or redundant intro',
    );
    check(
      (await print.locator('h2').first().textContent()).includes('18 مم'),
      'stock heading retains material thickness',
    );
    check(
      await print
        .locator('.portrait-sheet svg')
        .first()
        .evaluate((e) => {
          const b = e.viewBox.baseVal;
          return b.height > b.width;
        }),
      'board long axis upright',
    );
    check((await print.locator('.portrait-sheet svg text').count()) > 0, 'inside labels retained');
    await print.emulateMedia({ media: 'print' });
    const pdf = await print.pdf({ preferCSSPageSize: true });
    const raw = pdf.toString('latin1');
    const media = raw.match(/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
    check(
      media && Math.abs(+media[1] - 595.276) < 1 && Math.abs(+media[2] - 841.89) < 1,
      'actual PDF A4 portrait dimensions within Chromium rounding',
    );
    check(
      (raw.match(/\/Type\s*\/Page\b/g) || []).length === project.orders[0].layouts.length,
      'actual PDF exactly one page per board',
    );
    await print.close();
    check(
      JSON.stringify(await read()) === JSON.stringify(before),
      'printing never changes geometry or captured plans',
    );
    await p.locator('#createOrder').click();
    let current = await read();
    check(current.orders.at(-1).settings.trim === 5, 'new order default trim5');
    check(current.orders[0].settings.trim === 10, 'old order remains10');
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders.at(-1).layouts
          .length > 0,
    );
    await p.locator('#sheetTrim').fill('0');
    await p.locator('#sheetTrim').dispatchEvent('change');
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders.at(-1).settings
          .trim === 0,
    );
    current = await read();
    const o = current.orders.at(-1);
    validateSheetPlan(o.layouts, o.parts, o.settings);
    independent(o.layouts, o.parts, o.settings);
    check(
      (await p.evaluate(() => printTestInput.incumbentSettings.trim)) === 5,
      'previous trim carried into offline Worker',
    );
    check(
      JSON.stringify(current.orders[0]) === JSON.stringify(before.orders[0]),
      'reoptimization preserves earlier order',
    );
    check(errors.length === 0, 'no browser errors');
    if (file) console.log('Print1251 file:// portrait PDF, trim5 and incumbent worker passed');
  } finally {
    await ctx.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_26_1.html');
  try {
    await scenario(pathToFileURL(release).href, true);
  } catch (e) {
    if (
      !String(e.message).includes('ERR_BLOCKED_BY_ADMINISTRATOR') ||
      process.env.FDS_REQUIRE_FILE_LAUNCH === '1'
    )
      throw e;
    console.log('print1251 file:// blocked locally; strict CI required');
  }
  console.log('PASS', checks, 'portrait print and trim stability browser checks');
} finally {
  await browser.close();
  await server.close();
}
