import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { initialCatalog, stockFromParts } from '../../src/domain/material-catalog.js';
import { createCatalogTemplate } from '../../src/application/current-template.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { runNesting } from '../../src/engine/nesting-search.js';
import { validateSheetPlan } from '../../src/engine/nesting-contract.js';
import { independent } from '../benchmarks/repeat-cut-oracle.mjs';

const data = createCatalogTemplate('base1');
Object.assign(data.model, { H: 1201.2, D: 112, E: 0, openTop: false, baseType: 'none' });
const cat = initialCatalog(),
  project = {
    id: 'P',
    code: 'P001',
    name: 'Unit display test',
    orders: [],
    units: [{ id: 'U', code: 'U01', name: 'Shallow sample', revision: 1, data }],
  },
  prepared = prepareManufacturing(project, project.units, cat);
assert(prepared.ok);
project.units = prepared.units;
const settings = {
  stock: stockFromParts(prepared.rows),
  sheetL: 2440,
  sheetW: 1220,
  kerf: 3,
  trim: 5,
  mode: 'workshop',
  quality: 'fast',
  engineVersion: 2,
  offcutMin: 100,
};
project.orders.push({
  id: 'O',
  code: 'M001',
  projectCode: 'P001',
  projectName: project.name,
  date: '2026-12-05T00:00:00Z',
  units: project.units.map((u) => ({ id: u.id, code: u.code, name: u.name, revision: 1 })),
  parts: prepared.rows,
  accessories: prepared.accessories,
  settings,
  layouts: runNesting(prepared.rows, settings).layouts,
});
const row = prepared.rows.find((p) => p.L === 1201.2 && p.W === 112);
assert(row);
const release = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert(v, m);
  checks++;
};
async function scenario(url, file = false) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1100 } }),
    p = await ctx.newPage(),
    errors = [],
    messages = [];
  p.on('dialog', (d) => {
    messages.push(d.message());
    d.accept();
  });
  p.on('pageerror', (e) => errors.push(e.message));
  await ctx.addInitScript(
    ({ project, cat }) => {
      window.print = () => {};
      const Real = window.Worker;
      window.Worker = class extends Real {
        postMessage(data) {
          window.unitWorkerPacket = data;
          super.postMessage(data);
        }
      };
      if (localStorage.getItem('units1261Seeded')) return;
      localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify([project]));
      localStorage.setItem('furnitureStudioMaterialsV1', JSON.stringify(cat));
      localStorage.setItem('units1261Seeded', '1');
    },
    { project, cat },
  );
  const stored = () => p.evaluate(() => localStorage.getItem('furnitureStudioProjectsV1'));
  try {
    if (file) await ctx.setOffline(true);
    await p.goto(url);
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    const before = await stored(),
      beforeGeom = await p
        .locator('[data-nest-part]')
        .evaluateAll((xs) =>
          xs.map((e) =>
            ['data-nest-part', 'x', 'y', 'width', 'height'].map((k) => e.getAttribute(k)),
          ),
        );
    check(
      (await p.locator('#factoryDisplayUnit').inputValue()) === 'mm',
      'default remains millimetres',
    );
    await p.locator('#factoryDisplayUnit').selectOption('cm');
    const cell = p
      .locator('#factoryRows tr')
      .filter({ has: p.locator(`[data-ftrace="${row.code}"]`) });
    check((await cell.locator('td').nth(5).textContent()) === '120,12', '1201.2mm becomes120,12cm');
    check((await cell.locator('td').nth(6).textContent()) === '11,2', '112mm becomes11,2cm');
    check((await cell.locator('td').nth(7).textContent()) === '1,8', 'thickness18mm becomes1,8cm');
    check(
      (await p.locator('[data-factory-unit]').first().textContent()) === 'سم',
      'table header clearly names centimetres',
    );
    check(
      (await p.locator('#sheetL').inputValue()) === '2440',
      'explicit mm machine input stays unchanged',
    );
    check(
      (await p.locator('#sheetVisuals h3').first().textContent()).includes('244 × 122 سم'),
      'sheet readout converts',
    );
    const dimensions = await p.locator('#sheetVisuals .nest-cut-size').evaluateAll((xs) =>
      xs.map((e) => ({
        L: Number(e.dataset.mmL),
        W: Number(e.dataset.mmW),
        text: e.textContent,
        unit: e.dataset.displayUnit,
      })),
    );
    check(
      dimensions.length === prepared.rows.filter((r) => r.cut).length,
      'every placed piece gets a dimension label',
    );
    for (const d of dimensions) {
      const f = (n) => String(Math.round((n / 10) * 1e8) / 1e8).replace('.', ',');
      check(
        d.text === `${f(d.L)} × ${f(d.W)} سم` && d.unit === 'cm',
        'label follows actual displayed orientation',
      );
    }
    const bounds = await p.locator('#sheetVisuals .nest-cut-size').evaluateAll((xs) =>
      xs.map((e) => {
        const svg = e.ownerSVGElement,
          m = svg.getCTM().inverse().multiply(e.getCTM()),
          b = e.getBBox(),
          pts = [
            [b.x, b.y],
            [b.x + b.width, b.y],
            [b.x + b.width, b.y + b.height],
            [b.x, b.y + b.height],
          ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m)),
          id = e.closest('[clip-path]').getAttribute('clip-path').slice(4, -1),
          r = document.querySelector(id + ' rect');
        return {
          minX: Math.min(...pts.map((p) => p.x)),
          maxX: Math.max(...pts.map((p) => p.x)),
          minY: Math.min(...pts.map((p) => p.y)),
          maxY: Math.max(...pts.map((p) => p.y)),
          x: +r.getAttribute('x'),
          y: +r.getAttribute('y'),
          w: +r.getAttribute('width'),
          h: +r.getAttribute('height'),
        };
      }),
    );
    check(
      bounds.every(
        (b) =>
          b.minX >= b.x - 0.6 &&
          b.maxX <= b.x + b.w + 0.6 &&
          b.minY >= b.y - 0.6 &&
          b.maxY <= b.y + b.h + 0.6,
      ),
      'measured dimension glyphs fit their own clipped piece',
    );
    if (!file)
      await p
        .locator('#sheetVisuals > .card')
        .first()
        .screenshot({ path: '/tmp/manufacturing-units1261-board.png' });
    check((await stored()) === before, 'unit change never writes projects/orders');
    for (let i = 0; i < 3; i++) {
      await p.locator('#factoryDisplayUnit').selectOption('mm');
      await p.locator('#factoryDisplayUnit').selectOption('cm');
    }
    check((await stored()) === before, 'repeated conversion never accumulates into dimensions');
    assert.deepEqual(
      await p
        .locator('[data-nest-part]')
        .evaluateAll((xs) =>
          xs.map((e) =>
            ['data-nest-part', 'x', 'y', 'width', 'height'].map((k) => e.getAttribute(k)),
          ),
        ),
      beforeGeom,
    );
    checks++;
    await p.locator('[data-column-filter="6"]').click();
    const filter = p.locator('[data-column-pop="6"]');
    check((await filter.textContent()).includes('11,2'), 'dimension filter displays selected unit');
    await filter.locator('[data-filter-search]').fill('11,2');
    await filter.locator('[data-filter-apply]').click();
    const count = await p.locator('#factoryRows tr').count();
    check(
      count === prepared.rows.filter((r) => r.W === 112).length,
      'filter searches formatted dimensions',
    );
    await p.locator('#factoryDisplayUnit').selectOption('mm');
    check(
      (await p.locator('#factoryRows tr').count()) === count,
      'numeric filter preserves canonical selection across unit changes',
    );
    await p.locator('[data-column-filter="6"]').click();
    await filter.locator('[data-filter-clear]').click();
    await p.locator('#factoryDisplayUnit').selectOption('cm');
    await p.locator(`[data-ftrace="${row.code}"]`).click();
    check(
      (await p.locator('#partTraceDialog').textContent()).includes('120,12 × 11,2 × 1,8 سم'),
      'trace converts raw/final dimensions',
    );
    await p.locator('#partTraceClose').click();
    await p.locator(`[data-nest-part="${row.code}"]`).click();
    check(
      (await p.locator('#layoutPieceName').textContent()).includes('120,12 × 11,2 سم'),
      'piece options keep readable exact size',
    );
    await p.locator('#layoutEdges').click();
    check(
      (await p.locator('#factoryEdgePiece').textContent()).includes('القص: 120,12 × 11,2 سم'),
      'edge review uses selected unit without changing deduction',
    );
    await p.locator('#factoryEdgeCancel').click();
    const popEvent = p.waitForEvent('popup');
    await p.locator('#factorySheetPrint').click();
    const pop = await popEvent;
    await pop.waitForLoadState();
    check(
      (await pop.locator('h2').first().textContent()).includes('244 × 122 سم'),
      'portrait heading uses centimetres',
    );
    check(
      (await pop.locator('.nest-cut-size').count()) === dimensions.length,
      'printed plan includes all piece sizes',
    );
    const paperSizes = await pop
      .locator('.nest-cut-size')
      .evaluateAll((xs) =>
        xs.map((e) => ({ L: +e.dataset.mmL, W: +e.dataset.mmW, text: e.textContent })),
      );
    for (const d of paperSizes) {
      const f = (n) => String(Math.round((n / 10) * 1e8) / 1e8).replace('.', ',');
      check(d.text === `${f(d.L)} × ${f(d.W)} سم`, 'paper turn swaps displayed axes exactly once');
    }
    const pdf = await pop.pdf({ preferCSSPageSize: true }),
      pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
    check(
      pages === project.orders[0].layouts.length,
      'one actual portrait PDF page per sheet remains',
    );
    await pop.close();
    const labelsEvent = p.waitForEvent('popup');
    await p.locator('#factoryPrint').click();
    const labels = await labelsEvent;
    await labels.waitForLoadState();
    check(
      (await labels.locator('body').textContent()).includes('120,12 × 11,2 سم'),
      'barcode labels follow selected unit',
    );
    await labels.close();
    const download = p.waitForEvent('download');
    await p.locator('#factoryExportCsv').click();
    const csv = await readFile(await (await download).path(), 'utf8');
    check(
      csv.includes('طول القص مم') && csv.includes('1201.2') && csv.includes('112'),
      'explicit mm machine CSV remains canonical',
    );
    await p.locator('#sheetTrim').fill('10');
    await p.locator('#sheetTrim').dispatchEvent('change');
    await p.locator('#factoryDisplayUnit').selectOption('mm');
    check(
      (await p.locator('#factorySummary').textContent()).includes('إعدادات القص تغيّرت'),
      'unit switch retains stale layout warning',
    );
    await p.locator('#factorySheetPrint').click();
    check(messages.at(-1).includes('إعدادات القص تغيّرت'), 'stale print remains blocked');
    check((await stored()) === before, 'stale preference/print writes nothing');
    await p.locator('#sheetTrim').fill('5');
    await p.locator('#sheetTrim').dispatchEvent('change');
    await p.locator('#factoryDisplayUnit').selectOption('cm');
    if (!file) await ctx.setOffline(false);
    await p.reload();
    await ctx.setOffline(true);
    await p.locator('#factoryBtn').click();
    check(
      (await p.locator('#factoryDisplayUnit').inputValue()) === 'cm',
      'display preference survives reload',
    );
    check((await stored()) === before, 'reload and print preserve exact project snapshot');
    await p.locator('#factoryDisplayUnit').selectOption('mm');
    check(
      (await p.locator('#sheetVisuals h3').first().textContent()).includes('2440 × 1220 مم'),
      'switch back converts once',
    );
    await p.locator('#factoryDisplayUnit').selectOption('cm');
    await p.locator('#optimizeSheets').click();
    await p.locator('#factoryDisplayUnit').selectOption('mm');
    await p.waitForFunction(
      () => !document.querySelector('#optimizeSheets').disabled,
      {},
      { timeout: 20000 },
    );
    const packet = await p.evaluate(() => window.unitWorkerPacket);
    check(
      packet.rows.some((r) => r.L === 1201.2 && r.W === 112) &&
        packet.settings.kerf === 3 &&
        packet.settings.trim === 5,
      'worker always receives millimetres while display changes',
    );
    check(
      await p.locator('#nestAudit').isVisible(),
      'changing unit during search does not cancel/invalidate a valid result',
    );
    assert.deepEqual(
      JSON.parse(await stored())[0].orders[0].parts,
      JSON.parse(before)[0].orders[0].parts,
    );
    checks++;
    const order = JSON.parse(await stored())[0].orders[0];
    validateSheetPlan(order.layouts, order.parts, order.settings);
    independent(order.layouts, order.parts, order.settings);
    checks += 2;
    check(errors.length === 0, 'no browser errors');
  } finally {
    await ctx.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_27_0.html');
  try {
    await scenario(pathToFileURL(release).href, true);
    console.log(
      'PASS: Manufacturing units file:// offline preference, labels, portrait and data integrity passed',
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      /ERR_ACCESS_DENIED|ERR_BLOCKED_BY_ADMINISTRATOR/.test(String(e))
    )
      console.log('BLOCKED: local file policy; strict Windows/Linux gate required');
    else throw e;
  }
  console.log(`PASS ${checks} manufacturing display unit browser checks`);
} finally {
  await browser.close();
  await server.close();
}
