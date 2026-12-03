import { applyCell, confirmPlan } from './helpers.mjs';
import { basename } from 'node:path';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    alerts.push(d.message());
    await d.accept();
  });
  const expand = () =>
    p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
  async function load(template) {
    const d = createTemplateDesign(template);
    // Isolate source editing from material migration and avoid user data.
    const s = fromCabinetDocument(d);
    await p.locator('#freeImportFile').setInputFiles({
      name: 'synthetic.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
    });
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await expand();
    return s;
  }
  async function save() {
    await p.locator('#freeSave').click();
    await p.locator('#freeSaveName').fill('Synthetic unified settings');
    const e = p.waitForEvent('download');
    await p.locator('#freeSaveForm button[type=submit]').click();
    return JSON.parse(await fs.readFile(await (await e).path(), 'utf8')).item.state;
  }
  async function change(selector, value, confirm = true) {
    const el = p.locator(selector);
    if (await el.evaluate((x) => x.tagName === 'SELECT')) await el.selectOption(value);
    else {
      await el.fill(String(value));
      await el.dispatchEvent('change');
    }
    if (selector.startsWith('#general_')) await p.locator('#generalManufacturingApply').click();
    if (!(await p.locator('#freePlan').isVisible()))
      throw Error('No preview ' + selector + ': ' + alerts.at(-1));
    await p.locator('#freePlan').waitFor({ state: 'visible' });
    await p.locator(confirm ? '#freePlanConfirm' : '#freePlanCancel').click();
    await expand();
  }
  try {
    await p.goto(url);
    await p.locator('#newBtn').click();
    await expand();
    eq(
      await p.locator('#workspaceTemplateOptions, #workspaceTemplateDialog').count(),
      0,
      'old template interface removed',
    );
    await load('base2');
    eq(await p.locator('#unitDivisionSettings h2:visible').count(), 0, 'one visible section title');
    eq(
      await p.locator('#unitDivisionSettings [data-section]').count(),
      0,
      'one fold level for borrowed source card',
    );
    eq(
      await p.locator('#unitDivisionSettings').isVisible(),
      true,
      'source divisions in addition section',
    );
    eq(await p.locator('#organizedManufacturing').isVisible(), true, 'manufacturing in assembly');
    eq(await p.locator('#deskSettings').isVisible(), false, 'desk options contextual');
    const original = await save();
    await change('[data-baywidth="0"]', 400, false);
    eq(await save(), original, 'cancel preserves entire document');
    await change('[data-baywidth="0"]', 400);
    let s = await save();
    eq(Number(s.sourceDocument.model.bayExact.split(',')[0]), 400, 'source width edited');
    eq(s.panels.find((x) => x.id === 'TP_left').x, 0, 'body not repositioned');
    eq(s.panels.filter((x) => x.meta?.role === 'face').length, 2, 'no duplicate fronts');
    await p.locator('#freeUndo').click();
    eq(await save(), original, 'one undo restores source and all geometry');
    await p.locator('#freeRedo').click();
    eq(
      (await save()).sourceDocument.model.bayExact,
      s.sourceDocument.model.bayExact,
      'redo restores source split',
    );
    await load('drawer3');
    await change('#general_drawerRearClearance', 40);
    s = await save();
    eq(s.sourceDocument.model.drawerRearClearance, 40, 'global drawer manufacturing saved');
    await change('#general_drawerBottomMode', 'under');
    s = await save();
    eq(s.sourceDocument.model.drawerBottomMode, 'under', 'under bottom preserved');
    await change('#general_drawerBottomMode', 'groove');
    await change('#general_drawerBottomGroove', 10);
    s = await save();
    eq(s.sourceDocument.model.drawerBottomGroove, 10, 'groove depth editable');
    await load('studyDeskDrawBoth');
    eq(await p.locator('#deskSettings').isVisible(), true, 'desk body options contextual');
    eq(await p.locator('#splitSection').isVisible(), false, 'cabinet split hidden for desk');
    await change('[data-dcell="left:baseHeight"]', 120);
    s = await save();
    eq(s.sourceDocument.model.deskCells.left.baseHeight, 120, 'independent left bank body');
    eq(s.sourceDocument.model.deskCells.right.baseHeight, 80, 'right bank unchanged');
    eq(
      await p.locator('#deskSettings [data-dcell="left:slideClearance"]').isVisible(),
      false,
      'duplicate drawer setting hidden',
    );
    eq(await p.locator('#freeViewRemove').isVisible(), true, '3D delete toolbar');
    await p.locator('#organizedManufacturing > details').evaluate((e) => (e.open = true));
    await p.locator('#workspaceSaveDefaults').click();
    const prefs = await p.evaluate(
      () => JSON.parse(localStorage.getItem('furnitureStudioPreferences')).freeWorkspace,
    );
    eq(
      prefs.sourceManufacturing.drawerBottomGroove,
      s.sourceDocument.model.drawerBottomGroove,
      'manufacturing included in one defaults path',
    );
    eq('W' in prefs.sourceManufacturing, false, 'defaults exclude dimensions');
    // Test the real toolbar deletion and its normal confirmation/preview/undo path.
    const beforeDelete = await save();
    const deleteId = beforeDelete.panels.find((x) => x.id === 'TP_deskRearRail').id;
    await p.locator(`[data-free-part="${deleteId}"]`).click();
    await p.locator('#freeViewRemove').click();
    await confirmPlan(p);
    eq(
      (await save()).panels.some((x) => x.id === deleteId),
      false,
      'toolbar removes real manufacturing part',
    );
    await p.locator('#freeUndo').click();
    eq(await save(), beforeDelete, 'undo deletion restores full geometry and settings');
    eq(errors, [], 'no page errors');
    eq(
      alerts.filter(
        (x) =>
          !x.startsWith('تم حفظ التصميم') &&
          !x.startsWith('استبدال التصميم') &&
          !x.startsWith('تم حفظ إعدادات الجسم') &&
          !x.startsWith('حذف اللوح'),
      ),
      [],
      'valid edits produce no error alerts',
    );
    await fs.mkdir('work', { recursive: true });
    await p.screenshot({ path: 'work/unified-settings.png', fullPage: true });
  } finally {
    await c.close();
  }
}
try {
  await scenario(server.url + '/dist/' + basename(built), false);
  try {
    await scenario(pathToFileURL(built).href, true);
    console.log(
      'Unified settings file:// offline source, manufacturing, undo, persistence and contextual controls passed',
    );
  } catch (e) {
    if (
      /ERR_ACCESS_DENIED|ERR_BLOCKED_BY_CLIENT|ERR_BLOCKED_BY_ADMINISTRATOR/.test(e.message) &&
      !process.env.FDS_REQUIRE_FILE_LAUNCH
    )
      console.log('Unified settings file:// blocked locally; CI required');
    else throw e;
  }
  console.log(`PASS ${checks} unified settings browser checks`);
} finally {
  await browser.close();
  await server.close();
}
