import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, chooseTemplate } from './helpers.mjs';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let n = 0;
const check = (v, m) => {
  assert.ok(v, m);
  n++;
};
try {
  const p = await browser.newPage({
      viewport: { width: 1600, height: 1050 },
      acceptDownloads: true,
    }),
    alerts = [],
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const answers = [];
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept(d.type() === 'prompt' ? answers.shift() || d.defaultValue() : undefined);
  });
  await p.goto(server.url + '/work/test.html');
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Full engineering audit');
  await p.locator('#createProject').click();
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#newBtn').click();
  await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await chooseTemplate(p, 'baseShelves2');
  await p.locator('#freePlanConfirm').click();
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  let s = await read();
  const originalW = s.W;
  await p.locator('#freeW').fill('1000');
  await p.locator('#freeW').dispatchEvent('change');
  await p.locator('#freePlanConfirm').click();
  s = await read();
  check(s.W === 1000 && s.W !== originalW, 'public resize changes source and physical panels');
  const calculated = calculateFreeDesign(s);
  check(
    !calculated.issues.length && !calculated.collisions.length,
    'resized subdivision has no physical manufacturing errors',
  );
  const before = structuredClone(s);
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('Audit unit');
  await p.locator('#freeSaveLibrary').check();
  const file = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await file;
  answers.push('1', 'Audit unit');
  await p.locator('#workspaceProject').click();
  await p.locator('[data-screen=factory]:visible').first().click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  let project = (await p.evaluate(() => __fdsTest.readProjects()))[0],
    order = project.orders[0];
  check(
    order.parts.length === calculated.parts.length,
    'unit-to-order carries every physical piece',
  );
  check(
    new Set(order.parts.map((x) => x.code)).size === order.parts.length,
    'unique full manufacturing codes',
  );
  check(
    order.layouts.flatMap((x) => x.placements).length === order.parts.filter((x) => x.cut).length,
    'nesting retains every cut piece',
  );
  // A long side with only L-low banding must produce a vertical mark on SVG X-low.
  const placements = order.layouts.flatMap((sh) => sh.placements.map((q) => ({ q, sh })));
  let inspected = 0;
  for (const { q, sh } of placements) {
    const row = order.parts.find((x) => x.code === q.code);
    if (!row.edges) continue;
    const dom = await p.locator('#sheetVisuals svg').evaluateAll(
      (svgs, { code }) => {
        for (const svg of svgs) {
          const rect = [...svg.querySelectorAll('rect')].find((r) =>
            r.querySelector('title')?.textContent.startsWith(code + ' ·'),
          );
          if (!rect) continue;
          const lines = [];
          for (
            let e = rect.nextElementSibling;
            e && e.tagName.toLowerCase() === 'line';
            e = e.nextElementSibling
          )
            if (e.getAttribute('stroke') === '#159447')
              lines.push(
                Object.fromEntries(['x1', 'x2', 'y1', 'y2'].map((k) => [k, +e.getAttribute(k)])),
              );
          return {
            x: +rect.getAttribute('x'),
            y: +rect.getAttribute('y'),
            w: +rect.getAttribute('width'),
            h: +rect.getAttribute('height'),
            lines,
          };
        }
        return null;
      },
      { code: row.code },
    );
    check(!!dom, 'real sheet SVG contains ' + row.code);
    const expect = q.rotated
      ? {
          top: row.edges.top,
          bottom: row.edges.bottom,
          left: row.edges.right,
          right: row.edges.left,
        }
      : {
          top: row.edges.left,
          bottom: row.edges.right,
          left: row.edges.top,
          right: row.edges.bottom,
        };
    for (const [edge, on] of Object.entries(expect)) {
      if (!on) continue;
      check(
        dom.lines.some((l) =>
          ['left', 'right'].includes(edge)
            ? Math.abs(l.x1 - l.x2) < 0.01 &&
              Math.abs(l.x1 - (edge === 'left' ? dom.x : dom.x + dom.w)) < 4
            : Math.abs(l.y1 - l.y2) < 0.01 &&
              Math.abs(l.y1 - (edge === 'top' ? dom.y : dom.y + dom.h)) < 4,
        ),
        'actual SVG mark matches ' + edge,
      );
    }
    inspected++;
  }
  check(inspected > 5, 'inspect multiple roles and band orientations');
  const csvEvent = p.waitForEvent('download');
  await p.locator('#factoryExportCsv').click();
  const csv = (await fs.readFile(await (await csvEvent).path(), 'utf8')).replace(/^\uFEFF/, '');
  const rows = csv
    .trim()
    .split(/\r?\n/)
    .map((line) =>
      [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map((m) => m[1].replace(/""/g, '"')),
    );
  check(rows.length === order.parts.length + 1, 'manufacturing CSV exports every physical row');
  for (const row of rows.slice(1)) {
    const part = order.parts.find((p) => p.code === row[0]);
    check(
      !!part && +row[4] === part.L && +row[5] === part.W && +row[6] === part.T,
      'CSV dimensions match issued cut dimensions',
    );
  }
  const frozen = JSON.stringify(order);
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#projectsBtn').click();
  await p.locator('[data-editunit]').first().click();
  await p.locator('#freeW').fill('1100');
  await p.locator('#freeW').dispatchEvent('change');
  await p.locator('#freePlanConfirm').click();
  await p.locator('#workspaceSaveProject').click();
  project = (await p.evaluate(() => __fdsTest.readProjects()))[0];
  check(project.units[0].revision === 2, 'project save increments unit revision');
  check(JSON.stringify(project.orders[0]) === frozen, 'old order remains byte-for-byte unchanged');
  await p.locator('[data-screen=factory]:visible').first().click();
  check(
    (await p.locator('#orderMeta').textContent()).includes('تم تعديل/حذف'),
    'old captured order clearly warns about changed design',
  );
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#projectsBtn').click();
  const exportEvent = p.waitForEvent('download');
  await p.locator('#projectExport').click();
  const exported = await fs.readFile(await (await exportEvent).path(), 'utf8');
  const decoded = decodeProjectBackup(exported);
  check(decoded[0].units[0].revision === 2, 'JSON import retains latest independent revision');
  check(
    decoded[0].orders[0].parts.length === order.parts.length,
    'JSON retains captured manufacturing rows',
  );
  await p.reload();
  await p.locator('#projectsBtn').click();
  check((await p.locator('[data-editunit]').count()) === 1, 'project survives full reload');
  check(errors.length === 0, errors.join(';'));
  console.log('PASS', n, 'full system public engineering workflow checks');
} finally {
  await browser.close();
  await server.close();
}
