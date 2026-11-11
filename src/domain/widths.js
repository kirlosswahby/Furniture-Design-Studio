import { approx, round } from './numbers.js';
export function changeBalancedWidths(current, index, newValue, total, min = 65) {
  if (!Number.isFinite(newValue) || newValue < min)
    throw Error('العرض يجب ألا يقل عن ' + min + ' مم.');
  const widths = [...current],
    n = widths.length;
  if (n === 1) {
    if (!approx(newValue, total))
      throw Error('هذه الفتحة وحدها؛ عرضها الصافي يجب أن يكون ' + round(total) + ' مم.');
    return [total];
  }
  const partner = index === n - 1 ? n - 2 : n - 1;
  const fixed = widths.reduce((s, v, i) => s + (i === index || i === partner ? 0 : v), 0);
  const remaining = round(total - fixed - newValue);
  if (remaining < min - 0.01)
    throw Error('العرض المطلوب كبير؛ لن يتبقى عرض كافٍ للفتحة ' + (partner + 1) + '.');
  widths[index] = newValue;
  widths[partner] = remaining;
  return widths;
}

export function fitWidths(widths, total, min = 65) {
  const n = widths.length;
  if (total < n * min - 0.05)
    throw Error('المساحة الجديدة لا تكفي لعرض الخلايا الداخلية (65 مم على الأقل لكل خلية).');
  if (n === 1) return [round(total)];
  const weights = widths.map((w) => Math.max(0.01, w - min));
  const sum = weights.reduce((a, b) => a + b, 0),
    remaining = total - n * min;
  const out = weights.map((w, i) => (i === n - 1 ? 0 : round(min + (remaining * w) / sum)));
  out[n - 1] = round(total - out.slice(0, -1).reduce((a, b) => a + b, 0));
  return out;
}
