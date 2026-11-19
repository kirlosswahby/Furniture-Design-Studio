/** All boards remain rectangular and go through the existing cut/band/material engine. */
export function blindFronts(m) {
  const c = m.blindCorner,
    left = c.side === 'left',
    fixedWidth = c.hidden,
    x = left ? c.hidden : c.filler,
    fixedX = left ? 0 : m.W - c.hidden,
    doorX = left ? c.hidden + c.filler + m.G : m.G,
    doorW = m.W - c.hidden - c.filler - 2 * m.G,
    bY = m.baseType === 'integrated' ? m.baseHeight : 0,
    h = m.H - bY - 2 * m.G;
  const parts = [
    {
      id: 'blindFixed',
      name: 'واجهة ثابتة للركنة',
      x: fixedX,
      y: bY + m.G,
      z: -m.FT,
      w: fixedWidth,
      h,
      d: m.FT,
      kind: 'face',
      meta: { role: 'face', blindFixed: true },
    },
    {
      id: 'blindDoor',
      name: 'ضلفة وصول الركنة',
      x: doorX,
      y: bY + m.G,
      z: -m.FT,
      w: doorW,
      h,
      d: m.FT,
      kind: 'face',
      meta: { role: 'face', hinge: left ? 'right' : 'left' },
    },
  ];
  if (c.filler > 0)
    parts.push({
      id: 'blindFiller',
      name: 'حشوة ركن',
      x: left ? x : m.W - c.hidden - c.filler,
      y: bY + m.G,
      z: -m.FT,
      w: c.filler,
      h,
      d: m.FT,
      kind: 'face',
      meta: { role: 'face', blindFixed: true },
    });
  return parts;
}
