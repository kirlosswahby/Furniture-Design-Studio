import {
  createFreeCabinet,
  addSpaceBoards,
  freeSpaces,
  configureSharedFront,
  setAssemblyClearances,
} from '../../src/engine/free-layout.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
const built = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};
async function scenario(url, offline) {
  const c = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  if (offline) await c.setOffline(true);
  const p = await c.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  const expand = () =>
    p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
  async function save() {
    await p.locator('#freeSave').click();
    await p.locator('#freeSaveName').fill('Synthetic polish');
    const e = p.waitForEvent('download');
    await p.locator('#freeSaveForm button[type=submit]').click();
    return JSON.parse(await fs.readFile(await (await e).path(), 'utf8'));
  }
  async function load(id) {
    const s = fromCabinetDocument(createTemplateDesign(id));
    await p.locator('#freeImportFile').setInputFiles({
      name: 'synthetic.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
    });
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await expand();
    return s;
  }
  try {
    await p.goto(url);
    await p.locator('#newBtn').click();
    await expand();
    eq(
      await p
        .locator('#assemblyMaterials')
        .evaluate((el) =>
          el.previousElementSibling.contains(document.getElementById('workspaceCatalog')),
        ),
      true,
      'wood is second section',
    );
    await p.locator('[data-wood-select="materialGroup_front"]').click();
    eq((await p.locator('#woodPicker canvas').count()) > 0, true, 'each physical wood has image');
    await p.locator('#woodPicker [data-wood-option]').first().click();
    eq(
      await p.locator('#pointMeasureAxis').isVisible(),
      false,
      'inactive measurement options hidden',
    );
    await p.locator('#pointMeasureToggle').click();
    eq(await p.locator('#pointMeasureAxis').isVisible(), true);
    await p.keyboard.press('Escape');
    eq(await p.locator('#pointMeasureAxis').isVisible(), false);
    eq(await p.locator('#appearanceOpen').count(), 1, 'appearance tool retained');
    const s = await load('base2'),
      face = s.panels.find((p) => p.meta?.role === 'face');
    await p.locator(`[data-free-part="${face.id}"]`).click();
    eq(await p.locator('#freeCellMode').inputValue(), 'door', 'selected door shows its cell');
    await p.locator('#freeCellHinge').selectOption('left');
    await p.locator('#freeCellApply').click();
    await p.locator('#freePlanConfirm').click();
    let data = await save();
    eq(data.freeDesignerVersion, 18, 'new hinge feature protected');
    eq(
      data.item.state.panels.find((p) => p.id === face.id).meta.hinge,
      'left',
      'selected hinge updated',
    );
    eq(
      data.item.state.panels.map((p) => p.id),
      s.panels.map((p) => p.id),
      'no new fronts',
    );
    const before = data.item.state.panels.length;
    await p.locator('#freeName').focus();
    await p.keyboard.press('Delete');
    eq(await p.locator('#freePlan').evaluate((x) => x.open), false, 'typing never deletes');
    await p.locator(`[data-free-part="${face.id}"]`).click();
    await p.keyboard.press('Delete');
    eq(await p.locator('#freePlan').evaluate((x) => x.open), true, 'keyboard uses preview');
    await p.locator('#freePlanConfirm').click();
    eq((await save()).item.state.panels.length, before - 1);
    await p.locator('#freeUndo').click();
    eq((await save()).item.state.panels.length, before, 'undo');
    let shared = setAssemblyClearances(addSpaceBoards(createFreeCabinet(), null, 'shelf', 1), 0);
    shared = configureSharedFront(
      shared,
      freeSpaces(shared).map((c) => c.id),
      { mode: 'door', mount: 'overlay', doors: 1, gap: 2 },
    );
    await p.locator('#freeImportFile').setInputFiles({
      name: 'shared.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: shared })),
    });
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await expand();
    const sharedFace = shared.panels.find((p) => p.meta?.role === 'face');
    await p.locator(`[data-free-part="${sharedFace.id}"]`).click();
    eq(await p.locator('#freeCellMode').inputValue(), 'door', 'shared owner selected');
    await p.locator('#freeCellHinge').selectOption('left');
    await p.locator('#freeCellApply').click();
    await p.locator('#freePlanConfirm').click();
    const edited = (await save()).item.state;
    eq(edited.layout.cells, shared.layout.cells, 'shared coverage and cell settings preserved');
    eq(
      edited.panels.map((p) => p.id),
      shared.panels.map((p) => p.id),
      'shared shelf and front identities retained',
    );
    eq(
      edited.panels.find((p) => p.id === sharedFace.id).meta.hinge,
      'left',
      'shared hinge edits selected leaf',
    );
    const drawers = await load('drawer3');
    await p.locator('#enableDrawerVertical').click();
    await p.locator('#freePlanConfirm').click();
    data = await save();
    eq(data.item.state.drawerVerticalMin, 20, 'explicit old-unit upgrade');
    eq(
      data.item.state.panels.filter((p) => p.meta?.role === 'face'),
      drawers.panels.filter((p) => p.meta?.role === 'face'),
      'fronts unchanged',
    );
    eq(errors, [], 'no page errors');
  } finally {
    await c.close();
  }
}
try {
  await scenario(server.url + '/dist/' + basename(built), false);
  try {
    await scenario(pathToFileURL(built).href, true);
    console.log(
      'Designer polish file:// offline materials, Delete, hinge and vertical clearance passed',
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      /ERR_BLOCKED_BY_ADMINISTRATOR|ERR_ACCESS_DENIED/.test(e.message)
    )
      console.log('Designer polish file:// blocked locally; CI required');
    else throw e;
  }
  console.log('PASS ' + checks + ' designer polish browser checks');
} finally {
  await browser.close();
  await server.close();
}
