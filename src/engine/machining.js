import { validateMachining, validateJoint } from '../domain/machining.js';
import { hingeCount, effectiveHardware, handleLength, handleCenter } from './accessories.js';
/** U follows final panel length L; V follows width W. Both start at its low local edge. */
export function machiningForPart(state, p, dimensions) {
  const settings = state.partSettings?.[p.id] || state.partConfig?.[p.id] || {},
    manual = settings.machining || p.machining || [];
  validateMachining(manual);
  const ops = structuredClone(manual),
    [L, W, T] = dimensions,
    set = state.accessorySet || state.model?.accessorySet,
    face = p.meta?.role === 'face' && !p.meta?.blindFixed;
  if (face && p.meta.drawer !== undefined && set?.slide?.mounting) {
    const model = state.sourceDocument?.model || state.model || state,
      side = p.id.match(/deskPed([LR])/),
      cfg = p.cellId
        ? state.layout?.cells?.find((c) => c.id === p.cellId)
        : side
          ? model.deskCells?.[side[1] === 'L' ? 'left' : 'right']
          : model;
    const clear = cfg?.slide ?? cfg?.slideClearance ?? model.slideClearance,
      rear = cfg?.rear ?? cfg?.drawerRearClearance ?? model.drawerRearClearance;
    if (
      Math.abs(clear - set.slide.mounting.sideClearance) > 0.01 ||
      rear + 0.01 < set.slide.mounting.rearClearance
    )
      throw Error('خلوص صندوق الدرج لا يطابق مواصفات المجرى ' + set.slide.code + ' في ' + p.name);
  }
  if (face && !p.meta.sliding && p.meta.drawer === undefined && set?.hinge?.mounting) {
    const m = set.hinge.mounting,
      n = hingeCount(p.h),
      actualMount = p.cellId
        ? state.layout?.cells?.find((c) => c.id === p.cellId)?.mount
        : (() => {
            const m = state.sourceDocument?.model || state.model || state,
              side = p.id.match(/deskPed([LR])/);
            return (
              (side ? m.deskCells?.[side[1] === 'L' ? 'left' : 'right']?.mount : undefined) ??
              m.mount
            );
          })();
    if (m.mount && m.mount !== 'any' && m.mount !== (actualMount === 'inset' ? 'inset' : 'overlay'))
      throw Error('المفصلة ' + set.hinge.code + ' لا تطابق تركيب ' + p.name);
    for (let i = 0; i < n; i++)
      ops.push({
        id: 'hinge-cup-' + i,
        kind: 'drill',
        side: 'back',
        u: m.hingeEndOffset + ((L - 2 * m.hingeEndOffset) * i) / (n - 1),
        v: p.meta.hinge === 'left' ? m.cupCenterFromEdge : W - m.cupCenterFromEdge,
        diameter: m.cupDiameter,
        depth: m.cupDepth,
        note: set.hinge.code + ' · ' + m.reference,
      });
  }
  if (face) {
    const h = effectiveHardware(state, p),
      ref = set?.[h.handle],
      m = ref?.mounting;
    if (h.handle === 'bar' && m) {
      if (m.holePitch > handleLength(p, h)) throw Error('تباعد ثقوب المقبض أكبر من مقاسه الممثل.');
      const vertical = p.meta.drawer === undefined,
        center = handleCenter(p, h),
        centerU = center.y,
        centerV = center.x;
      for (const [i, sign] of [-1, 1].entries())
        ops.push({
          id: 'handle-' + i,
          kind: 'drill',
          side: 'back',
          u: centerU + (vertical ? (sign * m.holePitch) / 2 : 0),
          v: centerV + (vertical ? 0 : (sign * m.holePitch) / 2),
          diameter: m.holeDiameter,
          depth: m.holeDepth,
          note: ref.code + ' · ' + m.reference,
        });
    }
  }
  const E = state.E ?? state.model?.E ?? 0,
    edge = p.edges || {},
    u0 = edge.top ? E : 0,
    v0 = edge.left ? E : 0,
    cutL = L - u0 - (edge.bottom ? E : 0),
    cutW = W - v0 - (edge.right ? E : 0),
    seen = [];
  const operationIds = new Set();
  for (const o of ops) {
    if (operationIds.has(o.id)) throw Error('كود ثقب مكرر في ' + p.name + ': ' + o.id);
    operationIds.add(o.id);
    const radius = o.diameter / 2;
    if (
      o.u - radius < u0 - 0.01 ||
      o.u + radius > u0 + cutL + 0.01 ||
      o.v - radius < v0 - 0.01 ||
      o.v + radius > v0 + cutW + 0.01 ||
      o.depth > T + 0.01
    )
      throw Error('تخريم خارج حدود الخشب أو أعمق من سمك ' + p.name + ' (' + o.id + ').');
    if (
      seen.some(
        (q) =>
          q.side === o.side &&
          Math.hypot(q.u - o.u, q.v - o.v) < (q.diameter + o.diameter) / 2 - 0.01,
      )
    )
      throw Error('ثقوب متداخلة في ' + p.name);
    seen.push(o);
  }
  return ops.map((o) => ({
    ...o,
    cutU: o.u - u0,
    cutV: o.v - v0,
    datum: 'finished-LW',
    cutDatum: 'wood-before-edgebanding-LW',
  }));
}
export function jointForPart(state, p) {
  const j = state.partSettings?.[p.id]?.joint || state.partConfig?.[p.id]?.joint || p.joint;
  if (!j) return null;
  validateJoint(j);
  if (j.partnerId === p.id || !state.panels?.some((q) => q.id === j.partnerId))
    throw Error('الوصلة تشير إلى قطعة غير موجودة: ' + p.name);
  return j;
}
