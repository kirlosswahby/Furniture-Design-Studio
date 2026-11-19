import { unitSignature } from '../fixtures/backup-signature.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { backupCases } from '../fixtures/backup-roundtrip.mjs';
import {
  unitBackupVersion,
  decodeUnitBackup,
  decodeLibraryBackup,
  decodeFreeBackup,
  decodeProjectBackup,
} from '../../src/storage/backups.js';
import { calculateDesign, collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import { accessoryBill } from '../../src/engine/accessories.js';

for (const c of backupCases())
  test('unit JSON full round trip preserves data and manufacturing ' + c.key, () => {
    const before = structuredClone(c.items),
      v = unitBackupVersion(c.items);
    assert.equal(v, c.version);
    const text = JSON.stringify({ version: v, items: c.items }),
      decoded = decodeUnitBackup(text);
    assert.deepEqual(decoded, c.items);
    for (let i = 0; i < c.items.length; i++) {
      assert.deepEqual(unitSignature(decoded[i]), unitSignature(c.items[i]));
      assert.equal(decoded[i].id, c.items[i].id);
    }
    assert.deepEqual(c.items, before);
    assert.equal(unitBackupVersion([...c.items].reverse()), v);
  });
test('version chooser preserves older forms and does not claim new geometry', () => {
  assert.equal(unitBackupVersion([]), 8);
  const item = structuredClone(backupCases()[1].items[0]);
  item.data.model.materialSet.version = 1;
  assert.equal(unitBackupVersion([item]), 9);
  for (const c of backupCases().slice(2, 4))
    for (const version of [9, 11])
      assert.throws(() => decodeUnitBackup(JSON.stringify({ version, items: c.items })), /12/);
});
test('feature-bearing library and free documents retain their current envelope and geometry', () => {
  const items = backupCases()[4].items,
    state = validateFreeData(fromCabinetDocument(items.at(-1).data)),
    free = { id: 'free-synthetic', name: state.name, kind: 'free', inLibrary: true, state };
  const decoded = decodeLibraryBackup(
    JSON.stringify({ libraryVersion: 7, templates: items, freeDesigns: [free] }),
  );
  assert.deepEqual(decoded.slice(0, 4), items);
  assert.deepEqual(decoded.at(-1).state, state);
  assert.deepEqual(
    calculateFreeDesign(decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 14, item: free }))),
    calculateFreeDesign(state),
  );
});
