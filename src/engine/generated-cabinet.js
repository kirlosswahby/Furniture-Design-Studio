import { createCalculationContext } from './cabinet.js';
import { createTemplateDesign } from '../domain/template-design.js';
import { validateDesignData } from '../domain/design.js';
import { clone } from '../domain/numbers.js';
export const frameKinds = ['sideL', 'sideR', 'top', 'bottom', 'back', 'rail', 'plinth', 'leg'];
function applyPlinthOverrides(d, state, prefix) {
  if (d.model.materialSet?.version !== 2) return d;
  for (const id of ['plinthFront', 'plinthRear']) {
    const setting = state.partSettings?.[prefix + id];
    if (setting?.woodRef) {
      d.partConfig ??= {};
      d.partConfig[id] = { ...d.partConfig[id], woodRef: clone(setting.woodRef) };
    }
  }
  return d;
}
export function generatedDocument(state) {
  if (state.sourceDocument) {
    const d = validateDesignData(state.sourceDocument);
    Object.assign(
      d.model,
      Object.fromEntries(['W', 'H', 'D', 'T', 'B', 'E'].map((k) => [k, state[k]])),
    );
    return applyPlinthOverrides(d, state, 'TP_');
  }
  if (state.bodyConfig) {
    const d = createTemplateDesign('base1');
    Object.assign(
      d.model,
      state.bodyConfig,
      Object.fromEntries(['W', 'H', 'D', 'T', 'B', 'E'].map((k) => [k, state[k]])),
      { bays: 1 },
      ...(state.materialSet ? [{ materialSet: clone(state.materialSet) }] : []),
    );
    d.bayModes = ['open'];
    d.bayShelves = [0];
    Object.assign(d.bayTiers[0][0].columns[0], { mode: 'open', shelves: 0 });
    return applyPlinthOverrides(d, state, 'BD_');
  }
  return null;
}
export function generateCabinet(state) {
  const document = generatedDocument(state);
  if (!document) return null;
  const context = createCalculationContext(document);
  context.build();
  const result = context.result();
  if (result.error) throw Error(result.error);
  const cuts = new Map(result.cuts.map((c) => [c.id, c]));
  const prefix = state.sourceDocument ? 'TP_' : 'BD_';
  const parts = result.parts
    .filter((p) => state.sourceDocument || !['face', 'drawerbox'].includes(p.kind))
    .map((p) => {
      const c = cuts.get(p.id),
        r = p.meta.role,
        kind =
          p.id === 'left' || p.id === 'deskLeft'
            ? 'sideL'
            : p.id === 'right' || p.id === 'deskRight'
              ? 'sideR'
              : r === 'top'
                ? 'top'
                : r === 'bottom'
                  ? 'bottom'
                  : r === 'back'
                    ? 'back'
                    : r === 'shelf'
                      ? 'shelf'
                      : r === 'divider'
                        ? 'divider'
                        : r === 'face'
                          ? 'face'
                          : r === 'leg'
                            ? 'leg'
                            : r === 'plinth'
                              ? 'plinth'
                              : r === 'rail'
                                ? 'rail'
                                : 'cell';
      return {
        id: prefix + p.id,
        name: p.name,
        x: p.x,
        y: p.y,
        z: p.z,
        w: p.w,
        h: p.h,
        d: p.d,
        role:
          p.meta.orient === 'verticalRail'
            ? 'vertical'
            : ['side', 'divider'].includes(r) || p.meta.orient === 'drawerSide'
              ? 'side'
              : ['bottom', 'top', 'shelf', 'rail'].includes(r) || p.meta.orient === 'drawerBottom'
                ? 'horizontal'
                : 'vertical',
        material: r === 'back' || p.meta.orient === 'drawerBottom' ? 'back' : 'body',
        materialName: c.material,
        ...(p.machining ? { machining: clone(p.machining) } : {}),
        ...(p.joint ? { joint: { ...clone(p.joint), partnerId: prefix + p.joint.partnerId } } : {}),
        ...(p.legRef ? { legRef: p.legRef } : {}),
        ...(c.woodRef
          ? { woodRef: c.woodRef, woodInherited: !document.partConfig?.[p.id]?.woodRef }
          : document.partConfig?.[p.id]?.material
            ? { woodRef: null }
            : {}),
        grain: c.grain,
        edges: c.edges,
        anchor: null,
        fit: 'manual',
        layoutKind: kind,
        customThickness: true,
        templatePart: true,
        templateId: p.id,
        sourceCode: c.code,
        sourceKind: p.kind,
        sourceOperations: context.operationsForPart(p),
        excludeFromCut: result.document.cutExcluded.includes(p.id),
        meta: p.meta,
        motionGroup:
          p.kind === 'drawerbox'
            ? prefix + p.id.replace(/(SideL|SideR|Front|Back|Bottom)$/, '')
            : p.meta.boxPrefix
              ? prefix + p.meta.boxPrefix
              : prefix + p.id,
      };
    });
  return { document: result.document, parts };
}
export function prepareGenerated(input) {
  const s = clone(input),
    g = generateCabinet(s);
  if (!g) return s;
  s.layout ??= { version: 6, policy: 'divider-continuous', gap: 0, boards: [], partIds: {} };
  const old = new Map(s.layout.boards.map((b) => [b.id, b])),
    deleted = new Set(s.generatedDeleted || []);
  s.layout.boards = [
    ...g.parts
      .filter((p) => !deleted.has(p.id))
      .map((p) => {
        const prior = old.get(p.id),
          q = { ...p, ...prior?.userSettings };
        if (prior?.binding === 'fixed')
          for (const k of ['x', 'y', 'z', 'w', 'h', 'd']) q[k] = prior[k];
        q.binding = prior?.binding || 'linked';
        q.userSettings = prior?.userSettings || {};
        q.generatedGeometry = Object.fromEntries(
          ['x', 'y', 'z', 'w', 'h', 'd'].map((k) => [k, p[k]]),
        );
        return q;
      }),
    ...s.layout.boards.filter((b) => !b.templatePart),
  ];
  s.layout.version = Math.max(6, s.layout.version);
  s.finish ??= g.document.model.finish;
  s.backConfig = {
    mode: g.document.model.hasBack === 'yes' ? g.document.model.back : 'none',
    groove: g.document.model.groove,
    setback: g.document.model.setback,
  };
  if (s.sourceDocument) s.sourceDocument = g.document;
  return s;
}
export function isCanonicalGenerated(p) {
  return (
    !!p.templatePart &&
    !!p.generatedGeometry &&
    ['x', 'y', 'z', 'w', 'h', 'd'].every((k) => Math.abs(p[k] - p.generatedGeometry[k]) < 0.0001)
  );
}
export function isGeneratedJoint(a, b) {
  return isCanonicalGenerated(a) && isCanonicalGenerated(b);
}
