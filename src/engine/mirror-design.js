import { resolveFreeLayout } from './free-layout.js';
import { calculateFreeDesign } from './free-designer.js';
import { designerTools } from '../domain/designer-tools.js';
import { machiningForPart } from './machining.js';
import { physicalPanelSize } from './cutting-preflight.js';

const opposite = (v) => (v === 'left' ? 'right' : v === 'right' ? 'left' : v);
const reverseList = (v) =>
  typeof v === 'string'
    ? v
        .split(/[,،;\s]+/)
        .filter(Boolean)
        .reverse()
        .join(',')
    : v;
function flipEdges(p, e) {
  const role = p.meta?.role,
    axis = p.meta?.orient;
  const xIsL =
    axis === 'verticalRail' ||
    axis === 'drawerEnd' ||
    axis === 'drawerBottom' ||
    ['top', 'bottom', 'shelf', 'rail', 'plinth'].includes(role) ||
    (!role && p.role === 'horizontal');
  const xIsW = ['face', 'back'].includes(role) || (!role && p.role === 'vertical');
  if (!e) return e;
  const out = { ...e };
  if (xIsL) [out.top, out.bottom] = [out.bottom, out.top];
  if (xIsW) [out.left, out.right] = [out.right, out.left];
  return out;
}
/** Mirror source parameters AND relationships, not a negative visual scale or frozen reconstruction. */
export function mirrorDesign(input) {
  const before = resolveFreeLayout(input),
    s = structuredClone(before),
    d = s.sourceDocument;
  const physical = calculateFreeDesign(before).parts;
  if (
    physical.some(
      (p) => p.machining?.length || machiningForPart(before, p, physicalPanelSize(p)).length,
    ) ||
    Object.values(s.partSettings || {}).some((p) => p.machining?.length) ||
    Object.values(d?.partConfig || {}).some((p) => p.machining?.length)
  )
    throw Error(
      'الوحدة بها تخريم مسجل؛ راجع/أزل التخريم صراحة قبل العكس. لا نعكس باترونات المورد تلقائيًا.',
    );
  const bays = d?.model.bays ?? 1,
    tiers = structuredClone(d?.bayTiers || []),
    boards = new Map(before.layout.boards.map((p) => [p.id, p]));
  const nativeId = (id) => {
    const simple = { left: 'right', right: 'left', deskLeft: 'deskRight', deskRight: 'deskLeft' };
    if (simple[id]) return simple[id];
    if (/^deskPed[LR]/.test(id))
      return id
        .replace(/^deskPed([LR])/, (m, k) => 'deskPed' + (k === 'L' ? 'R' : 'L'))
        .replace(/Side([LR])$/, (m, k) => 'Side' + (k === 'L' ? 'R' : 'L'));
    let r = id.match(/^divider(\d+)$/);
    if (r) return 'divider' + (bays - 2 - Number(r[1]));
    r = id.match(/^subDivider_(\d+)_(\d+)_(\d+)$/);
    if (r) {
      const [i, j, k] = r.slice(1).map(Number);
      return `subDivider_${bays - 1 - i}_${j}_${tiers[i][j].columns.length - 2 - k}`;
    }
    r = id.match(/^tierDivider_(\d+)_(\d+)$/);
    if (r) return `tierDivider_${bays - 1 - Number(r[1])}_${r[2]}`;
    r = id.match(/^(face|shelf|drawerFace|box)_b(\d+)t(\d+)c(\d+)_(\d+)(.*)$/);
    if (r) {
      const [, kind, bi, tj, ck, leaf, suffix] = r,
        i = +bi,
        j = +tj,
        k = +ck,
        c = tiers[i][j].columns[k];
      return `${kind}_b${bays - 1 - i}t${j}c${tiers[i][j].columns.length - 1 - k}_${kind === 'face' ? (+c.doorCount || 1) - 1 - Number(leaf) : leaf}${suffix === 'SideL' ? 'SideR' : suffix === 'SideR' ? 'SideL' : suffix}`;
    }
    r = id.match(/^back(\d+)$/);
    if (r) return 'back' + (Number(d.model.backSections) - 1 - Number(r[1]));
    r = id.match(/^leg([01])([01])$/);
    if (r) return 'leg' + (1 - Number(r[1])) + r[2];
    return id;
  };
  const mapId = (id) =>
    typeof id === 'string' && /^(TP_|BD_)/.test(id) ? id.slice(0, 3) + nativeId(id.slice(3)) : id;
  const ref = (v, x = false) =>
    Number.isFinite(v)
      ? x
        ? s.W - v
        : v
      : v === '$left'
        ? '$right'
        : v === '$right'
          ? '$left'
          : mapId(v);
  const bounds = (b) =>
    b
      ? {
          left: ref(b.right, true),
          right: ref(b.left, true),
          bottom: ref(b.bottom),
          top: ref(b.top),
        }
      : b;
  const settings = (p, c) => {
    const out = structuredClone(c);
    if (out.edges) out.edges = flipEdges(p, out.edges);
    if (out.hinge) out.hinge = opposite(out.hinge);
    if (out.joint) out.joint.partnerId = mapId(out.joint.partnerId);
    return out;
  };
  if (d) {
    const m = d.model;
    m.ratios = reverseList(m.ratios);
    m.bayExact = reverseList(m.bayExact);
    for (const key of ['bayModes', 'bayShelves', 'bayDrawers', 'bayZones', 'bayDrawerHeights'])
      if (Array.isArray(d[key])) d[key].reverse();
    d.bayTiers.reverse();
    for (const tier of d.bayTiers)
      for (const t of tier) {
        t.columns.reverse();
        t.columnWidths = reverseList(t.columnWidths);
        for (const c of t.columns) c.hinge = opposite(c.hinge);
      }
    if (m.blindCorner) m.blindCorner.side = opposite(m.blindCorner.side);
    if (m.deskPedSide) m.deskPedSide = opposite(m.deskPedSide);
    if (m.deskCells) {
      [m.deskCells.left, m.deskCells.right] = [m.deskCells.right, m.deskCells.left];
      for (const c of Object.values(m.deskCells)) c.hinge = opposite(c.hinge);
    }
    if (d.template === 'studyDeskDrawerLeft') d.template = 'studyDeskDrawerRight';
    else if (d.template === 'studyDeskDrawerRight') d.template = 'studyDeskDrawerLeft';
    const oldParts = new Map(physical.filter((p) => p.templateId).map((p) => [p.templateId, p]));
    d.partConfig = Object.fromEntries(
      Object.entries(d.partConfig || {}).map(([id, c]) => [
        nativeId(id),
        settings(oldParts.get(id) || {}, c),
      ]),
    );
    for (const c of Object.values(d.partConfig))
      if (c.joint) c.joint.partnerId = nativeId(c.joint.partnerId);
    d.overrides = Object.fromEntries(
      Object.entries(d.overrides || {}).map(([id, c]) => [
        nativeId(id),
        { ...c, sides: flipEdges(oldParts.get(id) || {}, c.sides || oldParts.get(id)?.edges) },
      ]),
    );
    for (const key of ['cutExcluded', 'deletedParts']) if (d[key]) d[key] = d[key].map(nativeId);
    if (m.fitting) m.fitting.x = m.W - m.fitting.x - m.fitting.W;
  }
  if (s.fitting) s.fitting.x = s.W - s.fitting.x - s.fitting.W;
  const oldSettings = s.partSettings || {};
  s.partSettings = {};
  for (const b of s.layout.boards) {
    const old = boards.get(b.id),
      id = mapId(b.id);
    b.id = id;
    b.x = s.W - old.x - old.w;
    b.edges = flipEdges(old, old.edges);
    b.bounds = bounds(old.bounds);
    if (b.anchor === 'sideL') b.anchor = 'sideR';
    else if (b.anchor === 'sideR') b.anchor = 'sideL';
    if (b.layoutKind === 'sideL') b.layoutKind = 'sideR';
    else if (b.layoutKind === 'sideR') b.layoutKind = 'sideL';
    if (b.templateId) b.templateId = nativeId(b.templateId);
    if (b.generatedGeometry)
      b.generatedGeometry = {
        ...b.generatedGeometry,
        x: s.W - b.generatedGeometry.x - b.generatedGeometry.w,
      };
    if (b.joint) b.joint.partnerId = mapId(b.joint.partnerId);
    if (b.meta?.hinge) b.meta.hinge = opposite(b.meta.hinge);
    if (b.userSettings) b.userSettings = settings(old, b.userSettings);
    if (b.position && b.role === 'side') {
      if (b.position.mode === 'equal') b.position.index = b.position.count + 1 - b.position.index;
      else if (b.bounds) {
        const parts = physical,
          edge = (v, high) =>
            Number.isFinite(v)
              ? v
              : v === '$left'
                ? parts.find((p) => p.layoutKind === 'sideL')?.w || 0
                : v === '$right'
                  ? s.W - (parts.find((p) => p.layoutKind === 'sideR')?.w || 0)
                  : (() => {
                      const p = parts.find((p) => p.id === v);
                      return high ? p.x : p.x + p.w;
                    })();
        const width = edge(old.bounds.right, true) - edge(old.bounds.left, false);
        b.position.value = width - old.w - old.position.value;
      }
    }
  }
  s.generatedDeleted = s.generatedDeleted?.map(mapId);
  s.panels = physical.map((p) => ({
    ...p,
    id: mapId(p.id),
    sourceId: mapId(p.sourceId),
    x: s.W - p.x - p.w,
    edges: flipEdges(p, p.edges),
  }));
  const xSplit = s.layout.policy === 'divider-continuous',
    boundary = (v) => (v === 'start' ? 'end' : v === 'end' ? 'start' : mapId(v));
  s.layout.partIds = Object.fromEntries(
    Object.entries(s.layout.partIds).map(([key, id]) => {
      const [board, a, b] = key.split('|');
      return [
        [mapId(board), ...(xSplit ? [boundary(b), boundary(a)] : [mapId(a), mapId(b)])].join('|'),
        mapId(id),
      ];
    }),
  );
  const remapSpace = (id) =>
    id.startsWith('SOURCE_')
      ? /^SOURCE_\d+$/.test(id)
        ? 'SOURCE_' + (bays - 1 - Number(id.slice(7)))
        : 'SOURCE_' + mapId(id.slice(7))
      : (() => {
          const parts = id.split('|');
          return parts.length === 4
            ? Object.values(
                bounds({ left: parts[0], right: parts[1], bottom: parts[2], top: parts[3] }),
              ).join('|')
            : id;
        })();
  const cellMap = new Map();
  for (const c of s.layout.cells || []) {
    const oldSpace = c.space;
    c.region = bounds(c.region);
    if (c.hinge) c.hinge = opposite(c.hinge);

    c.space = remapSpace(c.space);
    if (c.spaces) c.spaces = c.spaces.map(remapSpace);
    cellMap.set(oldSpace, c.space);
  }
  const tools = designerTools(s);
  for (const l of tools.locks) {
    l.bounds = bounds(l.bounds);
    l.space = cellMap.get(l.space) || remapSpace(l.space);
    l.id = l.space + '::' + l.axis;
  }
  for (const q of tools.innerDrawers) {
    q.bounds = bounds(q.bounds);
    q.space = cellMap.get(q.space) || remapSpace(q.space);
    [q.left, q.right] = [q.right, q.left];
  }
  let out = resolveFreeLayout(s);
  // Transfer per-segment settings by mirrored physical location, including a shelf split by a divider.
  const lookup = new Map();
  for (const p of physical) {
    const target = out.panels.find(
      (q) =>
        Math.abs(q.x - (s.W - p.x - p.w)) < 0.011 &&
        ['y', 'z', 'w', 'h', 'd'].every((k) => Math.abs(q[k] - p[k]) < 0.011) &&
        (q.sourceId === mapId(p.sourceId) || q.id === mapId(p.id) || q.cellId === p.cellId),
    );
    if (target) {
      lookup.set(p.id, target.id);
      if (oldSettings[p.id]) out.partSettings[target.id] = settings(p, oldSettings[p.id]);
    }
  }
  for (const g of tools.grainGroups) {
    g.parts = g.parts.map((id) => lookup.get(id) || mapId(id));
    if (g.axis === 'W') g.parts.reverse();
  }
  out.designerTools = tools;
  return resolveFreeLayout(out);
}
