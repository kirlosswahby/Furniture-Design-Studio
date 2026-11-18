import { fromCabinetDocument } from './free-layout.js';
import { calculateFreeDesign } from './free-designer.js';
import { isFreeDocument } from './workspace.js';
/** Geometry is local to a unit; room transforms never enter manufacturing documents. */
export function roomUnitGeometry(data) {
  const state = isFreeDocument(data) ? data.state : fromCabinetDocument(data),
    r = calculateFreeDesign(state);
  if (r.issues.length) throw Error(r.issues.join(' | '));
  const parts = r.parts;
  if (!parts.length) throw Error('الوحدة بلا أجزاء فعلية للعرض.');
  return { state, parts, minY: Math.min(...parts.map((p) => p.y)), issues: r.collisions };
}
export function roomPoint(p, pose, minY = 0) {
  const a = (pose.rotation * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [pose.x + c * p[0] + s * p[2], pose.y + p[1] - minY, pose.z - s * p[0] + c * p[2]];
}
export function roomBox(p, pose, minY = 0) {
  const poly = [
    [p.x, p.y, p.z],
    [p.x + p.w, p.y, p.z],
    [p.x + p.w, p.y, p.z + p.d],
    [p.x, p.y, p.z + p.d],
  ].map((v) => roomPoint(v, pose, minY));
  const ys = pose.y + p.y - minY;
  return {
    poly,
    y: ys,
    h: p.h,
    minX: Math.min(...poly.map((p) => p[0])),
    maxX: Math.max(...poly.map((p) => p[0])),
    minZ: Math.min(...poly.map((p) => p[2])),
    maxZ: Math.max(...poly.map((p) => p[2])),
  };
}
export function roomBounds(parts, pose, minY) {
  const bs = parts.map((p) => roomBox(p, pose, minY));
  return {
    minX: Math.min(...bs.map((b) => b.minX)),
    maxX: Math.max(...bs.map((b) => b.maxX)),
    minZ: Math.min(...bs.map((b) => b.minZ)),
    maxZ: Math.max(...bs.map((b) => b.maxZ)),
    minY: Math.min(...bs.map((b) => b.y)),
    maxY: Math.max(...bs.map((b) => b.y + b.h)),
  };
}
export function boxesIntersect(a, b, tolerance = 0.1) {
  if (
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) <= tolerance ||
    Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) <= tolerance ||
    Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) <= tolerance
  )
    return false;
  for (const poly of [a.poly, b.poly])
    for (let i = 0; i < 2; i++) {
      const p = poly[i],
        q = poly[i + 1],
        dx = q[0] - p[0],
        dz = q[2] - p[2],
        len = Math.hypot(dx, dz),
        axis = [-dz / len, dx / len];
      const av = a.poly.map((p) => p[0] * axis[0] + p[2] * axis[1]),
        bv = b.poly.map((p) => p[0] * axis[0] + p[2] * axis[1]);
      if (
        Math.min(Math.max(...av), Math.max(...bv)) - Math.max(Math.min(...av), Math.min(...bv)) <=
        tolerance
      )
        return false;
    }
  return true;
}
/** Wall segments are built around actual openings, not opaque full-wall proxies. */
export function wallBoxes(r, wall) {
  const length = ['north', 'south'].includes(wall) ? r.width : r.depth,
    holes = r.openings.filter((o) => o.wall === wall),
    cuts = [...new Set([0, length, ...holes.flatMap((o) => [o.start, o.start + o.width])])].sort(
      (a, b) => a - b,
    ),
    out = [];
  for (let i = 1; i < cuts.length; i++) {
    const x = cuts[i - 1],
      end = cuts[i],
      intervals = holes
        .filter((o) => o.start < end - 0.01 && o.start + o.width > x + 0.01)
        .map((o) => [o.sill, o.sill + o.height])
        .sort((a, b) => a[0] - b[0]);
    let y = 0;
    for (const [low, high] of [...intervals, [r.height, r.height]]) {
      if (low > y + 0.01) {
        const p = { x, y, z: 0, w: end - x, h: low - y, d: r.wallThickness, wall };
        if (wall === 'north') p.z = r.depth;
        if (wall === 'south') p.z = -r.wallThickness;
        if (wall === 'west')
          Object.assign(p, { x: -r.wallThickness, z: x, w: r.wallThickness, d: end - x });
        if (wall === 'east') Object.assign(p, { x: r.width, z: x, w: r.wallThickness, d: end - x });
        out.push(p);
      }
      y = Math.max(y, high);
    }
  }
  return out;
}
/** Internal hinge display plates are illustrative, not external layout obstacles. */
export const roomObstructionParts = (parts) =>
  parts.filter((p) => !p.hardware || ['handle', 'knob', 'slide'].includes(p.hardware));
export function roomIssues(r, entries) {
  const out = [],
    pose0 = { x: 0, y: 0, z: 0, rotation: 0 },
    walls = ['north', 'south', 'west', 'east']
      .flatMap((w) => wallBoxes(r, w))
      .map((p) => roomBox(p, pose0, 0));
  const sets = entries.map((e) => ({
    ...e,
    boxes: e.parts.map((p) => roomBox(p, e.pose, e.minY)),
    hardware: roomObstructionParts(e.visual ?? [])
      .filter((p) => p.hardware)
      .map((p) => roomBox(p, e.pose, e.minY)),
    bounds: roomBounds(e.visual?.length ? roomObstructionParts(e.visual) : e.parts, e.pose, e.minY),
  }));
  for (const e of sets) {
    if (e.bounds.minY < -0.1 || e.bounds.maxY > r.height + 0.1)
      out.push({
        kind: 'height',
        ids: [e.pose.id],
        message: 'ارتفاع أو منسوب الوحدة خارج المساحة: ' + e.name,
      });
    if (e.boxes.some((b) => walls.some((w) => boxesIntersect(b, w))))
      out.push({ kind: 'wall', ids: [e.pose.id], message: 'تداخل فعلي مع حائط: ' + e.name });
    if (e.hardware.some((b) => walls.some((w) => boxesIntersect(b, w))))
      out.push({
        kind: 'hardware',
        ids: [e.pose.id],
        message: 'احتمال تداخل إكسسوارات مع حائط: ' + e.name + '؛ راجع شكل الإكسسوار وخلوصه.',
      });
    if (
      e.bounds.minX < -0.1 ||
      e.bounds.maxX > r.width + 0.1 ||
      e.bounds.minZ < -0.1 ||
      e.bounds.maxZ > r.depth + 0.1
    )
      out.push({
        kind: 'boundary',
        ids: [e.pose.id],
        message: 'جزء من الوحدة خارج حدود الغرفة: ' + e.name,
      });
  }
  for (let i = 0; i < sets.length; i++)
    for (let j = i + 1; j < sets.length; j++) {
      const a = sets[i],
        b = sets[j];
      if (
        a.bounds.maxX <= b.bounds.minX + 0.1 ||
        b.bounds.maxX <= a.bounds.minX + 0.1 ||
        a.bounds.maxZ <= b.bounds.minZ + 0.1 ||
        b.bounds.maxZ <= a.bounds.minZ + 0.1 ||
        a.bounds.maxY <= b.bounds.minY + 0.1 ||
        b.bounds.maxY <= a.bounds.minY + 0.1
      )
        continue;
      if (a.boxes.some((x) => b.boxes.some((y) => boxesIntersect(x, y))))
        out.push({
          kind: 'unit',
          ids: [a.pose.id, b.pose.id],
          message: 'تداخل فعلي بين ' + a.name + ' و' + b.name,
        });
      else if (
        a.hardware.some((x) => [...b.boxes, ...b.hardware].some((y) => boxesIntersect(x, y))) ||
        b.hardware.some((y) => a.boxes.some((x) => boxesIntersect(x, y)))
      )
        out.push({
          kind: 'hardware',
          ids: [a.pose.id, b.pose.id],
          message:
            'احتمال تداخل إكسسوارات بين ' +
            a.name +
            ' و' +
            b.name +
            '؛ فحص تقريبي للصناديق المحيطة.',
        });
    }
  return out;
}
export function alignRoomUnit(r, entries, id, side, gap = 0, otherId = null) {
  if (!Number.isFinite(gap) || gap < 0 || gap > 3000) throw Error('خلوص المحاذاة غير صالح.');
  const e = entries.find((e) => e.pose.id === id);
  if (!e) throw Error('اختر وحدة للمحاذاة.');
  const b = roomBounds(e.parts, e.pose, e.minY),
    target = otherId ? entries.find((e) => e.pose.id === otherId) : null,
    t = target ? roomBounds(target.parts, target.pose, target.minY) : null;
  if (otherId && !target) throw Error('وحدة المحاذاة المقابلة غير موجودة.');
  let dx = 0,
    dz = 0;
  if (side === 'west') dx = t ? t.minX - gap - b.maxX : gap - b.minX;
  else if (side === 'east') dx = t ? t.maxX + gap - b.minX : r.width - gap - b.maxX;
  else if (side === 'south') dz = t ? t.minZ - gap - b.maxZ : gap - b.minZ;
  else if (side === 'north') dz = t ? t.maxZ + gap - b.minZ : r.depth - gap - b.maxZ;
  else throw Error('اتجاه محاذاة غير صالح.');
  return { x: e.pose.x + dx, y: e.pose.y, z: e.pose.z + dz, rotation: e.pose.rotation };
}
