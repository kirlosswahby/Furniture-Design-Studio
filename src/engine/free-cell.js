import { slidingParts } from './sliding-front.js';
import { createTemplateDesign } from '../domain/template-design.js';
import { calculateDesign } from './cabinet.js';
export function cellParts(state, spaces) {
  const output = [];
  for (const c of state.layout?.cells || []) {
    if (c.mode === 'open') continue;
    const cell =
      !c.region && c.spaces
        ? combinedSpace(spaces, c.spaces, state)
        : spaces.find((x) => x.id === c.space);
    if (!cell) throw Error('الخلية المجهزة تغيرت؛ اجعلها مفتوحة قبل تغيير تقسيمها.');
    if (c.mode === 'sliding') {
      output.push(...slidingParts(state, c, cell));
      continue;
    }
    const T = state.T,
      doc = createTemplateDesign('base1'),
      cfg = {
        mount: 'inset',
        gap: 2,
        thickness: state.materialSet?.front.T ?? T,
        drawers: 2,
        slide: state.accessorySet?.slide?.mounting?.sideClearance ?? 12.5,
        rear: state.accessorySet?.slide?.mounting?.rearClearance ?? 30,
        topOffset: 30,
        bottomOffset: 30,
        drawerT: (state.materialSet?.drawers || state.materialSet?.body)?.T ?? 18,
        bottomT: state.materialSet?.bottom.T ?? 8,
        bottomMode: 'inside',
        bottomRise: 10,
        depth: 0,
        hinge: 'right',
        doors: 1,
        ...c,
      };
    const back = state.panels.find((p) => p.layoutKind === 'back'),
      D = back ? back.z : state.D;
    if (state.materialSet) doc.model.materialSet = structuredClone(state.materialSet);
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
      mount: cfg.mount === 'full-overlay' ? 'overlay' : cfg.mount,
      hasBack: 'no',
      openTop: false,
      bays: 1,
      slideClearance: cfg.slide,
      drawerRearClearance: cfg.rear,
      drawerVerticalMin:
        cfg.drawerVerticalMin ??
        state.drawerVerticalMin ??
        state.sourceDocument?.model.drawerVerticalMin,
      drawerVerticalFloor: !(state.bodyConfig?.hasBottom === false && cell.y <= 0.01),
      drawerVerticalCeiling: !(
        state.bodyConfig?.hasTop === false && cell.y + cell.h >= state.H - 0.01
      ),
      drawerTopOffset: cfg.topOffset,
      drawerBottomOffset: cfg.bottomOffset,
      drawerT: cfg.drawerT,
      drawerBottomT: cfg.bottomT,
      drawerBottomMode: cfg.bottomMode,
      drawerBottomGroove: cfg.bottomGroove,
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
    if (cfg.clearanceVersion === 2) {
      const rect = frontBounds(state, spaces, cell, cfg);
      doc.freeFaceBounds = {
        left: rect.x - cell.x + T,
        right: rect.x + rect.w - cell.x + T,
        bottom: rect.y - cell.y + T,
        top: rect.y + rect.h - cell.y + T,
      };
      doc.model.doorGap = cfg.betweenGap ?? cfg.gap;
      doc.model.faceGap = cfg.betweenGap ?? cfg.gap;
    }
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
        meta: {
          ...p.meta,
          hardware: {
            handle: cfg.handle ?? 'bar',
            handleSize: cfg.handleSize ?? 96,
            handlePosition: cfg.handlePosition ?? 'auto',
          },
        },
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

/** The perimeter gap is per outer edge; a shared gap is split once around the divider centre. */
export function frontBounds(state, spaces, cell, cfg) {
  const gap = cfg.gap ?? 2,
    between = cfg.betweenGap ?? gap,
    T = state.T;
  let left = cell.x + gap,
    right = cell.x + cell.w - gap,
    bottom = cell.y + gap,
    top = cell.y + cell.h - gap;
  if (cfg.mount !== 'inset') {
    const edge = (axis, pos, outer) => {
      if (outer) {
        const thickness = typeof outer === 'number' ? outer : T;
        return (cfg.mount === 'full-overlay' ? thickness : thickness / 2) - gap;
      }
      const kind = axis === 'x' ? 'divider' : 'shelf',
        size = axis === 'x' ? 'w' : 'h';
      const wall = state.panels.find(
        (p) =>
          p.layoutKind === kind &&
          (Math.abs(p[axis] - pos) < 0.02 || Math.abs(p[axis] + p[size] - pos) < 0.02),
      );
      const thickness = wall?.[size] ?? T;
      let common = between;
      for (const c of state.layout?.cells || []) {
        if (c.id === cfg.id || c.mount === 'inset' || c.mode === 'open') continue;
        const other =
          !c.region && c.spaces
            ? combinedSpace(spaces, c.spaces, state)
            : spaces.find((s) => s.id === c.space);
        if (!other) continue;
        const overlap =
          axis === 'x'
            ? Math.min(cell.y + cell.h, other.y + other.h) - Math.max(cell.y, other.y)
            : Math.min(cell.x + cell.w, other.x + other.w) - Math.max(cell.x, other.x);
        if (
          overlap > 0.01 &&
          (Math.abs(other[axis] - pos - thickness) < 0.02 ||
            Math.abs(other[axis] + other[size] - pos + thickness) < 0.02)
        )
          common = Math.max(common, c.betweenGap ?? c.gap ?? 2);
      }
      return thickness / 2 - common / 2;
    };
    const outerAt = (axis, pos, high, legacy) => {
      const kind = axis === 'x' ? (high ? 'sideR' : 'sideL') : high ? 'top' : 'bottom',
        size = axis === 'x' ? 'w' : 'h',
        cross = axis === 'x' ? 'y' : 'x',
        span = axis === 'x' ? 'h' : 'w';
      const panel = state.panels.find(
        (p) =>
          p.layoutKind === kind &&
          Math.abs(p[axis] + (high ? 0 : p[size]) - pos) < 0.02 &&
          p[cross] <= cell[cross] + 0.02 &&
          p[cross] + p[span] >= cell[cross] + cell[span] - 0.02,
      );
      return panel?.[size] || (legacy ? T : 0);
    };
    left =
      cell.x -
      edge('x', cell.x, outerAt('x', cell.x, false, Math.abs(cell.x - T) < 0.02 || cell.x === 0));
    right =
      cell.x +
      cell.w +
      edge(
        'x',
        cell.x + cell.w,
        outerAt(
          'x',
          cell.x + cell.w,
          true,
          Math.abs(cell.x + cell.w - (state.W - T)) < 0.02 || cell.x + cell.w === state.W,
        ),
      );
    bottom =
      cell.y -
      edge('y', cell.y, outerAt('y', cell.y, false, Math.abs(cell.y - T) < 0.02 || cell.y === 0));
    top =
      cell.y +
      cell.h +
      edge(
        'y',
        cell.y + cell.h,
        outerAt(
          'y',
          cell.y + cell.h,
          true,
          Math.abs(cell.y + cell.h - (state.H - T)) < 0.02 || cell.y + cell.h === state.H,
        ),
      );
  }
  return { x: left, y: bottom, w: right - left, h: top - bottom };
}
