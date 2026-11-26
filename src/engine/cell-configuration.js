import { deskAreas, deskConfiguration } from './desk-cells.js';
import { freeSpaces, freeRegions } from './free-layout.js';
export function cellConfigurations(state, id) {
  const spaces = freeSpaces(state),
    regions = freeRegions(state),
    area = spaces.concat(regions).find((c) => c.id === id);
  const contains = (r) =>
    area &&
    area.x >= r.x - 0.02 &&
    area.y >= r.y - 0.02 &&
    area.x + area.w <= r.x + r.w + 0.02 &&
    area.y + area.h <= r.y + r.h + 0.02;
  const defaults = {
    mode: 'open',
    mount: 'inset',
    gap: 2,
    betweenGap: 2,
    thickness: state.materialSet?.front.T ?? state.T,
    drawers: 2,
    doors: 1,
    hinge: 'right',
    slide: state.accessorySet?.slide?.mounting?.sideClearance ?? 12.5,
    rear: state.accessorySet?.slide?.mounting?.rearClearance ?? 30,
    topOffset: 30,
    bottomOffset: 30,
    drawerT: (state.materialSet?.drawers || state.materialSet?.body)?.T ?? 18,
    bottomT: state.materialSet?.bottom.T ?? 8,
    bottomMode: 'groove',
    bottomRise: 10,
    bottomGroove: 8,
    depth: 0,
    heights: '',
    handle: 'bar',
    handleSize: 96,
    handlePosition: 'auto',
  };
  const c =
    state.layout?.cells?.find((c) => (c.spaces || [c.space]).includes(id)) ||
    state.layout?.cells?.find((c) => regions.some((r) => r.id === c.space && contains(r)));
  if (c)
    return [
      {
        ...defaults,
        ...c,
        bottomMode: c.bottomMode ?? 'inside',
        betweenGap: c.betweenGap ?? c.gap ?? 2,
        ownerId: c.space,
      },
    ];
  const desk = deskAreas(state)?.find((a) => a.id === id || contains(a));
  if (desk)
    return [
      {
        ...defaults,
        ...(desk.seating
          ? { mode: 'open', ownerId: id, seating: true }
          : deskConfiguration(state, desk)),
      },
    ];
  const region = regions.find((r) => r.sourceFaces && (r.id === id || contains(r)));
  if (!region) return [{ ...defaults, ownerId: id }];
  const m = state.sourceDocument.model,
    faces = state.panels.filter(
      (p) =>
        region.sourceFaces.includes(p.id) &&
        (!area ||
          (Math.min(p.x + p.w, area.x + area.w) - Math.max(p.x, area.x) > 0.01 &&
            Math.min(p.y + p.h, area.y + area.h) - Math.max(p.y, area.y) > 0.01)),
    );
  return faces.map((p) => {
    const match = p.id.match(/_b(\d+)t(\d+)c(\d+)/),
      col = match ? state.sourceDocument.bayTiers[+match[1]]?.[+match[2]]?.columns[+match[3]] : {};
    return {
      ...defaults,
      ownerId: region.id,
      mode: p.meta.drawer !== undefined ? 'drawer' : 'door',
      mount: m.mount === 'overlay' ? 'full-overlay' : 'inset',
      gap: m.G,
      betweenGap: p.meta.drawer !== undefined ? m.faceGap : m.doorGap,
      thickness: p.d,
      doors: col?.doorCount ?? 1,
      drawers: col?.drawers ?? 2,
      hinge: p.meta.hinge || col?.hinge || 'right',
      slide: m.slideClearance,
      rear: m.drawerRearClearance,
      topOffset: m.drawerTopOffset,
      bottomOffset: m.drawerBottomOffset,
      drawerT: m.drawerT,
      bottomT: m.drawerBottomT,
      bottomMode: m.drawerBottomMode,
      bottomGroove: m.drawerBottomGroove ?? 8,
      bottomRise: m.drawerBottomRise,
      depth: m.drawerDepth,
      heights: col?.heights || '',
      ...p.meta.hardware,
    };
  });
}
