import { machiningGrooveIssues } from './groove-review.js';
import { calculateFreeDesign } from './free-designer.js';
import { machiningForPart, jointForPart } from './machining.js';
/** Review consumes the same resolved parts and dimensions as rendering/manufacturing. */
export function reviewDesign(state) {
  const issues = [];
  let r;
  try {
    r = calculateFreeDesign(state);
  } catch (e) {
    return {
      parts: state.panels || [],
      cuts: [],
      issues: [{ severity: 'error', message: e.message, partIds: [] }],
      machining: [],
      joints: [],
    };
  }
  for (const message of [...r.issues, ...r.collisions])
    issues.push({
      severity: 'error',
      message,
      partIds: r.parts
        .filter((p) => message.includes('(' + p.id + ')') || message.includes(p.name))
        .map((p) => p.id),
    });
  const machining = [],
    joints = [];
  for (const [i, p] of r.parts.entries()) {
    if (!p.excludeFromCut && !p.legRef && !p.woodRef)
      issues.push({ severity: 'error', message: 'خامة غير مسجلة: ' + p.name, partIds: [p.id] });
    try {
      for (const op of machiningForPart(state, p, r.cuts[i].final))
        machining.push({ ...op, partId: p.id });
      issues.push(
        ...machiningGrooveIssues(
          state,
          p,
          machining.filter((o) => o.partId === p.id),
          r.parts,
        ),
      );
      const j = jointForPart(state, p);
      if (j) joints.push({ ...j, partId: p.id });
    } catch (e) {
      issues.push({ severity: 'error', message: e.message, partIds: [p.id] });
    }
  }
  for (const [key, ref] of Object.entries(state.accessorySet || {}))
    if (
      key !== 'version' &&
      ref &&
      !ref.mounting &&
      ['bar', 'hinge', 'slide'].includes(ref.kind) &&
      r.parts.some(
        (p) =>
          p.meta?.role === 'face' &&
          (ref.kind === 'hinge'
            ? !p.meta.sliding && p.meta.drawer === undefined
            : ref.kind === 'slide'
              ? p.meta.drawer !== undefined
              : (p.meta.hardware?.handle || 'bar') === 'bar'),
      )
    )
      issues.push({
        severity: 'warning',
        message:
          ref.code + ' · ' + ref.name + ': بند عام بلا مواصفات تركيب مفصلة؛ لا تخريم تلقائي منه.',
        partIds: [],
      });
  for (const c of state.layout?.cells ?? [])
    if (c.mode === 'sliding' && !c.slidingRef)
      issues.push({
        severity: 'warning',
        message: 'واجهة الجرار ' + c.id + ': حدد نظام المورد وراجع المقاسات والخلوصات قبل التصنيع.',
        partIds: r.parts.filter((p) => p.cellId === c.id).map((p) => p.id),
      });
  return { ...r, issues, machining, joints };
}
export function clearances(parts, p) {
  const out = {};
  for (const [axis, size, label] of [
    ['x', 'w', 'أفقي'],
    ['y', 'h', 'رأسي'],
    ['z', 'd', 'عمق'],
  ]) {
    const others = ['x', 'y', 'z'].filter((a) => a !== axis),
      sizes = { x: 'w', y: 'h', z: 'd' },
      near = parts.filter(
        (q) =>
          q.id !== p.id &&
          others.every(
            (a) => Math.min(p[a] + p[sizes[a]], q[a] + q[sizes[a]]) - Math.max(p[a], q[a]) > 0.01,
          ),
      );
    const before = near.filter((q) => q[axis] + q[size] <= p[axis] + 0.01),
      after = near.filter((q) => q[axis] >= p[axis] + p[size] - 0.01);
    out[label] = {
      before: before.length
        ? Math.max(0, p[axis] - Math.max(...before.map((q) => q[axis] + q[size])))
        : null,
      after: after.length
        ? Math.max(0, Math.min(...after.map((q) => q[axis])) - p[axis] - p[size])
        : null,
    };
  }
  return out;
}
export function assemblySteps(parts) {
  const groups = [
    ['مراجعة القطع والتخريم', 'راجع الأكواد والحواف والعمليات قبل التركيب.', () => false],
    [
      'الجوانب والقواعد',
      'ثبت وفق الوصلات المسجلة، وراجع اتجاه الألواح.',
      (p) =>
        ['side', 'bottom', 'leg', 'plinth'].includes(p.meta?.role) && p.meta?.role !== 'drawerbox',
    ],
    [
      'التقسيمات والظهر',
      'راجع ترتيب إدخال الظهر بالمجرى قبل إغلاق الجسم.',
      (p) =>
        ['back', 'divider', 'shelf'].includes(p.meta?.role) ||
        ['back', 'shelf', 'divider'].includes(p.layoutKind),
    ],
    [
      'الرأس وشرائح الربط',
      'أكمل الجسم بعد مراجعة التقسيمات والظهر.',
      (p) => ['top', 'rail'].includes(p.meta?.role),
    ],
    [
      'صناديق الأدراج',
      'راجع الوصلات والقاع والخلوصات والمجاري.',
      (p) => p.meta?.role === 'drawerbox',
    ],
    ['الضلف ووشوش الأدراج', 'راجع الفجوات واتجاه الفتح والمقابض.', (p) => p.meta?.role === 'face'],
  ];
  const seen = new Set();
  const steps = groups.map(([title, note, test], i) => {
    const members = i ? parts.filter((p) => !seen.has(p.id) && test(p)) : [];
    for (const p of members) seen.add(p.id);
    return { title, note, partIds: members.map((p) => p.id) };
  });
  const rest = parts.filter((p) => !seen.has(p.id));
  if (rest.length)
    steps.push({
      title: 'قطع إضافية',
      note: 'راجع ترتيب تركيبها مع نوع الوصلة.',
      partIds: rest.map((p) => p.id),
    });
  return steps;
}
