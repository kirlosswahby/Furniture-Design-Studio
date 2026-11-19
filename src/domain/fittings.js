export const fittingTypes = [
  ['sinkSingle', 'حوض مفرد وحنفية'],
  ['sinkDouble', 'حوض مزدوج وحنفية'],
  ['hoodBuilt', 'شفاط مدمج'],
  ['hoodUnder', 'شفاط أسفل الوحدة'],
];
export const fittingOf = (s) =>
  s.fitting || s.model?.fitting || s.sourceDocument?.model?.fitting || null;
export function validateFitting(f) {
  if (!f) return;
  if (
    f.version !== 1 ||
    !fittingTypes.some(([id]) => id === f.type) ||
    typeof f.faucet !== 'boolean'
  )
    throw Error('تجهيز الوحدة غير صالح.');
  for (const k of ['W', 'D', 'H', 'x', 'z', 'y'])
    if (
      !Number.isFinite(f[k]) ||
      Math.abs(f[k]) > 10000 ||
      (['W', 'D', 'H'].includes(k) && f[k] < 50)
    )
      throw Error('مقاس أو موضع تجهيز غير صالح.');
  if (f.cutout) {
    if (
      typeof f.cutout.reference !== 'string' ||
      !f.cutout.reference.trim() ||
      f.cutout.reference.length > 160
    )
      throw Error('أدخل مرجع فتحة التركيب.');
    for (const k of ['W', 'D', 'x', 'z'])
      if (
        !Number.isFinite(f.cutout[k]) ||
        f.cutout[k] < 0 ||
        f.cutout[k] > 10000 ||
        (['W', 'D'].includes(k) && f.cutout[k] < 1)
      )
        throw Error('مقاسات فتحة التركيب غير صالحة.');
    if (f.cutout.W > f.W || f.cutout.D > f.D) throw Error('فتحة التركيب أكبر من تجهيز الوحدة.');
  }
}
export function newFitting(type, s) {
  const sink = type.startsWith('sink'),
    W = Math.min(sink ? 600 : 500, s.W - 40),
    D = Math.min(sink ? 360 : 260, s.D - 40);
  return {
    version: 1,
    type,
    W,
    D,
    H: sink ? 180 : 100,
    x: (s.W - W) / 2,
    z: sink ? (s.D - D) / 2 : 0,
    y: sink
      ? s.H + (s.kitchenProfile?.worktopT || s.sourceDocument?.model.kitchenProfile?.worktopT || 30)
      : type === 'hoodUnder'
        ? -100
        : -20,
    faucet: sink,
  };
}
export function withFitting(s, f) {
  validateFitting(f);
  const n = structuredClone(s);
  if (n.model) {
    if (f) n.model.fitting = structuredClone(f);
    else delete n.model.fitting;
  } else {
    if (f) n.fitting = structuredClone(f);
    else delete n.fitting;
    if (n.sourceDocument) {
      if (f) n.sourceDocument.model.fitting = structuredClone(f);
      else delete n.sourceDocument.model.fitting;
    }
  }
  return n;
}
export const hasKitchenFeatures = (d) =>
  !!(fittingOf(d.state || d) || (d.state?.sourceDocument?.model || d.model)?.blindCorner);
