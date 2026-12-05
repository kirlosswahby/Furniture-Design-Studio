import { hasNestingFeatures } from '../../src/domain/nesting-features.js';
import { applyCell, confirmPlan } from './helpers.mjs';
import { hasRefinements } from '../../src/domain/design-options.js';
import { hasDesignOptions } from '../../src/domain/design-options.js';
import { chooseTemplate } from './helpers.mjs';
import { pathToFileURL } from 'node:url';
import { decodeProjectBackup } from '../../src/storage/backups.js';
import { roomUnitGeometry, roomBounds } from '../../src/engine/room-geometry.js';
import { multiply, perspective, lookAt, orthographic } from '../../src/rendering/room-math.js';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { buildHtml } from '../../scripts/build.mjs';
import { startServer, launchBrowser, root } from './helpers.mjs';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { validateSheetPlan } from '../../src/engine/nesting.js';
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
  const ctx = await browser.newContext({
      viewport: { width: 1700, height: 1100 },
      acceptDownloads: true,
    }),
    p = await ctx.newPage(),
    answers = [],
    errors = [],
    alerts = [];
  p.on('dialog', (d) => {
    alerts.push(d.message());
    return d.accept(d.type() === 'prompt' ? (answers.shift() ?? d.defaultValue()) : undefined);
  });
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(server.url + '/work/test.html');
  await p.locator('#roomsBtn').click();
  check(await p.locator('#rooms').isVisible(), 'room screen opens');
  answers.push('Synthetic Kitchen');
  await p.locator('#roomNewProject').click();
  answers.push('Kitchen');
  await p.locator('#roomNew').click();
  await p.locator('#rooms details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  const read = () => p.evaluate(() => __fdsTest.readRoom());
  let s = await read();
  check(
    s.project.rooms.length === 1 && s.project.rooms[0].width === 4000,
    'room created in project',
  );
  check(
    !(await p.locator('#roomError').isVisible()),
    'no render error: ' + (await p.locator('#roomError').textContent()),
  );
  await chooseTemplate(p, 'base2', true);
  s = await read();
  check(s.project.rooms[0].instances.length === 1, 'library copy placed');
  check(!(await p.locator('#roomError').isVisible()), 'valid furniture scene');
  const u = s.project.units[0],
    original = structuredClone(u.data),
    cuts = collectWorkspaceCuts(s.project, u);
  check(cuts.length > 0, 'unit manufacturing available');
  await p.locator('#roomX').fill('300.5');
  await p.locator('#roomZ').fill('1500');
  await p.locator('#roomRotation').fill('90');
  await p.locator('#roomPoseApply').click();
  s = await read();
  assert.deepEqual(collectWorkspaceCuts(s.project, s.project.units[0]), cuts);
  checks++;
  check(
    s.project.rooms[0].instances[0].x === 300.5,
    'typed coordinates are exact with snap enabled',
  );
  await p.locator('#roomRotation').fill('0');
  await p.locator('#roomPoseApply').click();
  await p.locator('[data-room-align=north]').click();
  s = await read();
  check(s.project.rooms[0].instances[0].z > 2000, 'align to actual rear');
  await p.locator('#roomUnitW').fill('700');
  await p.locator('#roomResize').click();
  await p.locator('#roomResizeConfirm').click();
  s = await read();
  check(s.project.units[0].data.model.W === 700, 'room size edit uses native engine');
  check(original.model.W !== 700, 'source library copy retained');
  await p.locator('#roomDuplicate').click();
  s = await read();
  check(
    s.project.units.length === 2 && new Set(s.project.units.map((u) => u.code)).size === 2,
    'duplicate is independent manufacturing quantity',
  );
  await p.locator('#roomUndo').click();
  check((await read()).project.units.length === 1, 'undo placement removes copied unit');
  await p.locator('#roomRedo').click();
  check((await read()).project.units.length === 2, 'redo restores copy');
  await p
    .locator('#roomInstance')
    .selectOption((await read()).project.rooms[0].instances.at(-1).id);
  await p.locator('#roomX').fill('0');
  await p.locator('#roomZ').fill('100');
  await p.locator('#roomPoseApply').click();
  await p.locator('#roomOpeningType').selectOption('window');
  await p.locator('#roomOpeningWall').selectOption('west');
  await p.locator('#roomOpeningStart').fill('400');
  await p.locator('#roomOpeningWidth').fill('1200');
  await p.locator('#roomOpeningHeight').fill('1000');
  await p.locator('#roomOpeningSill').fill('1100');
  await p.locator('#roomOpeningApply').click();
  check((await read()).project.rooms[0].openings.length === 1, 'window saved');
  await p.locator('#roomOpeningStart').fill('2900');
  await p.locator('#roomOpeningApply').click();
  check(await p.locator('#roomError').isVisible(), 'out of wall opening rejected');
  check((await read()).project.rooms[0].openings.length === 1, 'invalid edit transactional');
  await p.locator('#roomOpeningStart').fill('1800');
  await p.locator('#roomOpeningWidth').fill('900');
  await p.locator('#roomOpeningType').selectOption('door');
  await p.locator('#roomOpeningWall').selectOption('south');
  await p.locator('#roomOpeningApply').click();
  check((await read()).project.rooms[0].openings.length === 2, 'door saved separately');
  await p.locator('#roomFocus').click();
  check(await p.locator('.room-sidebar').first().isHidden(), 'focus hides sidebars');
  await p.locator('#roomFocus').click();
  await p.locator('#roomEditUnit').click();
  check(await p.locator('#free').isVisible(), 'same designer opens project unit');
  await p.locator('#free details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)));
  await p.locator('#freeW').fill('750');
  await p.locator('#freeW').dispatchEvent('change');
  await confirmPlan(p);
  await p.locator('#roomReturn').click();
  check(await p.locator('#rooms').isVisible(), 'save and return to room');
  s = await read();
  check(
    s.project.units.at(-1).data.state.W === 750,
    'detailed editor changes update room project copy',
  );
  await p.locator('#roomUnitW').fill('800');
  await p.locator('#roomResize').click();
  await p.locator('#roomResizeConfirm').click();
  await p.locator('#roomHome').click();
  await p.locator('#newBtn').click();
  await p.locator('#roomReturn').click();
  check(await p.locator('#free').isVisible(), 'stale editor cannot overwrite newer room revision');
  check(
    (await p.evaluate(() => __fdsTest.readProjects()[0].units.at(-1).data.state.W)) === 800,
    'newer room dimensions retained',
  );
  check(
    alerts.some((m) => m.includes('مراجعة أحدث')),
    'revision conflict explained',
  );
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#roomsBtn').click();
  const storedBefore = await p.evaluate(() => localStorage.getItem('furnitureStudioProjectsV1'));
  await p.locator('#roomInstance').selectOption((await read()).project.rooms[0].instances[0].id);
  await p.evaluate(() => {
    globalThis.__roomRestoreSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === 'furnitureStudioProjectsV1') throw new DOMException('quota', 'QuotaExceededError');
      return __roomRestoreSet.call(this, k, v);
    };
  });
  await p.locator('#roomX').fill('450');
  await p.locator('#roomPoseApply').click();
  check(await p.locator('#roomError').isVisible(), 'room storage failure is visible');
  assert.equal(
    await p.evaluate(() => localStorage.getItem('furnitureStudioProjectsV1')),
    storedBefore,
  );
  checks++;
  await p.evaluate(() => {
    Storage.prototype.setItem = __roomRestoreSet;
    delete globalThis.__roomRestoreSet;
  });
  await p.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('furnitureStudioProjectsV1'));
    p[0].units[0].revision++;
    localStorage.setItem('furnitureStudioProjectsV1', JSON.stringify(p));
  });
  await p.locator('#roomPoseApply').click();
  check(
    (await p.locator('#roomError').textContent()).includes('اتعدل خارج المساحة'),
    'concurrent project edit is not silently overwritten',
  );
  await p.evaluate(
    (value) => localStorage.setItem('furnitureStudioProjectsV1', value),
    storedBefore,
  );
  const event = p.waitForEvent('download');
  await p.locator('#roomExport').click();
  const downloaded = JSON.parse(await readFile(await (await event).path(), 'utf8'));
  check(
    downloaded.projectVersion ===
      (hasNestingFeatures(downloaded.projects)
        ? 16
        : hasRefinements(downloaded)
          ? 14
          : hasDesignOptions(downloaded)
            ? 13
            : 8) && downloaded.projects[0].rooms.length === 1,
    'self-contained project room backup',
  );
  await p.locator('#roomHome').click();
  await p.locator('#roomsBtn').click();
  s = await read();
  check(s.project.rooms[0].instances.length === 2, 'home return retains room');
  await p.locator('#roomTop').click();
  await p.waitForTimeout(150);
  s = await read();
  const first = s.project.rooms[0].instances[0],
    unit0 = s.project.units.find((u) => u.id === first.unitId),
    geom = roomUnitGeometry(unit0.data),
    bounds = roomBounds(geom.parts, first, geom.minY),
    rect0 = await p.locator('#roomCanvas').boundingBox(),
    target = [2000, 896, 1500],
    eye = [2000, 896 + 6600, 1500],
    halfHeight = Math.max(1500, 2000 / (rect0.width / rect0.height)) * 1.15,
    matrix = multiply(
      orthographic(
        (-halfHeight * rect0.width) / rect0.height,
        (halfHeight * rect0.width) / rect0.height,
        -halfHeight,
        halfHeight,
        10,
        200000,
      ),
      lookAt(eye, target, [0, 0, 1]),
    ),
    world = [(bounds.minX + bounds.maxX) / 2, 30, (bounds.minZ + bounds.maxZ) / 2, 1],
    clip = [0, 1, 2, 3].map((row) => world.reduce((v, n, i) => v + matrix[i * 4 + row] * n, 0)),
    sx = rect0.x + ((clip[0] / clip[3] + 1) * rect0.width) / 2,
    sy = rect0.y + ((1 - clip[1] / clip[3]) * rect0.height) / 2;
  await p.mouse.click(sx, sy);
  check((await read()).selected === first.id, 'actual 3D picking selects unit');
  const beforeDrag = structuredClone((await read()).project);
  // Grid-only regression: the new surface magnet intentionally overrides grid axes.
  await p.locator('#roomMagnet').uncheck();
  await p.locator('#roomDragMode').check();
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  await p.mouse.move(sx + 45, sy + 10, { steps: 5 });
  await p.mouse.up();
  s = await read();
  const moved = s.project.rooms[0].instances.find((i) => i.id === first.id);
  check(moved.x % 50 === 0 && moved.z % 50 === 0, 'pointer drag snaps to grid');
  assert.deepEqual(
    collectWorkspaceCuts(
      s.project,
      s.project.units.find((u) => u.id === first.unitId),
    ),
    collectWorkspaceCuts(beforeDrag, unit0),
  );
  checks++;
  await p.locator('#roomUndo').click();
  assert.deepEqual((await read()).project.rooms[0].instances[0], first);
  checks++;
  await p.locator('#roomDragMode').uncheck();
  await p.locator('#roomManufacture').click();
  await p.locator('#createOrder').click();
  await p.locator('#optimizeSheets').click();
  await p.waitForFunction(() => !document.getElementById('optimizeSheets').disabled);
  await p.locator('#nestAudit').waitFor({ state: 'visible' });
  const capturedProject = await p.evaluate(() => __fdsTest.readProjects()[0]),
    order = capturedProject.orders[0];
  const imported = decodeProjectBackup(
    JSON.stringify({
      projectVersion: hasNestingFeatures([capturedProject])
        ? 16
        : hasRefinements(capturedProject)
          ? 14
          : hasDesignOptions(capturedProject)
            ? 13
            : 8,
      projects: [capturedProject],
    }),
    [capturedProject],
    (id) => id + 'import',
  )[0];
  check(
    imported.code === 'P002' && imported.orders[0].roomSnapshot.instances.length === 2,
    'room/order backup round trip preserves snapshot',
  );
  validateSheetPlan(order.layouts, order.parts, order.settings);
  checks++;
  check(
    order.roomSnapshot.instances.length === 2,
    'captured order includes room placement snapshot',
  );
  check(
    order.parts.every((p) => !['wall', 'floor'].includes(p.kind)),
    'no architectural parts in furniture cuts',
  );
  await p.locator('#roomsBtn').count();
  await p.locator('[data-screen=home]:visible').first().click();
  await p.locator('#roomsBtn').click();
  await p.locator('#roomTop').click();
  await p.locator('#roomPerspective').click();
  await p.locator('#roomFit').click();
  await p.waitForTimeout(400);
  await p
    .locator('#rooms')
    .screenshot({ path: path.join(root, 'docs/room-workspace-v1.19.0.jpg'), quality: 85 });
  check((await read()).stats.triangles > 100, 'real meshes drawn');
  await p.locator('#roomInstance').selectOption((await read()).project.rooms[0].instances[0].id);
  await p.locator('#roomX').fill('450');
  await p.locator('#roomPoseApply').click();
  await p.locator('#roomUndo').click();
  assert.deepEqual(await p.evaluate(() => __fdsTest.readProjects()[0].orders[0]), order);
  checks++;
  const baseline = (await read()).stats.builds,
    canvas = p.locator('#roomCanvas'),
    rect = await canvas.boundingBox();
  await p.mouse.move(rect.x + rect.width * 0.5, rect.y + rect.height * 0.3);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width * 0.6, rect.y + rect.height * 0.35, { steps: 8 });
  await p.mouse.up();
  check((await read()).stats.builds === baseline, 'orbit reuses unit mesh cache');
  await p.reload();
  await p.locator('#roomsBtn').click();
  check(
    (await read()).project.rooms[0].openings.length === 2,
    'full reload restores room and openings',
  );
  await p.setViewportSize({ width: 420, height: 900 });
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
    'narrow room layout fits screen',
  );
  await p.setViewportSize({ width: 1700, height: 1100 });
  await p.locator('#roomExample').click();
  check(
    (await read()).project.units.length === 15,
    'example creates independent furnished project',
  );
  check(!(await p.locator('#roomError').isVisible()), 'example renders without errors');
  await p.waitForTimeout(200);
  await p
    .locator('#rooms')
    .screenshot({ path: path.join(root, 'docs/room-kitchen-example-v1.19.0.jpg'), quality: 85 });
  check(errors.length === 0, 'no JS errors: ' + errors.join(';'));
  await ctx.close();
  const offline = await browser.newContext({ viewport: { width: 1200, height: 950 } });
  await offline.setOffline(true);
  const prod = await offline.newPage(),
    offlineErrors = [],
    network = [];
  prod.on('pageerror', (e) => offlineErrors.push(e.message));
  prod.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url());
  });
  prod.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Offline test' : undefined));
  let direct = true;
  try {
    await prod.goto(
      pathToFileURL(path.join(root, 'dist/furniture_design_studio_v1_26_0.html')).href,
    );
  } catch (e) {
    if (
      !process.env.FDS_REQUIRE_FILE_LAUNCH &&
      String(e).includes('ERR_BLOCKED_BY_ADMINISTRATOR')
    ) {
      direct = false;
      console.log('room file:// blocked by managed policy; CI gate required');
    } else throw e;
  }
  if (direct) {
    await prod.locator('#roomsBtn').click();
    await prod.locator('#roomNewProject').click();
    await prod.locator('#roomNew').click();
    await chooseTemplate(prod, 'base2', true);
    await prod.waitForTimeout(150);
    check(
      (await prod.locator('[data-room-unit]').count()) === 1 &&
        !(await prod.locator('#roomError').isVisible()) &&
        offlineErrors.length === 0 &&
        network.length === 0 &&
        (await prod.evaluate(() => typeof __fdsTest === 'undefined')),
      'direct-file offline room WebGL and calculation',
    );
    console.log('room file:// WebGL passed');
    await prod.locator('#roomAppliances > summary').click();
    await prod.locator('#roomApplianceType').selectOption('fridge');
    await prod.locator('#roomApplianceW').fill('760');
    await prod.locator('#roomApplianceAdd').click();
    check(
      (await prod.locator('[data-room-unit]').count()) === 2 &&
        !(await prod.locator('#roomError').isVisible()),
      'offline device dimensions and rendering',
    );
    await prod.reload();
    await prod.locator('#roomsBtn').click();
    check(
      (await prod.locator('[data-room-unit]').count()) === 2 &&
        offlineErrors.length === 0 &&
        network.length === 0,
      'offline device persistence',
    );
    console.log('room devices file:// passed');
  }
  await offline.close();
  console.log('PASS', checks, 'room workspace browser checks');
} finally {
  await browser.close();
  await server.close();
}
