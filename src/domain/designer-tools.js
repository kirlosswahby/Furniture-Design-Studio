/** Optional opt-in features. Old documents never acquire new manufacturing assumptions on opening. */
export const hasDesignerFeatures = (d) => !!(d?.state?.designerTools || d?.designerTools);
export function designerTools(state) {
  state.designerTools ??= { version: 1, locks: [], innerDrawers: [], grainGroups: [] };
  return state.designerTools;
}
export function newDesignerId(state, prefix) {
  const t = designerTools(state),
    used = new Set([...t.innerDrawers, ...t.grainGroups].map((x) => x.id));
  let n = t.nextId || 1,
    id;
  do {
    id = prefix + n++;
  } while (used.has(id));
  t.nextId = n;
  return id;
}
export function validateDesignerTools(state) {
  const t = state.designerTools;
  if (!t) return;
  if (t.version !== 1) throw Error('إصدار أدوات التصميم غير مدعوم.');
  if (t.nextId !== undefined && (!Number.isSafeInteger(t.nextId) || t.nextId < 1))
    throw Error('تسلسل معرفات أدوات التصميم غير صالح.');
  for (const key of ['locks', 'innerDrawers', 'grainGroups'])
    if (!Array.isArray(t[key]) || t[key].length > 150)
      throw Error('بيانات أدوات التصميم غير صالحة.');
  const ids = new Set();
  for (const l of t.locks) {
    if (
      !l ||
      typeof l.id !== 'string' ||
      ids.has(l.id) ||
      !['W', 'H'].includes(l.axis) ||
      !Number.isFinite(l.value) ||
      l.value < 10 ||
      l.value > 10000 ||
      !l.bounds
    )
      throw Error('قفل مقاس غير صالح.');
    ids.add(l.id);
    for (const k of ['left', 'right', 'bottom', 'top'])
      if (typeof l.bounds[k] !== 'string' && !Number.isFinite(l.bounds[k]))
        throw Error('مرجع قفل غير صالح.');
  }
  ids.clear();
  for (const d of t.innerDrawers) {
    if (
      !d ||
      typeof d.id !== 'string' ||
      ids.has(d.id) ||
      typeof d.space !== 'string' ||
      !d.bounds ||
      !Number.isInteger(d.count) ||
      d.count < 1 ||
      d.count > 12
    )
      throw Error('تعريف الأدراج الداخلية غير صالح.');
    ids.add(d.id);
    for (const k of ['left', 'right', 'bottom', 'top'])
      if (typeof d.bounds[k] !== 'string' && !Number.isFinite(d.bounds[k]))
        throw Error('مرجع مساحة الأدراج الداخلية غير صالح.');
    for (const k of ['left', 'right', 'recess', 'slide', 'rear', 'topOffset', 'bottomOffset'])
      if (!Number.isFinite(d[k]) || d[k] < 0 || d[k] > 1000)
        throw Error('حدد خلوصات الأدراج الداخلية فعليًا: ' + k);
    if (typeof d.heights !== 'string') throw Error('ارتفاعات الأدراج الداخلية غير صالحة.');
  }
  ids.clear();
  const parts = new Set();
  for (const g of t.grainGroups) {
    if (
      !g ||
      typeof g.id !== 'string' ||
      ids.has(g.id) ||
      !['L', 'W'].includes(g.axis) ||
      !Array.isArray(g.parts) ||
      g.parts.length < 2 ||
      g.parts.length > 30
    )
      throw Error('مجموعة تتابع عروق غير صالحة.');
    ids.add(g.id);
    for (const id of g.parts) {
      if (typeof id !== 'string' || parts.has(id)) throw Error('قطعة مكررة في مجموعات العروق.');
      parts.add(id);
    }
  }
  if (t.installationType !== undefined) {
    if (
      !['filler', 'endPanel', 'sharedPlinth'].includes(t.installationType) ||
      state.sourceDocument ||
      state.bodyConfig ||
      state.layout?.boards.length !== 1 ||
      t.locks.length ||
      t.innerDrawers.length ||
      t.grainGroups.length
    )
      throw Error('نوع أو هيكل قطعة تركيب غير صالح.');
    const p = state.layout.boards[0];
    if (
      !p.woodRef ||
      p.x !== 0 ||
      p.y !== 0 ||
      p.z !== 0 ||
      Math.abs(p.w - state.W) > 1e-5 ||
      Math.abs(p.h - state.H) > 1e-5 ||
      Math.abs(p.d - state.D) > 1e-5 ||
      Math.abs((t.installationType === 'endPanel' ? p.w : p.d) - p.woodRef.T) > 1e-5
    )
      throw Error('أبعاد قطعة التركيب أو سمكها غير مطابق لخاماتها.');
  }
}
export const freeBackupVersion = (s) => (s.designerTools ? 15 : null);
export function featureProjectVersion(projects) {
  return projects.some(
    (p) =>
      p.units?.some((u) => hasDesignerFeatures(u.data)) ||
      p.orders?.some(
        (o) => o.parts?.some((p) => p.grainMatch) || o.units?.some((u) => u.designerVersion),
      ),
  )
    ? 11
    : null;
}
