import { applyCell, confirmPlan } from './helpers.mjs';
import { chooseWood } from './helpers.mjs';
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
const check = (x, m) => {
  assert.ok(x, m);
  count++;
};
try {
  const p = await browser.newPage({
    viewport: { width: 1550, height: 1080 },
    acceptDownloads: true,
  });
  const errors = [],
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
  await p.locator('#freeFrontPlan [data-free-space]').first().click();
  await p.locator('#freeCellMode').selectOption('door');
  await customizeCell(p, 'freeCellMount');
  await p.locator('#freeCellMount').selectOption('full-overlay');
  await applyCell(p);
  await apply();
  const original = (await read()).panels.find((p) => p.cellId);
  await p.locator('#freeShelfCount').fill('2');
  await p.locator('#customShelfAddition').check();
  await p.locator('#freeCellShelfRecess').fill('30');
  await p.locator('#freeAddShelves').evaluate((e) => {
    const d = e.closest('.card').querySelector(':scope > details');
    if (d) d.open = true;
  });
  await p.locator('#freeAddShelves').click();
  await apply();
  check(
    (await p.locator('#freeFrontPlan [data-free-space]').count()) === 3,
    'three inner cells under outer door',
  );
  assert.deepEqual(
    (await read()).panels.find((p) => p.cellId),
    original,
  );
  check(true, 'outside front identity and dimensions unchanged');
  await p.locator('#freeFrontPlan [data-free-space]').nth(1).click();
  await p.locator('[data-free-add=divider]').click();
  await apply();
  check(
    (await p.locator('#freeFrontPlan [data-free-space]').count()) === 4,
    'one child subdivided independently',
  );
  await p.locator('#freeFrontPlan [data-free-space]').last().click();
  await p.locator('#freeShelfCount').fill('1');
  await p.locator('#customShelfAddition').check();
  await p.locator('#freeCellShelfRecess').fill('45');
  await p.locator('#freeAddShelves').evaluate((e) => {
    const d = e.closest('.card').querySelector(':scope > details');
    if (d) d.open = true;
  });
  await p.locator('#freeAddShelves').click();
  await apply();
  assert.deepEqual(
    (await read()).panels.find((p) => p.cellId),
    original,
  );
  check(true, 'further subdivision retains original door');
  check(
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
    'nested geometry collision-free',
  );
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#freeOpen').click();
  await p.locator('#freeGhost').click();
  await p.locator('#freeRear').click();
  const pixels = await p.locator('#freeCanvas').evaluate((e) => e.toDataURL());
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('دولاب متعدد التقسيمات');
  await p.locator('#freeSaveLibrary').check();
  const ev = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  const stream = await (await ev).createReadStream(),
    chunks = [];
  for await (const c of stream) chunks.push(c);
  const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  check(
    backup.freeDesignerVersion ===
      (hasRefinements(backup) ? 18 : hasDesignOptions(backup) ? 17 : 12) &&
      backup.item.state.layout.version === 8,
    'region backup versioned',
  );
  check(backup.item.thumbnail.startsWith('data:image/png;base64,'), 'saved front thumbnail PNG');
  check(
    (await p.locator('#freeCanvas').evaluate((e) => e.toDataURL())) === pixels,
    'snapshot does not change active camera/open/ghost/selection',
  );
  await p.locator('#freeSavedBtn').click();
  await p.locator('#savedItems img.design-thumbnail').first().scrollIntoViewIfNeeded();
  await p
    .locator('#savedItems img.design-thumbnail')
    .first()
    .evaluate((image) => image.decode());
  check(
    await p
      .locator('#savedItems img.design-thumbnail')
      .first()
      .evaluate((e) => e.complete && e.naturalWidth > 0),
    'saved card loads embedded image',
  );
  await p.locator('[data-saved-free]').first().click();
  assert.deepEqual(await read(), backup.item.state);
  check(true, 'nested design restored exactly');
  await p.locator('[data-screen=library]:visible').first().click();
  await p.locator('#libraryCategory').selectOption('free');
  check(
    (await p.locator('#libraryItems img.design-thumbnail').count()) === 1,
    'library uses captured front image',
  );
  await p.screenshot({ path: path.join(root, 'work/nested-library.png'), fullPage: true });
  await p.locator('[data-free-open]').first().click();
  await p.locator('#freeIso').click();
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await p.screenshot({ path: path.join(root, 'work/nested-design.png'), fullPage: true });
  await p.locator('#freeCabinet').click();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  for (const id of ['freeOpen', 'freeGhost', 'freeHideBack', 'freeHideFaces', 'freeExplode'])
    if (await p.locator('#' + id).evaluate((e) => e.classList.contains('active')))
      await p.locator('#' + id).click();
  await p.locator('#freeFront').click();
  const details = p
    .locator('details')
    .filter({ has: p.locator('#freeBackMode') })
    .last();
  if (!(await details.evaluate((e) => e.open))) await details.locator('summary').click();
  await p.locator('#freeBackMode').selectOption('groove');
  await p.locator('#freeBackApply').click();
  await apply();
  // Grain intentionally varies across neighbouring pixels; use a solid finish to test coplanar shading.
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#appearanceOpen').click();
  // Physical material group selected by the shared catalogue helper.
  await chooseWood(p, 'body', 'MAT-0004');
  const samples = await p.locator('#freeCanvas').evaluate((c) => {
    const r = c.getBoundingClientRect(),
      dpr = c.width / r.width,
      scale = Math.min(r.width * 0.74, r.height * 0.68) / 900,
      ctx = c.getContext('2d');
    return [4, 10, 14].map((x) => [
      ...ctx.getImageData(
        Math.round((r.width / 2 + (x - 450) * scale) * dpr),
        Math.round((r.height / 2) * dpr),
        1,
        1,
      ).data,
    ]);
  });
  assert.deepEqual(samples[0], samples[1]);
  assert.deepEqual(samples[1], samples[2]);
  check(true, 'front frame has no seam line or shade change at fake cut');
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await p.screenshot({ path: path.join(root, 'work/clean-groove.png'), fullPage: true });
  check(errors.length === 0, 'no JS errors');
  console.log('PASS', count, 'nested design and thumbnail browser checks');
} finally {
  await browser.close();
  await server.close();
}
