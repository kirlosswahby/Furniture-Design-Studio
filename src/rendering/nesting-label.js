import { escapeHtml as esc } from './html.js';
/** Sheet labels cannot spill into neighbouring cuts; dimensions remain manufacturing mm. */
export function nestingLabel(part, placement, scale, key) {
  const x = placement.x * scale,
    y = placement.y * scale,
    w = placement.L * scale,
    h = placement.W * scale;
  const id = 'nestLabel' + String(key).replace(/[^a-zA-Z0-9_-]/g, '');
  const code = String(placement.code),
    name = String(part?.name || '');
  const codeSize = Math.min(10, Math.max(3, ((w - 6) / Math.max(1, code.length)) * 1.6));
  const size = Math.min(7, Math.max(3, ((w - 6) / Math.max(1, Math.min(name.length, 28))) * 1.5));
  const limit = Math.max(1, Math.floor((w - 6) / (size * 0.65)));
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
  const title = esc(code + ' · ' + name),
    mid = x + w / 2,
    cy = y + h / 2;
  return `<defs><clipPath id="${id}" clipPathUnits="userSpaceOnUse"><rect x="${x + 1}" y="${y + 1}" width="${Math.max(0, w - 2)}" height="${Math.max(0, h - 2)}"/></clipPath></defs><g clip-path="url(#${id})" pointer-events="none"><title>${title}</title><text x="${mid}" y="${cy - (h >= 24 ? 5 : 0)}" font-size="${codeSize}" text-anchor="middle" fill="#422b16">${esc(code)}</text>${
    h >= 16
      ? lines
          .slice(0, h >= 28 ? 2 : 1)
          .map(
            (line, i) =>
              `<text x="${mid}" y="${cy + size + 2 + i * (size + 1)}" font-size="${size}" text-anchor="middle" direction="rtl" fill="#422b16">${esc(trim(line))}</text>`,
          )
          .join('')
      : ''
  }</g>`;
}
