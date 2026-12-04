import { applyCell, confirmPlan } from './helpers.mjs';
import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { comparePlans } from '../../src/engine/nesting-packer.js';
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (x, m) => {
  assert.ok(x, m);
  count++;
};
async function trackRepeatWorker(page) {
  await page.addInitScript(() => {
    const Original = window.Worker;
    window.Worker = class extends Original {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', ({ data }) => {
          if (data.type === 'done') window.repeatWorkerResult = data;
        });
      }
    };
  });
}
async function flow(p, diagnostic = false) {
  const answers = ['1', 'Nesting drawers'];
  p.on('dialog', (d) =>
    d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined),
  );
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Nesting offline');
  await p.locator('#createProject').click();
  if (diagnostic)
    await p.evaluate(() => {
      __fdsTest.loadTemplate('drawer3', true);
      __fdsTest.show('editor');
    });
  else {
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#newBtn').click();
    await p
      .locator('#free details[data-section]')
      .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
    await chooseTemplate(p, 'drawer3');
    await confirmPlan(p);
  }
  await p.locator(diagnostic ? '#addProjectUnitBtn' : '#workspaceProject').click();
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
}
const complete = async (p) => {
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
};
try {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1100 } }),
    p = await context.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(server.url + '/work/test.html');
  await flow(p, true);
  await context.setOffline(true);
  await p.locator('#nestQuality').selectOption('advanced');
  await p.locator('#nestSeconds').fill('5');
  await p.evaluate(() => {
    globalThis.nestTicks = 0;
    globalThis.nestPulse = setInterval(() => nestTicks++, 10);
  });
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() =>
    document.getElementById('nestProgress').textContent.includes('أفضل حل حالي'),
  );
  await p.locator('#nestCancel').click();
  await complete(p);
  check(
    (await p.locator('#nestProgress').textContent()).includes('توقف البحث'),
    'cancel keeps validated best',
  );
  check(
    await p.evaluate(() => nestTicks > 0),
    'main thread remains responsive during worker search',
  );
  let order = await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]);
  validateSheetPlan(order.layouts, order.parts, order.settings);
  count++;
  const before = structuredClone(order);
  await p.locator('#nestQuality').selectOption('fast');
  await p.locator('#optimizeSheets').click();
  await complete(p);
  order = await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]);
  check(
    comparePlans(order.layouts, before.layouts, order.settings) <= 0,
    'fast rerun never replaces better incumbent',
  );
  // A response calculated from old settings must not overwrite a manufacturing order.
  const saved = JSON.stringify(order.layouts);
  await p.locator('#nestQuality').selectOption('advanced');
  await p.locator('#optimizeSheets').click();
  await p.locator('#sheetKerf').fill('4');
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  check(
    (await p.locator('#nestProgress').textContent()).includes('تغيّرت'),
    'stale settings rejected',
  );
  check(
    JSON.stringify(await p.evaluate(() => __fdsTest.readProjects()[0].orders[0].layouts)) === saved,
    'stale result preserves stored plan',
  );
  await p.locator('#sheetKerf').fill('3');
  await p.locator('#nestQuality').selectOption('fast');
  await p.locator('#nestingControls details').evaluate((e) => (e.open = true));
  const stockRows = p.locator('#stockRows tr');
  for (let i = 0; i < (await stockRows.count()); i++)
    for (const [key, value] of Object.entries({
      id: 'Main' + i,
      L: '2440',
      W: '1220',
      quantity: '0',
      cost: '12',
    }))
      await stockRows.nth(i).locator(`[data-stock="${key}"]`).fill(value);
  await p.locator('#nestObjective').selectOption('cost');
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  check(
    (await p.locator('#nestProgress').textContent()).includes('لم نجد'),
    'exhausted stock reports failure',
  );
  check(
    JSON.stringify(await p.evaluate(() => __fdsTest.readProjects()[0].orders[0].layouts)) === saved,
    'infeasible job keeps old plan',
  );
  for (const row of await stockRows.all()) await row.locator('[data-stock=quantity]').fill('20');
  await p.locator('#optimizeSheets').click();
  await complete(p);
  order = await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]);
  validateSheetPlan(order.layouts, order.parts, order.settings);
  count++;
  check(
    order.settings.stock[0].quantity === 20 &&
      order.layouts.every((s) => s.stockId.startsWith('Main')),
    'inventory and layout saved together',
  );
  await context.setOffline(false);
  await p.reload();
  await p.locator('#factoryBtn').click();
  check(
    (await p.locator('[data-stock=quantity]').first().inputValue()) === '20',
    'stock settings restored on reopen',
  );
  await p.locator('#nestingControls details').evaluate((e) => (e.open = true));
  await p.locator('#nestingControls').evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await p.screenshot({
    path: fileURLToPath(new URL('../../work/nesting-current.jpg', import.meta.url)),
    fullPage: false,
    quality: 70,
  });
  check(errors.length === 0, 'no unhandled worker or browser errors');
  await context.close();
  // Exercise the production bundle, including its Blob Worker, with all networking disabled.
  const prod = await browser.newContext({ viewport: { width: 1500, height: 1100 } }),
    release = await prod.newPage(),
    requests = [];
  release.on('request', (r) => requests.push(r.url()));
  await trackRepeatWorker(release);
  await release.goto(server.url + '/dist/furniture_design_studio_v1_25_1.html');
  await prod.setOffline(true);
  await flow(release);
  await release.locator('#nestQuality').selectOption('advanced');
  await release.locator('#optimizeSheets').click();
  await complete(release);
  check(
    await release.evaluate(() => repeatWorkerResult.repeatAttempts > 0),
    'production offline worker evaluates repeat grids',
  );
  check(
    (await release.locator('#nestAudit').textContent()).includes('Guillotine'),
    'production offline worker produces validated cuts',
  );
  check(
    requests.filter((u) => /^https?:/.test(u)).length === 1 &&
      requests.every((u) => u.startsWith('blob:') || u === requests[0]),
    'production worker uses only its embedded Blob: ' + JSON.stringify(requests),
  );
  await prod.close();
  // Actual file launch is a mandatory gate on official Linux and Windows CI.
  const file = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  await trackRepeatWorker(file);
  try {
    await file.goto(
      new URL('../../dist/furniture_design_studio_v1_25_1.html', import.meta.url).href,
    );
    await flow(file);
    await file.locator('#nestQuality').selectOption('advanced');
    await file.locator('#optimizeSheets').click();
    await complete(file);
    check(
      await file.evaluate(() => repeatWorkerResult.repeatAttempts > 0),
      'file worker evaluates repeat grids',
    );
    count++;
    console.log('nesting file:// Worker passed');
  } catch (e) {
    if (
      !String(e.message).includes('ERR_BLOCKED_BY_ADMINISTRATOR') ||
      process.env.FDS_REQUIRE_FILE_LAUNCH === '1'
    )
      throw e;
    console.log('nesting file:// blocked by managed policy; CI gate required');
  }
  await file.close();
  console.log('PASS', count, 'nesting browser checks');
} finally {
  await browser.close();
  await server.close();
}
