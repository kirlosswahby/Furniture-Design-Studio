import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet, bindFreeMaterials } from '../../src/engine/material-binding.js';
import { fromCabinetDocument, freeRegions, freeSpaces } from '../../src/engine/free-layout.js';
import { setInternalDrawers } from '../../src/engine/design-components.js';
import { internalDrawerForArea } from '../../src/engine/internal-drawers.js';
import { prepareManufacturing } from '../../src/application/manufacturing-preflight.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { decodeFreeBackup } from '../../src/storage/backups.js';
const cat = initialCatalog(),
  make = () => fromCabinetDocument(defaultBindCabinet(createCatalogTemplate('base1'), cat));
const cfg = {
  count: 2,
  left: 25,
  right: 0,
  recess: 3,
  slide: 12.5,
  rear: 45,
  topOffset: 20,
  bottomOffset: 25,
  heights: '',
  bottomMode: 'groove',
  bottomGroove: 8,
  bottomRise: 10,
  depth: 400,
  betweenGap: 4,
};
const unit = (s) => ({
    id: 'u',
    code: 'U01',
    revision: 1,
    name: 'Synthetic',
    data: { documentType: 'free', state: s },
  }),
  project = { id: 'p', code: 'P001', name: 'Synthetic', units: [], orders: [] };
const profile = (s, side, rear) => {
  const a = structuredClone(s.accessorySet);
  a.slide = {
    ...a.slide,
    code: 'ACC-' + String(9000 + side * 10),
    mounting: {
      version: 1,
      reference: 'Synthetic regression profile',
      sideClearance: side,
      rearClearance: rear,
    },
  };
  return a;
};
for (const [startSide, nextSide, minimum, savedRear] of [
  [12.5, 14, 35, 45],
  [12.5, 14, 50, 45],
  [14, 12.5, 30, 45],
])
  test(`S03 atomic slide profile ${startSide}→${nextSide}; rear minimum${minimum}`, () => {
    let s = make();
    s = bindFreeMaterials(s, s.materialSet, profile(s, startSide, 30));
    s = setInternalDrawers(s, freeRegions(s)[0].id, { ...cfg, slide: startSide, rear: savedRear });
    const original = JSON.stringify(s),
      old = s.designerTools.innerDrawers[0];
    const a = profile(s, nextSide, minimum),
      next = bindFreeMaterials(s, s.materialSet, a),
      now = next.designerTools.innerDrawers[0];
    assert.equal(JSON.stringify(s), original);
    assert.equal(now.id, old.id);
    assert.equal(now.slide, nextSide);
    assert.equal(now.rear, Math.max(savedRear, minimum));
    for (const key of [
      'left',
      'right',
      'recess',
      'count',
      'heights',
      'topOffset',
      'bottomOffset',
      'depth',
      'betweenGap',
      'bottomMode',
      'bottomGroove',
      'bottomRise',
    ])
      assert.deepEqual(now[key], old[key], key);
    const r = prepareManufacturing(project, [unit(next)], cat);
    assert.ok(r.ok, JSON.stringify(r.issues));
    const left = next.panels.find((p) => p.meta?.innerDrawer && p.id.endsWith('SideL')),
      right = next.panels.find((p) => p.id === left.id.replace('SideL', 'SideR'));
    assert.equal(
      right.x + right.w - left.x,
      next.W - 2 * next.T - cfg.left - cfg.right - 2 * nextSide,
    );
    assert.equal(left.d, 400);
    assert.deepEqual(
      decodeFreeBackup(JSON.stringify({ freeDesignerVersion: 16, state: next })),
      next,
    );
  });
test('S02 equivalent area aliases update/remove the same configuration and keep identity', () => {
  let s = make();
  const a = freeRegions(s)[0];
  s = setInternalDrawers(s, a.id, cfg);
  const id = s.designerTools.innerDrawers[0].id;
  const leaf = freeSpaces(s).find((x) =>
    ['left', 'right', 'bottom', 'top'].every((k) => x.bounds[k] === a.bounds[k]),
  );
  assert.ok(leaf);
  assert.equal(internalDrawerForArea(s, leaf).id, id);
  s = setInternalDrawers(s, leaf.id, { ...cfg, count: 1 });
  assert.equal(s.designerTools.innerDrawers.length, 1);
  assert.equal(s.designerTools.innerDrawers[0].id, id);
  s = setInternalDrawers(s, a.id, null);
  assert.equal(s.designerTools.innerDrawers.length, 0);
});
test('S03 no-op/current profile and material-only changes retain complete internal configuration', () => {
  let s = make();
  const a = profile(s, 14, 35);
  s = bindFreeMaterials(s, s.materialSet, a);
  s = setInternalDrawers(s, freeRegions(s)[0].id, { ...cfg, slide: 14 });
  const before = structuredClone(s.designerTools.innerDrawers),
    rows = collectWorkspaceCuts(project, unit(s));
  for (const accessories of [a, undefined]) {
    const next = bindFreeMaterials(s, s.materialSet, accessories);
    assert.deepEqual(next.designerTools.innerDrawers, before);
    assert.deepEqual(collectWorkspaceCuts(project, unit(next)), rows);
  }
});
test('S03 invalid hardware update rolls back without changing units or captured orders', () => {
  let s = make();
  s = setInternalDrawers(s, freeRegions(s)[0].id, cfg);
  const oldRows = collectWorkspaceCuts(project, unit(s)),
    p = { ...project, units: [unit(s)], orders: [{ id: 'old', parts: structuredClone(oldRows) }] },
    before = JSON.stringify(p);
  const a = profile(s, 14, 35);
  a.slide.lengthMm = 1000;
  assert.throws(() => bindFreeMaterials(s, s.materialSet, a));
  assert.equal(JSON.stringify(p), before);
  assert.deepEqual(p.orders[0].parts, oldRows);
});
