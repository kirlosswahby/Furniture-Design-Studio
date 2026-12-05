import { grainMatchGroups, validateGrainMatches } from './grain-match.js';
import { facadeGroups, validateFacadeMatches } from './facade-match.js';
import { validateMachining, validateJoint } from '../domain/machining.js';
import {
  validateWood,
  validateAccessory,
  stockIdentity,
  woodLabel,
} from '../domain/material-catalog.js';
export const EPS = 1e-5;
export function stockOptions(settings) {
  if (
    ['facadeMatch', 'manualLayoutLocked'].some(
      (k) => settings[k] !== undefined && typeof settings[k] !== 'boolean',
    ) ||
    (settings.workshopPolicy !== undefined && settings.workshopPolicy !== 2)
  )
    throw Error('إعدادات اتصال الثمرة أو التثبيت اليدوي غير صالحة.');
  if (
    !Number.isFinite(settings.kerf) ||
    settings.kerf < 0 ||
    !Number.isFinite(settings.trim) ||
    settings.trim < 0
  )
    throw Error('سلاح القطع أو التشذيب غير صالح.');
  if (settings.stock !== undefined && !Array.isArray(settings.stock))
    throw Error('جدول المخزون غير صالح.');
  const list = settings.stock?.length
    ? settings.stock
    : [
        {
          id: 'standard',
          L: settings.sheetL,
          W: settings.sheetW,
          grain: settings.sheetGrain || 'L',
        },
      ];
  const ids = new Set();
  return list.map((s, i) => {
    const id = String(s.id ?? 'stock' + i),
      L = Number(s.L),
      W = Number(s.W),
      quantity = s.quantity == null ? null : Number(s.quantity),
      cost = s.cost == null ? null : Number(s.cost),
      grain = s.grain || 'L';
    if (
      ids.has(id) ||
      !Number.isFinite(L) ||
      !Number.isFinite(W) ||
      L <= 2 * settings.trim ||
      W <= 2 * settings.trim ||
      (quantity !== null && (!Number.isInteger(quantity) || quantity < 0)) ||
      (cost !== null && (!Number.isFinite(cost) || cost < 0)) ||
      !['L', 'W', 'free'].includes(grain) ||
      (s.T != null && (!Number.isFinite(Number(s.T)) || Number(s.T) <= 0))
    )
      throw Error('مقاس أو مخزون لوح غير صالح: ' + id);
    if (settings.objective === 'cost' && (cost === null || cost < 0))
      throw Error('حدد سعرًا لكل مقاس عند اختيار هدف التكلفة.');
    ids.add(id);
    return { ...s, id, L, W, quantity, cost, grain };
  });
}
export function validateOrderCuts(rows) {
  grainMatchGroups(rows);
  facadeGroups(rows);
  const seen = new Set();
  for (const p of rows.filter((p) => p.cut)) {
    if (typeof p.code !== 'string' || !p.code || seen.has(p.code))
      throw Error('كود قطعة مكرر أو مفقود.');
    seen.add(p.code);
    if (
      ['allowRotation', 'rotationAllowed'].some(
        (k) => p[k] !== undefined && typeof p[k] !== 'boolean',
      )
    )
      throw Error('اختيار دوران غير صالح.');
    if (
      ![p.L, p.W, p.T].every((v) => Number.isFinite(Number(v)) && Number(v) > 0) ||
      typeof p.material !== 'string' ||
      !p.material ||
      !['L', 'W', 'free'].includes(p.grain)
    )
      throw Error('بيانات قطع غير صالحة: ' + p.code);
    if (p.machining !== undefined) {
      validateMachining(p.machining);
      for (const o of p.machining) {
        const e = p.edges || {},
          E = p.edgeMm || 0,
          u0 = e.top ? E : 0,
          v0 = e.left ? E : 0;
        if (
          !Number.isFinite(o.cutU) ||
          !Number.isFinite(o.cutV) ||
          Math.abs(o.u - o.cutU - u0) > 0.011 ||
          Math.abs(o.v - o.cutV - v0) > 0.011 ||
          o.cutU - o.diameter / 2 < -0.01 ||
          o.cutV - o.diameter / 2 < -0.01 ||
          o.cutU + o.diameter / 2 > p.L + 0.01 ||
          o.cutV + o.diameter / 2 > p.W + 0.01 ||
          o.depth > p.T + 0.01 ||
          o.datum !== 'finished-LW' ||
          o.cutDatum !== 'wood-before-edgebanding-LW'
        )
          throw Error('إحداثيات تخريم غير مطابقة للقطعة ' + p.code);
      }
    }
    if (p.joint) {
      validateJoint(p.joint);
      if (p.joint.accessoryRef) validateAccessory(p.joint.accessoryRef);
      if (!rows.some((q) => q.unit === p.unit && q.id === p.joint.partnerId && q.id !== p.id))
        throw Error('وصلة دون قطعة مقابلة في الأمر.');
    }
    if (p.quantity !== undefined && p.quantity !== 1)
      throw Error('كل صف يمثل قطعة واحدة بكود مستقل؛ فك الكمية المجمعة أولًا: ' + p.code);
    if (p.woodRef) {
      validateWood(p.woodRef);
      if (
        p.material !== woodLabel(p.woodRef) ||
        p.materialId !== p.woodRef.code ||
        p.stockGroup !== stockIdentity(p.woodRef) ||
        Math.abs(Number(p.T) - p.woodRef.T) > EPS
      )
        throw Error('كود أو سمك خامة القطعة غير مطابق: ' + p.code);
    }
    const e = p.edges || {},
      t = Number(p.edgeMm || 0);
    if (!Number.isFinite(t) || t < 0) throw Error('شريط حرف غير صالح.');
    if (
      Number.isFinite(Number(p.finalL)) &&
      Number.isFinite(Number(p.finalW)) &&
      (Math.abs(p.finalL - p.L - (+!!e.top + +!!e.bottom) * t) > 0.011 ||
        Math.abs(p.finalW - p.W - (+!!e.left + +!!e.right) * t) > 0.011)
    )
      throw Error('فرق غير متطابق بين القص والتشطيب: ' + p.code);
  }
  return seen.size;
}
export function groupKey(p) {
  return JSON.stringify([p.materialId || p.material, Number(p.T), p.stockGroup || '']);
}
export function allowedOrientations(p, settings, sheet = { grain: settings.sheetGrain || 'L' }) {
  const grain = sheet.grain || 'L';
  if (p.woodRef && p.woodRef.sheetGrain !== 'free' && grain === 'free') return [];
  let opts;
  if (p.grain === 'free' || grain === 'free')
    opts = [
      false,
      ...(!settings.grainLock && p.allowRotation !== false && p.rotationAllowed !== false
        ? [true]
        : []),
    ];
  else opts = [(p.grain === 'W') !== (grain === 'W')];
  return opts
    .filter((r) => !r || (p.allowRotation !== false && p.rotationAllowed !== false))
    .map((r) => ({ l: Number(r ? p.W : p.L), w: Number(r ? p.L : p.W), rotated: r }));
}
export function splitRect(r, axis, at, kerf) {
  if (!['V', 'H'].includes(axis) || !Number.isFinite(at)) throw Error('محور قص غير صالح.');
  const v = axis === 'V',
    size = v ? r.w : r.h,
    low = v ? r.x : r.y,
    d = at - low;
  if (d <= EPS || d >= size - EPS) throw Error('قص خارج المستطيل أو على حدّه.');
  const a = { ...r, [v ? 'w' : 'h']: d },
    remaining = size - d - kerf,
    b = remaining > EPS ? { ...r, [v ? 'x' : 'y']: at + kerf, [v ? 'w' : 'h']: remaining } : null;
  return [a, ...(b ? [b] : [])];
}
function same(a, b) {
  return ['x', 'y', 'w', 'h'].every(
    (k) => Number.isFinite(a[k]) && Number.isFinite(b[k]) && Math.abs(a[k] - b[k]) < EPS,
  );
}
export function replayCuts(sheet, settings) {
  let free = [
    {
      x: settings.trim,
      y: settings.trim,
      w: sheet.L - 2 * settings.trim,
      h: sheet.W - 2 * settings.trim,
    },
  ];
  if (!Array.isArray(sheet.cuts)) throw Error('تسلسل القصات مفقود.');
  for (const [i, c] of sheet.cuts.entries()) {
    if (
      ![c.x, c.y, c.at, c.length].every(Number.isFinite) ||
      (c.step !== undefined && c.step !== i + 1)
    )
      throw Error('ترقيم أو أبعاد قص غير صالحة.');
    const idx = free.findIndex(
      (r) =>
        Math.abs(r.x - c.x) < EPS &&
        Math.abs(r.y - c.y) < EPS &&
        Math.abs((c.axis === 'V' ? r.h : r.w) - c.length) < EPS,
    );
    if (idx < 0) throw Error('القص لا يمر عبر مستطيل متاح كامل.');
    const r = free.splice(idx, 1)[0];
    free.push(...splitRect(r, c.axis, c.at, settings.kerf));
  }
  const used = new Set();
  for (const p of sheet.placements) {
    const idx = free.findIndex((r) => same(r, { x: p.x, y: p.y, w: p.L, h: p.W }));
    if (idx < 0 || used.has(idx)) throw Error('القصات لا تعزل القطعة بمقاسها: ' + p.code);
    used.add(idx);
  }
  return free.filter((_, i) => !used.has(i));
}
export function validateCutTree(sheet, settings) {
  if (!sheet.tree) return;
  const { nodes, root } = sheet.tree;
  if (!Array.isArray(nodes) || nodes.length > 50000 || !Number.isInteger(root))
    throw Error('شجرة قص غير صالحة.');
  const seen = new Set(),
    stack = [root],
    cutSigs = [],
    leaves = [];
  if (
    !same(nodes[root] || {}, {
      x: settings.trim,
      y: settings.trim,
      w: sheet.L - 2 * settings.trim,
      h: sheet.W - 2 * settings.trim,
    })
  )
    throw Error('جذر شجرة القص غير مطابق.');
  while (stack.length) {
    const id = stack.pop(),
      n = nodes[id];
    if (seen.has(id) || !n || ![n.x, n.y, n.w, n.h].every(Number.isFinite) || n.w <= 0 || n.h <= 0)
      throw Error('دورة أو مستطيل غير صالح في شجرة القص.');
    seen.add(id);
    if (n.axis) {
      if (n.partCode) throw Error('قطعة تحتوي قصات داخلية.');
      const children = splitRect(n, n.axis, n.at, settings.kerf);
      if (!Array.isArray(n.children) || n.children.length !== children.length)
        throw Error('أبناء قص غير مطابقين.');
      n.children.forEach((child, i) => {
        if (!Number.isInteger(child) || !same(nodes[child] || {}, children[i]))
          throw Error('أبعاد أبناء القص غير صحيحة.');
        stack.push(child);
      });
      cutSigs.push([n.axis, n.at, n.x, n.y, n.axis === 'V' ? n.h : n.w].join(','));
    } else if (n.partCode) leaves.push({ code: n.partCode, x: n.x, y: n.y, L: n.w, W: n.h });
  }
  if (seen.size !== nodes.length || leaves.length !== sheet.placements.length)
    throw Error('فروع أو قطع مفقودة في شجرة القص.');
  const a = cutSigs.sort(),
    b = sheet.cuts.map((c) => [c.axis, c.at, c.x, c.y, c.length].join(',')).sort();
  if (JSON.stringify(a) !== JSON.stringify(b)) throw Error('الشجرة لا تطابق تسلسل القص.');
  for (const p of leaves)
    if (
      !sheet.placements.some(
        (q) =>
          q.code === p.code &&
          same({ x: q.x, y: q.y, w: q.L, h: q.W }, { x: p.x, y: p.y, w: p.L, h: p.W }),
      )
    )
      throw Error('أوراق الشجرة لا تطابق القطع.');
}
export function validateSheetPlan(layouts, rows, settings) {
  validateOrderCuts(rows);
  const stock = stockOptions(settings),
    wanted = rows.filter((p) => p.cut),
    map = new Map(wanted.map((p) => [p.code, p])),
    seen = new Set(),
    stockUse = new Map();
  for (const sh of layouts) {
    if (
      ![sh.L, sh.W, Number(sh.T)].every((v) => Number.isFinite(v) && v > 0) ||
      !Array.isArray(sh.placements) ||
      !sh.placements.length
    )
      throw Error('لوح فارغ أو غير صالح.');
    const product = stock.find(
      (s) =>
        (!sh.stockId || s.id === sh.stockId) &&
        Math.abs(s.L - sh.L) < EPS &&
        Math.abs(s.W - sh.W) < EPS &&
        (!sh.materialId || !settings.stock?.length || s.materialId === sh.materialId) &&
        (!s.materialId || s.materialId === sh.materialId) &&
        (!s.material ||
          (s.materialId && s.materialId === sh.materialId) ||
          s.material === sh.material) &&
        (!s.stockGroup || s.stockGroup === sh.stockGroup) &&
        (!s.T || Number(s.T) === Number(sh.T)),
    );
    if (!product) throw Error('لوح غير مطابق للمخزون.');
    const materialSpec = wanted.find((p) => p.materialId === sh.materialId)?.woodRef;
    if (materialSpec && materialSpec.sheetGrain !== 'free' && product.grain === 'free')
      throw Error('خامة بعروق لا يجوز قصها من لوح معرّف دون عروق.');
    if (sh.grain !== undefined && sh.grain !== product.grain)
      throw Error('اتجاه عروق اللوح لا يطابق المخزون.');
    stockUse.set(product.id, (stockUse.get(product.id) || 0) + 1);
    if (product.quantity !== null && stockUse.get(product.id) > product.quantity)
      throw Error('تجاوز مخزون الألواح.');
    for (let i = 0; i < sh.placements.length; i++) {
      const p = sh.placements[i],
        orig = map.get(p.code);
      if (!orig || seen.has(p.code)) throw Error('قطعة مكررة أو غير معروفة: ' + p.code);
      seen.add(p.code);
      if (
        (orig.materialId ? sh.materialId !== orig.materialId : sh.material !== orig.material) ||
        Number(sh.T) !== Number(orig.T) ||
        (sh.stockGroup || '') !== (orig.stockGroup || '')
      )
        throw Error('خلط خصائص ألواح غير متوافقة.');
      if (
        ![p.x, p.y, p.L, p.W].every(Number.isFinite) ||
        p.L <= 0 ||
        p.W <= 0 ||
        p.x < settings.trim - EPS ||
        p.y < settings.trim - EPS ||
        p.x + p.L > sh.L - settings.trim + EPS ||
        p.y + p.W > sh.W - settings.trim + EPS
      )
        throw Error('قطعة خارج اللوح.');
      if (
        !allowedOrientations(orig, settings, product).some(
          (o) => Math.abs(o.l - p.L) < EPS && Math.abs(o.w - p.W) < EPS && o.rotated === p.rotated,
        )
      )
        throw Error('عروق أو دوران غير صحيح.');
      for (const q of sh.placements.slice(0, i)) {
        const dx = Math.max(q.x - p.x - p.L, p.x - q.x - q.L),
          dy = Math.max(q.y - p.y - p.W, p.y - q.y - q.W);
        if (dx < settings.kerf - EPS && dy < settings.kerf - EPS)
          throw Error('تداخل أو سلاح قطع غير كافٍ.');
      }
    }
    replayCuts(sh, settings);
    validateCutTree(sh, settings);
  }
  if (seen.size !== wanted.length) throw Error('قطع مطلوبة مفقودة.');
  validateGrainMatches(layouts, rows, settings);
  validateFacadeMatches(layouts, rows);
  return {
    pieces: seen.size,
    sheets: layouts.length,
    cuts: layouts.reduce((n, s) => n + s.cuts.length, 0),
  };
}
