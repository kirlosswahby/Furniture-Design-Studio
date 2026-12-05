import { partOpen } from './open-state.js';
import { drawerGrooveJoint } from '../engine/drawer-bottom.js';
import { fittingMeshes } from './fittings.js';
import {
  effectiveHardware,
  hingeCount,
  handleLength,
  handleCenter,
} from '../engine/accessories.js';
/** Display geometry only: accessories and groove removal never enter cuts or saved panels. */
export function subtractBox(p, cut) {
  const x = Math.max(p.x, cut.x),
    y = Math.max(p.y, cut.y),
    z = Math.max(p.z, cut.z),
    X = Math.min(p.x + p.w, cut.x + cut.w),
    Y = Math.min(p.y + p.h, cut.y + cut.h),
    Z = Math.min(p.z + p.d, cut.z + cut.d);
  if (X <= x || Y <= y || Z <= z) return [p];
  return [
    [p.x, p.y, p.z, x - p.x, p.h, p.d],
    [X, p.y, p.z, p.x + p.w - X, p.h, p.d],
    [x, p.y, p.z, X - x, y - p.y, p.d],
    [x, Y, p.z, X - x, p.y + p.h - Y, p.d],
    [x, y, p.z, X - x, Y - y, z - p.z],
    [x, y, Z, X - x, Y - y, p.z + p.d - Z],
  ]
    .filter((v) => v.slice(3).every((n) => n > 0.001))
    .map((v) => ({ ...p, x: v[0], y: v[1], z: v[2], w: v[3], h: v[4], d: v[5] }));
}
export function displayScene(state, derive, view = {}) {
  const mesh = [],
    derived = state.panels.map(derive),
    drawerBottoms = derived.filter((p) => p.meta?.drawerGroove),
    backs = derived.filter((p) => p.layoutKind === 'back'),
    back = backs[0];
  for (const original of state.panels) {
    const p = derive(original);
    if (view.hiddenIds?.has(p.id)) continue;
    const isFace = p.layoutKind === 'face' || p.meta?.role === 'face';
    if ((view.hideFaces && isFace) || (view.hideBack && p.layoutKind === 'back')) continue;
    let pieces =
      back &&
      (state.backConfig?.mode === 'groove' ||
        state.sourceDocument?.model.back === 'groove' ||
        state.bodyConfig?.back === 'groove') &&
      ['sideL', 'sideR', 'top', 'bottom', 'rail'].includes(p.layoutKind)
        ? backs.reduce((parts, b) => parts.flatMap((q) => subtractBox(q, b)), [p])
        : [p];
    for (const b of drawerBottoms.filter((b) => drawerGrooveJoint(p, b)))
      pieces = pieces.flatMap((q) => subtractBox(q, b));
    mesh.push({
      ...p,
      ...(isFace && !p.grainOffset && p.woodRef?.sheetGrain && p.woodRef.sheetGrain !== 'free'
        ? { grainOffset: { x: p.x, y: p.y, z: 0 } }
        : {}),
      owner: p,
      fixed: !!p.meta?.blindFixed,
      wood: !p.legRef,
      ...(p.legRef ? { color: p.legRef.color } : {}),
      ...(pieces.length > 1 ? { geometry: unionSurface(pieces) } : {}),
    });
    const add = (kind, x, y, z, w, h, d, color = '#aeb9c4', fixed = false) =>
      mesh.push({ ...p, x, y, z, w, h, d, color, owner: p, hardware: kind, fixed, wood: false });
    if (view.hardware === false || p.meta?.blindFixed) continue;
    if (p.meta?.sliding && p.meta.slidingIndex === 0) {
      for (const y of [p.meta.systemY, p.meta.systemY + p.meta.systemHeight - 1])
        add(
          'sliding-track',
          p.meta.systemX,
          y,
          0,
          p.meta.systemWidth,
          1,
          p.meta.systemDepth,
          '#8393a2',
          true,
        );
    }
    if (isFace) {
      const hw = effectiveHardware(state, p),
        drawer = p.meta?.drawer !== undefined,
        hinge = p.meta?.hinge || 'right',
        style = hw.handle || 'bar';
      if (style !== 'none') {
        const vertical = !drawer,
          length = handleLength(p, hw),
          center = handleCenter(p, hw),
          cx = p.x + center.x,
          cy = p.y + center.y;
        if (style === 'knob') add('knob', cx - 7, cy - 7, p.z - 22, 14, 14, 22, hw.handleColor);
        else if (vertical) {
          add('handle', cx - 4, cy - length / 2, p.z - 28, 8, length, 8, hw.handleColor);
          for (const sy of [-1, 1])
            add('handle', cx - 4, cy + (sy * length) / 2 - 4, p.z - 20, 8, 8, 20, '#556675');
        } else {
          add('handle', cx - length / 2, cy - 4, p.z - 28, length, 8, 8, hw.handleColor);
          for (const sx of [-1, 1])
            add('handle', cx + (sx * length) / 2 - 4, cy - 4, p.z - 20, 8, 8, 20, '#556675');
        }
      }
      if (!drawer && !p.meta?.sliding && view.hinges !== false) {
        const count = hingeCount(p.h),
          offset = hw.hingeSpec?.hingeEndOffset ?? Math.min(90, p.h / 4);
        for (let i = 0; i < count; i++) {
          const yy = p.y + offset + ((p.h - 2 * offset) * i) / (count - 1),
            xx = hw.hingeSpec
              ? (hinge === 'left'
                  ? p.x + hw.hingeSpec.cupCenterFromEdge
                  : p.x + p.w - hw.hingeSpec.cupCenterFromEdge) - 14
              : hinge === 'left'
                ? p.x + 8
                : p.x + p.w - 36;
          add('hinge', xx, yy - 16, p.z + p.d, 28, 32, 6, hw.hingeColor);
          const diameter = hw.hingeSpec?.cupDiameter ?? 34;
          add(
            'hinge-cup',
            xx + 14 - diameter / 2,
            yy - diameter / 2,
            p.z + p.d + 6,
            diameter,
            diameter,
            3,
            '#d1dae3',
          );
          add(
            'hinge',
            hinge === 'left' ? xx - 10 : xx + 24,
            yy - 7,
            p.z + p.d,
            14,
            14,
            38,
            '#8293a3',
          );
        }
      }
    }
    if (p.meta?.orient === 'drawerSide' && view.slides !== false) {
      const xx = p.id.endsWith('SideL') ? p.x - 4 : p.x + p.w,
        yy = p.y + p.h * 0.35;
      const hw = effectiveHardware(state, p),
        len = hw.slideLength ?? p.d;
      add('slide-fixed', xx, yy, p.z, 4, 20, len, hw.slideColor, true);
      add('slide-moving', xx - 1, yy + 5, p.z, 6, 10, len, '#dbe3eb');
    }
  }
  mesh.push(...fittingMeshes(state));
  return mesh;
}

export function meshGeometry(p) {
  if (p.geometry) {
    const g = p.geometry,
      o = p.owner || p;
    return {
      ...g,
      points: g.points.map((q) => [q[0] + p.x - o.x, q[1] + p.y - o.y, q[2] + p.z - o.z]),
    };
  }
  const { x, y, z, w, h, d } = p;
  if (['knob', 'hinge-cup'].includes(p.hardware)) {
    const n = 16,
      points = [];
    for (const zz of [z, z + d])
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n;
        points.push([x + w / 2 + (Math.cos(a) * w) / 2, y + h / 2 + (Math.sin(a) * h) / 2, zz]);
      }
    return {
      points,
      faces: [
        [...Array(n).keys()].reverse(),
        Array.from({ length: n }, (_, i) => i + n),
        ...Array.from({ length: n }, (_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]),
      ],
    };
  }
  return {
    points: [
      [x, y, z],
      [x + w, y, z],
      [x + w, y + h, z],
      [x, y + h, z],
      [x, y, z + d],
      [x + w, y, z + d],
      [x + w, y + h, z + d],
      [x, y + h, z + d],
    ],
    faces: [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4],
    ],
  };
}
/** Exterior tiles with coplanar internal seams removed, including unequal slab edges. */
export function unionSurface(boxes) {
  const planes = new Map(),
    points = [],
    faces = [],
    edgeMasks = [],
    faceSides = [],
    facePlanes = [];
  for (const b of boxes) {
    const lo = [b.x, b.y, b.z],
      hi = [b.x + b.w, b.y + b.h, b.z + b.d];
    for (let axis = 0; axis < 3; axis++)
      for (const sign of [-1, 1]) {
        const value = sign < 0 ? lo[axis] : hi[axis],
          key = axis + ':' + value,
          u = (axis + 1) % 3,
          v = (axis + 2) % 3;
        const plane = planes.get(key) || { axis, value, rects: [] };
        plane.rects.push({ u0: lo[u], u1: hi[u], v0: lo[v], v1: hi[v], sign });
        planes.set(key, plane);
      }
  }
  for (const { axis, value, rects } of planes.values()) {
    const us = [...new Set(rects.flatMap((r) => [r.u0, r.u1]))].sort((a, b) => a - b),
      vs = [...new Set(rects.flatMap((r) => [r.v0, r.v1]))].sort((a, b) => a - b),
      tiles = new Map();
    for (let i = 0; i < us.length - 1; i++)
      for (let j = 0; j < vs.length - 1; j++) {
        const u = (us[i] + us[i + 1]) / 2,
          v = (vs[j] + vs[j + 1]) / 2,
          sign = rects
            .filter((r) => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1)
            .reduce((n, r) => n + r.sign, 0);
        if (sign) tiles.set(i + ',' + j, Math.sign(sign));
      }
    for (const [key, sign] of tiles) {
      const [i, j] = key.split(',').map(Number);
      let corners = [
        [us[i], vs[j]],
        [us[i + 1], vs[j]],
        [us[i + 1], vs[j + 1]],
        [us[i], vs[j + 1]],
      ];
      if (sign < 0) corners.reverse();
      const ids = corners.map(([u, v]) => {
        const p = [];
        p[axis] = value;
        p[(axis + 1) % 3] = u;
        p[(axis + 2) % 3] = v;
        points.push(p);
        return points.length - 1;
      });
      const mask = corners.map(([u, v], k) => {
        const [U, V] = corners[(k + 1) % 4];
        const neighbor =
          u === U ? [u === us[i] ? i - 1 : i + 1, j] : [i, v === vs[j] ? j - 1 : j + 1];
        return tiles.get(neighbor.join(',')) !== sign;
      });
      faces.push(ids);
      edgeMasks.push(mask);
      faceSides.push(
        axis === 2 ? (sign < 0 ? 0 : 1) : axis === 0 ? (sign < 0 ? 2 : 3) : sign < 0 ? 5 : 4,
      );
      facePlanes.push(axis + ':' + value + ':' + sign);
    }
  }
  return { points, faces, edgeMasks, faceSides, facePlanes };
}

/** Shared display-only motion; physical panels and manufacturing remain unchanged. */
export function displayPartMesh(source, state, view = {}) {
  const p = { ...source };
  if (view.explode) {
    p.x += Math.sign((p.owner || p).x + (p.owner || p).w / 2 - state.W / 2) * 30;
    p.y += Math.sign((p.owner || p).y + (p.owner || p).h / 2 - state.H / 2) * 30;
  }
  const parent = p.owner || p;
  const open = partOpen(view, p);
  const door =
    !p.fixed &&
    !p.meta?.blindFixed &&
    (p.cellId || p.templatePart) &&
    p.meta?.role === 'face' &&
    p.meta.drawer === undefined;
  if (
    open &&
    (p.cellId || p.meta?.role === 'face' || p.meta?.role === 'drawerbox') &&
    !door &&
    !p.fixed
  )
    p.z -= Math.min(180, state.D * 0.4);
  const mesh = meshGeometry(p);
  const points = mesh.points.map((q) => {
    if (open && door && p.meta?.sliding) {
      const owner = parent.meta?.sliding ? parent : p,
        dir = owner.meta.slidingIndex % 2 === 0 ? 1 : -1;
      let travel = Math.min(owner.w, owner.meta.systemWidth - owner.w);
      travel = Math.max(
        0,
        dir > 0
          ? Math.min(travel, owner.meta.systemX + owner.meta.systemWidth - owner.x - owner.w)
          : Math.min(travel, owner.x - owner.meta.systemX),
      );
      q = [q[0] + dir * travel, q[1], q[2]];
    } else if (open && door) {
      const right = p.meta.hinge !== 'left',
        hx = (right ? parent.x + parent.w : parent.x) + (p.x - source.x),
        dx = q[0] - hx,
        dz = q[2] - parent.z,
        ang = right ? -Math.PI * 0.42 : Math.PI * 0.42;
      q = [
        hx + dx * Math.cos(ang) + dz * Math.sin(ang),
        q[1],
        parent.z - dx * Math.sin(ang) + dz * Math.cos(ang),
      ];
    }
    return q;
  });

  return { part: p, mesh: { ...mesh, localPoints: mesh.points, points } };
}
