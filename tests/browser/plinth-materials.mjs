import { applyCell, confirmPlan } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { displayScene } from '../../src/rendering/free-scene.js';
import { validateSheetPlan } from '../../src/engine/nesting.js';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (v, m) => {
  assert.ok(v, m);
  count++;
};
try {
  const c = initialCatalog(),
    d = createTemplateDesign('base2');
  d.model.baseType = 'plinth';
  d.model.baseHeight = 100;
  d.model.materialSet = {
    version: 1,
    body: c.woods[0],
    front: c.woods[0],
    back: c.woods[1],
    bottom: c.woods[1],
  };
  const legacy = {
      id: 'synthetic-legacy',
      name: 'Synthetic legacy plinth',
      inLibrary: true,
      state: fromCabinetDocument(d),
    },
    context = await browser.newContext({
      viewport: { width: 1600, height: 1100 },
      acceptDownloads: true,
    });
  await context.addInitScript(
    (item) => localStorage.setItem('furnitureStudioFreeDesignerV1', JSON.stringify([item])),
    legacy,
  );
  const p = await context.newPage(),
    errors = [],
    answers = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) =>
    d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined),
  );
  await p.goto(server.url + '/work/test.html');
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Plinth integration');
  await p.locator('#createProject').click();
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#libraryBtn').click();
  await p.locator('[data-free-open]').first().click();
  const read = () => p.evaluate(() => __fdsTest.read().freeState),
    expand = () =>
      p
        .locator('#free details[data-section]')
        .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await expand();
  let s = await read();
  check(
    s.materialSet.version === 2 &&
      s.materialSet.body.code === 'MAT-0004' &&
      s.materialSet.back.code === 'MAT-0005',
    'opening old defaults prepares white body/back and brown fronts',
  );
  check(
    (await p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1'))[0]))
      .state.materialSet.version === 1,
    'opening does not overwrite original saved document',
  );
  const plinth = s.panels.find((p) => p.meta?.role === 'plinth' && p.meta.position === 'front'),
    part = () => read().then((s) => s.panels.find((p) => p.id === plinth.id));
  await p.locator(`[data-free-part="${plinth.id}"]`).click();
  check(
    (await p.locator('#workspaceMaterial option').first().textContent()).includes('MAT-0001'),
    'inspector identifies actual inherited front wood',
  );
  const before = calculateFreeDesign(await read()).cuts,
    pixels = await p.locator('#freeCanvas').evaluate((c) => c.toDataURL());
  await p.locator('#workspaceMaterial').selectOption('MAT-0003');
  check(
    (await part()).woodRef.code === 'MAT-0003',
    'material choice applies immediately without pressing Apply',
  );
  check(
    (await p.locator('#workspaceMaterial').inputValue()) === 'MAT-0003',
    'inspector reflects the applied material',
  );
  check(
    (await p.locator('#freeCanvas').evaluate((c) => c.toDataURL())) !== pixels,
    '3D pixels change with the plinth material',
  );
  assert.deepEqual(calculateFreeDesign(await read()).cuts, before);
  count++;
  check(
    displayScene(await read(), (p) => p).find((p) => p.id === plinth.id).woodRef.code ===
      'MAT-0003',
    'display geometry uses the same physical reference',
  );
  await p.locator('#freeUndo').click();
  check((await part()).woodRef.code === 'MAT-0001', 'one undo restores inherited wood');
  await p.locator('#freeRedo').click();
  check((await part()).woodRef.code === 'MAT-0003', 'redo reapplies the actual wood');
  await p.locator(`[data-free-part="${plinth.id}"]`).click();
  await p.locator('#workspaceMaterial').selectOption('');
  check((await part()).woodRef.code === 'MAT-0001', 'inherit clears the individual override');
  await p.locator('#openMaterialCatalog').click();
  await p.locator('#catalogAdd').click();
  await p.locator('#catalogName').fill('Synthetic front 20 mm');
  await p.locator('#catalogThickness').fill('20');
  await p.locator('#catalogFinish').selectOption('walnut');
  await p.locator('#catalogForm button[type=submit]').click();
  await p.locator('[data-catalog-home]').click();
  await p.locator('#newBtn').click();
  await expand();
  await p.locator('#materialGroup_front').selectOption('MAT-0006');
  await p.locator('#applyAssemblyMaterials').click();
  await confirmPlan(p);
  s = await read();
  check(
    s.T === 18 &&
      s.panels
        .filter((p) => p.meta?.role === 'plinth')
        .every((p) => p.d === 20 && p.woodRef.code === 'MAT-0006'),
    'both plinths follow front thickness and keep body thickness unchanged',
  );
  await p.locator(`[data-free-part="${plinth.id}"]`).click();
  await p.locator('#workspaceMaterial').selectOption('MAT-0004');
  check(
    (await part()).d === 18 && (await part()).woodRef.code === 'MAT-0004',
    'individual plinth wood changes its real thickness',
  );
  const event = p.waitForEvent('download');
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveForm button[type=submit]').click();
  const backup = JSON.parse(await readFile(await (await event).path(), 'utf8'));
  check(
    backup.freeDesignerVersion ===
      (hasRefinements(backup) ? 18 : hasDesignOptions(backup) ? 17 : 12) &&
      backup.item.state.materialSet.version === 2,
    'new envelope protects front-linked plinth semantics',
  );
  await p.locator('#freeImportFile').setInputFiles({
    name: 'plinth.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  await expand();
  check(
    (await part()).d === 18 && (await part()).woodRef.code === 'MAT-0004',
    'save/import preserves individual material and physical thickness',
  );
  check(
    (await read()).panels
      .filter((p) => p.meta?.role === 'plinth' && p.id !== plinth.id)
      .every((p) => p.d === 20),
    'save/import preserves independently inherited rear plinth',
  );
  answers.push('1', 'Plinth unit');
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
    order.parts.find((p) => p.id === plinth.id).T === 18 &&
      order.parts.find((p) => p.id === plinth.id).materialId === 'MAT-0004',
    'manufacturing captures the selected plinth material and thickness',
  );
  check(
    order.layouts.flatMap((s) => s.placements).length === order.parts.filter((p) => p.cut).length,
    'every manufactured piece is placed exactly once',
  );
  check(errors.length === 0, 'no unhandled browser errors');
  console.log('PASS', count, 'plinth material, migration and manufacturing browser checks');
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
