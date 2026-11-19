import { fittingTypes, fittingOf, newFitting, validateFitting } from '../domain/fittings.js';
import { fittingIssues } from '../engine/fitting-space.js';
import { workspaceDimensions } from '../engine/workspace.js';
/** Same controls in the room inspector and the unit designer. All commits use caller transactions. */
export function mountFittingControls(host, { read, commit, parts = () => [] }) {
  const panel = document.createElement('details');
  panel.className = 'card fitting-controls';
  panel.innerHTML =
    '<summary>تجهيز الوحدة والركنة</summary><button data-enable>إضافة تجهيز</button><div data-form hidden><label>التجهيز<select data-type><option value="">بدون تجهيز</option></select></label><div class="two" data-fields></div><label><input type="checkbox" data-faucet> إظهار الحنفية</label><details><summary>بيانات فتحة التركيب — للمراجعة فقط</summary><label><input type="checkbox" data-cut> تسجيل فتحة بمواصفات فعلية</label><div data-cutfields class="two"></div><label>مرجع المورد أو القياس<input data-ref maxlength="160"></label><p>لا تُقص ألواح الجسم أو الرخامة تلقائيًا، ولا يعتمد مقاس الشكل الخارجي كمقاس فتحة.</p></details><button data-apply>اعتماد تجهيز الوحدة</button></div><div data-blind hidden><h4>الركنة العمياء</h4><label>الجزء المخفي<select data-side><option value="left">يسار</option><option value="right">يمين</option></select></label><label>عرض الجزء المخفي مم<input data-hidden type="number"></label><label>حشوة الركن مم<input data-filler type="number"></label><p data-access></p><button data-blindapply>اعتماد الركنة</button></div><p data-review></p><p data-error role="alert"></p>';
  host.append(panel);
  const q = (s) => panel.querySelector(s);
  let expanded = false;
  for (const [id, label] of fittingTypes) q('[data-type]').add(new Option(label, id));
  for (const [key, name] of Object.entries({
    W: 'عرض التجهيز',
    D: 'عمق التجهيز',
    H: 'ارتفاع/عمق جسم التجهيز',
    x: 'إزاحة أفقية X',
    z: 'ارتداد عن مقدمة الجسم Z',
    y: 'منسوب التركيب من أسفل الجسم Y',
  })) {
    const l = document.createElement('label');
    l.textContent = name + ' مم';
    const e = document.createElement('input');
    e.type = 'number';
    e.dataset.fittingField = key;
    l.append(e);
    q('[data-fields]').append(l);
  }
  for (const k of ['W', 'D', 'x', 'z']) {
    const l = document.createElement('label');
    l.textContent =
      { W: 'عرض الفتحة', D: 'عمق الفتحة', x: 'موضع X من الجسم', z: 'موضع Z من الجسم' }[k] + ' مم';
    const e = document.createElement('input');
    e.type = 'number';
    e.dataset.cutField = k;
    l.append(e);
    q('[data-cutfields]').append(l);
  }
  const act = (fn) => {
    try {
      q('[data-error]').textContent = '';
      fn();
    } catch (e) {
      q('[data-error]').textContent = e.message;
    }
  };
  const dims = (d) => workspaceDimensions(d),
    model = (d) => d.model || d.state?.sourceDocument?.model,
    state = (d) => d.state || d.model;
  function fill(f) {
    q('[data-type]').value = f?.type || '';
    for (const e of panel.querySelectorAll('[data-fitting-field]'))
      e.value = f?.[e.dataset.fittingField] ?? '';
    q('[data-faucet]').checked = !!f?.faucet;
    q('[data-faucet]').parentElement.hidden = !f?.type.startsWith('sink');
    q('[data-cut]').checked = !!f?.cutout;
    for (const e of panel.querySelectorAll('[data-cut-field]'))
      e.value = f?.cutout?.[e.dataset.cutField] ?? '';
    q('[data-ref]').value = f?.cutout?.reference || '';
  }
  function sync() {
    const d = read();
    panel.hidden = !d;
    if (!d) return;
    const m = model(d),
      f = fittingOf(state(d)),
      eligible = ['sink', 'hood'].includes(d.template || d.state?.sourceDocument?.template);
    q('[data-form]').hidden = !(eligible || f || expanded);
    q('[data-enable]').hidden = eligible || !!f || expanded;
    fill(f);
    const c = m?.blindCorner;
    q('[data-blind]').hidden = !c;
    if (c) {
      q('[data-side]').value = c.side;
      q('[data-hidden]').value = c.hidden;
      q('[data-filler]').value = c.filler;
      q('[data-access]').textContent =
        'عرض الضلفة الصافي ' +
        (dims(d).W - c.hidden - c.filler - 2 * m.G) +
        ' مم؛ الداخل متصل دون قاطع. راجع خلوص فتح الضلفة والوحدة المتعامدة.';
    }
    q('[data-review]').textContent = f
      ? fittingIssues({ ...state(d), ...dims(d) }, parts()).join(' | ')
      : 'التجهيز اختياري؛ لا يدخل قطعيات الخشب. ارجع لتعليمات تركيب الجهاز الفعلي.';
  }
  q('[data-enable]').onclick = () => {
    expanded = true;
    sync();
  };
  q('[data-type]').onchange = () =>
    act(() => {
      const d = read(),
        type = q('[data-type]').value;
      fill(type ? newFitting(type, { ...state(d), ...dims(d) }) : null);
    });
  q('[data-apply]').onclick = () =>
    act(() => {
      const type = q('[data-type]').value;
      let f = null;
      if (type) {
        f = {
          version: 1,
          type,
          faucet: q('[data-faucet]').checked,
          ...Object.fromEntries(
            [...panel.querySelectorAll('[data-fitting-field]')].map((e) => [
              e.dataset.fittingField,
              Number(e.value),
            ]),
          ),
        };
        if (q('[data-cut]').checked)
          f.cutout = {
            reference: q('[data-ref]').value.trim(),
            ...Object.fromEntries(
              [...panel.querySelectorAll('[data-cut-field]')].map((e) => [
                e.dataset.cutField,
                Number(e.value),
              ]),
            ),
          };
        validateFitting(f);
      }
      commit({ fitting: f });
    });
  q('[data-blindapply]').onclick = () =>
    act(() =>
      commit({
        blindCorner: {
          version: 1,
          side: q('[data-side]').value,
          hidden: Number(q('[data-hidden]').value),
          filler: Number(q('[data-filler]').value),
        },
      }),
    );
  return { sync, panel };
}
