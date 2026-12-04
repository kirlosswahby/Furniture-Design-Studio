import { applyCell, confirmPlan } from './helpers.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { startServer, launchBrowser } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
const server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const eq = (a, b) => {
  assert.deepEqual(a, b);
  checks++;
};
async function scenario(url, offline) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  if (offline) await ctx.setOffline(true);
  const p = await ctx.newPage(),
    errors = [];
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  try {
    await p.goto(url);
    if (!offline) await ctx.setOffline(true);
    await p.locator('#newBtn').click();
    const expand = () =>
      p.locator('#free details').evaluateAll((xs) => xs.forEach((e) => (e.open = true)));
    async function load(bound = false) {
      const doc = createTemplateDesign('drawer3');
      const s = fromCabinetDocument(bound ? defaultBindCabinet(doc, initialCatalog()) : doc);
      await p.locator('#freeImportFile').setInputFiles({
        name: 'test.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
      });
      await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
      await expand();
      await p
        .locator(`[data-free-part="${s.panels.find((p) => p.meta?.role === 'face').id}"]`)
        .click();
      await expand();
      return s;
    }
    async function save() {
      await p.locator('#freeSave').click();
      await p.locator('#freeSaveName').fill('Synthetic organization');
      const d = p.waitForEvent('download');
      await p.locator('#freeSaveForm button[type=submit]').click();
      return JSON.parse(await fs.readFile(await (await d).path(), 'utf8')).item.state;
    }
    await load();
    eq(await p.locator('#organizedManufacturing').isVisible(), true);
    eq(await p.locator('#unitManufacturingSettings').isVisible(), false);
    eq(await p.locator('#fpGrain').isVisible(), false);
    eq(await p.locator('#workspaceGrain').isVisible(), true);
    eq(await p.locator('#freeCellHeights').isVisible(), false);
    eq(await p.locator('#drawerPlanner').isVisible(), true);
    const original = await save();
    await p.locator('#general_drawerRearClearance').fill('40');
    await p.locator('#general_drawerRearClearance').dispatchEvent('change');
    eq(
      (await save()).sourceDocument.model.drawerRearClearance,
      original.sourceDocument.model.drawerRearClearance,
    );
    await expand();
    await p.locator('#generalManufacturingApply').click();
    await confirmPlan(p);
    eq((await save()).sourceDocument.model.drawerRearClearance, 40);
    await p.locator('#freeUndo').click();
    eq(
      (await save()).sourceDocument.model.drawerRearClearance,
      original.sourceDocument.model.drawerRearClearance,
    );
    await expand();
    await p.locator('[data-custom-setting="drawerRearClearance"]').check();
    eq(await p.locator('#freeCellRear').isVisible(), true);
    await p.locator('#freeCellRear').fill('45');
    await p.locator('#freeCellRear').dispatchEvent('change');
    eq(await p.locator('#freePlan').evaluate((e) => e.open), false);
    eq((await save()).layout.cells[0].rear, 45);
    await expand();
    await p.locator('#general_drawerRearClearance').fill('40');
    await p.locator('#general_drawerRearClearance').dispatchEvent('change');
    await p.locator('#generalManufacturingApply').click();
    await confirmPlan(p);
    eq((await save()).layout.cells[0].rear, 45);
    await load(true);
    eq(await p.locator('#general_FT').isVisible(), false);
    eq(await p.locator('#freeCellThickness').isVisible(), false);
    eq(await p.locator('#freeT').isVisible(), false);
    eq(await p.locator('#freeB').isVisible(), false);
    eq(await p.locator('#appearanceSamples').isVisible(), false);
    eq(errors, []);
  } finally {
    await ctx.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_25_0.html', false);
  try {
    await scenario(
      pathToFileURL(process.cwd() + '/dist/furniture_design_studio_v1_25_0.html').href,
      true,
    );
    console.log('Settings organization file:// offline passed');
  } catch (e) {
    if (
      /ERR_BLOCKED_BY_ADMINISTRATOR|ERR_ACCESS_DENIED|ERR_BLOCKED_BY_CLIENT/.test(e.message) &&
      !process.env.FDS_REQUIRE_FILE_LAUNCH
    )
      console.log('Settings organization file:// blocked locally; strict CI required');
    else throw e;
  }
  console.log('PASS ' + checks + ' settings organization browser checks');
} finally {
  await browser.close();
  await server.close();
}
