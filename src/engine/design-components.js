import { validateDesignOptions } from '../domain/design-options.js';
import { setSelectedDoorHinge } from './door-selection.js';
import { internalDrawerForArea } from './internal-drawers.js';
import { designerTools, newDesignerId, validateDesignerTools } from '../domain/designer-tools.js';
import {
  freeSpaces,
  freeRegions,
  configureCell,
  addSpaceBoards,
  resolveFreeLayout,
} from './free-layout.js';
import { cellConfigurations } from './cell-configuration.js';

const areaFor = (s, id) =>
  freeRegions(s)
    .concat(freeSpaces(s))
    .find((a) => a.id === id);
export function captureComponent(s, spaceId, name) {
  const area = areaFor(s, spaceId);
  if (!area || area.seating) throw Error('اختر خلية تخزين لحفظ مكوّن.');
  const config = cellConfigurations(s, spaceId)[0] || { mode: 'open' };
  const shelves = s.panels.filter(
    (p) =>
      p.layoutKind === 'shelf' &&
      p.x >= area.x - 0.01 &&
      p.x + p.w <= area.x + area.w + 0.01 &&
      p.y > area.y + 0.01 &&
      p.y + p.h < area.y + area.h - 0.01,
  );
  if (
    s.panels.some(
      (p) =>
        p.layoutKind === 'divider' &&
        p.x > area.x + 0.01 &&
        p.x + p.w < area.x + area.w - 0.01 &&
        p.y < area.y + area.h &&
        p.y + p.h > area.y,
    )
  )
    throw Error('احفظ مكوّن كل خلية على حدة؛ هذه المساحة تحتوي قواطيع رأسية داخلية.');
  const internal =
    s.designerTools?.innerDrawers.filter(
      (q) =>
        q.space === spaceId ||
        ['left', 'right', 'bottom', 'top'].every((k) => q.bounds[k] === area.bounds[k]),
    ) || [];
  const inner = internal[0] ? structuredClone(internal[0]) : undefined;
  if (inner) for (const k of ['id', 'space', 'bounds']) delete inner[k];
  const nested = (s.designerTools?.innerDrawers || []).some(
    (q) =>
      !internal.includes(q) &&
      (() => {
        const a = areaFor(s, q.space);
        return (
          a &&
          a.x >= area.x - 0.01 &&
          a.x + a.w <= area.x + area.w + 0.01 &&
          a.y >= area.y - 0.01 &&
          a.y + a.h <= area.y + area.h + 0.01
        );
      })(),
  );
  if (nested)
    throw Error(
      'احفظ مكوّن الأدراج الداخلية من خليّتها نفسها؛ لا تُهمل تجهيزًا متداخلًا عند الحفظ.',
    );
  const cfg = structuredClone(config);
  const vertical =
    s.drawerVerticalMin ?? s.sourceDocument?.model.drawerVerticalMin ?? config.drawerVerticalMin;
  if (vertical === 20) cfg.drawerVerticalMin = 20;
  if (inner && vertical === 20) inner.drawerVerticalMin = 20;
  const faces = s.panels
    .filter(
      (p) =>
        p.meta?.role === 'face' &&
        p.meta.drawer === undefined &&
        !p.meta.sliding &&
        p.x + p.w / 2 >= area.x &&
        p.x + p.w / 2 <= area.x + area.w &&
        p.y + p.h / 2 >= area.y &&
        p.y + p.h / 2 <= area.y + area.h,
    )
    .sort((a, b) => a.x - b.x);
  const leafHinges = faces.some((p) => s.partSettings?.[p.id]?.hinge !== undefined)
    ? faces.map((p) => p.meta.hinge)
    : null;
  for (const key of [
    'id',
    'space',
    'spaces',
    'region',
    'ownerId',
    'sourceFaces',
    'width',
    'deskSide',
  ])
    delete cfg[key];
  return {
    version: 1,
    id: 'CMP_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
    name: name.trim(),
    settings: cfg,
    ...(leafHinges ? { leafHinges } : {}),
    shelves: shelves.length,
    recess: shelves[0]?.z ?? 0,
    shelfPattern: shelves
      .sort((a, b) => a.y - b.y)
      .map((p) => ({ ratio: (p.y + p.h / 2 - area.y) / area.h, recess: p.z })),
    ...(inner ? { innerDrawers: inner } : {}),
  };
}
export function validateComponent(c) {
  if (c?.settings) validateDesignOptions(c.settings);
  if (c?.innerDrawers) validateDesignOptions(c.innerDrawers);
  if (
    c?.leafHinges &&
    (c.settings?.mode !== 'door' ||
      !Array.isArray(c.leafHinges) ||
      c.leafHinges.length !== (c.settings.doors || 1) ||
      c.leafHinges.some((h) => !['left', 'right'].includes(h)))
  )
    throw Error('اتجاهات ضلف المكون غير صالحة.');
  if (
    !c ||
    c.version !== 1 ||
    typeof c.id !== 'string' ||
    typeof c.name !== 'string' ||
    !c.name.trim() ||
    c.name.length > 120 ||
    !['open', 'door', 'drawer', 'sliding'].includes(c.settings?.mode) ||
    !Number.isInteger(c.shelves) ||
    c.shelves < 0 ||
    c.shelves > 20 ||
    !Number.isFinite(c.recess) ||
    c.recess < 0
  )
    throw Error('مكوّن داخلي غير صالح.');
  if (
    c.shelfPattern &&
    (!Array.isArray(c.shelfPattern) ||
      c.shelfPattern.length !== c.shelves ||
      c.shelfPattern.some(
        (p) =>
          !Number.isFinite(p.ratio) ||
          p.ratio <= 0 ||
          p.ratio >= 1 ||
          !Number.isFinite(p.recess) ||
          p.recess < 0,
      ))
  )
    throw Error('نسب أرفف المكوّن غير صالحة.');
  if (c.innerDrawers)
    validateDesignerTools({
      designerTools: {
        version: 1,
        locks: [],
        grainGroups: [],
        innerDrawers: [
          {
            ...c.innerDrawers,
            id: 'test',
            space: 'test',
            bounds: { left: '$left', right: '$right', bottom: '$bottom', top: '$top' },
          },
        ],
      },
    });
  return structuredClone(c);
}
export function applyComponent(input, spaceId, component) {
  const c = validateComponent(component),
    s = structuredClone(input),
    area = areaFor(s, spaceId);
  if (!area || area.seating) throw Error('اختر خلية تخزين.');
  if (
    c.shelves &&
    s.panels.some(
      (p) =>
        ['shelf', 'divider'].includes(p.layoutKind) &&
        p.x < area.x + area.w - 0.01 &&
        p.x + p.w > area.x + 0.01 &&
        p.y > area.y + 0.01 &&
        p.y + p.h < area.y + area.h - 0.01,
    )
  )
    throw Error('المكوّن يتضمن أرففًا؛ اختر فراغًا خاليًا من التقسيمات الداخلية لمنع التكرار.');
  let out = configureCell(s, spaceId, {
    ...c.settings,
    ...(s.materialSet
      ? {
          thickness: s.materialSet.front.T,
          drawerT: (s.materialSet.drawers || s.materialSet.body).T,
          bottomT: s.materialSet.bottom.T,
        }
      : {}),
    clearanceVersion: 2,
  });
  if (c.shelves) {
    out = addSpaceBoards(out, spaceId, 'shelf', c.shelves);
    for (const [index, b] of out.layout.boards
      .filter((b) => !s.layout.boards.some((p) => p.id === b.id) && b.layoutKind === 'shelf')
      .entries()) {
      b.cellRecess = c.shelfPattern?.[index].recess ?? c.recess;
      if (c.shelfPattern?.[index])
        b.position = { mode: 'offset', value: area.h * c.shelfPattern[index].ratio - b.h / 2 };
    }
    out = resolveFreeLayout(out);
  }
  designerTools(out);
  if (c.innerDrawers) out = setInternalDrawers(out, spaceId, c.innerDrawers);
  if (c.leafHinges) {
    const faces = out.panels
      .filter(
        (p) =>
          p.cellSpace === spaceId &&
          p.meta?.role === 'face' &&
          p.meta.drawer === undefined &&
          !p.meta.sliding,
      )
      .sort((a, b) => a.x - b.x);
    if (faces.length !== c.leafHinges.length)
      throw Error('تعذر مطابقة ضلف المكون؛ لم يطبق التعديل.');
    for (let i = 0; i < faces.length; i++)
      out = setSelectedDoorHinge(out, faces[i].id, c.leafHinges[i]);
  }
  return out;
}
export function setInternalDrawers(input, spaceId, config) {
  const s = structuredClone(input),
    area = areaFor(s, spaceId);
  if (!area || area.seating) throw Error('اختر مساحة خلف ضلفة.');
  const tools = designerTools(s),
    old = internalDrawerForArea(s, area);
  tools.innerDrawers = tools.innerDrawers.filter((d) => d.id !== old?.id);
  if (config)
    tools.innerDrawers.push({
      ...structuredClone(config),
      id: old?.id || newDesignerId(s, 'ID_'),
      space: spaceId,
      bounds: structuredClone(area.bounds),
    });
  return resolveFreeLayout(s);
}
export function setGrainGroup(input, ids, axis) {
  const s = structuredClone(input),
    tools = designerTools(s),
    parts = ids.map((id) => s.panels.find((p) => p.id === id));
  if (ids.length < 2 || parts.some((p) => !p || p.meta?.role !== 'face' || p.excludeFromCut))
    throw Error('حدد واجهتين مطلوب قصهما على الأقل باستخدام Ctrl.');
  if (!['L', 'W'].includes(axis)) throw Error('اتجاه ترتيب مجموعة غير صالح.');
  const first = parts[0],
    cross = (p) =>
      axis === 'L'
        ? p.w - s.E * (+!!p.edges.left + +!!p.edges.right)
        : p.h - s.E * (+!!p.edges.top + +!!p.edges.bottom);
  if (
    parts.some(
      (p) =>
        (p.woodRef?.code || p.materialName || p.material) !==
          (first.woodRef?.code || first.materialName || first.material) ||
        p.d !== first.d ||
        p.grain !== first.grain ||
        Math.abs(cross(p) - cross(first)) > 1e-5,
    )
  )
    throw Error('اختر واجهات متوافقة في الخامة والسمك والعروق والمقاس العرضي.');
  const ordered = parts.sort((a, b) => (axis === 'L' ? a.y - b.y : a.x - b.x));
  tools.grainGroups = tools.grainGroups.filter((g) => !g.parts.some((id) => ids.includes(id)));
  tools.grainGroups.push({
    id: newDesignerId(s, 'GM_'),
    axis,
    parts: ordered.map((p) => p.id),
  });
  return resolveFreeLayout(s);
}
export function clearGrainGroups(input, ids) {
  const s = structuredClone(input);
  if (s.designerTools)
    s.designerTools.grainGroups = s.designerTools.grainGroups.filter(
      (g) => !g.parts.some((id) => ids.includes(id)),
    );
  return resolveFreeLayout(s);
}
