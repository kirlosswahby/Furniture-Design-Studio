import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { startServer, launchBrowser, chooseTemplate, root } from '../../browser/helpers.mjs';
import { createCatalogTemplate } from '../../../src/domain/kitchen.js';
import { initialCatalog } from '../../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../../src/engine/material-binding.js';
import { fromCabinetDocument, freeRegions, freeSpaces } from '../../../src/engine/free-layout.js';
import { setInternalDrawers } from '../../../src/engine/design-components.js';
const server = await startServer(),
  browser = await launchBrowser(),
  results = [];
let checks = 0;
const upload = (s) => ({
  name: 'synthetic.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
});
const make = (id) =>
  fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), initialCatalog()));
async function session(url, offline) {
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  if (offline) await ctx.setOffline(true);
  const p = await ctx.newPage(),
    errors = [],
    dialogs = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    dialogs.push(d.message());
    await d.accept();
  });
  await p.goto(url);
  await p.locator('#newBtn').click();
  await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  return { ctx, p, errors, dialogs };
}
async function save(p) {
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('Audit synthetic');
  const e = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  return JSON.parse(await fs.readFile(await (await e).path(), 'utf8'));
}
async function desk(url, offline) {
  const { ctx, p, errors, dialogs } = await session(url, offline);
  try {
    await chooseTemplate(p, 'studyDeskDrawBoth');
    await p.locator('#freePlanConfirm').click();
    await p.locator('#workspaceTemplateOptions').click();
    const inputs = await p
      .locator('#deskSettings [data-dcell]')
      .evaluateAll((xs) => xs.map((x) => ({ binding: x.dataset.dcell, value: x.value })));
    const broken = inputs.filter((x) => x.binding.includes('${prefix}'));
    assert.ok(broken.length >= 8);
    checks++;
    const bad = p.locator('#deskSettings [data-dcell$="slideClearance"]').first();
    const before = await bad.inputValue();
    await bad.fill('14');
    await bad.dispatchEvent('change');
    const after = await p
      .locator('#deskSettings [data-dcell$="slideClearance"]')
      .first()
      .inputValue();
    assert.equal(after, before);
    checks++;
    await p.locator('#workspaceTemplateApply').click();
    await p.locator('#freePlanConfirm').click();
    const exported = await save(p);
    const s = exported.item.state,
      side = s.panels.find((x) => x.id === 'TP_deskPedLBox0SideL'),
      right = s.panels.find((x) => x.id === 'TP_deskPedLBox0SideR');
    const actual = right.x + right.w - side.x;
    const leftArea = freeSpaces(s).find((x) => x.deskSide === 'left');
    await p.locator('#freeSpaceTarget').selectOption(leftArea.id);
    await p.locator('#freeSpaceTarget').dispatchEvent('change');
    await p.locator('#freeCellSlide').fill('14');
    await p.locator('#freeCellSlide').dispatchEvent('change');
    await p.locator('#freeCellApply').click();
    await p.locator('#freePlanConfirm').click();
    const alternate = (await save(p)).item.state;
    const al = alternate.panels.find((x) => x.id === 'TP_deskPedLBox0SideL'),
      ar = alternate.panels.find((x) => x.id === 'TP_deskPedLBox0SideR');
    assert.equal(ar.x + ar.w - al.x, actual - 3);
    checks++;
    results.push({
      id: 'S01',
      transport: offline ? 'offline-file' : 'http',
      brokenBindings: broken,
      before,
      requested: 14,
      displayAfter: after,
      actualBoxWidth: actual,
      expectedBoxWidth: actual - 3,
      alternatePathBoxWidth: ar.x + ar.w - al.x,
      exportedDeskKeys: Object.keys(s.sourceDocument.model.deskCells),
      pageErrors: errors,
      dialogs,
    });
    assert.deepEqual(errors, []);
    checks++;
  } finally {
    await ctx.close();
  }
}
async function inner(url, offline) {
  const { ctx, p, errors, dialogs } = await session(url, offline);
  try {
    let s = make('base1');
    const id = freeRegions(s)[0].id;
    s = setInternalDrawers(s, id, {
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
    });
    await p.locator('#freeImportFile').setInputFiles(upload(s));
    await p.locator('#freeSpaceTarget').selectOption(id);
    await p.locator('#freeSpaceTarget').dispatchEvent('change');
    const displayed = await p
      .locator('#advInnerSlide,#advInnerRear,#advInnerTop,#advInnerBottom')
      .evaluateAll((xs) => Object.fromEntries(xs.map((x) => [x.id, Number(x.value)])));
    assert.equal(displayed.advInnerSlide, 12.5);
    assert.equal(displayed.advInnerRear, 30);
    checks += 2;
    const before = s.designerTools.innerDrawers[0];
    const old = s.panels.find((p) => p.meta?.innerDrawer && p.id.endsWith('SideL')),
      oldFloor = s.panels.find((p) => p.meta?.innerDrawer && p.id.endsWith('Bottom'));
    await p.locator('#advInnerApply').click();
    await p.locator('#freePlanConfirm').click();
    const out = await save(p),
      after = out.item.state.designerTools.innerDrawers[0],
      next = out.item.state.panels.find((p) => p.meta?.innerDrawer && p.id.endsWith('SideL'));
    assert.equal(after.slide, 12.5);
    assert.equal(after.rear, 30);
    checks += 2;
    results.push({
      id: 'S02',
      transport: offline ? 'offline-file' : 'http',
      before,
      displayed,
      after,
      sideBefore: { depth: old.d, height: old.h },
      sideAfter: { depth: next.d, height: next.h },
      floorBefore: { width: oldFloor.w, depth: oldFloor.d },
      floorAfter: (() => {
        const b = out.item.state.panels.find((p) => p.meta?.innerDrawer && p.id.endsWith('Bottom'));
        return { width: b.w, depth: b.d };
      })(),
      pageErrors: errors,
      dialogs,
    });
    assert.deepEqual(errors, []);
    checks++;
  } finally {
    await ctx.close();
  }
}
try {
  const http = server.url + '/furniture_design_studio_v1_19_1.html';
  await desk(http, false);
  await inner(http, false);
  let direct = true;
  const probe = await browser.newPage();
  try {
    await probe.goto(pathToFileURL(path.join(root, 'furniture_design_studio_v1_19_1.html')).href);
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('System audit file:// blocked locally; CI required');
    } else throw e;
  }
  await probe.close();
  if (direct) {
    const file = pathToFileURL(path.join(root, 'furniture_design_studio_v1_19_1.html')).href;
    await desk(file, true);
    await inner(file, true);
    console.log('System audit file:// S01/S02 manufacturing UI defects reproduced offline');
  }
  await fs.mkdir('work/system1191', { recursive: true });
  await fs.writeFile('work/system1191/ui.json', JSON.stringify({ checks, results }, null, 2));
  console.log(
    'AUDIT UI',
    checks,
    'observations captured; known failures are reproduced, not fixed',
  );
} finally {
  await browser.close();
  await server.close();
}
