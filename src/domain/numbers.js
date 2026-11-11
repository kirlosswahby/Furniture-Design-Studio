// Millimetres and legacy tolerances are intentionally unchanged.
export const clone = (x) => JSON.parse(JSON.stringify(x));
export function parseNums(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return [];
  const vals = String(raw)
    .split(/[,،;؛]/)
    .map((s) => s.trim());
  if (vals.some((s) => s === '' || !Number.isFinite(Number(s))))
    throw Error('القيم المفصولة بفواصل يجب أن تكون أرقاماً صحيحة.');
  return vals.map(Number);
}

export function requirePositive(n, label) {
  if (!Number.isFinite(n) || n <= 0) throw Error(label + ' يجب أن يكون أكبر من صفر.');
}

export function approx(a, b) {
  return Math.abs(a - b) < 0.05;
}

export function round(n) {
  return Number(n.toFixed(2));
}
