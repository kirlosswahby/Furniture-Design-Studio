import { applyCell, confirmPlan } from './helpers.mjs';
import { customizeCell } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import {
  createFreeCabinet,
  configureBack,
  configureCell,
  addSpaceBoards,
  freeSpaces,
  setAssemblyClearances,
} from '../../src/engine/free-layout.js';
import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import path from 'node:path';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let n = 0;
const check = (v, msg) => {
  assert.ok(v, msg);
  n++;
};
try {
  const p = await browser.newPage({
      viewport: { width: 1550, height: 1080 },
      acceptDownloads: true,
    }),
    errors = [],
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
    check(await p.locator('#freePlan').evaluate((e) => e.open), 'preview ' + alerts.at(-1));
    await confirmPlan(p);
  };
  check(await p.locator('#freeViewUndo').isDisabled(), 'nearby undo starts disabled');
  await p.locator('#freeFrontPlan [data-free-space]').first().click();
  await p.locator('#freeCellMode').selectOption('door');
  await customizeCell(p, 'freeCellMount');
  await p.locator('#freeCellMount').selectOption('full-overlay');
  await p.locator('#freeCellHandle').selectOption('knob');
  await applyCell(p);
  await apply();
  let s = await read(),
    f = s.panels.find((p) => p.cellId);
  check(
    f.w === 896 && f.h === 746 && f.x === 2 && f.y === 2,
    'full overlay outer perimeter 2 mm each edge',
  );
  check(f.meta.hardware.handle === 'knob', 'hardware setting reaches calculated owner metadata');
  await p.locator('#freeViewUndo').click();
  check(
    (await read()).panels.every((p) => !p.cellId),
    'nearby undo restores geometry',
  );
  await p.locator('#freeViewRedo').click();
  assert.deepEqual(await read(), s);
  check(true, 'nearby redo restores front and hardware settings');
  const data = JSON.stringify(await read());
  let pixels = await p.locator('#freeCanvas').evaluate((e) => e.toDataURL());
  await p.locator('#freeHardware').click();
  check(
    (await p.locator('#freeCanvas').evaluate((e) => e.toDataURL())) !== pixels,
    'hardware toggle changes rendered pixels',
  );
  check(JSON.stringify(await read()) === data, 'hardware toggle preserves manufacturing document');
  await p.locator('#freeHardware').click();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#freeOpen').click();
  check(
    JSON.stringify(await read()) === data,
    'opening door with attached accessories preserves parts',
  );
  await customizeCell(p, 'freeCellGap');
  await p.locator('#freeCellGap').fill('3');
  await p.locator('#freeCellGap').press('Tab');
  await p.locator('#freeCellDoors').selectOption('2');
  await applyCell(p);
  await apply();
  const pair = (await read()).panels
    .filter((p) => p.meta?.role === 'face')
    .sort((a, b) => a.x - b.x);
  check(
    pair[1].x - pair[0].x - pair[0].w === 2,
    'perimeter edit preserves independent untouched internal gap',
  );
  await p.locator('#freeViewUndo').click();
  await p.locator('#freeBackMode').evaluate((e) => (e.closest('details').open = true));
  await p.locator('#freeBackMode').selectOption('groove');
  await p.locator('#freeBackApply').click();
  await apply();
  s = await read();
  check(
    s.panels.find((p) => p.layoutKind === 'back').w === 880 &&
      s.panels.find((p) => p.layoutKind === 'back').h === 730,
    'back penetrates both horizontal and vertical frame members',
  );
  await p.locator('#freeHideBack').click();
  await p.locator('#freeRear').click();
  pixels = await p.locator('#freeCanvas').evaluate((e) => e.toDataURL());
  check(pixels.length > 10000, 'rear groove inspection renders');
  await p.locator('#freeIso').click();
  await p.locator('#freeHideBack').click();
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('اختبار أوفرلاي وإكسسوارات');
  const ev = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  const stream = await (await ev).createReadStream(),
    chunks = [];
  for await (const b of stream) chunks.push(b);
  const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  check(
    backup.freeDesignerVersion ===
      (hasRefinements(backup) ? 18 : hasDesignOptions(backup) ? 17 : 12) &&
      backup.item.state.layout.version === 8,
    'new clearance contract versioned',
  );
  await p.locator('#freeImportFile').setInputFiles({
    name: 'hardware.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  assert.deepEqual(await read(), backup.item.state);
  check(true, 'overlay gap and hardware settings round trip');
  let photo = setAssemblyClearances(
    configureBack(addSpaceBoards(createFreeCabinet(), null, 'divider', 1), {
      mode: 'groove',
      groove: 8,
      setback: 16,
    }),
    0,
  );
  const cells = freeSpaces(photo);
  photo = configureCell(photo, cells[0].id, {
    mode: 'door',
    mount: 'full-overlay',
    gap: 2,
    betweenGap: 2,
    clearanceVersion: 2,
    hinge: 'left',
    handle: 'bar',
    handleSize: 128,
  });
  photo = configureCell(photo, cells[1].id, {
    mode: 'drawer',
    drawers: 2,
    mount: 'full-overlay',
    gap: 2,
    betweenGap: 2,
    clearanceVersion: 2,
    handle: 'bar',
    handleSize: 128,
  });
  await p.locator('#freeImportFile').setInputFiles({
    name: 'scene.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 7, state: photo })),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  await p.setViewportSize({ width: 390, height: 844 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'toolbar mobile layout has no overflow',
  );
  await p.setViewportSize({ width: 1550, height: 1080 });
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await p.screenshot({ path: path.join(root, 'work/free-hardware.png'), fullPage: true });
  check(errors.length === 0, 'no unhandled JS errors');
  console.log('PASS', n, 'hardware, clearance and toolbar browser checks');
} finally {
  await browser.close();
  await server.close();
}
