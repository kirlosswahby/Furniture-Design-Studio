import { hasNestingFeatures } from '../../src/domain/nesting-features.js';
import { hasDrawerGroove } from '../../src/domain/drawer-bottom.js';
import { applyCell, confirmPlan } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { fromCabinetDocument, freeSpaces, freeRegions } from '../../src/engine/free-layout.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { validateSheetPlan, nestOrder } from '../../src/engine/nesting.js';
import {
  createProjectRoom,
  addRoomUnit,
  setRoomPose,
} from '../../src/application/room-workspace.js';
import {
  decodeFreeBackup,
  decodeProjectBackup,
  decodeLibraryBackup,
} from '../../src/storage/backups.js';
const production = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert.ok(v, m);
  checks++;
};
const catalogue = initialCatalog();
const bound = (id) => defaultBindCabinet(createCatalogTemplate(id), catalogue);
const upload = (name, d) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(d)),
});
async function pageAt(url, offline) {
  const c = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1700, height: 1100 },
  });
  if (offline) await c.setOffline(true);
  const p = await c.newPage(),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined);
  });
  await p.goto(url);
  return { c, p, errors, alerts };
}
async function downloaded(p, action) {
  const event = p.waitForEvent('download');
  await action();
  return JSON.parse(await fs.readFile(await (await event).path(), 'utf8'));
}
async function openDetails(p) {
  await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
}
async function selectSpace(p, id) {
  await p.locator('#freeSpaceTarget').selectOption(id);
  await p.locator('#freeSpaceTarget').dispatchEvent('change');
}
async function confirm(p) {
  await confirmPlan(p);
}
async function save(p, name) {
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill(name);
  await p.locator('#freeSaveLibrary').check();
  return downloaded(p, () => p.locator('#freeSaveForm button[type=submit]').click());
}
async function designScenario(url, offline) {
  const { c, p, errors, alerts } = await pageAt(url, offline);
  try {
    const d = bound('base2');
    d.model.W = 900;
    let s = fromCabinetDocument(d);
    const first = freeSpaces(s)[0].id;
    await p.locator('#newBtn').click();
    await p
      .locator('#freeImportFile')
      .setInputFiles(upload('synthetic-free.json', { freeDesignerVersion: 14, state: s }));
    await openDetails(p);
    await selectSpace(p, first);
    await p.locator('#advCellW').fill('400');
    await p.locator('#advLockW').check();
    await p.locator('#advSetW').click();
    await confirm(p);
    await p.locator('#freeW').fill('1100');
    await p.locator('#freeW').dispatchEvent('change');
    await confirm(p);
    check(
      +(await p.locator('#advCellW').inputValue()) === 400,
      'public lock survives whole-unit resize',
    );
    await p.locator('#designerMore').evaluate((el) => (el.open = true));
    await p.locator('#advMeasureOpen').click();
    await p.locator('#advMeasureA').selectOption('TP_left');
    await p.locator('#advMeasureB').selectOption('TP_divider0');
    await p.locator('#advMeasureAxis').selectOption('x');
    check(
      (await p.locator('#advMeasureResult').textContent()).includes('400.00'),
      'measurement reads actual two support planes',
    );
    await p.locator('#advMeasureValue').fill('420');
    await p.locator('#advMeasureApply').click();
    check(
      !(await p.locator('#freePlan').evaluate((d) => d.open)),
      'measurement cannot violate a locked opening',
    );
    await p.locator('#advMeasureClose').click();
    await selectSpace(p, 'SOURCE_0');
    await p.locator('#freeShelfCount').fill('2');
    await p.locator('#freeAddShelves').evaluate((e) => {
      const d = e.closest('.card').querySelector(':scope > details');
      if (d) d.open = true;
    });
    await p.locator('#freeAddShelves').click();
    await confirm(p);
    await selectSpace(p, 'SOURCE_0');
    await p.locator('#advComponentName').fill('Synthetic door and two shelves');
    await p.locator('#advComponentSave').click();
    const componentBackup = await downloaded(p, () => p.locator('#advComponentExport').click());
    check(
      componentBackup.components[0].shelves === 2,
      'component library captures actual shelf arrangement',
    );
    await p.locator('#advComponentFile').setInputFiles(upload('components.json', componentBackup));
    await p.waitForFunction(() => document.querySelectorAll('#advComponents option').length === 2);
    check(
      (await p.locator('#advComponents option').count()) === 2,
      'component backup imports as independent entries',
    );
    await selectSpace(p, 'SOURCE_1');
    await p.locator('#advComponentApply').click();
    await confirm(p);
    check(
      (await p.locator('#freeParts [data-free-part]').count()) > 12,
      'component adds actual independent pieces',
    );
    await p.locator('#advMirror').click();
    await confirm(p);
    let exported = await save(p, 'Designer 19 synthetic');
    s = decodeFreeBackup(JSON.stringify(exported));
    check(
      exported.freeDesignerVersion ===
        (hasRefinements(exported) ? 18 : hasDesignOptions(exported) ? 17 : 15),
      'advanced unit uses protected JSON envelope15',
    );
    const lock = s.designerTools.locks[0],
      areas = freeSpaces(s);
    check(lock.bounds.right === '$right', 'mirror transfers opening lock to opposite side');
    const leaf = areas.find((a) => Math.abs(a.w - 400) < 0.02);
    check(!!leaf, 'mirrored clear opening still 400mm');
    await selectSpace(p, leaf.id);
    await p.locator('#advInnerCount').fill('1');
    await p.locator('#advInnerLeft').fill('25');
    await p.locator('#advInnerRight').fill('0');
    await p.locator('#advInnerRecess').fill('3');
    await p.locator('#advInnerApply').click();
    await confirm(p);
    await p.locator('#designerMore').evaluate((el) => (el.open = true));
    await p.locator('#advDoorsOnly').click();
    await p.locator('#designerMore').evaluate((el) => (el.open = true));
    await p.locator('#advInnerView').click();
    check(
      await p.locator('#advInnerView').isVisible(),
      'separate front/drawer presentation controls appear for internal drawers',
    );
    exported = await save(p, 'Designer 19 synthetic');
    s = decodeFreeBackup(JSON.stringify(exported));
    check(
      s.panels.filter((q) => q.meta?.innerDrawer).length === 5,
      'one internal box has five real boards and no external drawer face',
    );
    const fronts = s.panels.filter((q) => q.meta?.role === 'face');
    check(fronts.length === 2, 'external doors remain after adding internal drawer');
    await openDetails(p);
    await p.locator(`[data-free-part="${fronts[0].id}"]`).click();
    await p.locator(`[data-free-part="${fronts[1].id}"]`).click({ modifiers: ['Control'] });
    await p.locator('#advGrainAxis').selectOption('W');
    await p.locator('#advGrainApply').click();
    await confirm(p);
    exported = await save(p, 'Designer 19 synthetic');
    s = decodeFreeBackup(JSON.stringify(exported));
    check(
      s.designerTools.grainGroups[0].parts.length === 2,
      'Ctrl-selected fronts form a persisted grain group',
    );
    const original = JSON.stringify(s);
    await p.reload();
    await p.locator('#newBtn').click();
    await openDetails(p);
    check(
      +(await p.locator('#freeW').inputValue()) === 1100,
      'advanced draft survives full reload',
    );
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#projectsBtn').click();
    await p.locator('#newProjectName').fill('Designer 19 project');
    await p.locator('#createProject').click();
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#newBtn').click();
    await p.locator('#workspaceProject').click();
    await p.locator('[data-screen=factory]:visible').first().click();
    await p.locator('#createOrder').click();
    const projects = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1')));
    let project = (await projects())[0],
      o = project.orders[0];
    check(!!o, 'advanced geometry issues an actual manufacturing order');
    check(
      o.parts.filter((r) => r.grainMatch).length === 2,
      'order captures physical grain group members',
    );
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
    await p.locator('#nestAudit').waitFor({ state: 'visible' });
    project = (await projects())[0];
    o = project.orders[0];
    validateSheetPlan(o.layouts, o.parts, o.settings);
    check(
      o.layouts.length > 0,
      'actual offline-capable worker returns a valid atomic guillotine plan',
    );
    const row = o.parts.find((r) => r.grainMatch);
    await p.locator(`[data-ftrace="${row.code}"]`).click();
    check(
      (await p.locator('#partTraceDialog').textContent()).includes(row.code),
      'cut-list trace opens captured identity',
    );
    await p.locator('#partTraceSheet').click();
    check(
      (await p.locator(`[data-nest-part="${row.code}"]`).getAttribute('stroke')) === '#dc178c',
      'trace highlights exact nesting placement',
    );
    await p.locator(`[data-nest-part="${row.code}"]`).click();
    await p.locator('#layoutEdges').click();
    await p.locator('#factoryEdgeTrace').click();
    await p.locator('#partTraceDesign').click();
    check(
      (await p.locator('#fpName').inputValue()).length > 0,
      'sheet trace opens current design and selects the part',
    );
    const frozen = JSON.stringify(o);
    await openDetails(p);
    await p.locator('#freeW').fill('1150');
    await p.locator('#freeW').dispatchEvent('change');
    await confirm(p);
    await p.locator('#workspaceSaveProject').click();
    project = (await projects())[0];
    check(
      JSON.stringify(project.orders[0]) === frozen,
      'subsequent parametric edit leaves captured cuts and grain layout unchanged',
    );
    await p.locator('[data-screen=factory]:visible').first().click();
    await p.locator(`[data-ftrace="${row.code}"]`).click();
    check(
      (await p.locator('#partTraceRevision').textContent()).includes('تغيّر'),
      'trace identifies stale captured revision without rewriting it',
    );
    await p.locator('#partTraceClose').click();
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#projectsBtn').click();
    const backup = await downloaded(p, () => p.locator('#projectExport').click());
    check(
      backup.projectVersion ===
        (hasNestingFeatures(backup.projects)
          ? 16
          : hasRefinements(backup)
            ? 14
            : hasDesignOptions(backup)
              ? 13
              : hasDrawerGroove(backup)
                ? 12
                : 11),
      'project export protects drawer groove semantics',
    );
    check(
      decodeProjectBackup(JSON.stringify(backup))[0].orders.length === 1,
      'project round trip retains matched captured order',
    );
    check(!errors.length, errors.join(';'));
    check(original.length > 1000, 'exercise complete persisted geometry');
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#libraryBtn').click();
    const lib = await downloaded(p, () => p.locator('#exportLibrary').click());
    check(
      lib.libraryVersion ===
        (hasRefinements(lib) ? 11 : hasDesignOptions(lib) ? 10 : hasDrawerGroove(lib) ? 9 : 8),
      'actual library producer chooses groove envelope9',
    );
    check(
      decodeLibraryBackup(JSON.stringify(lib)).some(
        (i) => i.state?.designerTools?.grainGroups.length,
      ),
      'library round trip retains all advanced state',
    );
  } finally {
    await c.close();
  }
}
async function roomScenario(url, offline) {
  const { c, p, errors } = await pageAt(url, offline);
  try {
    let project = createProjectRoom({ ...baseProject() }, 'R', 'Installation room');
    for (let i = 0; i < 2; i++) {
      project = addRoomUnit(
        project,
        'R',
        { documentType: 'free', state: fromCabinetDocument(bound('base1')) },
        'Unit ' + i,
        { unit: 'U' + i, instance: 'I' + i },
      );
      project = setRoomPose(project, 'R', 'I' + i, { x: i * 450, y: 0, z: 0 });
    }
    const rows = collectWorkspaceCuts(project, project.units[0]);
    const settings = {
      stock: stockFromParts(rows),
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 10,
      grainLock: false,
      mode: 'workshop',
    };
    project.orders = [
      {
        id: 'captured',
        code: 'M001',
        projectCode: project.code,
        projectName: project.name,
        date: '2026-11-25T00:00:00Z',
        units: [{ id: 'U0', code: project.units[0].code, name: 'Unit 0', revision: 1 }],
        parts: rows,
        settings,
        layouts: nestOrder(rows, settings),
      },
    ];
    await p.locator('#projectsBtn').click();
    await p.locator('#projectFile').setInputFiles(
      upload('room.json', {
        projectVersion: hasNestingFeatures([project])
          ? 16
          : hasRefinements(project)
            ? 14
            : hasDesignOptions(project)
              ? 13
              : 10,
        projects: [project],
      }),
    );
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1') || '[]').length === 1,
    );
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#roomsBtn').click();
    await p.locator('#roomInstallation').evaluate((d) => (d.open = true));
    const originalOrder = await p.evaluate(() =>
      JSON.stringify(JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders),
    );
    await p.locator('#installType').selectOption('endPanel');
    await p.locator('#installH').fill('720');
    await p.locator('#installX').fill('2500');
    await p.locator('#installZ').fill('800');
    await p.locator('#installAdd').click();
    const read = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0]);
    let current = await read();
    check(current.units.length === 3, 'room adds a real separately coded end panel');
    check(
      current.units.at(-1).data.state.W === 18,
      'end-panel display and cut dimensions use actual 18mm thickness',
    );
    await p.locator('#installType').selectOption('sharedPlinth');
    for (const [id, v] of [
      ['W', '900'],
      ['H', '150'],
      ['D', '18'],
      ['X', '0'],
      ['Y', '0'],
      ['Z', '50'],
    ])
      await p.locator('#install' + id).fill(v);
    await p.locator('#installReplace').selectOption(['U0', 'U1']);
    await p.locator('#installAdd').click();
    current = await read();
    check(current.units.length === 4, 'shared plinth becomes one physical manufacturing unit');
    check(
      current.units
        .slice(0, 2)
        .every((u) => !u.data.state.panels.some((p) => p.templateId === 'plinthFront')),
      'explicit replacement removes old fronts exactly once',
    );
    await p.locator('#roomViewUndo').click();
    current = await read();
    check(
      current.units.length === 3 &&
        current.units
          .slice(0, 2)
          .every((u) => u.data.state.panels.some((p) => p.templateId === 'plinthFront')),
      'room undo restores replaced boards and removes shared panel',
    );
    await p.locator('#roomViewRedo').click();
    check(
      (await p.evaluate(() =>
        JSON.stringify(JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders),
      )) === originalOrder,
      'plinth replacement, undo and redo preserve captured orders',
    );
    const backup = await downloaded(p, () => p.locator('#roomExport').click());
    check(
      backup.projectVersion ===
        (hasNestingFeatures(backup.projects)
          ? 16
          : hasRefinements(backup)
            ? 14
            : hasDesignOptions(backup)
              ? 13
              : 11),
      'room export uses same feature envelope11',
    );
    check(
      decodeProjectBackup(JSON.stringify(backup))[0].units.length === 4,
      'installation material and geometry survive project round trip',
    );
    check(!errors.length, errors.join(';'));
  } finally {
    await c.close();
  }
}
function baseProject() {
  return { id: 'synthetic', code: 'P001', name: 'Synthetic installation', units: [], orders: [] };
}
try {
  await designScenario(server.url + '/dist/furniture_design_studio_v1_26_1.html', false);
  await roomScenario(server.url + '/dist/furniture_design_studio_v1_26_1.html', false);
  let direct = true;
  const probe = await browser.newPage();
  try {
    await probe.goto(pathToFileURL(production).href);
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('Designer tools file:// blocked by managed policy; CI required');
    } else throw e;
  }
  await probe.close();
  if (direct) {
    await designScenario(pathToFileURL(production).href, true);
    await roomScenario(pathToFileURL(production).href, true);
    console.log('Designer tools file:// all eight feature workflows and worker passed');
  }
  console.log('PASS', checks, 'designer flexibility, installation and trace browser checks');
} finally {
  await browser.close();
  await server.close();
}
