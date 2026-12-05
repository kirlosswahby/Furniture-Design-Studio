import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, confirmPlan } from './helpers.mjs';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
const release = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (x, m) => {
  assert(x, m);
  checks++;
};
async function scenario(url, offline = false) {
  const ctx = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1600, height: 1050 },
  });
  if (offline) await ctx.setOffline(true);
  const p = await ctx.newPage(),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept();
  });
  p.setDefaultTimeout(8000);
  try {
    await p.goto(url);
    if (!offline) await ctx.setOffline(true);
    await p.locator('#newBtn').click();
    async function expand() {
      await p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
    }
    async function load(template = 'baseShelves2') {
      const d = createTemplateDesign(template);
      if (!template.startsWith('studyDesk'))
        Object.assign(d.model, {
          W: 1000,
          H: 2200,
          D: 550,
          openTop: false,
          baseType: 'none',
          back: 'groove',
          groove: 8,
        });
      const state = fromCabinetDocument(d);
      await p.locator('#freeImportFile').setInputFiles({
        name: 'frame-test.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ freeDesignerVersion: 16, state })),
      });
      await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
      await expand();
      return state;
    }
    async function save() {
      await p.locator('#freeSave').click();
      await p.locator('#freeSaveName').fill('Synthetic independent joints');
      const event = p.waitForEvent('download');
      await p.locator('#freeSaveForm button[type=submit]').click();
      const data = JSON.parse(await readFile(await (await event).path(), 'utf8'));
      checks++;
      return data;
    }
    async function apply() {
      await p.locator('#workspaceBodyApply').click();
      await confirmPlan(p);
      await expand();
    }
    const original = await load();
    check(await p.locator('#bodyAssembly').isVisible(), 'top joint visible in assembly');
    check(await p.locator('#bodyBottomAssembly').isVisible(), 'independent bottom joint visible');
    check(
      !(await save()).item.state.sourceDocument.model.frameAssembly,
      'opening/saving legacy does not opt in',
    );
    await expand();
    await p.locator('#bodyAssembly').selectOption('top');
    await p.locator('#workspaceBodyApply').click();
    check(
      await p.locator('#freePlan').evaluate((e) => e.open),
      'joint change previews before commit',
    );
    await p.locator('#freePlanCancel').click();
    check(!(await save()).item.state.sourceDocument.model.frameAssembly, 'cancel preserves legacy');
    await expand();
    await p.locator('#bodyAssembly').selectOption('top');
    await apply();
    let saved = await save(),
      s = saved.item.state;
    check(saved.freeDesignerVersion === 19, 'new semantics use protected free19 envelope');
    assert.deepEqual(s.sourceDocument.model.frameAssembly, {
      version: 1,
      top: 'cover',
      bottom: 'between',
    });
    checks++;
    for (const [id, axis, n] of [
      ['TP_top', 'w', 1000],
      ['TP_left', 'h', 2182],
      ['TP_bottom', 'w', 964],
    ])
      check(
        s.panels.find((p) => p.id === id)[axis] === n,
        id + ' independently calculated dimension',
      );
    check(
      calculateFreeDesign(s).collisions.length === 0,
      'no solid collision including back groove',
    );
    assert.deepEqual(decodeFreeBackup(JSON.stringify(saved)), s);
    checks++;
    await p.locator('#freeUndo').click();
    check(
      !(await save()).item.state.sourceDocument.model.frameAssembly,
      'one undo restores complete prior construction',
    );
    await p.locator('#freeRedo').click();
    check(
      (await save()).item.state.sourceDocument.model.frameAssembly.top === 'cover',
      'redo restores frame intent',
    );
    await expand();
    await p.locator('#workspaceSaveDefaults').click();
    await p.locator('#bodyBottomAssembly').selectOption('top');
    await apply();
    check(
      (await save()).item.state.panels.find((p) => p.id === 'TP_left').h === 2164,
      'both caps side2164',
    );
    await expand();
    await p.locator('#workspaceLoadDefaults').click();
    await confirmPlan(p);
    check(
      (await save()).item.state.panels.find((p) => p.id === 'TP_bottom').w === 964,
      'saved defaults retain independent joints',
    );
    await expand();
    await p.locator('#bodyBase').selectOption('integrated');
    await apply();
    s = (await save()).item.state;
    check(
      s.panels.find((p) => p.id === 'TP_bottom').y === 100,
      'raised between-bottom with cap top supported',
    );
    check(s.panels.find((p) => p.id === 'TP_left').h === 2182, 'integrated sides extend to floor');
    await expand();
    await p.locator('#bodyBottomAssembly').selectOption('top');
    await p.locator('#workspaceBodyApply').click();
    check(
      alerts.at(-1).includes('وزرة'),
      'incompatible bottom cap + extended plinth refused clearly',
    );
    check(
      !(await p.locator('#freePlan').evaluate((e) => e.open)),
      'invalid construction never opens acceptable preview',
    );
    assert.deepEqual((await save()).item.state, s);
    checks++;
    await p.locator('#freeImportFile').setInputFiles({
      name: 'roundtrip.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(saved)),
    });
    await p.waitForFunction(() => document.getElementById('freeImportFile').value === '');
    check(
      (await save()).item.state.panels.find((p) => p.id === 'TP_top').w === 1000,
      'reimport retains exact cap geometry',
    );
    if (!offline) await ctx.setOffline(false);
    await p.reload();
    if (!offline) await ctx.setOffline(true);
    await p.locator('#newBtn').click();
    check(
      (await save()).item.state.sourceDocument.model.frameAssembly.top === 'cover',
      'draft reload retains choice',
    );
    await load('studyDeskDrawBoth');
    check(
      !(await p.locator('#bodyAssembly').isVisible()),
      'desk independent construction not overwritten by cabinet selector',
    );
    check(
      !(await p.locator('#bodyBottomAssembly').isVisible()),
      'desk hides both cabinet joint controls',
    );
    await load('drawer3');
    await p.locator('#bodyAssembly').selectOption('top');
    await apply();
    s = (await save()).item.state;
    const r = calculateFreeDesign(s);
    check(r.parts.filter((p) => p.sourceKind === 'face').length === 3, 'drawer fronts preserved');
    check(r.collisions.length === 0 && r.issues.length === 0, 'drawer unit valid after joint edit');
    check(errors.length === 0, 'no browser exceptions');
    check(original.sourceDocument.model.frameAssembly === undefined, 'input document unchanged');
  } finally {
    await ctx.close();
  }
}
try {
  await scenario(server.url + '/dist/furniture_design_studio_v1_27_0.html');
  try {
    await scenario(pathToFileURL(release).href, true);
    console.log(
      'PASS: independent frame assembly file:// offline UI, undo, backup and validation gate',
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      /ERR_ACCESS_DENIED|ERR_BLOCKED_BY_ADMINISTRATOR/.test(String(e))
    )
      console.log('BLOCKED: local file policy; strict Windows/Linux gate required');
    else throw e;
  }
  console.log(`PASS ${checks} independent frame assembly browser checks`);
} finally {
  await browser.close();
  await server.close();
}
