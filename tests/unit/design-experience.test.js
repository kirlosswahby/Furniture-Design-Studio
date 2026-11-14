import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFreeCabinet,
  addCellShelves,
  freeSpaces,
  configureCell,
  fromCabinetDocument,
} from '../../src/engine/free-layout.js';
import { batchParts } from '../../src/engine/batch-parts.js';
import { cellConfigurations } from '../../src/engine/cell-configuration.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { workspaceDraft } from '../../src/storage/workspace-draft.js';
import { createStorageRepository } from '../../src/storage/repository.js';
test('batch depth is atomic and preserves rear planes and untouched metadata', () => {
  let s = createFreeCabinet();
  s.rearClearance = 0;
  s = addCellShelves(s, freeSpaces(s)[0].id, 2, 0);
  const ids = s.panels.filter((p) => p.layoutKind === 'shelf').map((p) => p.id),
    before = structuredClone(s);
  const after = batchParts(s, ids, { depth: 400 });
  assert.deepEqual(s, before);
  for (const id of ids) {
    const p = after.panels.find((p) => p.id === id);
    assert.equal(p.z, 92);
    assert.equal(p.d, 400);
  }
  assert.throws(() => batchParts(s, [ids[0], 'missing'], { depth: 400 }));
  assert.deepEqual(s, before);
});
test('cell values report inherited door and source drawer manufacturing values', () => {
  let s = createFreeCabinet();
  const id = freeSpaces(s)[0].id;
  s = configureCell(s, id, { mode: 'door', gap: 3, thickness: 22, hinge: 'left', mount: 'inset' });
  s = addCellShelves(s, id, 1, 30);
  assert.equal(cellConfigurations(s, freeSpaces(s)[0].id)[0].thickness, 22);
  const d = createTemplateDesign('drawer3');
  d.model.slideClearance = 15;
  const src = fromCabinetDocument(d);
  assert.equal(cellConfigurations(src, freeSpaces(src)[0].id)[0].slide, 15);
});
test('draft round trip is isolated from saved libraries and rejects unsupported data', () => {
  const data = new Map(),
    repo = createStorageRepository({
      getItem: (k) => data.get(k) || null,
      setItem: (k, v) => data.set(k, v),
    }),
    a = workspaceDraft(repo);
  a.write({ state: createFreeCabinet(), editingId: 'saved', projectLink: null });
  const b = workspaceDraft(repo).read();
  assert.equal(b.editingId, 'saved');
  assert.equal(data.size, 1);
  repo.writeJson('furnitureStudioWorkspaceDraftV1', { version: 99, state: {} });
  assert.throws(() => workspaceDraft(repo).read());
});
