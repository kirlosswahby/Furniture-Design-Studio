/** One-dimensional equality constraints on existing support planes, with explicit infeasibility. */
export function solveSupportLocks(positions, widths, equations, fixed) {
  const graph = new Map(Object.keys(positions).map((k) => [k, []]));
  for (const [a, b, d] of equations) {
    if (!graph.has(a) || !graph.has(b)) throw Error('مرجع قفل لم يعد موجودًا.');
    graph.get(a).push([b, d]);
    graph.get(b).push([a, -d]);
  }
  const out = { ...positions },
    seen = new Set();
  for (const root of graph.keys()) {
    if (seen.has(root) || !graph.get(root).length) continue;
    const relative = new Map([[root, 0]]),
      queue = [root];
    let origin = null;
    for (let i = 0; i < queue.length; i++) {
      const a = queue[i],
        v = relative.get(a);
      seen.add(a);
      if (Object.hasOwn(fixed, a)) {
        const candidate = fixed[a] - v;
        if (origin !== null && Math.abs(origin - candidate) > 1e-5)
          throw Error('المقاسات المثبتة لا تتسع داخل الأبعاد الجديدة؛ حرّر قفلًا أو زِد المقاس.');
        origin = candidate;
      }
      for (const [b, d] of graph.get(a)) {
        if (relative.has(b)) {
          if (Math.abs(relative.get(b) - v - d) > 1e-5) throw Error('أقفال المقاسات متعارضة.');
        } else {
          relative.set(b, v + d);
          queue.push(b);
        }
      }
    }
    if (origin === null)
      origin = queue.reduce((n, k) => n + positions[k] - relative.get(k), 0) / queue.length;
    for (const k of queue) out[k] = origin + relative.get(k);
  }
  if (Object.values(out).some((v) => !Number.isFinite(v))) throw Error('تعذر حل أقفال المقاسات.');
  return out;
}
export function lockMatchesArea(lock, area) {
  const keys = lock.axis === 'W' ? ['left', 'right'] : ['bottom', 'top'];
  return !!area?.bounds && keys.every((k) => lock.bounds[k] === area.bounds[k]);
}
