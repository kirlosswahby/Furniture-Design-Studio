import { applyCell, confirmPlan } from './helpers.mjs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { fromCabinetDocument, freeRegions } from '../../src/engine/free-layout.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
import fs from 'node:fs/promises';
const built = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
async function run(url, offline) {
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1600, height: 1100 },
  });
  if (offline) await context.setOffline(true);
  const p = await context.newPage(),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    alerts.push(d.message());
    await d.accept();
  });
  try {
    await p.goto(url);
    await p.locator('#newBtn').click();
    const s = fromCabinetDocument(createTemplateDesign('base1'));
    await p.locator('#freeImportFile').setInputFiles({
      name: 'legacy.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 3, state: s })),
    });
    await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
    await p.locator('#freeSpaceTarget').selectOption(freeRegions(s)[0].id);
    await p.locator('#freeSpaceTarget').dispatchEvent('change');
    assert.equal(await p.locator('#advInnerBottomMode').inputValue(), 'under');
    await p.locator('#advInnerBottomMode').selectOption('groove');
    assert.equal(await p.locator('#advInnerBottomGroove').inputValue(), '8');
    checks += 2;
    for (const [id, val] of [
      ['Left', '25'],
      ['Right', '0'],
      ['Recess', '3'],
    ])
      await p.locator('#advInner' + id).fill(val);
    async function apply() {
      await p.locator('#advInnerApply').click();
      await confirmPlan(p);
    }
    await apply();
    async function save() {
      await p.locator('#freeSave').click();
      await p.locator('#freeSaveName').fill('Synthetic groove');
      const event = p.waitForEvent('download');
      await p.locator('#freeSaveForm button[type=submit]').click();
      return JSON.parse(await fs.readFile(await (await event).path(), 'utf8'));
    }
    let out = await save(),
      state = decodeFreeBackup(JSON.stringify(out));
    assert.equal(out.freeDesignerVersion, 16);
    let bottom = state.panels.find((q) => q.meta?.drawerGroove),
      w = bottom.w;
    assert.equal(bottom.meta.drawerGroove.depth, 8);
    checks += 2;
    await p.locator('#advInnerBottomGroove').fill('10');
    await apply();
    out = await save();
    state = decodeFreeBackup(JSON.stringify(out));
    bottom = state.panels.find((q) => q.meta?.drawerGroove);
    assert.equal(bottom.w, w + 4);
    assert.equal(bottom.meta.drawerGroove.depth, 10);
    checks += 2;
    await p.locator('#freeViewUndo').click();
    assert.equal(await p.locator('#advInnerBottomGroove').inputValue(), '8');
    checks++;
    await p.locator('#freeViewRedo').click();
    assert.equal(await p.locator('#advInnerBottomGroove').inputValue(), '10');
    checks++;
    await p.locator('#advInnerBottomMode').selectOption('under');
    await apply();
    out = await save();
    state = decodeFreeBackup(JSON.stringify(out));
    bottom = state.panels.find((q) => q.meta?.orient === 'drawerBottom');
    const l = state.panels.find((q) => q.id === bottom.id.replace('Bottom', 'SideL')),
      right = state.panels.find((q) => q.id === bottom.id.replace('Bottom', 'SideR'));
    assert.equal(bottom.w, right.x + right.w - l.x);
    assert.equal(bottom.y, l.y - bottom.h);
    checks += 2;
    await p.locator('#freeImportFile').setInputFiles({
      name: 'restored.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(out)),
    });
    await p.locator('#freeSpaceTarget').selectOption(freeRegions(s)[0].id);
    await p.locator('#freeSpaceTarget').dispatchEvent('change');
    assert.equal(await p.locator('#advInnerBottomMode').inputValue(), 'under');
    checks++;
    assert.deepEqual(errors, []);
    assert.ok(
      alerts.every((x) => x.includes('تم حفظ التصميم') || x.includes('استبدال التصميم المفتوح')),
    );
    checks += 2;
  } finally {
    await context.close();
  }
}
try {
  await run(server.url + '/dist/furniture_design_studio_v1_26_0.html', false);
  let direct = true;
  const probe = await browser.newPage();
  try {
    await probe.goto(pathToFileURL(built).href);
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('Drawer groove file:// blocked locally; CI required');
    } else throw e;
  }
  await probe.close();
  if (direct) {
    await run(pathToFileURL(built).href, true);
    console.log('Drawer groove file:// adjustable 8/10mm, under mode and JSON round trip passed');
  }
  console.log('PASS', checks, 'drawer-bottom groove browser checks');
} finally {
  await browser.close();
  await server.close();
}
