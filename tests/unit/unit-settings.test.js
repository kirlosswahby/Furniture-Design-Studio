import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceManufacturingDefaults } from '../../src/application/unit-settings.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
test('manufacturing preferences exclude geometry, identities and per-bank/cell overrides', () => {
  const original = createTemplateDesign('studyDeskDrawBoth');
  original.model.drawerRearClearance = 42;
  original.model.drawerBottomGroove = 10;
  const saved = sourceManufacturingDefaults(original.model);
  const target = createTemplateDesign('drawer3');
  const before = structuredClone(target);
  Object.assign(target.model, saved);
  assert.equal(target.model.drawerRearClearance, 42);
  assert.equal(target.model.drawerBottomGroove, 10);
  for (const key of ['W', 'H', 'D', 'T', 'B', 'E', 'bays', 'deskCells'])
    assert.deepEqual(target.model[key], before.model[key]);
  assert.deepEqual(target.bayTiers, before.bayTiers);
  assert.deepEqual(target.partConfig, before.partConfig);
  assert.equal(calculateDesign(target).error, '');
  assert.equal(
    sourceManufacturingDefaults({ W: 1234, drawerRearClearance: 30, arbitrary: 'no' }).W,
    undefined,
  );
});
