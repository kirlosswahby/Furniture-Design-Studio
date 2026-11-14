import { editPieceDepth } from './interior-workflow.js';
import { setPartSettings } from './free-layout.js';
export function batchParts(input, ids, patch) {
  if (!ids.length || new Set(ids).size !== ids.length) throw Error('حدد قطعًا صالحة.');
  if (
    Object.keys(patch).some(
      (k) => !['depth', 'recess', 'grain', 'materialName', 'excludeFromCut'].includes(k),
    )
  )
    throw Error('خاصية جماعية غير مدعومة.');
  let s = structuredClone(input);
  const originals = ids.map((id) => {
    const p = input.panels.find((p) => p.id === id);
    if (!p) throw Error('قطعة غير موجودة.');
    return p;
  });
  if (
    ('depth' in patch || 'recess' in patch) &&
    originals.some((p) => !['shelf', 'divider'].includes(p.layoutKind))
  )
    throw Error('العمق والارتداد للأرفف والقواطيع فقط.');
  if ('depth' in patch || 'recess' in patch)
    for (const p of originals) {
      const siblings = input.panels.filter((q) => q.sourceId === (p.sourceId || p.id));
      if (siblings.some((q) => !ids.includes(q.id)))
        throw Error('افصل أجزاء اللوح قبل تعديل عمق جزء منفرد.');
    }
  if ('depth' in patch && 'recess' in patch)
    throw Error('عدّل العمق أو الارتداد في العملية الواحدة.');
  for (const p of originals) {
    if ('depth' in patch) s = editPieceDepth(s, p.id, patch.depth);
    if ('recess' in patch) {
      if (!Number.isFinite(patch.recess) || patch.recess < 0) throw Error('ارتداد غير صالح.');
      s = editPieceDepth(s, p.id, p.z + p.d - patch.recess);
    }
    const metadata = Object.fromEntries(
      Object.entries(patch).filter(([k]) => !['depth', 'recess'].includes(k)),
    );
    if (Object.keys(metadata).length) s = setPartSettings(s, p.id, metadata);
  }
  return s;
}
