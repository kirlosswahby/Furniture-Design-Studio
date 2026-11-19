import { clone } from './numbers.js';
import { defaults, tmpl } from './templates.js';
import { newCell, deskDefaultsForTemplate } from './design.js';
/** Same defaults, divisions and identifiers as v1.0.13. */
export function createTemplateDesign(id) {
  let model,
    template,
    category,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    bayTiers;
  const isStudyDesk = () => template.startsWith('studyDesk');
  let t = tmpl(id);
  template = id;
  category = t[0];
  model = {
    ...clone(defaults),
    W: t[3],
    H: t[4],
    D: t[5],
    bays: t[6],
    shelves: t[7],
    openTop: t[9],
  };
  if (id.startsWith('blind'))
    model.blindCorner = {
      version: 1,
      side: id.endsWith('Right') ? 'right' : 'left',
      hidden: id.startsWith('blindWall') ? 350 : 550,
      filler: 50,
    };
  if (isStudyDesk()) {
    model.hasBack = 'no';
    model.hasBottom = false;
    model.openTop = false;
    model.deskPedWidth = Math.min(380, Math.max(300, Math.round(model.W * 0.28)));
    model.deskCells = deskDefaultsForTemplate(id);
  }
  bayModes = Array(model.bays).fill(t[8].startsWith('drawer') ? 'drawer' : t[8]);
  bayShelves = Array(model.bays).fill(t[7]);
  bayDrawers = Array(model.bays).fill(t[8].startsWith('drawer') ? Number(t[8].slice(6)) : 3);
  bayZones = Array(model.bays).fill(null);
  bayDrawerHeights = Array(model.bays).fill('');
  bayTiers = Array.from({ length: model.bays }, (_, i) => [
    {
      height: null,
      columns: [
        {
          ...newCell(bayModes[i], bayShelves[i], bayDrawers[i]),
          hinge: i % 2 === 0 && model.bays > 1 ? 'left' : 'right',
        },
      ],
    },
  ]);
  return {
    model,
    template,
    category,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    bayTiers,
    partConfig: {},
    overrides: {},
    cutExcluded: [],
    deletedParts: [],
  };
}
