/** Specifications are explicit user/vendor data; no generic hardware supplies drilling defaults. */
export function validateMounting(m, kind) {
  if (m === undefined) return;
  if (
    !m ||
    m.version !== 1 ||
    typeof m.reference !== 'string' ||
    !m.reference.trim() ||
    m.reference.length > 200
  )
    throw Error('مواصفات التركيب تحتاج مرجع مورد أو وصف معتمد.');
  const keys =
    kind === 'slide'
      ? ['sideClearance', 'rearClearance']
      : kind === 'hinge'
        ? ['cupDiameter', 'cupDepth', 'cupCenterFromEdge', 'hingeEndOffset']
        : kind === 'bar'
          ? ['holePitch', 'holeDiameter', 'holeDepth']
          : [];
  if (!keys.length) throw Error('مواصفات التركيب متاحة للمفصلات والمجاري والمقابض الخطية.');
  if (Object.keys(m).some((k) => !['version', 'reference', 'mount', ...keys].includes(k)))
    throw Error('حقل مواصفات تركيب غير معروف.');
  for (const key of keys)
    if (
      !Number.isFinite(m[key]) ||
      m[key] < 0 ||
      m[key] > 2000 ||
      (key !== 'rearClearance' && m[key] === 0)
    )
      throw Error('مواصفة تركيب غير صالحة: ' + key);
  if (m.mount !== undefined && !['inset', 'overlay', 'any'].includes(m.mount))
    throw Error('نوع تركيب المفصلة غير صالح.');
}
export function validateMachining(list) {
  if (!Array.isArray(list) || list.length > 200) throw Error('قائمة تخريم غير صالحة.');
  const ids = new Set();
  for (const o of list) {
    if (
      !o ||
      typeof o.id !== 'string' ||
      !o.id ||
      ids.has(o.id) ||
      o.kind !== 'drill' ||
      !['front', 'back'].includes(o.side) ||
      !['u', 'v', 'diameter', 'depth'].every((k) => Number.isFinite(o[k]) && o[k] >= 0) ||
      o.diameter <= 0 ||
      o.depth <= 0 ||
      typeof o.note !== 'string' ||
      o.note.length > 200
    )
      throw Error('عملية تخريم غير صالحة.');
    ids.add(o.id);
  }
}
export function validateJoint(j) {
  if (j === null || j === undefined) return;
  if (
    !['screw', 'dowel', 'cam', 'custom'].includes(j.type) ||
    typeof j.partnerId !== 'string' ||
    !j.partnerId ||
    typeof j.note !== 'string' ||
    j.note.length > 300
  )
    throw Error('تعريف وصلة غير صالح.');
  if (
    j.quantity !== undefined &&
    (!Number.isInteger(j.quantity) || j.quantity < 1 || j.quantity > 1000)
  )
    throw Error('كمية وصلة غير صالحة.');
}
