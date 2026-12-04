import { applyCell, confirmPlan } from './helpers.mjs';
import { customizeCell } from './helpers.mjs';
import { deskAreas } from '../../src/engine/desk-cells.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet, bindFreeMaterials } from '../../src/engine/material-binding.js';
import { fromCabinetDocument, freeRegions } from '../../src/engine/free-layout.js';
import { setInternalDrawers } from '../../src/engine/design-components.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
const built = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const eq = (a, b, msg) => {
  assert.deepEqual(a, b, msg);
  checks++;
};
const upload = (s) => ({
  name: 'synthetic.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
});
async function session(url, offline) {
  const c = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  if (offline) await c.setOffline(true);
  const p = await c.newPage(),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    alerts.push(d.message());
    await d.accept();
  });
  await p.goto(url);
  await p.locator('#newBtn').click();
  await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  return { c, p, errors, alerts };
}
async function save(p) {
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('Synthetic repair');
  const e = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  return JSON.parse(await fs.readFile(await (await e).path(), 'utf8')).item.state;
}
async function confirm(p) {
  await confirmPlan(p);
}
async function desk(url, offline) {
  const { c, p, errors } = await session(url, offline);
  try {
    const d = createTemplateDesign('studyDeskDrawBoth');
    d.model.workshopVersion = 1;
    // Historical independent thickness customizations remain intact after removing duplicate inputs.
    for (const side of ['left', 'right'])
      Object.assign(d.model.deskCells[side], { drawerT: 16, drawerBottomT: 6 });
    await p.locator('#freeImportFile').setInputFiles(upload(fromCabinetDocument(d)));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
    eq(
      await p
        .locator('#deskSettings [data-dcell]')
        .evaluateAll((xs) => xs.filter((x) => x.dataset.dcell.includes('${prefix}')).length),
      0,
      'no literal bindings',
    );
    const fields = {
      slideClearance: 14,
      drawerT: 16,
      drawerBottomT: 6,
      faceGap: 4,
      drawerDepth: 450,
      drawerRearClearance: 40,
      drawerTopOffset: 35,
      drawerBottomOffset: 35,
    };
    const fieldIds = {
      slideClearance: 'freeCellSlide',
      drawerT: 'freeCellDrawerT',
      drawerBottomT: 'freeCellBottomT',
      faceGap: 'freeCellBetweenGap',
      drawerDepth: 'freeCellDepth',
      drawerRearClearance: 'freeCellRear',
      drawerTopOffset: 'freeCellTopOffset',
      drawerBottomOffset: 'freeCellBottomOffset',
    };
    const sideOption = async (side) =>
      deskAreas(fromCabinetDocument(d)).find((a) => a.deskSide === side).id;
    for (const side of ['left', 'right']) {
      await p.locator('#freeSpaceTarget').selectOption(await sideOption(side));
      for (const [key, value] of Object.entries(fields)) {
        const selector = '#' + fieldIds[key];
        if (['drawerT', 'drawerBottomT'].includes(key)) {
          eq(Number(await p.locator(selector).inputValue()), value, 'legacy thickness retained');
          continue;
        }
        await customizeCell(p, fieldIds[key]);
        await p.locator(selector).fill(String(value));
        await p.locator(selector).dispatchEvent('change');
        eq(Number(await p.locator(selector).inputValue()), value, `${side}:${key}`);
      }
      await applyCell(p);
      await confirm(p);
    }
    let s = await save(p);
    for (const side of ['left', 'right'])
      for (const [key, value] of Object.entries(fields))
        eq(s.sourceDocument.model.deskCells[side][key], value);
    eq(Object.keys(s.sourceDocument.model.deskCells).sort(), ['left', 'right']);
    for (const letter of ['L', 'R']) {
      const b = s.panels.find((x) => x.id === `TP_deskPed${letter}Box0SideL`);
      const other = s.panels.find((x) => x.id === `TP_deskPed${letter}Box0SideR`);
      eq(other.x + other.w - b.x, 316, 'independent expected box width after14mm clearance');
      eq(b.w, 16);
      eq(b.d, 450);
      eq(s.panels.find((x) => x.id === `TP_deskPed${letter}Box0Bottom`).h, 6);
    }
    await p.locator('#freeImportFile').setInputFiles(upload(s));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
    for (const side of ['left', 'right']) {
      await p.locator('#freeSpaceTarget').selectOption(await sideOption(side));
      for (const [key, value] of Object.entries(fields))
        eq(Number(await p.locator('#' + fieldIds[key]).inputValue()), value);
    }
    const legacy = fromCabinetDocument(d);
    legacy.sourceDocument.model.deskCells['${prefix}slideClearance'] = {
      mode: 'open',
      undefined: 14,
    };
    const legacyCells = structuredClone(legacy.sourceDocument.model.deskCells);
    await p.locator('#freeImportFile').setInputFiles(upload(legacy));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
    eq((await p.locator('#deskSettings').textContent()).includes('حقول قديمة غير مرتبطة'), true);
    eq(
      (await save(p)).sourceDocument.model.deskCells,
      legacyCells,
      'do not guess or delete historic malformed metadata',
    );
    eq(errors, []);
  } finally {
    await c.close();
  }
}
async function inner(url, offline) {
  const { c, p, errors, alerts } = await session(url, offline);
  try {
    const cat = initialCatalog();
    let s = fromCabinetDocument(defaultBindCabinet(createCatalogTemplate('base1'), cat));
    const id = freeRegions(s)[0].id,
      cfg = {
        count: 2,
        left: 25,
        right: 0,
        recess: 3,
        slide: 14,
        rear: 45,
        topOffset: 20,
        bottomOffset: 25,
        heights: '',
        bottomMode: 'groove',
        bottomGroove: 8,
        bottomRise: 10,
        depth: 400,
        betweenGap: 4,
      };
    s = setInternalDrawers(s, id, cfg);
    await p.locator('#freeImportFile').setInputFiles(upload(s));
    await p.locator('#freeSpaceTarget').selectOption(id);
    await p.locator('#freeSpaceTarget').dispatchEvent('change');
    for (const [k, v] of Object.entries({ Slide: 14, Rear: 45, Top: 20, Bottom: 25 }))
      eq(Number(await p.locator('#advInner' + k).inputValue()), v);
    const unit = (state) => ({
        id: 'u',
        code: 'U01',
        name: 'Synthetic',
        revision: 1,
        data: { documentType: 'free', state },
      }),
      project = { id: 'p', code: 'P001', name: 'Synthetic', units: [], orders: [] };
    const rows = collectWorkspaceCuts(project, unit(s));
    await p.locator('#advInnerApply').click();
    await confirm(p);
    let next = await save(p);
    eq(
      collectWorkspaceCuts(project, unit(next)),
      rows,
      'no-op preserves all cuts and hidden depth',
    );
    eq(next.designerTools.innerDrawers[0].depth, 400);
    eq(next.designerTools.innerDrawers[0].betweenGap, 4);
    await p.locator('#advInnerCount').fill('1');
    await p.locator('#advInnerApply').click();
    await confirm(p);
    next = await save(p);
    for (const k of ['slide', 'rear', 'topOffset', 'bottomOffset', 'depth', 'betweenGap'])
      eq(next.designerTools.innerDrawers[0][k], cfg[k]);
    await p.locator('#freeViewUndo').click();
    eq(await p.locator('#advInnerCount').inputValue(), '2');
    await p.locator('#freeViewRedo').click();
    eq(await p.locator('#advInnerCount').inputValue(), '1');
    // Switch a fully specified existing profile through the actual assembly chooser.
    let prof = fromCabinetDocument(defaultBindCabinet(createCatalogTemplate('base1'), cat));
    const old = structuredClone(prof.accessorySet);
    old.slide = {
      ...old.slide,
      code: 'ACC-9000',
      mounting: {
        version: 1,
        reference: 'Synthetic old profile',
        sideClearance: 12.5,
        rearClearance: 30,
      },
    };
    prof = bindFreeMaterials(prof, prof.materialSet, old);
    prof = setInternalDrawers(prof, freeRegions(prof)[0].id, { ...cfg, slide: 12.5 });
    const fresh = {
      ...old.slide,
      code: 'ACC-9001',
      name: 'Synthetic new profile',
      mounting: {
        version: 1,
        reference: 'Synthetic new profile',
        sideClearance: 14,
        rearClearance: 35,
      },
    };
    cat.accessories.push(old.slide, fresh);
    await p.evaluate(
      (cat) => localStorage.setItem('furnitureStudioMaterialsV1', JSON.stringify(cat)),
      cat,
    );
    await p.reload();
    await p.locator('#newBtn').click();
    await p.locator('#freeImportFile').setInputFiles(upload(prof));
    await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
    await p.locator('#assemblyAccessories').evaluate((el) => (el.open = true));
    await p.locator('#accessoryGroup_slide').selectOption('ACC-9001');
    await p.locator('#applyAssemblyMaterials').click();
    await confirm(p);
    next = await save(p);
    eq(next.accessorySet.slide.code, 'ACC-9001');
    eq(next.designerTools.innerDrawers[0].slide, 14);
    eq(next.designerTools.innerDrawers[0].rear, 45);
    eq(next.designerTools.innerDrawers[0].id, prof.designerTools.innerDrawers[0].id);
    assert.ok(prepareManufacturing(project, [unit(next)], cat).ok);
    checks++;
    await p.locator('#freeViewUndo').click();
    eq((await save(p)).accessorySet.slide.code, 'ACC-9000');
    await p.locator('#freeViewRedo').click();
    eq((await save(p)).accessorySet.slide.code, 'ACC-9001');
    eq(errors, []);
    eq(
      alerts.filter((x) => !x.includes('تم حفظ التصميم') && !x.includes('استبدال التصميم المفتوح')),
      [],
    );
  } finally {
    await c.close();
  }
}
try {
  const http = server.url + '/dist/furniture_design_studio_v1_24_0.html';
  await desk(http, false);
  await inner(http, false);
  let direct = true;
  const probe = await browser.newPage();
  try {
    await probe.goto(pathToFileURL(built).href);
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('Audit repairs file:// blocked locally; CI required');
    } else throw e;
  }
  await probe.close();
  if (direct) {
    await desk(pathToFileURL(built).href, true);
    await inner(pathToFileURL(built).href, true);
    console.log(
      'Audit repairs file:// S01/S02/S03 correct values, cuts, profile transition and undo passed',
    );
  }
  console.log('PASS', checks, 'audit repair production browser checks');
} finally {
  await browser.close();
  await server.close();
}
