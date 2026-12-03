import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { freeSpaces } from '../../src/engine/free-layout.js';
import { displayScene } from '../../src/rendering/free-scene.js';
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
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  await context.addInitScript(() => {
    window.print = () => {};
  });
  const p = await context.newPage(),
    errors = [],
    alerts = [],
    answers = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    alerts.push(d.message());
    return d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined);
  });
  const read = () => p.evaluate(() => __fdsTest.read().freeState),
    expand = () =>
      p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.goto(server.url + '/work/test.html');
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Workshop integration');
  await p.locator('#createProject').click();
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#newBtn').click();
  await expand();
  await chooseTemplate(p, 'studyDeskDrawBoth');
  await p.locator('#freePlanConfirm').click();
  let s = await read();
  const areas = freeSpaces(s),
    left = areas.find((a) => a.deskSide === 'left'),
    right = areas.find((a) => a.deskSide === 'right'),
    seat = areas.find((a) => a.seating),
    originalRight = s.panels.filter((p) => p.id.startsWith('TP_deskPedR'));
  check(
    (await p.locator('#contextCellChoice option').count()) === 4,
    'desk has two banks and one seating choice',
  );
  await p.locator('#contextCellChoice').selectOption(left.id);
  check(
    (await p.locator('#freeCellDrawers').inputValue()) === '3',
    'desk cell displays actual drawer count',
  );
  check(await p.locator('#drawerPlanner').isVisible(), 'automatic height planner is available');
  await p.locator('#deskCellWidth').fill('420');
  await p.locator('#deskCellWidth').dispatchEvent('change');
  await p.locator('#freeCellDrawers').fill('2');
  await p.locator('#freeCellDrawers').dispatchEvent('change');
  await p.locator('[data-drawer-auto="0"]').uncheck();
  await p.locator('[data-drawer-height="0"]').fill('200');
  check(
    (await p.locator('#drawerBalance').textContent()).includes('427.00'),
    'system calculates remaining drawer height after gaps',
  );
  await p.locator('#freeCellApply').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  assert.deepEqual(
    s.panels.filter((p) => p.id.startsWith('TP_deskPedR')),
    originalRight,
  );
  count++;
  check(
    s.panels
      .filter((p) => p.id.startsWith('TP_deskPedLDrawerFace'))
      .map((p) => p.h)
      .join(',') === '200,427',
    'left bank uses fixed and automatic heights',
  );
  check(freeSpaces(s).find((a) => a.seating).w === 700, 'independent bank width updates seating');
  await p.locator('#freeCellDepth').fill('450');
  await p.locator('#freeCellDepth').dispatchEvent('change');
  await p.locator('#freeCellApply').click();
  await p.locator('#freePlanConfirm').click();
  await p.locator('#contextCellChoice').selectOption(right.id);
  check(
    (await p.locator('#freeCellDrawers').inputValue()) === '3' &&
      (await p.locator('#freeCellDepth').inputValue()) === '0',
    'right bank retains independent settings',
  );
  await p.locator('#contextCellChoice').selectOption(seat.id);
  check(
    await p.locator('#freeCellApply').isDisabled(),
    'seating cannot accidentally become drawers',
  );
  await p.locator('#openMaterialCatalog').click();
  await p.locator('#catalogAccessoryTab').click();
  async function add(kind, name, profile, price) {
    await p.locator('#catalogAdd').click();
    await p.locator('#catalogKind').selectOption(kind);
    await p.locator('#catalogName').fill(name);
    await p.locator('#catalogPrice').fill(String(price));
    if (profile) {
      await p.locator('#catalogMountingPanel').evaluate((d) => (d.open = true));
      await p.locator('#catalogHasSpec').check();
      await p.locator('#catalogSpecReference').fill('Synthetic browser fixture');
      for (const [k, v] of Object.entries(profile))
        await p.locator('#catalogSpec_' + k).fill(String(v));
    }
    await p.locator('#catalogForm button[type=submit]').click();
    check(
      !(await p.locator('#catalogDialog').evaluate((d) => d.open)),
      'catalogue profile saved: ' + name + ' ' + alerts.at(-1),
    );
  }
  await add('slide', 'Synthetic slide profile', { sideClearance: 10, rearClearance: 40 }, 100);
  await add(
    'hinge',
    'Synthetic hinge profile',
    { cupDiameter: 35, cupDepth: 12, cupCenterFromEdge: 37, hingeEndOffset: 100 },
    20,
  );
  await add('bar', 'Synthetic bar profile', { holePitch: 64, holeDiameter: 5, holeDepth: 18 }, 11);
  await add('other', 'Synthetic connector', null, 2);
  await p.locator('[data-catalog-home]').click();
  await p.locator('#newBtn').click();
  await expand();
  await p.locator('#assemblyAccessories').evaluate((el) => (el.open = true));
  await p.locator('#accessoryGroup_slide').selectOption('ACC-0005');
  await p.locator('#assemblyAccessories').evaluate((el) => (el.open = true));
  await p.locator('#accessoryGroup_bar').selectOption('ACC-0007');
  await p.locator('#applyAssemblyMaterials').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  check(
    s.sourceDocument.model.slideClearance === 10 &&
      s.sourceDocument.model.drawerRearClearance === 40,
    'chosen slide specs change actual box construction',
  );
  const top = s.panels.find((p) => p.templateId === 'deskTop');
  await p.locator(`[data-free-part="${top.id}"]`).click();
  await expand();
  await p.locator('#jointType').selectOption('dowel');
  await p.locator('#jointPartner').selectOption('TP_deskLeft');
  await p.locator('#jointAccessory').selectOption('ACC-0008');
  await p.locator('#jointQuantity').fill('4');
  await p.locator('#jointNote').fill('Synthetic fixture joint');
  await p.locator('#manualHoleAdd').click();
  const beforeMachining = await read();
  await p.locator('#pieceMachiningApply').click();
  check(
    (await p.locator('#machiningStatus').textContent()).includes('غير صالحة'),
    'blank drill coordinates cannot silently become zero',
  );
  assert.deepEqual(await read(), beforeMachining);
  count++;
  for (const [key, v] of Object.entries({ u: 100, v: 100, diameter: 5, depth: 19 }))
    await p.locator('[data-hole="' + key + '"]').fill(String(v));
  await p.locator('#pieceMachiningApply').click();
  check(
    (await p.locator('#machiningStatus').textContent()).includes('سمك'),
    'drilling deeper than the panel is rejected',
  );
  assert.deepEqual(await read(), beforeMachining);
  count++;
  for (const [key, v] of Object.entries({ u: 100, v: 100, diameter: 5, depth: 8 }))
    await p.locator('[data-hole="' + key + '"]').fill(String(v));
  await p.locator('#pieceMachiningApply').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  check(
    s.partSettings[top.id].machining.length === 1 &&
      s.partSettings[top.id].joint.partnerId === 'TP_deskLeft',
    'manual drill and joint are part-owned data',
  );
  check(
    (await p.locator('#designAccessories').textContent()).includes('ACC-0008'),
    'connector quantity is in the hardware bill',
  );
  await p.locator('#workshopOpen').click();
  check(
    (await p.locator('#workshopSummary').textContent()).startsWith('0 أخطاء'),
    'manufacturing review has no blocking errors',
  );
  await p.locator('[data-workshop-tab=drawings]').click();
  check(
    (await p.locator('.workshop-views > div').count()) === 3,
    'front side and top execution drawings',
  );
  check(
    (await p.locator('#workshopContent').textContent()).includes('TP_deskTop'),
    'operations and dimension table trace the actual piece',
  );
  const csvEvent = p.waitForEvent('download');
  await p.locator('#workshopExport').click();
  const csv = await readFile(await (await csvEvent).path(), 'utf8');
  check(
    csv.includes('manual-') && csv.includes(',') && csv.includes('99'),
    'machining CSV includes finished and pre-band coordinates',
  );
  const popupEvent = p.waitForEvent('popup');
  await p.locator('#workshopPrint').click();
  const popup = await popupEvent;
  await popup.waitForLoadState('domcontentloaded');
  check(
    (await popup.locator('body').textContent()).includes('مسقط أمامي'),
    'print document includes dimension drawings',
  );
  await popup.close();
  await p.locator('[data-workshop-tab=assembly]').click();
  check((await p.locator('[data-assembly-step]').count()) >= 6, 'numbered assembly steps');
  await p.locator('[data-assembly-step="1"]').click();
  check(
    (await p.locator('#workshopContent svg').count()) === 1,
    'assembly step has an isolated image',
  );
  await p
    .locator('#workshopDialog')
    .screenshot({ path: path.join(root, 'docs/assembly-v1.14.0.jpg'), quality: 80 });
  await p.locator('#workshopClose').click();
  answers.push('1', 'Synthetic desk');
  await p.locator('#workspaceProject').click();
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  let order = await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]);
  validateSheetPlan(order.layouts, order.parts, order.settings);
  count++;
  const captured = order.parts.find((p) => p.id === top.id).machining[0];
  check(
    captured.cutU === 99 && captured.cutV === 99,
    'manufacturing captures the approved drill datum',
  );
  check(
    order.accessories.find((a) => a.code === 'ACC-0008').total === 8,
    'connector BOM uses quantity and current price',
  );
  check(await p.locator('#orderMachining').isVisible(), 'factory displays captured drilling');
  const snap = structuredClone(order);
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#materialsBtn').click();
  await p.locator('#catalogAccessoryTab').click();
  await p.locator('[data-catalog-edit=ACC-0008]').click();
  await p.locator('#catalogPrice').fill('3');
  await p.locator('#catalogForm button[type=submit]').click();
  assert.deepEqual(await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]), snap);
  count++;
  await p.locator('[data-catalog-home]').click();
  await p.locator('#newBtn').click();
  await expand();
  await chooseTemplate(p, 'base2');
  await p.locator('#freePlanConfirm').click();
  await p.locator('#assemblyAccessories').evaluate((el) => (el.open = true));
  await p.locator('#accessoryGroup_hinge').selectOption('ACC-0006');
  await p.locator('#assemblyAccessories').evaluate((el) => (el.open = true));
  await p.locator('#accessoryGroup_bar').selectOption('ACC-0007');
  await p.locator('#applyAssemblyMaterials').click();
  await p.locator('#freePlanConfirm').click();
  s = await read();
  const cups = displayScene(s, (p) => p).filter((p) => p.hardware === 'hinge-cup');
  check(
    cups.length === 4 && cups.every((p) => p.w === 35),
    '3D hinge cups use selected supplier dimensions',
  );
  await p.locator('#workshopOpen').click();
  check(
    (await p.locator('#workshopSummary').textContent()).includes('8 ثقوب'),
    'review includes the hinge and handle holes',
  );
  await p.locator('[data-workshop-tab=drawings]').click();
  await p
    .locator('#workshopDialog')
    .screenshot({ path: path.join(root, 'docs/workshop-v1.19.0.jpg'), quality: 80 });
  await p.locator('#workshopClose').click();
  await p.setViewportSize({ width: 420, height: 900 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'new tools do not cause narrow-screen overflow',
  );
  check(errors.length === 0, 'no unhandled workshop errors: ' + errors.join(';'));
  console.log(
    'PASS',
    count,
    'desk, drawer planner, workshop, hardware and machining browser checks',
  );
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
