import { escapeHtml as esc } from './html.js';
import { manufacturingPieceMarks } from './manufacturing-marks.js';
import { nestingLabel } from './nesting-label.js';
import { lengthText, cutSizeText, unitLabel } from './manufacturing-units.js';
/** Paper orientation only: original stock, placements, grain and cut sequence stay untouched. */
export function sheetPrint(order, unit = 'mm') {
  const byCode = new Map(order.parts.map((p) => [p.code, p]));
  const css =
    '<style>@page{size:A4 portrait;margin:10mm}body{margin:0!important}.portrait-sheet{display:flex;flex-direction:column;box-sizing:border-box;width:190mm;height:273mm;break-after:page;break-inside:avoid;margin:0;padding:0}.portrait-sheet:last-child{break-after:auto}.portrait-sheet h2{flex:0 0 auto;font-size:13px;margin:0 0 4mm;text-align:center}.portrait-sheet svg{display:block;width:100%;height:0;min-height:0;flex:1;max-width:100%;overflow:hidden}</style>';
  return (
    css +
    order.layouts
      .map((sh, i) => {
        const turn = sh.L > sh.W,
          scale = 1,
          width = turn ? sh.W : sh.L,
          height = turn ? sh.L : sh.W;
        const shapes = sh.placements
          .map(
            (p) =>
              `<rect x="${p.x}" y="${p.y}" width="${p.L}" height="${p.W}" fill="#dfc49c" stroke="#755333" stroke-width="2"/>${manufacturingPieceMarks(byCode.get(p.code), p, scale)}`,
          )
          .join('');
        const labels = sh.placements
          .map((p, j) => {
            const q = turn ? { ...p, x: sh.W - p.y - p.W, y: p.x, L: p.W, W: p.L } : p;
            return nestingLabel(
              byCode.get(p.code),
              q,
              Math.min(650 / width, 900 / height),
              `paper${i}-${j}`,
              unit,
            );
          })
          .join('');
        // Labels use a pixel-sized viewBox layer so font sizes stay readable on portrait paper.
        const material =
          sh.materialId && !String(sh.material).includes(sh.materialId)
            ? sh.materialId + ' · ' + sh.material
            : sh.material;
        const labelScale = Math.min(650 / width, 900 / height);
        return `<section class="portrait-sheet"><h2>لوح ${esc(sh.id)} · ${esc(material)} · سمك ${lengthText(sh.T, unit)} · ${cutSizeText(sh.L, sh.W, unit)}<small style="display:block;font-size:10px;font-weight:normal">مقاسات القص داخل القطع: أفقي × رأسي حسب الرسم · الوحدة ${unitLabel(unit)}</small></h2><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width * labelScale} ${height * labelScale}" preserveAspectRatio="xMidYMid meet" aria-label="مخطط اللوح بالطول"><g transform="scale(${labelScale})"><rect width="${width}" height="${height}" fill="#fff4df" stroke="black" stroke-width="2"/><g ${turn ? `transform="translate(${sh.W} 0) rotate(90)"` : ''}>${shapes}</g></g>${labels}</svg></section>`;
      })
      .join('')
  );
}
