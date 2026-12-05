/** Presentation only. Every input remains canonical millimetres; never feed a
 * formatted string back into a design, a nesting plan or a machine export. */
export function unitLabel(unit = 'mm') {
  if (!['mm', 'cm'].includes(unit)) throw Error('وحدة عرض غير مدعومة.');
  return unit === 'cm' ? 'سم' : 'مم';
}
const numbers = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 8 });
export function lengthNumber(mm, unit = 'mm') {
  unitLabel(unit);
  if (mm === null || mm === undefined || !Number.isFinite(Number(mm))) return '—';
  const n = Number(mm) / (unit === 'cm' ? 10 : 1);
  const text = numbers.format(Math.abs(n) < 1e-9 ? 0 : n);
  return unit === 'cm' ? text.replace('.', ',') : text;
}
export const lengthText = (mm, unit = 'mm') => lengthNumber(mm, unit) + ' ' + unitLabel(unit);
export const cutSizeText = (L, W, unit = 'mm') =>
  lengthNumber(L, unit) + ' × ' + lengthNumber(W, unit) + ' ' + unitLabel(unit);
export const dimensionsText = (L, W, T, unit = 'mm') =>
  [L, W, T].map((v) => lengthNumber(v, unit)).join(' × ') + ' ' + unitLabel(unit);
