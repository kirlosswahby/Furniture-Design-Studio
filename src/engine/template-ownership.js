import { freeRegions, freeSpaces } from './free-layout.js';
import { calculateDesign } from './cabinet.js';
/** A free replacement owns its old source front region. Regeneration must not resurrect boxes/faces. */
export function applyTemplateSource(input, document) {
  const s = structuredClone(input);
  s.sourceDocument = structuredClone(document);
  if (!s.layout?.cells?.length || !s.generatedDeleted?.length) return s;
  const key = (id) => id.match(/b\d+t\d+c\d+/)?.[0] || id.match(/deskPed[LR]/)?.[0];
  const owned = new Set(
    s.generatedDeleted
      .filter((id) => /face|Face|Door|Box|box/.test(id))
      .map(key)
      .filter(Boolean),
  );
  const activeIDs = new Set(s.layout.cells.flatMap((c) => c.spaces || [c.space]));
  const areas = freeRegions(input)
    .concat(freeSpaces(input))
    .filter((a) => activeIDs.has(a.id));
  const previous = calculateDesign(input.sourceDocument);
  for (const k of [...owned]) {
    const opening = previous.openings?.find((o) => o.key === k);
    const sources = opening
      ? [opening]
      : previous.parts.filter((p) => key(p.id) === k && p.meta?.role === 'face');
    if (
      !sources.some((o) =>
        areas.some(
          (a) =>
            Math.min(a.x + a.w, o.x + o.w) - Math.max(a.x, o.x) > 0.02 &&
            Math.min(a.y + a.h, o.y + o.h) - Math.max(a.y, o.y) > 0.02,
        ),
      )
    )
      owned.delete(k);
  }
  const result = calculateDesign(document);
  if (result.error) throw Error(result.error);
  const hidden = result.parts
    .filter((p) => owned.has(key(p.id)) && ['face', 'drawerbox'].includes(p.meta?.role))
    .map((p) => 'TP_' + p.id);
  s.generatedDeleted = [...new Set([...s.generatedDeleted, ...hidden])];
  return s;
}
