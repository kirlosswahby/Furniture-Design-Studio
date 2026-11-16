import { hingeCount } from '../engine/accessories.js';
import { woodFor } from '../domain/material-catalog.js';
import { paintMaterial } from './material-surface.js';
import { escapeHtml } from './html.js';
import { round } from '../domain/numbers.js';
export function createCabinetRenderer(bindings) {
  const canvas = bindings.canvas,
    ctx = canvas.getContext('2d'),
    $ = bindings.element;
  let projected = [];
  function colors() {
    const { model } = bindings.state();
    return (
      {
        wood: ['#f0ddbe', '#b99465', '#d1ae7f'],
        white: ['#f9fafb', '#d5dce5', '#e6eaf0'],
        gray: ['#d9dce2', '#8f98a5', '#b4bdc8'],
        dark: ['#8d6747', '#4e3526', '#6b4a32'],
      }[model.finish] || ['#f0ddbe', '#b99465', '#d1ae7f']
    );
  }
  function isGhost(p) {
    return (
      p.kind === 'body' ||
      p.kind === 'divider' ||
      p.kind === 'plinth' ||
      p.kind === 'leg' ||
      p.kind === 'back'
    );
  }
  function render3d() {
    const {
      model,
      rotation,
      error,
      parts,
      showAccessories,
      openedIds,
      hiddenIds,
      hideFaces,
      hideBack,
      exploded,
      dimensions,
      ghostBody,
      selectedId,
      partConfig = {},
    } = bindings.state();
    let rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let cw = rect.width,
      ch = rect.height;
    ctx.clearRect(0, 0, cw, ch);
    projected = [];
    if (error) return;
    let max = Math.max(model.W, model.H, model.D),
      scale = (Math.min(cw * 0.68, ch * 0.72) / max) * rotation.zoom,
      cy = Math.cos(rotation.yaw),
      sy = Math.sin(rotation.yaw),
      cp = Math.cos(rotation.pitch),
      sp = Math.sin(rotation.pitch);
    function proj(x, y, z) {
      x -= model.W / 2;
      y -= model.H / 2;
      z -= model.D / 2;
      let xx = x * cy + z * sy,
        zz = -x * sy + z * cy,
        yy = y * cp - zz * sp,
        depth = y * sp + zz * cp;
      return { x: cw / 2 + xx * scale, y: ch / 2 - yy * scale, depth };
    }
    let pal = colors(),
      faces = [];
    const accessories = [];
    if (showAccessories) {
      for (let face of parts.filter((q) => q.kind === 'face')) {
        if (face.meta.drawer === undefined) {
          let count = hingeCount(face.h),
            side = face.meta.hinge === 'right' ? face.x + face.w - 14 : face.x + 5;
          for (let i = 0; i < count; i++) {
            let yy =
              face.y +
              Math.min(95, face.h * 0.2) +
              ((face.h - 2 * Math.min(95, face.h * 0.2)) * i) / Math.max(1, count - 1);
            accessories.push({
              id: 'acc_hinge_' + face.id + '_' + i,
              name: 'مفصلة — ' + face.name,
              x: side,
              y: yy - 17,
              z: Math.max(0, face.z + face.d),
              w: 9,
              h: 34,
              d: 17,
              kind: 'accessory',
              meta: { parent: face.id, accessory: 'hinge' },
            });
          }
        } else {
          let bx = parts.find((q) => q.id === face.meta.boxPrefix + 'SideL'),
            br = parts.find((q) => q.id === face.meta.boxPrefix + 'SideR');
          if (bx && br)
            for (let side of [bx, br])
              accessories.push({
                id: 'acc_slide_' + side.id,
                name: 'مجرى — ' + face.name,
                x: side.id.endsWith('SideL') ? side.x - 5 : side.x + side.w,
                y: side.y + Math.min(25, side.h * 0.3),
                z: side.z,
                w: 5,
                h: 12,
                d: side.d,
                kind: 'accessory',
                meta: { parent: face.id, accessory: 'slide' },
              });
        }
      }
    }
    function motionParent(p) {
      if (p.kind === 'face') return p;
      let face = parts.find(
        (q) => q.meta?.drawer !== undefined && p.id.startsWith(q.meta.boxPrefix),
      );
      return face || null;
    }
    function movedVertex(p, x, y, z) {
      let face = motionParent(p);
      if (!face || !openedIds.has(face.id)) return [x, y, z];
      if (face.meta.drawer !== undefined) return [x, y, z - Math.min(model.D * 0.58, 260)];
      let hingeX = face.meta.hinge === 'right' ? face.x + face.w : face.x;
      let a = ((face.meta.hinge === 'right' ? 1 : -1) * Math.PI) / 2,
        dx = x - hingeX,
        dz = z - (face.z + face.d / 2);
      return [
        hingeX + dx * Math.cos(a) - dz * Math.sin(a),
        y,
        face.z + face.d / 2 + dx * Math.sin(a) + dz * Math.cos(a),
      ];
    }
    for (let p of [...parts, ...accessories]) {
      if (
        hiddenIds.has(p.id) ||
        (hideFaces && p.kind === 'face') ||
        (hideBack && p.kind === 'back') ||
        (p.kind === 'accessory' && (hideFaces || hiddenIds.has(p.meta.parent)))
      )
        continue;
      let ex = exploded ? Math.sign(p.x + p.w / 2 - model.W / 2) * Math.min(65, model.W * 0.08) : 0,
        ey = exploded ? Math.sign(p.y + p.h / 2 - model.H / 2) * Math.min(65, model.H * 0.08) : 0,
        ez = exploded ? (p.kind === 'face' ? -65 : p.kind === 'back' ? 65 : 0) : 0;
      let x = p.x + ex,
        y = p.y + ey,
        z = p.z + ez,
        w = p.w,
        h = p.h,
        d = p.d;
      const local = [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + h, z],
        [x, y + h, z],
        [x, y, z + d],
        [x + w, y, z + d],
        [x + w, y + h, z + d],
        [x, y + h, z + d],
      ];
      const v = local.map((q) => proj(...movedVertex(p, ...q)));
      for (let [idx, ids] of [
        [0, [0, 3, 2, 1]],
        [1, [4, 5, 6, 7]],
        [2, [0, 4, 7, 3]],
        [3, [1, 2, 6, 5]],
        [4, [3, 7, 6, 2]],
        [5, [0, 1, 5, 4]],
      ]) {
        let vv = ids.map((i) => v[i]),
          a = vv[0],
          b = vv[1],
          c = vv[2],
          cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (cross <= 0) continue;
        faces.push({
          points: vv,
          local: ids.map((i) => local[i].map((n, k) => n - [x, y, z][k])),
          depth: vv.reduce((s, v) => s + v.depth, 0) / 4,
          p,
          index: idx,
        });
      }
    }
    faces.sort((a, b) => b.depth - a.depth);
    if (ghostBody)
      faces.sort((a, b) => Number(isGhost(a.p)) - Number(isGhost(b.p)) || b.depth - a.depth);
    for (let f of faces) {
      let { p, points, index } = f;
      ctx.save();
      if (ghostBody && isGhost(p)) ctx.globalAlpha = 0.1;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
      let col =
        p.kind === 'back'
          ? '#8fa8b7'
          : p.kind === 'face'
            ? pal[0]
            : p.kind === 'drawerbox'
              ? '#caa77e'
              : p.kind === 'accessory'
                ? '#65758a'
                : pal[index === 4 ? 0 : index === 2 || index === 3 ? 1 : 2];
      ctx.fillStyle = col;
      if (
        (!model.appearance && !model.materialSet) ||
        !paintMaterial(ctx, {
          appearance: model.appearance || {
            body: 'oak-natural',
            front: 'oak-natural',
            grainScale: 1,
          },
          part: {
            ...p,
            woodRef: woodFor(model, { ...p, woodRef: partConfig[p.id]?.woodRef }),
            grain: partConfig[p.id]?.grain || 'L',
          },
          index,
          local: f.local,
          screen: points,
        })
      )
        ctx.fill();
      ctx.strokeStyle = p.id === selectedId ? '#2563eb' : '#846b4d';
      ctx.lineWidth = p.id === selectedId ? 3 : 1;
      ctx.stroke();
      ctx.restore();
      if (p.kind !== 'accessory' && !(ghostBody && isGhost(p))) projected.push(f);
    }
    if (dimensions) {
      ctx.fillStyle = '#2f4664';
      ctx.font = '12px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(`${round(model.W)} × ${round(model.H)} × ${round(model.D)} mm`, cw / 2, ch - 15);
    }
  }
  function render2d() {
    const { model, parts, selectedId, hideFaces, template } = bindings.state();
    const isStudyDesk = () => template.startsWith('studyDesk');
    const selectPart = bindings.selectPart;
    const { W, H, D } = model,
      s = Math.min(330 / W, 160 / H),
      ox = 190 - (W * s) / 2,
      oy = 15;
    let out = `<rect x="${ox}" y="${oy}" width="${W * s}" height="${H * s}" fill="#e9d7ba" stroke="#7c5b3c" stroke-width="1.4"/>`;
    let pset = parts
      .filter((p) => !['back', 'leg'].includes(p.kind))
      .filter((p) => p.kind !== 'drawerbox');
    let rank = (p) =>
      p.kind === 'face'
        ? 3
        : p.kind === 'plinth'
          ? 2
          : p.kind === 'shelf' || p.kind === 'divider'
            ? 1
            : 0;
    pset.sort((a, b) => rank(a) - rank(b));
    for (let p of pset) {
      let isFace = p.kind === 'face',
        fill = isFace ? '#f1e3cd' : p.kind === 'plinth' ? '#b58b5f' : '#a57d50',
        thick = selectedId === p.id ? 2.8 : 1;
      if (hideFaces && isFace) continue;
      out += `<rect data-selectpart="${escapeHtml(p.id)}" x="${ox + p.x * s}" y="${oy + (H - p.y - p.h) * s}" width="${p.w * s}" height="${p.h * s}" fill="${fill}" stroke="${selectedId === p.id ? '#2563eb' : '#755233'}" stroke-width="${thick}"/>`;
    }
    out += `<text x="190" y="193" text-anchor="middle" font-size="12">${round(W)} mm</text>`;
    $('front2d').innerHTML = out;
    $('front2d')
      .querySelectorAll('[data-selectpart]')
      .forEach((el) => (el.onclick = () => selectPart(el.dataset.selectpart)));
    let ss = Math.min(
        320 / (D + model.B + model.FT),
        160 /
          (H + (model.baseType === 'plinth' || model.baseType === 'legs' ? model.baseHeight : 0)),
      ),
      xx = 45,
      yy = 15;
    const selected = parts.filter((p) =>
      isStudyDesk()
        ? ['deskLeft', 'deskTop', 'deskRearRail'].includes(p.id)
        : [
            'left',
            'bottom',
            'top',
            'frontRail',
            'rearRail',
            'back',
            'plinthFront',
            'plinthRear',
            'extraFrontRail',
            'extraRearRail',
          ].includes(p.id),
    );
    let sideSvg = selected
      .map(
        (p) =>
          `<rect data-selectpart="${escapeHtml(p.id)}" x="${xx + p.z * ss}" y="${yy + (H - p.y - p.h) * ss}" width="${p.d * ss}" height="${p.h * ss}" fill="${p.kind === 'back' ? '#829cab' : p.kind === 'plinth' ? '#9e7750' : '#b58c60'}" stroke="${p.id === selectedId ? '#2563eb' : '#805d3a'}" stroke-width="${p.id === selectedId ? 2.4 : 0.8}"/>`,
      )
      .join('');
    $('side2d').innerHTML =
      sideSvg + `<text x="190" y="193" text-anchor="middle" font-size="12">${round(D)} mm</text>`;
    $('side2d')
      .querySelectorAll('[data-selectpart]')
      .forEach((el) => (el.onclick = () => selectPart(el.dataset.selectpart)));
  }
  return {
    render3d() {
      render3d();
      return projected;
    },
    render2d,
  };
}
export function hit(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    let a = poly[i],
      b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
