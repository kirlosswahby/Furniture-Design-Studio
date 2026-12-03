import { createCatalogTemplate as legacy } from '../domain/kitchen.js';
export function createCatalogTemplate(...args) {
  const d = legacy(...args);
  d.model.interiorRearGap = 0;
  d.model.drawerVerticalMin = 20;
  return d;
}
