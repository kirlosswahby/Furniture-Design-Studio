import { kitchenDefaults, validateKitchen, kitchenElevation } from '../domain/kitchen.js';
export const readKitchen = (repo) =>
  validateKitchen(repo.readJson('furnitureStudioKitchenDefaultsV1', kitchenDefaults));
export function mountKitchenControls(host, repo) {
  const d = document.createElement('details');
  d.className = 'card';
  d.innerHTML =
    '<summary>افتراضيات قوالب المطبخ الأصلية</summary><p>تخص فتح القوالب الأصلية وإضافتها من جديد؛ لا تغير الوحدات المحفوظة أو الموجودة بالمشروع.</p><div class="two" data-fields></div><p data-result></p><button data-save>حفظ الافتراضيات</button><button data-reset>استعادة المجموعة المقترحة</button><p data-error role="alert"></p>';
  const fields = {
    baseH: 'ارتفاع الجسم السفلي',
    baseD: 'عمق الجسم السفلي',
    plinth: 'ارتفاع الوزرة',
    worktopT: 'سمك الرخامة',
    worktopD: 'عمق الرخامة',
    wallH: 'ارتفاع الجسم العلوي',
    wallD: 'عمق الجسم العلوي',
    gap: 'فراغ فوق الرخامة',
  };
  for (const [key, label] of Object.entries(fields)) {
    const l = document.createElement('label');
    l.textContent = label + ' مم';
    const input = document.createElement('input');
    input.type = 'number';
    input.dataset.kitchenField = key;
    l.append(input);
    d.querySelector('[data-fields]').append(l);
  }
  const show = () => {
    try {
      const v = readKitchen(repo);
      for (const e of d.querySelectorAll('input')) e.value = v[e.dataset.kitchenField];
      d.querySelector('[data-result]').textContent =
        'سطح الرخامة ' +
        (v.baseH + v.plinth + v.worktopT) +
        ' مم · أسفل العلوي ' +
        kitchenElevation(v) +
        ' مم. الرخامة إعداد منسوب؛ ليست لوح خشب مضافًا.';
    } catch (e) {
      d.querySelector('[data-error]').textContent = e.message;
    }
  };
  const save = (v) => {
    try {
      validateKitchen(v);
      repo.writeJson('furnitureStudioKitchenDefaultsV1', v);
      d.querySelector('[data-error]').textContent = '✓ تم الحفظ للإضافات الجديدة';
      window.dispatchEvent(new Event('fds-kitchen-defaults'));
    } catch (e) {
      d.querySelector('[data-error]').textContent = e.message;
    }
  };
  d.querySelector('[data-save]').onclick = () =>
    save(
      Object.fromEntries(
        [...d.querySelectorAll('input')].map((e) => [e.dataset.kitchenField, Number(e.value)]),
      ),
    );
  d.querySelector('[data-reset]').onclick = () => save({ ...kitchenDefaults });
  window.addEventListener('fds-kitchen-defaults', show);
  show();
  host.append(d);
  return d;
}
