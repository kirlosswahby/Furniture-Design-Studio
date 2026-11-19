import { fromCabinetDocument } from '../engine/free-layout.js';
import { createFreeRenderer } from './free-designer.js';
import { createCabinetRenderer } from './cabinet.js';
import { createFreeContext } from '../engine/free-designer.js';
import { calculateDesign } from '../engine/cabinet.js';
export function captureThumbnail(data, kind, camera = null) {
  if (
    kind !== 'free' &&
    (data.model?.materialSet || data.model?.fitting || data.model?.blindCorner)
  )
    return captureThumbnail(fromCabinetDocument(data), 'free', camera);
  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed;left:-10000px;top:0;width:360px;height:300px;opacity:0;pointer-events:none';
  document.body.append(canvas);
  try {
    if (kind === 'free') {
      const context = createFreeContext(data);
      createFreeRenderer({
        canvas,
        element: () => ({ hidden: false }),
        derive: context.freeDerived,
        state: () => ({
          freeState: data,
          freeCamera: camera || { yaw: 0, pitch: 0, zoom: 1 },
          freeSelected: null,
          view: { hardware: true },
        }),
      }).draw();
    } else {
      const calc = calculateDesign(data);
      if (calc.error) throw Error(calc.error);
      createCabinetRenderer({
        canvas,
        element: () => ({}),
        state: () => ({
          model: data.model,
          partConfig: data.partConfig || {},
          parts: calc.parts,
          template: data.template,
          rotation: camera || { yaw: 0, pitch: 0, zoom: 1 },
          error: '',
          showAccessories: true,
          openedIds: new Set(),
          hiddenIds: new Set(),
          hideFaces: false,
          hideBack: false,
          exploded: false,
          dimensions: false,
          ghostBody: false,
          selectedId: null,
        }),
      }).render3d();
    }
    const out = document.createElement('canvas');
    out.width = 288;
    out.height = 240;
    out.getContext('2d').drawImage(canvas, 0, 0, 288, 240);
    return out.toDataURL('image/png');
  } finally {
    canvas.remove();
  }
}
export function thumbnailMarkup(value) {
  return typeof value === 'string' &&
    value.length < 250000 &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value)
    ? `<img class="design-thumbnail" src="${value}" alt="صورة أمامية للتصميم" loading="lazy">`
    : '<div class="design-thumbnail thumbnail-empty" aria-label="لم تُحفظ صورة بعد؛ أعد الحفظ لتحديثها">◫</div>';
}
