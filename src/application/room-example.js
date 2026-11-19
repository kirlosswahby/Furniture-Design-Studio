import { createCatalogTemplate, kitchenDefaults, kitchenElevation } from '../domain/kitchen.js';
import { defaultBindCabinet } from '../engine/material-binding.js';
import { roomUnitGeometry, roomBounds } from '../engine/room-geometry.js';
import { createProjectRoom, addRoomUnit } from './room-workspace.js';
/** Synthetic, editable example built from the production catalogue and generator. */
export function createKitchenExample(identity, catalog, preferences = kitchenDefaults) {
  const rid = identity.id + '-room';
  let p = createProjectRoom(
    { ...identity, name: 'مثال مطبخ — للتجربة', units: [], orders: [] },
    rid,
    'مطبخ تجريبي',
  );
  p.rooms[0].openings = [
    {
      id: 'window-1',
      type: 'window',
      wall: 'west',
      start: 800,
      width: 1400,
      height: 1000,
      sill: 1100,
    },
    { id: 'door-1', type: 'door', wall: 'south', start: 1200, width: 900, height: 2100, sill: 0 },
  ];
  const specs = [
    ['tall', 30, 0, 0, 'north'],
    ['base2', 650, 0, 0, 'north'],
    ['drawer3', 1270, 0, 0, 'north'],
    ['sink', 1890, 0, 0, 'north'],
    ['base2', 2710, 0, 0, 'north'],
    ['base2', 0, 2400, 0, 'east'],
    ['drawer3', 0, 1780, 0, 'east'],
    ['base2', 0, 1160, 0, 'east'],
    ['base2', 0, 1000, 0, 'west'],
    ['base2', 0, 1620, 0, 'west'],
    ['wall2', 650, 0, 1500, 'north'],
    ['wall2', 1470, 0, 1500, 'north'],
    ['wall2', 2290, 0, 1500, 'north'],
    ['wall2', 0, 2400, 1500, 'east'],
    ['wall2', 0, 1580, 1500, 'east'],
  ];
  specs.forEach(([type, x, z, y, wall], index) => {
    const d = createCatalogTemplate(type, preferences),
      upper = type.startsWith('wall'),
      lower = !upper && type !== 'tall';
    if (lower) Object.assign(d.model, { openTop: false });
    const bound = defaultBindCabinet(d, catalog);
    if (upper) {
      const white = catalog.woods.find((w) => w.code === 'MAT-0004');
      if (white?.T === bound.model.FT) bound.model.materialSet.front = structuredClone(white);
    }
    const n = index + 1;
    p = addRoomUnit(p, rid, bound, (upper ? 'علوي ' : lower ? 'سفلي ' : 'طويل ') + n, {
      unit: identity.id + '-u' + n,
      instance: identity.id + '-i' + n,
      date: '2026-11-18T00:00:00Z',
    });
    const i = p.rooms[0].instances.at(-1);
    Object.assign(i, {
      x,
      y: upper ? kitchenElevation(preferences) : y,
      z,
      rotation: wall === 'east' ? 90 : wall === 'west' ? 270 : 0,
    });
    const g = roomUnitGeometry(bound),
      b = roomBounds(g.parts, i, g.minY);
    if (wall === 'north') i.z += 3000 - b.maxZ;
    if (wall === 'east') i.x += 4000 - b.maxX;
    if (wall === 'west') i.x -= b.minX;
  });
  return p;
}
