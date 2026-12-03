/** Fit only the vertical box interval; fronts, slide clearance, depth and stock stay unchanged. */
export function fitDrawerVertical({
  by,
  height,
  under,
  floor,
  ceiling,
  faceBottom,
  faceTop,
  minHeight,
  floorGap = 20,
  ceilingGap = 20,
}) {
  const low = Math.max(floor + floorGap, faceBottom) + under;
  const high = Math.min(ceiling - ceilingGap, faceTop);
  const h = Math.min(height, high - low);
  if (!(h > minHeight))
    throw Error('لا توجد مساحة لارتفاع صندوق صالح مع خلوص رأسي20 مم؛ راجع الواجهات أو التقسيم.');
  return { by: Math.max(low, Math.min(by, high - h)), height: h };
}
/** Independent physical-plane measurements against actual horizontal supporting boards. */
export function drawerSupportGaps(parts) {
  const groups = new Map();
  for (const p of parts.filter((p) => p.meta?.role === 'drawerbox')) {
    const key = p.id.replace(/(SideL|SideR|Front|Back|Bottom)$/, '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const supports = parts.filter(
    (p) => p.role === 'horizontal' && p.meta?.role !== 'drawerbox' && p.meta?.role !== 'face',
  );
  const result = [];
  for (const [key, ps] of groups) {
    const x = Math.min(...ps.map((p) => p.x)),
      X = Math.max(...ps.map((p) => p.x + p.w)),
      z = Math.min(...ps.map((p) => p.z)),
      Z = Math.max(...ps.map((p) => p.z + p.d));
    const y = Math.min(...ps.map((p) => p.y)),
      Y = Math.max(...ps.map((p) => p.y + p.h));
    const overlapping = supports.filter(
      (p) =>
        Math.min(X, p.x + p.w) - Math.max(x, p.x) > 0.01 &&
        Math.min(Z, p.z + p.d) - Math.max(z, p.z) > 0.01,
    );
    const below = overlapping
      .filter((p) => p.y + p.h <= y + 0.01)
      .sort((a, b) => b.y + b.h - (a.y + a.h))[0];
    const above = overlapping.filter((p) => p.y >= Y - 0.01).sort((a, b) => a.y - b.y)[0];
    if (below)
      result.push({
        key,
        ids: [...ps.map((p) => p.id), below.id],
        direction: 'bottom',
        gap: y - below.y - below.h,
      });
    if (above)
      result.push({
        key,
        ids: [...ps.map((p) => p.id), above.id],
        direction: 'top',
        gap: above.y - Y,
      });
  }
  return result;
}
