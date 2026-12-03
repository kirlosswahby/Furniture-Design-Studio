import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGeneralManufacturing,
  generalManufacturing,
} from '../../src/application/manufacturing-settings.js';
import {
  createFreeCabinet,
  configureBody,
  configureCell,
  freeSpaces,
  fromCabinetDocument,
} from '../../src/engine/free-layout.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
function cabinet() {
  return configureBody(createFreeCabinet(), { baseType: 'none' });
}
test('explicit general apply preserves its input and legacy custom equipment', () => {
  let s = cabinet();
  const id = freeSpaces(s)[0].id;
  s = configureCell(s, id, {
    mode: 'door',
    mount: 'inset',
    gap: 5,
    betweenGap: 2,
    clearanceVersion: 2,
  });
  const original = JSON.stringify(s),
    n = applyGeneralManufacturing(s, { G: 3 });
  assert.equal(JSON.stringify(s), original);
  assert.equal(n.layout.cells[0].gap, 5);
  assert.equal(generalManufacturing(n).G, 3);
  assert.deepEqual(calculateFreeDesign(n).cuts, calculateFreeDesign(s).cuts);
});
test('matching local setting follows on explicit apply and reset clears a different customization', () => {
  let s = cabinet();
  s = configureCell(s, freeSpaces(s)[0].id, {
    mode: 'door',
    mount: 'inset',
    gap: generalManufacturing(s).G,
    clearanceVersion: 2,
  });
  const n = applyGeneralManufacturing(s, { G: 3 });
  assert.equal(n.layout.cells[0].gap, 3);
  const r = applyGeneralManufacturing(n, { G: 4 }, true);
  assert.equal(r.layout.cells[0].gap, 4);
});
test('native source settings retain original identities and do not add fronts', () => {
  const s = fromCabinetDocument(createTemplateDesign('base2'));
  const n = applyGeneralManufacturing(s, { doorGap: 4 });
  assert.deepEqual(
    n.panels.map((p) => p.id),
    s.panels.map((p) => p.id),
  );
  assert.equal(n.sourceDocument.model.doorGap, 4);
});
test('unknown general parameters cannot change dimensions or identities', () => {
  assert.throws(() => applyGeneralManufacturing(cabinet(), { W: 1000 }), /غير مدعوم/);
});
test('free-board defaults never create a second cabinet frame or change IDs', () => {
  const s = createFreeCabinet(),
    ids = s.panels.map((p) => p.id);
  const n = applyGeneralManufacturing(s, { drawerRearClearance: 45 });
  assert.deepEqual(
    n.panels.map((p) => p.id),
    ids,
  );
  assert.deepEqual(calculateFreeDesign(n).cuts, calculateFreeDesign(s).cuts);
  assert.equal(n.layout.manufacturingDefaults.drawerRearClearance, 45);
  assert.equal(JSON.parse(JSON.stringify(n)).layout.manufacturingDefaults.drawerRearClearance, 45);
});
test('invalid preferences reject before changing the input', () => {
  const s = createFreeCabinet(),
    text = JSON.stringify(s);
  for (const patch of [
    { G: -1 },
    { drawerDepth: NaN },
    { drawerT: 0 },
    { mount: 'half' },
    { drawerBottomMode: 'guess' },
  ])
    assert.throws(() => applyGeneralManufacturing(s, patch));
  assert.equal(JSON.stringify(s), text);
});
test('drawer change materializes only touched settings and retains front identities', () => {
  const s = fromCabinetDocument(createTemplateDesign('drawer3'));
  const n = applyGeneralManufacturing(s, {
    drawerRearClearance: s.sourceDocument.model.drawerRearClearance + 5,
  });
  assert.deepEqual(
    n.panels.filter((p) => p.meta?.role === 'face'),
    s.panels.filter((p) => p.meta?.role === 'face'),
  );
  assert.equal(n.panels.length, s.panels.length);
  assert.deepEqual(s.sourceDocument.bayTiers, n.sourceDocument.bayTiers);
});
test('cell value copying never transplants shared-front ownership to a child area', async () => {
  const { editableCellConfiguration, transitionCellManufacturing } = await import(
    '../../src/application/manufacturing-settings.js'
  );
  const s = createFreeCabinet();
  const result = editableCellConfiguration(
    transitionCellManufacturing(
      s,
      {
        mode: 'door',
        id: 'old',
        space: 'old-space',
        spaces: ['a', 'b'],
        region: { left: 'old-left' },
        ownerId: 'old-owner',
        gap: 2,
      },
      'drawer',
    ),
  );
  for (const key of ['id', 'space', 'spaces', 'region', 'ownerId'])
    assert.equal(key in result, false);
  assert.equal(result.mount, 'inset');
  assert.equal(result.gap, 2);
});
