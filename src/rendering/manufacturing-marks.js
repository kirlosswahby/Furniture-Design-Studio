/** Cut L is SVG X, cut W is SVG Y. Edge top/bottom are the low/high L ends.
 * A rotated placement uses clockwise 90 degrees: X'=W-V, Y'=U.
 */
export function manufacturingPieceMarks(part, placement, scale) {
  if (!part) return '';
  const x = placement.x * scale,
    y = placement.y * scale,
    w = placement.L * scale,
    h = placement.W * scale;
  const rotated = !!placement.rotated,
    edges = part.edges || {};
  const bands = rotated
    ? { top: edges.top, right: edges.left, bottom: edges.bottom, left: edges.right }
    : { top: edges.left, right: edges.bottom, bottom: edges.right, left: edges.top };
  const line = (x1, y1, x2, y2, color, width, dash = '') =>
    `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${color}" stroke-width="${width}" pointer-events="none" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  let out = '',
    offset = Math.min(3, Math.max(1, Math.min(w, h) * 0.09));
  if (bands.top) out += line(x + 1, y + offset, x + w - 1, y + offset, '#159447', 2.5);
  if (bands.bottom) out += line(x + 1, y + h - offset, x + w - 1, y + h - offset, '#159447', 2.5);
  if (bands.left) out += line(x + offset, y + 1, x + offset, y + h - 1, '#159447', 2.5);
  if (bands.right) out += line(x + w - offset, y + 1, x + w - offset, y + h - 1, '#159447', 2.5);
  // Only render routed grooves when precise per-piece manufacturing geometry is available.
  // Each groove: {axis:'L'|'W',offset:mm, width:mm, face:'front'|'back'}.
  for (const g of part.grooves || []) {
    if (
      !Number.isFinite(g.offset) ||
      !Number.isFinite(g.width) ||
      g.width <= 0 ||
      !['L', 'W'].includes(g.axis)
    )
      continue;
    const horizontal = (g.axis === 'L') !== rotated;
    const pos = (rotated && g.axis === 'L' ? part.W - g.offset - g.width : g.offset) * scale,
      thick = Math.max(0.8, g.width * scale);
    if (horizontal && pos >= 0 && pos + thick <= h)
      out += `<rect x="${(x + 5).toFixed(2)}" y="${(y + pos).toFixed(2)}" width="${Math.max(0, w - 10).toFixed(2)}" height="${thick.toFixed(2)}" fill="#2563eb" fill-opacity=".22" stroke="#2563eb" stroke-dasharray="3 2"/>`;
    if (!horizontal && pos >= 0 && pos + thick <= w)
      out += `<rect x="${(x + pos).toFixed(2)}" y="${(y + 5).toFixed(2)}" width="${thick.toFixed(2)}" height="${Math.max(0, h - 10).toFixed(2)}" fill="#2563eb" fill-opacity=".22" stroke="#2563eb" stroke-dasharray="3 2"/>`;
  }
  return out;
}
