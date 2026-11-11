import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createStorageRepository,
  storageKeys,
  StorageError,
} from '../../src/storage/repository.js';
import { createHistory } from '../../src/application/history.js';
import { prepareDocumentOpen } from '../../src/application/documents.js';
const input = JSON.parse(readFileSync(new URL('../fixtures/v1.0.13.json', import.meta.url)))
  .cases[0].input;
const memory = () => {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };
};
test('legacy keys stay stable and all collection types round-trip', () => {
  const m = memory(),
    r = createStorageRepository(m);
  assert.equal(storageKeys.units, 'furnitureStudioV06');
  for (const key of [
    storageKeys.units,
    storageKeys.projects,
    storageKeys.library,
    storageKeys.free,
  ]) {
    assert.deepEqual(r.readCollection(key), []);
    const value = [{ id: 'old', name: 'وحدة', data: input }];
    r.writeCollection(key, value);
    assert.deepEqual(r.readCollection(key), value);
  }
});
test('corrupt JSON is reported and left untouched', () => {
  const m = memory(),
    r = createStorageRepository(m);
  m.map.set(storageKeys.units, '{broken');
  assert.throws(() => r.readCollection(storageKeys.units), StorageError);
  assert.equal(m.map.get(storageKeys.units), '{broken');
});
test('wrong collection shape is not treated as an empty database', () => {
  const m = memory(),
    r = createStorageRepository(m);
  m.map.set(storageKeys.projects, '{}');
  assert.throws(() => r.readCollection(storageKeys.projects), StorageError);
  assert.equal(m.map.get(storageKeys.projects), '{}');
});
test('quota and browser denial are explicit failures', () => {
  const m = memory();
  m.map.set('key', 'old');
  m.setItem = () => {
    throw Error('QuotaExceededError');
  };
  const r = createStorageRepository(m);
  assert.throws(
    () => r.writeJson('key', { a: 1 }),
    (e) => e instanceof StorageError && e.operation === 'write',
  );
  assert.equal(m.map.get('key'), 'old');
  assert.throws(
    () =>
      createStorageRepository(() => {
        throw Error('SecurityError');
      }).readJson('key'),
    StorageError,
  );
});
test('silent storage write failure is detected', () => {
  const m = memory();
  m.setItem = () => {};
  assert.throws(() => createStorageRepository(m).writeJson('key', [1]), StorageError);
});
test('history clones snapshots, caps entries and invalidates redo', () => {
  const h = createHistory(2),
    value = { W: 100 };
  h.remember(value);
  value.W = 999;
  h.remember({ W: 200 });
  h.remember({ W: 300 });
  assert.equal(h.past.length, 2);
  assert.deepEqual(h.undo({ W: 400 }), { W: 300 });
  assert.deepEqual(h.redo({ W: 300 }), { W: 400 });
  h.undo({ W: 400 });
  h.remember({ W: 500 });
  assert.equal(h.future.length, 0);
  h.clear();
  assert.equal(h.past.length, 0);
  assert.equal(h.undo({}), null);
});
test('document validation happens before the active state can be replaced', () => {
  assert.throws(() => prepareDocumentOpen({ model: {} }));
  const source = structuredClone(input),
    opened = prepareDocumentOpen(source, { id: 'saved', projectId: 'p', unitCode: 'U01' });
  assert.deepEqual(source, input);
  opened.document.model.W = 999;
  assert.equal(input.model.W, 600);
  assert.deepEqual(opened.identity, { id: 'saved', name: '', projectId: 'p', unitCode: 'U01' });
});
