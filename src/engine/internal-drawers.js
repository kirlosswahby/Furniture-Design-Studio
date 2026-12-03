import { cellParts } from './free-cell.js';

export function internalDrawerForArea(state, area) {
  if (!area) return undefined;
  return state.designerTools?.innerDrawers.find(
    (q) =>
      q.space === area.id ||
      (area.bounds &&
        ['left', 'right', 'bottom', 'top'].every((k) => q.bounds[k] === area.bounds[k])),
  );
}

/** No virtual fronts enter cuts: use the existing drawer box generator with an explicit door offset. */
export function internalDrawerParts(s, areas) {
  const output = [];
  for (const cfg of s.designerTools?.innerDrawers || []) {
    const spec = s.accessorySet?.slide?.mounting;
    if (
      spec &&
      (Math.abs(cfg.slide - spec.sideClearance) > 0.011 || cfg.rear < spec.rearClearance - 0.011)
    )
      throw Error('خلوص الدرج الداخلي لا يطابق مواصفات المجرى المختار.');
    const area =
      areas.find((a) => a.id === cfg.space) ||
      areas.find((a) => a.bounds && JSON.stringify(a.bounds) === JSON.stringify(cfg.bounds));
    if (!area) throw Error('مساحة الأدراج الداخلية تغيرت؛ راجع تجهيزها.');
    const faces = s.panels.filter(
      (p) =>
        p.meta?.role === 'face' &&
        p.meta.drawer === undefined &&
        !p.meta.sliding &&
        !p.meta.blindFixed &&
        Math.min(p.x + p.w, area.x + area.w) - Math.max(p.x, area.x) > 0.01 &&
        Math.min(p.y + p.h, area.y + area.h) - Math.max(p.y, area.y) > 0.01,
    );
    if (!faces.length) throw Error('الأدراج الداخلية تحتاج ضلفة خارجية تغطي الخلية.');
    const front = Math.max(...faces.map((p) => p.z + p.d)) + cfg.recess;
    const rear = Math.min(s.D, ...s.panels.filter((p) => p.layoutKind === 'back').map((p) => p.z));
    const T = s.materialSet?.front.T ?? s.T;
    const inner = { ...area, x: area.x + cfg.left, w: area.w - cfg.left - cfg.right };
    if (inner.w <= 2 * s.T + 2 * cfg.slide + 20 || rear - front - cfg.rear < 80)
      throw Error('حيز الأدراج الداخلية لا يكفي للخلوصات المسجلة.');
    // The 18/FT virtual face setback cancels exactly; only box wood remains after translation.
    const adjusted = {
      ...s,
      D: rear - front + T,
      panels: s.panels
        .filter((p) => p.layoutKind === 'back')
        .map((p) => ({ ...p, z: p.z - front + T })),
      layout: {
        cells: [
          {
            id: 'INNER_' + cfg.id,
            space: inner.id,
            mode: 'drawer',
            mount: 'inset',
            gap: 0,
            clearanceVersion: 2,
            betweenGap: cfg.betweenGap ?? 2,
            drawers: cfg.count,
            thickness: T,
            slide: cfg.slide,
            rear: cfg.rear,
            depth: cfg.depth ?? 0,
            drawerVerticalMin: cfg.drawerVerticalMin,
            topOffset: cfg.topOffset,
            bottomOffset: cfg.bottomOffset,
            drawerT: s.materialSet?.drawers?.T ?? s.T,
            bottomT: s.materialSet?.bottom.T ?? s.B,
            bottomMode: cfg.bottomMode ?? 'inside',
            bottomGroove: cfg.bottomGroove,
            bottomRise: cfg.bottomRise ?? 10,
            heights: cfg.heights,
          },
        ],
      },
    };
    const parts = cellParts(adjusted, [inner]).filter((p) => p.meta?.role === 'drawerbox');
    for (const p of parts) {
      p.z += front - T;
      p.cellSpace = cfg.space;
      p.innerDrawerId = cfg.id;
      p.meta.innerDrawer = true;
      p.motionGroup = p.id.replace(/(SideL|SideR|Front|Back|Bottom)$/, '');
    }
    const first = parts.find((p) => p.id.endsWith('SideL'));
    if (!first) throw Error('تعذر تكوين صندوق داخلي.');
    const opening = {
      x: Math.min(...faces.map((p) => p.x)),
      X: Math.max(...faces.map((p) => p.x + p.w)),
      y: Math.min(...faces.map((p) => p.y)),
      Y: Math.max(...faces.map((p) => p.y + p.h)),
    };
    if (
      parts.some(
        (p) =>
          p.x < opening.x - 0.011 ||
          p.x + p.w > opening.X + 0.011 ||
          p.y < opening.y - 0.011 ||
          p.y + p.h > opening.Y + 0.011,
      )
    )
      throw Error(
        'الصندوق الداخلي أكبر من فتحة الوصول خلف الضلفة؛ عدّل مساحة الخلية أو الاحتياطيات الجانبية.',
      );
    for (const p of parts) {
      if (p.z < front - 0.01 || p.z + p.d > rear - cfg.rear + 0.01)
        throw Error('صندوق داخلي خارج خلوصه الأمامي أو الخلفي.');
    }
    output.push(...parts);
  }
  return output;
}

/** Stable source-front regions without recursively resolving a layout while generating it. */
export function internalDrawerAreas(s, spaces) {
  const out = [...spaces],
    byBay = new Map();
  for (const p of s.panels.filter((p) => p.templatePart && p.meta?.role === 'face')) {
    const key = p.meta.bay ?? p.id;
    const group = byBay.get(key) || [];
    group.push(p);
    byBay.set(key, group);
  }
  for (const [key, faces] of byBay) {
    const cells = spaces.filter((a) =>
      faces.some(
        (p) =>
          Math.min(p.x + p.w, a.x + a.w) - Math.max(p.x, a.x) > 0.01 &&
          Math.min(p.y + p.h, a.y + a.h) - Math.max(p.y, a.y) > 0.01,
      ),
    );
    if (!cells.length) continue;
    const l = cells.reduce((a, b) => (a.x < b.x ? a : b)),
      r = cells.reduce((a, b) => (a.x + a.w > b.x + b.w ? a : b)),
      b = cells.reduce((a, b) => (a.y < b.y ? a : b)),
      t = cells.reduce((a, b) => (a.y + a.h > b.y + b.h ? a : b));
    out.push({
      id: 'SOURCE_' + key,
      x: l.x,
      y: b.y,
      w: r.x + r.w - l.x,
      h: t.y + t.h - b.y,
      bounds: {
        left: l.bounds.left,
        right: r.bounds.right,
        bottom: b.bounds.bottom,
        top: t.bounds.top,
      },
    });
  }
  return out;
}
