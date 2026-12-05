import { escapeHtml as esc } from './html.js';
import { cutSizeText, unitLabel } from './manufacturing-units.js';
/** Sheet labels cannot spill into neighbouring cuts; dimensions remain manufacturing mm. */
export function nestingLabel(part, placement, scale, key, unit = 'mm') {
  const x = placement.x * scale,
    y = placement.y * scale,
    w = placement.L * scale,
    h = placement.W * scale;
  const id = 'nestLabel' + String(key).replace(/[^a-zA-Z0-9_-]/g, '');
  const code = String(placement.code),
    name = String(part?.name || '');
  const rotate = w < 70 && h > w * 1.6,
    width = rotate ? h : w,
    height = rotate ? w : h,
    available = Math.max(1, width - 6),
    codeSize = Math.min(10, Math.max(2.5, (available / Math.max(1, code.length)) * 1.5)),
    size = Math.min(7, Math.max(3, (available / Math.max(1, Math.min(name.length, 28))) * 1.5)),
    dimensions = cutSizeText(placement.L, placement.W, unit),
    dimSize = Math.min(10, Math.max(2.5, (available / Math.max(1, dimensions.length)) * 1.65)),
    limit = Math.max(1, Math.floor(available / (size * 0.65)));
  const words = name.split(/\s+/),
    lines = [''];
  for (const word of words) {
    let i = lines.length - 1;
    if ((lines[i] + ' ' + word).trim().length <= limit) lines[i] = (lines[i] + ' ' + word).trim();
    else if (lines.length < 2) lines.push(word);
    else {
      lines[i] += ' ' + word;
    }
  }
  const trim = (t) => (t.length > limit ? t.slice(0, Math.max(0, limit - 1)) + '…' : t);
  const title = esc(code + ' · ' + name + ' · مقاس القص حسب اتجاه الرسم: ' + dimensions),
    mid = x + w / 2,
    cy = y + h / 2;
  const texts = [];
  if (height >= 15) texts.push({ text: code, size: codeSize });
  if (height >= 30)
    for (const line of lines.slice(0, height >= 42 ? 2 : 1))
      texts.push({ text: trim(line), size, rtl: true });
  texts.push({
    text: dimensions,
    size: Math.min(dimSize, Math.max(2, height - 3)),
    dimension: true,
  });
  const natural = texts.reduce((n, t) => n + t.size, 0) + (texts.length - 1) * 2,
    fit = Math.min(1, Math.max(0.1, height - 4) / natural),
    gap = 2 * fit;
  texts.forEach((t) => (t.size *= fit));
  const total = texts.reduce((n, t) => n + t.size, 0) + (texts.length - 1) * gap;
  let at = -total / 2;
  const content = texts
    .map((t) => {
      at += t.size / 2;
      const squeeze =
        t.text.length * t.size * 0.65 > available
          ? ` textLength="${available}" lengthAdjust="spacingAndGlyphs"`
          : '';
      const out = `<text x="0" y="${at}" font-size="${t.size}" text-anchor="middle" dominant-baseline="central" direction="${t.rtl ? 'rtl' : 'ltr'}" style="unicode-bidi:isolate" fill="#422b16"${squeeze}${t.dimension ? ` class="nest-cut-size" data-display-unit="${unit}" data-mm-l="${placement.L}" data-mm-w="${placement.W}" font-weight="700"` : ''}>${esc(t.text)}</text>`;
      at += t.size / 2 + gap;
      return out;
    })
    .join('');
  return `<defs><clipPath id="${id}" clipPathUnits="userSpaceOnUse"><rect x="${x + 1}" y="${y + 1}" width="${Math.max(0, w - 2)}" height="${Math.max(0, h - 2)}"/></clipPath></defs><g clip-path="url(#${id})" pointer-events="none" aria-label="${title}" data-size-unit="${unitLabel(unit)}"><title>${title}</title><g transform="translate(${mid} ${cy})${rotate ? ' rotate(-90)' : ''}">${content}</g></g>`;
}
