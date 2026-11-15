import assert from 'node:assert/strict';
import path from 'node:path';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (v, m) => {
  assert.ok(v, m);
  count++;
};
const bitmap = (p) => p.locator('#freeCanvas').evaluate((c) => c.toDataURL());
async function load(p) {
  await p.locator('#newBtn').click();
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#workspaceCatalog').selectOption('base2');
  await p.locator('#workspaceLoadTemplate').click();
  await p.locator('#freePlanConfirm').click();
}
try {
  const context = await browser.newContext({
      viewport: { width: 1600, height: 1150 },
      acceptDownloads: true,
    }),
    p = await context.newPage(),
    errors = [],
    answers = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) =>
    d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined),
  );
  await p.goto(server.url + '/work/test.html');
  await p.locator('#projectsBtn').click();
  await p.locator('#newProjectName').fill('Material previews');
  await p.locator('#createProject').click();
  await p.locator('[data-screen=home]:visible').first().click();
  await load(p);
  const read = () => p.evaluate(() => __fdsTest.read().freeState),
    before = await read(),
    original = calculateFreeDesign(before);
  check(
    (await p.locator('[data-finish]').count()) === 12,
    'twelve labelled wood and solid swatches',
  );
  await p.locator('#freeIndependent').check();
  await p.locator('#appearanceBody').click();
  await p.locator('[data-finish=solid-white]').click();
  await p.locator('#appearanceFront').click();
  await p.locator('[data-finish=walnut]').click();
  let s = await read();
  check(
    s.appearance.body === 'solid-white' && s.appearance.front === 'walnut',
    'independent body and front palette',
  );
  assert.deepEqual(calculateFreeDesign(s).parts, original.parts);
  assert.deepEqual(calculateFreeDesign(s).cuts, original.cuts);
  count += 2;
  check(
    JSON.stringify(s.layout) === JSON.stringify(before.layout),
    'visual editing bypasses independent-shelf topology commands',
  );
  await p.locator('#freeIndependent').uncheck();
  const image = await bitmap(p);
  await p.locator('[data-finish=solid-white]').click();
  check((await bitmap(p)) !== image, 'real canvas changes between wood grain and solid fronts');
  await p.locator('#freeViewUndo').click();
  check(
    (await read()).appearance.front === 'walnut',
    'one undo restores the selected visual finish',
  );
  await p.locator('#appearanceScale').fill('150');
  await p.locator('#appearanceScale').dispatchEvent('change');
  check((await read()).appearance.grainScale === 1.5, 'grain scale applied');
  await p.locator('#freeViewUndo').click();
  check((await read()).appearance.grainScale === 1, 'scale undo without geometry edits');
  await p.locator('#workspaceSaveDefaults').click();
  await p.locator('#appearanceBody').click();
  await p.locator('[data-finish=solid-brown]').click();
  await p.locator('#workspaceLoadDefaults').click();
  await p.locator('#freePlanConfirm').click();
  check(
    (await read()).appearance.body === 'solid-white' &&
      (await read()).appearance.front === 'walnut',
    'defaults retain both appearances',
  );
  await p.locator('#workspaceFullscreen').click();
  await p.locator('#appearanceOpen').click();
  check(
    await p.locator('#appearanceDialog').evaluate((e) => e.open),
    'palette remains usable in enlarged 3D view',
  );
  await p.locator('#appearanceFront').click();
  await p.locator('[data-finish=oak-natural]').click();
  await p.keyboard.press('Escape');
  check(
    await p.evaluate(() => document.body.classList.contains('design-fullscreen')),
    'closing palette preserves enlarged view',
  );
  await p.locator('#free #appearanceCard').waitFor({ state: 'attached' });
  check(
    (await p.locator('#free #appearanceCard').count()) === 1,
    'palette returns to its normal section',
  );
  await p.keyboard.press('Escape');
  await p.locator('#appearanceFront').click();
  await p.locator('[data-finish=walnut]').click();
  answers.push('1', 'White body and walnut fronts');
  await p.locator('#workspaceProject').click();
  check(
    await p.evaluate(
      () => __fdsTest.readProjects()[0].units[0].data.state.appearance.front === 'walnut',
    ),
    'project unit keeps appearance',
  );
  const savedEvent = p.waitForEvent('download');
  await p.locator('#freeSave').click();
  await p.locator('#freeSaveName').fill('White and walnut');
  await p.locator('#freeSaveLibrary').check();
  await p.locator('#freeSaveForm button[type=submit]').click();
  const file = await savedEvent,
    stream = await file.createReadStream(),
    chunks = [];
  for await (const c of stream) chunks.push(c);
  const buffer = Buffer.concat(chunks),
    saved = JSON.parse(buffer.toString());
  check(
    saved.item.state.appearance.front === 'walnut' &&
      saved.item.thumbnail.startsWith('data:image/png;base64,'),
    'JSON and library thumbnail contain material preview',
  );
  await p.locator('#freeBlank').click();
  await p
    .locator('#freeImportFile')
    .setInputFiles({ name: 'palette.json', mimeType: 'application/json', buffer });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  check(
    (await read()).appearance.body === 'solid-white' &&
      (await read()).appearance.front === 'walnut',
    'free JSON import restores both finishes',
  );
  await p.locator('#freeIso').click();
  await p
    .locator('#freeCanvas')
    .screenshot({ path: path.join(root, 'docs/materials-v1.11.0.jpg'), quality: 85 });
  await p
    .locator('#appearanceCard')
    .screenshot({ path: path.join(root, 'docs/materials-palette-v1.11.0.jpg'), quality: 85 });
  await p.locator('[data-screen=home]:visible').first().click();
  await p.reload();
  await p.locator('#newBtn').click();
  check(
    (await read()).appearance.front === 'walnut' &&
      (await read()).appearance.body === 'solid-white',
    'draft resumes materials after reload',
  );
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.setViewportSize({ width: 420, height: 1000 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'palette fits narrow screens without horizontal overflow',
  );
  check((await p.locator('[data-finish]').count()) === 12, 'all swatches retained on mobile');
  await p.setViewportSize({ width: 1600, height: 1150 });
  await p.evaluate(() => {
    const k = 'furnitureStudioPreferences',
      d = JSON.parse(localStorage.getItem(k));
    d.freeWorkspace.appearance.body = 'unknown';
    localStorage.setItem(k, JSON.stringify(d));
  });
  const safe = await read();
  await p.locator('#workspaceLoadDefaults').click();
  assert.deepEqual(await read(), safe);
  count++;
  // Prove collision tint survives textured rendering using a synthetic invalid assembly.
  const panel = {
    id: 'FP001',
    name: 'A',
    x: 0,
    y: 0,
    z: 0,
    w: 400,
    h: 500,
    d: 18,
    role: 'vertical',
    material: 'body',
    grain: 'L',
    edges: { top: false, bottom: false, left: false, right: false },
  };
  const collision = {
    name: 'Synthetic overlap',
    W: 900,
    H: 750,
    D: 500,
    T: 18,
    B: 8,
    E: 1,
    nextId: 3,
    panels: [panel, { ...panel, id: 'FP002', name: 'B', x: 100 }],
    appearance: { version: 1, body: 'walnut', front: 'walnut', grainScale: 1 },
  };
  await p.locator('#freeImportFile').setInputFiles({
    name: 'overlap.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 9, state: collision })),
  });
  await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
  await p.locator('#freeFront').click();
  const red = await p.locator('#freeCanvas').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 195 && d[i + 1] < 120 && d[i + 2] < 110) n++;
    return n;
  });
  check(red > 1000, 'real collisions remain visibly red over wood texture');
  check(errors.length === 0, 'no renderer or storage errors');
  await context.close();
  // Production assets remain self-contained even while selecting and rendering all samples.
  const offline = await browser.newContext({ viewport: { width: 1500, height: 1000 } }),
    release = await offline.newPage(),
    requests = [];
  release.on('request', (r) => requests.push(r.url()));
  release.on('dialog', (d) => d.accept());
  await release.goto(server.url + '/dist/furniture_design_studio_v1_11_0.html');
  await offline.setOffline(true);
  await load(release);
  await release.locator('#appearanceFront').click();
  await release.locator('[data-finish=ash-white]').click();
  check(
    (await release.locator('#appearanceFront b').textContent()).includes('عاجي'),
    'production textures render offline',
  );
  check(requests.length === 1, 'no texture downloads or external assets');
  await offline.close();
  const local = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  local.on('dialog', (d) => d.accept());
  try {
    await local.goto(
      new URL('../../dist/furniture_design_studio_v1_11_0.html', import.meta.url).href,
    );
    await load(local);
    await local.locator('#appearanceFront').click();
    await local.locator('[data-finish=walnut]').click();
    check(
      (await local.locator('#appearanceFront b').textContent()).includes('جوز'),
      'direct file material selection',
    );
    console.log('materials file:// passed');
  } catch (e) {
    if (
      !String(e.message).includes('ERR_BLOCKED_BY_ADMINISTRATOR') ||
      process.env.FDS_REQUIRE_FILE_LAUNCH === '1'
    )
      throw e;
    console.log('materials file:// blocked by managed policy; CI gate required');
  }
  await local.close();
  console.log('PASS', count, 'appearance browser checks');
} finally {
  await browser.close();
  await server.close();
}
