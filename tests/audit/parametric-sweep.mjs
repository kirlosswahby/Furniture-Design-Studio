import fs from 'node:fs';
import assert from 'node:assert/strict';
import { templates } from '../../src/domain/templates.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { calculateDesign } from '../../src/engine/cabinet.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import {
  fromCabinetDocument,
  createFreeCabinet,
  freeSpaces,
  addSpaceBoards,
  configureCell,
  configureBack,
  resizeFreeDesign,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign } from '../../src/engine/free-designer.js';
fs.mkdirSync('work/audit', { recursive: true });
let accepted = 0,
  rejected = [],
  failures = [],
  tested = 0;
for (const t of templates)
  for (const axis of ['W', 'H', 'D'])
    for (const factor of [0.9, 1, 1.1]) {
      tested++;
      try {
        let d = defaultBindCabinet(createCatalogTemplate(t[1]), initialCatalog());
        d.model[axis] *= factor;
        const r = calculateDesign(d);
        if (r.error) {
          rejected.push({ id: t[1], axis, factor, error: r.error });
          continue;
        }
        const s = fromCabinetDocument(d),
          f = calculateFreeDesign(s);
        assert.equal(f.issues.length + f.collisions.length, 0);
        assert.equal(f.parts.length, r.parts.length);
        for (const cut of f.cuts) {
          assert.ok(cut.cut.every((n) => Number.isFinite(n) && n > 0));
        }
        accepted++;
      } catch (e) {
        failures.push({ id: t[1], axis, factor, error: e.message });
      }
    }
let cells = [];
for (const back of ['overlay', 'groove'])
  for (const mode of ['open', 'door', 'drawer', 'sliding'])
    for (const mount of ['inset', 'full-overlay']) {
      try {
        let s = createFreeCabinet({ W: 900, H: 1200, D: 600 });
        s = configureBack(s, { mode: back, groove: 8, setback: 10 });
        let space = freeSpaces(s)[0];
        if (mode === 'open' || mode === 'door') s = addSpaceBoards(s, space.id, 'shelf', 2);
        space = freeSpaces(s)[0];
        s = configureCell(s, space.id, { mode, mount, drawers: 2, doors: 1, clearanceVersion: 2 });
        const old = JSON.stringify(s);
        for (const axis of ['W', 'H', 'D']) {
          const q = resizeFreeDesign(s, { [axis]: s[axis] + 100 }),
            f = calculateFreeDesign(q);
          assert.equal(f.issues.length + f.collisions.length, 0, f.collisions.join());
          assert.equal(JSON.stringify(s), old);
        }
        cells.push({ back, mode, mount, pass: true });
      } catch (e) {
        cells.push({ back, mode, mount, pass: false, error: e.message });
      }
    }
const output = { tested, accepted, rejected, failures, cells };
fs.writeFileSync('work/audit/sweep.json', JSON.stringify(output, null, 2));
console.log(JSON.stringify(output, null, 2));

assert.equal(failures.length, 0, 'parametric audit unexpected failures');
assert.equal(rejected.length, 0, 'reference catalogue variations must remain valid');
assert.ok(
  cells.every((c) => c.pass),
  'cell synchronization audit failures',
);
