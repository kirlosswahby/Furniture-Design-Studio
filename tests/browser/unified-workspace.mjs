import { applyCell, confirmPlan } from './helpers.mjs';
import { chooseWood } from './helpers.mjs';
import { hasFrameAssembly } from '../../src/domain/frame-assembly.js';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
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
    viewport: { width: 1600, height: 1050 },
    acceptDownloads: true,
  });
  await context.addInitScript(() => {
    window.print = () => {};
  });
  const p = await context.newPage(),
    alerts = [],
    answers = [],
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    alerts.push(d.message());
    await d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined);
  });
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  const projects = () => p.evaluate(() => __fdsTest.readProjects());
  const confirm = async () => {
    if (!(await p.locator('#freePlan').evaluate((e) => e.open))) {
      await confirmPlan(p);
      return;
    }
    check(await p.locator('#freePlan').evaluate((e) => e.open), 'preview opened: ' + alerts.at(-1));
    await confirmPlan(p);
  };
  const template = async (id) => {
    await chooseTemplate(p, id);
    await confirm();
  };
  const download = async (selector) => {
    const event = p.waitForEvent('download');
    await p.locator(selector).click();
    const d = await event;
    return readFile(await d.path(), 'utf8');
  };
  await p.goto(server.url + '/work/test.html');
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#newBtn').click();
  check(await p.locator('#free').isVisible(), 'new design uses unified workspace');
  check((await p.locator('#workspaceCatalog option').count()) === 63, 'all 63 templates available');
  await template('drawer3');
  check((await read()).sourceDocument.template === 'drawer3', 'template keeps original source');
  check(
    (await p.locator('#freeValidation').textContent()).includes('لا توجد'),
    'template validates',
  );
  const cabinetSession = await p.evaluate(() => __fdsTest.snapshot()),
    beforeDialog = await read();
  await p.locator('#freeW').fill('820');
  await p.locator('#freeW').dispatchEvent('change');
  await p.locator('#freePlanCancel').click();
  assert.deepEqual(await read(), beforeDialog);
  count++;
  assert.deepEqual(await p.evaluate(() => __fdsTest.snapshot()), cabinetSession);
  count++;
  await p.locator('#freeW').fill('820');
  await p.locator('#freeW').dispatchEvent('change');
  await confirm();
  check(
    (await read()).W === 820 && (await read()).sourceDocument.model.W === 820,
    'main dimensions edit same source workspace',
  );
  assert.deepEqual(await p.evaluate(() => __fdsTest.snapshot()), cabinetSession);
  count++;
  check(
    (await p.locator('#workspaceTemplateDialog, #workspaceTemplateOptions').count()) === 0,
    'old template dialog removed',
  );
  await p
    .locator('#organizedManufacturing details, #organizedManufacturing > details')
    .evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
  await p.locator('#general_drawerRearClearance').fill('40');
  await p.locator('#general_drawerRearClearance').dispatchEvent('change');
  await p.locator('#generalManufacturingApply').click();
  assert.deepEqual(
    await p.evaluate(() => __fdsTest.snapshot()),
    cabinetSession,
    'inline source transaction restores inactive native document before preview approval',
  );
  count++;
  await confirm();
  check(
    (await read()).sourceDocument.model.drawerRearClearance === 40,
    'inline manufacturing changes active workspace source',
  );
  assert.deepEqual(
    await p.evaluate(() => __fdsTest.snapshot()),
    cabinetSession,
    'inline source commit keeps inactive document isolated',
  );
  count++;
  const drawerFace = (await read()).panels.find((q) => q.meta.role === 'face');
  await p.locator(`[data-free-part="${drawerFace.id}"]`).click();
  const geometry = await read();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#workspaceOpenPart').click();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#workspaceDims').click();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#workspaceHidePart').click();
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#workspaceShowAll').click();
  assert.deepEqual(await read(), geometry);
  count++;
  check(
    (await p.locator('#workspaceSide [data-side-part]').count()) === geometry.panels.length,
    'side elevation consumes all resolved parts',
  );
  await template('baseShelves2');
  const shelf = (await read()).panels.find((q) => q.layoutKind === 'shelf');
  await p.locator(`[data-free-part="${shelf.id}"]`).click();
  await p.locator('#workspaceBinding').selectOption('fixed');
  await p.locator('#workspaceBindingApply').click();
  await confirm();
  await p.locator('#freeW').fill('1000');
  await p.locator('#freeW').dispatchEvent('change');
  await confirm();
  check(
    (await read()).panels.find((q) => q.id === shelf.id).w === shelf.w,
    'fixed template shelf keeps its size',
  );
  await p.locator('#workspaceBinding').selectOption('linked');
  await p.locator('#workspaceBindingApply').click();
  await confirm();
  check(
    (await read()).panels.find((q) => q.id === shelf.id).w === 473,
    'relink restores original template equation',
  );
  await p.locator('#freeCabinet').click();
  await p.locator('#bodyAssembly').evaluate((e) => (e.closest('details').open = true));
  await p.locator('#bodyAssembly').selectOption('top');
  await p.locator('#bodyBase').selectOption('legs');
  await p.locator('#bodyBackSections').fill('2');
  await p.locator('#workspaceBodyApply').click();
  await confirm();
  let s = await read();
  check(
    s.panels.filter((q) => q.layoutKind === 'back').length === 2 &&
      s.panels.some((q) => q.layoutKind === 'leg'),
    'generated body adds split backs and legs',
  );
  check(await p.evaluate(() => __fdsTest.read().freeError === ''), 'body assembly validates');
  // Square legs are a separate real 50 mm stock item, never mislabelled as 18 mm HPL.
  await p.locator('#assemblyMaterials > details').evaluate((e) => (e.open = true));
  await p.locator('#openMaterialCatalog').click();
  await p.locator('#catalogAdd').click();
  await p.locator('#catalogName').fill('خشب مصمت أرجل 50 مم — اختبار');
  await p.locator('#catalogCore').fill('خشب مصمت');
  await p.locator('#catalogThickness').fill('50');
  await p.locator('#catalogForm button[type=submit]').click();
  await p.locator('#catalogAccessoryTab').click();
  await p.locator('#catalogAdd').click();
  await p.locator('#catalogName').fill('رجل جاهزة — اختبار');
  await p.locator('#catalogKind').selectOption('leg');
  await p.locator('#catalogForm button[type=submit]').click();
  await p.locator('[data-catalog-home]').click();
  await p.locator('#newBtn').click();
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  for (const leg of (await read()).panels.filter((p) => p.layoutKind === 'leg')) {
    await p.locator(`[data-free-part="${leg.id}"]`).click();
    await p.locator('#workspaceMaterial').selectOption('MAT-0006');
    await p.locator('#workspaceMaterialApply').click();
  }

  const firstLeg = (await read()).panels.find((p) => p.layoutKind === 'leg');
  await p.locator(`[data-free-part="${firstLeg.id}"]`).click();
  await p.locator('#workspaceMaterial').selectOption('ACC-0005');
  await p.locator('#workspaceMaterialApply').click();
  check(
    (await read()).panels.find((p) => p.id === firstLeg.id).legRef.code === 'ACC-0005',
    'ready foot selected as hardware',
  );
  check(
    (await read()).panels.find((p) => p.id === firstLeg.id).excludeFromCut,
    'ready hardware is excluded from wood cutting',
  );
  await p.locator('#workspaceMaterial').selectOption('MAT-0006');
  await p.locator('#workspaceMaterialApply').click();
  check(
    !(await read()).panels.find((p) => p.id === firstLeg.id).excludeFromCut,
    'restoring physical timber enables cutting again',
  );
  await p.locator('[data-free-add=shelf]').click();
  await confirm();
  const selectedShelf = (await read()).panels.find((q) => q.layoutKind === 'shelf');
  await p.locator(`[data-free-part="${selectedShelf.id}"]`).click();
  await p.locator('#workspaceMaterial').selectOption('MAT-0004');
  await p.locator('#workspaceGrain').selectOption('free');
  await p.locator('#workspaceExclude').check();
  await p.locator('#workspaceShelfType').selectOption('fixed');
  await p.locator('#workspaceMaterialApply').click();
  s = await read();
  check(
    s.panels.find((q) => q.id === selectedShelf.id).excludeFromCut,
    'per-part cut flag persists in document',
  );
  check(
    (await p.locator('#freeCuts').textContent()).includes('MAT-0004 · كونتر HPL أبيض 18 مم'),
    'cut table shows named material',
  );
  const csv = await download('#freeExportCsv'),
    allCsv = await download('#workspaceExportAll');
  check(
    !csv.includes('"' + selectedShelf.id + '"') &&
      allCsv.includes('"' + selectedShelf.id + '"') &&
      allCsv.includes('MAT-0004 · كونتر HPL أبيض 18 مم') &&
      allCsv.includes('مطلوب قصه') &&
      allCsv.includes('"لا"'),
    'CSV distinguishes requested cuts from all drawing parts',
  );
  // Physical material group selected by the shared catalogue helper.
  await chooseWood(p, 'body', 'MAT-0003');
  await p.locator('#organizedManufacturing > details').evaluate((e) => (e.open = true));
  await p.locator('#workspaceSaveDefaults').click();
  await chooseWood(p, 'body', 'MAT-0004');
  await p.locator('#organizedManufacturing > details').evaluate((e) => (e.open = true));
  await p.locator('#workspaceLoadDefaults').click();
  await confirm();
  check(
    (await read()).materialSet.body.code === 'MAT-0003' &&
      (await read()).bodyConfig.baseType === 'legs',
    'workspace defaults restore body and finish',
  );
  await p.locator('[data-screen=projects]:visible').first().click();
  await p.locator('#newProjectName').fill('مشروع المصمم الموحّد');
  await p.locator('#createProject').click();
  await p.evaluate(() => __fdsTest.show('free'));
  answers.push('1', 'وحدة الجسم الحر');
  await p.locator('#workspaceProject').click();
  let a = await projects();
  check(
    a[0].units[0].data.documentType === 'free' &&
      a[0].units[0].data.state.name === 'وحدة الجسم الحر',
    'project stores named free document',
  );
  await template('drawer3');
  answers.push('1', 'وحدة الأدراج');
  await p.locator('#workspaceProject').click();
  a = await projects();
  check(
    a[0].units.length === 2 && a[0].units[1].data.state.sourceDocument.template === 'drawer3',
    'free and linked template units coexist in one project',
  );
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  a = await projects();
  const oldOrder = a[0].orders[0];
  check(
    oldOrder.layouts.length > 0 && oldOrder.units.length === 2,
    'both document types produce one saved manufacturing order',
  );
  check(
    oldOrder.parts.some((q) => !q.cut && q.material === 'MAT-0004 · كونتر HPL أبيض 18 مم') &&
      !oldOrder.layouts.some((sh) => sh.placements.some((q) => q.code.includes(selectedShelf.id))),
    'excluded shelf remains in order and is omitted from sheet nesting',
  );
  check(
    oldOrder.parts.some((q) => q.operations.includes('فحص تجميع صندوق الدرج وقاعه')),
    'template manufacturing notes preserved',
  );
  const factoryCsv = await download('#factoryExportCsv');
  check(
    factoryCsv.includes(oldOrder.parts.find((q) => q.cut).code),
    'factory CSV traces permanent part codes',
  );
  const popupEvent = p.waitForEvent('popup');
  await p.locator('#factoryPrint').click();
  const popup = await popupEvent;
  await popup.waitForLoadState('domcontentloaded');
  check(
    (await popup.locator('.label svg').count()) > 0 &&
      (await popup.locator('body').textContent()).includes('P001-U01'),
    'printable labels contain barcodes and free unit codes',
  );
  await popup.close();
  await p.locator('[data-screen=projects]:visible').first().click();
  await p.locator('[data-editunit]').first().click();
  const oldWidth = (await read()).W;
  await p.locator('#freeW').fill(String(oldWidth + 100));
  await p.locator('#freeW').dispatchEvent('change');
  await confirm();
  await p.locator('#workspaceSaveProject').click();
  a = await projects();
  check(
    a[0].units[0].revision === 2 && a[0].units[0].name === 'وحدة الجسم الحر',
    'saving project creates revision without losing its name',
  );
  assert.deepEqual(a[0].orders[0], oldOrder);
  count++;
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  a = await projects();
  check(
    a[0].orders[1].units[0].revision === 2 && a[0].orders[0].units[0].revision === 1,
    'new order captures updated revision; previous order remains immutable',
  );
  await p.locator('[data-screen=projects]:visible').first().click();
  const backup = await download('#projectExport');
  check(
    JSON.parse(backup).projectVersion === (hasFrameAssembly(JSON.parse(backup)) ? 17 : 16),
    'new project envelope explicitly versioned',
  );
  await p.locator('#projectFile').setInputFiles({
    name: 'synthetic-project.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  });
  await p.waitForFunction(() => document.querySelector('#projectFile').value === '');
  a = await projects();
  check(
    a.length === 2 &&
      a[1].units[0].data.documentType === 'free' &&
      a[1].orders[0].layouts.every((sh) => sh.placements.every((q) => q.code.startsWith('P002-'))),
    'project import retains free documents and remaps nesting references',
  );
  await p.locator('[data-editunit]').nth(1).click();
  const saveEvent = p.waitForEvent('download');
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveLibrary').check();
  await p.locator('#freeSaveForm button[type=submit]').click();
  const saved = JSON.parse(await readFile(await (await saveEvent).path(), 'utf8'));
  check(
    saved.freeDesignerVersion ===
      (hasFrameAssembly(saved)
        ? 19
        : hasRefinements(saved)
          ? 18
          : hasDesignOptions(saved)
            ? 17
            : 16) &&
      saved.item.state.sourceDocument.template === 'drawer3' &&
      saved.item.thumbnail.startsWith('data:image/png'),
    'linked template saves with source equations and isolated thumbnail',
  );
  await p.locator('[data-screen=library]:visible').first().click();
  await p.locator('[data-free-open]').first().click();
  check(
    (await read()).sourceDocument.template === 'drawer3',
    'library reopens unified template without switching editors',
  );
  await mkdir(path.join(root, 'work'), { recursive: true });
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await p.screenshot({ path: path.join(root, 'work/unified-workspace.png'), fullPage: true });
  await p.setViewportSize({ width: 420, height: 900 });
  check(await p.locator('#freeCanvas').isVisible(), 'workspace canvas visible on narrow screen');
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'no page overflow on narrow screen',
  );
  await p.screenshot({ path: path.join(root, 'work/unified-mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  count++;
  console.log(
    `PASS ${count} unified workspace, project revision, manufacturing and persistence browser checks`,
  );
} finally {
  await browser.close();
  await server.close();
}
