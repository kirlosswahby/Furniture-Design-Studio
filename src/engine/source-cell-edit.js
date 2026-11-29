import { calculateDesign } from './cabinet.js';
import { freeSpaces, freeRegions, resolveFreeLayout } from './free-layout.js';
/** Return null for operations requiring free equipment; no neighbour is inferred from overlay overlap. */
export function updateSourceCell(input, id, patch) {
  if (
    !input.sourceDocument ||
    input.layout?.cells?.some((c) => (c.spaces || [c.space]).includes(id))
  )
    return null;
  const area = freeSpaces(input)
    .concat(freeRegions(input))
    .find((a) => a.id === id);
  if (!area) return null;
  if (input.sourceDocument.model.blindCorner) {
    if (
      area.sourceFaces?.includes('TP_blindDoor') &&
      Object.keys(patch).every((k) => k === 'hinge')
    ) {
      const s = structuredClone(input);
      s.sourceDocument.partConfig ??= {};
      s.sourceDocument.partConfig.blindDoor = {
        ...s.sourceDocument.partConfig.blindDoor,
        hinge: patch.hinge,
      };
      return resolveFreeLayout(s);
    }
    return null;
  }

  const allowed = ['mode', 'hinge', 'doors', 'drawers', 'heights'];
  if (Object.keys(patch).some((k) => !allowed.includes(k)) || patch.mode === 'sliding') return null;
  const candidates = input.panels.filter(
    (p) =>
      p.templatePart &&
      p.meta?.role === 'face' &&
      (area.sourceFaces
        ? area.sourceFaces.includes(p.id)
        : p.x + p.w / 2 >= area.x &&
          p.x + p.w / 2 <= area.x + area.w &&
          p.y + p.h / 2 >= area.y &&
          p.y + p.h / 2 <= area.y + area.h),
  );

  const openings = calculateDesign(input.sourceDocument).openings || [];
  const exact = openings.filter(
    (o) =>
      o.x >= area.x - 0.02 &&
      o.y >= area.y - 0.02 &&
      o.x + o.w <= area.x + area.w + 0.02 &&
      o.y + o.h <= area.y + area.h + 0.02,
  );
  const keys = [
    ...new Set(
      area.sourceFaces
        ? candidates.map((p) => p.id.match(/_b\d+t\d+c\d+/)?.[0]).filter(Boolean)
        : exact.map((o) => '_' + o.key),
    ),
  ];
  if (!keys.length) return null;
  const s = structuredClone(input),
    d = s.sourceDocument;
  d.partConfig ??= {};
  for (const key of keys) {
    const [b, t, c] = key.match(/\d+/g).map(Number),
      col = d.bayTiers[b][t].columns[c];
    if ('mode' in patch) col.mode = patch.mode;
    if ('doors' in patch) col.doorCount = patch.doors;
    if ('drawers' in patch) col.drawers = patch.drawers;
    if ('heights' in patch) col.heights = patch.heights;
    if ('hinge' in patch) col.hinge = patch.hinge;
    for (const p of candidates.filter((p) => p.id.includes(key + '_'))) {
      const native = p.id.replace(/^TP_/, ''),
        setting = d.partConfig[native] || {};
      if ('hinge' in patch) setting.hinge = patch.hinge;
      if (['handle', 'handleSize', 'handlePosition'].some((k) => k in patch)) {
        setting.hardware = {
          ...setting.hardware,
          ...Object.fromEntries(
            ['handle', 'handleSize', 'handlePosition']
              .filter((k) => k in patch)
              .map((k) => [k, patch[k]]),
          ),
        };
      }
      if (Object.keys(setting).length) d.partConfig[native] = setting;
    }
  }
  return resolveFreeLayout(s);
}
