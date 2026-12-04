import { appearanceOf, finishById } from '../domain/appearance.js';
import { paintMaterial, visualGroup } from './material-surface.js';
import { displayScene, displayPartMesh } from './free-scene.js';
export function createFreeRenderer(bindings) {
  const freeCanvas = bindings.canvas,
    freeCtx = freeCanvas.getContext('2d'),
    $ = bindings.element;
  const freeDerived = bindings.derive;
  let freeProjected = [];
  function freeDraw3d() {
    const {
      freeState,
      freeCamera,
      freeSelected,
      selectedIds = [],
      invalidIds = [],
      showNames = false,
      selectedSource = null,
      view = {},
      measurement = null,
    } = bindings.state();
    if ($('free').hidden) return;
    bindings.onView?.(view, freeSelected, freeState);
    const c = freeCanvas,
      rect = c.getBoundingClientRect();
    if (rect.width < 5) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = rect.width * dpr;
    c.height = rect.height * dpr;
    freeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    freeCtx.clearRect(0, 0, rect.width, rect.height);
    freeProjected = [];
    const appearance = appearanceOf(freeState);
    const a = freeState,
      cw = rect.width,
      ch = rect.height,
      scale = (Math.min(cw * 0.74, ch * 0.68) / Math.max(a.W, a.H, a.D)) * freeCamera.zoom,
      cy = Math.cos(freeCamera.yaw),
      sy = Math.sin(freeCamera.yaw),
      cp = Math.cos(freeCamera.pitch),
      sp = Math.sin(freeCamera.pitch);
    function project(x, y, z) {
      x -= a.W / 2;
      y -= a.H / 2;
      z -= a.D / 2;
      let xx = x * cy + z * sy,
        zz = -x * sy + z * cy,
        yy = y * cp - zz * sp;
      return { x: cw / 2 + xx * scale, y: ch / 2 - yy * scale, depth: y * sp + zz * cp };
    }
    let polys = [];
    for (let original of displayScene(a, freeDerived, view)) {
      const source = original;
      if (
        (view.hideFaces && (source.layoutKind === 'face' || source.meta?.role === 'face')) ||
        (view.hideBack && source.layoutKind === 'back')
      )
        continue;
      const { part: p, mesh } = displayPartMesh(source, freeState, view);
      let v = mesh.points.map((q) => project(...q));
      for (let [idx, ids] of mesh.faces.entries()) {
        let vs = ids.map((i) => v[i]),
          b = vs[1],
          cc = vs[2],
          aa = vs[0];
        if ((b.x - aa.x) * (cc.y - aa.y) - (b.y - aa.y) * (cc.x - aa.x) <= 0) continue;
        polys.push({
          vs,
          world: ids.map((i) => mesh.points[i]),
          local: ids.map((i) => mesh.localPoints[i].map((n, k) => n - [p.x, p.y, p.z][k])),
          depth: vs.reduce((s, z) => s + z.depth, 0) / 4,
          id: p.id,
          idx: mesh.faceSides?.[idx] ?? idx,
          plane: mesh.facePlanes?.[idx],
          p,
          edgeMask: mesh.edgeMasks?.[idx],
        });
      }
    }
    polys.sort((p, q) => q.depth - p.depth);
    const groups = new Map();
    for (const f of polys) {
      const key = f.plane ? f.id + ':' + f.plane : Symbol();
      const g = groups.get(key) || { ...f, tiles: [] };
      g.tiles.push(f);
      groups.set(key, g);
    }
    const surfaces = [...groups.values()]
      .map((g) => ({ ...g, depth: g.tiles.reduce((n, f) => n + f.depth, 0) / g.tiles.length }))
      .sort((a, b) => b.depth - a.depth);
    for (let f of surfaces) {
      let vs = f.vs;
      freeCtx.beginPath();
      for (const t of f.tiles) {
        freeCtx.moveTo(t.vs[0].x, t.vs[0].y);
        for (let i = 1; i < t.vs.length; i++) freeCtx.lineTo(t.vs[i].x, t.vs[i].y);
        freeCtx.closePath();
      }
      freeCtx.fillStyle =
        f.p.color ||
        (invalidIds.includes(f.id)
          ? '#f3a7a2'
          : a.finish && a.finish !== 'wood' && f.p.material !== 'back'
            ? { white: '#f0f3f6', gray: '#aab3bf', dark: '#725239' }[a.finish] || '#d5af7a'
            : f.p.material === 'back'
              ? '#9bafc1'
              : f.p.role === 'vertical'
                ? '#e8cfaa'
                : f.idx === 4
                  ? '#ecd5af'
                  : f.idx === 2 || f.idx === 3
                    ? '#b38b5d'
                    : '#d5af7a');
      freeCtx.save();
      if (view.ghost && ['sideL', 'sideR', 'top', 'bottom', 'back'].includes(f.p.layoutKind))
        freeCtx.globalAlpha = 0.18;
      const all = f.tiles.flatMap((t) => t.vs);
      paintMaterial(freeCtx, {
        appearance,
        part: f.p,
        index: f.idx,
        local: f.local,
        screen: vs,
        invalid: invalidIds.includes(f.id),
        bounds: {
          x: Math.min(...all.map((v) => v.x)),
          y: Math.min(...all.map((v) => v.y)),
          X: Math.max(...all.map((v) => v.x)),
          Y: Math.max(...all.map((v) => v.y)),
        },
      }) || freeCtx.fill();
      freeCtx.restore();
      const highlighted =
        selectedIds.includes(f.id) ||
        f.id === freeSelected ||
        (selectedSource && f.p.sourceId === selectedSource);
      freeCtx.strokeStyle = highlighted
        ? '#2563eb'
        : f.p.hardware
          ? '#526170'
          : finishById(f.p.woodRef?.finishId || appearance[visualGroup(f.p)]).kind === 'solid'
            ? '#8a8c89'
            : '#846a4c';
      freeCtx.lineWidth = highlighted ? 3 : 0.8;
      freeCtx.beginPath();
      for (const t of f.tiles) {
        const vs = t.vs;
        for (let k = 0; k < vs.length; k++)
          if (!t.edgeMask || t.edgeMask[k]) {
            freeCtx.moveTo(vs[k].x, vs[k].y);
            freeCtx.lineTo(vs[(k + 1) % vs.length].x, vs[(k + 1) % vs.length].y);
          }
      }
      freeCtx.stroke();
      freeProjected.push(...f.tiles);
    }
    if (showNames) {
      freeCtx.font = '11px Arial';
      freeCtx.textAlign = 'center';
      const seen = new Set();
      for (const f of [...polys].reverse()) {
        if (!f.p.wood || seen.has(f.id)) continue;
        seen.add(f.id);
        const c = project(f.p.x + f.p.w / 2, f.p.y + f.p.h / 2, f.p.z);
        freeCtx.fillStyle = '#143454';
        freeCtx.fillText(f.id, c.x, c.y);
      }
    }
    if (view.dimensions) {
      const segments = [
        [[0, 0, 0], [a.W, 0, 0], `W ${a.W} mm`],
        [[0, 0, 0], [0, a.H, 0], `H ${a.H} mm`],
        [[a.W, 0, 0], [a.W, 0, a.D], `D ${a.D} mm`],
      ];
      freeCtx.save();
      freeCtx.strokeStyle = '#147990';
      freeCtx.fillStyle = '#125e75';
      freeCtx.font = '12px Arial';
      for (const [u, v, label] of segments) {
        const p = project(...u),
          q = project(...v);
        freeCtx.beginPath();
        freeCtx.moveTo(p.x, p.y);
        freeCtx.lineTo(q.x, q.y);
        freeCtx.stroke();
        freeCtx.fillText(label, (p.x + q.x) / 2 + 8, (p.y + q.y) / 2 - 8);
      }
      freeCtx.restore();
    }
    if (measurement) {
      const [a, b] = measurement.points.map((p) => project(...p));
      freeCtx.save();
      freeCtx.strokeStyle = '#c02b8c';
      freeCtx.fillStyle = '#9f126d';
      freeCtx.lineWidth = 2;
      freeCtx.beginPath();
      freeCtx.moveTo(a.x, a.y);
      freeCtx.lineTo(b.x, b.y);
      freeCtx.stroke();
      for (const q of [a, b]) {
        freeCtx.beginPath();
        freeCtx.arc(q.x, q.y, 4, 0, Math.PI * 2);
        freeCtx.fill();
      }
      freeCtx.font = 'bold 13px Arial';
      freeCtx.fillText(
        measurement.distance.toFixed(2) + ' mm',
        (a.x + b.x) / 2,
        (a.y + b.y) / 2 - 8,
      );
      freeCtx.restore();
    }
    freeCtx.direction = 'ltr';
    freeCtx.fillStyle = '#30445c';
    freeCtx.font = '12px Arial';
    freeCtx.textAlign = 'center';
    freeCtx.fillText(`${a.W} × ${a.H} × ${a.D} mm`, cw / 2, ch - 15);
  }
  return {
    draw() {
      freeDraw3d();
      return freeProjected;
    },
  };
}
