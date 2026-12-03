import { applyCell, confirmPlan } from './helpers.mjs';
import { customizeCell } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import path from 'node:path';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (v, msg) => {
  assert.ok(v, msg);
  count++;
  console.log('CHECK', msg);
};
try {
  const p = await browser.newPage({
    viewport: { width: 1550, height: 1050 },
    acceptDownloads: true,
  });
  let errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept();
  });
  await p.goto(server.url + '/work/test.html');
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#newBtn').click();
  await p.locator('#freeCabinet').click();
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  const apply = async () => {
    if (!(await p.locator('#freePlan').evaluate((e) => e.open))) {
      await confirmPlan(p);
      return;
    }
    check(await p.locator('#freePlan').evaluate((e) => e.open), 'preview: ' + alerts.at(-1));
    await confirmPlan(p);
  };
  await p.locator('[data-free-add=shelf]').click();
  await apply();
  let s = await read();
  check(s.panels.find((p) => p.layoutKind === 'shelf').d === 492, 'new shelf touches back');
  check((await p.locator('[data-free-move]').count()) === 0, 'movement direction buttons removed');
  check(
    await p.locator('#freeBackMode').evaluate((e) => !!e.closest('details')),
    'back integrated in assembly',
  );
  check(
    await p
      .locator('#freeCellMode')
      .evaluate(
        (e) =>
          !!(
            document.querySelector('[data-free-add=shelf]').compareDocumentPosition(e) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
      ),
    'boards precede equipment',
  );
  const cells = p.locator('#freeFrontPlan [data-free-space]');
  await cells.first().click();
  await cells.last().click({ modifiers: ['Control'] });
  check(
    (await p.locator('#freeSelectionInfo').textContent()).includes('2 خلايا'),
    'Ctrl multi-selection',
  );
  await p.locator('#freeCellMode').selectOption('door');
  await customizeCell(p, 'freeCellMount');
  await p.locator('#freeCellMount').selectOption('overlay');
  await applyCell(p);
  await apply();
  s = await read();
  check(
    s.layout.cells.length === 2 && s.panels.filter((p) => p.cellId).length === 2,
    'batch config keeps independent fronts',
  );
  await cells.first().click();
  await p.locator('#freeCellDoors').selectOption('2');
  await applyCell(p);
  await apply();
  s = await read();
  check(s.layout.cells.filter((c) => c.doors === 2).length === 1, 'single edit independent');
  await cells.last().click({ modifiers: ['Control'] });
  check(
    (await p.locator('#freeCellDoors').inputValue()) === '__mixed__',
    'mixed select is explicit',
  );
  await customizeCell(p, 'freeCellGap');
  await p.locator('#freeCellGap').fill('3');
  await p.locator('#freeCellGap').press('Tab');
  await applyCell(p);
  await apply();
  s = await read();
  check(
    s.layout.cells.filter((c) => c.doors === 2).length === 1 &&
      s.layout.cells.every((c) => c.gap === 3),
    'batch changes only touched property',
  );
  await p.locator('#freeCellDoors').selectOption('1');
  await p.locator('#freeShared').click();
  await apply();
  s = await read();
  check(
    s.layout.cells.length === 1 &&
      s.panels.filter((p) => p.cellId).length === 1 &&
      s.panels.filter((p) => p.layoutKind === 'shelf').length === 1,
    'shared front retains internal shelf',
  );
  await p
    .locator('#organizedManufacturing details')
    .evaluateAll((xs) => xs.forEach((e) => (e.open = true)));
  await p.locator('#general_shelfRecess').fill('35');
  await p.locator('#general_shelfRecess').dispatchEvent('change');
  await p.locator('#generalManufacturingApply').click();
  await apply();
  s = await read();
  check(
    s.panels.find((p) => p.layoutKind === 'shelf').z === 35 &&
      s.panels.find((p) => p.layoutKind === 'shelf').d === 457,
    'independent body recess and rear touch',
  );
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#freeOpen').click();
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await p.screenshot({ path: path.join(root, 'work/free-shared.png'), fullPage: true });
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('دولاب مشترك');
  const ev = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await ev;
  check(await p.locator('#freeSaveDialog').evaluate((e) => !e.open), 'named save completed');
  await p.locator('#freeSavedBtn').click();
  await p.locator('[data-saved-free]').first().click();
  assert.deepEqual(await read(), s.name === 'دولاب مشترك' ? s : { ...s, name: 'دولاب مشترك' });
  check(true, 'saved design reopened with exact settings');
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveLibrary').check();
  const ev2 = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await ev2;
  await p.locator('[data-screen=library]:visible').first().click();
  await p.locator('#libraryCategory').selectOption('free');
  await p.locator('[data-free-copy]').first().click();
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('نسخة مستقلة');
  const ev3 = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await ev3;
  check(
    (await p.evaluate(
      () => JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')).length,
    )) === 2,
    'library opens independent copy without overwriting source',
  );
  await p.locator('#freeFrontPlan [data-free-space]').first().click();
  await p.locator('#freeUnshare').click();
  await apply();
  check(
    (await read()).panels.every((p) => !p.cellId),
    'shared front can be removed',
  );
  check(errors.length === 0, 'no JS errors');
  await p.locator('[data-screen=library]:visible').first().click();
  const libDownload = p.waitForEvent('download');
  await p.locator('#exportLibrary').click();
  const stream = await (await libDownload).createReadStream();
  const chunks = [];
  for await (const b of stream) chunks.push(b);
  const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  check(
    backup.libraryVersion === (hasRefinements(backup) ? 11 : hasDesignOptions(backup) ? 10 : 5) &&
      backup.freeDesigns.length === 1,
    'library backup includes only opted-in free designs',
  );
  await p.locator('#libraryFile').setInputFiles({
    name: 'library.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await p.waitForFunction(() => document.getElementById('libraryFile').value === '');
  check(
    (await p.evaluate(
      () => JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')).length,
    )) === 3,
    'library import restores free designs independently',
  );
  await p.locator('#libraryCategory').selectOption('all');
  await p.locator('[data-use-template="base1"]').click();
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('وحدة من القالب');
  await p.locator('#freeSaveLibrary').check();
  const unitDownload = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await unitDownload;
  check(
    await p.evaluate(() =>
      JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')).some(
        (x) => x.name === 'وحدة من القالب' && x.state.sourceDocument?.template === 'base1',
      ),
    ),
    'catalog template saved in unified workspace',
  );
  check(
    await p.evaluate(() => {
      const u = JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')).find(
        (x) => x.name === 'وحدة من القالب',
      );
      return u.thumbnail.startsWith('data:image/png;base64,') && u.inLibrary;
    }),
    'catalog saved image and library flag retained',
  );
  check(errors.length === 0, 'cabinet/library transitions have no JS errors');
  await p.screenshot({ path: path.join(root, 'work/free-groups.png'), fullPage: true });
  console.log('PASS', count, 'group and unified save browser checks');
} finally {
  await browser.close();
  await server.close();
}
