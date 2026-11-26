import { createTemplateDesign } from './template-design.js';
export const kitchenDefaults = Object.freeze({
  baseH: 720,
  baseD: 560,
  plinth: 150,
  worktopT: 30,
  worktopD: 600,
  wallH: 800,
  wallD: 350,
  gap: 600,
});
export function validateKitchen(v) {
  for (const [k, lo, hi] of [
    ['baseH', 500, 1000],
    ['baseD', 400, 800],
    ['plinth', 50, 250],
    ['worktopT', 10, 100],
    ['worktopD', 450, 1000],
    ['wallH', 300, 1200],
    ['wallD', 200, 500],
    ['gap', 400, 900],
  ])
    if (!Number.isFinite(v?.[k]) || v[k] < lo || v[k] > hi)
      throw Error('افتراضيات المطبخ غير صالحة: ' + k);
  if (v.worktopD < v.baseD) throw Error('عمق الرخامة أقل من جسم الوحدة.');
  return structuredClone(v);
}
export const kitchenElevation = (v) => v.baseH + v.plinth + v.worktopT + v.gap;
export const kitchenKind = (id) =>
  id.startsWith('wall') || id.startsWith('blindWall') || id === 'hood'
    ? 'wall'
    : ['tall', 'tall2', 'pantryOpen'].includes(id)
      ? 'tall'
      : 'base';
/** Original catalog entry defaults. The low-level historical factory remains fixture-compatible. */
export function createCatalogTemplate(id, preferences = kitchenDefaults) {
  const d = createTemplateDesign(id);
  if (
    d.bayTiers.some((ts) => ts.some((t) => t.columns.some((c) => c.mode === 'drawer'))) ||
    Object.values(d.model.deskCells || {}).some((c) => c.mode === 'drawer')
  ) {
    d.model.drawerBottomMode = 'groove';
    d.model.drawerBottomGroove = 8;
  }
  if (d.category !== 'kitchen') return d;
  const v = validateKitchen(preferences),
    kind = kitchenKind(id);
  Object.assign(
    d.model,
    kind === 'wall'
      ? { H: v.wallH, D: v.wallD, baseType: 'none' }
      : {
          ...(kind === 'base' ? { H: v.baseH } : {}),
          D: v.baseD,
          baseType: 'plinth',
          baseHeight: v.plinth,
        },
  );
  d.model.kitchenProfile = { version: 1, ...v };
  if (id.startsWith('blind'))
    d.model.blindCorner = {
      version: 1,
      side: id.endsWith('Right') ? 'right' : 'left',
      hidden: kind === 'wall' ? 350 : 550,
      filler: 50,
    };
  if (id === 'sink') {
    d.model.bays = 1;
    d.bayModes = ['door'];
    d.bayShelves = [0];
    d.bayDrawers = [3];
    d.bayZones = [null];
    d.bayDrawerHeights = [''];
    d.bayTiers = [structuredClone(d.bayTiers[0])];
    d.bayTiers[0][0].columns[0].doorCount = 2;
  }
  return d;
}
export function validateBlind(m) {
  const c = m.blindCorner;
  if (!c) return;
  if (
    c.version !== 1 ||
    !['left', 'right'].includes(c.side) ||
    !Number.isFinite(c.hidden) ||
    c.hidden < 100 ||
    !Number.isFinite(c.filler) ||
    c.filler < 0 ||
    c.filler > 200 ||
    m.W - c.hidden - c.filler < 200 ||
    m.bays !== 1 ||
    m.mount !== 'overlay'
  )
    throw Error('الركنة: راجع الجزء المخفي والحشوة وفتحة الوصول؛ التركيب أوفرلاي وفتحة واحدة.');
}
