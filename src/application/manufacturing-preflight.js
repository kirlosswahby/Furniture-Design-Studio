import { machiningGrooveIssues } from '../engine/groove-review.js';
import { matchFacadeRows } from '../engine/facade-match.js';
import { machiningForPart } from '../engine/machining.js';
import { catalogDocument } from './catalog-document.js';
import {
  collectWorkspaceCuts,
  isFreeDocument,
  validateWorkspaceDocument,
} from '../engine/workspace.js';
import { calculateFreeDesign } from '../engine/free-designer.js';
import { calculateDesign } from '../engine/cabinet.js';
import { fromCabinetDocument, freeSpaces } from '../engine/free-layout.js';
import { accessoryBill } from '../engine/accessories.js';
import { fittingOf } from '../domain/fittings.js';
import { displayScene, displayPartMesh } from '../rendering/free-scene.js';
import { auditCuttingAssembly, preflightIssue } from '../engine/cutting-preflight.js';
import { clearanceMeasurements } from '../engine/clearance-preflight.js';

/** One isolated prepared snapshot produces both the audit and the new order rows.
 * No storage/editor reads, supplier approvals, signatures, or changes to historical orders. */
export function prepareManufacturing(project, units, catalog, { facadeMatch = false } = {}) {
  const prepared = [],
    rows = [],
    accessories = [],
    issues = [],
    measurements = [];
  const codes = new Set(),
    ids = new Set();
  for (const original of units) {
    const unit = structuredClone(original);
    if (!unit.code || codes.has(unit.code) || (unit.id && ids.has(unit.id))) {
      issues.push({ ...preflightIssue('UNIT_ID', 'هوية أو كود وحدة مكرر.'), unitCode: unit.code });
      continue;
    }
    codes.add(unit.code);
    if (unit.id) ids.add(unit.id);
    try {
      unit.data = validateWorkspaceDocument(catalogDocument(unit.data, catalog));
      const free = isFreeDocument(unit.data),
        state = free ? unit.data.state : fromCabinetDocument(unit.data);
      const result = calculateFreeDesign(state);
      if (result.issues.length || result.collisions.length)
        throw Error([...result.issues, ...result.collisions].join(' | '));
      if (
        !state.layout ||
        result.parts.some((p) => p.layoutKind === 'face' && !p.cellId && !p.templatePart)
      )
        issues.push({
          code: 'MANUAL_CLEARANCE',
          severity: 'warning',
          unitCode: unit.code,
          partIds: [],
          message:
            'ألواح يدوية بلا علاقة خلوص معرّفة: فُحصت المقاسات والتداخلات، ولم تُفترض خلوصات غير مسجلة.',
        });
      for (const [i, p] of result.parts.entries())
        issues.push(
          ...machiningGrooveIssues(
            state,
            p,
            machiningForPart(state, p, result.cuts[i].final),
            result.parts,
          ).map((e) => ({ ...e, unitCode: unit.code })),
        );
      const collected = collectWorkspaceCuts(project, unit),
        cuts = facadeMatch
          ? matchFacadeRows(collected, result.parts, freeSpaces(state))
          : collected;
      const auditRows = free
        ? cuts
        : cuts.map((p) => ({
            ...p,
            id: 'TP_' + p.id,
            ...(p.joint ? { joint: { ...p.joint, partnerId: 'TP_' + p.joint.partnerId } } : {}),
          }));
      const sceneState = { ...state, panels: result.parts };
      const meshes = new Map(
        displayScene(sceneState, (p) => p, { hardware: false })
          .filter((p) => p.wood)
          .map((p) => [p.id, displayPartMesh(p, sceneState, {}).mesh.points]),
      );
      const measured = clearanceMeasurements(state, result.parts);
      measurements.push(...measured.map((m) => ({ ...m, unitCode: unit.code })));
      const errors = auditCuttingAssembly({
        parts: result.parts,
        rows: auditRows,
        meshes,
        measurements: measured,
      });
      const partCodes = new Map(auditRows.map((p) => [p.id, p.code]));
      issues.push(
        ...errors.map((e) => ({
          ...e,
          unitCode: unit.code,
          partCodes: e.partIds.map((id) => partCodes.get(id) || id),
        })),
      );
      const unbound = cuts.filter((p) => p.cut && !p.materialId);
      issues.push(
        ...unbound.map((p) => ({
          ...preflightIssue('MATERIAL', 'القطعة غير مرتبطة بخامة مسجلة بسمكها الفعلي.', [p.id]),
          unitCode: unit.code,
        })),
      );
      const seenRows = new Set(rows.map((p) => p.code));
      for (const p of cuts)
        if (seenRows.has(p.code))
          issues.push({
            ...preflightIssue('CUT_CODE', 'كود تصنيع مكرر: ' + p.code, [p.id]),
            unitCode: unit.code,
          });
      rows.push(...cuts);
      accessories.push(
        ...accessoryBill(
          free ? unit.data.state : unit.data.model,
          free ? result.parts : calculateDesign(unit.data).parts,
        ).map((a) => ({ ...a, unitCode: unit.code, unitName: unit.name })),
      );
      if (fittingOf(unit.data.state || unit.data))
        issues.push({
          code: 'FITTING_ADVISORY',
          severity: 'warning',
          unitCode: unit.code,
          partIds: [],
          message: 'التجهيز معروض للمراجعة؛ لا تُضاف فتحات قص للجسم أو الرخامة تلقائيًا.',
        });
      prepared.push(unit);
    } catch (e) {
      issues.push({ ...preflightIssue('ASSEMBLY', e.message), unitCode: unit.code });
    }
  }
  return {
    ok: issues.every((e) => e.severity !== 'error'),
    units: prepared,
    rows,
    accessories,
    issues,
    measurements,
  };
}

export function preflightMessage(result) {
  const errors = result.issues.filter((e) => e.severity === 'error');
  return (
    'لم يتم إنشاء أمر التصنيع — ' +
    errors.length +
    ' مشكلة. يمكنك متابعة التعديل والحفظ.\n' +
    errors
      .slice(0, 20)
      .map(
        (e) =>
          `[${e.code}] ${e.unitCode || ''} ${(e.partCodes || e.partIds).join(', ')}: ${e.message}`,
      )
      .join('\n') +
    (errors.length > 20 ? '\n… وباقي المشكلات تحتاج المراجعة.' : '')
  );
}
