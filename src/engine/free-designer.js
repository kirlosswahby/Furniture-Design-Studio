import { clone } from '../domain/numbers.js';
export function freeRound(v) {
  return Math.round(v * 100) / 100;
}
export function validateFreeData(state) {
  if (
    !state ||
    !Array.isArray(state.panels) ||
    state.panels.length > 1000 ||
    typeof state.name !== 'string' ||
    !Number.isInteger(state.nextId) ||
    state.nextId < 1
  )
    throw Error('هيكل التصميم الحر غير مكتمل.');
  for (const k of ['W', 'H', 'D', 'T', 'B', 'E'])
    if (typeof state[k] !== 'number' || !Number.isFinite(state[k]))
      throw Error('قيمة غير صالحة: ' + k);
  const ids = new Set();
  for (const p of state.panels) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      ids.has(p.id) ||
      typeof p.name !== 'string' ||
      !['side', 'horizontal', 'vertical'].includes(p.role) ||
      !['body', 'back'].includes(p.material) ||
      !['L', 'W', 'free'].includes(p.grain) ||
      !p.edges ||
      ['x', 'y', 'z', 'w', 'h', 'd'].some((k) => typeof p[k] !== 'number' || !Number.isFinite(p[k]))
    )
      throw Error('بيانات لوح غير صالحة.');
    ids.add(p.id);
  }
  const copy = structuredClone(state);
  copy.nextId = Math.max(
    copy.nextId,
    ...copy.panels.map((p) => Number(p.id.match(/^FP(\d+)$/)?.[1] || 0) + 1),
  );
  return copy;
}
export function createFreeContext(input) {
  const freeState = clone(input);
  function freeDerived(p) {
    const q = { ...p },
      a = freeState,
      t = a.T,
      b = a.B;
    if (p.anchor === 'sideL') {
      q.x = 0;
      q.y = 0;
      q.z = 0;
      q.w = t;
      q.h = a.H;
      q.d = a.D;
    }
    if (p.anchor === 'sideR') {
      q.x = a.W - t;
      q.y = 0;
      q.z = 0;
      q.w = t;
      q.h = a.H;
      q.d = a.D;
    }
    if (p.anchor === 'top') {
      q.x = t;
      q.y = a.H - t;
      q.z = 0;
      q.w = a.W - 2 * t;
      q.h = t;
      q.d = a.D;
    }
    if (p.anchor === 'bottom') {
      q.x = t;
      q.y = 0;
      q.z = 0;
      q.w = a.W - 2 * t;
      q.h = t;
      q.d = a.D;
    }
    if (p.anchor === 'back') {
      q.x = t;
      q.y = t;
      q.z = a.D - b;
      q.w = a.W - 2 * t;
      q.h = a.H - 2 * t;
      q.d = b;
    }
    if (p.fit === 'between' && p.role === 'horizontal') {
      q.x = freeState.T;
      q.w = freeState.W - 2 * freeState.T;
    }
    if (p.fit === 'full' && p.role === 'horizontal') {
      q.x = 0;
      q.w = freeState.W;
    }
    return q;
  }
  function freeDimensions(p) {
    let q = freeDerived(p);
    if (q.role === 'side') return [q.h, q.d, q.w];
    if (q.role === 'horizontal') return [q.w, q.d, q.h];
    return [q.h, q.w, q.d];
  }
  function freeCut(p) {
    let [L, W, T] = freeDimensions(p),
      e = p.edges || {};
    return [
      freeRound(L - freeState.E * (+!!e.top + +!!e.bottom)),
      freeRound(W - freeState.E * (+!!e.left + +!!e.right)),
      freeRound(T),
    ];
  }
  function freeValidate() {
    const a = freeState,
      problems = [],
      parts = a.panels;
    for (let k of ['W', 'H', 'D', 'T', 'B', 'E'])
      if (!Number.isFinite(a[k]) || a[k] < (k === 'E' ? 0 : 1))
        problems.push('قيمة غير صالحة: ' + k);
    if (
      a.W < 100 ||
      a.H < 100 ||
      a.D < 100 ||
      a.W > 4000 ||
      a.H > 3000 ||
      a.D > 1500 ||
      a.T < 6 ||
      a.T > 40 ||
      a.B < 3 ||
      a.B > 30 ||
      a.E > 3
    )
      problems.push('أبعاد الوحدة أو سمك الخشب خارج الحدود المسموحة');
    if (a.W <= 2 * a.T) problems.push('العرض لا يكفي للجوانب');
    let ids = new Set();
    for (let p of parts) {
      const q = freeDerived(p),
        v = [q.x, q.y, q.z, q.w, q.h, q.d];
      if (ids.has(p.id)) problems.push('كود قطعة متكرر: ' + p.id);
      ids.add(p.id);
      if (v.some((x) => !Number.isFinite(x)) || q.w <= 0 || q.h <= 0 || q.d <= 0)
        problems.push('أبعاد غير صحيحة: ' + p.name);
      const [L, W, T] = freeCut(p);
      if (Math.min(L, W, T) <= 0) problems.push('شريط الحرف أكبر من مقاس القطعة: ' + p.name);
      if (
        q.x < -0.01 ||
        q.y < -0.01 ||
        q.x + q.w > a.W + 0.01 ||
        q.y + q.h > a.H + 0.01 ||
        q.z + q.d > a.D + 0.01 ||
        q.z < -a.T - 0.01
      )
        problems.push('قطعة خارج الحدود الاسمية للوحدة: ' + p.name);
      if (p.role === 'side' && Math.abs(q.w - a.T) > 0.01 && p.material === 'body')
        problems.push('تحذير: سمك الجنب مختلف عن السمك العام: ' + p.name);
      if (p.role === 'horizontal' && Math.abs(q.h - a.T) > 0.01 && p.material === 'body')
        problems.push('تحذير: سمك الرف مختلف عن السمك العام: ' + p.name);
      if (p.role === 'vertical' && p.material === 'back' && Math.abs(q.d - a.B) > 0.01)
        problems.push('تحذير: سمك الظهر مختلف عن الإعداد العام: ' + p.name);
    }
    return [...new Set(problems)];
  }
  function freeCollisionWarnings() {
    const panels = freeState.panels.map(freeDerived),
      warnings = [];
    for (let i = 0; i < panels.length; i++)
      for (let j = i + 1; j < panels.length; j++) {
        const a = panels[i],
          b = panels[j];
        if (
          ['x', 'y', 'z'].every(
            (axis, k) =>
              Math.min(a[axis] + a[['w', 'h', 'd'][k]], b[axis] + b[['w', 'h', 'd'][k]]) -
                Math.max(a[axis], b[axis]) >
              0.01,
          )
        )
          warnings.push(
            `تداخل فعلي بين ${a.name} (${a.id}) و${b.name} (${b.id})؛ عدّل الأبعاد أو الموضع قبل التصنيع`,
          );
      }
    return warnings;
  }
  return { freeDerived, freeDimensions, freeCut, freeValidate, freeCollisionWarnings };
}
export function calculateFreeDesign(input) {
  const c = createFreeContext(input);
  return {
    parts: input.panels.map(c.freeDerived),
    issues: c.freeValidate(),
    collisions: c.freeCollisionWarnings(),
    cuts: input.panels.map((p) => ({ id: p.id, final: c.freeDimensions(p), cut: c.freeCut(p) })),
  };
}
