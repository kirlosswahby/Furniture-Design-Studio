import { edgeAxes } from './free-edges.js';
import { drawerGrooveJoint } from './drawer-bottom.js';
const sizes = { x: 'w', y: 'h', z: 'd' },
  EPS = 1e-5;
/** The same bounded wood removals used by the closed display geometry.
 * front/back mean low/high thickness coordinate, independent of camera. */
export function grooveVolumes(state, p, parts = state.panels) {
  const backMode =
    state.backConfig?.mode || state.sourceDocument?.model.back || state.bodyConfig?.back;
  return parts
    .filter(
      (b) =>
        (backMode === 'groove' &&
          b.layoutKind === 'back' &&
          ['sideL', 'sideR', 'top', 'bottom', 'rail'].includes(p.layoutKind)) ||
        (b.meta?.drawerGroove && drawerGrooveJoint(p, b)),
    )
    .map((b) => ({
      sourceId: b.id,
      ...Object.fromEntries(
        ['x', 'y', 'z'].flatMap((a) => {
          const lo = Math.max(p[a], b[a]),
            hi = Math.min(p[a] + p[sizes[a]], b[a] + b[sizes[a]]);
          return [
            [a, lo],
            [sizes[a], hi - lo],
          ];
        }),
      ),
    }))
    .filter((b) => ['w', 'h', 'd'].every((a) => b[a] > EPS));
}
export function localGrooves(state, p, parts = state.panels) {
  const [u, v] = edgeAxes(p),
    t = ['x', 'y', 'z'].find((a) => a !== u && a !== v);
  return grooveVolumes(state, p, parts).map((g) => ({
    sourceId: g.sourceId,
    u: g[u] - p[u],
    v: g[v] - p[v],
    t: g[t] - p[t],
    L: g[sizes[u]],
    W: g[sizes[v]],
    depth: g[sizes[t]],
    thickness: p[sizes[t]],
    normal: t,
    face:
      Math.abs(g[t] - p[t]) < EPS
        ? 'front'
        : Math.abs(g[t] + g[sizes[t]] - p[t] - p[sizes[t]]) < EPS
          ? 'back'
          : 'internal',
  }));
}
export function machiningGrooveIssues(state, p, ops, parts = state.panels) {
  const out = [];
  for (const g of localGrooves(state, p, parts))
    for (const o of ops) {
      const lo = o.side === 'front' ? 0 : g.thickness - o.depth,
        hi = o.side === 'front' ? o.depth : g.thickness;
      if (Math.min(hi, g.t + g.depth) - Math.max(lo, g.t) <= EPS) continue;
      const du = Math.max(g.u - o.u, 0, o.u - g.u - g.L),
        dv = Math.max(g.v - o.v, 0, o.v - g.v - g.W);
      if (Math.hypot(du, dv) >= o.diameter / 2 - EPS) continue;
      out.push({
        code: 'DRILL_GROOVE',
        severity: 'warning',
        partIds: [p.id],
        operationId: o.id,
        sourceId: g.sourceId,
        message: `الثقب ${o.id} في ${p.name} يدخل في الخشب المزال لمفحار ${g.sourceId}؛ راجع الوجه والمرجع وهل الالتقاء مقصود قبل تشغيل التخريم.`,
        evidence: { operation: structuredClone(o), groove: g },
      });
    }
  return out;
}
