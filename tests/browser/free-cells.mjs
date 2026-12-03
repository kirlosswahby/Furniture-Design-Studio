import { applyCell, confirmPlan } from './helpers.mjs';
import { customizeCell } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
const checks = [];
const check = (name, ok) => {
  assert.ok(ok, name);
  checks.push(name);
};
async function download(p, button) {
  const ev = p.waitForEvent('download');
  await p.locator(button).click();
  if (button === '#freeSave') {
    await p.locator('#freeSaveLibrary').check();
    await p.locator('#freeSaveForm button[type=submit]').click();
  }
  const stream = await (await ev).createReadStream();
  let b = [];
  for await (const x of stream) b.push(x);
  return Buffer.concat(b);
}
try {
  const p = await browser.newPage({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  const errors = [],
    messages = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    messages.push(d.message());
    d.accept();
  });
  await p.goto(server.url + '/work/test.html');
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#newBtn').click();
  await p.locator('#freeCabinet').click();
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  const confirm = async () => {
    if (!(await p.locator('#freePlan').evaluate((e) => e.open))) {
      await confirmPlan(p);
      return;
    }
    assert.ok(
      await p.locator('#freePlan').evaluate((e) => e.open),
      'preview expected: ' + messages.at(-1),
    );
    await confirmPlan(p);
  };
  check(
    'automatic independent shelves default enabled',
    await p.locator('#freeIndependent').isChecked(),
  );
  for (const k of ['shelf', 'divider']) {
    await p.locator(`[data-free-add=${k}]`).click();
    await confirm();
  }
  let s = await read(),
    shelves = s.panels.filter((p) => p.layoutKind === 'shelf');
  check('split shelves have independent sources', shelves[0].sourceId !== shelves[1].sourceId);
  const second = shelves[1].id;
  await p.locator(`[data-free-part="${shelves[0].id}"]`).click();
  await p.locator('#fpY').fill('410');
  await p.locator('#fpY').press('Tab');
  await confirm();
  s = await read();
  check(
    'editing one shelf leaves other height unchanged',
    s.panels.find((p) => p.id === second).y === 366 &&
      s.panels.find((p) => p.id === shelves[0].id).y === 410,
  );
  check(
    'independent shelves still form selectable cells',
    (await p.locator('#freeFrontPlan [data-free-space]').count()) === 4,
  );
  await p.locator('#freeFrontPlan [data-free-space]').first().click();
  await p.locator('#freeCellMode').selectOption('door');
  await p.locator('#freeCellDoors').selectOption('2');
  await applyCell(p);
  await confirm();
  s = await read();
  check('cell generates two doors', s.panels.filter((p) => p.cellId).length === 2);
  const face = s.panels.find((p) => p.cellId);
  await p.locator(`[data-free-part="${face.id}"]`).click();
  check(
    'computed door inspector is protected and selects cell',
    (await p.locator('#fpW').isDisabled()) &&
      (await p.locator('#freeCellMode').inputValue()) === 'door',
  );
  await p.locator('#freeFrontPlan [data-free-space]').last().click();
  await p.locator('#freeCellMode').selectOption('drawer');
  await customizeCell(p, 'freeCellMount');
  await p.locator('#freeCellMount').selectOption('overlay');
  await p.locator('#freeCellDrawers').fill('2');
  await applyCell(p);
  await confirm();
  s = await read();
  check(
    'drawer includes two fronts and ten box parts',
    s.panels.filter((p) => p.cellId && p.meta.orient).length === 10 &&
      s.panels.filter((p) => p.cellId && p.meta.role === 'face').length === 4,
  );
  check(
    'manufacturing table matches generated parts',
    (await p.locator('#freeCuts tr').count()) === s.panels.length,
  );
  check(
    'mixed equipment has no collisions',
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  const before = JSON.stringify(await read());
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  for (const id of ['freeHideFaces', 'freeHideBack', 'freeGhost', 'freeExplode', 'freeOpen']) {
    const canvas = await p.locator('#freeCanvas').evaluate((e) => e.toDataURL());
    await p.locator('#' + id).click();
    check(
      id + ' changes 3D canvas',
      (await p.locator('#freeCanvas').evaluate((e) => e.toDataURL())) !== canvas,
    );
    check(id + ' preserves manufacturing state', JSON.stringify(await read()) === before);
    await p.locator('#' + id).click();
  }
  await p.locator('#freeBackMode').evaluate((e) => (e.closest('details').open = true));
  await p.locator('#freeBackMode').selectOption('groove');
  await p.locator('#freeBackGroove').fill('8');
  await p.locator('#freeBackSetback').fill('10');
  await p.locator('#freeBackApply').click();
  await confirm();
  s = await read();
  check(
    'grooved back changes physical size',
    s.panels.find((p) => p.layoutKind === 'back').w === 880,
  );
  check(
    'groove frame joints are not reported collisions',
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  const csv = (await download(p, '#freeExportCsv')).toString('utf8');
  check('manufacturing CSV records back machining', csv.includes('مجرى ظهر: عرض 8 مم؛ عمق 8 مم'));
  check('CSV one row per physical part', csv.split('\r\n').length === s.panels.length + 1);
  const backup = JSON.parse((await download(p, '#freeSave')).toString('utf8'));
  check(
    'backup includes cells and back settings',
    backup.freeDesignerVersion ===
      (hasRefinements(backup) ? 18 : hasDesignOptions(backup) ? 17 : 16) &&
      backup.item.state.layout.version === 8 &&
      backup.item.state.layout.cells.length === 2 &&
      backup.item.state.backConfig.mode === 'groove',
  );
  await p.locator('#freeImportFile').setInputFiles({
    name: 'cells.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  assert.deepEqual(await read(), backup.item.state);
  check('JSON exact round trip', true);
  await p.reload();
  await p.locator('#newBtn').click();
  check('no unhandled JavaScript errors', errors.length === 0);
  await p.locator('#freeImportFile').setInputFiles({
    name: 'cells.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  await p.locator('#freeFrontPlan [data-free-space]').first().click();
  await p.locator('#freeCellMode').selectOption('open');
  await applyCell(p);
  await confirm();
  check('open cell removes equipment only', (await read()).layout.cells.length === 1);
  await p.locator('#freeUndo').click();
  assert.deepEqual(await read(), backup.item.state);
  check('undo restores cell config and all physical cuts', true);
  await p.locator('#freeGhost').click();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#freeOpen').click();
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
  });
  await mkdir(path.join(root, 'work'), { recursive: true });
  await p.screenshot({ path: path.join(root, 'work/free-cells.png'), fullPage: true });
  await writeFile(
    path.join(root, 'work/free-cells-results.json'),
    JSON.stringify({ checks: checks.length, passed: checks }, null, 2),
  );
  console.log('PASS', checks.length, 'free cell browser checks');
} finally {
  await browser.close();
  await server.close();
}
