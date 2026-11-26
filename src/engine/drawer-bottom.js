/** Explicit new groove mode. Legacy inside/under retain their original dimensions. */
export function drawerBottomDepth(m) {
  if (!['inside', 'under', 'groove'].includes(m.drawerBottomMode))
    throw Error('تركيب قاع الدرج غير صالح.');
  if (m.drawerBottomMode !== 'groove') return 0;
  const g = m.drawerBottomGroove;
  if (!Number.isFinite(g) || g <= 0 || g >= m.drawerT)
    throw Error('عمق مفحار قاع الدرج يجب أن يكون أكبر من صفر وأقل من سمك أجزاء الصندوق.');
  return g;
}
export function drawerGrooveJoint(a, b) {
  const bottom = a.meta?.drawerGroove ? a : b.meta?.drawerGroove ? b : null;
  if (!bottom || bottom.meta.orient !== 'drawerBottom') return false;
  const host = bottom === a ? b : a,
    g = bottom.meta.drawerGroove.depth;
  if (
    !['drawerSide', 'drawerEnd'].includes(host.meta?.orient) ||
    bottom.id.replace(/Bottom$/, '') !== host.id.replace(/(SideL|SideR|Front|Back)$/, '')
  )
    return false;
  const side = host.meta.orient === 'drawerSide',
    axis = side ? 'x' : 'z',
    size = side ? 'w' : 'd';
  const penetration =
    Math.min(bottom[axis] + bottom[size], host[axis] + host[size]) -
    Math.max(bottom[axis], host[axis]);
  return (
    Number.isFinite(g) &&
    g > 0 &&
    g < host[size] &&
    Math.abs(penetration - g) < 1e-5 &&
    bottom.y >= host.y &&
    bottom.y + bottom.h <= host.y + host.h
  );
}
export function drawerGrooveOperations(parts, p) {
  if (p.meta?.drawerGroove) return [];
  const bottom = parts.find((b) => drawerGrooveJoint(b, p));
  if (!bottom || bottom.id === p.id) return [];
  return [
    `مفحار قاع الدرج: عرض ${bottom.h} مم؛ عمق ${bottom.meta.drawerGroove.depth} مم؛ أسفل المجرى على ارتفاع ${bottom.y - p.y} مم من أسفل القطعة؛ الوجه الداخلي`,
  ];
}
