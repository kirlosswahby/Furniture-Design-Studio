import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleAll, togglePart, partOpen, closeAll } from '../../src/rendering/open-state.js';
test('global close clears every independent opening source', () => {
  const v = { open: false, drawersOpen: true, doorsOpen: true, openedIds: new Set(['a']) };
  toggleAll(v);
  assert.equal(v.open, false);
  assert.equal(v.drawersOpen, false);
  assert.equal(v.doorsOpen, false);
  assert.equal(v.openedIds.size, 0);
  toggleAll(v);
  assert.equal(v.open, true);
  closeAll(v);
  assert.equal(v.open, false);
});
test('selected close under global open preserves other drawers and physical data', () => {
  const parts = [0, 1].map((i) => ({
      id: 'face' + i,
      motionGroup: 'drawer' + i,
      meta: { role: 'face', drawer: i },
      z: 0,
    })),
    copy = JSON.stringify(parts),
    v = { open: true };
  togglePart(v, parts[0], parts);
  assert.equal(partOpen(v, parts[0]), false);
  assert.equal(partOpen(v, parts[1]), true);
  assert.equal(JSON.stringify(parts), copy);
});
test('free-cell drawer front and its box share display motion without mutating parts', async () => {
  const { openingKey } = await import('../../src/rendering/open-state.js');
  const face = {
      id: 'FCC1_face_b0t0c0_0',
      cellId: 'C1',
      meta: { role: 'face', drawer: 0, boxPrefix: 'box_b0t0c0_0' },
    },
    box = { id: 'FCC1_box_b0t0c0_0SideL', cellId: 'C1', meta: { role: 'drawerbox' } };
  assert.equal(openingKey(face), openingKey(box));
  const v = { open: true };
  togglePart(v, face, [face, box]);
  assert.equal(partOpen(v, box), false);
});
test('new UI templates default to under bottoms while old grooved units retain their assembly', async () => {
  const { createCatalogTemplate: current } = await import(
    '../../src/application/current-template.js'
  );
  const { createCatalogTemplate: legacy } = await import('../../src/domain/kitchen.js');
  const { fromCabinetDocument } = await import('../../src/engine/free-layout.js');
  const { validateFreeData } = await import('../../src/engine/free-designer.js');
  const old = legacy('drawer3'),
    before = JSON.stringify(old);
  assert.equal(old.model.drawerBottomMode, 'groove');
  assert.equal(current('drawer3').model.drawerBottomMode, 'under');
  const round = validateFreeData(fromCabinetDocument(old));
  assert.equal(round.sourceDocument.model.drawerBottomMode, 'groove');
  assert.equal(JSON.stringify(old), before);
});
