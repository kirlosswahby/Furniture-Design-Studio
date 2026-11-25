import { editFreeBoard, resolveFreeLayout } from './free-layout.js';
export function measureSurfaces(state, aId, bId, axis, aFace = 'max', bFace = 'min') {
  if (
    !['x', 'y', 'z'].includes(axis) ||
    !['min', 'max'].includes(aFace) ||
    !['min', 'max'].includes(bFace)
  )
    throw Error('سطح قياس غير صالح.');
  const parts = state.panels,
    a = parts.find((p) => p.id === aId),
    b = parts.find((p) => p.id === bId),
    sizes = { x: 'w', y: 'h', z: 'd' };
  if (!a || !b || a.id === b.id) throw Error('اختر قطعتين مختلفتين.');
  const plane = (p, face) => p[axis] + (face === 'max' ? p[sizes[axis]] : 0),
    start = ['x', 'y', 'z'].map((k) => a[k] + a[sizes[k]] / 2),
    end = [...start];
  start['xyz'.indexOf(axis)] = plane(a, aFace);
  end['xyz'.indexOf(axis)] = plane(b, bFace);
  return {
    a: a.id,
    b: b.id,
    axis,
    aFace,
    bFace,
    signed: plane(b, bFace) - plane(a, aFace),
    distance: Math.abs(plane(b, bFace) - plane(a, aFace)),
    points: [start, end],
  };
}
export function changeMeasuredDistance(input, m, value) {
  if (!Number.isFinite(value) || value < 0) throw Error('المسافة المطلوبة غير صالحة.');
  const s = resolveFreeLayout(input),
    a = s.panels.find((p) => p.id === m.a),
    b = s.panels.find((p) => p.id === m.b);
  if (!a || !b || (a.sourceId || a.id) === (b.sourceId || b.id))
    throw Error('لا يمكن تحريك جزء من نفس اللوح بقياسه على نفسه.');
  const current = measureSurfaces(s, m.a, m.b, m.axis, m.aFace, m.bFace),
    delta = (current.signed < 0 ? -1 : 1) * value - current.signed;
  return editFreeBoard(s, b.id, { [m.axis]: b[m.axis] + delta });
}
