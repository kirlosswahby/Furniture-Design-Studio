/** Manufacturing-format feature detection, without geometry or UI dependencies. */
export function hasDrawerGroove(v) {
  if (!v || typeof v !== 'object') return false;
  if (v.drawerBottomMode === 'groove' || v.bottomMode === 'groove' || v.drawerGroove) return true;
  return Object.values(v).some((x) => x && typeof x === 'object' && hasDrawerGroove(x));
}
