import { drawerGrooveOperations } from '../engine/drawer-bottom.js';
import { machiningForPart, jointForPart } from './machining.js';
import { woodFor, woodOrderFields } from '../domain/material-catalog.js';
import { receivesBackGroove } from './free-geometry.js';
import { validateDesignData } from '../domain/design.js';
import { calculateFreeDesign, validateFreeData } from './free-designer.js';
import { collectProjectUnitCuts } from './cabinet.js';
export const isFreeDocument = (d) => d?.documentType === 'free';
export function validateWorkspaceDocument(d) {
  return isFreeDocument(d)
    ? { documentType: 'free', state: validateFreeData(d.state) }
    : validateDesignData(d);
}
export const workspaceDimensions = (d) => (isFreeDocument(d) ? d.state : d.model);
export function collectWorkspaceCuts(project, unit) {
  if (!isFreeDocument(unit.data)) return collectProjectUnitCuts(project, unit);
  const s = validateFreeData(unit.data.state),
    r = calculateFreeDesign(s);
  if (r.issues.length || r.collisions.length)
    throw Error('الوحدة ' + unit.code + ': ' + [...r.issues, ...r.collisions].join(' | '));
  const seen = new Set();
  return r.parts.map((p, i) => {
    const c = r.cuts[i],
      suffix = p.sourceCode
        ? p.sourceId && p.sourceId !== p.id
          ? p.sourceCode + '-' + p.id
          : p.sourceCode
        : 'F-' + p.id,
      code = project.code + '-' + unit.code + '-' + suffix;
    if (seen.has(code)) throw Error('كود تصنيع مكرر');
    seen.add(code);
    return {
      code,
      ...(() => {
        const g = s.designerTools?.grainGroups.find((g) => g.parts.includes(p.id));
        return g
          ? {
              grainMatch: {
                id: project.code + '-' + unit.code + '-' + g.id,
                index: g.parts.indexOf(p.id),
                count: g.parts.length,
                axis: g.axis,
              },
            }
          : {};
      })(),
      id: p.id,
      unit: unit.code,
      unitName: unit.name,
      unitRevision: unit.revision || 1,
      name: p.name,
      kind: p.sourceKind || p.meta?.role || p.layoutKind || p.role,
      cut: !p.excludeFromCut && !p.legRef,
      ...(p.legRef ? { accessoryCode: p.legRef.code } : {}),
      L: c.cut[0],
      W: c.cut[1],
      T: c.cut[2],
      finalL: c.final[0],
      finalW: c.final[1],
      ...woodOrderFields(woodFor(s, p)),
      material: p.materialName || (p.material === 'back' ? 'HDF / خشب ظهر' : 'كونتر ملزوق'),
      grain: p.grain,
      edgeMm: s.E,
      edges: p.edges,
      operations: workspaceOperations(s, p),
      ...(machiningForPart(s, p, c.final).length
        ? { machining: machiningForPart(s, p, c.final) }
        : {}),
      ...(jointForPart(s, p) ? { joint: jointForPart(s, p) } : {}),
    };
  });
}

export function workspaceOperations(s, p) {
  return [
    ...new Set([
      ...drawerGrooveOperations(s.panels, p),
      ...(p.sourceOperations || []).filter(
        (op) =>
          !op.startsWith('مفحار قاع الدرج:') &&
          (op !== 'لصق شريط الحواف حسب المخطط' || Object.values(p.edges || {}).some(Boolean)),
      ),
      ...(p.layoutKind === 'shelf'
        ? [
            (p.shelfType || p.meta?.shelfType) === 'fixed'
              ? 'رف ثابت — مراجعة وصلات التثبيت'
              : 'رف متحرك — مراجعة حوامل الأرفف',
          ]
        : []),
      ...(Object.values(p.edges || {}).some(Boolean) ? ['لصق شريط الحواف حسب المخطط'] : []),
      ...(receivesBackGroove(s, p) ? [`مجرى ظهر بعرض ${s.B} وعمق ${s.backConfig.groove} مم`] : []),
    ]),
  ];
}
