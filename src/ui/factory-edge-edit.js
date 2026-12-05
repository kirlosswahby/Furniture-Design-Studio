import { drawPiece } from '../rendering/piece-preview.js';
import { factoryEdgeContext, prepareFactoryEdgeEdit } from '../application/factory-edge-edit.js';
import { createNestingJob } from '../platform/nesting-job.js';
import { validateSheetPlan } from '../engine/nesting-contract.js';
import { planMetrics } from '../engine/nesting-packer.js';
import { cutSizeText } from '../rendering/manufacturing-units.js';
export function mountFactoryEdgeEdit({
  project,
  readOrder,
  catalog,
  commit,
  trace,
  displayUnit = () => 'mm',
}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'factoryEdgeDialog';
  dialog.innerHTML =
    '<h2>شريط حواف القطعة — من التصنيع</h2><p id="factoryEdgeName"></p><svg id="factoryEdgePiece" style="width:min(750px,85vw)"></svg><p id="factoryEdgeStatus" role="status"></p><button id="factoryEdgeApply">اعتماد وإعادة التوزيع</button><button id="factoryEdgeCancel">إلغاء</button><button id="factoryEdgeTrace">تتبع القطعة</button>';
  document.body.append(dialog);
  const $ = (id) => dialog.querySelector('#' + id),
    job = createNestingJob();
  let busy = false;
  const close = () => {
    job.stop(false);
    busy = false;
    dialog.close();
  };
  $('factoryEdgeCancel').onclick = close;
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  function open(code) {
    try {
      const original = structuredClone(project()),
        order = readOrder(),
        ctx = factoryEdgeContext(original, order.id, code);
      let edges = { ...ctx.row.edges };
      $('factoryEdgeName').textContent = ctx.row.name + ' · ' + code + ' · الأخضر = شريط';
      $('factoryEdgeStatus').textContent =
        'المعاينة باتجاه القطعة الأصلي؛ دورانها على اللوح لا يبدّل هوية حوافها.';
      $('factoryEdgeApply').disabled = false;
      const draw = () =>
        drawPiece(
          $('factoryEdgePiece'),
          ctx.panel,
          edges,
          (key) => {
            if (busy) return;
            edges[key] = !edges[key];
            draw();
          },
          ctx.state.E,
          displayUnit(),
        );
      draw();
      $('factoryEdgeApply').onclick = () => {
        try {
          if (busy) return;
          if (['top', 'bottom', 'left', 'right'].every((k) => edges[k] === ctx.row.edges[k]))
            return close();
          const prepared = prepareFactoryEdgeEdit(original, order.id, code, edges, catalog());
          const unchanged =
            prepared.previous.L === prepared.next.L && prepared.previous.W === prepared.next.W;
          if (
            !confirm(
              `تعديل الشريط ${unchanged ? 'لا يغيّر مقاس القص' : 'سيغيّر مقاس القص من ' + cutSizeText(prepared.previous.L, prepared.previous.W, displayUnit()) + ' إلى ' + cutSizeText(prepared.next.L, prepared.next.W, displayUnit())}، مع ثبات المقاس النهائي حسب التصميم.\nسيُحدّث تصميم الوحدة داخل المشروع وتُنشأ مراجعة تصنيع جديدة مع بقاء الأمر السابق.\n${prepared.warnings.map((w) => w.message).join('\n')}\nموافق؟`,
            )
          )
            return;
          const finish = (layouts) => {
            if (!layouts) throw Error('لم نجد توزيعًا صحيحًا؛ لم يُحفظ أي تغيير.');
            const audit = validateSheetPlan(layouts, prepared.order.parts, prepared.order.settings);
            prepared.order.layouts = layouts;
            const m = planMetrics(layouts, prepared.order.settings);
            prepared.order.layoutSummary = {
              parts: audit.pieces,
              sheets: m.sheets,
              area: m.piecesArea,
              totalArea: m.area,
              reusableArea: m.reusableArea,
              cuts: m.cuts,
            };
            commit(original, prepared.project, prepared.order);
            close();
          };
          if (unchanged && order.layouts?.length) {
            let reusable = true;
            try {
              validateSheetPlan(order.layouts, prepared.order.parts, prepared.order.settings);
            } catch {
              reusable = false;
            }
            if (reusable) {
              finish(structuredClone(order.layouts));
              return;
            }
          }
          busy = true;
          $('factoryEdgeApply').disabled = true;
          $('factoryEdgeStatus').textContent =
            'جارٍ تحديث المقاسات وإعادة توزيع الألواح وفحص القص…';
          job.start(prepared.order.parts, prepared.order.settings, {
            stillCurrent: () =>
              readOrder()?.id === order.id &&
              JSON.stringify(project()) === JSON.stringify(original),
            progress: (d) => {
              $('factoryEdgeStatus').textContent =
                `أفضل توزيع حالي: ${d.metrics.sheets} ألواح؛ فحص ${d.attempts} حلول.`;
            },
            done: (layouts) => {
              try {
                finish(layouts);
              } catch (e) {
                busy = false;
                $('factoryEdgeApply').disabled = false;
                $('factoryEdgeStatus').textContent = e.message;
              }
            },
            error: (message) => {
              busy = false;
              $('factoryEdgeApply').disabled = false;
              $('factoryEdgeStatus').textContent = message + ' لم يُحفظ أي تغيير.';
            },
          });
        } catch (e) {
          $('factoryEdgeStatus').textContent = e.message;
        }
      };
      $('factoryEdgeTrace').onclick = () => {
        if (busy) return;
        close();
        trace(code);
      };
      dialog.showModal();
    } catch (e) {
      alert(e.message);
    }
  }
  return { open };
}
