import { addRoomUnit, setRoomPose } from './room-workspace.js';
import { validateWood } from '../domain/material-catalog.js';
import { resolveFreeLayout, removeFreeBoard, fromCabinetDocument } from '../engine/free-layout.js';
import { collectWorkspaceCuts } from '../engine/workspace.js';
import { roomUnitGeometry, roomBox, boxesIntersect } from '../engine/room-geometry.js';

/** Installation panels are real independent project units. Nothing is appended to library originals. */
export function addInstallationPiece(project, roomId, options, ids) {
  const { type, name, W, H, D, wood, pose, replaceUnits = [] } = options;
  validateWood(wood);
  if (
    !['filler', 'endPanel', 'sharedPlinth'].includes(type) ||
    ![W, H, D].every((v) => Number.isFinite(v) && v > 0) ||
    typeof name !== 'string' ||
    !name.trim()
  )
    throw Error('بيانات قطعة التركيب غير صالحة.');
  if (type === 'endPanel' && Math.abs(W - wood.T) > 1e-5)
    throw Error('عرض لوح النهاية هو سمك خامته.');
  if (type !== 'endPanel' && Math.abs(D - wood.T) > 1e-5)
    throw Error('عمق الحشوة/الوزرة هو سمك خامتها.');
  let next = structuredClone(project);
  const room = next.rooms?.find((r) => r.id === roomId);
  if (!room) throw Error('اختر مساحة.');
  if (replaceUnits.length && type !== 'sharedPlinth')
    throw Error('استبدال الوزرات يخص الوزرة المشتركة فقط.');
  for (const id of replaceUnits) {
    if (!room.instances.some((i) => i.unitId === id)) throw Error('وحدة الاستبدال خارج المساحة.');
    const u = next.units.find((u) => u.id === id);
    let s = u.data.documentType === 'free' ? u.data.state : fromCabinetDocument(u.data);
    const fronts = s.panels.filter(
      (p) =>
        p.layoutKind === 'plinth' &&
        (p.meta?.position === 'front' || p.templateId === 'plinthFront'),
    );
    if (!fronts.length) throw Error('الوحدة ' + u.code + ' لا تحتوي وزرة أمامية قابلة للاستبدال.');
    for (const p of fronts) s = removeFreeBoard(s, p.id);
    u.data = { documentType: 'free', state: s };
    u.revision = (u.revision || 1) + 1;
    u.modified = ids.date;
    collectWorkspaceCuts(next, u);
  }
  const end = type === 'endPanel';
  const panel = {
    id: 'INSTALL',
    name: name.trim(),
    x: 0,
    y: 0,
    z: 0,
    w: W,
    h: H,
    d: D,
    role: end ? 'side' : 'vertical',
    material: 'body',
    layoutKind: end ? 'sideL' : 'face',
    grain: 'L',
    anchor: null,
    fit: 'manual',
    customThickness: true,
    woodRef: structuredClone(wood),
    edges: { top: true, bottom: true, left: true, right: true },
    meta: { role: end ? 'side' : 'face', blindFixed: true },
  };
  const state = resolveFreeLayout({
    name: name.trim(),
    W,
    H,
    D,
    T: wood.T,
    B: 8,
    E: options.edgeMm ?? 1,
    nextId: 1,
    panels: [panel],
    layout: { version: 8, policy: 'divider-continuous', gap: 0, boards: [panel], partIds: {} },
    designerTools: {
      version: 1,
      locks: [],
      innerDrawers: [],
      grainGroups: [],
      installationType: type,
    },
  });
  const data = { documentType: 'free', state };
  // Protect against counting an existing physical front plinth again, even before the order is issued.
  if (type === 'sharedPlinth') {
    const proposed = roomBox(panel, pose, 0);
    for (const i of room.instances) {
      const u = next.units.find((u) => u.id === i.unitId),
        g = roomUnitGeometry(u.data);
      for (const p of g.parts.filter(
        (p) =>
          p.layoutKind === 'plinth' &&
          (p.meta?.position === 'front' || p.templateId === 'plinthFront'),
      ))
        if (boxesIntersect(proposed, roomBox(p, i, g.minY)))
          throw Error(
            'الوزرة المشتركة تتداخل مع وزرة ' + u.code + '؛ اخترها للاستبدال بدل حسابها مرتين.',
          );
    }
  }
  next = addRoomUnit(next, roomId, data, name.trim(), ids);
  return setRoomPose(next, roomId, ids.instance, pose);
}
