import { applyCell, confirmPlan } from './helpers.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (v, m) => {
  assert.ok(v, m);
  count++;
};
try {
  const p = await browser.newPage({
      viewport: { width: 1500, height: 1050 },
      acceptDownloads: true,
    }),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(server.url + '/work/test.html');
  check(
    (await p.locator('#home #newBtn').count()) === 1 &&
      (await p.locator('#home #freeBtn').count()) === 0,
    'single home designer',
  );
  await p.locator('#newBtn').click();
  const expand = () =>
    p
      .locator('#free details[data-section]')
      .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await expand();
  const apply = async () => {
    if (!(await p.locator('#freePlan').evaluate((e) => e.open))) {
      await confirmPlan(p);
      return;
    }
    check(await p.locator('#freePlan').evaluate((e) => e.open), 'preview available');
    await confirmPlan(p);
  };
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  await p.locator('#freeCabinet').click();
  await p.locator('#bodyOpenTop').check();
  check(await p.locator('#bodyRail').isVisible(), 'rails shown only when enabled');
  await p.locator('#bodyOpenTop').uncheck();
  check(!(await p.locator('#bodyRail').isVisible()), 'rails hidden when irrelevant');
  await p.locator('#bodyExtraRails').selectOption('1');
  check(await p.locator('#bodyRail').isVisible(), 'reinforcement also shows rail width');
  await p.locator('#freeAddShelves').evaluate((e) => {
    const d = e.closest('.card').querySelector(':scope > details');
    if (d) d.open = true;
  });
  await p.locator('#freeShelfCount').fill('2');
  await p.locator('#freeAddShelves').click();
  await apply();
  let s = await read();
  const shelves = s.panels.filter((p) => p.layoutKind === 'shelf');
  await p.locator(`[data-free-part="${shelves[0].id}"]`).click();
  await p.locator(`[data-free-part="${shelves[1].id}"]`).click({ modifiers: ['Control'] });
  check(await p.locator('#batchProperties').isVisible(), 'Ctrl multiselection shows shared editor');
  await p.locator('#batchDepth').fill('400');
  await p.locator('#batchDepth').dispatchEvent('change');
  await p.locator('#batchApply').click();
  await apply();
  s = await read();
  check(
    s.panels.filter((p) => p.layoutKind === 'shelf').every((p) => p.d === 400 && p.z === 92),
    'batch depth keeps rear',
  );
  await p.locator('#freeViewUndo').click();
  check(
    (await read()).panels.filter((p) => p.layoutKind === 'shelf').every((p) => p.d === 492),
    'one undo restores entire batch',
  );
  await p.locator(`[data-free-part="${shelves[0].id}"]`).click();
  const before = await read();
  await p.locator('#pieceEdgeZoom').click();
  check((await p.locator('#pieceEdgeLarge polygon').count()) >= 3, '3D isolated piece drawn');
  await p.locator('#pieceEdgeLarge [data-edge=right]').click();
  await p.locator('#pieceEdgeCancel').click();
  assert.deepEqual(await read(), before);
  count++;
  await p.locator('#pieceEdgeZoom').click();
  await p.locator('#pieceEdgeLarge [data-edge=right]').click();
  await p.locator('#pieceEdgeApply').click();
  check(
    (await read()).panels.find((p) => p.id === shelves[0].id).edges.right !==
      before.panels.find((p) => p.id === shelves[0].id).edges.right &&
      Object.keys((await read()).partSettings[shelves[0].id].edges).length === 1,
    'edge modal applies only on approval',
  );
  const geometry = await read();
  await p.locator('#workspaceFullscreen').click();
  check(
    await p.evaluate(() => document.body.classList.contains('design-fullscreen')),
    '3D maximized',
  );
  check(await p.locator('#freeHardware').isVisible(), '3D toolbar retained');
  await p.keyboard.press('Escape');
  assert.deepEqual(await read(), geometry);
  count++;
  await p.locator('#freeSave').click();
  check(!(await p.locator('#freeSaveCategory').isVisible()), 'category hidden without library');
  await p.locator('#freeSaveLibrary').check();
  await p.locator('#freeSaveCategory').selectOption('kitchen');
  const dl = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await dl;
  await p.locator('[data-screen=library]:visible').first().click();
  await p.locator('#libraryCategory').selectOption('kitchen');
  check(
    (await p.locator('[data-free-open]').count()) === 1,
    'saved unit appears in selected library category',
  );
  await p.locator('[data-free-open]').click();
  await p.waitForFunction(() =>
    document.querySelector('#draftStatus').textContent.includes('محفوظة'),
  );
  const saved = await read();
  await p.reload();
  await p.locator('#newBtn').click();
  assert.deepEqual(await read(), saved);
  count++;
  await p.locator('#workspaceNew').click();
  check(
    await p.locator('#newWorkspaceDialog').evaluate((e) => e.open),
    'new design offers draft preservation',
  );
  await p.locator('#draftKeep').click();
  assert.deepEqual(await read(), saved);
  count++;
  await expand();
  await p.locator(`[data-free-part="${shelves[0].id}"]`).click();
  await p.locator('#pieceEdgeZoom').click();
  await p.screenshot({ path: path.join(root, 'work/design-experience.png'), fullPage: true });
  await p.locator('#pieceEdgeCancel').click();
  await p.locator('#workspaceNew').click();
  await p.locator('#draftSaveBeforeNew').click();
  await p.locator('#freeSaveName').fill('محفوظة قبل البداية الجديدة');
  const saveNew = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  await saveNew;
  check((await read()).panels.length === 0, 'save before new preserves unit then clears workspace');
  check(
    await p.evaluate(() =>
      JSON.parse(localStorage.getItem('furnitureStudioFreeDesignerV1')).some(
        (i) => i.name === 'محفوظة قبل البداية الجديدة' && i.state.panels.length > 0,
      ),
    ),
    'saved unit retained after replacing draft',
  );
  assert.deepEqual(errors, []);
  count++;
  console.log(`PASS ${count} draft, batch, category, fixed piece and focus view browser checks`);
} finally {
  await browser.close();
  await server.close();
}
