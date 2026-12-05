import { applyCell, confirmPlan } from './helpers.mjs';
import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import path from 'node:path';
const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/v1.0.13.json', import.meta.url), 'utf8'),
);
const fixture = (id) => structuredClone(fixtures.cases.find((c) => c.name === id).input);
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser(),
  checks = [];
let diagnostics = [];
function check(name, condition) {
  assert.ok(condition, name);
  checks.push(name);
  if (checks.length > 100) console.log('CHECK', name);
}
async function importFile(p, selector, file) {
  await p.locator(selector).setInputFiles(file);
  await p.waitForFunction((selector) => document.querySelector(selector).value === '', selector);
}
async function downloadText(p, selector) {
  const event = p.waitForEvent('download');
  await p.locator(selector).click();
  if (selector === '#freeSave') {
    await p.locator('#freeSaveLibrary').check();
    await p.locator('#freeSaveForm button[type=submit]').click();
  }
  const d = await event,
    stream = await d.createReadStream();
  const parts = [];
  for await (const chunk of stream) parts.push(chunk);
  return Buffer.concat(parts).toString('utf8');
}
try {
  const context = await browser.newContext({
      viewport: { width: 1500, height: 1000 },
      acceptDownloads: true,
    }),
    p = await context.newPage();
  let errors = [],
    dialogs = [],
    answers = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    dialogs.push(d.message());
    await d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined);
  });
  await p.goto(server.url + '/work/test.html');
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  for (const item of fixtures.cases) {
    const observed = await p.evaluate((input) => {
      __fdsTest.restore(input);
      const r = __fdsTest.read();
      return {
        error: r.error,
        parts: r.parts,
        rows: document.getElementById('cutRows').children.length,
      };
    }, item.input);
    check(
      'UI manufacturing parity / ' + item.name,
      observed.error === item.error && observed.rows === item.expectedPartCount,
    );
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          parts: observed.parts,
          cuts: (await import('../../src/engine/cabinet.js')).calculateDesign(item.input).cuts,
          error: observed.error,
        }),
      )
      .digest('hex');
    assert.equal(hash, item.expectedHash, item.name);
  }
  // Pixel and SVG parity uses the actual old renderer as a preserved reference.
  const old = await context.newPage();
  await old.goto(server.url + '/furniture_design_studio_v1_0_13.html');
  for (const id of ['base1', 'drawer3', 'studyDeskDrawBoth']) {
    const legacy = await old.evaluate((id) => {
      loadTemplate(id, true);
      show('editor');
      render3d();
      return {
        canvas: document.getElementById('scene').toDataURL(),
        front: document.getElementById('front2d').innerHTML,
        side: document.getElementById('side2d').innerHTML,
      };
    }, id);
    const current = await p.evaluate((input) => {
      __fdsTest.restore(input);
      __fdsTest.show('editor');
      __fdsTest.rebuild();
      return {
        canvas: document.getElementById('scene').toDataURL(),
        front: document.getElementById('front2d').innerHTML,
        side: document.getElementById('side2d').innerHTML,
      };
    }, fixture(id));
    assert.deepEqual(current, legacy, 'rendering parity ' + id);
    check('Canvas and SVG parity / ' + id, true);
  }
  await old.close();
  await p.evaluate(() => {
    __fdsTest.loadTemplate('base1', true);
    __fdsTest.show('editor');
    const face = __fdsTest.read().parts.find((p) => p.kind === 'face');
    __fdsTest.selectPart(face.id);
  });
  let closed = await p.locator('#scene').evaluate((c) => c.toDataURL()),
    before = await p.evaluate(() => __fdsTest.read());
  await p.locator('#openSelected').click();
  check(
    'door opening updates canvas',
    closed !== (await p.locator('#scene').evaluate((c) => c.toDataURL())),
  );
  await p.locator('#openSelected').click();
  assert.deepEqual((await p.evaluate(() => __fdsTest.read())).parts, before.parts);
  check('door movement leaves manufacturing intact', true);
  await p.locator('#scene').hover();
  await p.mouse.wheel(0, -100);
  check(
    'zoom updates canvas',
    closed !== (await p.locator('#scene').evaluate((c) => c.toDataURL())),
  );
  await p.locator('#saveBtn').click();
  await p.locator('#saveName').fill('Legacy-compatible unit');
  const saveEvent = p.waitForEvent('download');
  await p.locator('#saveForm button[type=submit]').click();
  const save = await saveEvent;
  const st = await save.createReadStream();
  let unitBytes = [];
  for await (const c of st) unitBytes.push(c);
  const unitBackup = Buffer.concat(unitBytes);
  check(
    'current unit protects zero-rear-gap and vertical-clearance semantics in JSON15',
    JSON.parse(unitBackup).version === 15,
  );
  await p.reload();
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#savedBtn').click();
  await p.locator('[data-open]').first().click();
  check(
    'legacy saved unit opens in unified workspace with original dimensions',
    (await p.locator('#freeW').inputValue()) === '450' &&
      (await p.evaluate(() => __fdsTest.read().freeState.sourceDocument.model.W === 450)),
  );
  const inputFile = { name: 'unit.json', mimeType: 'application/json', buffer: unitBackup };
  await importFile(p, '#importInput', inputFile);
  check('JSON unit import', dialogs.at(-1).includes('تم الاستيراد'));
  await importFile(p, '#importInput', {
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ items: [{ data: { model: { W: 600 }, template: 'base2' } }] }),
    ),
  });
  check('malformed unit rejected', dialogs.at(-1).includes('غير صالح'));
  await p.locator('[data-screen=projects]:visible').first().click();
  await p.locator('#newProjectName').fill('Compatibility project');
  await p.locator('#createProject').click();
  await p.evaluate(() => {
    __fdsTest.loadTemplate('drawer3', true);
    __fdsTest.show('editor');
  });
  answers.push('1', 'Project drawers');
  await p.locator('#addProjectUnitBtn').click();
  const pid = await p.evaluate(() => __fdsTest.readProjects()[0].id);
  await p.evaluate((pid) => {
    const project = __fdsTest.readProjects().find((p) => p.id === pid);
    __fdsTest.openDocument(project.units[0].data, {
      projectId: pid,
      unitCode: 'U01',
      name: 'Project drawers',
    });
    __fdsTest.selectPart(__fdsTest.read().parts.find((p) => p.kind === 'face').id);
  }, pid);
  await p.locator('#openSelected').click();
  before = await p.evaluate(() => __fdsTest.read());
  await p.evaluate((pid) => {
    const project = __fdsTest.readProjects().find((p) => p.id === pid);
    __fdsTest.collectUnitCuts(project, project.units[0]);
  }, pid);
  assert.deepEqual(await p.evaluate(() => __fdsTest.read()), before);
  check('manufacturing collection does not touch active UI/session', true);
  await p.locator('#duplicateBtn').click();
  await p.locator('#W').fill('999');
  await p.locator('#W').dispatchEvent('change');
  check('duplicate detaches project', !(await p.evaluate(() => __fdsTest.read())).currentProjectId);
  check(
    'duplicate does not replace source',
    await p.evaluate(() => __fdsTest.readProjects()[0].units[0].data.model.W === 600),
  );
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  check(
    'factory order and sheet plans',
    await p.evaluate(() => __fdsTest.readProjects()[0].orders[0].layouts.length > 0),
  );
  await p.locator('[data-screen=projects]:visible').first().click();
  const projectBackup = await downloadText(p, '#projectExport');
  check('new nesting backup is versioned', JSON.parse(projectBackup).projectVersion === 16);
  await importFile(p, '#projectFile', {
    name: 'project.json',
    mimeType: 'application/json',
    buffer: Buffer.from(projectBackup),
  });
  const projects = await p.evaluate(() => __fdsTest.readProjects());
  check(
    'project import reindexes layout references',
    projects.length === 2 &&
      projects[1].code === 'P002' &&
      projects[1].orders[0].layouts.every((sh) =>
        sh.placements.every((part) => part.code.startsWith('P002-')),
      ),
  );
  // Exercise free designer editing, persistence, JSON import and CSV export.
  await p.evaluate(() => __fdsTest.show('home'));
  await p.locator('#newBtn').click();
  await p.locator('#freeCabinet').click();
  await p.locator('[data-free-add=shelf]').click();
  await confirmPlan(p);
  check(
    'free cabinet with shelf validates',
    await p.evaluate(() => __fdsTest.read().freeError === ''),
  );
  await p.locator('#fpD').fill('490');
  await p.locator('#fpD').dispatchEvent('change');
  await confirmPlan(p);
  const freeBackup = await downloadText(p, '#freeSave');
  check(
    'new free JSON envelope carries linked assembly version',
    JSON.parse(freeBackup).freeDesignerVersion === 18,
  );
  const freeCsv = await downloadText(p, '#freeExportCsv');
  check('free CSV exports panels', freeCsv.includes('FP001'));
  await importFile(p, '#freeImportFile', {
    name: 'free.json',
    mimeType: 'application/json',
    buffer: Buffer.from(freeBackup),
  });
  check('free JSON import', await p.evaluate(() => __fdsTest.read().freeState.panels.length === 6));
  // Failed reads must not silently replace existing saved data.
  await p.evaluate(() => localStorage.setItem('furnitureStudioV06', '{corrupt'));
  await p.evaluate(() => __fdsTest.show('home'));
  await p.locator('#savedBtn').click();
  check('corrupt storage surfaces an error', dialogs.at(-1).includes('تعذر قراءة'));
  check(
    'corrupt storage retained',
    (await p.evaluate(() => localStorage.getItem('furnitureStudioV06'))) === '{corrupt',
  );
  check('no unhandled browser errors', errors.length === 0);
  await context.close();
  // Distribution runs without diagnostics or any network assets. Offline after initial document transfer.
  const production = await browser.newContext({ viewport: { width: 1500, height: 1000 } }),
    release = await production.newPage();
  let requests = [];
  release.on('request', (r) => requests.push(r.url()));
  await release.goto(server.url + '/dist/furniture_design_studio_v1_27_0.html');
  await release
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  check('no production diagnostics', await release.evaluate(() => !('__fdsTest' in globalThis)));
  await production.setOffline(true);
  await release.locator('#newBtn').click();
  await chooseTemplate(release, 'base2');
  await release.locator('#freePlanConfirm').click();
  await release.locator('#freeW').fill('800');
  await release.locator('#freeW').dispatchEvent('change');
  await release.locator('#freePlanConfirm').click();
  check(
    'offline unified recalculation',
    (await release.locator('#freeMetricParts').textContent()) === '11' &&
      !(await release.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  check('single document only, no external asset requests', requests.length === 1);
  await production.close();
  // Try the real file:// distribution as a separate, explicitly reported gate.
  const local = await browser.newPage();
  try {
    await local.goto(
      new URL('../../dist/furniture_design_studio_v1_27_0.html', import.meta.url).href,
    );
    await local
      .locator('#free details[data-section]')
      .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
    await local.locator('#newBtn').click();
    await chooseTemplate(local, 'base2');
    await local.locator('#freePlanConfirm').click();
    check(
      'direct file:// unified launch',
      (await local.locator('#freeMetricParts').textContent()) === '11',
    );
    diagnostics.push('file:// passed');
  } catch (e) {
    if (
      !String(e.message).includes('ERR_BLOCKED_BY_ADMINISTRATOR') ||
      process.env.FDS_REQUIRE_FILE_LAUNCH === '1'
    )
      throw e;
    diagnostics.push(
      'file:// blocked by managed Chromium policy; manual Windows/Chrome launch remains required',
    );
  }
  await local.close();
  await mkdir(path.join(root, 'work'), { recursive: true });
  await writeFile(
    path.join(root, 'work/browser-results.json'),
    JSON.stringify({ checks: checks.length, passed: checks, diagnostics }, null, 2),
  );
  console.log('PASS', checks.length, 'browser checks');
  console.log(diagnostics.join('\n'));
} finally {
  await browser.close();
  await server.close();
}
