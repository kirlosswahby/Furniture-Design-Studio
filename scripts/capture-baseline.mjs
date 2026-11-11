// Run only when deliberately establishing an approved baseline, never during npm test.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { startServer, launchBrowser } from '../tests/browser/helpers.mjs';
const server = await startServer(),
  browser = await launchBrowser();
try {
  const page = await browser.newPage();
  await page.goto(server.url + '/furniture_design_studio_v1_0_13.html');
  const cases = await page.evaluate(() => {
    const rows = [];
    function record(name) {
      rebuild();
      rows.push({
        name,
        input: snapshot(),
        expected: {
          parts: parts,
          cuts: parts.map((p) => ({
            id: p.id,
            code: partShortCode(p),
            final: dims(p),
            cut: cutDims(p),
            edges: edgeSides(p),
            material: material(p),
            grain: grain(p),
          })),
          error,
        },
      });
    }
    for (const t of templates) {
      loadTemplate(t[1], true);
      record(t[1]);
    }
    for (const id of [
      'base2',
      'baseShelves1',
      'wall2',
      'drawer3',
      'studyDeskDoor',
      'studyDeskDrawBoth',
      'studyDeskDrawDoor',
    ])
      for (const mount of ['overlay', 'inset'])
        for (const bottom of ['inside', 'under']) {
          loadTemplate(id, true);
          model.mount = mount;
          model.drawerBottomMode = bottom;
          record([id, mount, bottom].join('/'));
        }
    for (const baseType of ['integrated', 'plinth', 'legs']) {
      loadTemplate('base2', true);
      model.baseType = baseType;
      record('base/' + baseType);
    }
    for (const assembly of ['sides', 'top'])
      for (const sections of [1, 2, 4]) {
        loadTemplate('wall2', true);
        model.assembly = assembly;
        model.back = 'groove';
        model.backSections = sections;
        record('groove/' + assembly + '/' + sections);
      }
    loadTemplate('base2', true);
    bayTiers[0] = [
      { height: 250, columns: [newCell('open', 1), newCell('door', 0)] },
      { height: null, columns: [newCell('drawer', 0, 2)] },
    ];
    record('mixed-tiers');
    loadTemplate('wallOpen', true);
    bayTiers[0][0].columns[0].shelfSlots = [
      { id: 0, pos: 100 },
      { id: 1, pos: 125 },
    ];
    partConfig.shelf_b0t0c0_0 = { thickness: 35 };
    partConfig.shelf_b0t0c0_1 = { thickness: 35 };
    record('reject/thick-shelves');
    loadTemplate('drawer3', true);
    model.mount = 'inset';
    model.drawerBottomMode = 'under';
    model.drawerBottomOffset = 3;
    record('reject/under-bottom');
    loadTemplate('drawer3', true);
    model.mount = 'inset';
    partConfig.drawerFace_b0t0c0_0 = { thickness: 30, material: 'ميلامين', grain: 'W' };
    overrides.left = { sides: { top: true, bottom: false, left: false, right: true } };
    cutExcluded.add('back');
    record('per-part-overrides');
    loadTemplate('studyDeskWide', true);
    model.deskCells.right.baseStyle = 'legs';
    record('desk-right-legs');
    loadTemplate('drawer3', true);
    model.drawerDepth = 9999;
    record('reject/depth');
    return rows;
  });
  const fixtures = cases.map(({ expected, ...other }) => ({
    ...other,
    error: expected.error,
    expectedHash: createHash('sha256').update(JSON.stringify(expected)).digest('hex'),
    expectedPartCount: expected.parts.length,
  }));
  await writeFile(
    new URL('../tests/fixtures/v1.0.13.json', import.meta.url),
    JSON.stringify(
      { baseline: 'v1.0.13', blob: 'f2ae3c2e8460075802acc6c5e47157f506275166', cases: fixtures },
      null,
      2,
    ) + '\n',
  );
  console.log('Captured', fixtures.length, 'approved legacy cases');
} finally {
  await browser.close();
  await server.close();
}
