import { createCatalogTemplate as legacy } from '../domain/kitchen.js';
export function createCatalogTemplate(...args) {
  const d = legacy(...args);
  d.model.interiorRearGap = 0;
  d.model.drawerVerticalMin = 20;
  d.model.drawerBottomMode = 'under';
  for (const c of Object.values(d.model.deskCells || {}))
    if (c && typeof c === 'object') c.drawerBottomMode = 'under';
  return d;
}
