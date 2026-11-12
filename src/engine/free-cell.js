import { createTemplateDesign } from '../domain/template-design.js';
import { calculateDesign } from './cabinet.js';
export function cellParts(state, spaces) {
  const output = [];
  for (const c of state.layout?.cells || []) {
    if (c.mode === 'open') continue;
    const cell = c.spaces
      ? combinedSpace(spaces, c.spaces, state)
      : spaces.find((x) => x.id === c.space);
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

export function combinedSpace(spaces, ids, state) {
  if (!Array.isArray(ids) || ids.length < 2 || new Set(ids).size !== ids.length)
    throw Error('حدد خليتين متجاورتين على الأقل.');
  const members = ids.map((id) => spaces.find((c) => c.id === id));
  if (members.some((c) => !c)) throw Error('تغيرت خلايا الواجهة المشتركة؛ فك الواجهة أولاً.');
  const x = Math.min(...members.map((c) => c.x)),
    y = Math.min(...members.map((c) => c.y)),
    endX = Math.max(...members.map((c) => c.x + c.w)),
    endY = Math.max(...members.map((c) => c.y + c.h));
  if (
    spaces.some(
      (c) =>
        !ids.includes(c.id) &&
        Math.min(endX, c.x + c.w) - Math.max(x, c.x) > 0.01 &&
        Math.min(endY, c.y + c.h) - Math.max(y, c.y) > 0.01,
    )
  )
    throw Error('الخلايا المختارة يجب أن تكوّن مستطيلاً كاملاً بلا خلايا متروكة بينهما.');
  const seen = new Set([members[0].id]),
    gap = state.T + 2 * (state.layout?.gap || 0) + 0.02;
  for (let i = 0; i < members.length; i++)
    for (const a of members.filter((c) => seen.has(c.id)))
      for (const b of members) {
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
          oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if ((ox > 0.01 && oy >= -gap) || (oy > 0.01 && ox >= -gap)) seen.add(b.id);
      }
  if (seen.size !== members.length) throw Error('الخلايا المختارة غير متجاورة.');
  return {
    id: ids[0],
    number: members.map((c) => c.number).join('+'),
    x,
    y,
    w: endX - x,
    h: endY - y,
  };
}
