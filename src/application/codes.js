export function projectSerial(items) {
  let n = 1;
  while (items.some((p) => p.code === 'P' + String(n).padStart(3, '0'))) n++;
  return 'P' + String(n).padStart(3, '0');
}
export function unitSerial(units) {
  let n = 1;
  while (units.some((p) => p.code === 'U' + String(n).padStart(2, '0'))) n++;
  return 'U' + String(n).padStart(2, '0');
}
export function orderSerial(orders) {
  let n = 1;
  while (orders.some((o) => o.code === 'M' + String(n).padStart(3, '0'))) n++;
  return 'M' + String(n).padStart(3, '0');
}
