import { frameModes } from '../domain/frame-assembly.js';
/** Real frame support planes. The legacy branch intentionally retains its old global thickness. */
export function frameGeometry(model, thickness = () => model.T) {
  const m = model,
    modern = !!m.frameAssembly,
    modes = frameModes(m),
    t = (id) => (modern ? thickness(id) : Number(m.T)),
    leftT = m.hasLeft ? t('left') : 0,
    rightT = m.hasRight ? t('right') : 0,
    topT = m.hasTop ? t(m.openTop ? 'frontRail' : 'top') : 0,
    bottomT = m.hasBottom ? t('bottom') : 0,
    bY = m.baseType === 'integrated' ? Number(m.baseHeight) : 0,
    x0 = leftT,
    x1 = m.W - rightT,
    bottomTop = bY + bottomT,
    topBottom = m.H - topT;
  return {
    leftT,
    rightT,
    topT,
    bottomT,
    bY,
    x0,
    x1,
    bottomTop,
    topBottom,
    sideY: modes.bottom === 'between' ? 0 : bottomTop,
    sideTop: modes.top === 'between' ? m.H : topBottom,
    topX: modes.top === 'between' ? x0 : 0,
    topW: modes.top === 'between' ? x1 - x0 : m.W,
    bottomX: modes.bottom === 'between' ? x0 : 0,
    bottomW: modes.bottom === 'between' ? x1 - x0 : m.W,
  };
}
