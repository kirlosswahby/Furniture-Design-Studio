import { hasNestingFeatures } from '../../src/domain/nesting-features.js';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { backupCases } from '../fixtures/backup-roundtrip.mjs';
import { unitSignature } from '../fixtures/backup-signature.mjs';
import {
  decodeUnitBackup,
  decodeLibraryBackup,
  decodeFreeBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { validateFreeData, calculateFreeDesign } from '../../src/engine/free-designer.js';
import { collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { stockFromParts } from '../../src/domain/material-catalog.js';
import { nestOrder } from '../../src/engine/nesting.js';
import { createProjectRoom } from '../../src/application/room-workspace.js';
const production = await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const findings = [];
const check = (value, message) => {
  assert.ok(value, message);
  count++;
};
const same = (a, b, message) => {
  assert.deepEqual(a, b, message);
  count++;
};
const file = (name, data) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
});
async function downloaded(p, action) {
  const event = p.waitForEvent('download');
  await action();
  return JSON.parse(await fs.readFile(await (await event).path(), 'utf8'));
}
async function pageAt(url, offline = false) {
  const ctx = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1550, height: 1050 },
  });
  if (offline) await ctx.setOffline(true);
  const p = await ctx.newPage();
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined));
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url);
  return { ctx, p, errors };
}
async function ordinaryRoundTrip(c, url, offline = false) {
  const { ctx, p, errors } = await pageAt(url, offline);
  try {
    await p.locator('#savedBtn').click();
    await p
      .locator('#importInput')
      .setInputFiles(file(c.key + '.json', { version: c.version, items: c.items }));
    await p.waitForFunction(
      (n) => JSON.parse(localStorage.getItem('furnitureStudioV06') || '[]').length === n,
      c.items.length,
    );
    const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('furnitureStudioV06'))),
      stored = await read();
    same(
      stored.map(({ id, ...rest }) => rest),
      c.items.map(({ id, ...rest }) => rest),
      'UI import preserves all payload metadata except intentional local identity allocation',
    );
    check(
      stored.every((x, i) => x.id !== c.items[i].id),
      'UI import allocates independent local IDs',
    );
    const data = await downloaded(p, () => p.locator('#backupBtn').click());
    check(data.version === c.version, 'correct aggregate envelope ' + c.key);
    same(data.items, stored, 'producer emits captured saved collection unchanged');
    const decoded = decodeUnitBackup(JSON.stringify(data));
    same(decoded, stored, 'decoder preserves exported entry identities and complete documents');
    for (let i = 0; i < c.items.length; i++)
      same(
        unitSignature(decoded[i]),
        unitSignature(c.items[i]),
        'physical geometry, display vertices, cuts, grain, materials and BOM survive ' + c.key,
      );
    await p.locator('#importInput').setInputFiles(file('again.json', data));
    await p.waitForFunction(
      (n) => JSON.parse(localStorage.getItem('furnitureStudioV06')).length === n,
      c.items.length * 2,
    );
    const twice = await read();
    check(
      new Set(twice.map((x) => x.id)).size === twice.length,
      'reimport cannot overwrite existing local identities',
    );
    same(twice.slice(0, stored.length), stored, 'first imported copies remain unchanged');
    same(
      twice.slice(stored.length).map(({ id, ...rest }) => rest),
      stored.map(({ id, ...rest }) => rest),
      'second copies retain all data',
    );
    if (!offline) await p.reload();
    else await p.reload();
    await p.locator('#savedBtn').click();
    same(await read(), twice, 'reload retains the two isolated collections');
    check(errors.length === 0, errors.join(';'));
    findings.push({
      route: offline ? 'file:// units' : 'production units',
      case: c.key,
      version: data.version,
      items: stored.length,
      roundTrip: 'PASS',
      identity:
        'export preserves IDs; UI reimport intentionally generates new local collection IDs',
    });
  } finally {
    await ctx.close();
  }
}
function reindexed(expected, actual) {
  const q = structuredClone(expected);
  q.id = actual.id;
  q.code = actual.code;
  for (let i = 0; i < q.orders.length; i++) {
    const o = q.orders[i];
    o.id = actual.orders[i].id;
    o.projectCode = q.code;
    for (const row of o.parts) row.code = row.code.replace(/^P\d+-/, q.code + '-');
    for (const sh of o.layouts) {
      for (const p of sh.placements) p.code = p.code.replace(/^P\d+-/, q.code + '-');
      for (const n of sh.tree?.nodes || [])
        if (n.partCode) n.partCode = n.partCode.replace(/^P\d+-/, q.code + '-');
    }
  }
  return q;
}
try {
  const url = server.url + '/dist/furniture_design_studio_v1_26_1.html';
  for (const c of backupCases()) await ordinaryRoundTrip(c, url);
  // Retained native editor paths: diagnostic setup only, then actual save/export buttons.
  const legacy = await pageAt(server.url + '/work/test.html');
  try {
    for (const c of backupCases().slice(0, 4)) {
      await legacy.p.evaluate((d) => {
        __fdsTest.openDocument(d);
        __fdsTest.show('editor');
      }, c.items[0].data);
      const before = await legacy.p.evaluate(() => __fdsTest.snapshot());
      const single = await downloaded(legacy.p, () => legacy.p.locator('#jsonBtn').click());
      check(single.version === c.version, 'single native JSON ' + c.key);
      same(
        decodeUnitBackup(JSON.stringify(single))[0].data,
        before,
        'single native design snapshot unchanged',
      );
      await legacy.p.locator('#saveBtn').click();
      await legacy.p.locator('#saveName').fill('Automatic ' + c.key);
      const saved = await downloaded(legacy.p, () =>
        legacy.p.locator('#saveForm button[type=submit]').click(),
      );
      check(saved.version === c.version, 'native automatic save envelope ' + c.key);
      same(
        decodeUnitBackup(JSON.stringify(saved))[0].data,
        before,
        'native automatic backup retains all engineering properties',
      );
      findings.push({
        route: 'retained native editor automatic/single save',
        case: c.key,
        version: saved.version,
        roundTrip: 'PASS',
        setup: 'test diagnostics load native editor; public export/save buttons execute',
      });
    }
    check(legacy.errors.length === 0, legacy.errors.join(';'));
  } finally {
    await legacy.ctx.close();
  }
  // Library: regular templates and a free source-based fitting in the same real export.
  const state = validateFreeData(
    fromCabinetDocument(backupCases()[3].items[0].data, 'Synthetic fitted free'),
  );
  const library = {
    libraryVersion: 7,
    templates: backupCases()[4].items,
    freeDesigns: [{ id: 'synthetic-free', name: state.name, state, inLibrary: true, kind: 'free' }],
  };
  const lib = await pageAt(url);
  try {
    await lib.p.locator('#libraryBtn').click();
    await lib.p.locator('#libraryFile').setInputFiles(file('library.json', library));
    await lib.p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioCustomLibraryV1') || '[]').length === 4,
    );
    const exported = await downloaded(lib.p, () => lib.p.locator('#exportLibrary').click());
    check(
      exported.libraryVersion ===
        (hasRefinements(exported) ? 11 : hasDesignOptions(exported) ? 10 : 7),
      'library feature envelope7',
    );
    const decoded = decodeLibraryBackup(JSON.stringify(exported));
    same(
      decoded.filter((x) => x.kind !== 'free').map((x) => x.data),
      library.templates.map((x) => x.data),
      'library regular documents identical',
    );
    same(
      decoded.find((x) => x.kind === 'free').state,
      state,
      'library free fitting retains source and feature snapshots',
    );
    await lib.p.locator('#libraryFile').setInputFiles(file('library-again.json', exported));
    await lib.p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioCustomLibraryV1')).length === 8,
    );
    check(
      (await lib.p.evaluate(
        () => JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')).length,
      )) === 2,
      'library reimport preserves two independent free entries',
    );
    check(lib.errors.length === 0, lib.errors.join(';'));
    findings.push({ route: 'library aggregate', version: 7, roundTrip: 'PASS' });
  } finally {
    await lib.ctx.close();
  }
  // Free designer: imported state, real save download, then import and compare again.
  const free = await pageAt(url);
  try {
    await free.p.locator('#newBtn').click();
    await free.p
      .locator('#freeImportFile')
      .setInputFiles(file('free.json', { freeDesignerVersion: 14, state }));
    await free.p.locator('#freeSave').click();
    await free.p.locator('#freeSaveName').fill(state.name);
    const exported = await downloaded(free.p, () =>
      free.p.locator('#freeSaveForm button[type=submit]').click(),
    );
    check(
      exported.freeDesignerVersion ===
        (hasRefinements(exported) ? 18 : hasDesignOptions(exported) ? 17 : 14),
      'free fitting envelope14',
    );
    same(
      decodeFreeBackup(JSON.stringify(exported)),
      state,
      'free export retains complete canonical state',
    );
    await free.p.locator('#freeImportFile').setInputFiles(file('free-again.json', exported));
    await free.p.locator('#freeSave').click();
    await free.p.locator('#freeSaveName').fill(state.name);
    const again = await downloaded(free.p, () =>
      free.p.locator('#freeSaveForm button[type=submit]').click(),
    );
    same(
      calculateFreeDesign(decodeFreeBackup(JSON.stringify(again))),
      calculateFreeDesign(state),
      'free parts, cut dimensions and source relationships after UI reimport',
    );
    check(free.errors.length === 0, free.errors.join(';'));
    findings.push({ route: 'free designer save/reimport', version: 14, roundTrip: 'PASS' });
  } finally {
    await free.ctx.close();
  }
  // Project containing only ordinary current units but a captured historical feature-bearing order.
  const items = backupCases()[4].items;
  let project = {
    id: 'synthetic-project',
    code: 'P709',
    name: 'Captured fitting project',
    units: items.slice(0, 2).map((u, i) => ({
      id: 'unit-' + i,
      code: 'U0' + (i + 1),
      name: u.name,
      revision: 3,
      data: u.data,
    })),
    orders: [],
  };
  const historicalUnits = items.slice(2).map((u, i) => ({
      id: 'removed-' + i,
      code: 'U0' + (i + 3),
      name: u.name,
      revision: 2,
      data: u.data,
    })),
    parts = historicalUnits.flatMap((u) => collectProjectUnitCuts(project, u));
  const settings = {
    stock: stockFromParts(parts),
    sheetL: 2440,
    sheetW: 1220,
    kerf: 3,
    trim: 10,
    grainLock: false,
    mode: 'workshop',
    quality: 'fast',
    seed: 1901,
  };
  project.orders = [
    {
      id: 'captured-order',
      code: 'M001',
      projectCode: project.code,
      projectName: project.name,
      date: '2026-11-19T00:00:00Z',
      units: historicalUnits.map((u) => ({
        id: u.id,
        code: u.code,
        name: u.name,
        revision: u.revision,
        ...(u.data.model.fitting ? { fitting: u.data.model.fitting } : {}),
        ...(u.data.model.blindCorner ? { blindCorner: u.data.model.blindCorner } : {}),
      })),
      parts,
      settings,
      layouts: nestOrder(parts, settings),
    },
  ];
  project = createProjectRoom(project, 'synthetic-room', 'Synthetic room');
  project.rooms[0].instances = [
    { id: 'placed-fixture', unitId: project.units[1].id, x: 100, y: 0, z: 100, rotation: 0 },
  ];
  const projects = await pageAt(url);
  try {
    await projects.p.locator('#projectsBtn').click();
    await projects.p.locator('#projectFile').setInputFiles(
      file('projects.json', {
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
    await projects.p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1') || '[]').length === 1,
    );
    const exported = await downloaded(projects.p, () =>
      projects.p.locator('#projectExport').click(),
    );
    check(
      exported.projectVersion ===
        (hasNestingFeatures(exported.projects)
          ? 16
          : hasRefinements(exported)
            ? 14
            : hasDesignOptions(exported)
              ? 13
              : 10),
      'project version10 even when features only remain in captured order',
    );
    same(
      exported.projects[0],
      reindexed(project, exported.projects[0]),
      'project data, units, room references and captured cuts/tree preserve exact content except documented project identity reindexing',
    );
    const first = structuredClone(exported.projects[0]);
    const decoded = decodeProjectBackup(JSON.stringify(exported));
    same(
      decoded[0],
      reindexed(first, decoded[0]),
      'project decoder keeps captured snapshot after reindexing',
    );
    await projects.p.locator('#projectFile').setInputFiles(file('projects-again.json', exported));
    await projects.p.waitForFunction(
      () => JSON.parse(localStorage.getItem('furnitureStudioProjectsV1')).length === 2,
    );
    const all = await projects.p.evaluate(() =>
      JSON.parse(localStorage.getItem('furnitureStudioProjectsV1')),
    );
    same(all[0], first, 'existing project/order remains unchanged after second import');
    check(
      all[1].id !== first.id && all[1].code !== first.code,
      'new project identity avoids collision',
    );
    same(
      all[1],
      reindexed(first, all[1]),
      'second imported project retains geometry, cuts and internal identities',
    );
    await projects.p.locator('[data-roomproject]').first().click();
    const roomFile = await downloaded(projects.p, () => projects.p.locator('#roomExport').click());
    check(
      roomFile.projectVersion ===
        (hasNestingFeatures(roomFile.projects)
          ? 16
          : hasRefinements(roomFile)
            ? 14
            : hasDesignOptions(roomFile)
              ? 13
              : 10),
      'room export includes captured feature metadata',
    );
    same(roomFile.projects[0], first, 'room export preserves whole project snapshot');
    check(projects.errors.length === 0, projects.errors.join(';'));
    findings.push({
      route: 'projects and room project export',
      version: 10,
      roundTrip: 'PASS',
      identity:
        'project/order IDs and project/part-code prefixes reindexed; unit/part IDs and captured dimensions retained',
    });
  } finally {
    await projects.ctx.close();
  }
  // The real production file with network disabled. Managed local policy is not counted as success.
  let direct = true;
  const probe = await browser.newContext();
  await probe.setOffline(true);
  const pp = await probe.newPage();
  try {
    await pp.goto(pathToFileURL(production).href);
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('JSON round-trip file:// blocked by managed policy; CI required');
    } else throw e;
  }
  await probe.close();
  if (direct) {
    for (const c of backupCases()) await ordinaryRoundTrip(c, pathToFileURL(production).href, true);
    console.log('JSON round-trip file:// all five cases passed');
  }
  await fs.mkdir(path.join(root, 'work'), { recursive: true });
  await fs.writeFile(
    path.join(root, 'work/backup-roundtrip-results.json'),
    JSON.stringify(
      { checks: count, findings, directFile: direct ? 'PASS' : 'LOCAL_POLICY_BLOCKED_NOT_COUNTED' },
      null,
      2,
    ),
  );
  console.log('PASS', count, 'JSON producer and full round-trip browser checks');
} finally {
  await browser.close();
  await server.close();
}
