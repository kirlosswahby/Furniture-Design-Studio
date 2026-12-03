import { pickMeasurePoint, pointDistance } from '../engine/point-measurement.js';
export function mountPointMeasurement({ element: $, canvas, faces, view, redraw }) {
  const box = document.createElement('span');
  box.innerHTML =
    '<button id="pointMeasureToggle">قياس نقطتين</button><select id="pointMeasureAxis" aria-label="اتجاه القياس"><option value="direct">مباشر</option><option value="x">أفقي</option><option value="y">رأسي</option><option value="z">عمق</option></select><span id="pointMeasureStatus" role="status"></span>';
  $('freeViewUndo').parentElement.append(box);
  $('pointMeasureAxis').hidden = true;
  let lastDocument = '';
  let active = false,
    start = null,
    end = null,
    fixed = false;
  const closed = () =>
    !view.open && !view.explode && !view.doorsOpen && !view.drawersOpen && !view.openedIds?.size;
  const status = (t) => ($('pointMeasureStatus').textContent = t);
  const measurement = () => {
    if (!start) return null;
    const axis = $('pointMeasureAxis').value,
      index = { x: 0, y: 1, z: 2 }[axis],
      to = end || start;
    return {
      points: [start, index === undefined ? to : start.map((v, i) => (i === index ? to[i] : v))],
      distance: pointDistance(start, to, axis),
    };
  };
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return pickMeasurePoint(faces(), e.clientX - r.left, e.clientY - r.top);
  };
  $('pointMeasureToggle').onclick = () => {
    if (!closed()) {
      status('أغلق الواجهات وألغِ التفجير للقياس من الهندسة المغلقة.');
      return;
    }
    active = !active;
    $('pointMeasureAxis').hidden = !active;
    start = end = null;
    fixed = false;
    canvas.style.cursor = active ? 'crosshair' : '';
    $('pointMeasureToggle').classList.toggle('active', active);
    status(active ? 'اختر نقطة البداية من الخشب الظاهر؛ الإكسسوارات الرمزية مستبعدة.' : '');
    redraw();
  };
  $('pointMeasureAxis').onchange = () => {
    if (measurement()) status(measurement().distance.toFixed(2) + ' مم');
    redraw();
  };
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!active) return;
      e.stopImmediatePropagation();
      if (!closed()) {
        status('القياس يتطلب الوضع المغلق.');
        return;
      }
      const hit = pos(e);
      if (!hit) {
        status('اختر نقطة على سطح القطعة؛ لا يمكن تحديد عمق الفراغ.');
        return;
      }
      if (!start || fixed) {
        start = hit.point;
        end = null;
        fixed = false;
        status('اختر النهاية — ' + hit.kind);
      } else {
        end = hit.point;
        fixed = true;
        status(measurement().distance.toFixed(2) + ' مم — مثبت');
      }
      redraw();
    },
    true,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!active) return;
      e.stopImmediatePropagation();
      if (start && !fixed && closed()) {
        const hit = pos(e);
        if (hit) {
          end = hit.point;
          status(measurement().distance.toFixed(2) + ' مم — ' + hit.kind);
        } else {
          end = null;
          status('النهاية خارج الأسطح الظاهرة.');
        }
        redraw();
      }
    },
    true,
  );
  canvas.addEventListener(
    'pointerup',
    (e) => {
      if (active) e.stopImmediatePropagation();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && active) {
      active = false;
      $('pointMeasureAxis').hidden = true;
      start = end = null;
      fixed = false;
      canvas.style.cursor = '';
      $('pointMeasureToggle').classList.remove('active');
      status('');
      redraw();
    }
  });
  return {
    measurement,
    sync(document) {
      const key = JSON.stringify(document);
      if (key !== lastDocument) {
        start = end = null;
        fixed = false;
        lastDocument = key;
      }
    },
    clear() {
      start = end = null;
      fixed = false;
    },
  };
}
