import { rotateManualLayout } from '../engine/nesting-manual.js';
import { validateSheetPlan } from '../engine/nesting-contract.js';
import { planMetrics } from '../engine/nesting-packer.js';
import { nestingLabel } from '../rendering/nesting-label.js';
import { manufacturingPieceMarks } from '../rendering/manufacturing-marks.js';
import { cutSizeText } from '../rendering/manufacturing-units.js';

export function mountFactoryLayoutEdit({ read, commit, edges, displayUnit = () => 'mm' }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'factoryLayoutDialog';
  dialog.innerHTML =
    '<h2>خيارات القطعة على اللوح</h2><p id="layoutPieceName"></p><button id="layoutRotate">تدوير 90°</button> <button id="layoutEdges">شريط الحرف</button><p id="layoutEditStatus" role="status"></p><div id="layoutEditPreview" style="max-width:80vw;overflow:auto"></div><label><input id="layoutPin" type="checkbox" checked> تثبيت التوزيع اليدوي حتى أفك التثبيت صراحة</label><p>التدوير يغيّر الموضع على اللوح فقط. اتجاه الحواف ومقاس القص والتصميم ثابتة.</p><button id="layoutEditApply" disabled>اعتماد التدوير</button> <button id="layoutEditClose">إغلاق</button>';
  document.body.append(dialog);
  const $ = (id) => dialog.querySelector('#' + id);
  function open(code) {
    const original = structuredClone(read()),
      row = original?.parts.find((p) => p.code === code);
    if (!row) return;
    let pending = null;
    $('layoutPieceName').textContent =
      row.name + ' · ' + row.code + ' · مقاس القص: ' + cutSizeText(row.L, row.W, displayUnit());
    $('layoutEditStatus').textContent =
      row.facadeMatch || row.grainMatch
        ? 'القطعة ضمن مجموعة اتصال ثمرة؛ التدوير للمجموعة كاملة إذا سمحت العروق والمساحة والقصات.'
        : 'نحاول التدوير في مكان القطعة دون تحريك باقي القطع، ثم نثبت صحة تسلسل القصات.';
    $('layoutEditPreview').replaceChildren();
    $('layoutEditApply').disabled = true;
    $('layoutPin').checked = true;
    $('layoutEditClose').onclick = () => dialog.close();
    $('layoutEdges').onclick = () => {
      dialog.close();
      edges(code);
    };
    $('layoutRotate').onclick = () => {
      try {
        pending = rotateManualLayout(original, code);
        const sh = pending.layouts.find((s) => s.placements.some((p) => p.code === code)),
          scale = Math.min(700 / sh.L, 400 / sh.W),
          byCode = new Map(original.parts.map((p) => [p.code, p]));
        $('layoutEditPreview').innerHTML =
          `<svg width="${sh.L * scale}" height="${sh.W * scale}" viewBox="0 0 ${sh.L * scale} ${sh.W * scale}" style="background:#f7ead8">${sh.placements.map((p, i) => `<rect x="${p.x * scale}" y="${p.y * scale}" width="${p.L * scale}" height="${p.W * scale}" fill="${pending.codes.includes(p.code) ? '#f4bf69' : '#dab17f'}" stroke="#755333"/>${manufacturingPieceMarks(byCode.get(p.code), p, scale)}${nestingLabel(byCode.get(p.code), p, scale, 'manual' + i, displayUnit())}`).join('')}</svg>`;
        $('layoutEditStatus').textContent =
          `✓ التدوير صالح؛ ${pending.codes.length} قطعة، دون تغيير باقي المواضع. فُحصت العروق والسلاح والحدود وتسلسل القص.`;
        $('layoutEditApply').disabled = false;
      } catch (e) {
        pending = null;
        $('layoutEditApply').disabled = true;
        $('layoutEditPreview').replaceChildren();
        $('layoutEditStatus').textContent = e.message;
      }
    };
    $('layoutEditApply').onclick = () => {
      try {
        if (!pending) return;
        const next = structuredClone(original);
        next.layouts = pending.layouts;
        next.settings.manualLayoutLocked = $('layoutPin').checked;
        const audit = validateSheetPlan(next.layouts, next.parts, next.settings),
          m = planMetrics(next.layouts, next.settings);
        next.layoutSummary = {
          parts: audit.pieces,
          sheets: m.sheets,
          area: m.piecesArea,
          totalArea: m.area,
          reusableArea: m.reusableArea,
          cuts: m.cuts,
        };
        commit(original, next);
        dialog.close();
      } catch (e) {
        $('layoutEditStatus').textContent = e.message;
      }
    };
    dialog.showModal();
  }
  return { open };
}
