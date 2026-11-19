import assert from 'node:assert/strict';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser } from './helpers.mjs';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { chooseTemplate } from './helpers.mjs';
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert.ok(v, m);
  checks++;
};
try {
  const p = await browser.newPage({ viewport: { width: 1600, height: 1000 } }),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Snap test' : undefined));
  await p.goto(server.url + '/work/test.html');
  await p.locator('#roomsBtn').click();
  await p.locator('#roomNewProject').click();
  await p.locator('#roomNew').click();
  await p.locator('#rooms details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await chooseTemplate(p, 'base2', true);
  const read = () => p.evaluate(() => __fdsTest.readRoom());
  let s = await read();
  const original = s.project.units[0],
    cuts = collectWorkspaceCuts(s.project, original),
    originalId = s.selected;
  check(
    (await p.locator('.room-toolbar [data-room-wall]').count()) === 4,
    'wall toggles in scene toolbar',
  );
  check(
    (await p.locator('#roomSettings [data-room-wall]').count()) === 0,
    'no wall display controls in room settings',
  );
  await p.locator('#roomAttach').click();
  s = await read();
  check(
    (await p.locator('#roomWallDistance').textContent()).includes('0'),
    'attach displays exact contact',
  );
  await p.locator('#roomX').fill('0');
  await p.locator('#roomZ').fill('1000');
  await p.locator('#roomPoseApply').click();
  await p.locator('#roomWallRotate').check();
  await p.locator('#roomAttach').click();
  s = await read();
  check(s.project.rooms[0].instances[0].rotation === 270, 'explicit back-to-west rotation');
  await p.locator('#roomViewUndo').click();
  await p.locator('#roomWallRotate').uncheck();
  await p.locator('#roomCanvas').focus();
  await p.keyboard.press('Control+c');
  await p.keyboard.press('Control+v');
  s = await read();
  check(
    s.project.units.length === 2 && s.selected !== originalId,
    'keyboard pastes independent placement',
  );
  check(s.project.units[0].code !== s.project.units[1].code, 'unique manufacturing unit code');
  assert.deepEqual(s.project.units[0].data, s.project.units[1].data);
  checks++;
  const pasted = structuredClone(s.project.units[1]);
  await p.locator('#roomViewUndo').click();
  check((await read()).project.units.length === 1, 'undo paste');
  await p.locator('#roomViewRedo').click();
  check((await read()).project.units.length === 2, 'redo paste');
  await p.locator('#roomX').focus();
  await p.keyboard.press('Control+c');
  await p.keyboard.press('Control+v');
  check((await read()).project.units.length === 2, 'input shortcuts stay in field');
  await p.locator('#roomInstance').selectOption(originalId);
  await p.locator('#roomApplianceType').selectOption('fridge');
  for (const k of ['W', 'H', 'D']) await p.locator('#roomAppliance' + k).fill('200');
  await p.locator('#roomApplianceAdd').click();
  for (const [id, v] of [
    ['roomX', 2500],
    ['roomZ', 2785],
    ['roomY', 0],
    ['roomRotation', 0],
  ])
    await p.locator('#' + id).fill('' + v);
  await p.locator('#roomPoseApply').click();
  await p.locator('#roomSnap').uncheck();
  await p.locator('#roomDragMode').check();
  await p.locator('#roomTop').click();
  await p.waitForTimeout(150);
  async function drag(dx, dz, alt = false) {
    const state = await read(),
      a = state.project.rooms[0].appliances[0],
      rect = await p.locator('#roomCanvas').boundingBox(),
      half = Math.max(1500, 2000 / (rect.width / rect.height)) * 1.15,
      scale = rect.height / (2 * half),
      sx = rect.x + rect.width / 2 + (a.x + 100 - 2000) * scale,
      sy = rect.y + rect.height / 2 - (a.z + 100 - 1500) * scale;
    await p.mouse.move(sx, sy);
    if (alt) await p.keyboard.down('Alt');
    await p.mouse.down();
    await p.mouse.move(sx + dx * scale, sy - dz * scale, { steps: 10 });
    await p.mouse.up();
    if (alt) await p.keyboard.up('Alt');
  }
  await drag(100, 0);
  s = await read();
  check(
    Math.abs(s.project.rooms[0].appliances[0].z - 2800) < 0.01,
    'actual mouse drag snaps to wall',
  );
  await drag(50, -100);
  s = await read();
  check(
    Math.abs(s.project.rooms[0].appliances[0].z - 2800) < 0.01,
    'subsequent drag keeps wall contact',
  );
  await drag(50, -150, true);
  s = await read();
  check(s.project.rooms[0].appliances[0].z < 2700, 'Alt releases magnet');
  await p.locator('#roomDetach').click();
  check(!(await p.locator('#roomMagnet').isChecked()), 'explicit free-move action');
  assert.deepEqual(collectWorkspaceCuts(s.project, s.project.units[0]), cuts);
  checks++;
  await p.reload();
  await p.locator('#roomsBtn').click();
  s = await read();
  check(
    s.project.units.length === 2 && s.project.units[1].id === pasted.id,
    'paste survives reload',
  );
  assert.deepEqual(s.project.units[0].data, original.data);
  checks++;
  await p.setViewportSize({ width: 420, height: 900 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'toolbar fits mobile',
  );
  check(errors.length === 0, errors.join(';'));
  console.log('PASS', checks, 'room magnet and clipboard browser checks');
} finally {
  await browser.close();
  await server.close();
}
