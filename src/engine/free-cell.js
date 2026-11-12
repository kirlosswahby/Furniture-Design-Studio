import { createTemplateDesign } from '../domain/template-design.js';
import { calculateDesign } from './cabinet.js';
export function cellParts(state, spaces) {
  const output = [];
  for (const c of state.layout?.cells || []) {
    if (c.mode === 'open') continue;
    const cell = spaces.find((x) => x.id === c.space);
    if (!cell) throw Error('الخلية المجهزة تغيرت؛ اجعلها مفتوحة قبل تغيير تقسيمها.');
    const T = state.T,
      doc = createTemplateDesign('base1'),
      cfg = {
        mount: 'inset',
        gap: 2,
        thickness: T,
        drawers: 2,
        slide: 12.5,
        rear: 30,
        topOffset: 30,
        bottomOffset: 30,
        drawerT: 18,
        bottomT: 8,
        bottomMode: 'inside',
        bottomRise: 10,
        depth: 0,
        hinge: 'right',
        doors: 1,
        ...c,
      };
    const back = state.panels.find((p) => p.layoutKind === 'back'),
      D = back ? back.z : state.D;
    Object.assign(doc.model, {
      W: cell.w + 2 * T,
      H: cell.h + 2 * T,
      D,
      T,
      E: state.E,
      doorGap: cfg.gap,
      faceGap: cfg.gap,
      FT: cfg.thickness,
      G: cfg.mount === 'overlay' ? T / 2 + cfg.gap : cfg.gap,
      mount: cfg.mount,
      hasBack: 'no',
      openTop: false,
      bays: 1,
      slideClearance: cfg.slide,
      drawerRearClearance: cfg.rear,
      drawerTopOffset: cfg.topOffset,
      drawerBottomOffset: cfg.bottomOffset,
      drawerT: cfg.drawerT,
      drawerBottomT: cfg.bottomT,
      drawerBottomMode: cfg.bottomMode,
      drawerBottomRise: cfg.bottomRise,
      drawerDepth: cfg.depth,
    });
    const column = doc.bayTiers[0][0].columns[0];
    Object.assign(column, {
      mode: cfg.mode === 'drawer' ? 'drawer' : 'door',
      shelves: 0,
      drawers: cfg.drawers,
      doorCount: cfg.doors,
      hinge: cfg.hinge,
      heights: cfg.heights || '',
    });
    const r = calculateDesign(doc);
    if (r.error) throw Error('الخلية ' + cell.number + ': ' + r.error);
    for (const p of r.parts.filter((p) => p.kind === 'face' || p.kind === 'drawerbox')) {
      const id = 'FC' + c.id + '_' + p.id;
      const q = {
        id,
        name: 'خلية ' + cell.number + ' · ' + p.name,
        x: p.x + cell.x - T,
        y: p.y + cell.y - T,
        z: p.z,
        w: p.w,
        h: p.h,
        d: p.d,
        role:
          p.kind === 'face'
            ? 'vertical'
            : p.meta.orient === 'drawerSide'
              ? 'side'
              : p.meta.orient === 'drawerEnd'
                ? 'vertical'
                : 'horizontal',
        material: p.meta.orient === 'drawerBottom' ? 'back' : 'body',
        grain: 'L',
        fit: 'manual',
        anchor: null,
        layoutKind: 'cell',
        cellId: c.id,
        cellSpace: c.space,
        customThickness: true,
        edges: r.cuts.find((x) => x.id === p.id).edges,
        meta: p.meta,
      };
      output.push(q);
    }
  }
  return output;
}
