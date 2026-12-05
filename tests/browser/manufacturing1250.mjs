import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import {
  initialCatalog,
  saveCatalogItem,
  stockFromParts,
} from '../../src/domain/material-catalog.js';
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { manufacturingCost } from '../../src/engine/manufacturing-cost.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
let cat = initialCatalog();
cat.woods.forEach((w) => (w.price = 100));
cat.accessories.forEach((a) => (a.price = 10));
for (const finishId of ['solid-white', 'walnut'])
  cat = saveCatalogItem(cat, 'band', {
    name: 'شريط ' + finishId,
    kind: 'edgeBand',
    unit: 'meter',
    lengthMm: null,
    color: '#53616e',
    widthMm: 22,
    thicknessMm: 1,
    finishId,
    price: 5,
    active: true,
  });
const project = {
  id: 'P',
  code: 'P001',
  name: 'Synthetic manufacturing',
  units: [
    { id: 'U', code: 'U01', name: 'Cabinet', revision: 1, data: createCatalogTemplate('base2') },
  ],
  orders: [],
};
const prepared = prepareManufacturing(project, project.units, cat);
assert(prepared.ok);
project.units = prepared.units;
const settings = {
  stock: stockFromParts(prepared.rows),
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 10,
  quality: 'advanced',
  timeMs: 1500,
};
const order = {
  id: 'O',
  code: 'M001',
  projectCode: 'P001',
  projectName: project.name,
  date: '2026-12-04T00:00:00Z',
  units: project.units.map((u) => ({ id: u.id, code: u.code, name: u.name, revision: 1 })),
  parts: prepared.rows,
  accessories: prepared.accessories,
  settings,
  layouts: runNesting(prepared.rows, settings, { iterations: 20, timeMs: Infinity }).layouts,
  layoutSummary: null,
};
project.orders.push(order);
const release = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert(v, m);
  checks++;
};
async function scenario(url, file = false) {
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 1200 },
    acceptDownloads: true,
  });
  const p = await ctx.newPage(),
    errors = [],
    messages = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    messages.push(d.message());
    d.accept();
  });
  await p.addInitScript(
    ({ project, cat }) => {
      if (!localStorage.getItem('furnitureStudioProjectsV1'))
        localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify([project]));
      if (!localStorage.getItem('furnitureStudioMaterialsV1'))
        localStorage.setItem('furnitureStudioMaterialsV1', JSON.stringify(cat));
    },
    { project, cat },
  );
  try {
    if (file) await ctx.setOffline(true);
    await p.goto(url);
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    await p.locator('#manufacturingCost').waitFor();
    const read = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0]);
    let current = await read();
    const total = manufacturingCost(current.orders[0]);
    check(total.nestingReady, 'cost uses validated actual sheets');
    check(
      (await p.locator('#manufacturingCost tbody tr').count()) === total.lines.length,
      'wood/accessories/band summary rendered',
    );
    const band = p.locator('[data-cost-band]').first();
    await band.selectOption({ index: 1 });
    current = await read();
    check(
      Object.values(current.orders[0].costing.bands)[0].unit === 'meter',
      'band assigned actual catalogue metre item',
    );
    await p.locator('[data-cost-fee=cutting]').fill('50');
    await p.locator('[data-cost-fee=cutting]').dispatchEvent('change');
    current = await read();
    check(current.orders[0].costing.extras.cutting === 50, 'cutting fee saved locally to order');
    await p.locator('[data-cost-price]').first().fill('0');
    await p.locator('[data-cost-price]').first().dispatchEvent('change');
    check(
      (await p.locator('#costTotal').textContent()).includes(
        manufacturingCost((await read()).orders[0]).total.toFixed(2),
      ),
      'display total matches separately calculated amount',
    );
    check(
      (await p.evaluate(
        () => JSON.parse(localStorage.getItem('furnitureStudioMaterialsV1')).woods[0].price,
      )) === 100,
      'manual cost does not change catalogue',
    );
    check(
      (await p.locator('#sheetVisuals clipPath').count()) > 0,
      'sheet labels clipped to own rectangle',
    );
    const row =
        current.orders[0].parts.find((r) => r.kind === 'shelf') || current.orders[0].parts[0],
      before = await read();
    await p.locator(`[data-nest-part="${row.code}"]`).click();
    await p.locator('#layoutEdges').click();
    await p.locator('#factoryEdgeDialog').waitFor();
    check(
      (await p.locator('#factoryEdgePiece [data-edge]').count()) === 4,
      'same isolated3D edge controls',
    );
    await p.locator('#factoryEdgeCancel').click();
    check(
      JSON.stringify(await read()) === JSON.stringify(before),
      'cancel changes no project or captured data',
    );
    // Inject only at the browser boundary: production code and its rollback path remain real.
    await p.evaluate(() => {
      const Real = window.Worker;
      window.Worker = class extends Real {
        constructor(...args) {
          super(...args);
          window.costTestWorker = this;
        }
        postMessage(data) {
          if (window.costTestMode === 'pause') return;
          if (window.costTestMode === 'fail') {
            setTimeout(
              () =>
                this.dispatchEvent(
                  new MessageEvent('message', {
                    data: { type: 'error', message: 'Synthetic nesting failure' },
                  }),
                ),
              0,
            );
            return;
          }
          super.postMessage(data);
        }
      };
    });
    for (const mode of ['fail', 'pause', 'stale']) {
      await p.evaluate((mode) => (window.costTestMode = mode === 'stale' ? 'pause' : mode), mode);
      await p.locator(`[data-nest-part="${row.code}"]`).click();
      await p.locator('#layoutEdges').click();
      await p.locator('#factoryEdgePiece [data-edge=left]').click();
      await p.locator('#factoryEdgeApply').click();
      if (mode === 'fail')
        await p.waitForFunction(() =>
          document
            .getElementById('factoryEdgeStatus')
            .textContent.includes('Synthetic nesting failure'),
        );
      if (mode === 'stale') {
        await p.evaluate(() => {
          const a = JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'));
          a[0].name = 'External edit';
          localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify(a));
          window.costTestWorker.dispatchEvent(
            new MessageEvent('message', {
              data: { type: 'error', message: 'Synthetic stale reply' },
            }),
          );
        });
        await p.waitForFunction(() =>
          document.getElementById('factoryEdgeStatus').textContent.includes('تغيّرت'),
        );
        check(
          (await read()).name === 'External edit' && (await read()).orders.length === 1,
          'stale worker cannot overwrite external project change',
        );
      }
      await p.locator('#factoryEdgeCancel').click();
      if (mode !== 'stale')
        check(
          JSON.stringify(await read()) === JSON.stringify(before),
          mode + ' keeps original design/order/layout intact',
        );
      else
        await p.evaluate(
          (before) => localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify([before])),
          before,
        );
    }
    await p.evaluate(() => (window.costTestMode = null));
    await p.locator(`[data-nest-part="${row.code}"]`).click();
    await p.locator('#layoutEdges').click();
    await p.locator('#factoryEdgePiece [data-edge=left]').click();
    await p.locator('#factoryEdgeApply').click();
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders.length === 2,
      {},
      { timeout: 30000 },
    );
    await p.locator('#factoryEdgeDialog').waitFor({ state: 'hidden' });
    current = await read();
    const revised = current.orders[1];
    check(
      JSON.stringify(current.orders[0]) === JSON.stringify(before.orders[0]),
      'original captured order immutable',
    );
    check(current.units[0].revision === 2, 'project unit updated, library untouched');
    const next = revised.parts.find((r) => r.code === row.code);
    check(
      next.finalL === row.finalL &&
        next.finalW === row.finalW &&
        next.edges.left !== row.edges.left,
      'final dimensions fixed, edge changed',
    );
    check(
      next.W === row.W + (row.edges.left ? row.edgeMm : -row.edgeMm),
      'raw dimension deducts band once',
    );
    validateSheetPlan(revised.layouts, revised.parts, revised.settings);
    checks++;
    check(
      messages.some((m) => m.includes('مع ثبات المقاس النهائي')),
      'dimensional confirmation shown',
    );
    check(await p.locator('#factory').isVisible(), 'stays in manufacturing screen');
    await p.locator('#createOrder').click();
    current = await read();
    check(current.orders.length === 3, 'new issuance remains available after a band revision');
    const automatic = manufacturingCost(current.orders[2]);
    check(
      automatic.lines
        .filter((l) => l.band)
        .every((l) => l.price === 5 && l.code.startsWith('ACC-')),
      'new orders capture unambiguous matching band catalogue codes and prices automatically',
    );
    const d = p.waitForEvent('download');
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#projectsBtn').click();
    await p.locator('#projectExport').click();
    const download = await d,
      backup = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    check(backup.projectVersion === 16, 'new issuance protects cost/revision and facade semantics');
    const imported = decodeProjectBackup(JSON.stringify(backup));
    check(
      imported[0].orders[1].costing.extras.cutting === 50,
      'costing and service fee round trip',
    );
    check(imported[0].orders[1].revisionOf === 'M001', 'revision lineage round trip');
    await p.locator('[data-screen=home]:visible').first().click();
    await p.locator('#materialsBtn').click();
    await p.locator('#catalogBandTab').click();
    check((await p.locator('#catalogRows tr').count()) === 2, 'dedicated band catalogue tab');
    await p.locator('#catalogAdd').click();
    await p.locator('#catalogName').fill('شريط اختبار22×2');
    await p.locator('#catalogBandWidth').fill('22');
    await p.locator('#catalogBandThickness').fill('2');
    await p.locator('#catalogBandFinish').selectOption('solid-white');
    await p.locator('#catalogPrice').fill('8');
    await p.locator('#catalogForm button[type=submit]').click();
    await p.locator('#catalogDialog').waitFor({ state: 'hidden' });
    const added = await p.evaluate(() =>
      JSON.parse(localStorage.getItem('furnitureStudioMaterialsV1')).accessories.at(-1),
    );
    check(
      added.kind === 'edgeBand' &&
        added.unit === 'meter' &&
        added.price === 8 &&
        added.thicknessMm === 2,
      'band CRUD saves physical specs and metre price',
    );
    await p.locator(`[data-catalog-edit="${added.code}"]`).click();
    check(
      await p.locator('#catalogBandThickness').isDisabled(),
      'physical band SKU specs protected on price edit',
    );
    await p.locator('#catalogPrice').fill('9');
    await p.locator('#catalogForm button[type=submit]').click();
    await p.locator('#catalogDialog').waitFor({ state: 'hidden' });
    check(
      (await p.evaluate(
        () =>
          JSON.parse(localStorage.getItem('furnitureStudioMaterialsV1')).accessories.at(-1).price,
      )) === 9,
      'catalogue band price editable',
    );
    check(
      Number(
        await p
          .locator('#organizedManufacturing summary')
          .first()
          .evaluate((el) => getComputedStyle(el).fontWeight),
      ) >= 700,
      'manufacturing heading bold like other sections',
    );
    check(errors.length === 0, 'no runtime errors: ' + errors.join(' | '));
    if (file)
      console.log('Manufacturing1250 file:// offline costing, edge revision and Worker passed');
  } finally {
    await ctx.close();
  }
}
async function unchangedRawScenario(url, file = false) {
  const fixture = structuredClone(project);
  fixture.units[0].data.model.E = 0;
  const r = prepareManufacturing(fixture, fixture.units, cat);
  assert(r.ok);
  fixture.units = r.units;
  fixture.orders = [
    {
      ...structuredClone(order),
      parts: r.rows,
      accessories: r.accessories,
      layouts: runNesting(r.rows, settings, { iterations: 20, timeMs: Infinity }).layouts,
    },
  ];
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 } }),
    p = await ctx.newPage();
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(
    ({ fixture, cat }) => {
      localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify([fixture]));
      localStorage.setItem('furnitureStudioMaterialsV1', JSON.stringify(cat));
    },
    { fixture, cat },
  );
  try {
    if (file) await ctx.setOffline(true);
    await p.goto(url);
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    const row = fixture.orders[0].parts.find((r) => r.cut);
    await p.evaluate(() => {
      window.Worker = class {
        constructor() {
          throw Error('Unexpected worker for unchanged raw size');
        }
      };
    });
    await p.locator(`[data-nest-part="${row.code}"]`).click();
    await p.locator('#layoutEdges').click();
    await p.locator('#factoryEdgePiece [data-edge=left]').click();
    await p.locator('#factoryEdgeApply').click();
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0].orders.length === 2,
    );
    const saved = await p.evaluate(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'))[0],
    );
    check(
      JSON.stringify(saved.orders[1].layouts) === JSON.stringify(fixture.orders[0].layouts),
      'unchanged raw dimensions retain validated original plan without a Worker',
    );
    check(
      saved.orders[1].parts.find((p) => p.code === row.code).edges.left !== row.edges.left,
      'zero-thickness deduction updates edge metadata',
    );
    check(saved.units[0].revision === 2, 'unchanged raw size still updates project revision');
  } finally {
    await ctx.close();
  }
}

try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_27_0.html');
  await unchangedRawScenario(server.url + '/dist/furniture_design_studio_v1_27_0.html');
  try {
    await scenario(pathToFileURL(release).href, true);
    await unchangedRawScenario(pathToFileURL(release).href, true);
  } catch (e) {
    if (
      !String(e.message).includes('ERR_BLOCKED_BY_ADMINISTRATOR') ||
      process.env.FDS_REQUIRE_FILE_LAUNCH === '1'
    )
      throw e;
    console.log('manufacturing1250 file:// blocked by managed policy; CI gate required');
  }
  console.log('PASS', checks, 'manufacturing costing and edge revision browser checks');
} finally {
  await browser.close();
  await server.close();
}
