import { edgeAxes } from '../engine/free-edges.js';
import { lengthText, cutSizeText, dimensionsText } from './manufacturing-units.js';
/** Isolated fixed projection of the actual wooden part; no mutation of the design camera. */
export function drawPiece(svg, p, edges, onEdge, E = 0, unit = 'mm') {
  const ns = svg.namespaceURI,
    sizes = { x: p.w, y: p.h, z: p.d },
    axes = edgeAxes(p),
    thin = ['x', 'y', 'z'].find((a) => !axes.includes(a));
  const project = (q) => [q.x * 0.86 - q.z * 0.5, -q.y + q.x * 0.2 + q.z * 0.32];
  const verts = Array.from({ length: 8 }, (_, i) => ({
      x: i & 1 ? p.w : 0,
      y: i & 2 ? p.h : 0,
      z: i & 4 ? p.d : 0,
    })),
    raw = verts.map(project),
    min = [Math.min(...raw.map((v) => v[0])), Math.min(...raw.map((v) => v[1]))],
    max = [Math.max(...raw.map((v) => v[0])), Math.max(...raw.map((v) => v[1]))],
    scale = Math.min(340 / (max[0] - min[0] || 1), 220 / (max[1] - min[1] || 1));
  const pt = (q) => {
      const v = project(q);
      return [45 + (v[0] - min[0]) * scale, 35 + (v[1] - min[1]) * scale];
    },
    make = (tag, attrs) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      return e;
    };
  svg.setAttribute('viewBox', '0 0 440 350');
  svg.replaceChildren();
  for (const [face, color] of [
    [[0, 2, 6, 4], '#b58a55'],
    [[2, 3, 7, 6], '#eed9b4'],
    [[0, 1, 3, 2], '#d5af78'],
  ])
    svg.append(
      make('polygon', {
        points: face.map((i) => pt(verts[i]).join(',')).join(' '),
        fill: color,
        stroke: '#826744',
      }),
    );
  const labels = { x: ['يسار', 'يمين'], y: ['أسفل', 'أعلى'], z: ['ناحية الواجهة', 'ناحية الظهر'] };
  for (const [key, axis, positive] of [
    ['top', axes[0], false],
    ['bottom', axes[0], true],
    ['left', axes[1], false],
    ['right', axes[1], true],
  ]) {
    const along = axes.find((a) => a !== axis),
      a = { x: 0, y: 0, z: 0 },
      b = { x: 0, y: 0, z: 0 };
    a[thin] = b[thin] = thin === 'y' ? sizes[thin] : 0;
    a[axis] = b[axis] = positive ? sizes[axis] : 0;
    b[along] = sizes[along];
    const A = pt(a),
      B = pt(b),
      dx = B[0] - A[0],
      dy = B[1] - A[1],
      len = Math.hypot(dx, dy) || 1,
      nx = (-dy / len) * 8,
      ny = (dx / len) * 8;
    const group = make('g', {
      'data-edge': key,
      stroke: edges[key] ? '#16a34a' : '#94a3b8',
      tabindex: 0,
      role: 'button',
      'aria-label': `${labels[axis][+positive]} — ${lengthText(sizes[along], unit)}`,
      'aria-pressed': !!edges[key],
    });
    group.append(make('line', { x1: A[0], y1: A[1], x2: B[0], y2: B[1], 'stroke-width': 5 }));
    group.append(
      make('polygon', {
        points: [
          [A[0] + nx, A[1] + ny],
          [B[0] + nx, B[1] + ny],
          [B[0] - nx, B[1] - ny],
          [A[0] - nx, A[1] - ny],
        ]
          .map((v) => v.join(','))
          .join(' '),
        fill: 'transparent',
        stroke: 'transparent',
      }),
    );
    const t = make('title', {});
    t.textContent = `${labels[axis][+positive]} — ${lengthText(sizes[along], unit)}`;
    group.append(t);
    group.style.cursor = 'pointer';
    group.onclick = () => onEdge(key);
    group.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onEdge(key);
      }
    };
    svg.append(group);
    const center = pt({ x: p.w / 2, y: p.h / 2, z: p.d / 2 }),
      mx = (A[0] + B[0]) / 2,
      my = (A[1] + B[1]) / 2,
      vx = mx - center[0],
      vy = my - center[1],
      vl = Math.hypot(vx, vy) || 1;
    const label = make('text', {
      x: mx + (vx / vl) * 17,
      y: my + (vy / vl) * 17,
      'text-anchor': 'middle',
      'font-size': 9,
      fill: '#24364b',
      stroke: 'none',
    });
    label.textContent = `${labels[axis][+positive]} · ${lengthText(Math.round(sizes[along] * 100) / 100, unit)}`;
    label.style.pointerEvents = 'none';
    svg.append(label);
  }
  const L = sizes[axes[0]],
    W = sizes[axes[1]],
    T = sizes[thin],
    text = make('text', { x: 220, y: 285, 'text-anchor': 'middle', 'font-size': 12 });
  text.textContent = `النهائي: ${dimensionsText(L, W, T, unit)}`;
  svg.append(text);
  const cut = make('text', { x: 220, y: 306, 'text-anchor': 'middle', 'font-size': 12 });
  cut.textContent = `القص: ${cutSizeText(Math.round((L - E * (+!!edges.top + +!!edges.bottom)) * 100) / 100, Math.round((W - E * (+!!edges.left + +!!edges.right)) * 100) / 100, unit)}`;
  svg.append(cut);
  const hint = make('text', { x: 220, y: 330, 'text-anchor': 'middle', 'font-size': 10 });
  hint.textContent = 'أخضر = شريط · اضغط الحرف لمعرفة اتجاهه وتعديله';
  svg.append(hint);
}
