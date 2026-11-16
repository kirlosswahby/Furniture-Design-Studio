import { parseNums } from '../domain/numbers.js';
/** Net face height excludes perimeter and inter-front gaps; never subtract those twice. */
export function allocateDrawerHeights(raw, count, available, min = 0) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 12 ||
    !Number.isFinite(available) ||
    available <= 0
  )
    throw Error('المساحة أو عدد الأدراج غير صالح.');
  const values = Array.isArray(raw) ? [...raw] : parseNums(raw);
  if (values.length > count || values.some((v) => !Number.isFinite(v) || v < 0))
    throw Error('ارتفاعات الأدراج غير صالحة؛ استخدم تلقائي أو مقاسًا موجبًا لكل درج.');
  while (values.length < count) values.push(0);
  const fixed = values.reduce((n, v) => n + v, 0),
    automatic = values.filter((v) => v === 0).length,
    remaining = available - fixed;
  if (remaining < -0.05 || (!automatic && Math.abs(remaining) > 0.05))
    throw Error(
      'مجموع ارتفاعات واجهات الأدراج لا يطابق المتاح ' +
        available.toFixed(2) +
        ' مم؛ المتبقي ' +
        remaining.toFixed(2) +
        ' مم. اجعل أحد الأدراج تلقائيًا.',
    );
  const heights = values.map((v) => v || remaining / automatic);
  if (heights.some((v) => v <= min))
    throw Error(
      'الارتفاع المتبقي لا يكفي لصندوق الدرج والخلوصات؛ قلل المقاسات المحددة أو عدد الأدراج.',
    );
  return { heights, available, fixed, remaining, automatic };
}
