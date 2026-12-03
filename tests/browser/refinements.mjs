import { applyCell, confirmPlan } from './helpers.mjs';
import { customizeCell } from './helpers.mjs';
import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import path from 'node:path';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (x, m) => {
  assert.ok(x, m);
  checks++;
};
try {
  const p = await browser.newPage({ viewport: { width: 1550, height: 1000 } }),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept();
  });
  await p.goto(server.url + '/work/test.html');
  await p
    .locator('#free details[data-section]')
    .evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#newBtn').click();
  const apply = async () => {
    if (!(await p.locator('#freePlan').evaluate((e) => e.open))) {
      await confirmPlan(p);
      return;
    }
    check(await p.locator('#freePlan').evaluate((e) => e.open), 'preview ' + alerts.at(-1));
    await confirmPlan(p);
  };
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  await chooseTemplate(p, 'base1');
  await apply();
  check(await p.locator('#bodyAssembly').isVisible(), 'body assembly immediately visible');
  await p.locator('#contextCellChoice').selectOption('SOURCE_0');
  check(
    (await p.locator('#freeCellHinge').isVisible()) &&
      !(await p.locator('#freeCellSlide').isVisible()),
    'source door selected; drawer controls hidden',
  );
  await p.locator('#freeCellMode').selectOption('drawer');
  await customizeCell(p, 'freeCellSlide');
  check(
    !(await p.locator('#freeCellHinge').isVisible()) &&
      (await p.locator('#freeCellSlide').isVisible()),
    'drawer choice switches context',
  );
  await p.locator('#freeCellDrawers').fill('2');
  await applyCell(p);
  await apply();
  let s = await read();
  check(
    !s.panels.some((p) => p.templatePart && p.meta?.role === 'face') &&
      s.panels.filter((p) => p.cellId && p.meta?.role === 'face').length === 2,
    'source doors replaced by two drawer fronts',
  );
  check(
    !(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'),
    'replacement has no physical overlap',
  );
  await chooseTemplate(p, await p.locator('#workspaceCatalog').inputValue());
  await apply();
  s = await read();
  const side = s.panels.find((p) => p.layoutKind === 'sideL');
  await p.locator(`[data-free-part="${side.id}"]`).click();
  check(!(await p.locator('#workspaceShelfType').isVisible()), 'shelf properties hidden on side');
  check(
    (await p.locator('#contextEdges [data-edge=right]').getAttribute('stroke')) === '#94a3b8',
    'overlay rear edge unbanded',
  );
  await p.locator('#contextEdges [data-edge=right]').click();
  s = await read();
  check(
    s.panels.find((p) => p.id === side.id).edges.right === true,
    'green edge updates manufacturing state',
  );
  await p.locator('#freeW').fill('800');
  await p.locator('#freeW').dispatchEvent('change');
  await apply();
  check(
    (await read()).panels.find((p) => p.id === side.id).edges.right === true,
    'manual edge survives resize',
  );
  await p.locator('#contextEdges').scrollIntoViewIfNeeded();
  await p.screenshot({ path: path.join(root, 'work/refinements.png'), fullPage: true });
  assert.deepEqual(errors, []);
  checks++;
  console.log(`PASS ${checks} contextual cell and edge browser checks`);
} finally {
  await browser.close();
  await server.close();
}
