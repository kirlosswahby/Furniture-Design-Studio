import { validateManufacturingDefaults } from '../domain/manufacturing-defaults.js';
import { validateDesignOptions } from '../domain/design-options.js';
import { drawerGrooveJoint } from '../engine/drawer-bottom.js';
import { internalDrawerParts, internalDrawerAreas } from './internal-drawers.js';
import { validateDesignerTools, designerTools } from '../domain/designer-tools.js';
import { solveSupportLocks, lockMatchesArea } from './cell-locks.js';
import { createCalculationContext } from './cabinet.js';
import { fitWidths } from '../domain/widths.js';
import { slidingSettings, fitSlidingInteriors } from './sliding-front.js';
import { deskAreas, wholeDeskArea, updateDeskCell } from './desk-cells.js';
import {
  decorateWood,
  validateMaterialSet,
  validateAccessory,
  validateWood,
  validateAccessorySet,
} from '../domain/material-catalog.js';
import { prepareGenerated, isGeneratedJoint, frameKinds } from './generated-cabinet.js';
import { validatePartSettings } from '../domain/part-settings.js';
import { createTemplateDesign } from '../domain/template-design.js';
import { cellParts, combinedSpace } from './free-cell.js';
import { automaticEdges } from './free-edges.js';
import { clone } from '../domain/numbers.js';
import { deriveFreePanel } from './free-geometry.js';

const EPS = 0.01,
  frame = { left: '$left', right: '$right', bottom: '$bottom', top: '$top' };
const axes = ['x', 'y', 'z'],
  sizes = ['w', 'h', 'd'];
export const overlaps = (a, b) =>
  axes.every(
    (axis, i) =>
      Math.min(a[axis] + a[sizes[i]], b[axis] + b[sizes[i]]) - Math.max(a[axis], b[axis]) > EPS,
  );
export function newFreeDesign() {
  return {
    name: 'تصميم حر جديد',
    W: 900,
    H: 750,
    D: 500,
    T: 18,
    B: 8,
    E: 1,
    panels: [],
    nextId: 1,
  };
}
function id(state) {
  const used = new Set(
    [...state.panels, ...(state.layout?.boards || [])]
      .map((p) => p.id)
      .concat(Object.values(state.layout?.partIds || {})),
  );
  let value;
  do {
    value = 'FP' + String(state.nextId++).padStart(3, '0');
  } while (used.has(value));
  return value;
}
function kind(p) {
  return (
    p.anchor ||
    p.layoutKind ||
    (p.role === 'horizontal'
      ? 'shelf'
      : p.role === 'side'
        ? 'divider'
        : p.material === 'back'
          ? 'back'
          : 'face')
  );
}
export function enableLayout(input) {
  const s = clone(input);
  if (s.layout) return s;
  s.layout = {
    version: 1,
    policy: 'divider-continuous',
    gap: 0,
    boards: s.panels.map((p) => ({ ...p, layoutKind: kind(p) })),
    partIds: {},
  };
  return s;
}
export function validateLayout(state) {
  validateDesignerTools(state);
  const l = state.layout;
  if (!l) return;
  validateManufacturingDefaults(l.manufacturingDefaults);
  if (
    ![1, 2, 3, 4, 5, 6, 7, 8].includes(l.version) ||
    !['divider-continuous', 'shelf-continuous'].includes(l.policy) ||
    !Number.isFinite(l.gap) ||
    l.gap < 0 ||
    l.gap > 5 ||
    !Array.isArray(l.boards) ||
    l.boards.length > 300 ||
    !l.partIds ||
    typeof l.partIds !== 'object' ||
    Array.isArray(l.partIds)
  )
    throw Error('بيانات التجميع الذكي غير صالحة.');
  if (l.cells !== undefined) {
    if (!Array.isArray(l.cells) || l.cells.length > 300) throw Error('بيانات الخلايا غير صالحة.');
    const cellIds = new Set(),
      spaceIds = new Set();
    for (const c of l.cells) {
      if (
        !c ||
        typeof c.id !== 'string' ||
        cellIds.has(c.id) ||
        typeof c.space !== 'string' ||
        spaceIds.has(c.space) ||
        !['open', 'door', 'drawer', 'sliding'].includes(c.mode)
      )
        throw Error('بيانات الخلية غير صالحة.');
      if (c.mode === 'sliding') slidingSettings(c);
      cellIds.add(c.id);
      for (const id of c.spaces || [c.space]) {
        if (typeof id !== 'string' || spaceIds.has(id)) throw Error('خلية مكررة في التجهيزات.');
        spaceIds.add(id);
      }
      if (c.region) {
        for (const key of ['left', 'right', 'bottom', 'top'])
          if (typeof c.region[key] !== 'string' && !Number.isFinite(c.region[key]))
            throw Error('حدود الواجهة الخارجية غير صالحة.');
      }
      if (c.spaces && !['door', 'sliding'].includes(c.mode))
        throw Error('الواجهة المشتركة للضلف فقط.');
      if (c.mount !== undefined && !['inset', 'overlay', 'full-overlay'].includes(c.mount))
        throw Error('تركيب الواجهة غير صالح.');
      validateDesignOptions(c);
      if (c.bottomMode !== undefined && !['inside', 'under', 'groove'].includes(c.bottomMode))
        throw Error('تركيب قاع الدرج غير صالح.');
      if (c.hinge !== undefined && !['left', 'right'].includes(c.hinge))
        throw Error('اتجاه المفصلة غير صالح.');
      for (const k of ['gap', 'betweenGap', 'slide', 'rear', 'topOffset', 'bottomOffset', 'depth'])
        if (c[k] !== undefined && (!Number.isFinite(c[k]) || c[k] < 0))
          throw Error('خلوص غير صالح: ' + k);
      for (const k of ['thickness', 'drawerT', 'bottomT'])
        if (c[k] !== undefined && (!Number.isFinite(c[k]) || c[k] <= 0))
          throw Error('سمك غير صالح: ' + k);
      for (const [k, max] of [
        ['doors', 2],
        ['drawers', 12],
      ])
        if (c[k] !== undefined && (!Number.isInteger(c[k]) || c[k] < 1 || c[k] > max))
          throw Error('عدد غير صالح: ' + k);
      if (c.clearanceVersion !== undefined && c.clearanceVersion !== 2)
        throw Error('إصدار خلوص غير مدعوم.');
      if (c.handle !== undefined && !['bar', 'knob', 'none'].includes(c.handle))
        throw Error('المقبض غير صالح.');
      if (
        c.handleSize !== undefined &&
        (!Number.isFinite(c.handleSize) || c.handleSize < 16 || c.handleSize > 400)
      )
        throw Error('مقاس المقبض من 16 إلى 400 مم.');
      if (
        c.handlePosition !== undefined &&
        !['auto', 'center', 'top', 'bottom'].includes(c.handlePosition)
      )
        throw Error('موضع المقبض غير صالح.');
      if (c.heights !== undefined && typeof c.heights !== 'string')
        throw Error('ارتفاعات الأدراج غير صالحة.');
    }
  }
  if (state.backConfig) {
    const c = state.backConfig;
    if (
      !['none', 'overlay', 'groove'].includes(c.mode) ||
      !Number.isFinite(c.groove) ||
      !Number.isFinite(c.setback) ||
      c.setback < 0 ||
      (c.mode === 'groove' &&
        (c.groove <= 0 || c.groove >= state.T || c.setback + state.B >= state.D - 20))
    )
      throw Error('إعدادات الظهر غير صالحة.');
  }
  for (const k of ['rearClearance', 'frontRecess'])
    if (
      state[k] !== undefined &&
      (!Number.isFinite(state[k]) || state[k] < 0 || state[k] >= state.D)
    )
      throw Error('خلوص جسم غير صالح.');
  const ids = new Set();
  for (const b of l.boards) {
    if (
      !b ||
      typeof b.id !== 'string' ||
      ids.has(b.id) ||
      !['side', 'horizontal', 'vertical'].includes(b.role) ||
      typeof b.name !== 'string' ||
      !b.edges ||
      axes.concat(sizes).some((k) => !Number.isFinite(b[k]))
    )
      throw Error('بيانات لوح مرتبط غير صالحة.');
    if (
      b.cellRecess !== undefined &&
      (!Number.isFinite(b.cellRecess) || b.cellRecess < 0 || b.cellRecess >= state.D)
    )
      throw Error('ارتداد رف خلية غير صالح.');
    if (b.rearDepth !== undefined && (!Number.isFinite(b.rearDepth) || b.rearDepth <= 0))
      throw Error('عمق قطعة غير صالح.');
    if (b.woodRef) validateWood(b.woodRef);
    if (b.legRef) {
      validateAccessory(b.legRef);
      if (b.legRef.kind !== 'leg' || b.meta?.role !== 'leg')
        throw Error('إكسسوار لا يطابق نوع القطعة.');
    }
    ids.add(b.id);
    if (b.bounds)
      for (const key of Object.keys(frame)) {
        const r = b.bounds[key];
        if (typeof r !== 'string' && !Number.isFinite(r)) throw Error('مرجع فراغ غير صالح.');
      }
  }
  for (const b of l.boards)
    if (b.bounds)
      for (const ref of Object.values(b.bounds))
        if (typeof ref === 'string' && !Object.values(frame).includes(ref) && !ids.has(ref))
          throw Error('لوح يشير إلى دعامة غير موجودة.');
  for (const value of Object.values(l.partIds))
    if (typeof value !== 'string') throw Error('خريطة أكواد غير صالحة.');
}
function rawGeometry(state, prepared = false) {
  if (!prepared) state = prepareGenerated(state);
  validateLayout(state);
  const boards = state.layout?.boards || state.panels,
    base = { freeDerived: (p) => deriveFreePanel(state, p) },
    cache = new Map(),
    visiting = new Set();
  const anchored = boards.map((p) => base.freeDerived(p));
  const sides = {
    left: anchored.find((p) => kind(p) === 'sideL'),
    right: anchored.find((p) => kind(p) === 'sideR'),
    bottom: anchored.find((p) => kind(p) === 'bottom'),
    top: anchored.find((p) => kind(p) === 'top'),
  };
  const outer = {
    x: sides.left ? sides.left.x + sides.left.w : 0,
    endX: sides.right ? sides.right.x : state.W,
    y: sides.bottom ? sides.bottom.y + sides.bottom.h : 0,
    endY: sides.top
      ? sides.top.y
      : Math.min(
          state.H,
          ...anchored.filter((p) => kind(p) === 'rail' && p.y >= state.H / 2).map((p) => p.y),
        ),
  };
  const back = anchored.filter(
      (p) => kind(p) === 'back' || (p.role === 'vertical' && p.material === 'back'),
    ),
    depth = back.length ? Math.min(...back.map((p) => p.z)) - (state.rearClearance ?? 2) : state.D;
  function edge(ref, side) {
    if (Number.isFinite(ref)) return ref;
    if (ref === '$left') return outer.x;
    if (ref === '$right') return outer.endX;
    if (ref === '$bottom') return outer.y;
    if (ref === '$top') return outer.endY;
    const p = resolve(ref);
    return side === 'left'
      ? p.x + p.w
      : side === 'right'
        ? p.x
        : side === 'bottom'
          ? p.y + p.h
          : p.y;
  }
  function resolve(boardId) {
    if (cache.has(boardId)) return cache.get(boardId);
    if (visiting.has(boardId)) throw Error('دورة غير صالحة في علاقات الألواح.');
    const b = boards.find((p) => p.id === boardId);
    if (!b) throw Error('مرجع لوح غير موجود: ' + boardId);
    visiting.add(boardId);
    let p = { ...base.freeDerived(b) };
    if (b.bounds) {
      const isInternal = (ref) => typeof ref === 'string' && !ref.startsWith('$');
      const gap = state.layout?.gap || 0;
      const x =
          edge(b.bounds.left, 'left') +
          (p.role === 'horizontal' && isInternal(b.bounds.left) ? gap : 0),
        endX =
          edge(b.bounds.right, 'right') -
          (p.role === 'horizontal' && isInternal(b.bounds.right) ? gap : 0),
        y =
          edge(b.bounds.bottom, 'bottom') +
          (p.role === 'side' && isInternal(b.bounds.bottom) ? gap : 0),
        endY =
          edge(b.bounds.top, 'top') -
          (p.role === 'side' &&
          (isInternal(b.bounds.top) ||
            (b.bounds.top === '$top' && !sides.top && anchored.some((q) => kind(q) === 'rail')))
            ? gap
            : 0);
      const t = b.autoThickness ? state.T : p.role === 'horizontal' ? p.h : p.w;
      const length = p.role === 'horizontal' ? endY - y : endX - x;
      let offset =
        b.position?.mode === 'offset'
          ? b.position.value
          : ((b.position?.index || 1) * (length - (b.position?.count || 1) * t)) /
              ((b.position?.count || 1) + 1) +
            (b.position?.index - 1 || 0) * t;
      if (!Number.isFinite(offset) || length <= t || offset < 0 || offset + t > length + EPS)
        throw Error('موضع اللوح أو سمكه لا يناسب الفراغ: ' + p.name);
      if (p.role === 'horizontal') {
        p.x = x;
        p.w = endX - x;
        p.y = y + offset;
        p.h = t;
      } else if (p.role === 'side') {
        p.x = x + offset;
        p.w = t;
        p.y = y;
        p.h = endY - y;
      }
      p.fit = 'manual';
    }
    if (b.autoDepth && b.binding !== 'fixed' && !b.templatePart) {
      p.z = b.frontRecess || 0;
      p.d = depth - p.z;
    }
    if (!axes.concat(sizes).every((k) => Number.isFinite(p[k])) || p.w <= 0 || p.h <= 0 || p.d <= 0)
      throw Error('المساحة لا تسمح باللوح: ' + p.name);
    if (
      !b.templatePart &&
      b.binding !== 'fixed' &&
      (b.cellRecess !== undefined || state.frontRecess !== undefined) &&
      !b.depthOverride &&
      ['shelf', 'divider'].includes(kind(b))
    ) {
      p.z = b.cellRecess ?? state.frontRecess;
      p.d = depth - p.z;
    }
    if (
      !b.templatePart &&
      b.binding !== 'fixed' &&
      (state.backConfig || state.rearClearance !== undefined) &&
      ['shelf', 'divider'].includes(kind(b))
    )
      p.d = Math.min(p.d, depth - p.z);
    if (p.d <= 0) throw Error('الارتداد الأمامي لا يترك عمقًا صالحًا: ' + p.name);
    if (b.rearDepth !== undefined) {
      p.d = b.rearDepth;
      p.z = depth - p.d;
      if (p.z < 0) throw Error('عمق القطعة أكبر من المتاح.');
    }
    cache.set(boardId, p);
    visiting.delete(boardId);
    return p;
  }
  return { boards: boards.map((b) => resolve(b.id)), outer, edge };
}
export function logicalBoards(state) {
  return rawGeometry(state).boards;
}
export function resolveFreeLayout(input) {
  if (
    input.designerTools &&
    !input._solvingLocks &&
    (input.designerTools.locks.length ||
      (input.sourceDocument &&
        ['W', 'H', 'D', 'T', 'B', 'E'].some((k) => input[k] !== input.sourceDocument.model[k])))
  )
    return resolveLockedLayout(input);
  const s = prepareGenerated(input);
  if (!s.layout) return s;
  if (s.autoEdgeVersion === 1) s.layout.version = Math.max(7, s.layout.version);
  if (s.interiorVersion === 1) s.layout.version = Math.max(8, s.layout.version);
  validateLayout(s);
  const geometry = rawGeometry(s, true),
    vertical = s.layout.policy === 'divider-continuous',
    cutters = geometry.boards.filter((p) => kind(p) === (vertical ? 'divider' : 'shelf')),
    axis = vertical ? 'x' : 'y',
    size = vertical ? 'w' : 'h';
  const panels = [];
  for (const board of geometry.boards) {
    let pieces = [
      { start: board[axis], end: board[axis] + board[size], before: 'start', after: 'end' },
    ];
    const cuttable = kind(board) === (vertical ? 'shelf' : 'divider');
    if (cuttable)
      for (const cutter of cutters) {
        if (!overlaps(board, cutter) || isGeneratedJoint(board, cutter)) continue;
        const a = cutter[axis] - s.layout.gap,
          b = cutter[axis] + cutter[size] + s.layout.gap;
        pieces = pieces.flatMap((piece) => {
          if (a >= piece.end - EPS || b <= piece.start + EPS) return [piece];
          const out = [];
          if (a > piece.start + EPS) out.push({ ...piece, end: a, after: cutter.id });
          if (b < piece.end - EPS) out.push({ ...piece, start: b, before: cutter.id });
          return out;
        });
      }
    if (!pieces.length) throw Error('التقسيم يزيل اللوح بالكامل: ' + board.name);
    for (const [index, piece] of pieces.entries()) {
      if (piece.end - piece.start < 1) throw Error('التقسيم ينتج قطعة أصغر من 1 مم: ' + board.name);
      const key = board.id + '|' + piece.before + '|' + piece.after;
      let pieceId = board.id;
      if (index > 0) {
        pieceId = s.layout.partIds[key] || id(s);
        s.layout.partIds[key] = pieceId;
      }
      const p = {
        ...board,
        edges: { ...board.edges },
        [axis]: piece.start,
        [size]:
          pieces.length === 1 &&
          piece.start === board[axis] &&
          piece.end === board[axis] + board[size]
            ? board[size]
            : piece.end - piece.start,
        id: pieceId,
        sourceId: board.id,
        segmentKey: key,
        layoutKind: kind(board),
        anchor: null,
        fit: 'manual',
      };
      delete p.bounds;
      delete p.position;
      if (pieces.length > 1) {
        p.name = board.name + ' · جزء ' + (index + 1);
        if (vertical) {
          if (piece.before !== 'start') p.edges.top = false;
          if (piece.after !== 'end') p.edges.bottom = false;
        } else {
          if (piece.before !== 'start') p.edges.bottom = false;
          if (piece.after !== 'end') p.edges.top = false;
        }
      }
      panels.push(p);
    }
  }
  if (new Set(panels.map((p) => p.id)).size !== panels.length)
    throw Error('أكواد القطع الناتجة متكررة.');
  s.panels = panels;
  if (s.layout.cells?.length) {
    const areas = freeSpaces(s, true);
    for (const c of s.layout.cells) {
      if (!c.region) continue;
      const x = geometry.edge(c.region.left, 'left'),
        y = geometry.edge(c.region.bottom, 'bottom'),
        X = geometry.edge(c.region.right, 'right'),
        Y = geometry.edge(c.region.top, 'top');
      if (X <= x || Y <= y) throw Error('حدود واجهة خارجية غير صالحة.');
      const i = areas.findIndex((a) => a.id === c.space);
      if (i >= 0) areas.splice(i, 1);
      areas.push({
        id: c.space,
        number: c.regionLabel ?? (c.spaces ? 'مشتركة' : 'خارجية'),
        x,
        y,
        w: X - x,
        h: Y - y,
        bounds: c.region,
      });
    }
    s.panels.push(...cellParts(s, areas));
    for (const p of s.panels.filter(
      (p) =>
        s.frontRecess === undefined &&
        p.cellRecess === undefined &&
        ['shelf', 'divider'].includes(p.layoutKind),
    )) {
      let start = p.z;
      for (const f of s.panels.filter(
        (f) => f.layoutKind === 'cell' && f.meta?.role === 'face' && !f.meta?.sliding && f.z >= 0,
      ))
        if (
          Math.min(p.x + p.w, f.x + f.w) - Math.max(p.x, f.x) > 0.01 &&
          Math.min(p.y + p.h, f.y + f.h) - Math.max(p.y, f.y) > 0.01
        )
          start = Math.max(start, f.z + f.d + 2);
      p.d -= start - p.z;
      p.z = start;
      if (p.d <= 0) throw Error('الواجهة لا تترك عمقاً كافياً للأجزاء الداخلية.');
    }
  }
  if (s.interiorVersion === 1)
    for (const p of s.panels.filter(
      (p) =>
        !p.templatePart && p.binding !== 'fixed' && ['shelf', 'divider'].includes(p.layoutKind),
    )) {
      const rear = p.z + p.d;
      const faces = s.panels.filter(
        (f) =>
          f.meta?.role === 'face' &&
          !f.meta?.sliding &&
          f.z >= 0 &&
          Math.min(p.x + p.w, f.x + f.w) - Math.max(p.x, f.x) > 0.01 &&
          Math.min(p.y + p.h, f.y + f.h) - Math.max(p.y, f.y) > 0.01,
      );
      p.z = Math.max(p.z, ...faces.map((f) => f.z + f.d + 2));
      p.d = rear - p.z;
      if (p.d <= 0) throw Error('لا يوجد عمق كافٍ خلف الواجهة.');
    }
  if (s.designerTools?.innerDrawers.length) {
    const areas = freeSpaces(s, true);
    const raw = rawGeometry(s);
    for (const c of s.layout.cells || [])
      if (c.region) {
        const x = raw.edge(c.region.left, 'left'),
          y = raw.edge(c.region.bottom, 'bottom');
        areas.push({
          id: c.space,
          x,
          y,
          w: raw.edge(c.region.right, 'right') - x,
          h: raw.edge(c.region.top, 'top') - y,
          bounds: c.region,
        });
      }
    s.panels.push(...internalDrawerParts(s, internalDrawerAreas(s, areas)));
  }
  const slidingEdges = fitSlidingInteriors(s);
  if (s.autoEdgeVersion === 1) for (const p of s.panels) p.edges = automaticEdges(s, p);
  for (const p of s.panels) {
    if (slidingEdges.has(p.id))
      p.edges = { ...(input.panels.find((q) => q.id === p.id)?.edges ?? slidingEdges.get(p.id)) };
    const settings = s.partSettings?.[p.id] || {};
    Object.assign(p, { ...settings, edges: { ...p.edges, ...settings.edges } });
    if (settings.hinge !== undefined) {
      if (p.meta?.role !== 'face' || p.meta.drawer !== undefined || p.meta.sliding)
        throw Error('اتجاه المفصلة يخص ضلفة مفصلية فقط.');
      p.meta = { ...p.meta, hinge: settings.hinge };
    }
    if (p.legRef && p.meta?.role !== 'leg') throw Error('لا يجوز تحويل لوح إلى رجل جاهزة.');
    if (Object.hasOwn(settings, 'woodRef')) p.woodInherited = false;
    Object.assign(p, decorateWood(s, p));
  }
  for (const g of s.designerTools?.grainGroups || []) {
    const parts = g.parts.map((id) => s.panels.find((p) => p.id === id && !p.excludeFromCut));
    if (parts.some((p) => !p)) throw Error('تغيرت واجهات مجموعة العروق؛ فك المجموعة أولًا.');
    const minX = Math.min(...parts.map((p) => p.x)),
      minY = Math.min(...parts.map((p) => p.y));
    for (const p of parts) p.grainOffset = { x: p.x - minX, y: p.y - minY, z: 0 };
  }
  return s;
}
export function freeSpaces(input, resolved = false, physical = false) {
  const s = resolved ? input : resolveFreeLayout(input),
    raw = physical
      ? {
          outer: (() => {
            const p = s.panels,
              left = p.find((p) => kind(p) === 'sideL'),
              right = p.find((p) => kind(p) === 'sideR'),
              bottom = p.find((p) => kind(p) === 'bottom'),
              top = p.find((p) => kind(p) === 'top'),
              rails = p.filter((p) => kind(p) === 'rail');
            return {
              x: left ? left.x + left.w : 0,
              endX: right ? right.x : (s._lockPrevious?.W ?? s.sourceDocument?.model.W ?? s.W),
              y: bottom ? bottom.y + bottom.h : 0,
              endY: top
                ? top.y
                : rails.length
                  ? Math.max(...rails.map((p) => p.y))
                  : (s._lockPrevious?.H ?? s.sourceDocument?.model.H ?? s.H),
            };
          })(),
        }
      : rawGeometry(s),
    r = raw.outer;
  if (r.endX - r.x < 1 || r.endY - r.y < 1) return [];
  let cells = deskAreas(s) || [
    { x: r.x, y: r.y, w: r.endX - r.x, h: r.endY - r.y, bounds: { ...frame } },
  ];
  const parts = s.panels.filter((p) => ['divider', 'shelf'].includes(kind(p)));
  const tolerance = (s.layout?.gap || 0) + EPS;
  for (let pass = 0; pass < parts.length + 1; pass++) {
    let changed = false,
      next = [];
    for (const cell of cells) {
      const cutter = parts.find((p) =>
        kind(p) === 'divider'
          ? p.x > cell.x + EPS &&
            p.x + p.w < cell.x + cell.w - EPS &&
            p.y <= cell.y + tolerance &&
            p.y + p.h >= cell.y + cell.h - tolerance
          : p.y > cell.y + EPS &&
            p.y + p.h < cell.y + cell.h - EPS &&
            p.x <= cell.x + tolerance &&
            p.x + p.w >= cell.x + cell.w - tolerance,
      );
      if (!cutter) {
        next.push(cell);
        continue;
      }
      changed = true;
      const ref = cutter.sourceId || cutter.id;
      if (kind(cutter) === 'divider')
        next.push(
          { ...cell, w: cutter.x - cell.x, bounds: { ...cell.bounds, right: ref } },
          {
            ...cell,
            x: cutter.x + cutter.w,
            w: cell.x + cell.w - cutter.x - cutter.w,
            bounds: { ...cell.bounds, left: ref },
          },
        );
      else
        next.push(
          { ...cell, h: cutter.y - cell.y, bounds: { ...cell.bounds, top: ref } },
          {
            ...cell,
            y: cutter.y + cutter.h,
            h: cell.y + cell.h - cutter.y - cutter.h,
            bounds: { ...cell.bounds, bottom: ref },
          },
        );
    }
    cells = next;
    if (cells.length > 1000) throw Error('عدد الفراغات أكبر من الحد المسموح.');
    if (!changed) break;
  }
  return cells.map((c, i) => ({ ...c, id: Object.values(c.bounds).join('|'), number: i + 1 }));
}
export function createFreeCabinet(settings = {}) {
  let s = { ...newFreeDesign(), ...clone(settings), panels: [], nextId: 1 };
  s = enableLayout(s);
  for (const k of ['sideL', 'sideR', 'top', 'bottom', 'back']) s = appendFreePanel(s, k);
  return resolveFreeLayout(s);
}
export function appendFreePanel(input, k) {
  const s = enableLayout(input),
    t = s.T;
  const defs = {
    sideL: ['جنب شمال', 0, 0, 0, t, s.H, s.D, 'side'],
    sideR: ['جنب يمين', s.W - t, 0, 0, t, s.H, s.D, 'side'],
    top: ['سطح / رأس', t, s.H - t, 0, s.W - 2 * t, t, s.D, 'horizontal'],
    bottom: ['قاعدة', t, 0, 0, s.W - 2 * t, t, s.D, 'horizontal'],
    back: ['ظهر', t, t, s.D - s.B, s.W - 2 * t, s.H - 2 * t, s.B, 'vertical'],
    face: ['ضلفة / واجهة', t + 2, 2, -t, s.W - 2 * t - 4, s.H - 4, t, 'vertical'],
  };
  const v = defs[k];
  if (!v) throw Error('نوع اللوح غير صالح.');
  const p = {
    id: id(s),
    name: v[0],
    x: v[1],
    y: v[2],
    z: v[3],
    w: v[4],
    h: v[5],
    d: v[6],
    role: v[7],
    material: k === 'back' ? 'back' : 'body',
    grain: 'L',
    fit: ['top', 'bottom'].includes(k) ? 'between' : 'manual',
    anchor: k === 'face' ? null : k,
    layoutKind: k,
    edges: {
      top: ['sideL', 'sideR', 'top', 'face'].includes(k),
      bottom: ['sideL', 'sideR', 'top', 'face'].includes(k),
      left: k !== 'back',
      right: ['sideL', 'sideR', 'top', 'face'].includes(k),
    },
  };
  s.layout.boards.push(p);
  return resolveFreeLayout(s);
}
export function addSpaceBoards(input, spaceId, type, count = 1) {
  if (wholeDeskArea(input, spaceId)?.seating) throw Error('مساحة الجلوس ليست خلية تخزين.');
  if (!['shelf', 'divider'].includes(type) || !Number.isInteger(count) || count < 1 || count > 20)
    throw Error('عدد القطع يجب أن يكون من 1 إلى 20.');
  const s = enableLayout(input),
    spaces = freeSpaces(s).concat(
      freeRegions(s).filter((r) => !freeSpaces(s).some((c) => c.id === r.id)),
    ),
    space = spaceId
      ? spaces.find((c) => c.id === spaceId)
      : (() => {
          const r = rawGeometry(s).outer;
          return { x: r.x, y: r.y, w: r.endX - r.x, h: r.endY - r.y, bounds: { ...frame } };
        })();
  if (!space) throw Error('اختر فراغاً صالحاً أولاً.');
  captureRegions(s, spaces);
  if (!spaceId) {
    const isShelf = type === 'shelf',
      axis = isShelf ? 'y' : 'x',
      size = isShelf ? 'h' : 'w',
      low = isShelf ? space.y : space.x,
      high = low + (isShelf ? space.h : space.w),
      parallel = rawGeometry(s)
        .boards.filter((p) => kind(p) === type)
        .sort((a, b) => a[axis] - b[axis]);
    if (parallel.length) {
      let cursor = low,
        before = isShelf ? '$bottom' : '$left',
        best = null;
      const consider = (end, after) => {
        if (end - cursor >= count * s.T + (count + 1) * 10 && (!best || end - cursor > best.length))
          best = { start: cursor, end, before, after, length: end - cursor };
      };
      for (const p of parallel) {
        if (p[axis] > cursor) consider(p[axis], p.id);
        if (p[axis] + p[size] > cursor) {
          cursor = p[axis] + p[size];
          before = p.id;
        }
      }
      consider(high, isShelf ? '$top' : '$right');
      if (!best) throw Error('لا يوجد فراغ كافٍ لإضافة ألواح أخرى.');
      if (isShelf) {
        space.y = best.start;
        space.h = best.length;
        space.bounds.bottom = best.before;
        space.bounds.top = best.after;
      } else {
        space.x = best.start;
        space.w = best.length;
        space.bounds.left = best.before;
        space.bounds.right = best.after;
      }
    }
  }
  const length = type === 'shelf' ? space.h : space.w;
  if (length - count * s.T < (count + 1) * 10)
    throw Error('الفراغ لا يكفي للعدد المطلوب مع السمك المحدد.');
  for (let i = 1; i <= count; i++) {
    const horizontal = type === 'shelf';
    s.layout.boards.push({
      id: id(s),
      name: horizontal ? 'رف' : 'قاطع رأسي',
      x: space.x,
      y: space.y,
      z: 0,
      w: horizontal ? space.w : s.T,
      h: horizontal ? s.T : space.h,
      d: s.D,
      role: horizontal ? 'horizontal' : 'side',
      material: 'body',
      grain: 'L',
      fit: 'manual',
      anchor: null,
      layoutKind: type,
      binding: 'linked',
      autoThickness: true,
      autoDepth: true,
      bounds: { ...space.bounds },
      position: { mode: 'equal', index: i, count },
      edges: { top: false, bottom: false, left: true, right: false },
    });
  }
  const existing = new Set((input.layout?.boards || input.panels).map((p) => p.id));
  const added = new Set(s.layout.boards.filter((b) => !existing.has(b.id)).map((b) => b.id));
  const next = resolveFreeLayout(s);
  return proposeMovableFrontEdges(
    next,
    new Set(next.panels.filter((p) => added.has(p.sourceId || p.id)).map((p) => p.id)),
  );
}
export function changeAssembly(input, policy, gap) {
  const s = enableLayout(input);
  s.layout.policy = policy;
  s.layout.gap = Number(gap);
  return resolveFreeLayout(s);
}
export function selectedBoard(state, partId) {
  const p = state.panels.find((p) => p.id === partId);
  if (!p) return null;
  return state.layout?.boards.find((b) => b.id === (p.sourceId || p.id)) || p;
}
export function editFreeBoard(input, partId, patch) {
  const s = enableLayout(input),
    board = selectedBoard(s, partId);
  if (!board) throw Error('اختر لوحاً أولاً.');
  if (board.templatePart && ('role' in patch || 'fit' in patch))
    throw Error('اتجاه اللوح المولد يتبع القالب؛ استخدم إعدادات القالب أو أضف لوحًا مستقلاً.');
  if (board.cellId)
    throw Error('عدّل هذه القطعة من إعدادات الخلية للحفاظ على حسابات الصندوق والواجهة.');
  const raw = rawGeometry(s).boards.find((p) => p.id === board.id);
  const geometryKeys = Object.keys(patch).filter((k) => axes.concat(sizes).includes(k));
  if (geometryKeys.some((k) => sizes.includes(k))) {
    s.partSettings ??= {};
    for (const p of s.panels.filter((p) => (p.sourceId || p.id) === board.id))
      s.partSettings[p.id] = { ...s.partSettings[p.id], edges: { ...p.edges } };
  }
  if (geometryKeys.length) {
    for (const k of axes.concat(sizes)) board[k] = raw[k];
    board.anchor = null;
    if (
      board.bounds &&
      geometryKeys.every((k) => k === (board.role === 'horizontal' ? 'y' : 'x'))
    ) {
      const bound = board.role === 'horizontal' ? 'bottom' : 'left';
      const base = rawGeometry(s).edge(board.bounds[bound], bound);
      board.position = { mode: 'offset', value: patch[geometryKeys[0]] - base };
    } else if (
      board.bounds &&
      geometryKeys.every((k) => k === (board.role === 'horizontal' ? 'h' : 'w'))
    ) {
      board.autoThickness = false;
      board.customThickness = true;
    } else if (geometryKeys.some((k) => ['x', 'y', 'w', 'h'].includes(k))) {
      delete board.bounds;
      delete board.position;
      board.fit = 'manual';
      board.autoThickness = false;
    }
    if ('z' in patch || 'd' in patch) {
      delete board.rearDepth;
      if (board.userSettings) delete board.userSettings.rearDepth;
      board.autoDepth = false;
      board.depthOverride = true;
    }
  }
  if ((board.role === 'horizontal' && 'h' in patch) || (board.role === 'side' && 'w' in patch))
    board.customThickness = true;
  if ('role' in patch) {
    delete board.meta;
    board.anchor = null;
    delete board.bounds;
    delete board.position;
    board.layoutKind =
      patch.role === 'horizontal'
        ? 'shelf'
        : patch.role === 'side'
          ? 'divider'
          : board.material === 'back'
            ? 'back'
            : 'face';
  }
  if (board.templatePart) {
    if (geometryKeys.length) board.binding = 'fixed';
    board.userSettings = {
      ...board.userSettings,
      ...Object.fromEntries(Object.entries(patch).filter(([k]) => !axes.concat(sizes).includes(k))),
    };
  }
  Object.assign(board, clone(patch));
  if (s.designerTools?.installationType) Object.assign(s, { W: board.w, H: board.h, D: board.d });
  for (const p of s.panels.filter((p) => (p.sourceId || p.id) === board.id)) {
    const settings = s.partSettings?.[p.id];
    if (!settings) continue;
    for (const k of Object.keys(patch)) delete settings[k];
    if ('material' in patch) delete settings.materialName;
  }
  if ('material' in patch) {
    board.materialName = null;
    if (board.templatePart) board.userSettings.materialName = null;
  }
  if ('edges' in patch) {
    board.edges = { ...patch.edges };
    if (s.autoEdgeVersion === 1) {
      s.partSettings ??= {};
      s.partSettings[partId] = { ...s.partSettings[partId], edges: { ...patch.edges } };
    }
  }
  return resolveFreeLayout(s);
}
export function removeFreeBoard(input, partId) {
  const s = enableLayout(input),
    board = selectedBoard(s, partId);
  if (!board) return s;
  if (board.templatePart) {
    s.generatedDeleted = [...(s.generatedDeleted || []), board.id];
  }
  const raw = rawGeometry(s),
    before = new Map(raw.boards.map((p) => [p.id, p]));
  for (const b of s.layout.boards) {
    if (!b.bounds) continue;
    for (const key of Object.keys(frame))
      if (b.bounds[key] === board.id) {
        const p = before.get(board.id);
        b.bounds[key] =
          key === 'left' ? p.x + p.w : key === 'right' ? p.x : key === 'bottom' ? p.y + p.h : p.y;
      }
  }
  s.layout.boards = s.layout.boards.filter((p) => p.id !== board.id);
  return resolveFreeLayout(s);
}
export function duplicateFreeBoard(input, partId) {
  const s = enableLayout(input),
    board = selectedBoard(s, partId);
  if (!board) throw Error('اختر لوحاً لنسخه.');
  const raw = rawGeometry(s).boards.find((p) => p.id === board.id);
  const candidates = [
    [raw.w + 2, 0, 0],
    [-raw.w - 2, 0, 0],
    [0, raw.h + 2, 0],
    [0, -raw.h - 2, 0],
    [0, 0, raw.d + 2],
    [0, 0, -raw.d - 2],
  ].map(([dx, dy, dz]) => ({ ...raw, x: raw.x + dx, y: raw.y + dy, z: raw.z + dz }));
  const q = candidates.find(
    (v) =>
      v.x >= 0 &&
      v.y >= 0 &&
      v.z >= -s.T &&
      v.x + v.w <= s.W &&
      v.y + v.h <= s.H &&
      v.z + v.d <= s.D &&
      s.panels.every((p) => !overlaps(v, p)),
  );
  if (!q) throw Error('لا يوجد موضع خالٍ مجاور للنسخة.');
  delete q.bounds;
  delete q.position;
  q.id = id(s);
  q.name += ' — نسخة';
  q.anchor = null;
  q.fit = 'manual';
  q.autoDepth = false;
  q.autoThickness = false;
  for (const k of ['templatePart', 'templateId', 'sourceCode', 'generatedGeometry', 'userSettings'])
    delete q[k];
  q.binding = 'fixed';
  q.motionGroup = q.id;
  s.layout.boards.push(q);
  return resolveFreeLayout(s);
}
export function resizeFreeDesign(input, patch) {
  if (input.designerTools?.installationType) {
    const s = clone(input),
      b = s.layout.boards[0];
    for (const [k, dim] of [
      ['W', 'w'],
      ['H', 'h'],
      ['D', 'd'],
    ])
      if (patch[k] !== undefined) {
        s[k] = patch[k];
        b[dim] = patch[k];
      }
    if (patch.E !== undefined) s.E = patch.E;
    if (['T', 'B'].some((k) => patch[k] !== undefined && patch[k] !== s[k]))
      throw Error('سمك قطعة التركيب يتبع خامتها.');
    return resolveFreeLayout(s);
  }
  const s = enableLayout(input);
  if (s.designerTools && (s.designerTools.locks.length || s.sourceDocument))
    s._lockPrevious = { W: s.W, H: s.H };
  Object.assign(s, patch);
  return resolveFreeLayout(s);
}

/** Explicit locks retain clear support distances; old documents keep their original resizing path. */
function resolveLockedLayout(input) {
  const oldSpaces = freeSpaces(input, true, true),
    oldById = new Map(oldSpaces.map((c) => [c.id, c]));
  const s = clone(input);
  s._solvingLocks = true;
  if (s.sourceDocument) {
    const d = s.sourceDocument,
      m = d.model,
      old = createCalculationContext(d);
    const oldWidths = old.bayWidthInfo().widths,
      oldH = m.H;
    Object.assign(m, Object.fromEntries(['W', 'H', 'D', 'T', 'B', 'E'].map((k) => [k, s[k]])));
    const frame = m.frameAssembly ? createCalculationContext(d).frameBounds() : null;
    const total = frame
      ? frame.x1 - frame.x0 - (m.bays - 1) * m.T
      : m.W - (m.hasLeft ? m.T : 0) - (m.hasRight ? m.T : 0) - (m.bays - 1) * m.T;
    if (!d.template.startsWith('studyDesk')) {
      const widths = fitWidths(oldWidths, total);
      m.bayExact = widths.join(',');
      for (let i = 0; i < d.bayTiers.length; i++) {
        const tiers = d.bayTiers[i];
        if (tiers.every((t) => Number.isFinite(t.height)) && oldH !== m.H) {
          const net = frame
            ? frame.topBottom - frame.bottomTop - (tiers.length - 1) * m.T
            : m.H -
              (m.hasTop ? m.T : 0) -
              (m.hasBottom ? m.T : 0) -
              (m.baseType === 'integrated' ? m.baseHeight : 0) -
              (tiers.length - 1) * m.T;
          const heights = fitWidths(
            tiers.map((t) => t.height),
            net,
            55,
          );
          tiers.forEach((t, j) => (t.height = heights[j]));
        }
        for (let j = 0; j < tiers.length; j++) {
          const t = tiers[j],
            before = old.columnWidthInfo(i, j, oldWidths[i]).widths;
          t.columnWidths = fitWidths(before, widths[i] - (t.columns.length - 1) * m.T).join(',');
        }
      }
    }
  }
  let result = resolveFreeLayout(s),
    g = rawGeometry(result),
    changed = {};
  for (const [axis, dimension, low, high] of [
    ['x', 'W', 'left', 'right'],
    ['y', 'H', 'bottom', 'top'],
  ]) {
    const positions = {},
      sizes = {},
      fixed = {},
      eq = [],
      size = axis === 'x' ? 'w' : 'h';
    for (const p of g.boards) {
      positions[p.id] = p[axis];
      sizes[p.id] = p[size];
    }
    for (const [ref, value] of [
      ['$left', g.outer.x],
      ['$right', g.outer.endX],
      ['$bottom', g.outer.y],
      ['$top', g.outer.endY],
    ]) {
      positions[ref] = value;
      sizes[ref] = 0;
      fixed[ref] = value;
    }
    const node = (ref) => {
      if (Number.isFinite(ref)) {
        const k = '#' + ref;
        positions[k] = ref;
        sizes[k] = 0;
        fixed[k] = ref;
        return k;
      }
      if (!Object.hasOwn(positions, ref)) throw Error('دعامة قفل المقاس حُذفت؛ حرّر القفل أولًا.');
      return ref;
    };
    for (const l of result.designerTools.locks.filter((l) => l.axis === dimension)) {
      const a = node(l.bounds[low]),
        b = node(l.bounds[high]);
      eq.push([a, b, l.value + (sizes[a] || 0)]);
    }
    const solved = solveSupportLocks(positions, sizes, eq, fixed);
    // Redistribute the remaining clear intervals between constrained supports, instead of
    // giving the entire correction to the neighbour of a locked opening.
    const anchors = new Set([...Object.keys(fixed), ...eq.flatMap(([a, b]) => [a, b])]);
    const other = axis === 'x' ? ['bottom', 'top'] : ['left', 'right'],
      tracks = new Map();
    for (const cell of freeSpaces(result, true)) {
      const key = JSON.stringify(other.map((k) => cell.bounds[k])),
        cells = tracks.get(key) || [];
      cells.push(cell);
      tracks.set(key, cells);
    }
    for (const cells of [...tracks.values()].sort((a, b) => b.length - a.length)) {
      cells.sort((a, b) => a[axis] - b[axis]);
      const chains = [];
      for (const c of cells) {
        const last = chains.at(-1);
        if (last && last.at(-1).bounds[high] === c.bounds[low]) last.push(c);
        else chains.push([c]);
      }
      for (const chain of chains) {
        const nodes = [node(chain[0].bounds[low]), ...chain.map((c) => node(c.bounds[high]))];
        const stops = nodes
          .map((n, i) => (i === 0 || i === nodes.length - 1 || anchors.has(n) ? i : -1))
          .filter((i) => i >= 0);
        for (let k = 1; k < stops.length; k++) {
          const a = stops[k - 1],
            b = stops[k];
          if (b - a < 2) continue;
          const available =
            solved[nodes[b]] -
            solved[nodes[a]] -
            nodes.slice(a, b).reduce((n, id) => n + (sizes[id] || 0), 0);
          const sourceOnly = nodes
            .slice(a, b + 1)
            .every((id) => id.startsWith('$') || id.startsWith('TP_'));
          const values = fitWidths(
            chain
              .slice(a, b)
              .map((c) =>
                axis === 'x' ? (oldById.get(c.id)?.w ?? c.w) : (oldById.get(c.id)?.h ?? c.h),
              ),
            available,
            sourceOnly ? (axis === 'x' ? 65 : 55) : 10,
          );
          let cursor = solved[nodes[a]];
          for (let j = a; j < b - 1; j++) {
            cursor += (sizes[nodes[j]] || 0) + values[j - a];
            solved[nodes[j + 1]] = cursor;
          }
        }
      }
    }
    changed[axis] = solved;
  }
  const pos = (ref, side) => {
    const axis = ['left', 'right'].includes(side) ? 'x' : 'y',
      sz = axis === 'x' ? 'w' : 'h';
    if (Number.isFinite(ref)) return ref;
    const p = g.boards.find((p) => p.id === ref),
      v = changed[axis][ref];
    if (v === undefined) throw Error('مرجع قفل غير موجود.');
    return v + (['left', 'bottom'].includes(side) && p ? p[sz] : 0);
  };
  for (const b of result.layout.boards) {
    if (b.templatePart) continue;
    const axis = b.role === 'horizontal' ? 'y' : b.role === 'side' ? 'x' : null;
    if (
      !axis ||
      Math.abs(changed[axis][b.id] - (g.boards.find((p) => p.id === b.id)?.[axis] ?? 0)) < 1e-7
    )
      continue;
    if (b.bounds) {
      const lower = axis === 'x' ? 'left' : 'bottom';
      b.position = { mode: 'offset', value: changed[axis][b.id] - pos(b.bounds[lower], lower) };
    } else {
      b[axis] = changed[axis][b.id];
      b.anchor = null;
      b.binding = 'fixed';
    }
  }
  if (result.sourceDocument) {
    const d = result.sourceDocument,
      m = d.model,
      part = (id) => g.boards.find((p) => p.id === 'TP_' + id),
      x = changed.x,
      y = changed.y;
    if (d.template.startsWith('studyDesk')) {
      for (const side of ['left', 'right']) {
        const inner = part('deskPed' + (side === 'left' ? 'L' : 'R') + 'Inner');
        if (!inner) continue;
        const left = part('deskLeft'),
          right = part('deskRight');
        const width =
          side === 'left'
            ? x[inner.id] + inner.w - x[left.id]
            : x[right.id] + right.w - x[inner.id];
        m.deskCells[side].width = width;
      }
    } else {
      const bounds = [
        { value: g.outer.x, size: 0 },
        ...Array.from({ length: m.bays - 1 }, (_, i) => {
          const p = part('divider' + i);
          if (!p) throw Error('أقفال القالب تتطلب قواطيعه الأصلية.');
          return { value: x[p.id], size: p.w };
        }),
        { value: g.outer.endX, size: 0 },
      ];
      const widths = bounds.slice(1).map((b, i) => b.value - bounds[i].value - bounds[i].size);
      m.bayExact = widths.join(',');
      const baseYs = {};
      for (let i = 0; i < d.bayTiers.length; i++) {
        const tiers = d.bayTiers[i],
          ys = [
            { value: g.outer.y, size: 0 },
            ...tiers.slice(1).map((_, j) => {
              const p = part(`tierDivider_${i}_${j}`);
              return { value: y[p.id], size: p.h };
            }),
            { value: g.outer.endY, size: 0 },
          ];
        tiers.forEach((t, j) => {
          baseYs[i + ':' + j] = ys[j].value + ys[j].size;
          t.height = ys[j + 1].value - ys[j].value - ys[j].size;
          const xb = [
            { value: bounds[i].value + bounds[i].size, size: 0 },
            ...t.columns.slice(1).map((_, k) => {
              const p = part(`subDivider_${i}_${j}_${k}`);
              return { value: x[p.id], size: p.w };
            }),
            { value: bounds[i + 1].value, size: 0 },
          ];
          t.columnWidths = xb
            .slice(1)
            .map((b, k) => b.value - xb[k].value - xb[k].size)
            .join(',');
        });
      }
      for (const p of g.boards.filter((p) => p.meta?.slotId !== undefined)) {
        const r = p.templateId?.match(/^shelf_b(\d+)t(\d+)c(\d+)_/);
        if (!r) continue;
        const c = d.bayTiers[+r[1]][+r[2]].columns[+r[3]];
        c.shelfSlots ??= g.boards
          .filter((q) => q.templateId?.startsWith(`shelf_b${r[1]}t${r[2]}c${r[3]}_`))
          .map((q) => ({ id: q.meta.slotId, pos: null }));
        const slot = c.shelfSlots.find((sl) => sl.id === p.meta.slotId),
          base = baseYs[r[1] + ':' + r[2]];
        if (
          slot &&
          (slot.pos !== null ||
            Math.abs(y[p.id] - p.y) > 1e-7 ||
            Math.abs(base - p.meta.baseY) > 1e-7)
        )
          slot.pos = y[p.id] + p.h / 2 - base;
      }
    }
  }
  result = resolveFreeLayout(result);
  g = rawGeometry(result);
  for (const l of result.designerTools.locks) {
    const [a, b] = l.axis === 'W' ? ['left', 'right'] : ['bottom', 'top'];
    const actual = g.edge(l.bounds[b], b) - g.edge(l.bounds[a], a);
    if (Math.abs(actual - l.value) > 0.011)
      throw Error('تعذر الحفاظ على قفل المقاس؛ لم يُعتمد التعديل.');
  }
  delete result._solvingLocks;
  delete result._lockPrevious;
  return result;
}
export function setCellDimension(input, spaceId, axis, value, locked = true) {
  if (!['W', 'H'].includes(axis) || !Number.isFinite(value) || value < 10)
    throw Error('مقاس الخلية غير صالح.');
  const s = enableLayout(input),
    area = freeRegions(s)
      .concat(freeSpaces(s))
      .find((c) => c.id === spaceId);
  if (!area || area.seating) throw Error('اختر خلية تخزين صالحة.');
  const tools = designerTools(s),
    id = spaceId + '::' + axis;
  tools.locks = tools.locks.filter((l) => !(l.axis === axis && lockMatchesArea(l, area)));
  tools.locks.push({ id, space: spaceId, bounds: clone(area.bounds), axis, value });
  const out = resolveFreeLayout(s);
  if (!locked) out.designerTools.locks = out.designerTools.locks.filter((l) => l.id !== id);
  return out;
}
export function clearCellLocks(input, spaceId) {
  const s = clone(input),
    area = freeRegions(s)
      .concat(freeSpaces(s))
      .find((a) => a.id === spaceId);
  if (s.designerTools)
    s.designerTools.locks = s.designerTools.locks.filter(
      (l) => l.space !== spaceId && !lockMatchesArea(l, area),
    );
  return resolveFreeLayout(s);
}
export function layoutPreview(before, after) {
  const old = new Map(before.panels.map((p) => [p.id, p]));
  return {
    before: before.panels.length,
    after: after.panels.length,
    splitSources:
      after.layout?.boards.filter((b) => after.panels.filter((p) => p.sourceId === b.id).length > 1)
        .length || 0,
    changed: after.panels.filter((p) => {
      const prev = old.get(p.id);
      return !prev || axes.concat(sizes).some((k) => Math.abs(prev[k] - p[k]) > EPS);
    }),
  };
}
export function fitInteriorDepths(input) {
  const s = enableLayout(input),
    geometry = rawGeometry(s),
    back = geometry.boards.filter((p) => kind(p) === 'back');
  if (!back.length) throw Error('لا يوجد ظهر لضبط العمق عليه.');
  const limit = Math.min(...back.map((p) => p.z)) - (s.rearClearance ?? 2);
  for (const b of s.layout.boards)
    if (['shelf', 'divider'].includes(kind(b))) {
      const p = geometry.boards.find((p) => p.id === b.id);
      b.z = p.z;
      b.d = Math.min(p.d, limit - p.z);
      b.autoDepth = false;
    }
  return resolveFreeLayout(s);
}
export function detachFreeSegments(input, partId) {
  const s = enableLayout(input),
    board = selectedBoard(s, partId);
  if (!board) return s;
  const segments = resolveFreeLayout(s).panels.filter((p) => p.sourceId === board.id);
  s.layout.boards = s.layout.boards.flatMap((b) =>
    b.id !== board.id
      ? [b]
      : segments.map((p) => {
          const q = {
            ...p,
            edges: { ...p.edges },
            autoDepth: false,
            autoThickness: false,
            anchor: null,
            fit: 'manual',
          };
          delete q.bounds;
          delete q.position;
          delete q.sourceId;
          delete q.segmentKey;
          return q;
        }),
  );
  return resolveFreeLayout(s);
}
export function independentShelves(input) {
  let s = clone(input);
  if (!s.layout) return s;
  const groups = s.layout.boards.filter(
    (b) => kind(b) === 'shelf' && s.panels.filter((p) => p.sourceId === b.id).length > 1,
  );
  for (const b of groups) {
    const raw = rawGeometry(s),
      pieces = s.panels.filter((p) => p.sourceId === b.id);
    const original = { ...b };
    s = detachFreeSegments(s, b.id);
    for (const p of pieces) {
      const board = s.layout.boards.find((x) => x.id === p.id),
        keys = p.segmentKey.split('|'),
        bottom = original.bounds?.bottom ?? '$bottom',
        top = original.bounds?.top ?? '$top';
      board.bounds = {
        left: keys[1] === 'start' ? (original.bounds?.left ?? '$left') : keys[1],
        right: keys[2] === 'end' ? (original.bounds?.right ?? '$right') : keys[2],
        bottom,
        top,
      };
      board.position = { mode: 'offset', value: p.y - raw.edge(bottom, 'bottom') };
      board.independent = true;
    }
  }
  return resolveFreeLayout(s);
}
export function configureCell(input, space, settings) {
  const desk = wholeDeskArea(input, space);
  if (desk && settings.mode !== 'sliding' && !input.layout?.cells?.some((c) => c.space === space))
    return resolveFreeLayout(updateDeskCell(input, desk, settings));
  const s = enableLayout(input);
  s.layout.version = Math.max(s.layout.version, 2);
  if (
    settings.clearanceVersion === 2 ||
    ['handle', 'handleSize', 'handlePosition'].some((k) => k in settings)
  )
    s.layout.version = Math.max(s.layout.version, 4);
  s.layout.cells ||= [];
  const area = freeSpaces(s)
    .concat(freeRegions(s))
    .find((c) => c.id === space);
  if (!area) throw Error('اختر خلية صالحة.');
  if (settings.mode === 'sliding') {
    s.partSettings ??= {};
    for (const p of input.panels.filter(
      (p) =>
        ['shelf', 'divider'].includes(p.layoutKind) &&
        Math.min(p.x + p.w, area.x + area.w) - Math.max(p.x, area.x) > 0.01 &&
        Math.min(p.y + p.h, area.y + area.h) - Math.max(p.y, area.y) > 0.01,
    ))
      s.partSettings[p.id] = { ...s.partSettings[p.id], edges: { ...p.edges } };
  }

  const sourceFaces = s.panels.filter(
    (p) =>
      p.templatePart &&
      p.meta?.role === 'face' &&
      (area.sourceFaces
        ? area.sourceFaces.includes(p.id)
        : (p.x + p.w / 2 >= area.x &&
            p.x + p.w / 2 <= area.x + area.w &&
            p.y + p.h / 2 >= area.y &&
            p.y + p.h / 2 <= area.y + area.h) ||
          (area.x + area.w / 2 >= p.x &&
            area.x + area.w / 2 <= p.x + p.w &&
            area.y + area.h / 2 >= p.y &&
            area.y + area.h / 2 <= p.y + p.h)),
  );
  for (const face of sourceFaces) {
    if (
      face.x < area.x - s.T - 0.1 ||
      face.x + face.w > area.x + area.w + s.T + 0.1 ||
      face.y < area.y - s.T - 0.1 ||
      face.y + face.h > area.y + area.h + s.T + 0.1
    )
      throw Error('الواجهة تغطي أكثر من خلية؛ اختر المساحة خلف الواجهة كاملة أولاً.');
    s.generatedDeleted = [
      ...new Set([
        ...(s.generatedDeleted || []),
        ...s.panels
          .filter((p) => p.id === face.id || p.motionGroup === face.motionGroup)
          .map((p) => p.id),
      ]),
    ];
  }
  const i = s.layout.cells.findIndex((c) => c.space === space);
  if (settings.mode === 'open') {
    if (i >= 0) s.layout.cells.splice(i, 1);
  } else {
    const c = {
      ...(i >= 0 ? s.layout.cells[i] : { id: 'C' + (s.layout.nextCellId || 1), space }),
      ...settings,
    };
    if (!['door', 'sliding'].includes(c.mode)) delete c.spaces;
    if (i < 0) {
      s.layout.nextCellId = (s.layout.nextCellId || 1) + 1;
      s.layout.cells.push(c);
    } else s.layout.cells[i] = c;
  }
  captureRegions(s, freeSpaces(input).concat(freeRegions(input)));
  return resolveFreeLayout(s);
}
export function configureBack(input, settings) {
  const s = enableLayout(input);
  s.layout.version = Math.max(s.layout.version, 2);
  s.backConfig = { mode: 'overlay', groove: 8, setback: 10, ...settings };
  if (s.sourceDocument || s.bodyConfig)
    return configureBody(s, {
      hasBack: settings.mode === 'none' ? 'no' : 'yes',
      back: settings.mode === 'groove' ? 'groove' : 'overlay',
      groove: s.backConfig.groove,
      setback: s.backConfig.setback,
    });
  if (
    !['overlay', 'groove', 'none'].includes(s.backConfig.mode) ||
    !Number.isFinite(s.backConfig.groove) ||
    (s.backConfig.mode === 'groove' && (s.backConfig.groove <= 0 || s.backConfig.groove >= s.T)) ||
    !Number.isFinite(s.backConfig.setback) ||
    s.backConfig.setback < 0 ||
    s.backConfig.setback + s.B >= s.D - 20
  )
    throw Error('إعدادات الظهر أو المجرى غير صالحة.');
  if (
    s.backConfig.mode === 'groove' &&
    !['sideL', 'sideR', 'top', 'bottom'].every((k) => s.layout.boards.some((b) => kind(b) === k))
  )
    throw Error('الظهر داخل مجرى يحتاج جانبين ورأسًا وقاعدة.');
  if (s.backConfig.mode === 'none')
    s.layout.boards = s.layout.boards.filter((b) => kind(b) !== 'back');
  else if (!s.layout.boards.some((b) => kind(b) === 'back'))
    return configureBack(appendFreePanel(s, 'back'), settings);
  return resolveFreeLayout(s);
}

export function isGrooveJoint(state, a, b) {
  if (drawerGrooveJoint(a, b)) return true;
  if (state.backConfig?.mode !== 'groove') return false;
  const back = [a, b].find((p) => p.layoutKind === 'back'),
    other = back === a ? b : a;
  if (!back || !['sideL', 'sideR', 'top', 'bottom'].includes(other.layoutKind)) return false;
  const expected = deriveFreePanel(state, { anchor: 'back' });
  return ['x', 'y', 'z', 'w', 'h', 'd'].every((k) => Math.abs(back[k] - expected[k]) <= EPS);
}

export function setAssemblyClearances(input, frontRecess = 0) {
  const s = enableLayout(input);
  s.layout.version = Math.max(s.layout.version, 3);
  s.rearClearance = input.rearClearance ?? 0;
  s.frontRecess = frontRecess;
  for (const b of s.layout.boards) delete b.depthOverride;
  return resolveFreeLayout(s);
}
export function configureSharedFront(input, ids, settings) {
  let s = enableLayout(input);
  const union = combinedSpace(freeSpaces(s), ids, s);
  if (settings.mode === 'sliding') {
    s.partSettings ??= {};
    for (const p of input.panels.filter(
      (p) =>
        ['shelf', 'divider'].includes(p.layoutKind) &&
        Math.min(p.x + p.w, union.x + union.w) - Math.max(p.x, union.x) > 0.01 &&
        Math.min(p.y + p.h, union.y + union.h) - Math.max(p.y, union.y) > 0.01,
    ))
      s.partSettings[p.id] = { ...s.partSettings[p.id], edges: { ...p.edges } };
  }

  if (settings.mode === 'sliding')
    for (const r of freeRegions(input).filter((r) => r.sourceFaces?.length)) {
      const overlap =
        Math.min(r.x + r.w, union.x + union.w) - Math.max(r.x, union.x) > 0.01 &&
        Math.min(r.y + r.h, union.y + union.h) - Math.max(r.y, union.y) > 0.01;
      if (!overlap) continue;
      if (
        r.x < union.x - 0.02 ||
        r.y < union.y - 0.02 ||
        r.x + r.w > union.x + union.w + 0.02 ||
        r.y + r.h > union.y + union.h + 0.02
      )
        throw Error('حدد كامل المساحة خلف الواجهة القديمة قبل استبدالها بجرار.');
      s = configureCell(s, r.id, { mode: 'open' });
    }
  if (
    s.layout.cells?.some(
      (c) => c.spaces?.some((id) => ids.includes(id)) && !c.spaces.every((id) => ids.includes(id)),
    )
  )
    throw Error('فك الواجهة المشتركة الحالية أولاً.');
  s.layout.version = Math.max(s.layout.version, settings.clearanceVersion === 2 ? 4 : 3);
  s.layout.cells = (s.layout.cells || []).filter(
    (c) => !(c.spaces || [c.space]).some((id) => ids.includes(id)),
  );
  s.layout.cells.push({
    id: 'C' + (s.layout.nextCellId || 1),
    space: ids[0],
    spaces: [...ids],
    ...settings,
    mode: settings.mode === 'sliding' ? 'sliding' : 'door',
  });
  s.layout.nextCellId = (s.layout.nextCellId || 1) + 1;
  captureRegions(s, freeSpaces(input));
  return resolveFreeLayout(s);
}
export function removeSharedFront(input, ids) {
  const s = enableLayout(input);
  s.layout.cells = (s.layout.cells || []).filter((c) => !c.spaces?.some((id) => ids.includes(id)));
  return resolveFreeLayout(s);
}

function captureRegions(s, spaces) {
  for (const c of s.layout.cells || []) {
    if (c.region) {
      s.layout.version = Math.max(s.layout.version, 5);
      continue;
    }
    const members = (c.spaces || [c.space]).map((id) => spaces.find((a) => a.id === id));
    if (members.some((x) => !x)) continue;
    const lo = (k) => members.reduce((a, b) => (a[k] < b[k] ? a : b)),
      hi = (k, size) => members.reduce((a, b) => (a[k] + a[size] > b[k] + b[size] ? a : b));
    c.regionLabel = members.map((c) => c.number).join('+');
    c.region = {
      left: lo('x').bounds.left,
      right: hi('x', 'w').bounds.right,
      bottom: lo('y').bounds.bottom,
      top: hi('y', 'h').bounds.top,
    };
    s.layout.version = Math.max(5, s.layout.version);
  }
}
export function addCellShelves(input, space, count, recess) {
  if (wholeDeskArea(input, space)?.seating) throw Error('مساحة الجلوس ليست خلية تخزين.');
  if (!Number.isFinite(recess) || recess < 0 || recess >= input.D)
    throw Error('ارتداد الرف غير صالح.');
  let s = addSpaceBoards(input, space, 'shelf', count);
  const before = new Set((input.layout?.boards || input.panels).map((p) => p.id));
  for (const b of s.layout.boards)
    if (!before.has(b.id) && b.layoutKind === 'shelf') b.cellRecess = recess;
  s.layout.version = Math.max(5, s.layout.version);
  return resolveFreeLayout(s);
}

export function freeRegions(input) {
  const raw = rawGeometry(input);
  const regions = (input.layout?.cells || [])
    .filter((c) => c.region)
    .map((c) => {
      const x = raw.edge(c.region.left, 'left'),
        y = raw.edge(c.region.bottom, 'bottom'),
        X = raw.edge(c.region.right, 'right'),
        Y = raw.edge(c.region.top, 'top');
      return { id: c.space, x, y, w: X - x, h: Y - y, bounds: c.region, number: 'واجهة خارجية' };
    });
  const desk = deskAreas(input);
  if (desk) return regions.concat(desk.filter((a) => !a.seating));
  const groups = new Map();
  for (const p of input.panels.filter(
    (p) => p.templatePart && p.meta?.role === 'face' && !p.meta.blindFixed,
  )) {
    const key = p.meta.bay ?? p.id;
    const list = groups.get(key) || [];
    list.push(p);
    groups.set(key, list);
  }
  const leaves = freeSpaces(input);
  for (const [key, faces] of groups) {
    const members = leaves.filter((c) =>
      input.sourceDocument?.model.blindCorner
        ? faces.some(
            (p) =>
              Math.min(c.x + c.w, p.x + p.w) - Math.max(c.x, p.x) > 0.1 &&
              Math.min(c.y + c.h, p.y + p.h) - Math.max(c.y, p.y) > 0.1,
          )
        : c.x + c.w / 2 >= Math.min(...faces.map((p) => p.x)) &&
          c.x + c.w / 2 <= Math.max(...faces.map((p) => p.x + p.w)) &&
          c.y + c.h / 2 >= Math.min(...faces.map((p) => p.y)) &&
          c.y + c.h / 2 <= Math.max(...faces.map((p) => p.y + p.h)),
    );
    if (!members.length) continue;
    const left = members.reduce((a, b) => (a.x < b.x ? a : b)),
      right = members.reduce((a, b) => (a.x + a.w > b.x + b.w ? a : b)),
      bottom = members.reduce((a, b) => (a.y < b.y ? a : b)),
      top = members.reduce((a, b) => (a.y + a.h > b.y + b.h ? a : b));
    regions.push({
      id: 'SOURCE_' + key,
      number: 'خلف واجهة القالب ' + key,
      sourceFaces: faces.map((p) => p.id),
      x: left.x,
      y: bottom.y,
      w: right.x + right.w - left.x,
      h: top.y + top.h - bottom.y,
      bounds: {
        left: left.bounds.left,
        right: right.bounds.right,
        bottom: bottom.bounds.bottom,
        top: top.bounds.top,
      },
    });
  }
  return regions;
}

export function fromCabinetDocument(document, name = 'وحدة من قالب') {
  const m = document.model;
  return resolveFreeLayout({
    ...newFreeDesign(),
    name,
    W: m.W,
    H: m.H,
    D: m.D,
    T: m.T,
    B: m.B,
    E: m.E,
    sourceDocument: clone(document),
    ...(m.interiorRearGap !== undefined ? { rearClearance: m.interiorRearGap } : {}),
    ...(m.fitting ? { fitting: clone(m.fitting) } : {}),
    ...(m.materialSet ? { materialSet: clone(m.materialSet) } : {}),
    ...(m.accessorySet ? { accessorySet: clone(m.accessorySet) } : {}),
    ...(m.appearance ? { appearance: clone(m.appearance) } : {}),
    layout: { version: 6, policy: 'divider-continuous', gap: 0, boards: [], partIds: {} },
  });
}
export function configureBody(input, settings) {
  const s = enableLayout(input);
  if (settings.interiorRearGap !== undefined) s.rearClearance = settings.interiorRearGap;
  if (Object.hasOwn(settings, 'assembly') && !Object.hasOwn(settings, 'frameAssembly')) {
    if (s.sourceDocument) delete s.sourceDocument.model.frameAssembly;
    if (s.bodyConfig) delete s.bodyConfig.frameAssembly;
  }
  if (s.sourceDocument) Object.assign(s.sourceDocument.model, settings);
  else {
    if (!s.bodyConfig)
      s.layout.boards = s.layout.boards.filter((b) => !frameKinds.includes(kind(b)));
    s.bodyConfig = {
      hasLeft: true,
      hasRight: true,
      hasTop: true,
      hasBottom: true,
      openTop: false,
      assembly: 'sides',
      baseType: 'none',
      baseHeight: 100,
      baseRecess: 50,
      rail: 80,
      extraRails: 0,
      hasBack: 'yes',
      back: s.backConfig?.mode === 'groove' ? 'groove' : 'overlay',
      groove: s.backConfig?.groove ?? 8,
      setback: s.backConfig?.setback ?? 10,
      backSections: 1,
      interiorRearGap: s.rearClearance ?? 0,
      ...s.bodyConfig,
      ...settings,
    };
  }
  s.layout.version = 6;
  return resolveFreeLayout(s);
}
export function setPartSettings(input, id, patch) {
  const s = enableLayout(input);
  if (!s.panels.some((p) => p.id === id)) throw Error('القطعة غير موجودة.');
  s.partSettings ??= {};
  validatePartSettings(patch);
  s.partSettings[id] = {
    ...s.partSettings[id],
    ...clone(patch),
    ...(patch.edges ? { edges: { ...s.partSettings[id]?.edges, ...patch.edges } } : {}),
  };
  s.layout.version = 6;
  return resolveFreeLayout(s);
}
export function setBoardBinding(input, id, mode, spaceId) {
  if (!['fixed', 'linked'].includes(mode)) throw Error('ارتباط قطعة غير صالح.');
  const s = enableLayout(input),
    board = selectedBoard(s, id);
  if (!board || board.cellId) throw Error('اختر لوحًا مستقلاً.');
  if (mode === 'fixed') {
    const p = logicalBoards(s).find((p) => p.id === board.id);
    Object.assign(board, Object.fromEntries(axes.concat(sizes).map((k) => [k, p[k]])));
    board.anchor = null;
    board.fit = 'manual';
    board.autoDepth = false;
    delete board.bounds;
    delete board.position;
    board.binding = 'fixed';
  } else {
    if (board.templatePart) {
      board.binding = 'linked';
    } else {
      if (!['shelf', 'divider'].includes(kind(board)))
        throw Error('الربط بالخلية متاح للرف والقاطع؛ بقية ألواح الجسم تتبع إعدادات التجميع.');
      const g = rawGeometry(s),
        p = g.boards.find((p) => p.id === board.id),
        inferred = { ...frame };
      const dividers = g.boards.filter(
          (b) => b.id !== board.id && kind(b) === 'divider' && b.y <= p.y && b.y + b.h >= p.y + p.h,
        ),
        shelves = g.boards.filter(
          (b) => b.id !== board.id && kind(b) === 'shelf' && b.x <= p.x && b.x + b.w >= p.x + p.w,
        );
      const nearest = (a, test, axis, descending) =>
        a.filter(test).sort((a, b) => (descending ? b[axis] - a[axis] : a[axis] - b[axis]))[0];
      inferred.left = nearest(dividers, (b) => b.x + b.w <= p.x + EPS, 'x', true)?.id || frame.left;
      inferred.right =
        nearest(dividers, (b) => b.x >= p.x + p.w - EPS, 'x', false)?.id || frame.right;
      inferred.bottom =
        nearest(shelves, (b) => b.y + b.h <= p.y + EPS, 'y', true)?.id || frame.bottom;
      inferred.top = nearest(shelves, (b) => b.y >= p.y + p.h - EPS, 'y', false)?.id || frame.top;
      const chosen = freeSpaces(s).find((c) => c.id === spaceId),
        bounds = { ...(chosen?.bounds || inferred) };
      for (const k of Object.keys(frame)) if (bounds[k] === board.id) bounds[k] = inferred[k];
      const cell = { x: g.edge(bounds.left, 'left'), y: g.edge(bounds.bottom, 'bottom') };
      board.bounds = bounds;
      board.position = {
        mode: 'offset',
        value: board.role === 'horizontal' ? p.y - cell.y : p.x - cell.x,
      };
      board.autoDepth = true;
      board.binding = 'linked';
    }
  }
  return resolveFreeLayout(s);
}

/** A movable front is not a structural cover for an exposed shelf edge.
 * Called only by new-piece/new-template actions or an explicit proposal, never on opening old data. */
export function proposeMovableFrontEdges(input, onlyIds = null) {
  if (input.autoEdgeVersion !== 1) return input;
  const s = clone(input),
    uncovered = {
      ...s,
      panels: s.panels.filter((p) => !(p.meta?.role === 'face' && !p.meta?.blindFixed)),
    };
  for (const p of s.panels) {
    if (onlyIds && !onlyIds.has(p.id)) continue;
    if (
      !['shelf', 'divider'].includes(p.layoutKind) &&
      !['shelf', 'divider'].includes(p.meta?.role)
    )
      continue;
    const nativeOverride = s.sourceDocument?.overrides?.[(p.sourceId || p.id).replace(/^TP_/, '')];
    if (nativeOverride && ['sides', 'l', 'w'].some((k) => Object.hasOwn(nativeOverride, k)))
      continue;
    const proposed = automaticEdges(uncovered, p);
    for (const key of ['top', 'bottom', 'left', 'right'])
      if (
        proposed[key] &&
        !p.edges[key] &&
        !Object.hasOwn(s.partSettings?.[p.id]?.edges || {}, key)
      ) {
        s.partSettings ??= {};
        s.partSettings[p.id] ??= {};
        s.partSettings[p.id].edges = { ...s.partSettings[p.id].edges, [key]: true };
      }
  }
  return resolveFreeLayout(s);
}
