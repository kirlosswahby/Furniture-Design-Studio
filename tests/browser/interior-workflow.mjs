import { applyCell, confirmPlan } from './helpers.mjs';
import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import path from 'node:path';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let count = 0;
const check = (x, m) => {
  assert.ok(x, m);
  count++;
};
try {
  const p = await browser.newPage({ viewport: { width: 1500, height: 1000 } }),
    errors = [],
    alerts = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => {
    alerts.push(d.message());
    d.accept();
  });
  await p.goto(server.url + '/work/test.html');
  await p.locator('#newBtn').click();
  check(
    (await p.locator('#free details[data-section]:not([open])').count()) > 5,
    'settings initially folded',
  );
  check(await p.locator('#freeCanvas').isVisible(), '3D stays visible');
  const open = async (id) =>
    p.locator(id).evaluate((e) => {
      const d = e.closest('details[data-section]');
      if (d) d.open = true;
    });
  const apply = async () => {
    if (!(await p.locator('#freePlan').evaluate((e) => e.open))) {
      await confirmPlan(p);
      return;
    }
    check(await p.locator('#freePlan').evaluate((e) => e.open), 'preview ' + alerts.at(-1));
    await confirmPlan(p);
  };
  const read = () => p.evaluate(() => __fdsTest.read().freeState);
  await open('#freeCabinet');
  await p.locator('#freeCabinet').click();
  await open('#contextCellChoice');
  await p.locator('#contextCellChoice').selectOption({ index: 1 });
  await p.locator('#freeCellMode').selectOption('door');
  await applyCell(p);
  await apply();
  await p.locator('#freeAddShelves').evaluate((e) => {
    const d = e.closest('.card').querySelector(':scope > details');
    if (d) d.open = true;
  });
  await p.locator('#freeAddShelves').click();
  await apply();
  let s = await read(),
    shelf = s.panels.find((p) => p.layoutKind === 'shelf');
  check(shelf.z === 20 && shelf.z + shelf.d === 492, 'inset shelf fits front and back');
  await p.locator('#freeAddShelves').evaluate((e) => {
    const d = e.closest('.card').querySelector(':scope > details');
    if (d) d.open = true;
  });
  await p.locator('#redistributeShelves').click();
  await apply();
  s = await read();
  check(
    s.panels.filter((p) => p.layoutKind === 'shelf').length === 2,
    'two shelves after redistribution',
  );
  await open('#freeFrontPlan');
  check(
    (await p.locator('#freeFrontPlan [data-free-space]').count()) === 3,
    'three selectable leaf cells',
  );
  await p.locator('#freeFrontPlan [data-free-space]').first().click();
  await p.locator('#freeCellMode').selectOption('drawer');
  await p.locator('#freeCellDrawers').fill('1');
  await applyCell(p);
  await apply();
  s = await read();
  check(
    s.panels.filter((p) => p.meta?.role === 'face').length === 2,
    'drawer separated from shortened outer door',
  );
  check(!(await p.locator('#freeValidation').textContent()).includes('تداخل فعلي'), 'no overlaps');
  shelf = s.panels.find((p) => p.layoutKind === 'shelf');
  await open('#freeParts');
  await p.locator(`[data-free-part="${shelf.id}"]`).click();
  check(
    (await p.locator('#fpD').isVisible()) &&
      (await p.locator('#workspaceBinding').inputValue()) === 'linked',
    'piece editor opens with correct linked state',
  );
  await p.locator('#fpD').fill('400');
  await p.locator('#fpD').dispatchEvent('change');
  await apply();
  s = await read();
  check(s.panels.find((p) => p.id === shelf.id).z === 92, 'depth removed from front');
  check(
    (await p
      .locator('#free .rightcol > .card')
      .first()
      .locator('summary')
      .first()
      .textContent()) === 'ضبط القطعة',
    'editor above components',
  );
  check(
    await p
      .locator('#workspaceDetailedCuts')
      .evaluate((e) => e.parentElement.classList.contains('grid')),
    'detailed cuts at bottom of workspace',
  );
  check((await p.locator('#freeCuts tr').count()) === s.panels.length, 'cut rows match parts');
  await p.locator(`#freeCuts [data-cut-part="${shelf.id}"]`).click();
  check((await p.locator('#fpD').inputValue()) === '400', 'cut row selects piece');
  check(
    await p.evaluate(() => {
      const t = document.querySelector('#workspaceDetailedCuts').getBoundingClientRect();
      return [
        ...document.querySelectorAll(
          '#free .grid > .leftcol,#free .grid > .rightcol,#free .grid > .centercol',
        ),
      ].every((c) => c.getBoundingClientRect().bottom <= t.top + 1);
    }),
    'columns do not overlap detailed table',
  );
  await p.evaluate(() => {
    document.querySelectorAll('#free .grid > div').forEach((e) => (e.scrollTop = 0));
    window.scrollTo(0, 0);
  });
  await p.screenshot({ path: path.join(root, 'work/interior-workflow.png'), fullPage: true });
  assert.deepEqual(errors, []);
  count++;
  console.log(`PASS ${count} folding, depth, redistribution and front split browser checks`);
} finally {
  await browser.close();
  await server.close();
}
