import assert from 'node:assert/strict';
import path from 'node:path';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { freeRegions } from '../../src/engine/free-layout.js';
import { validateSheetPlan } from '../../src/engine/nesting.js';
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (x, m) => {
  assert.ok(x, m);
  count++;
};
try {
  const ctx = await browser.newContext({
      viewport: { width: 1550, height: 1100 },
      acceptDownloads: true,
    }),
    p = await ctx.newPage(),
    errors = [],
    answers = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) =>
    d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined),
  );
  const read = () => p.evaluate(() => __fdsTest.read().freeState),
    expand = () =>
      p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.goto(server.url + '/work/test.html');
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Synthetic sliding');
  await p.locator('#createProject').click();
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#newBtn').click();
  await expand();
  await p.locator('#workspaceCatalog').selectOption('studyDeskDrawBoth');
  await p.locator('#workspaceLoadTemplate').click();
  await p.locator('#freePlanConfirm').click();
  let s = await read();
  const rail = s.panels.find((p) => p.templateId === 'deskRearRail');
  await p.locator(`[data-free-part="${rail.id}"]`).click();
  await expand();
  await p.locator('#fpH').fill(String(rail.h + 40));
  await p.locator('#fpH').dispatchEvent('change');
  await p.locator('#freePlanConfirm').click();
  s = await read();
  const changed = s.panels.find((p) => p.id === rail.id);
  check(
    changed.h === rail.h + 40 && changed.y + changed.h === rail.y + rail.h,
    'rear rail grows downwards from fixed top',
  );
  assert.deepEqual(changed.edges, rail.edges);
  count++;
  await p.locator('#workspaceCatalog').selectOption('baseShelves2');
  await p.locator('#workspaceLoadTemplate').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  const region = freeRegions(s)[0],
    shelf = s.panels.find((p) => p.id === 'TP_shelf_b0t0c0_0'),
    before = structuredClone(s);
  await p.locator('#contextCellChoice').selectOption(region.id);
  await p.locator('#freeCellMode').selectOption('sliding');
  check(await p.locator('#slidingSettings').isVisible(), 'sliding controls shown');
  check(await p.locator('#freeCellHinge').isHidden(), 'hinge control hidden');
  await p.locator('#freeCellApply').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  check(s.panels.filter((p) => p.meta?.sliding).length === 2, 'two sliding panels generated');
  check(!s.panels.some((p) => region.sourceFaces.includes(p.id)), 'source hinged face replaced');
  let q = s.panels.find((p) => p.id === shelf.id);
  check(q.z === 82 && q.z + q.d === shelf.z + shelf.d, 'shelf shortened from front only');
  await p.locator(`[data-free-part="${shelf.id}"]`).click();
  await expand();
  check(
    Number(await p.locator('#fpD').inputValue()) === q.d,
    'piece inspector shows actual recessed shelf depth',
  );
  assert.deepEqual(q.edges, shelf.edges);
  count++;
  for (const b of before.panels.filter((p) =>
    ['rail', 'bottom', 'sideL', 'sideR'].includes(p.layoutKind),
  ))
    assert.deepEqual(
      s.panels.find((p) => p.id === b.id),
      b,
    );
  count++;
  await p.locator('#trackDepth').fill('100');
  await p.locator('#trackDepth').dispatchEvent('change');
  await p.locator('#freeCellApply').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  check(
    s.panels.find((p) => p.id === shelf.id).z === 102,
    'new reservation replaces old depth rather than accumulating',
  );
  await p.locator('#slidingCount').fill('3');
  await p.locator('#slidingCount').dispatchEvent('change');
  await p.locator('#freeCellApply').click();
  await p.locator('#freePlanConfirm').click();
  check((await read()).panels.filter((p) => p.meta?.sliding).length === 3, 'editable panel count');
  await p.locator('#openMaterialCatalog').click();
  await p.locator('#catalogAccessoryTab').click();
  await p.locator('#catalogAdd').click();
  await p.locator('#catalogKind').selectOption('sliding');
  await p.locator('#catalogName').fill('Synthetic sliding kit');
  await p.locator('#catalogLength').fill('');
  await p.locator('#catalogPrice').fill('20');
  await p.locator('#catalogForm button[type=submit]').click();
  await p.locator('[data-catalog-home]').click();
  await p.locator('#newBtn').click();
  await expand();
  await p.locator('#contextCellChoice').selectOption(region.id);
  await p.locator('#slidingReference').selectOption('ACC-0005');
  await p.locator('#freeCellApply').click();
  await p.locator('#freePlanConfirm').click();
  check(
    (await read()).layout.cells.find((c) => c.mode === 'sliding').slidingRef.code === 'ACC-0005',
    'catalog kit reference saved',
  );
  await p.locator('#workshopOpen').click();
  check(
    (await p.locator('#workshopSummary').textContent()).startsWith('0 أخطاء'),
    'sliding review has no errors',
  );
  await p.locator('[data-workshop-tab=drawings]').click();
  await p.locator('#workshopClose').click();
  await p
    .locator('#free')
    .screenshot({ path: path.join(root, 'docs/sliding-v1.15.0.jpg'), quality: 75 });
  answers.push('1', 'Synthetic sliding unit');
  await p.locator('#workspaceProject').click();
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  const order = await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]);
  validateSheetPlan(order.layouts, order.parts, order.settings);
  count++;
  check(
    order.accessories.find((a) => a.code === 'ACC-0005').total === 20,
    'kit captured once with price',
  );
  check(
    order.parts.filter((p) => p.id.includes('_sliding_')).length === 3,
    'all sliding fronts in manufacturing',
  );
  await p.setViewportSize({ width: 420, height: 900 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'narrow layout has no overflow',
  );
  check(errors.length === 0, 'no JavaScript errors: ' + errors.join(';'));
  console.log('PASS', count, 'sliding and anchored resize browser checks');
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}
