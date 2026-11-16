/** Known pre-catalogue defect: a vertical desk rail's height was exported as its thickness. */
export function needsRailReissue(order) {
  return (order?.parts || []).some(
    (p) => /(^|_)deskRearRail$/.test(p.id || '') && Number(p.T) > 40 && !p.materialId,
  );
}
