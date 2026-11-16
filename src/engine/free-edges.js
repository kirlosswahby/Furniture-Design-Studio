/** Physical edge exposure, independent of camera, visibility and exploded display. */
export function edgeAxes(p) {
  const orient = p.meta?.orient,
    r = p.meta?.role;
  if (orient === 'verticalRail') return ['x', 'y'];
  if (orient === 'drawerSide') return ['z', 'y'];
  if (orient === 'drawerEnd' || r === 'plinth') return ['x', 'y'];
  if (orient === 'drawerBottom' || p.role === 'horizontal') return ['x', 'z'];
  if (p.role === 'side') return ['y', 'z'];
  return ['y', 'x'];
}
export function automaticEdges(state, p) {
  if (p.material === 'back') return { top: false, bottom: false, left: false, right: false };
  const axes = edgeAxes(p),
    sizes = { x: 'w', y: 'h', z: 'd' },
    result = {};
  for (const [key, axis, positive] of [
    ['top', axes[0], false],
    ['bottom', axes[0], true],
    ['left', axes[1], false],
    ['right', axes[1], true],
  ]) {
    const pos = p[axis] + (positive ? p[sizes[axis]] : 0),
      others = ['x', 'y', 'z'].filter((a) => a !== axis);
    const covered = state.panels.some(
      (q) =>
        q.id !== p.id &&
        Math.abs((positive ? q[axis] : q[axis] + q[sizes[axis]]) - pos) <=
          Math.max(0.02, (state.layout?.gap || 0) + 0.02) &&
        others.every((a) => q[a] <= p[a] + 0.02 && q[a] + q[sizes[a]] >= p[a] + p[sizes[a]] - 0.02),
    );
    result[key] = !covered;
    if (
      axis === 'z' &&
      positive &&
      ['sideL', 'sideR', 'top', 'bottom', 'rail'].includes(p.layoutKind)
    ) {
      if (state.backConfig?.mode === 'overlay') result[key] = false;
      if (state.backConfig?.mode === 'groove') result[key] = true;
    }
  }
  return result;
}
