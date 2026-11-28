import { backStockReview, backSplitProposals } from '../engine/back-stock-review.js';
import { configureBody } from '../engine/free-layout.js';
import { selectPieceWood } from '../engine/material-binding.js';
import { escapeHtml as esc } from '../rendering/html.js';
const n = (v) => Number(v.toFixed(2));
export function mountBackStockReview({ element: $, read, preview, catalogStore }) {
  const card = document.createElement('details');
  card.id = 'backStockReview';
  card.innerHTML =
    '<summary>مراجعة مقاس الظهر واقتراح تقسيمه</summary><p>مراجعة مقابل مقاس اللوح في لقطة خامة كل قطعة، وليست حجز مخزون أو خطة توزيع كاملة. راجع الكمية ومقاسات المخزون النهائية في أمر التصنيع.</p><label>تشذيب كل حد للمراجعة مم<input id="backReviewTrim" type="number" min="0" max="1000" value="10"></label><p id="backReviewNotice"></p><button id="backReviewRun">فحص واقتراح تقسيم الظهر</button><div id="backReviewResult" role="status"></div>';
  $('freeBackApply').after(card);
  let proposals = [],
    snapshot = '',
    woods = [],
    lastState = '';
  const assertCurrent = () => {
    if (JSON.stringify(read()) !== snapshot)
      throw Error('تغيّر التصميم؛ أعد فحص الظهر قبل تطبيق الاقتراح.');
  };
  const safe = (fn) => {
    try {
      fn();
    } catch (e) {
      $('backReviewResult').textContent = e.message;
    }
  };
  $('backReviewTrim').onchange = () => {
    lastState = '';
    $('backReviewNotice').textContent = 'تغيّر التشذيب؛ اضغط الفحص لتحديث النتائج.';
  };
  $('backReviewRun').onclick = () =>
    safe(() => {
      const s = read(),
        trim = Number($('backReviewTrim').value),
        rows = backStockReview(s, trim);
      snapshot = JSON.stringify(s);
      proposals = backSplitProposals(s, trim);
      let html = rows.length
        ? rows
            .map(
              (p) =>
                `<p class="${p.fits === false ? 'error' : 'notice'}">${esc(p.id)}: نهائي ${p.final.map(n).join(' × ')}؛ خام ${p.raw.map(n).join(' × ')} مم. ${p.wood ? `لوح ${esc(p.wood.code)}: ${p.wood.sheetL} × ${p.wood.sheetW}؛ المتاح بعد التشذيب ${n(p.wood.sheetL - 2 * trim)} × ${n(p.wood.sheetW - 2 * trim)} مم — ${p.fits ? 'يدخل حسب العروق والدوران' : 'لا يدخل'}` : 'حدد خامة مسجلة أولًا.'}</p>`,
            )
            .join('')
        : 'لا يوجد ظهر مطلوب قصه.';
      html += proposals
        .map((p, i) => {
          const first = p.rows[0].part,
            last = p.rows.at(-1).part,
            w = last.x + last.w - first.x;
          const svg = `<svg viewBox="0 0 520 150" aria-label="معاينة تقسيم الظهر">${p.rows.map((r, j) => `<rect x="${10 + (480 * (r.part.x - first.x)) / w}" y="10" width="${(480 * r.part.w) / w}" height="100" fill="${j % 2 ? '#dfc49c' : '#eedbbb'}" stroke="#555"/><text x="${10 + (480 * (r.part.x - first.x + r.part.w / 2)) / w}" y="65" text-anchor="middle" font-size="12">${n(r.part.w)} مم</text>`).join('')}</svg>`;
          return `<div class="card embedded"><b>${p.count} أجزاء متساوية — اقتراح يحتاج مراجعة الوصلة</b>${svg}<p>${p.rows.map((r) => esc(r.id) + ': ' + r.raw.map(n).join(' × ')).join('؛ ')} مم</p>${p.seams.map((a) => `<p>وصلة عند X=${n(a.x)} مم: ${a.supports.length ? a.supports.map((b) => `${esc(b.id)}؛ امتداد الدعم ${n(b.height)} مم، تحميل يسار/يمين ${n(b.leftBearing)}/${n(b.rightBearing)} مم`).join('؛ ') : 'لا يوجد قاطع ملامس خلف الوصلة؛ يلزم قرار دعم وتثبيت.'}</p>`).join('')}<p>التقسيم الحالي تلاقي بدون تراكب أو زيادة وصلة. وجود قاطع لا يثبت كفاية التثبيت أو القوة؛ اعتمد طريقة الربط في الورشة. لن تُضاف شريحة أو عملية تثبيت تلقائيًا.</p><button data-back-proposal="${i}">معاينة تطبيق ${p.count} أجزاء</button></div>`;
        })
        .join('');
      if (rows.some((p) => p.fits === false) && !proposals.length)
        html +=
          '<p>لا يوجد اقتراح آمن من الإعداد الحالي حتى أربعة أجزاء. راجع تخصيصات ألواح الظهر أو مقاس اللوح أو هندسة الظهر يدويًا؛ لا ننقل تخريمًا أو شريطًا أو خامة مخصصة إلى أكواد جديدة بالتخمين.</p>';
      woods = catalogStore
        .read()
        .woods.filter(
          (w) =>
            w.active &&
            rows.length &&
            rows.every(
              (r) =>
                r.wood &&
                w.T === r.wood.T &&
                w.core === r.wood.core &&
                w.finishId === r.wood.finishId &&
                r.wood.sheetGrain === w.sheetGrain,
            ),
        );
      if (rows.length)
        html += `<label>بديل مسجل لنفس نوع ولون وسمك الظهر<select id="backReviewWood">${woods.map((w, i) => `<option value="${i}">${esc(w.code + ' · ' + w.name)} — ${w.sheetL} × ${w.sheetW}</option>`).join('')}</select></label><button id="backReviewWoodApply">معاينة خامة اللوح البديل</button>`;
      $('backReviewResult').innerHTML = html;
      for (const btn of card.querySelectorAll('[data-back-proposal]'))
        btn.onclick = () =>
          safe(() => {
            assertCurrent();
            if (Number($('backReviewTrim').value) !== trim)
              throw Error('تغيّر التشذيب؛ أعد الفحص.');
            const p = proposals[Number(btn.dataset.backProposal)];
            if (
              !confirm(
                'راجع المعاينة وطريقة دعم الوصلة. تطبيق تقسيم تلاقي بدون زيادة أو تراكب؛ هل تريد المتابعة إلى المعاينة؟',
              )
            )
              return;
            preview(
              configureBody(read(), { backSections: p.count }),
              'تقسيم الظهر — راجع الوصلة والقطعيات قبل التأكيد',
            );
          });
      const apply = $('backReviewWoodApply');
      if (apply)
        apply.onclick = () =>
          safe(() => {
            assertCurrent();
            if (Number($('backReviewTrim').value) !== trim)
              throw Error('تغيّر التشذيب؛ أعد الفحص.');
            const w = woods[Number($('backReviewWood').value)];
            if (!w) throw Error('لا يوجد بديل مناسب مسجل.');
            let next = read();
            for (const r of rows) next = selectPieceWood(next, r.id, w);
            const checked = backStockReview(next, trim);
            if (checked.some((p) => p.fits !== true))
              throw Error('المقاس البديل لا يستوعب الظهر مع التشذيب والعروق.');
            preview(next, 'تغيير صريح لخامة ألواح الظهر — راجع الكود ومقاس اللوح');
          });
    });
  return {
    update() {
      const current = JSON.stringify(read());
      if (current !== lastState) {
        lastState = current;
        try {
          const rows = backStockReview(read(), Number($('backReviewTrim').value)),
            bad = rows.filter((p) => p.fits === false);
          $('backReviewNotice').textContent = bad.length
            ? 'تنبيه: ' +
              bad.map((p) => p.id).join('، ') +
              ' أكبر من لوح خامته المسجل؛ افحص واقترح تقسيمه.'
            : rows.some((p) => p.fits === null)
              ? 'خامة الظهر غير محددة؛ تعذر التحقق من مقاس اللوح.'
              : 'مقاس الظهر يناسب لوح الخامة للمراجعة الحالية.';
          $('backReviewNotice').className = bad.length ? 'error' : 'notice';
          card.querySelector('summary').textContent =
            'مراجعة مقاس الظهر واقتراح تقسيمه' + (bad.length ? ' — تنبيه مقاس' : '');
        } catch (e) {
          $('backReviewNotice').textContent = e.message;
        }
      }
      if (snapshot && JSON.stringify(read()) !== snapshot) {
        $('backReviewResult').textContent = 'تغيّر التصميم؛ أعد فحص الظهر لتحديث الاقتراحات.';
        snapshot = '';
      }
    },
  };
}
