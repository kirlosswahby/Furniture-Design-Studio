import { hasRefinements } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
const built = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};
const native = defaultBindCabinet(createTemplateDesign('base2'), initialCatalog());
for (const ts of native.bayTiers) for (const t of ts) for (const c of t.columns) c.shelves = 0;
const state = fromCabinetDocument(native);
async function save(p) {
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('Synthetic design sync');
  const d = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  return JSON.parse(await fs.readFile(await (await d).path(), 'utf8'));
}
const upload = (s) => ({
  name: 'synthetic.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
});
async function scenario(url, offline) {
  const c = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  if (offline) await c.setOffline(true);
  const oldOrder = {
    id: 'historic-order',
    code: 'M001',
    parts: [{ code: 'frozen-part', L: 500, W: 300, T: 18 }],
    units: [],
  };
  const seed = {
    furnitureStudioV06: [{ id: 'old-native', name: 'Old native', data: native }],
    furnitureStudioCustomLibraryV1: [{ id: 'old-library', name: 'Old library', data: native }],
    furnitureStudioFreeDesignerV1: [{ id: 'old-free', name: 'Old free', state, inLibrary: true }],
    furnitureStudioProjectsV1: [
      {
        id: 'p',
        code: 'P001',
        name: 'Synthetic project',
        units: [
          {
            id: 'u',
            code: 'U01',
            name: 'Old project unit',
            revision: 1,
            data: { documentType: 'free', state },
          },
        ],
        orders: [oldOrder],
      },
    ],
  };
  await c.addInitScript((seed) => {
    if (!localStorage.getItem('synthetic-seeded')) {
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v));
      localStorage.setItem('synthetic-seeded', '1');
    }
  }, seed);
  const p = await c.newPage(),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    alerts.push(d.message());
    await d.accept();
  });
  try {
    await p.goto(url);
    const stored = await p.evaluate(() =>
      Object.fromEntries(
        [
          'furnitureStudioV06',
          'furnitureStudioCustomLibraryV1',
          'furnitureStudioFreeDesignerV1',
          'furnitureStudioProjectsV1',
          'furnitureStudioRearGapUpgrade120',
        ].map((k) => [k, JSON.parse(localStorage.getItem(k))]),
      ),
    );
    eq(stored.furnitureStudioV06[0].data.model.interiorRearGap, 0, 'saved upgraded');
    eq(stored.furnitureStudioCustomLibraryV1[0].data.model.interiorRearGap, 0, 'library upgraded');
    eq(stored.furnitureStudioFreeDesignerV1[0].state.rearClearance, 0, 'free upgraded');
    eq(stored.furnitureStudioProjectsV1[0].units[0].revision, 2, 'project revision advanced');
    eq(stored.furnitureStudioProjectsV1[0].orders, [oldOrder], 'captured order unchanged');
    eq(stored.furnitureStudioRearGapUpgrade120.failed, [], 'migration no errors');
    const bd = p.waitForEvent('download');
    await p.locator('#rearUpgradeBackup').click();
    const backup = JSON.parse(await fs.readFile(await (await bd).path(), 'utf8'));
    eq(backup.items[0].data, native, 'original native recovery data');
    eq(backup.projects[0].orders, [oldOrder], 'original order backed up');
    await p.locator('#newBtn').click();
    await p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
    await p.locator('#freeImportFile').setInputFiles(upload(state));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator('#freeSpaceTarget').selectOption('SOURCE_1');
    await p.locator('#freeCellHinge').selectOption('left');
    await p.locator('#freeCellApply').click();
    eq(await p.locator('#freePlanConfirm').isEnabled(), true, 'hinge preview valid');
    await p.locator('#freePlanConfirm').click();
    let data = await save(p),
      s = data.item.state;
    eq(s.sourceDocument.bayTiers[1][0].columns[0].hinge, 'left', 'source updated');
    eq(
      s.panels.map((p) => p.id),
      state.panels.map((p) => p.id),
      'stable identities',
    );
    eq(s.panels.filter((p) => p.id.startsWith('FCC')).length, 0, 'no duplicate free front');
    eq(
      await p.locator('#freeCellHinge').inputValue(),
      'left',
      'single cell interface reflects source edit',
    );
    eq(await p.locator('#workspaceTemplateOptions').count(), 0, 'old dialog entry removed');
    await p.locator('#freeUndo').click();
    s = (await save(p)).item.state;
    eq(
      s.sourceDocument.bayTiers[1][0].columns[0].hinge,
      state.sourceDocument.bayTiers[1][0].columns[0].hinge,
      'undo source',
    );
    await p.locator('#freeRedo').click();
    await p.locator('#freeSpaceTarget').selectOption('SOURCE_1');
    await p.locator('#freeCellDoors').selectOption('2');
    await p.locator('#freeCellDoors').dispatchEvent('change');
    await p.locator('#freeCellApply').click();
    await p.locator('#freePlanConfirm').click();
    s = (await save(p)).item.state;
    eq(s.sourceDocument.bayTiers[1][0].columns[0].doorCount, 2, 'door count source sync');
    eq(s.panels.filter((p) => p.meta.role === 'face').length, 3, 'three total source doors');
    await p.locator('#interiorRearGap').fill('0');
    await p.locator('#interiorRearGapApply').click();
    await p.locator('#freePlanConfirm').click();
    data = await save(p);
    eq(data.freeDesignerVersion, hasRefinements(data) ? 18 : 17, 'protected new format');
    eq(data.item.state.sourceDocument.model.interiorRearGap, 0, 'rear setting saved');
    await p.locator('#depthInputMode').selectOption('overall');
    await p.locator('#woodDepthValue').fill('600');
    await p.locator('#woodDepthApply').click();
    await p.locator('#freePlanConfirm').click();
    data = await save(p);
    s = data.item.state;
    eq(s.D, 574, 'independent body600-18-8');
    eq(s.depthInput, 'overall', 'input reference saved');
    eq(
      (await p.locator('#woodDepthInfo').textContent()).includes('600'),
      true,
      'actual overall displayed',
    );
    const originalSaved = structuredClone(s);
    await p.locator('#freeFront').click();
    const canvas = p.locator('#freeCanvas'),
      r = await canvas.boundingBox();
    assert.ok(r);
    await p.locator('#pointMeasureToggle').click();
    await p.mouse.click(r.x + r.width / 2 - 50, r.y + r.height / 2 - 30);
    await p.mouse.move(r.x + r.width / 2 + 50, r.y + r.height / 2 - 30);
    eq(
      /مم/.test(await p.locator('#pointMeasureStatus').textContent()),
      true,
      'live measurement in mm',
    );
    await p.mouse.click(r.x + r.width / 2 + 50, r.y + r.height / 2 - 30);
    eq(
      (await p.locator('#pointMeasureStatus').textContent()).includes('مثبت'),
      true,
      'second click fixes distance',
    );
    await p.locator('#pointMeasureAxis').selectOption('x');
    eq(
      (await p.locator('#pointMeasureStatus').textContent()).includes('مم'),
      true,
      'axis measurement',
    );
    await p.keyboard.press('Escape');
    eq(await p.locator('#pointMeasureStatus').textContent(), '', 'escape clears mode');
    data = await save(p);
    eq(data.item.state, originalSaved, 'measurement never mutates design');
    eq(await p.locator('#advMeasureOpen').count(), 1, 'surface tool retained');
    await p.locator('#freeImportFile').setInputFiles({
      name: 'new.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    eq(await p.locator('#depthInputMode').inputValue(), 'overall', 'roundtrip depth reference');
    await p.locator('#interiorRearGap').fill('3');
    await p.locator('#interiorRearGapApply').click();
    await p.locator('#freePlanConfirm').click();
    data = await save(p);
    eq(
      data.item.state.sourceDocument.model.interiorRearGap,
      3,
      'custom rear gap before explicit bulk reset',
    );
    await p.locator('[data-screen=home]:visible').first().click();
    const reloaded = p.waitForNavigation({ waitUntil: 'load' });
    await p.locator('#rearUpgradeRepeat').click();
    await reloaded;
    await p.locator('#newBtn').click();
    eq(
      await p.locator('#interiorRearGap').inputValue(),
      '0',
      'bulk reset reloads the active draft',
    );
    data = await save(p);
    eq(
      data.item.state.sourceDocument.model.interiorRearGap,
      0,
      'saving resumed draft cannot restore old gap',
    );
    const afterBulk = await p.evaluate(() => ({
      free: JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')),
      projects: JSON.parse(localStorage.getItem('furnitureStudioProjectsV1')),
      report: JSON.parse(localStorage.getItem('furnitureStudioRearGapUpgrade120')),
    }));
    eq(
      afterBulk.free.find((x) => x.name === 'Synthetic design sync').state.sourceDocument.model
        .interiorRearGap,
      0,
      'stored current unit stays upgraded',
    );
    eq(afterBulk.projects[0].orders, [oldOrder], 'bulk button preserves captured orders');
    eq(afterBulk.report.failed, [], 'bulk repeat no errors');

    eq(errors, [], 'no runtime errors');
    eq(
      alerts.filter(
        (t) =>
          !t.startsWith('تم حفظ التصميم') &&
          !t.startsWith('استبدال التصميم المفتوح') &&
          !t.startsWith('سيتم تحديث جميع الوحدات الحالية'),
      ),
      [],
      'no unexpected alerts',
    );
  } finally {
    await c.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_22_0.html', false);
  try {
    await scenario(pathToFileURL(built).href, true);
    console.log(
      'Design sync file:// offline migration, source ownership, point measure and overall depth passed',
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      /ERR_ACCESS_DENIED|ERR_FILE_NOT_FOUND|ERR_BLOCKED_BY_ADMINISTRATOR/.test(e.message)
    )
      console.log('Design sync file:// blocked locally; CI required');
    else throw e;
  }
  console.log('PASS ' + checks + ' design sync and migration browser checks');
} finally {
  await browser.close();
  await server.close();
}
