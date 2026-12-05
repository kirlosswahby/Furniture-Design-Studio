import { hasNestingFeatures } from '../../src/domain/nesting-features.js';
import { applyCell, confirmPlan } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root, chooseTemplate } from './helpers.mjs';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert.ok(v, m);
  checks++;
};
try {
  const p = await browser.newPage({
      viewport: { width: 1600, height: 1000 },
      acceptDownloads: true,
    }),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Synthetic kitchen' : undefined));
  await p.goto(server.url + '/work/test.html');
  await p.locator('#roomsBtn').click();
  await p.locator('#roomNewProject').click();
  await p.locator('#roomNew').click();
  const read = () => p.evaluate(() => __fdsTest.readRoom()),
    room = async () => (await read()).project.rooms[0],
    expand = () =>
      p.locator('#rooms details').evaluateAll((ds) => ds.forEach((d) => (d.open = true))),
    unit = async () => {
      const s = await read(),
        i = s.project.rooms[0].instances.find((i) => i.id === s.selected);
      return s.project.units.find((u) => u.id === i?.unitId);
    };
  await expand();
  await p.locator('#roomBrowseUnits').click();
  check(await p.locator('#roomUnitPicker').isVisible(), 'illustrated room chooser opens');
  check(
    (await p.locator('#roomUnitPicker [data-picker-category="kitchen"]').count()) === 1,
    'chooser starts with sections',
  );
  await p.keyboard.press('Escape');
  check(await p.locator('#roomUnitPicker').isHidden(), 'Esc closes chooser');
  check((await room()).instances.length === 0, 'cancel does not add unit');
  await chooseTemplate(p, 'wall2', true);
  let u = await unit(),
    s = await read();
  check(
    u.data.model.H === 800 && u.data.model.D === 350,
    'original upper cabinet has approved defaults',
  );
  check(
    s.project.rooms[0].instances[0].y === 1500,
    'upper elevation derives from complete profile',
  );
  check(await p.locator('#roomUnitPicker').isHidden(), 'selection automatically closes picker');
  await chooseTemplate(p, 'base2', true);
  u = await unit();
  const oldId = u.id,
    oldState = structuredClone(u.data);
  check(
    u.data.model.H === 720 && u.data.model.baseHeight === 150,
    'original base has body and plinth defaults',
  );
  check((await room()).instances.at(-1).x < 100, 'lower run starts independently of upper run');
  const prefs = p
    .locator('#rooms details')
    .filter({ has: p.locator('[data-kitchen-field="baseH"]') });
  await prefs.locator('[data-kitchen-field="baseH"]').fill('740');
  await prefs.locator('[data-kitchen-field="wallH"]').fill('900');
  await prefs.locator('[data-save]').click();
  s = await read();
  assert.deepEqual(s.project.units.find((u) => u.id === oldId).data, oldState);
  checks++;
  await chooseTemplate(p, 'base1', true);
  check((await unit()).data.model.H === 740, 'new originals use changed profile');
  await chooseTemplate(p, 'wall1', true);
  s = await read();
  check(
    (await unit()).data.model.H === 900 && s.project.rooms[0].instances.at(-1).y === 1520,
    'new upper height and elevation follow preferences',
  );
  await p.locator('#roomBrowseUnits').click();
  await p.locator('#roomUnitPicker [data-picker-category="custom"]').click();
  const pid = (await read()).project.id,
    code = (await read()).project.units.find((u) => u.id === oldId).code;
  await p.locator('#roomUnitPicker [data-picker-id="project:' + pid + ':' + code + '"]').click();
  check(
    (await unit()).data.model.H === 720,
    'saved project copy not resized by current preferences',
  );
  await chooseTemplate(p, 'sink', true);
  u = await unit();
  const sinkId = (await read()).selected,
    sinkUnit = u.id,
    baseCuts = collectWorkspaceCuts((await read()).project, u),
    rawCounts = baseCuts.map((r) => [r.id, r.L, r.W, r.T, r.edges, r.materialId]);
  check(u.data.model.bays === 1, 'new sink has connected internal space');
  const fit = p.locator('#rooms .fitting-controls');
  await fit.evaluate((e) => (e.open = true));
  check(await fit.locator('[data-form]').isVisible(), 'relevant equipment controls shown');
  await fit.locator('[data-type]').selectOption('sinkDouble');
  await fit.locator('[data-apply]').click();
  u = await unit();
  check(
    u.data.model.fitting.type === 'sinkDouble' && u.data.model.fitting.faucet,
    'double sink and tap saved on copy',
  );
  const newCuts = collectWorkspaceCuts((await read()).project, u);
  assert.deepEqual(
    newCuts.map((r) => [r.id, r.L, r.W, r.T, r.edges, r.materialId]),
    rawCounts,
  );
  checks++;
  check(
    (await read()).stats.fixtures >= 20,
    'equipment meshes are present in actual room renderer',
  );
  await fit.locator('[data-cut]').check();
  for (const [k, v] of Object.entries({ W: 560, D: 320, x: 120, z: 120 }))
    await fit.locator('[data-cut-field="' + k + '"]').fill(String(v));
  await fit.locator('[data-ref]').fill('Owner supplied template');
  await fit.locator('[data-apply]').click();
  check(
    (await unit()).data.model.fitting.cutout.reference === 'Owner supplied template',
    'cutout reference saved separately',
  );
  const fittingBefore = structuredClone((await unit()).data.model.fitting);
  await fit.locator('[data-fitting-field="W"]').fill('0');
  await fit.locator('[data-apply]').click();
  assert.deepEqual((await unit()).data.model.fitting, fittingBefore);
  checks++;
  await p.locator('#roomInstance').selectOption(sinkId);
  await chooseTemplate(p, 'hood', true);
  await fit.evaluate((e) => (e.open = true));
  await fit.locator('[data-type]').selectOption('hoodUnder');
  await fit.locator('[data-apply]').click();
  check((await unit()).data.model.fitting.type === 'hoodUnder', 'hood equipment linked to unit');
  await chooseTemplate(p, 'blindBaseLeft', true);
  u = await unit();
  const blindId = (await read()).selected;
  check(u.data.model.blindCorner.side === 'left', 'left blind original available');
  await fit.evaluate((e) => (e.open = true));
  await fit.locator('[data-hidden]').fill('600');
  await fit.locator('[data-filler]').fill('60');
  await fit.locator('[data-blindapply]').click();
  check((await unit()).data.model.blindCorner.hidden === 600, 'blind region is editable');
  await p.locator('#roomEditUnit').click();
  check(await p.locator('#free').isVisible(), 'room copy opens existing designer');
  await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  const before = await p.evaluate(() => __fdsTest.read().freeState);
  await p.locator('#workspaceBrowseUnits').click();
  check(
    await p.locator('#designerUnitPicker').isVisible(),
    'same illustrated component in designer',
  );
  await p.locator('#designerUnitPicker [data-close]').click();
  assert.deepEqual(await p.evaluate(() => __fdsTest.read().freeState), before);
  checks++;
  await chooseTemplate(p, 'blindWallRight');
  await confirmPlan(p);
  const free = await p.evaluate(() => __fdsTest.read().freeState);
  check(
    free.sourceDocument.model.blindCorner.side === 'right' && free.H === 900,
    'original designer chooser uses same defaults',
  );
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#roomsBtn').click();
  s = await read();
  assert.deepEqual(s.project.units.find((u) => u.id === oldId).data, oldState);
  checks++;
  const dl = p.waitForEvent('download');
  await p.locator('#roomExport').click();
  const data = JSON.parse(await readFile(await (await dl).path(), 'utf8'));
  check(
    data.projectVersion ===
      (hasNestingFeatures(data.projects)
        ? 16
        : hasRefinements(data)
          ? 14
          : hasDesignOptions(data)
            ? 13
            : 10),
    'project envelope protects new features',
  );
  const imported = decodeProjectBackup(JSON.stringify(data));
  check(
    imported[0].units.some((u) => u.data.model?.fitting?.type === 'sinkDouble'),
    'project round trip includes fittings',
  );
  await p.reload();
  await p.locator('#roomsBtn').click();
  await expand();
  check(
    (await read()).project.units.find((u) => u.id === sinkUnit).data.model.fitting.type ===
      'sinkDouble',
    'reopen retains fitting and cutout',
  );
  await p.locator('#roomManufacture').click();
  await p.locator('#createOrder').click();
  const project = await p.evaluate(() => __fdsTest.readProjects()[0]),
    order = project.orders[0];
  check(
    order.units.some((u) => u.fitting?.type === 'sinkDouble'),
    'captured order records equipment reference',
  );
  check(
    order.parts.every((r) => !r.id.startsWith('fixture_')),
    'equipment does not enter wood quantities',
  );
  const roundtrip = decodeProjectBackup(
    JSON.stringify({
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
  check(
    roundtrip[0].orders[0].units.some((u) => u.blindCorner),
    'captured blind configuration survives import',
  );
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#roomsBtn').click();
  await p.setViewportSize({ width: 420, height: 900 });
  await p.locator('#roomBrowseUnits').click();
  await p.locator('#roomUnitPicker [data-picker-category="kitchen"]').click();
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'chooser fits narrow viewport',
  );
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1600, height: 1000 });
  await p.locator('#roomInstance').selectOption(sinkId);
  await p.locator('#roomX').fill('1400');
  await p.locator('#roomZ').fill('1100');
  await p.locator('#roomPoseApply').click();
  await p.locator('#roomSettings').evaluate((e) => (e.scrollTop = 0));
  await p.locator('#roomPerspective').click();
  await p.locator('#roomFit').click();
  await p.locator('#roomCanvas').hover();
  await p.mouse.wheel(0, -550);
  await p.waitForTimeout(200);
  await p
    .locator('#rooms')
    .screenshot({ path: path.join(root, 'docs/kitchen-equipment-v1.19.0.jpg'), quality: 85 });
  await p.locator('#roomBrowseUnits').click();
  await p.locator('#roomUnitPicker [data-picker-category="kitchen"]').click();
  await p.waitForTimeout(200);
  await p
    .locator('#roomUnitPicker')
    .screenshot({ path: path.join(root, 'docs/unit-picker-v1.19.0.jpg'), quality: 85 });
  check(errors.length === 0, 'no JS errors: ' + errors.join(';'));
  const offline = await browser.newContext();
  await offline.setOffline(true);
  const prod = await offline.newPage(),
    net = [];
  prod.on('request', (r) => {
    if (/^https?:/.test(r.url())) net.push(r.url());
  });
  prod.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Offline kitchen' : undefined));
  let direct = true;
  try {
    await prod.goto(
      pathToFileURL(path.join(root, 'dist/furniture_design_studio_v1_26_1.html')).href,
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('kitchen file:// blocked by managed policy; CI required');
    } else throw e;
  }
  if (direct) {
    await prod.locator('#roomsBtn').click();
    await prod.locator('#roomNewProject').click();
    await prod.locator('#roomNew').click();
    await chooseTemplate(prod, 'sink', true);
    const panel = prod.locator('#rooms .fitting-controls');
    await panel.evaluate((e) => (e.open = true));
    await panel.locator('[data-type]').selectOption('sinkSingle');
    await panel.locator('[data-apply]').click();
    await prod.reload();
    await prod.locator('#roomsBtn').click();
    await prod.locator('#roomInstance').selectOption({ index: 1 });
    await panel.evaluate((e) => (e.open = true));
    check(
      (await panel.locator('[data-type]').inputValue()) === 'sinkSingle' && net.length === 0,
      'production offline picker equipment and persistence',
    );
    console.log('kitchen file:// picker and fitting passed');
  }
  await offline.close();
  console.log('PASS', checks, 'kitchen catalog defaults, blind corner and fitting browser checks');
} finally {
  await browser.close();
  await server.close();
}
