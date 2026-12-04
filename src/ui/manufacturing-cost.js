import { manufacturingCost } from '../engine/manufacturing-cost.js';
import { escapeHtml as esc } from '../rendering/html.js';
export function mountManufacturingCost({ element: $, read, save, catalog }) {
  const panel = document.createElement('section');
  panel.className = 'card';
  panel.id = 'manufacturingCost';
  panel.hidden = true;
  $('factory').append(panel);
  const fees = {
    cutting: 'خدمة تقطيع',
    transport: 'نقل',
    installation: 'تركيب',
    waste: 'هالك إضافي تقديري',
  };
  function render() {
    const order = read();
    panel.hidden = !order;
    if (!order) return;
    let result;
    try {
      result = manufacturingCost(order);
    } catch (e) {
      panel.textContent = 'تعذر حساب تكلفة موثوقة: ' + e.message;
      return;
    }
    const bands = catalog().accessories.filter((a) => a.kind === 'edgeBand' && a.active);
    panel.innerHTML = `<h2>ملخص خامات الأمر وتكلفة التصنيع التقديرية</h2><p class="notice">${result.nestingReady ? 'عدد الألواح من التوزيع المفحوص.' : 'عدد الألواح لم يُحسب بعد؛ نفّذ توزيع القطع أولًا.'} الأسعار المعدلة تخص هذا الأمر فقط. تكلفة الألواح تشمل بواقي التوزيع؛ الهالك الإضافي مبلغ مستقل لا يُضاف تلقائيًا.</p><div class="table-scroll"><table><thead><tr><th>الكود</th><th>البند</th><th>الكمية</th><th>الوحدة</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody>${result.lines
      .map(
        (l, i) =>
          `<tr><td>${esc(l.code)}</td><td>${esc(l.name)}${
            l.band
              ? `<select data-cost-band="${i}" aria-label="خامة شريط الحرف"><option value="">اختيار خامة الشريط</option>${bands
                  .filter(
                    (b) =>
                      b.finishId === l.finishId &&
                      b.thicknessMm === l.edgeMm &&
                      b.widthMm >= l.boardT,
                  )
                  .map(
                    (b) =>
                      `<option value="${esc(b.code)}" ${order.costing?.bands?.[l.key]?.code === b.code ? 'selected' : ''}>${esc(b.code + ' · ' + b.name + ' · ' + b.widthMm + ' مم')}</option>`,
                  )
                  .join('')}</select>`
              : ''
          }</td><td>${l.quantity === null ? 'لم يُحسب' : l.unit === 'متر طولي' ? l.quantity.toFixed(5).replace(/0+$/, '').replace(/\.$/, '') : l.quantity.toFixed(0)}</td><td>${l.unit}</td><td><input type="number" min="0" step=".01" data-cost-price="${i}" ${l.pending ? 'disabled' : ''} aria-label="سعر ${esc(l.code)}" value="${l.price ?? ''}" placeholder="غير مسعّر"></td><td>${l.pending ? 'بعد التوزيع' : l.total === null ? 'غير مسعّر' : l.total.toFixed(2)}</td></tr>`,
      )
      .join('')}</tbody></table></div><div class="two">${Object.entries(fees)
      .map(
        ([key, label]) =>
          `<label>${label}<input type="number" min="0" step=".01" data-cost-fee="${key}" value="${order.costing?.extras?.[key] ?? 0}"></label>`,
      )
      .join(
        '',
      )}</div><p id="costTotal"><strong>${result.complete ? 'إجمالي تكلفة التصنيع التقديرية' : 'إجمالي البنود المسعّرة فقط — غير مكتمل'}: ${result.total.toFixed(2)}</strong>${result.missing ? ` · ${result.missing} بند غير مسعّر` : ''}</p>`;
    const update = (fn) => {
      try {
        const costing = structuredClone(
          order.costing || { version: 1, prices: {}, extras: {}, bands: {} },
        );
        fn(costing);
        manufacturingCost({ ...order, costing });
        save(order, costing);
        render();
      } catch (e) {
        alert(e.message);
        render();
      }
    };
    panel.querySelectorAll('[data-cost-price]').forEach(
      (el) =>
        (el.onchange = () =>
          update((c) => {
            c.prices[result.lines[+el.dataset.costPrice].key] =
              el.value === '' ? null : Number(el.value);
          })),
    );
    panel.querySelectorAll('[data-cost-fee]').forEach(
      (el) =>
        (el.onchange = () =>
          update((c) => {
            c.extras[el.dataset.costFee] = el.value === '' ? 0 : Number(el.value);
          })),
    );
    panel.querySelectorAll('[data-cost-band]').forEach(
      (el) =>
        (el.onchange = () =>
          update((c) => {
            const line = result.lines[+el.dataset.costBand];
            c.bands ??= {};
            if (el.value)
              c.bands[line.key] = structuredClone(bands.find((b) => b.code === el.value));
            else delete c.bands[line.key];
            delete c.prices[line.key];
          })),
    );
  }
  return { render };
}
