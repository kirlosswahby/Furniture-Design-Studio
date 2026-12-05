import { hasNestingFeatures } from '../../src/domain/nesting-features.js';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import { chooseTemplate } from './helpers.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { decodeProjectBackup } from '../../src/storage/backups.js';
await buildHtml();
await buildHtml({ test: true });
const server = await startServer(),
  browser = await launchBrowser();
let checks = 0;
const check = (v, m) => {
  assert.ok(v, m);
  checks++;
};
try {
  const p = await browser.newPage({
      viewport: { width: 1600, height: 1000 },
      acceptDownloads: true,
    }),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Synthetic interaction' : undefined));
  await p.goto(server.url + '/work/test.html');
  await p.locator('#roomsBtn').click();
  await p.locator('#roomNewProject').click();
  await p.locator('#roomNew').click();
  const read = () => p.evaluate(() => __fdsTest.readRoom());
  const expand = () =>
    p.locator('#rooms details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  const pose = async (x, z, y = 0, rotation = 0) => {
    for (const [id, v] of [
      ['roomX', x],
      ['roomZ', z],
      ['roomY', y],
      ['roomRotation', rotation],
    ])
      await p.locator('#' + id).fill(String(v));
    await p.locator('#roomPoseApply').click();
  };
  const pixels = async () => {
    await p.waitForTimeout(100);
    return p.locator('#roomCanvas').evaluate((c) => c.toDataURL());
  };
  await expand();
  await chooseTemplate(p, 'base2', true);
  let s = await read();
  const baseId = s.selected,
    cuts = collectWorkspaceCuts(s.project, s.project.units[0]),
    doc = structuredClone(s.project.units[0].data);
  check(await p.locator('#roomDoors').isEnabled(), 'door action available for hinged unit');
  check(await p.locator('#roomDrawers').isDisabled(), 'drawer action irrelevant on door-only unit');
  const closed = await pixels(),
    stored = await p.evaluate(() => localStorage.getItem('furnitureStudioProjectsV1'));
  await p.locator('#roomDoors').click();
  const opened = await pixels();
  check(closed !== opened, 'actual rendered door geometry changes');
  check((await read()).views[baseId].doorsOpen, 'selected door state enabled');
  check(
    (await p.evaluate(() => localStorage.getItem('furnitureStudioProjectsV1'))) === stored,
    'presentation does not write manufacturing project',
  );
  await p.locator('#roomFaces').click();
  check((await pixels()) !== opened, 'front hiding changes rendered scene');
  await p.locator('#roomDoors').click();
  await p.locator('#roomFaces').click();
  await p.locator('#roomFocus').click();
  check(await p.locator('#roomViewUndo').isVisible(), 'undo visible in enlarged scene');
  check(
    await p.locator('#roomFrontControls').isVisible(),
    'front controls visible in enlarged scene',
  );
  await p.locator('#roomFocus').click();
  await chooseTemplate(p, 'drawer3', true);
  s = await read();
  const drawerId = s.selected,
    beforeDrawer = await pixels();
  check(await p.locator('#roomDoors').isDisabled(), 'door action irrelevant on drawer-only unit');
  await p.locator('#roomDrawers').click();
  check((await pixels()) !== beforeDrawer, 'actual drawer meshes move');
  check(!(await read()).views[baseId].drawersOpen, 'view changes isolated from other unit');
  const beforeMove = structuredClone((await read()).project);
  await p.locator('#roomCanvas').focus();
  await p.keyboard.press('Control+ArrowRight');
  s = await read();
  const old = beforeMove.rooms[0].instances.find((i) => i.id === drawerId),
    moved = s.project.rooms[0].instances.find((i) => i.id === drawerId);
  check(moved.x === old.x + 50 && moved.z === old.z, 'Ctrl+Right follows rear wall with Snap50');
  assert.deepEqual(
    collectWorkspaceCuts(s.project, s.project.units[1]),
    collectWorkspaceCuts(beforeMove, beforeMove.units[1]),
  );
  checks++;
  await p.locator('#roomViewUndo').click();
  check((await read()).project.rooms[0].instances[1].x === old.x, 'scene undo restores exact move');
  await p.locator('#roomViewRedo').click();
  check((await read()).project.rooms[0].instances[1].x === moved.x, 'scene redo reapplies move');
  const count = (await read()).project.units.length;
  await p.locator('#roomX').focus();
  await p.keyboard.press('Delete');
  await p.keyboard.press('Control+ArrowRight');
  check(
    (await read()).project.units.length === count &&
      (await read()).project.rooms[0].instances[1].x === moved.x,
    'keyboard edits in numeric field do not remove or move unit',
  );
  await p.locator('#roomResize').click();
  await p.keyboard.press('Delete');
  check((await read()).project.units.length === count, 'dialog guards Delete');
  await p.locator('#roomResizeCancel').click();
  await p.locator('#roomCanvas').focus();
  await p.keyboard.press('Delete');
  check(
    (await read()).project.units.length === count - 1,
    'Delete removes selected dedicated unit',
  );
  await p.locator('#roomViewUndo').click();
  check((await read()).project.units.length === count, 'undo restores deleted quantity');
  await p.locator('#roomViewRedo').click();
  check((await read()).project.units.length === count - 1, 'redo deletes again');
  await p.locator('#roomApplianceType').selectOption('fridge');
  check((await p.locator('#roomApplianceH').inputValue()) === '1800', 'editable fridge defaults');
  for (const [k, v] of [
    ['W', 760],
    ['H', 1900],
    ['D', 720],
  ])
    await p.locator('#roomAppliance' + k).fill(String(v));
  await p.locator('#roomApplianceName').fill('Custom fridge');
  await p.locator('#roomApplianceAdd').click();
  s = await read();
  const fridgeId = s.selected;
  check(
    s.project.rooms[0].appliances[0].H === 1900 && s.project.units.length === 1,
    'device has dimensions without manufacturing unit',
  );
  check(
    (await p.locator('#roomEditUnit').isHidden()) &&
      (await p.locator('#roomFrontControls').isHidden()),
    'device has no furniture designer or wooden fronts',
  );
  await p.locator('#roomUnitW').fill('800');
  await p.locator('#roomUnitH').fill('1950');
  await p.locator('#roomUnitD').fill('750');
  await p.locator('#roomResize').click();
  await p.locator('#roomResizeConfirm').click();
  check((await read()).project.rooms[0].appliances[0].W === 800, 'device dimension edit saved');
  await p.locator('#roomDeviceColor').fill('#f2eeee');
  await p.locator('#roomDeviceColor').dispatchEvent('change');
  check((await read()).project.rooms[0].appliances[0].color === '#f2eeee', 'device colour saved');
  await p.locator('#roomRotate90').click();
  check((await read()).project.rooms[0].appliances[0].rotation === 90, 'device rotates');
  await p.locator('#roomDuplicate').click();
  check((await read()).project.rooms[0].appliances.length === 2, 'device copy is separate');
  await p.locator('#roomCanvas').focus();
  await p.keyboard.press('Delete');
  check(
    (await read()).project.rooms[0].appliances.length === 1,
    'Delete removes device without touching furniture',
  );
  await p.locator('#roomApplianceW').fill('0');
  await p.locator('#roomApplianceAdd').click();
  check(
    (await p.locator('#roomError').isVisible()) &&
      (await read()).project.rooms[0].appliances.length === 1,
    'invalid appliance transaction preserves previous model',
  );
  await p.locator('#roomApplianceType').selectOption('cooker');
  await p.locator('#roomApplianceAdd').click();
  s = await read();
  const cookerId = s.selected;
  check(s.project.rooms[0].appliances[1].type === 'cooker', 'separate cooker mesh/model');
  await pose(2500, 2000);
  await p.locator('#roomInstance').selectOption(baseId);
  await pose(500, 2200);
  await p.locator('[data-room-align=north]').click();
  await p.locator('#roomInstance').selectOption(fridgeId);
  await pose(1090, 2250);
  check(
    (await read()).stats.collisionSurfaces > 0 &&
      (await p.locator('[data-room-issue]').count()) > 0,
    'appliance overlap generates involved-side warning surfaces',
  );
  await p.waitForTimeout(150);
  const redPixels = await p.locator('#roomCanvas').evaluate((c) => {
    const gl = c.getContext('webgl'),
      data = new Uint8Array(c.width * c.height * 4);
    gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    let n = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] > 150 && data[i + 1] < 60 && data[i + 2] < 60) n++;
    return n;
  });
  check(redPixels > 20, 'actual red contact patch drawn in WebGL');
  await pose(1500, 2250);
  check(
    (await read()).stats.collisionSurfaces === 0,
    'warning disappears after clearance restored',
  );
  await p.locator('#roomInstance').selectOption(baseId);
  await p.locator('#roomTop').click();
  await p.locator('#roomCanvas').scrollIntoViewIfNeeded();
  await p.waitForTimeout(150);
  // Top orthographic projection is independent of height: derive its screen location from room fit.
  s = await read();
  const a = s.project.rooms[0].appliances[0],
    rect = await p.locator('#roomCanvas').boundingBox(),
    half = Math.max(1500, 2000 / (rect.width / rect.height)) * 1.15;
  const sx =
      rect.x +
      rect.width / 2 +
      (((a.x + a.W / 2 - 2000) / ((half * rect.width) / rect.height)) * rect.width) / 2,
    sy = rect.y + rect.height / 2 - (((a.z + a.D / 2 - 1500) / half) * rect.height) / 2;
  await p.mouse.click(sx, sy);
  check((await read()).selected === fridgeId, 'actual 3D picking selects device');
  const dl = p.waitForEvent('download');
  await p.locator('#roomExport').click();
  const data = JSON.parse(await readFile(await (await dl).path(), 'utf8'));
  check(
    data.projectVersion ===
      (hasNestingFeatures(data.projects)
        ? 16
        : hasRefinements(data)
          ? 14
          : hasDesignOptions(data)
            ? 13
            : 9),
    'device projects export version9',
  );
  const imported = decodeProjectBackup(JSON.stringify(data));
  assert.deepEqual(imported[0].rooms, data.projects[0].rooms);
  checks++;
  s = await read();
  assert.deepEqual(collectWorkspaceCuts(s.project, s.project.units[0]), cuts);
  checks++;
  assert.deepEqual(s.project.units[0].data, doc);
  checks++;
  // All settings live in a separately scrollable right sidebar; scene does not follow its scroll.
  await expand();
  check((await p.locator('.room-sidebar').count()) === 1, 'one settings sidebar');
  const geometry = await p.evaluate(() => {
    const a = document.querySelector('.room-sidebar').getBoundingClientRect(),
      b = document.querySelector('.room-stage').getBoundingClientRect();
    return { ax: a.x, bx: b.x, width: b.width, vw: innerWidth };
  });
  check(
    geometry.ax > geometry.bx && geometry.width > geometry.vw * 0.65,
    'right settings and enlarged scene',
  );
  const beforeScroll = await p.locator('#roomCanvas').boundingBox();
  await p.locator('.room-sidebar').evaluate((e) => (e.scrollTop = e.scrollHeight));
  const afterScroll = await p.locator('#roomCanvas').boundingBox();
  check(
    await p.locator('.room-sidebar').evaluate((e) => e.scrollTop > 100),
    'settings own scroll area',
  );
  check(
    Math.abs(beforeScroll.y - afterScroll.y) < 1 &&
      Math.abs(beforeScroll.height - afterScroll.height) < 1,
    '3D remains stationary while settings scroll',
  );
  await p.reload();
  await p.locator('#roomsBtn').click();
  s = await read();
  check(
    s.project.rooms[0].appliances.length === 2 && s.project.rooms[0].appliances[0].H === 1950,
    'full reload restores appliances and dimensions',
  );
  await expand();
  await p.locator('#roomInstance').selectOption(baseId);
  await p.locator('#roomManufacture').click();
  await p.locator('#createOrder').click();
  const captured = await p.evaluate(() => __fdsTest.readProjects()[0]),
    order = captured.orders[0];
  check(
    order.units.length === 1 && order.roomSnapshot.appliances.length === 2,
    'order captures layout appliances without wooden quantities',
  );
  check(
    order.parts.length === cuts.length && order.parts.every((r) => r.materialId),
    'manufacturing only contains original wood',
  );
  const backup = decodeProjectBackup(
    JSON.stringify({
      projectVersion: hasNestingFeatures([captured])
        ? 16
        : hasRefinements(captured)
          ? 14
          : hasDesignOptions(captured)
            ? 13
            : 9,
      projects: [captured],
    }),
  );
  assert.deepEqual(backup[0].orders[0].roomSnapshot.appliances, order.roomSnapshot.appliances);
  checks++;
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#roomsBtn').click();
  await p.setViewportSize({ width: 420, height: 900 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'small screen has no horizontal overflow',
  );
  check(errors.length === 0, 'no JS errors: ' + errors.join(';'));
  await p.setViewportSize({ width: 1600, height: 1000 });
  await p.locator('.room-sidebar').evaluate((e) => (e.scrollTop = 0));
  await p.locator('#roomPerspective').click();
  await p.locator('#roomFit').click();
  await p.waitForTimeout(200);
  await p
    .locator('#rooms')
    .screenshot({ path: path.join(root, 'docs/room-interaction-v1.19.0.jpg'), quality: 85 });
  console.log('PASS', checks, 'room interaction and appliance browser checks');
} finally {
  await browser.close();
  await server.close();
}
