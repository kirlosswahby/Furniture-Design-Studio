import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
export const root = fileURLToPath(new URL('../../', import.meta.url));
export async function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const f = path.resolve(
        root,
        '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname),
      );
      if (!f.startsWith(root)) throw Error('Forbidden');
      res.setHeader(
        'Content-Type',
        f.endsWith('.html')
          ? 'text/html; charset=utf-8'
          : f.endsWith('.js')
            ? 'text/javascript; charset=utf-8'
            : 'application/octet-stream',
      );
      res.end(await readFile(f));
    } catch {
      res.statusCode = 404;
      res.end('Not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
export async function launchBrowser() {
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true,
    args: ['--no-sandbox'],
  });
}
/** Exercise the public illustrated chooser, including its immediate selection/close behavior. */
export async function chooseTemplate(page, id, room = false) {
  const value = room ? 'template:' + id : id;
  const select = room ? '#roomSource' : '#workspaceCatalog';
  const name = await page
    .locator(select + ' option')
    .evaluateAll((options, value) => options.find((o) => o.value === value)?.textContent, value);
  await page.locator(room ? '#roomBrowseUnits' : '#workspaceBrowseUnits').click();
  const dialog = page.locator(room ? '#roomUnitPicker' : '#designerUnitPicker');
  await dialog.locator('[data-search]').fill(name || id);
  await dialog.locator('[data-picker-id="template:' + id + '"]').click();
}

/** Public v1.23 controls, shared by regression workflows after removing duplicate editors. */
export async function customizeCell(page, id) {
  const map = {
    freeCellMount: 'mount',
    freeCellGap: 'G',
    freeCellBetweenGap: 'doorGap',
    freeCellSlide: 'slideClearance',
    freeCellDepth: 'drawerDepth',
    freeCellRear: 'drawerRearClearance',
    freeCellTopOffset: 'drawerTopOffset',
    freeCellBottomOffset: 'drawerBottomOffset',
    freeCellBottomMode: 'drawerBottomMode',
    freeCellBottomGroove: 'drawerBottomGroove',
    freeCellBottomRise: 'drawerBottomRise',
  };
  await page.locator('#free details').evaluateAll((xs) => xs.forEach((e) => (e.open = true)));
  const toggle = page.locator(`[data-custom-setting="${map[id]}"]`);
  if (!(await page.locator('#' + id).isVisible()) && (await toggle.isVisible()))
    await toggle.check();
}
export async function chooseWood(page, group, code) {
  await page
    .locator('#assemblyMaterials details')
    .evaluateAll((xs) => xs.forEach((e) => (e.open = true)));
  await page.locator(`[data-wood-select="materialGroup_${group}"]`).click();
  const index = await page
    .locator('#materialGroup_' + group + ' option')
    .evaluateAll((xs, code) => xs.findIndex((e) => e.value === code), code);
  await page.locator(`#woodPicker [data-wood-option="${index}"]`).click();
  await page.locator('#applyAssemblyMaterials').click();
  if (await page.locator('#freePlan').isVisible()) await page.locator('#freePlanConfirm').click();
}

export async function applyCell(page) {
  if (await page.locator('#freeCellApply').isEnabled())
    await page.locator('#freeCellApply').click();
}
export async function confirmPlan(page) {
  if (await page.locator('#freePlan').evaluate((e) => e.open))
    await page.locator('#freePlanConfirm').click();
  else if ((await page.locator('#freeStatus').getAttribute('data-edit-mode')) !== 'live')
    throw Error('Expected an explicit preview or a committed live edit');
}
