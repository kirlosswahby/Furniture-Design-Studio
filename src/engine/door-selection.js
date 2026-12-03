import { resolveFreeLayout, setPartSettings, freeRegions } from './free-layout.js';
export function setSelectedDoorHinge(input, id, hinge) {
  const p = input.panels.find((p) => p.id === id);
  if (
    !p ||
    p.meta?.role !== 'face' ||
    p.meta.drawer !== undefined ||
    p.meta.sliding ||
    p.meta.blindFixed
  )
    throw Error('حدد ضلفة مفصلية.');
  const s = structuredClone(input);
  s.refinementVersion = 1;
  if (p.templatePart && s.sourceDocument) {
    const key = id.replace(/^TP_/, '');
    const match = key.match(/^face_b(\d+)t(\d+)c(\d+)_/);
    if (match) {
      const c = s.sourceDocument.bayTiers[+match[1]]?.[+match[2]]?.columns[+match[3]];
      if (c && (+c.doorCount || 1) === 1) c.hinge = hinge;
    }
    s.sourceDocument.partConfig ??= {};
    s.sourceDocument.partConfig[key] = { ...s.sourceDocument.partConfig[key], hinge };
  }
  return resolveFreeLayout(setPartSettings(s, id, { hinge }));
}
export function selectedDoorOwnsCell(state, id, target) {
  const p = state.panels.find((p) => p.id === id);
  if (
    !p ||
    p.meta?.role !== 'face' ||
    p.meta.drawer !== undefined ||
    p.meta.sliding ||
    p.meta.blindFixed
  )
    return false;
  if (p.cellId) {
    const c = state.layout?.cells?.find((c) => c.id === p.cellId);
    return !!c && (c.spaces || [c.space]).includes(target);
  }
  return freeRegions(state).some((a) => a.id === target && a.sourceFaces?.includes(id));
}
