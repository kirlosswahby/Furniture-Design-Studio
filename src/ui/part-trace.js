import { escapeHtml as esc } from '../rendering/html.js';
import { lengthText, dimensionsText } from '../rendering/manufacturing-units.js';
/** Captured cuts remain authoritative for old orders; opening the current design is explicit. */
export function mountPartTrace({
  projects,
  showOrder,
  openUnit,
  readFree,
  displayUnit = () => 'mm',
}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'partTraceDialog';
  document.body.append(dialog);
  function open(projectId, orderId, code) {
    const p = projects().find((p) => p.id === projectId),
      o = p?.orders.find((o) => o.id === orderId),
      row = o?.parts.find((p) => p.code === code);
    if (!row) throw Error('القطعة غير موجودة في هذا الأمر.');
    const captured = o.units.find((u) => u.code === row.unit),
      current = p.units.find((u) => u.code === row.unit),
      changed = !current || (current.revision || 1) !== (captured?.revision || 1);
    const places = (o.layouts || []).flatMap((sh) =>
      sh.placements.filter((q) => q.code === code).map((q) => ({ sheet: sh.id, ...q })),
    );
    dialog.innerHTML = `<h3>تتبع القطعة ${esc(row.code)}</h3><p>${esc(row.name)} · الوحدة ${esc(row.unit)} · الأمر ${esc(o.code)}</p><p>النهائي ${dimensionsText(row.finalL, row.finalW, row.T, displayUnit())} · الخام ${dimensionsText(row.L, row.W, row.T, displayUnit())}</p><p>${esc(row.material)} · عروق ${esc(row.grain)}</p><p id="partTraceRevision" class="${changed ? 'notice' : 'good'}">${changed ? 'التصميم الحالي تغيّر أو حُذف؛ المعروض هنا لقطة الأمر القديمة ولا تُستبدل تلقائيًا.' : 'مراجعة التصميم الحالي تطابق مراجعة الأمر.'}</p><p>${places.map((q) => `لوح ${q.sheet} · X ${lengthText(q.x, displayUnit())} · Y ${lengthText(q.y, displayUnit())} · ${q.rotated ? 'دوران90°' : 'دون دوران'}`).join('<br>') || 'لم توزع هذه القطعة على الألواح بعد.'}</p><button id="partTraceSheet" ${places.length ? '' : 'disabled'}>إظهار القطعة على الألواح</button><button id="partTraceDesign" ${current ? '' : 'disabled'}>فتح التصميم الحالي وتحديد القطعة</button><button id="partTraceClose">إغلاق</button>`;
    dialog.querySelector('#partTraceClose').onclick = () => dialog.close();
    dialog.querySelector('#partTraceSheet').onclick = () => {
      dialog.close();
      showOrder(p.id, o.id, row.code);
    };
    dialog.querySelector('#partTraceDesign').onclick = () => {
      dialog.close();
      openUnit(p.id, current.code, row.id);
    };
    dialog.showModal();
  }
  window.addEventListener('fds-track-part', (e) => {
    try {
      const { partId, identity } = e.detail;
      if (!partId) throw Error('حدد قطعة أولًا.');
      if (!identity) throw Error('احفظ الوحدة في مشروع وأصدر أمرًا لتتبع قطعة تصنيع.');
      const p = projects().find((p) => p.id === identity.projectId),
        found = p?.orders
          ?.slice()
          .reverse()
          .map((o) => ({
            o,
            row: o.parts.find(
              (r) => r.unit === identity.unitCode && (r.id === partId || 'TP_' + r.id === partId),
            ),
          }))
          .find((v) => v.row);
      if (!found) throw Error('لا يوجد أمر محفوظ لهذه القطعة.');
      open(p.id, found.o.id, found.row.code);
    } catch (e) {
      alert(e.message);
    }
  });
  return { open };
}
