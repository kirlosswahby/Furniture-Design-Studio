/** Existing native manufacturing defaults; no topology, identity or dimensions. */
export const sourceManufacturingKeys = [
  'FT',
  'G',
  'mount',
  'doorGap',
  'shelfType',
  'shelfRecess',
  'slideClearance',
  'drawerT',
  'faceGap',
  'drawerDepth',
  'drawerBottomT',
  'drawerBottomMode',
  'drawerBottomGroove',
  'drawerBottomRise',
  'drawerTopOffset',
  'drawerBottomOffset',
  'drawerRearClearance',
];
export function sourceManufacturingDefaults(model) {
  return Object.fromEntries(
    sourceManufacturingKeys
      .filter((k) => model[k] !== undefined)
      .map((k) => [k, structuredClone(model[k])]),
  );
}
