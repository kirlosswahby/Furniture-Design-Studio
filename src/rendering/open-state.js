export function openingKey(p) {
  return (
    p.motionGroup ||
    (p.meta?.boxPrefix
      ? (p.cellId ? 'FC' + p.cellId + '_' : '') + p.meta.boxPrefix
      : p.meta?.role === 'drawerbox'
        ? p.id.replace(/(SideL|SideR|Front|Back|Bottom)$/, '')
        : p.id)
  );
}
export function anyOpen(view) {
  return !!(view.open || view.doorsOpen || view.drawersOpen || view.openedIds?.size);
}
export function closeAll(view) {
  view.open = false;
  view.doorsOpen = false;
  view.drawersOpen = false;
  view.openedIds?.clear();
}
export function partOpen(view, p) {
  return (
    !!p &&
    !!(
      view.open ||
      view.openedIds?.has(openingKey(p)) ||
      view.openedIds?.has(p.id) ||
      (p.meta?.drawer !== undefined || p.meta?.role === 'drawerbox'
        ? view.drawersOpen
        : view.doorsOpen)
    )
  );
}
export function toggleAll(view) {
  const open = !anyOpen(view);
  closeAll(view);
  view.open = open;
}
export function togglePart(view, p, parts) {
  const opened = partOpen(view, p);
  const keys = new Set(
    parts
      .filter((q) => ['face', 'drawerbox'].includes(q.meta?.role) && partOpen(view, q))
      .map((q) => openingKey(q)),
  );
  closeAll(view);
  view.openedIds = keys;
  const key = openingKey(p);
  if (opened) keys.delete(key);
  else keys.add(key);
}
