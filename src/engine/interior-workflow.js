import { wholeDeskArea } from './desk-cells.js';
import {
  editFreeBoard,
  resolveFreeLayout,
  freeSpaces,
  freeRegions,
  addSpaceBoards,
  configureCell,
  removeFreeBoard,
} from './free-layout.js';
/** Editing depth keeps the physical rear plane; thickness editing uses the existing axes. */
export function editPieceDepth(input, id, value) {
  if (!Number.isFinite(value) || value <= 0) throw Error('عمق القطعة غير صالح.');
  const p = input.panels.find((p) => p.id === id);
  if (!p || !['shelf', 'divider'].includes(p.layoutKind)) throw Error('اختَر رفًا أو قاطعًا.');
  const backs = input.panels.filter((p) => p.layoutKind === 'back'),
    rear = backs.length ? Math.min(...backs.map((p) => p.z)) - (input.rearClearance ?? 0) : input.D;
  let s = editFreeBoard({ ...input, rearClearance: input.rearClearance ?? 0 }, id, {
    d: value,
    z: rear - value,
  });
  const b = s.layout.boards.find((b) => b.id === (p.sourceId || p.id));
  b.rearDepth = value;
  if (b.templatePart) b.userSettings = { ...b.userSettings, rearDepth: value };
  s.interiorVersion = 1;
  return resolveFreeLayout(s);
}
export function redistributeShelves(input, spaceId, additional = 1) {
  const area = freeRegions(input)
    .concat(freeSpaces(input))
    .find((c) => c.id === spaceId);
  if (!area) throw Error('اختر المساحة الأصلية أو المساحة خلف الضلفة لإعادة التوزيع.');
  const candidates = input.panels.filter(
    (p) =>
      p.layoutKind === 'shelf' &&
      Math.abs(p.x - area.x) < 0.02 &&
      Math.abs(p.w - area.w) < 0.02 &&
      p.y > area.y &&
      p.y + p.h < area.y + area.h,
  );
  if (candidates.some((p) => p.binding === 'fixed' || p.customThickness))
    throw Error('يوجد رف بمقاس خاص؛ عدّله أو أعد ربطه قبل إعادة التوزيع.');
  let s = structuredClone(input);
  s.interiorVersion = 1;
  const before = new Set(s.layout.boards.map((b) => b.id));
  s = addSpaceBoards(s, spaceId, 'shelf', additional);
  const ids = candidates
    .sort((a, b) => a.y - b.y)
    .map((p) => p.sourceId || p.id)
    .concat(s.layout.boards.filter((b) => !before.has(b.id)).map((b) => b.id));
  ids.forEach((id, index) => {
    const b = s.layout.boards.find((b) => b.id === id);
    b.bounds = { ...area.bounds };
    b.position = { mode: 'equal', index: index + 1, count: ids.length };
  });
  return resolveFreeLayout(s);
}
/** Carve a rectangular leaf out of a spanning door; remaining leaves become rectangular door groups. */
export function equipLeaf(input, spaceId, settings) {
  if (wholeDeskArea(input, spaceId)) return configureCell(input, spaceId, settings);
  if (settings.mode !== 'drawer') return configureCell(input, spaceId, settings);
  const leaves = freeSpaces(input),
    leaf = leaves.find((c) => c.id === spaceId);
  if (!leaf) return configureCell(input, spaceId, settings);
  const contains = (a, b) =>
    b.x >= a.x - 0.02 &&
    b.y >= a.y - 0.02 &&
    b.x + b.w <= a.x + a.w + 0.02 &&
    b.y + b.h <= a.y + a.h + 0.02;
  const region = freeRegions(input).find(
    (r) =>
      contains(r, leaf) &&
      (r.w > leaf.w + 0.02 || r.h > leaf.h + 0.02) &&
      (input.layout?.cells?.some((c) => c.space === r.id && c.mode === 'door') ||
        input.panels.some((p) => r.sourceFaces?.includes(p.id) && p.meta.drawer === undefined)),
  );
  if (!region) return configureCell(input, spaceId, settings);
  const members = leaves.filter((c) => contains(region, c));
  const oldOwner = input.layout?.cells?.find((c) => c.space === region.id);
  const originalFaces = input.panels.filter(
    (p) =>
      p.meta?.role === 'face' &&
      ((oldOwner && p.cellId === oldOwner.id) || region.sourceFaces?.includes(p.id)),
  );
  const remainingIds = [];
  let s = configureCell(input, region.id, { mode: 'open' });
  const old = input.layout?.cells?.find((c) => c.space === region.id),
    m = input.sourceDocument?.model;
  const door = {
    mode: 'door',
    doors: Math.min(2, region.sourceFaces?.length || 1),
    mount: m?.mount === 'overlay' ? 'full-overlay' : 'inset',
    gap: m?.G ?? 2,
    thickness: m?.FT ?? input.T,
    clearanceVersion: 2,
    ...old,
  };
  // Split the remainder into up to four rectangular strips. This also handles a middle drawer without an L-shaped door.
  const groups = [
    members.filter((c) => c.y >= leaf.y + leaf.h - 0.02),
    members.filter((c) => c.y + c.h <= leaf.y + 0.02),
    members.filter(
      (c) =>
        c.y < leaf.y + leaf.h - 0.02 && c.y + c.h > leaf.y + 0.02 && c.x + c.w <= leaf.x + 0.02,
    ),
    members.filter(
      (c) =>
        c.y < leaf.y + leaf.h - 0.02 && c.y + c.h > leaf.y + 0.02 && c.x >= leaf.x + leaf.w - 0.02,
    ),
  ];
  if (new Set(groups.flat().map((c) => c.id)).size !== members.length - 1)
    throw Error('التقسيم المتداخل لا يسمح بفصل واجهة مستطيلة تلقائيًا؛ راجع تقسيم الواجهة أولاً.');
  for (const group of groups.filter((g) => g.length)) {
    const first = group[0],
      last = group.at(-1),
      x = Math.min(...group.map((c) => c.x)),
      y = Math.min(...group.map((c) => c.y)),
      X = Math.max(...group.map((c) => c.x + c.w)),
      Y = Math.max(...group.map((c) => c.y + c.h));
    const bounds = {
      left: group.find((c) => c.x === x).bounds.left,
      right: group.find((c) => c.x + c.w === X).bounds.right,
      bottom: group.find((c) => c.y === y).bounds.bottom,
      top: group.find((c) => c.y + c.h === Y).bounds.top,
    };
    const cfg = { ...door, id: 'C' + (s.layout.nextCellId || 1), space: first.id, region: bounds };
    delete cfg.spaces;
    s.layout.nextCellId = (s.layout.nextCellId || 1) + 1;
    s.layout.cells.push(cfg);
    remainingIds.push(cfg.id);
  }
  s.interiorVersion = 1;
  const result = configureCell(s, spaceId, settings);
  result.partSettings ??= {};
  for (const face of result.panels.filter(
    (p) => remainingIds.includes(p.cellId) && p.meta?.role === 'face',
  )) {
    const overlap = (p) =>
      Math.max(0, Math.min(face.x + face.w, p.x + p.w) - Math.max(face.x, p.x)) *
      Math.max(0, Math.min(face.y + face.h, p.y + p.h) - Math.max(face.y, p.y));
    const source = [...originalFaces].sort((a, b) => overlap(b) - overlap(a))[0];
    if (source)
      result.partSettings[face.id] = {
        ...Object.fromEntries(
          ['materialName', 'grain', 'excludeFromCut']
            .filter((k) => source[k] !== undefined)
            .map((k) => [k, source[k]]),
        ),
        ...input.partSettings?.[source.id],
      };
  }
  return resolveFreeLayout(result);
}
