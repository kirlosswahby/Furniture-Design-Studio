import { createTemplateDesign } from '../../src/domain/template-design.js';
import { createCatalogTemplate } from '../../src/domain/kitchen.js';
import { defaultBindCabinet } from '../../src/engine/material-binding.js';
import { initialCatalog } from '../../src/domain/material-catalog.js';
import { newFitting, withFitting } from '../../src/domain/fittings.js';
export function backupCases() {
  const bound = (id) => defaultBindCabinet(createCatalogTemplate(id), initialCatalog());
  const plain = createTemplateDesign('base1');
  const modern = bound('baseShelves2');
  modern.partConfig.left = {
    woodRef: structuredClone(initialCatalog().woods.find((w) => w.code === 'MAT-0001')),
    grain: 'W',
    machining: [
      {
        id: 'manual-synthetic',
        kind: 'drill',
        side: 'front',
        u: 100,
        v: 100,
        diameter: 5,
        depth: 8,
        note: 'Synthetic reference only; not a supplier drilling instruction',
      },
    ],
    joint: {
      type: 'dowel',
      partnerId: 'bottom',
      quantity: 2,
      note: 'Synthetic metadata round trip',
    },
  };
  modern.overrides.left = { sides: { top: true, bottom: false, left: true, right: false } };
  modern.cutExcluded = ['back'];
  const blind = bound('blindBaseLeft');
  const sink = bound('sink');
  const fitted = withFitting(sink, newFitting('sinkSingle', sink.model));
  fitted.model.fitting.cutout = {
    W: 580,
    D: 340,
    x: 110,
    z: 110,
    reference: 'Synthetic reference "A", مرجع تجريبي',
  };
  const item = (key, data) => ({
    id: 'fixture-' + key,
    name: 'Synthetic ' + key,
    category: data.category,
    date: '2026-11-19T00:00:00Z',
    data,
  });
  const cases = [
    { key: 'plain', version: 8, items: [item('plain', plain)] },
    { key: 'modern', version: 11, items: [item('modern', modern)] },
    { key: 'blind', version: 12, items: [item('blind', blind)] },
    { key: 'fitting', version: 12, items: [item('fitting', fitted)] },
  ];
  return [...cases, { key: 'mixed', version: 12, items: cases.flatMap((c) => c.items) }];
}
