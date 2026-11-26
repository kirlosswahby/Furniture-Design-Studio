import test from 'node:test';
import assert from 'node:assert/strict';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
import {
  fromCabinetDocument,
  createFreeCabinet,
  configureCell,
  freeSpaces,
  freeRegions,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
import { setInternalDrawers } from '../../src/engine/design-components.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import {
  unitBackupVersion,
  decodeUnitBackup,
  decodeFreeBackup,
  decodeLibraryBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { nestOrder, validateSheetPlan } from '../../src/engine/nesting.js';
const cfg = (mode, g) => ({
  count: 2,
  drawers: 2,
  mode: 'drawer',
  bottomMode: mode,
  bottomGroove: g,
  bottomRise: 10,
  left: 25,
  right: 0,
  recess: 3,
  slide: 12.5,
  rear: 30,
  topOffset: 30,
  bottomOffset: 30,
  drawerT: 18,
  bottomT: 8,
  depth: 450,
  heights: '',
});
function make(type, mode, g) {
  if (type === 'free') {
    let s = createFreeCabinet({ W: 600, H: 720, D: 560, T: 18, B: 8, E: 1 });
    return configureCell(s, freeSpaces(s)[0].id, cfg(mode, g));
  }
  if (type === 'internal') {
    let s = fromCabinetDocument(createTemplateDesign('base1'));
    return setInternalDrawers(s, freeRegions(s)[0].id, cfg(mode, g));
  }
  const d = createTemplateDesign(type === 'desk' ? 'studyDeskDrawOne' : 'drawer3');
  Object.assign(d.model, {
    drawerBottomMode: mode,
    drawerBottomGroove: g,
    drawerBottomRise: 10,
    drawerDepth: 450,
  });
  return fromCabinetDocument(d);
}
// Signed triangle volume is independent of the box-subtraction implementation.
const volume = (geom) =>
  Math.abs(
    geom.faces.reduce((sum, f) => {
      const a = geom.points[f[0]];
      for (let i = 1; i < f.length - 1; i++) {
        const b = geom.points[f[i]],
          c = geom.points[f[i + 1]];
        sum +=
          (a[0] * (b[1] * c[2] - b[2] * c[1]) +
            a[1] * (b[2] * c[0] - b[0] * c[2]) +
            a[2] * (b[0] * c[1] - b[1] * c[0])) /
          6;
      }
      return sum;
    }, 0),
  );
for (const type of ['cabinet', 'desk', 'free', 'internal'])
  for (const mode of ['inside', 'under', 'groove'])
    for (const g of mode === 'groove' ? [5, 8, 10] : [8])
      test(`${type} ${mode} depth${g}: independent dimensions, cuts, actual routed mesh, operations and nesting`, () => {
        const s = make(type, mode, g),
          r = calculateFreeDesign(s);
        assert.deepEqual(r.issues, []);
        assert.deepEqual(r.collisions, []);
        const b = r.parts.find((p) => p.meta?.orient === 'drawerBottom'),
          pre = b.id.replace(/Bottom$/, ''),
          l = r.parts.find((p) => p.id === pre + 'SideL'),
          right = r.parts.find((p) => p.id === pre + 'SideR');
        const outerW = right.x + right.w - l.x,
          outerD = l.d,
          extra = mode === 'groove' ? 2 * g : 0;
        assert.equal(b.w, mode === 'under' ? outerW : outerW - 36 + extra);
        assert.equal(b.d, mode === 'under' ? outerD : outerD - 36 + extra);
        assert.equal(b.h, 8);
        assert.equal(b.x, l.x + (mode === 'under' ? 0 : 18 - (mode === 'groove' ? g : 0)));
        assert.equal(b.y, l.y + (mode === 'under' ? -8 : 10));
        const row = r.cuts.find((p) => p.id === b.id);
        assert.deepEqual(row.final, [b.w, b.d, 8]);
        assert.deepEqual(row.cut, [b.w, b.d, 8]);
        const scene = displayScene(s, (p) => p, { hardware: false }),
          host = scene.find((p) => p.id === l.id);
        const mesh = displayPartMesh(host, s, {}).mesh;
        const expected = l.w * l.h * l.d - (mode === 'groove' ? g * b.h * b.d : 0);
        assert.ok(Math.abs(volume(mesh) - expected) < 0.001, `${volume(mesh)} vs ${expected}`);
        const rows = collectWorkspaceCuts(
          { code: 'P001' },
          { code: 'U01', name: 'Synthetic', data: { documentType: 'free', state: s } },
        );
        const hostRow = rows.find((p) => p.id === l.id);
        assert.equal(
          hostRow.operations.some((x) => x.includes('مفحار قاع')),
          mode === 'groove',
        );
        const settings = { sheetL: 2440, sheetW: 1220, kerf: 3, trim: 10, grainLock: false };
        const plan = nestOrder(rows, settings);
        assert.equal(
          validateSheetPlan(plan, rows, settings).pieces,
          rows.filter((p) => p.cut).length,
        );
        if (mode === 'groove') {
          const restored = decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 16, state: s }));
          assert.deepEqual(restored, s);
          assert.throws(
            () => decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 15, state: s })),
            /16/,
          );
        }
      });
for (const g of [-1, 0, 18, 19, NaN])
  test('reject impossible groove depth ' + g, () =>
    assert.throws(() => make('cabinet', 'groove', g), /مفحار/),
  );
test('approved 8mm new default; protected native round trip; old serialized fixture unchanged', () => {
  const d = createCatalogTemplate('drawer3');
  assert.equal(d.model.drawerBottomGroove, 8);
  assert.equal(d.model.drawerBottomMode, 'groove');
  const items = [{ id: 'u', name: 'Synthetic', data: d }];
  assert.equal(unitBackupVersion(items), 13);
  assert.deepEqual(decodeUnitBackup(JSON.stringify({ version: 13, items })), items);
  assert.throws(() => decodeUnitBackup(JSON.stringify({ version: 12, items })), /13/);
  const old = createTemplateDesign('drawer3'),
    before = JSON.stringify(old),
    r = calculateDesign(old);
  assert.equal(r.parts.find((p) => p.id.endsWith('Bottom')).w, 503);
  assert.equal(JSON.stringify(old), before);
});
test('grooved assembly passes actual manufacturing preflight', () => {
  const d = defaultBindCabinet(createCatalogTemplate('drawer3'), initialCatalog()),
    s = fromCabinetDocument(d),
    p = {
      id: 'p',
      name: 'Synthetic',
      code: 'P001',
      units: [
        {
          id: 'u',
          code: 'U01',
          name: 'Synthetic',
          revision: 1,
          data: { documentType: 'free', state: s },
        },
      ],
      orders: [],
    };
  const r = prepareManufacturing(p, p.units, initialCatalog());
  assert.ok(r.ok, JSON.stringify(r.issues));
  const text = JSON.stringify({ projectVersion: 12, projects: [p] });
  assert.doesNotThrow(() => decodeProjectBackup(text));
  assert.throws(
    () => decodeProjectBackup(text.replace('"projectVersion":12', '"projectVersion":11')),
    /12/,
  );
  assert.doesNotThrow(() =>
    decodeLibraryBackup(
      JSON.stringify({
        libraryVersion: 9,
        templates: [],
        freeDesigns: [{ id: 'f', name: 'S', state: s }],
      }),
    ),
  );
});

test('manual bottom edge bands deduct once after the groove allowance', async () => {
  const { setPartSettings } = await import('../../src/engine/free-layout.js');
  let s = make('free', 'groove', 8);
  const b = s.panels.find((p) => p.meta?.drawerGroove);
  s = setPartSettings(s, b.id, { edges: { top: true, bottom: false, left: true, right: false } });
  const r = calculateFreeDesign(s),
    row = r.cuts.find((p) => p.id === b.id);
  assert.deepEqual(row.final, [519, 430, 8]);
  assert.deepEqual(row.cut, [518, 429, 8]);
});

test('scene derives physical panels linearly, including old designs without grooves', () => {
  for (const id of ['base1', 'drawer3']) {
    const s = fromCabinetDocument(createCatalogTemplate(id));
    let calls = 0;
    displayScene(
      s,
      (p) => {
        calls++;
        return p;
      },
      { hardware: false },
    );
    assert.ok(calls <= 3 * s.panels.length);
  }
});
