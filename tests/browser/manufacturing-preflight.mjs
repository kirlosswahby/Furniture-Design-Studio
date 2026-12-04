import { applyCell, confirmPlan } from './helpers.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { nestOrder } from '../../src/engine/nesting.js';
const production = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert.ok(v, m);
  checks++;
};
function sample() {
  const data = defaultBindCabinet(createCatalogTemplate('base1'), initialCatalog()),
    d = structuredClone(data);
  d.model.mount = 'inset';
  const bad = fromCabinetDocument(d),
    f = bad.layout.boards.find((p) => p.meta?.role === 'face');
  f.binding = 'fixed';
  f.x -= 1;
  const p = {
    id: 'project-preflight',
    code: 'P001',
    name: 'Synthetic preflight',
    units: [
      { id: 'one', code: 'U01', name: 'Valid unit', revision: 1, data },
      {
        id: 'two',
        code: 'U02',
        name: 'One millimetre gap',
        revision: 1,
        data: { documentType: 'free', state: bad },
      },
      {
        id: 'three',
        code: 'U03',
        name: 'Generic drawer',
        revision: 1,
        data: defaultBindCabinet(createCatalogTemplate('drawer3'), initialCatalog()),
      },
    ],
    orders: [],
  };
  const rows = collectWorkspaceCuts(p, p.units[0]),
    settings = {
      stock: stockFromParts(rows),
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 10,
      grainLock: false,
      mode: 'workshop',
    };
  p.orders.push({
    id: 'old',
    code: 'M001',
    projectCode: p.code,
    projectName: p.name,
    date: '2026-11-19T00:00:00Z',
    units: [{ id: 'one', code: 'U01', name: 'Valid unit', revision: 1 }],
    parts: rows,
    accessories: [],
    settings,
    layouts: nestOrder(rows, settings),
    layoutSummary: null,
  });
  return p;
}
async function run(url, offline = false) {
  const ctx = await browser.newContext({
    viewport: { width: 1550, height: 1050 },
    acceptDownloads: true,
  });
  if (offline) await ctx.setOffline(true);
  const p = await ctx.newPage(),
    alerts = [],
    errors = [];
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept();
  });
  p.on('pageerror', (e) => errors.push(e.message));
  try {
    await p.goto(url);
    await p.locator('#projectsBtn').click();
    await p.locator('#projectFile').setInputFiles({
      name: 'preflight.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ projectVersion: 12, projects: [sample()] })),
    });
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1') || '[]').length === 1,
    );
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#factoryBtn').click();
    const read = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1')));
    const before = await read(),
      old = JSON.stringify(before[0].orders[0]);
    // Old valid plans lacking new search defaults still print, without changing the capture.
    const popup = p.waitForEvent('popup');
    await p.locator('#factorySheetPrint').click();
    const printed = await popup;
    await printed.close();
    check(
      JSON.stringify((await read())[0].orders[0]) === old,
      'old valid plan is printable and immutable',
    );
    await p.locator('#createOrder').click();
    check(
      alerts.at(-1).includes('[CLEARANCE]'),
      'actual order button rejects 1mm gap despite no overlap',
    );
    check(
      JSON.stringify(await read()) === JSON.stringify(before),
      'rejected issue writes no project or order data',
    );
    await p.locator('#factoryUnits input[data-funit="U02"]').uncheck();
    await p.locator('#createOrder').click();
    let projects = await read(),
      order = projects[0].orders.at(-1);
    check(projects[0].orders.length === 2, 'valid cabinet plus generic drawer issue normally');
    check(order.units.length === 2, 'only selected units are issued');
    check(
      order.parts.length > 15,
      'generic slide without supplier patterns does not block drawer cuts',
    );
    check(JSON.stringify(projects[0].orders[0]) === old, 'new issue never changes old order');
    await p.locator('#optimizeSheets').click();
    await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
    await p.locator('#nestAudit').waitFor({ state: 'visible' });
    projects = await read();
    order = projects[0].orders.at(-1);
    if (!order.layouts.length)
      console.log(
        'PRE_FIX_ORDER_SELECTION',
        JSON.stringify({
          selected: await p.locator('#factoryOrder').inputValue(),
          meta: await p.locator('#orderMeta').textContent(),
          orders: projects[0].orders.map((o) => ({
            id: o.id,
            code: o.code,
            layouts: o.layouts.length,
          })),
          progress: await p.locator('#nestProgress').textContent(),
          alerts,
        }),
      );
    check(order.layouts.length > 0, 'new order nests through offline-capable worker');
    const validPopup = p.waitForEvent('popup');
    await p.locator('#factorySheetPrint').click();
    await (await validPopup).close();
    checks++;
    await p.locator('#sheetKerf').fill('4');
    await p.locator('#sheetKerf').dispatchEvent('change');
    await p.locator('#factorySheetPrint').click();
    check(alerts.at(-1).includes('إعدادات القص تغيّرت'), 'stale kerf cannot export old plan');
    await p.locator('#sheetKerf').fill('3');
    await p.locator('#sheetKerf').dispatchEvent('change');
    // Storage corruption simulates an old externally edited captured plan, then use real UI export.
    await p.evaluate(() => {
      const key = 'furnitureStudioProjectsV1',
        a = JSON.parse(localStorage.getItem(key));
      a[0].orders.at(-1).layouts[0].placements[0].L -= 1;
      localStorage.setItem(key, JSON.stringify(a));
    });
    await p.locator('#factorySheetPrint').click();
    check(
      alerts.at(-1).includes('لا يمكن تصدير خطة القص'),
      'damaged captured plan is rejected at print/export',
    );
    const event = p.waitForEvent('download');
    await p.locator('#factoryExportCsv').click();
    const csv = await fs.readFile(await (await event).path(), 'utf8');
    check(
      csv.includes('الكود'),
      'valid cut-list CSV still exports independently of damaged nesting',
    );
    // Open the clearance-invalid design: editing, undo and project save remain available.
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#projectsBtn').click();
    await p.locator('[data-editunit]').nth(1).click();
    await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
    const initial = await p.locator('#freeW').inputValue();
    await p.locator('#freeW').fill(String(+initial + 100));
    await p.locator('#freeW').dispatchEvent('change');
    await confirmPlan(p);
    await p.locator('#freeViewUndo').click();
    check(
      (await p.locator('#freeW').inputValue()) === initial,
      'undo remains available on a preflight-invalid design',
    );
    await p.locator('#freeViewRedo').click();
    check(
      (await p.locator('#freeW').inputValue()) === String(+initial + 100),
      'redo remains available',
    );
    await p.locator('#workspaceSaveProject').click();
    projects = await read();
    check(
      projects[0].units[1].revision === 2,
      'clearance-invalid design can still be saved for correction',
    );
    check(JSON.stringify(projects[0].orders[0]) === old, 'editing and saving preserve old orders');
    check(!errors.length, errors.join(';'));
  } finally {
    await ctx.close();
  }
}
try {
  await run(server.url + '/dist/furniture_design_studio_v1_25_1.html');
  const probe = await browser.newPage();
  let blocked = false;
  try {
    await probe.goto(pathToFileURL(production).href);
  } catch (e) {
    if (!process.env.FDS_REQUIRE_FILE_LAUNCH && String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR'))
      blocked = true;
    else throw e;
  }
  await probe.close();
  if (blocked) {
    if (process.env.FDS_REQUIRE_FILE_LAUNCH === '1') throw Error('file:// release gate blocked');
    console.log('Preflight file:// blocked by managed policy; CI required');
  } else {
    await run(pathToFileURL(production).href, true);
    console.log('Preflight file:// offline issue, measured clearance and nesting export passed');
  }
  console.log('PASS', checks, 'manufacturing preflight browser checks');
} finally {
  await browser.close();
  await server.close();
}
