import { localGrooves, machiningGrooveIssues } from '../engine/groove-review.js';
import { reviewDesign, clearances, assemblySteps } from '../engine/workshop.js';
import {
  elevation,
  assemblyImage,
  drillDiagram,
  partLabel,
} from '../rendering/workshop-drawings.js';
import { escapeHtml as esc } from '../rendering/html.js';
import { setPartSettings } from '../engine/free-layout.js';
const f = (v) => Number(v.toFixed(2));
export function mountWorkshop({
  element: $,
  read,
  selected,
  select,
  propose,
  catalogStore,
  download,
}) {
  const open = document.createElement('button');
  open.id = 'workshopOpen';
  open.textContent = 'مراجعة ولوحات التنفيذ';
  $('freeSave').after(open);
  const dialog = document.createElement('dialog');
  dialog.id = 'workshopDialog';
  dialog.className = 'workshop-dialog';
  dialog.innerHTML =
    '<div class="row"><h2>لوحات التنفيذ ومراجعة التصنيع</h2><button id="workshopClose">إغلاق</button></div><div class="row"><button data-workshop-tab="review">مراجعة التصنيع</button><button data-workshop-tab="drawings">المساقط والأبعاد</button><button data-workshop-tab="assembly">دليل التجميع</button><button id="workshopPrint">طباعة اللوحات / حفظ PDF</button><button id="workshopExport">تصدير التخريم CSV</button></div><p id="workshopSummary"></p><div id="workshopContent"></div>';
  document.body.append(dialog);
  const piece = document.createElement('details');
  piece.id = 'pieceMachining';
  piece.innerHTML =
    '<summary>الوصلات والتخريم — القطعة المحددة</summary><p>U باتجاه طول اللوح L وV باتجاه عرضه W، من نقطة صفر اللوح النهائي الموضحة في الرسم. نعرض أيضًا إحداثيات الخشب قبل شريط الحرف في التصدير.</p><div class="two"><label>نوع الوصلة<select id="jointType"><option value="">بدون وصلة مسجلة</option><option value="screw">براغي</option><option value="dowel">خوابير</option><option value="cam">كامة</option><option value="custom">وصلة مخصصة</option></select></label><label>القطعة المقابلة<select id="jointPartner"></select></label><label>إكسسوار الوصلة<select id="jointAccessory"></select></label><label>الكمية<input id="jointQuantity" type="number" min="1" max="1000" value="1"></label></div><label>ملاحظة التركيب<input id="jointNote" maxlength="300"></label><p>لا نولد ثقوب وصلات من اسمها فقط؛ أدخل مواقع الثقوب من مخططك المعتمد.</p><div class="table-scroll"><table><thead><tr><th>U مم</th><th>V مم</th><th>القطر</th><th>العمق</th><th>الوجه</th><th></th></tr></thead><tbody id="manualHoleRows"></tbody></table></div><button id="manualHoleAdd">إضافة ثقب</button><button id="pieceMachiningApply">معاينة اعتماد الوصلة والتخريم</button><p id="machiningStatus" role="status"></p>';
  const grooveView = document.createElement('div');
  grooveView.id = 'pieceGrooveReview';
  piece.append(grooveView);
  $('freeInspector').closest('.card').append(piece);
  let data = null,
    tab = 'review',
    step = 0,
    counter = 0,
    refs = new Map();
  const safe = (fn) => {
    try {
      fn();
    } catch (e) {
      $('machiningStatus').textContent = e.message;
    }
  };
  function holeRow(
    o = {
      id: 'manual-' + ++counter,
      kind: 'drill',
      u: '',
      v: '',
      diameter: '',
      depth: '',
      side: 'back',
      note: '',
    },
  ) {
    const tr = document.createElement('tr');
    tr.dataset.holeId = o.id;
    tr.dataset.note = o.note;
    for (const key of ['u', 'v', 'diameter', 'depth', 'side']) {
      const td = document.createElement('td'),
        input = document.createElement(key === 'side' ? 'select' : 'input');
      input.dataset.hole = key;
      if (key === 'side') {
        input.add(new Option('الأول: جهة إحداثي السمك الأقل', 'front'));
        input.add(new Option('المقابل: جهة إحداثي السمك الأكبر', 'back'));
      } else {
        input.type = 'number';
        input.min = '0';
        input.step = '.1';
      }
      input.value = o[key];
      td.append(input);
      tr.append(td);
    }
    const td = document.createElement('td'),
      del = document.createElement('button');
    del.textContent = 'حذف';
    del.onclick = () => tr.remove();
    td.append(del);
    tr.append(td);
    $('manualHoleRows').append(tr);
  }
  $('manualHoleAdd').onclick = () => {
    if (selected()) holeRow();
  };
  $('pieceMachiningApply').onclick = () =>
    safe(() => {
      const s = read(),
        id = selected();
      if (!id) throw Error('اختر قطعة أولًا.');
      const machining = [...$('manualHoleRows').rows].map((tr) => ({
        id: tr.dataset.holeId,
        kind: 'drill',
        note: tr.dataset.note,
        ...Object.fromEntries(
          [...tr.querySelectorAll('[data-hole]')].map((el) => [
            el.dataset.hole,
            el.dataset.hole === 'side' ? el.value : el.value.trim() === '' ? NaN : Number(el.value),
          ]),
        ),
      }));
      const type = $('jointType').value,
        joint = type
          ? {
              type,
              partnerId: $('jointPartner').value,
              note: $('jointNote').value.trim(),
              quantity: Number($('jointQuantity').value),
              ...(refs.get($('jointAccessory').value)
                ? { accessoryRef: refs.get($('jointAccessory').value) }
                : {}),
            }
          : null;
      propose(setPartSettings(s, id, { machining, joint }), 'مراجعة الوصلة والثقوب قبل اعتمادها');
    });
  function partTable() {
    return (
      '<div class="table-scroll"><table><thead><tr><th>الكود</th><th>القطعة</th><th>X</th><th>Y</th><th>Z</th><th>نهائي L×W×T مم</th></tr></thead><tbody>' +
      data.parts
        .map(
          (p, i) =>
            '<tr><td>' +
            esc(partLabel(p)) +
            '</td><td><button data-review-part="' +
            esc(p.id) +
            '">' +
            esc(p.name) +
            '</button></td><td>' +
            f(p.x) +
            '</td><td>' +
            f(p.y) +
            '</td><td>' +
            f(p.z) +
            '</td><td dir="ltr">' +
            (data.cuts[i]?.final.map(f).join(' × ') || '—') +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>'
    );
  }
  function operationsTable() {
    return (
      '<div class="table-scroll"><table><tr><th>القطعة</th><th>الثقب</th><th>U / V نهائي</th><th>U / V قبل الحرف</th><th>قطر × عمق</th><th>الوجه</th><th>المرجع</th></tr>' +
      data.machining
        .map(
          (o) =>
            '<tr><td>' +
            esc(o.partId) +
            '</td><td>' +
            esc(o.id) +
            '</td><td>' +
            f(o.u) +
            ' / ' +
            f(o.v) +
            '</td><td>' +
            f(o.cutU) +
            ' / ' +
            f(o.cutV) +
            '</td><td>' +
            f(o.diameter) +
            ' × ' +
            f(o.depth) +
            '</td><td>' +
            esc(o.side) +
            '</td><td>' +
            esc(o.note) +
            '</td></tr>',
        )
        .join('') +
      '</table></div>'
    );
  }
  function draw() {
    if (!data) return;
    const errors = data.issues.filter((i) => i.severity === 'error').length;
    $('workshopSummary').textContent =
      errors +
      ' أخطاء · ' +
      (data.issues.length - errors) +
      ' ملاحظات · ' +
      data.parts.length +
      ' قطع · ' +
      data.machining.length +
      ' ثقوب محددة. الوحدات بالمليمتر؛ نقطة أصل الوحدة ثابتة، وقد تمتد الوزرة أسفلها.';
    let html = '';
    if (tab === 'review')
      html = data.issues.length
        ? data.issues
            .map(
              (i) =>
                '<div class="' +
                (i.severity === 'error' ? 'error' : 'notice') +
                '"><p>' +
                esc(i.message) +
                '</p>' +
                i.partIds
                  .map(
                    (id) =>
                      '<button data-review-part="' + esc(id) + '">تحديد ' + esc(id) + '</button>',
                  )
                  .join('') +
                '</div>',
            )
            .join('')
        : '<p class="good">لا توجد أخطاء حسابية مكتشفة في هذه المراجعة.</p>';
    if (tab === 'drawings') {
      html =
        '<div class="workshop-views">' +
        [
          ['front', 'أمامي'],
          ['side', 'جانبي'],
          ['top', 'علوي'],
        ]
          .map(
            ([v, title]) =>
              '<div><h3>' + title + '</h3>' + elevation(data.parts, v, selected()) + '</div>',
          )
          .join('') +
        '</div>' +
        partTable();
      const i = data.parts.findIndex((p) => p.id === selected());
      if (i >= 0) {
        const p = data.parts[i],
          dist = clearances(data.parts, p);
        html +=
          '<h3>القطعة المختارة: ' +
          esc(p.name) +
          '</h3><p>' +
          Object.entries(dist)
            .map(
              ([k, v]) =>
                k +
                ': قبل ' +
                (v.before === null ? '—' : f(v.before)) +
                ' / بعد ' +
                (v.after === null ? '—' : f(v.after)) +
                ' مم',
            )
            .join(' · ') +
          '</p>' +
          drillDiagram(
            p,
            data.cuts[i].final,
            data.machining.filter((o) => o.partId === p.id),
          );
      }
      html += operationsTable();
    }
    if (tab === 'assembly') {
      const steps = assemblySteps(data.parts);
      step = Math.min(step, steps.length - 1);
      const current = steps[step];
      html =
        '<p>تسلسل إرشادي يُراجع مع الوصلات وطريقة إدخال الظهر. لا يغيّر التصميم أو الكاميرا.</p><div class="row">' +
        steps
          .map(
            (s, i) =>
              '<button data-assembly-step="' +
              i +
              '" class="' +
              (i === step ? 'primary' : '') +
              '">' +
              (i + 1) +
              ' · ' +
              esc(s.title) +
              '</button>',
          )
          .join('') +
        '</div><h3>' +
        esc(current.title) +
        '</h3><p>' +
        esc(current.note) +
        '</p>' +
        assemblyImage(data.parts, current.partIds) +
        '<p>' +
        current.partIds
          .map((id) => {
            const p = data.parts.find((p) => p.id === id);
            return esc(partLabel(p) + ' · ' + p.name);
          })
          .join(' | ') +
        '</p><h3>الوصلات المسجلة</h3>' +
        data.joints
          .map(
            (j) =>
              '<p>' +
              esc(j.partId + ' ↔ ' + j.partnerId + ' · ' + j.type + ' · ' + j.note) +
              '</p>',
          )
          .join('');
    }
    $('workshopContent').innerHTML = html;
    for (const b of $('workshopContent').querySelectorAll('[data-review-part]'))
      b.onclick = () => {
        select(b.dataset.reviewPart);
        if (tab === 'review') {
          dialog.close();
          $('freeCanvas').scrollIntoView({ block: 'center' });
        } else draw();
      };
    for (const b of $('workshopContent').querySelectorAll('[data-assembly-step]'))
      b.onclick = () => {
        step = Number(b.dataset.assemblyStep);
        draw();
      };
  }
  for (const b of dialog.querySelectorAll('[data-workshop-tab]'))
    b.onclick = () => {
      tab = b.dataset.workshopTab;
      draw();
    };
  open.onclick = () => {
    data = reviewDesign(read());
    draw();
    dialog.showModal();
  };
  $('workshopClose').onclick = () => dialog.close();
  $('workshopPrint').onclick = () =>
    safe(() => {
      const s = read(),
        w = window.open('', '_blank');
      if (!w) throw Error('اسمح بنافذة الطباعة لهذه العملية.');
      const steps = assemblySteps(data.parts),
        html =
          '<h1>' +
          esc(s.name) +
          '</h1><p>' +
          esc($('workshopSummary').textContent) +
          '</p>' +
          data.issues.map((i) => '<p>' + esc(i.severity + ' · ' + i.message) + '</p>').join('') +
          [
            ['front', 'أمامي'],
            ['side', 'جانبي'],
            ['top', 'علوي'],
          ]
            .map(
              ([v, title]) =>
                '<section><h2>مسقط ' + title + '</h2>' + elevation(data.parts, v) + '</section>',
            )
            .join('') +
          partTable() +
          operationsTable() +
          steps
            .map(
              (st, i) =>
                '<section><h2>تجميع ' +
                (i + 1) +
                ' · ' +
                esc(st.title) +
                '</h2><p>' +
                esc(st.note) +
                '</p>' +
                assemblyImage(data.parts, st.partIds) +
                '</section>',
            )
            .join('');
      w.document.open();
      w.document.write(
        '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>لوحات التنفيذ</title><style>body{font:14px Arial;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:5px}svg{max-height:65vh;width:100%}button{border:0;background:none;font:inherit}section{break-before:page}h1,h2{text-align:center}</style><body>' +
          html +
          '</body></html>',
      );
      w.document.close();
      w.focus();
      w.print();
    });
  $('workshopExport').onclick = () =>
    safe(() => {
      if (data.issues.some((i) => i.severity === 'error'))
        throw Error('صحح أخطاء التصنيع قبل تصدير التخريم.');
      if (
        data.issues.some((i) => i.code === 'DRILL_GROOVE') &&
        !confirm(
          'توجد ثقوب تدخل في مفحار. تصدير للمراجعة فقط بعد مراجعة الوجه والمرجع؛ هل تريد المتابعة؟',
        )
      )
        return;
      const rows = [
        [
          'part',
          'operation',
          'final_U',
          'final_V',
          'cut_U',
          'cut_V',
          'diameter',
          'depth',
          'side',
          'reference',
        ],
        ...data.machining.map((o) => [
          o.partId,
          o.id,
          o.u,
          o.v,
          o.cutU,
          o.cutV,
          o.diameter,
          o.depth,
          o.side,
          o.note,
        ]),
      ];
      download(
        'furniture-machining.csv',
        '\ufeff' +
          rows
            .map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','))
            .join('\r\n'),
        'text/csv;charset=utf-8',
      );
    });
  return {
    update() {
      const s = read(),
        p = s.panels.find((p) => p.id === selected());
      piece.hidden = !p;
      if (!p) return;
      const settings = s.partSettings?.[p.id] || {},
        j = settings.joint || p.joint;
      $('jointType').value = j?.type || '';
      $('jointNote').value = j?.note || '';
      $('jointQuantity').value = j?.quantity || 1;
      $('jointPartner').replaceChildren(
        new Option('اختيار القطعة المقابلة', ''),
        ...s.panels
          .filter((q) => q.id !== p.id)
          .map((q) => new Option(partLabel(q) + ' · ' + q.name, q.id)),
      );
      $('jointPartner').value = j?.partnerId || '';
      refs = new Map(
        catalogStore
          .read()
          .accessories.filter((a) => a.kind === 'other' && a.active)
          .map((a) => [a.code, a]),
      );
      if (j?.accessoryRef) refs.set(j.accessoryRef.code, j.accessoryRef);
      $('jointAccessory').replaceChildren(
        new Option('بدون بند مسعّر', ''),
        ...[...refs.values()].map((r) => new Option(r.code + ' · ' + r.name, r.code)),
      );
      $('jointAccessory').value = j?.accessoryRef?.code || '';
      $('manualHoleRows').replaceChildren();
      for (const o of settings.machining || p.machining || []) holeRow(o);
      while (
        [...$('manualHoleRows').rows].some((r) => r.dataset.holeId === 'manual-' + (counter + 1))
      )
        counter++;
      const resolved = reviewDesign(s),
        idx = resolved.parts.findIndex((q) => q.id === p.id),
        actual = resolved.parts[idx];
      if (actual && resolved.cuts[idx]) {
        const ops = resolved.machining.filter((o) => o.partId === p.id),
          grooves = localGrooves(s, actual, resolved.parts),
          conflicts = machiningGrooveIssues(s, actual, ops, resolved.parts),
          ids = new Set(conflicts.map((i) => i.operationId));
        $('pieceGrooveReview').innerHTML =
          '<p>الوجهان ثابتان بالنسبة للقطعة، ولا يتغيران مع الكاميرا. ' +
          (grooves[0] ? 'محور السمك: ' + esc(grooves[0].normal.toUpperCase()) + '. ' : '') +
          'U باتجاه L وV باتجاه W. الأزرق مفحار، والأحمر ثقب يدخل فيه.</p>' +
          drillDiagram(
            actual,
            resolved.cuts[idx].final,
            ops.map((o) => ({ ...o, conflict: ids.has(o.id) })),
            grooves,
          ) +
          conflicts.map((i) => '<p class="error">' + esc(i.message) + '</p>').join('');
        $('machiningStatus').textContent = conflicts.length
          ? 'تنبيه عمليات: راجع التقاطع قبل تصدير التخريم؛ بيان قطعيات الخشب متاح.'
          : '';
      } else
        $('pieceGrooveReview').textContent =
          'تعذر حساب مخطط القطعة: ' + resolved.issues.map((i) => i.message).join(' | ');
      if (dialog.open) {
        data = reviewDesign(s);
        draw();
      }
    },
  };
}
