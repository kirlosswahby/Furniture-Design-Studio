/** Physical coordinates of legacy anchored/free panels; no topology or UI dependency. */
export function deriveFreePanel(state, p) {
  const q = { ...p },
    a = state,
    t = a.T,
    b = a.B;
  if (p.anchor === 'sideL') Object.assign(q, { x: 0, y: 0, z: 0, w: t, h: a.H, d: a.D });
  if (p.anchor === 'sideR') Object.assign(q, { x: a.W - t, y: 0, z: 0, w: t, h: a.H, d: a.D });
  if (p.anchor === 'top')
    Object.assign(q, { x: t, y: a.H - t, z: 0, w: a.W - 2 * t, h: t, d: a.D });
  if (p.anchor === 'bottom') Object.assign(q, { x: t, y: 0, z: 0, w: a.W - 2 * t, h: t, d: a.D });
  if (p.anchor === 'back')
    Object.assign(q, { x: t, y: t, z: a.D - b, w: a.W - 2 * t, h: a.H - 2 * t, d: b });
  if (p.anchor === 'back' && a.backConfig) {
    const c = a.backConfig;
    if (c.mode === 'overlay') Object.assign(q, { x: 0, y: 0, z: a.D, w: a.W, h: a.H, d: b });
    if (c.mode === 'groove')
      Object.assign(q, {
        x: t - c.groove,
        y: t - c.groove,
        z: a.D - c.setback - b,
        w: a.W - 2 * t + 2 * c.groove,
        h: a.H - 2 * t + 2 * c.groove,
        d: b,
      });
  }
  if (p.fit === 'between' && p.role === 'horizontal') {
    q.x = t;
    q.w = a.W - 2 * t;
  }
  if (p.fit === 'full' && p.role === 'horizontal') {
    q.x = 0;
    q.w = a.W;
  }
  return q;
}

/** Only members physically intersecting the grooved back receive machining instructions. */
export function receivesBackGroove(state, p) {
  return (
    state.backConfig?.mode === 'groove' &&
    ['sideL', 'sideR', 'top', 'bottom', 'rail'].includes(p.layoutKind) &&
    state.panels.some(
      (b) =>
        b.layoutKind === 'back' &&
        ['x', 'y', 'z'].every(
          (a, i) =>
            Math.min(p[a] + p[['w', 'h', 'd'][i]], b[a] + b[['w', 'h', 'd'][i]]) -
              Math.max(p[a], b[a]) >
            0.01,
        ),
    )
  );
}
