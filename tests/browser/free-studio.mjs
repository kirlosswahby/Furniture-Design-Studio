import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { createFreeCabinet, addSpaceBoards } from '../../src/engine/free-layout.js';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
const checks = [];
const check = (name, condition) => {
  assert.ok(condition, name);
  checks.push(name);
};
async function downloaded(p, button) {
  const ev = p.waitForEvent('download');
  await p.locator(button).click();
  if (button === '#freeSave') {
    await p.locator('#freeSaveLibrary').check();
    await p.locator('#freeSaveForm button[type=submit]').click();
  }
  const stream = await (await ev).createReadStream();
  let parts = [];
  for await (const b of stream) parts.push(b);
  return Buffer.concat(parts);
}
try {
  const p = await browser.newPage({
    viewport: { width: 1500, height: 1050 },
    acceptDownloads: true,
  });
  let errors = [],
    messages = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    messages.push(d.message());
    d.accept(d.type() === 'prompt' ? d.defaultValue() : undefined);
  });
  await p.goto(server.url + '/work/test.html');
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#newBtn').click();
  await p.locator('#freeIndependent').uncheck();
  await p.locator('#freeCabinet').click();
  const read = () => p.evaluate(() => __fdsTest.read().freeState),
    part = (s, k) => s.panels.filter((p) => p.layoutKind === k);
  const add = async (kind, count = 1) => {
    if (count === 1) await p.locator(`[data-free-add=${kind}]`).click();
    else {
      await p
        .locator(kind === 'shelf' ? '#freeShelfCount' : '#freeDividerCount')
        .fill(String(count));
      await p.locator(kind === 'shelf' ? '#freeAddShelves' : '#freeAddDividers').click();
    }
    check('preview opens before ' + kind, await p.locator('#freePlan').evaluate((el) => el.open));
    await p.locator('#freePlanConfirm').click();
  };
  await p.locator('[data-free-add=shelf]').click();
  check('preview leaves document unchanged', (await read()).panels.length === 5);
  await p.locator('#freePlanCancel').click();
  check(
    'cancel leaves history and design unchanged',
    (await read()).panels.length === 5 && (await p.locator('#freeUndo').isDisabled()),
  );
  await add('shelf');
  await add('divider');
  let s = await read();
  check('divider creates two physical shelf pieces', part(s, 'shelf').length === 2);
  assert.deepEqual(
    part(s, 'shelf').map((p) => p.w),
    [423, 423],
  );
  check(
    'physical count and cuts match',
    (await p.locator('#freeCuts tr').count()) === 8 &&
      (await p.locator('#freeMetricParts').textContent()) === '8',
  );
  check('logical count is distinct', (await p.locator('#freeMetricBoards').textContent()) === '7');
  check(
    'four selectable spaces',
    (await p.locator('#freeFrontPlan [data-free-space]').count()) === 4,
  );
  check(
    'collision-free after split',
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  const original = structuredClone(s);
  await p.locator('#freeAssembly').selectOption('shelf-continuous');
  check(
    'assembly change waits for approval',
    (await read()).layout.policy === 'divider-continuous',
  );
  await p.locator('#freePlanConfirm').click();
  s = await read();
  check(
    'continuous shelf, split divider',
    part(s, 'shelf').length === 1 && part(s, 'divider').length === 2,
  );
  await p.locator('#freeUndo').click();
  assert.deepEqual(await read(), original);
  check('undo restores original sources and physical parts', true);
  await p.locator('#freeRedo').click();
  check('redo replays assembly', part(await read(), 'divider').length === 2);
  await p.locator('#freeUndo').click();
  await p.locator('#freeJointGap').fill('1');
  await p.locator('#freeJointGap').dispatchEvent('change');
  await p.locator('#freePlanConfirm').click();
  assert.deepEqual(
    part(await read(), 'shelf').map((p) => p.w),
    [422, 422],
  );
  check('joint clearance reflected in physical dimensions', true);
  await p.locator('#freeW').fill('1100');
  await p.locator('#freeW').dispatchEvent('change');
  await p.locator('#freePlanCancel').click();
  check(
    'cancel restores dimension field and model',
    (await p.locator('#freeW').inputValue()) === '900' && (await read()).W === 900,
  );
  await p.locator('#freeW').fill('1100');
  await p.locator('#freeW').dispatchEvent('change');
  await p.locator('#freePlanConfirm').click();
  assert.deepEqual(
    part(await read(), 'shelf').map((p) => p.w),
    [522, 522],
  );
  check('resizing updates linked physical shelf lengths', true);
  // Choose a lower-left cell from the front elevation, then split only that space.
  const options = await p
    .locator('#freeSpaceTarget option')
    .evaluateAll((options) => options.map((o) => ({ value: o.value, text: o.textContent })));
  const target = options.find((o) => o.value && o.value.startsWith('$left|'));
  await p.locator('#freeSpaceTarget').selectOption(target.value);
  const beforeCount = part(await read(), 'shelf').length;
  await add('shelf');
  s = await read();
  check('scoped addition creates one shelf', part(s, 'shelf').length === beforeCount + 1);
  const last = s.layout.boards.at(-1);
  check('shelf linked to selected space', last.bounds.right !== '$right');
  const backup = JSON.parse((await downloaded(p, '#freeSave')).toString());
  check(
    'new layout backup version',
    backup.freeDesignerVersion ===
      (hasRefinements(backup) ? 18 : hasDesignOptions(backup) ? 17 : 12),
  );
  check(
    'backup retains source boards and part ID map',
    backup.item.state.layout.boards.length === s.layout.boards.length &&
      backup.item.state.layout.partIds,
  );
  const saved = await read();
  await p.locator('#freeImportFile').setInputFiles({
    name: 'roundtrip.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  assert.deepEqual(await read(), saved);
  check('linked layout round-trips through actual import UI', true);
  await p.locator('[data-screen=library]:visible').first().click();
  await p.locator('#libraryCategory').selectOption('free');
  await p.locator('[data-free-open]').first().click();
  assert.deepEqual(await read(), saved);
  check('saved linked design opens through the custom library', true);
  const csv = (await downloaded(p, '#freeExportCsv')).toString();
  check(
    'CSV has exactly one row for each physical panel',
    csv.trim().split(/\r?\n/).length === s.panels.length + 1,
  );
  for (const board of s.panels) assert.ok(csv.includes('"' + board.id + '"'));
  check('CSV includes all split-part identities', true);
  const svg = (await downloaded(p, '#freePlanExport')).toString();
  check(
    'front SVG export is standalone',
    svg.includes('http://www.w3.org/2000/svg') && svg.includes('فراغ'),
  );
  await p.locator('#designerMore').evaluate((el) => (el.open = true));
  await p.locator('#freeLabels').click();
  await p.locator('#freeFront').click();
  check(
    'labels and orthographic camera remain interactive',
    await p.locator('#freeCanvas').evaluate((c) => c.width > 0),
  );
  // Presets and cancel never mutate a saved configuration behind the dialog.
  await p.locator('#freePreset').selectOption('storage');
  const before = await read();
  await p.locator('#freePresetApply').click();
  check(
    'preset preview preserves active design',
    (await read()).panels.length === before.panels.length,
  );
  await p.locator('#freePlanConfirm').click();
  check(
    'storage preset creates nine cells',
    (await p.locator('#freeMetricSpaces').textContent()) === '9',
  );
  check(
    'preset has no collision warnings',
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  // A legacy, manually intersecting design stays unchanged until explicit repair.
  const old = createFreeCabinet();
  delete old.layout;
  old.panels = old.panels
    .filter((p) => p.role !== 'vertical')
    .map((p) => {
      const q = { ...p };
      delete q.sourceId;
      return q;
    });
  old.panels.push(
    {
      id: 'FP006',
      name: 'رف قديم',
      x: 18,
      y: 366,
      z: 0,
      w: 864,
      h: 18,
      d: 490,
      role: 'horizontal',
      fit: 'manual',
      material: 'body',
      grain: 'L',
      edges: { left: true },
    },
    {
      id: 'FP007',
      name: 'قاطع قديم',
      x: 441,
      y: 18,
      z: 0,
      w: 18,
      h: 714,
      d: 490,
      role: 'side',
      fit: 'manual',
      material: 'body',
      grain: 'L',
      edges: { left: true },
    },
  );
  old.nextId = 8;
  await p.locator('#freeImportFile').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 1, state: old })),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  check(
    'legacy import has no automatic destructive conversion',
    !(await read()).layout && (await read()).panels.length === 6,
  );
  check(
    'legacy intersections are visible',
    (await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  await p.locator('#freeResolve').click();
  await p.locator('#freePlanConfirm').click();
  check('explicit repair splits legacy shelf', part(await read(), 'shelf').length === 2);
  check(
    'repair clears geometric collision',
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
  );
  const shelf = part(await read(), 'shelf')[0];
  await p.locator(`[data-free-part="${shelf.id}"]`).click();
  check(
    'source/split relationship explained in inspector',
    (await p.locator('#freeSourceInfo').textContent()).includes('التعديلات هنا تخص اللوح كله'),
  );
  await p.locator('#freeDetach').click();
  await p.locator('#freePlanConfirm').click();
  check(
    'detached physical piece is an independent source',
    !(await p.locator('#freeSourceInfo').textContent()).includes('التعديلات هنا تخص اللوح كله'),
  );
  const current = await read();
  const invalid = structuredClone(backup);
  invalid.item.state.layout.policy = 'unsupported';
  await p.locator('#freeImportFile').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(invalid)),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  assert.deepEqual(await read(), current);
  check(
    'invalid linked import cannot replace active design',
    messages.at(-1).includes('فشل الاستيراد'),
  );
  check('no unhandled JavaScript errors', errors.length === 0);
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(server.url + '/work/test.html');
  await mobile.locator('#newBtn').click();
  check(
    'mobile page has no horizontal overflow',
    await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
  );
  await mobile.close();
  await p.evaluate(() => {
    document.querySelector('#free .leftcol').scrollTop = 0;
    document.querySelector('#free .centercol').scrollTop = 0;
  });
  await mkdir(path.join(root, 'work'), { recursive: true });
  await p.screenshot({ path: path.join(root, 'work/free-studio.png'), fullPage: true });
  await writeFile(
    path.join(root, 'work/free-studio-results.json'),
    JSON.stringify({ checks: checks.length, passed: checks }, null, 2),
  );
  console.log('PASS', checks.length, 'Free Studio browser checks');
} finally {
  await browser.close();
  await server.close();
}
