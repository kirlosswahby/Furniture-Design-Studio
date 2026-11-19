import { fittingOf, validateFitting } from '../domain/fittings.js';
/** Nominal service volumes. Cutout metadata is advisory, never a hidden panel modification. */
export function fittingVolumes(s) {
  const f = fittingOf(s);
  if (!f) return [];
  validateFitting(f);
  return [
    { x: f.x, y: f.type.startsWith('sink') ? f.y - f.H : f.y, z: f.z, w: f.W, h: f.H, d: f.D },
  ];
}
export function fittingIssues(s, parts) {
  const f = fittingOf(s);
  if (!f) return [];
  const issues = [];
  if (f.x < 0 || f.z < 0 || f.x + f.W > s.W + 0.01 || f.z + f.D > s.D + 0.01)
    issues.push('التجهيز يتجاوز عرض أو عمق الوحدة؛ راجع المقاس والموضع.');
  if (f.cutout && (f.cutout.x + f.cutout.W > s.W || f.cutout.z + f.cutout.D > s.D))
    issues.push('فتحة التركيب المسجلة تتجاوز حدود الجسم؛ راجع مرجعها وموضعها.');
  for (const b of fittingVolumes(s))
    for (const p of parts)
      if (
        ['x', 'y', 'z'].every(
          (k, i) =>
            Math.min(b[k] + b[['w', 'h', 'd'][i]], p[k] + p[['w', 'h', 'd'][i]]) -
              Math.max(b[k], p[k]) >
            0.1,
        )
      )
        issues.push('حيز التجهيز يتعارض مع ' + p.name + '؛ راجع الرف أو اللوح وفتحة التركيب.');
  if (!f.cutout) issues.push('لم تُحدد فتحة تركيب بمرجع؛ شكل التجهيز للعرض ولا يعتمد فتحة تصنيع.');
  else issues.push('فتحة التركيب مسجلة للمراجعة فقط؛ لم تُقص ألواح الجسم تلقائيًا.');
  return [...new Set(issues)];
}
