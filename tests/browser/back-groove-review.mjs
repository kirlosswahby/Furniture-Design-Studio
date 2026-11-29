import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { initialCatalog, catalogKey } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { fromCabinetDocument, setPartSettings } from '../../src/engine/free-layout.js';
import { localGrooves } from '../../src/engine/groove-review.js';
const built = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
const cat = initialCatalog();
let checks = 0;
const eq = (a, b, m) => {
  assert.deepEqual(a, b, m);
  checks++;
};
const make = (id) => fromCabinetDocument(defaultBindCabinet(createCatalogTemplate(id), cat));
const payload = (s) => ({
  name: 'synthetic.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state: s })),
});
async function save(p) {
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('Synthetic review');
  const d = p.waitForEvent('download');
  await p.locator('#freeSaveForm button[type=submit]').click();
  return JSON.parse(await fs.readFile(await (await d).path(), 'utf8')).item.state;
}
async function scenario(url, offline) {
  const c = await browser.newContext({
    viewport: { width: 1600, height: 1100 },
    acceptDownloads: true,
  });
  if (offline) await c.setOffline(true);
  const big = {
    ...cat.woods.find((w) => w.T === 8 && w.finishId === 'solid-white'),
    code: 'MAT-9009',
    name: 'Synthetic larger back',
    sheetL: 2600,
    sheetW: 2000,
  };
  await c.addInitScript(
    ({ cat, key, big }) => {
      cat.woods.push(big);
      localStorage.setItem(key, JSON.stringify(cat));
    },
    { cat, key: catalogKey, big },
  );
  const p = await c.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  try {
    await p.goto(url);
    await p.locator('#newBtn').click();
    await p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
    const input = make('wardrobe4');
    await p.locator('#freeImportFile').setInputFiles(payload(input));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    eq(
      (await p.locator('#backStockReview summary').textContent()).includes('تنبيه مقاس'),
      true,
      'early warning',
    );
    await p.locator('#backReviewRun').click();
    eq(
      (await p.locator('#backReviewResult').textContent()).includes('لا يدخل'),
      true,
      'oversize displayed',
    );
    eq(await p.locator('[data-back-proposal="0"]').count(), 1, 'fitting split proposal');
    eq(
      (await p.locator('#backReviewResult').textContent()).includes('بدون تراكب'),
      true,
      'join semantics visible',
    );
    await p.locator('[data-back-proposal="0"]').click();
    eq(await p.locator('#freePlan').isVisible(), true, 'normal preview');
    await p.locator('#freePlanConfirm').click();
    let out = await save(p);
    eq(out.sourceDocument.model.backSections, 2, 'confirmed split saved');
    const backs = out.panels.filter((x) => x.layoutKind === 'back');
    eq(backs.length, 2, 'two physical back pieces');
    eq(
      backs.map((x) => x.w),
      [900, 900],
      'independent expected widths',
    );
    eq(
      backs.map((x) => x.h),
      [2200, 2200],
      'independent expected heights',
    );
    eq(new Set(backs.map((x) => x.id)).size, 2, 'unique identities');
    await p.locator('#freeUndo').click();
    out = await save(p);
    eq(out.sourceDocument.model.backSections, 1, 'undo');
    await p.locator('#freeRedo').click();
    out = await save(p);
    eq(out.sourceDocument.model.backSections, 2, 'redo');
    await p.locator('#freeImportFile').setInputFiles(payload(input));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator('#backReviewRun').click();
    const option = await p
      .locator('#backReviewWood option')
      .evaluateAll((xs) => xs.find((x) => x.textContent.includes('MAT-9009'))?.value);
    assert.ok(option !== undefined);
    await p.locator('#backReviewWood').selectOption(option);
    await p.locator('#backReviewWoodApply').click();
    await p.locator('#freePlanConfirm').click();
    out = await save(p);
    eq(out.sourceDocument.model.backSections, 1, 'larger sheet keeps one piece');
    eq(
      out.panels.find((x) => x.layoutKind === 'back').woodRef.code,
      'MAT-9009',
      'explicit alternative saved',
    );
    eq(out.W, input.W, 'overall width unchanged');
    eq(out.H, input.H, 'overall height unchanged');
    await p.locator('#freeImportFile').setInputFiles(payload(out));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    eq(
      (await p.locator('#backStockReview summary').textContent()).includes('تنبيه مقاس'),
      false,
      'restored larger board fits',
    );
    let s = make('drawer3');
    const side = s.panels.find((x) => x.meta?.orient === 'drawerSide' && x.id.endsWith('SideL')),
      g = localGrooves(s, side)[0];
    const hole = {
      id: 'review-hole',
      kind: 'drill',
      side: g.face,
      u: 100,
      v: g.v + g.W / 2,
      diameter: 4,
      depth: 5,
      note: 'Synthetic explicit drill',
    };
    s = setPartSettings(s, side.id, { machining: [hole] });
    await p.locator('#freeImportFile').setInputFiles(payload(s));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator(`[data-free-part="${side.id}"]`).click();
    await p.locator('#pieceMachining').evaluate((x) => (x.open = true));
    eq(
      (await p.locator('#pieceGrooveReview').textContent()).includes('يدخل في الخشب'),
      true,
      'actual volume warning',
    );
    eq(
      (await p.locator('#pieceGrooveReview svg rect[fill="#2563eb"]').count()) > 0,
      true,
      'groove diagram',
    );
    eq(
      await p.locator('#pieceGrooveReview circle[stroke="#ff0000"]').count(),
      1,
      'conflicting drill red',
    );
    await p.locator('#pieceMachiningApply').click();
    await p.locator('#freePlanConfirm').click();
    out = await save(p);
    eq(out.partSettings[side.id].machining, [hole], 'operation saved without relocating');
    await p.locator('#workshopOpen').click();
    eq(
      (await p.locator('#workshopContent').textContent()).includes('يدخل في الخشب'),
      true,
      'review warning',
    );
    const d = p.waitForEvent('download');
    await p.locator('#workshopExport').click();
    const csv = await fs.readFile(await (await d).path(), 'utf8');
    eq(csv.includes('review-hole'), true, 'explicit review CSV after confirmation');
    await p.locator('#workshopClose').click();
    hole.side = hole.side === 'front' ? 'back' : 'front';
    s = setPartSettings(s, side.id, { machining: [hole] });
    await p.locator('#freeImportFile').setInputFiles(payload(s));
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    await p.locator(`[data-free-part="${side.id}"]`).click();
    eq(
      await p.locator('#pieceGrooveReview circle[stroke="#ff0000"]').count(),
      0,
      'opposite shallow face safe',
    );
    eq(errors, [], 'no runtime errors');
  } finally {
    await c.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_20_0.html', false);
  try {
    await scenario(pathToFileURL(built).href, true);
    console.log(
      'Back and groove file:// offline split, larger sheet, drill volume and undo passed',
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      /ERR_ACCESS_DENIED|ERR_FILE_NOT_FOUND|ERR_BLOCKED_BY_ADMINISTRATOR/.test(e.message)
    )
      console.log('Back and groove file:// blocked locally; CI required');
    else throw e;
  }
  console.log('PASS ' + checks + ' back stock and groove review browser checks');
} finally {
  await browser.close();
  await server.close();
}
