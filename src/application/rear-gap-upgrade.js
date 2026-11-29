import { calculateFreeDesign } from '../engine/free-designer.js';
import { calculateDesign } from '../engine/cabinet.js';
import { resolveFreeLayout, editFreeBoard } from '../engine/free-layout.js';
import { validateDesignData } from '../domain/design.js';
import { storageKeys } from '../storage/repository.js';
function touchNative(d) {
  d.model.interiorRearGap = 0;
  for (const tiers of d.bayTiers || [])
    for (const tier of tiers)
      for (const c of tier.columns || []) if (c.shelfDepth !== undefined) c.shelfDepth = '';
  for (const c of Object.values(d.model.deskCells || {}))
    if (c && typeof c === 'object') c.shelfDepth = 0;
  return d;
}
export function upgradeRearGap(data) {
  const d = structuredClone(data);
  if (d.documentType === 'free') {
    const s = d.state;
    s.rearClearance = 0;
    if (s.sourceDocument) touchNative(s.sourceDocument);
    if (s.bodyConfig) s.bodyConfig.interiorRearGap = 0;
    let next = resolveFreeLayout(s);
    for (const original of [...next.panels].filter((p) =>
      ['shelf', 'divider'].includes(p.layoutKind),
    )) {
      const p = next.panels.find((q) => q.id === original.id);
      if (!p) continue;
      const backs = next.panels.filter(
        (b) =>
          b.layoutKind === 'back' &&
          Math.min(p.x + p.w, b.x + b.w) > Math.max(p.x, b.x) + 1e-5 &&
          Math.min(p.y + p.h, b.y + b.h) > Math.max(p.y, b.y) + 1e-5,
      );
      if (!backs.length) continue;
      const rear = Math.min(...backs.map((b) => b.z));
      if (rear > p.z + p.d + 1e-5) next = editFreeBoard(next, p.id, { z: p.z, d: rear - p.z });
    }
    const checked = calculateFreeDesign(next);
    if (checked.issues.length || checked.collisions.length)
      throw Error([...checked.issues, ...checked.collisions].join(' | '));
    d.state = next;
  } else {
    touchNative(d);
    const valid = validateDesignData(d),
      checked = calculateDesign(valid);
    if (checked.error) throw Error(checked.error);
    return valid;
  }
  return d;
}
/** Owner-approved current-document migration. Captured orders are never traversed. */
export function upgradeStoredRearGaps(repository, { force = false } = {}) {
  const marker = 'furnitureStudioRearGapUpgrade120';
  if (!force && repository.readJson(marker, null)) return repository.readJson(marker);
  const original = {},
    updates = {},
    report = { changed: 0, failed: [], backupKey: 'furnitureStudioRearGapBackup120-' + Date.now() };
  const change = (data, label) => {
    try {
      const next = upgradeRearGap(data);
      if (JSON.stringify(data) !== JSON.stringify(next)) report.changed++;
      return next;
    } catch (e) {
      report.failed.push({ label, message: e.message });
      return data;
    }
  };
  for (const key of [
    storageKeys.units,
    storageKeys.library,
    storageKeys.free,
    storageKeys.projects,
    'furnitureStudioWorkspaceDraftV1',
  ]) {
    const old = repository.readJson(key, null);
    if (old === null) continue;
    original[key] = old;
    const next = structuredClone(old);
    if (key === storageKeys.projects) {
      for (const p of next) {
        for (const u of p.units) {
          const value = change(u.data, p.code + ' ' + u.code);
          if (JSON.stringify(value) !== JSON.stringify(u.data)) {
            u.data = value;
            u.revision = (u.revision || 1) + 1;
          }
        }
      }
    } else if (key === 'furnitureStudioWorkspaceDraftV1') {
      if (next.state)
        next.state = change({ documentType: 'free', state: next.state }, 'المسودة').state;
      const link = next.projectLink;
      if (link) {
        const before = original[storageKeys.projects]
          ?.find((p) => p.id === link.projectId)
          ?.units.find((u) => u.code === link.unitCode);
        const after = (updates[storageKeys.projects] || original[storageKeys.projects])
          ?.find((p) => p.id === link.projectId)
          ?.units.find((u) => u.code === link.unitCode);
        if (before && after && link.unitRevision === (before.revision || 1))
          link.unitRevision = after.revision || 1;
      }
    } else
      for (const item of next) {
        if (item.state)
          item.state = change({ documentType: 'free', state: item.state }, item.name).state;
        else if (item.data) item.data = change(item.data, item.name);
      }
    if (JSON.stringify(old) !== JSON.stringify(next)) updates[key] = next;
  }
  while (repository.readJson(report.backupKey, null) !== null) report.backupKey += '-next';
  // Backup must succeed before any current document is replaced.
  repository.writeJson(report.backupKey, original);
  try {
    for (const [k, v] of Object.entries(updates)) repository.writeJson(k, v);
    repository.writeJson(marker, report);
  } catch (e) {
    for (const [k, v] of Object.entries(original))
      try {
        repository.writeJson(k, v);
      } catch {}
    throw Error(
      'تعذر استكمال تحديث خلوص الظهر؛ النسخة الاحتياطية: ' + report.backupKey + '؛ ' + e.message,
    );
  }
  return report;
}
