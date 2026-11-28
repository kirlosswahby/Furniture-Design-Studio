import { meshGeometry } from './free-scene.js';
import { escapeHtml } from './html.js';
import { finishById } from '../domain/appearance.js';
const n = (v) => Number(v.toFixed(2));
export const partLabel = (p) => p.sourceCode || p.id;
export function elevation(parts, view = 'front', selected = null) {
  if (!parts.length) return '';
  const [u, v, du, dv] =
    view === 'side'
      ? ['z', 'y', 'd', 'h']
      : view === 'top'
        ? ['x', 'z', 'w', 'd']
        : ['x', 'y', 'w', 'h'];
  const minU = Math.min(...parts.map((p) => p[u])),
    minV = Math.min(...parts.map((p) => p[v])),
    maxU = Math.max(...parts.map((p) => p[u] + p[du])),
    maxV = Math.max(...parts.map((p) => p[v] + p[dv])),
    scale = Math.min(540 / (maxU - minU || 1), 335 / (maxV - minV || 1));
  let s =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 650 435" role="img" aria-label="مسقط بالأبعاد بالمليمتر"><rect width="650" height="435" fill="white"/>';
  for (const p of parts) {
    const x = 55 + (p[u] - minU) * scale,
      y = 365 - (p[v] - minV + p[dv]) * scale,
      w = p[du] * scale,
      h = p[dv] * scale,
      fill = finishById(p.woodRef?.finishId || 'solid-white')?.base || '#ddd';
    s +=
      '<g data-drawing-part="' +
      escapeHtml(p.id) +
      '"><rect x="' +
      n(x) +
      '" y="' +
      n(y) +
      '" width="' +
      n(w) +
      '" height="' +
      n(h) +
      '" fill="' +
      fill +
      '" fill-opacity="' +
      (p.meta?.role === 'face' ? '.18' : '.65') +
      '" stroke="' +
      (selected === p.id ? '#d12e27' : '#4a535b') +
      '" stroke-width="' +
      (selected === p.id ? 2.5 : 0.8) +
      '"/><title>' +
      escapeHtml(partLabel(p) + ' · ' + p.name + ' · ' + p[du] + ' × ' + p[dv] + ' مم') +
      '</title>';
    if (selected === p.id || (w > 25 && h > 16 && parts.length < 65))
      s +=
        '<text x="' +
        n(x + w / 2) +
        '" y="' +
        n(y + h / 2) +
        '" font-size="9" text-anchor="middle">' +
        escapeHtml(partLabel(p)) +
        '</text>';
    s += '</g>';
  }
  s +=
    '<path d="M55 390H' +
    n(55 + (maxU - minU) * scale) +
    ' M35 365V' +
    n(365 - (maxV - minV) * scale) +
    '" stroke="#24688a"/><text x="320" y="410" text-anchor="middle" font-size="13">' +
    n(maxU - minU) +
    ' مم</text><text x="25" y="24" font-size="13">' +
    n(maxV - minV) +
    ' مم</text></svg>';
  return s;
}
export function assemblyImage(parts, highlight) {
  if (!parts.length) return '';
  const meshes = parts.map((p) => ({ p, mesh: meshGeometry(p) })),
    points = meshes.flatMap((m) => m.mesh.points),
    xs = points.map((q) => q[0] + q[2] * 0.45),
    ys = points.map((q) => -q[1] - q[2] * 0.3),
    loX = Math.min(...xs),
    loY = Math.min(...ys),
    scale = Math.min(560 / (Math.max(...xs) - loX || 1), 350 / (Math.max(...ys) - loY || 1));
  const project = (q) => ({
    x: 35 + (q[0] + q[2] * 0.45 - loX) * scale,
    y: 30 + (-q[1] - q[2] * 0.3 - loY) * scale,
    depth: q[2] - 0.2 * q[1] + 0.1 * q[0],
  });
  const faces = [];
  for (const { p, mesh } of meshes) {
    const points = mesh.points.map(project);
    for (const indices of mesh.faces) {
      const vs = indices.map((i) => points[i]),
        [a, b, c] = vs;
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) <= 0) continue;
      faces.push({ p, vs, depth: vs.reduce((n, v) => n + v.depth, 0) / vs.length });
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  let out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 650 420">';
  for (const { p, vs } of faces) {
    const on = highlight.includes(p.id);
    out +=
      '<polygon points="' +
      vs.map((v) => n(v.x) + ',' + n(v.y)).join(' ') +
      '" fill="' +
      (on ? '#e1b876' : '#ddd') +
      '" fill-opacity="' +
      (on ? '.9' : '.13') +
      '" stroke="' +
      (on ? '#24465c' : '#aaa') +
      '" stroke-width="' +
      (on ? '1.2' : '.6') +
      '"><title>' +
      escapeHtml(p.name) +
      '</title></polygon>';
  }
  for (const p of parts.filter((p) => highlight.includes(p.id))) {
    const c = project([p.x + p.w / 2, p.y + p.h / 2, p.z]);
    out +=
      '<text x="' +
      n(c.x) +
      '" y="' +
      n(c.y) +
      '" font-size="11" text-anchor="middle" paint-order="stroke" stroke="white" stroke-width="2" fill="#183f5a">' +
      escapeHtml(partLabel(p)) +
      '</text>';
  }
  return out + '</svg>';
}
export function drillDiagram(part, dimensions, ops, grooves = []) {
  const [L, W] = dimensions,
    scale = Math.min(430 / L, 270 / W);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 345"><rect x="45" y="30" width="' +
    n(L * scale) +
    '" height="' +
    n(W * scale) +
    '" fill="#f5e1b8" stroke="#444"/>' +
    grooves
      .map(
        (g) =>
          '<rect x="' +
          n(45 + g.u * scale) +
          '" y="' +
          n(30 + g.v * scale) +
          '" width="' +
          n(g.L * scale) +
          '" height="' +
          n(g.W * scale) +
          '" fill="#2563eb" fill-opacity=".25" stroke="#2563eb"><title>' +
          escapeHtml('مفحار ' + g.sourceId + '؛ الوجه ' + g.face + '؛ عمق ' + g.depth + ' مم') +
          '</title></rect>',
      )
      .join('') +
    ops
      .map(
        (o) =>
          '<circle cx="' +
          n(45 + o.u * scale) +
          '" cy="' +
          n(30 + o.v * scale) +
          '" r="' +
          n((o.diameter * scale) / 2) +
          '" fill="none" stroke="' +
          (o.conflict ? '#ff0000' : o.side === 'back' ? '#a23e3e' : '#236cac') +
          '"><title>' +
          escapeHtml(o.id + ' · ' + o.note) +
          '</title></circle>',
      )
      .join('') +
    '<text x="45" y="325" font-size="12">L=' +
    n(L) +
    ' · W=' +
    n(W) +
    ' مم · نقطة الصفر أعلى يسار الرسم · U باتجاه L وV باتجاه W</text></svg>'
  );
}
