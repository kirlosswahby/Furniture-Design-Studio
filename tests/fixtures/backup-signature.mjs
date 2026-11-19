import assert from 'node:assert/strict';
import { calculateDesign, collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import { fromCabinetDocument } from '../../src/engine/free-layout.js';
import { displayScene, displayPartMesh } from '../../src/rendering/free-scene.js';
import { accessoryBill } from '../../src/engine/accessories.js';
export function unitSignature(item) {
  const r = calculateDesign(item.data);
  assert.equal(r.error, '');
  const state = fromCabinetDocument(item.data),
    scene = displayScene(state, (p) => p);
  return {
    geometry: r.parts,
    cuts: collectProjectUnitCuts(
      { code: 'P701' },
      { code: 'U01', name: item.name, revision: 1, data: item.data },
    ),
    accessories: accessoryBill(r.document.model, r.parts),
    display: scene.map((p) => ({
      id: p.id,
      hardware: p.hardware || null,
      wood: p.wood,
      mesh: displayPartMesh(p, state, {}).mesh,
    })),
  };
}
