import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, chooseTemplate, applyCell, confirmPlan } from './helpers.mjs';
const built = await buildHtml(),
  server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const eq = (a, b) => {
  assert.deepEqual(a, b);
  checks++;
};
async function scenario(url, offline) {
  const c = await browser.newContext({ acceptDownloads: true });
  if (offline) await c.setOffline(true);
  const p = await c.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    console.log('DIALOG', d.message());
    return d.accept();
  });
  const expand = () =>
    p.locator('#free details').evaluateAll((xs) => xs.forEach((x) => (x.open = true)));
  async function save() {
    await p.locator('#freeSave').click();
    await p.locator('#freeSaveName').fill('Synthetic six drawers');
    const e = p.waitForEvent('download');
    await p.locator('#freeSaveForm button[type=submit]').click();
    return JSON.parse(await fs.readFile(await (await e).path(), 'utf8')).item.state;
  }
  try {
    await p.goto(url);
    if (!offline) await c.setOffline(true);
    await p.locator('#newBtn').click();
    await expand();
    await chooseTemplate(p, 'drawer3');
    await confirmPlan(p);
    await expand();
    eq(await p.locator('#freeOpen').textContent(), 'فتح الكل');
    eq(await p.locator('#general_drawerBottomMode').inputValue(), 'under');
    let data = await save();
    let faces = data.panels.filter((p) => p.meta?.role === 'face');
    await p.locator(`[data-free-part="${faces[0].id}"]`).click();
    await p.locator('#freeCellDrawers').fill('6');
    await p.locator('#freeCellDrawers').dispatchEvent('change');
    await applyCell(p);
    await confirmPlan(p);
    await expand();
    data = await save();
    faces = data.panels.filter((p) => p.meta?.role === 'face');
    eq(faces.length, 6);
    const cuts = await p.locator('#freeCuts').innerText();
    await p.locator('#freeOpen').click();
    eq(await p.locator('#freeOpen').textContent(), 'غلق الكل');
    await p.locator(`[data-free-part="${faces[0].id}"]`).click();
    eq(await p.locator('#workspaceOpenPart').textContent(), 'غلق المحدد');
    await p.locator('#workspaceOpenPart').click();
    eq(await p.locator('#workspaceOpenPart').textContent(), 'فتح المحدد');
    eq(await p.locator('#freeOpen').textContent(), 'غلق الكل');
    await p.locator('#freeOpen').click();
    eq(await p.locator('#freeOpen').textContent(), 'فتح الكل');
    eq(await p.locator('#workspaceOpenPart').textContent(), 'فتح المحدد');
    await p.locator('#workspaceOpenPart').click();
    eq(await p.locator('#workspaceOpenPart').textContent(), 'غلق المحدد');
    await p.locator('#freeOpen').click();
    eq(await p.locator('#workspaceOpenPart').textContent(), 'فتح المحدد');
    eq(await p.locator('#freeCuts').innerText(), cuts);
    eq((await save()).panels, data.panels);
    await p.addInitScript(() => {
      const k = 'furnitureStudioWorkspaceDraftV1',
        raw = localStorage.getItem(k);
      if (raw) {
        const d = JSON.parse(raw);
        d.view.drawersOpen = true;
        localStorage.setItem(k, JSON.stringify(d));
      }
    });
    if (!offline) await c.setOffline(false);
    await p.reload();
    await c.setOffline(true);
    await p.locator('#newBtn').click();
    await expand();
    eq(await p.locator('#freeOpen').textContent(), 'غلق الكل');
    await p.locator('#freeOpen').click();
    eq(await p.locator('#freeOpen').textContent(), 'فتح الكل');
    await p.locator('#freeOpen').click();
    await p.locator('#workspaceNew').click();
    await p.locator('#draftReplace').click();
    eq(await p.locator('#freeOpen').textContent(), 'فتح الكل');
    await expand();
    eq(await p.locator('#cellShelfAddition').isVisible(), true);
    await p.locator('#freeCabinet').click();
    await expand();
    await p.locator('#contextCellChoice').selectOption({ index: 1 });
    await expand();
    await p.locator('#cellShelfCount').fill('2');
    await p.locator('#cellShelfRecess').fill('30');
    await p.locator('#cellShelfAdd').click();
    await confirmPlan(p);
    const withShelves = await save();
    eq(withShelves.panels.filter((p) => p.layoutKind === 'shelf').length, 2);
    eq(
      withShelves.panels.filter((p) => p.layoutKind === 'shelf').every((p) => p.z === 30),
      true,
    );
    eq(errors, []);
  } finally {
    await c.close();
  }
}
try {
  await scenario(server.url + '/dist/' + built.split(/[\\/]/).at(-1), false);
  try {
    await scenario(pathToFileURL(built).href, true);
    console.log('Open/close file:// offline passed');
  } catch (e) {
    if (
      /ERR_BLOCKED_BY_ADMINISTRATOR|ERR_ACCESS_DENIED/.test(e.message) &&
      !process.env.FDS_REQUIRE_FILE_LAUNCH
    )
      console.log('Open/close file:// blocked locally; CI required');
    else throw e;
  }
  console.log('PASS ' + checks + ' open/close and new defaults browser checks');
} finally {
  await browser.close();
  await server.close();
}
