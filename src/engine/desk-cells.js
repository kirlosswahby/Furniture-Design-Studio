import { clone } from '../domain/numbers.js';
export const isDesk = (s) => !!s.sourceDocument?.template?.startsWith('studyDesk');
export const deskFieldMap = {
  slide: 'slideClearance',
  rear: 'drawerRearClearance',
  topOffset: 'drawerTopOffset',
  bottomOffset: 'drawerBottomOffset',
  depth: 'drawerDepth',
  gap: 'G',
  betweenGap: 'faceGap',
  drawerT: 'drawerT',
  bottomT: 'drawerBottomT',
  bottomMode: 'drawerBottomMode',
  bottomGroove: 'drawerBottomGroove',
  bottomRise: 'drawerBottomRise',
};
/** Physical support references, including seating with its own floor datum. */
export function deskAreas(s) {
  if (!isDesk(s)) return null;
  const find = (id) => s.panels.find((p) => p.id === 'TP_' + id),
    left = find('deskLeft'),
    right = find('deskRight'),
    top = find('deskTop');
  if (!left || !right || !top) throw Error('تعذر تعريف خلايا المكتب: جانب أو سطح مفقود.');
  const banks = [];
  for (const side of ['left', 'right']) {
    const pre = side === 'left' ? 'deskPedL' : 'deskPedR',
      inner = find(pre + 'Inner'),
      bottom = find(pre + 'Bottom');
    if (!inner && !bottom) continue;
    if (!inner || !bottom) throw Error('جنب أو قاعدة ناقصة لوحدة المكتب ' + side);
    const l = side === 'left' ? left : inner,
      r = side === 'left' ? inner : right;
    const bounds = { left: l.id, right: r.id, bottom: bottom.id, top: top.id };
    banks.push({
      id: Object.values(bounds).join('|'),
      bounds,
      x: l.x + l.w,
      y: bottom.y + bottom.h,
      w: r.x - l.x - l.w,
      h: top.y - bottom.y - bottom.h,
      deskSide: side,
      label: side === 'left' ? 'وحدة المكتب الشمال' : 'وحدة المكتب اليمين',
      number: side === 'left' ? 'الشمال' : 'اليمين',
      sourceFaces: s.panels
        .filter((p) => p.templatePart && p.meta?.role === 'face' && p.id.startsWith('TP_' + pre))
        .map((p) => p.id),
    });
  }
  const l = find('deskPedLInner') || left,
    r = find('deskPedRInner') || right,
    bounds = { left: l.id, right: r.id, bottom: 0, top: top.id };
  return [
    ...banks,
    {
      id: Object.values(bounds).join('|'),
      bounds,
      x: l.x + l.w,
      y: 0,
      w: r.x - l.x - l.w,
      h: top.y,
      seating: true,
      label: 'مساحة الجلوس — فراغ مفتوح',
      number: 'مساحة الجلوس',
    },
  ];
}
export function wholeDeskArea(s, id) {
  return deskAreas(s)?.find((a) => a.id === id);
}
export function deskConfiguration(s, a) {
  const m = s.sourceDocument.model,
    c = m.deskCells[a.deskSide];
  const out = {
    ...c,
    mode: c.mode,
    ownerId: a.id,
    width: c.width ?? m.deskPedWidth,
    drawers: c.drawers,
    doors: 1,
    heights: c.drawerHeights || '',
    mount: (c.mount ?? m.mount) === 'overlay' ? 'full-overlay' : 'inset',
    thickness: m.FT,
    hinge: c.hinge,
    deskSide: a.deskSide,
  };
  for (const [key, global] of Object.entries(deskFieldMap)) out[key] = c[global] ?? m[global];
  return out;
}
export function updateDeskCell(input, a, patch) {
  if (a.seating) throw Error('مساحة الجلوس فراغ مستقل؛ اختر وحدة الشمال أو اليمين لتجهيزها.');
  const s = clone(input),
    m = s.sourceDocument.model,
    c = m.deskCells[a.deskSide];
  m.workshopVersion = 1;
  for (const key of [
    'mode',
    'drawers',
    'hinge',
    'width',
    'hasBack',
    'baseStyle',
    'baseHeight',
    'shelves',
    'shelfDepth',
    'shelfPositions',
    'handle',
    'handleSize',
    'handlePosition',
  ])
    if (patch[key] !== undefined) c[key] = clone(patch[key]);
  if (patch.heights !== undefined) c.drawerHeights = patch.heights;
  if (patch.mount !== undefined) c.mount = patch.mount === 'inset' ? 'inset' : 'overlay';
  for (const [key, field] of Object.entries(deskFieldMap))
    if (patch[key] !== undefined) {
      if (patch[key] === m[field]) delete c[field];
      else c[field] = patch[key];
    }
  if (patch.thickness !== undefined && Math.abs(patch.thickness - m.FT) > 0.01)
    throw Error('سمك واجهة المكتب يتبع خامة الواجهة من التجميع.');
  return s;
}
