import { applyCell, confirmPlan } from './helpers.mjs';
import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { validateSheetPlan } from '../../src/engine/nesting.js';
import { displayScene } from '../../src/rendering/free-scene.js';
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
    }),
    p = await context.newPage(),
    errors = [],
    answers = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) =>
    d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined),
  );
  await p.goto(server.url + '/work/test.html');
  await p.locator('#materialsBtn').click();
  check((await p.locator('#catalogRows tr').count()) === 5, 'five requested wood items');
  check(
    (await p.locator('#catalogRows').textContent()).includes('MDF بني 8 مم'),
    'back/bottom MDF is explicitly 8 mm',
  );
  await p
    .locator('#materials')
    .screenshot({ path: path.join(root, 'docs/catalog-woods-v1.14.0.jpg'), quality: 80 });
  await p.locator('#catalogAccessoryTab').click();
  check((await p.locator('#catalogRows tr').count()) === 4, 'four requested accessory types');
  await p
    .locator('#materials')
    .screenshot({ path: path.join(root, 'docs/catalog-accessories-v1.14.0.jpg'), quality: 80 });
  async function price(code, value) {
    await p.locator('[data-catalog-edit="' + code + '"]').click();
    await p.locator('#catalogPrice').fill(String(value));
    await p.locator('#catalogForm button[type=submit]').click();
  }
  await price('ACC-0001', 10);
  await p.locator('#catalogAdd').click();
  await p.locator('#catalogName').fill('مجرى درج عادي 500 مم');
  await p.locator('#catalogKind').selectOption('slide');
  await p.locator('#catalogLength').fill('500');
  await p.locator('#catalogPrice').fill('80');
  await p.locator('#catalogForm button[type=submit]').click();
  check(
    (await p.locator('[data-catalog-edit=ACC-0005]').count()) === 1,
    'accessory receives next stable code',
  );
  await p.locator('#catalogWoodTab').click();
  for (const [code, value] of [
    ['MAT-0001', 1100],
    ['MAT-0002', 400],
    ['MAT-0004', 1500],
    ['MAT-0005', 450],
  ])
    await price(code, value);
  await p.locator('#catalogAdd').click();
  await p.locator('#catalogName').fill('MDF أبيض 18 مم — اختبار');
  await p.locator('#catalogCore').fill('MDF');
  await p.locator('#catalogThickness').fill('18');
  await p.locator('#catalogFinish').selectOption('solid-white');
  await p.locator('#catalogGrain').selectOption('free');
  await p.locator('#catalogPrice').fill('800');
  await p.locator('#catalogForm button[type=submit]').click();
  check(
    (await p.locator('[data-catalog-edit=MAT-0006]').count()) === 1,
    'new wood receives next stable code',
  );
  await p.locator('[data-catalog-edit=MAT-0006]').click();
  check(
    await p.locator('#catalogThickness').evaluate((e) => e.readOnly),
    'physical SKU thickness cannot silently change on an existing code',
  );
  await p.locator('#catalogCancel').click();
  const backupEvent = p.waitForEvent('download');
  await p.locator('#catalogExport').click();
  const backup = await backupEvent,
    stream = await backup.createReadStream(),
    chunks = [];
  for await (const c of stream) chunks.push(c);
  const text = Buffer.concat(chunks).toString();
  check(
    JSON.parse(text).catalog.woods.length === 6,
    'catalogue backup includes custom items and prices',
  );
  const raw = await p.evaluate(() => localStorage.getItem('furnitureStudioMaterialsV1'));
  await p
    .locator('#catalogFile')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{bad') });
  await p.waitForFunction(() => document.getElementById('catalogFile').value === '');
  check(
    (await p.evaluate(() => localStorage.getItem('furnitureStudioMaterialsV1'))) === raw,
    'invalid import preserves the catalogue atomically',
  );
  await p.locator('[data-catalog-home]').click();
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Catalog integration');
  await p.locator('#createProject').click();
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#newBtn').click();
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await chooseTemplate(p, 'drawer3');
  await confirmPlan(p);
  const read = () => p.evaluate(() => __fdsTest.read().freeState),
    before = await read(),
    numeric = calculateFreeDesign(before).cuts;
  check(
    before.materialSet.body.code === 'MAT-0004' &&
      before.materialSet.back.code === 'MAT-0005' &&
      before.materialSet.bottom.T === 8,
    'templates begin with white body/back and brown fronts',
  );
  check(
    (await p.locator('#freeT').evaluate((e) => e.readOnly)) &&
      (await p.locator('#freeB').evaluate((e) => e.readOnly)),
    'thickness follows the selected materials',
  );
  await p.locator('#materialGroup_back').selectOption('MAT-0002');
  await p.locator('#materialGroup_body').selectOption('MAT-0004');
  await p.locator('#materialGroup_bottom').selectOption('MAT-0005');
  await p.locator('#assemblyAccessories').evaluate((el) => (el.open = true));
  await p.locator('#accessoryGroup_slide').selectOption('ACC-0005');
  await p.locator('#applyAssemblyMaterials').click();
  await confirmPlan(p);
  let s = await read();
  assert.deepEqual(calculateFreeDesign(s).cuts, numeric);
  count++;
  check(
    s.materialSet.body.code === 'MAT-0004' && s.materialSet.front.code === 'MAT-0001',
    'body white and fronts brown use real independent SKUs',
  );
  const side = s.panels.find((x) => x.layoutKind === 'sideL');
  await p.locator(`[data-free-part="${side.id}"]`).click();
  await p.locator('#workspaceMaterial').selectOption('MAT-0006');
  await p.locator('#workspaceMaterialApply').click();
  s = await read();
  check(
    s.panels.find((p) => p.id === side.id).woodRef.code === 'MAT-0006',
    'piece override chooses a registered MDF SKU',
  );
  await p.locator('#workspaceMaterial').selectOption('MAT-0002');
  await p.locator('#workspaceMaterialApply').click();
  check(
    (await read()).panels.find((p) => p.id === side.id).woodRef.code === 'MAT-0006',
    'wrong thickness is rejected without changing the piece',
  );
  check(
    (await p.locator('#freeCuts').textContent()).includes('MAT-0006'),
    'cut table traces actual piece material code',
  );
  check(
    await p
      .locator('#freeMoveStep')
      .evaluate((e) => e.closest('.card').contains(document.getElementById('freeInspector'))),
    'move setting is inside piece adjustment',
  );
  const slideMeshes = displayScene(await read(), (p) => p).filter((p) =>
    p.hardware?.startsWith('slide-'),
  );
  check(
    slideMeshes.length === 12 && slideMeshes.every((p) => p.d === 500),
    '3D rails use the registered 500 mm size',
  );
  check(
    (await p.locator('#designAccessories').textContent()).includes('ACC-0005'),
    'accessory bill uses selected slide code',
  );
  answers.push('1', 'Catalog drawer unit');
  await p.locator('#workspaceProject').click();
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  let orders = await p.evaluate(() => __fdsTest.readProjects()[0].orders),
    order = orders[0];
  validateSheetPlan(order.layouts, order.parts, order.settings);
  count++;
  check(
    order.parts.length === 26 &&
      new Set(order.layouts.flatMap((s) => s.placements.map((p) => p.code))).size === 26,
    'every required piece appears once',
  );
  check(
    new Set(order.layouts.map((s) => s.materialId)).size === 5,
    'brown/white and HPL/MDF stocks remain separate even with equal thickness/colour',
  );
  for (const sh of order.layouts)
    check(
      sh.placements.every(
        (p) => order.parts.find((q) => q.code === p.code).materialId === sh.materialId,
      ),
      'sheet has one exact wood SKU',
    );
  check(
    order.accessories.find((a) => a.code === 'ACC-0005').unit === 'pair' &&
      order.accessories.find((a) => a.code === 'ACC-0005').unitCode === 'U01',
    'unit code never overwrites accessory purchase unit',
  );
  check(
    order.accessories.find((a) => a.code === 'ACC-0001').total === 30 &&
      order.accessories.find((a) => a.code === 'ACC-0005').total === 240,
    'captured prices use correct physical quantities',
  );
  const snapshot = structuredClone(order);
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#materialsBtn').click();
  await p.locator('#catalogWoodTab').click();
  await price('MAT-0001', 1200);
  await p.locator('[data-catalog-home]').click();
  await p.locator('#factoryBtn').click();
  orders = await p.evaluate(() => __fdsTest.readProjects()[0].orders);
  assert.deepEqual(orders[0], snapshot);
  count++;
  await p.locator('#createOrder').click();
  orders = await p.evaluate(() => __fdsTest.readProjects()[0].orders);
  check(
    orders[1].parts.find((p) => p.materialId === 'MAT-0001').woodRef.price === 1200 &&
      orders[0].parts.find((p) => p.materialId === 'MAT-0001').woodRef.price === 1100,
    'new orders get new prices without rewriting old orders',
  );
  check(errors.length === 0, 'no unhandled catalog, renderer, nesting or storage errors');
  await context.close();
  console.log('PASS', count, 'catalog integration browser checks');
} finally {
  await browser.close();
  await server.close();
}
