import { hasRefinements } from '../domain/design-options.js';
import { internalDrawerForArea } from '../engine/internal-drawers.js';
import { hasDrawerGroove } from '../domain/drawer-bottom.js';
import { lockMatchesArea } from '../engine/cell-locks.js';
import {
  freeSpaces,
  freeRegions,
  setCellDimension,
  clearCellLocks,
} from '../engine/free-layout.js';
import {
  captureComponent,
  validateComponent,
  applyComponent,
  setInternalDrawers,
  setGrainGroup,
  clearGrainGroups,
} from '../engine/design-components.js';
import { mirrorDesign } from '../engine/mirror-design.js';
import { measureSurfaces, changeMeasuredDistance } from '../engine/design-measurements.js';

/** Small contextual tools in existing sections. Every geometry operation goes through the existing preview/undo. */
export function mountDesignerTools({
  element: $,
  read,
  target,
  selected,
  ids,
  preview,
  repository,
  download,
  view,
  redraw,
  projectIdentity,
  show,
}) {
  const act = (fn) => {
    try {
      return fn();
    } catch (e) {
      alert(e.message);
      return null;
    }
  };
  const card = (title, html, host) => {
    const d = document.createElement('details');
    d.className = 'designer-tool';
    d.innerHTML = '<summary>' + title + '</summary>' + html;
    host.append(d);
    return d;
  };
  const addHost = $('freeAddDividers').closest('.card');
  card(
    'مقاسات الخلية وتثبيتها',
    `<p>اختر خلية من المسقط. المقاس صافي بين الدعامات، وباقي المساحة تتوزع على الخلايا غير المثبتة.</p><div class="two"><label>العرض الصافي مم<input id="advCellW" type="number" min="10"></label><label><input id="advLockW" type="checkbox"> تثبيت العرض</label></div><button id="advSetW">معاينة عرض الخلية</button><div class="two"><label>الارتفاع الصافي مم<input id="advCellH" type="number" min="10"></label><label><input id="advLockH" type="checkbox"> تثبيت الارتفاع</label></div><button id="advSetH">معاينة ارتفاع الخلية</button><button id="advUnlock">تحرير أقفال الخلية</button><p id="advLockStatus"></p>`,
    addHost,
  );
  const components = card(
    'مكتبة المكوّنات الداخلية',
    `<p>احفظ تجهيز خلية وأرففها لإعادة استخدامه في فراغ آخر. كل إضافة لها قطع مستقلة، وترث خامات وسماكات الوحدة المستهدفة.</p><label>اسم المكوّن<input id="advComponentName" maxlength="120"></label><button id="advComponentSave">حفظ تجهيز الخلية</button><select id="advComponents" aria-label="المكوّنات الداخلية"></select><div class="row"><button id="advComponentApply">معاينة وضع المكوّن</button><button id="advComponentDelete">حذف المكوّن</button><button id="advComponentExport">تصدير المكوّنات</button><button id="advComponentImport">استيراد المكوّنات</button><input id="advComponentFile" type="file" accept=".json" hidden></div><p id="advComponentStatus"></p>`,
    addHost,
  );
  const inner = card(
    'أدراج داخلية خلف ضلفة',
    `<p>تحافظ على الضلفة الخارجية وتضيف صناديق داخلية. أدخل الاحتياطي الجانبي والارتداد من قياسك؛ لا نفترض أبعاد مفصلة أو باترون مورد. راجع إمكانية خروج الدرج عند فتح الضلفة.</p><div class="two"><label>تركيب القاع<select id="advInnerBottomMode"><option value="groove">داخل مفحار</option><option value="under">من أسفل على وش الصندوق</option><option value="inside">داخلي قديم بدون مفحار</option></select></label><label>عمق المفحار لكل جهة مم<input id="advInnerBottomGroove" type="number" value="8" min="0"></label><label>ارتفاع أسفل القاع داخل الصندوق مم<input id="advInnerBottomRise" type="number" value="10" min="0"></label><label>عدد الأدراج<input id="advInnerCount" type="number" min="1" max="12" value="2"></label><label>ارتفاعات: فارغ للتساوي<input id="advInnerHeights" placeholder="مثال: 180,0,0"></label><label>احتياطي يسار مم<input id="advInnerLeft" type="number" min="0"></label><label>احتياطي يمين مم<input id="advInnerRight" type="number" min="0"></label><label>خلوص خلف الضلفة مم<input id="advInnerRecess" type="number" min="0"></label><label>خلوص المجرى لكل جانب مم<input id="advInnerSlide" type="number" min="0" value="12.5"></label><label>الخلوص الخلفي مم<input id="advInnerRear" type="number" min="0" value="30"></label><label>خصم أعلى الصندوق مم<input id="advInnerTop" type="number" min="0" value="30"></label><label>خصم أسفل الصندوق مم<input id="advInnerBottom" type="number" min="0" value="30"></label></div><button id="advInnerApply">معاينة الأدراج الداخلية</button><button id="advInnerRemove">إزالة الأدراج الداخلية فقط</button><p id="advInnerStatus"></p>`,
    $('freeCellMode').closest('.card'),
  );
  const mirror = document.createElement('button');
  mirror.id = 'advMirror';
  mirror.textContent = 'معاينة عكس الوحدة يمينًا/شمالًا';
  $('workspaceBodyApply').after(mirror);
  card(
    'تتابع عروق الواجهات',
    `<p>حدد الواجهات باستخدام Ctrl. تُقص المجموعة كشرائح متجاورة على نفس اللوح بنفس اتجاه العروق. قد تزيد عدد الألواح؛ لا تُفك المجموعة تلقائيًا لتحسين الاستغلال.</p><label>الترتيب<select id="advGrainAxis"><option value="W">ضلف متجاورة أفقيًا</option><option value="L">واجهات أدراج فوق بعضها</option></select></label><button id="advGrainApply">ربط الواجهات المحددة</button><button id="advGrainClear">فك تتابع المحدد</button><p id="advGrainStatus"></p>`,
    $('workspaceMaterial').closest('.card'),
  );
  const toolbar = $('freeViewUndo').parentElement,
    measureButton = document.createElement('button');
  measureButton.id = 'advMeasureOpen';
  measureButton.textContent = 'قياس بين سطحين';
  toolbar.append(measureButton);
  const doors = document.createElement('button');
  doors.id = 'advDoorsOnly';
  doors.textContent = 'فتح الضلف فقط';
  toolbar.append(doors);
  const drawers = document.createElement('button');
  drawers.id = 'advInnerView';
  drawers.textContent = 'سحب الأدراج';
  toolbar.append(drawers);
  const tracker = document.createElement('button');
  tracker.id = 'advTrace';
  tracker.textContent = 'تتبع القطعة في التصنيع';
  $('freeCuts').closest('.card').prepend(tracker);
  const link = document.createElement('button');
  link.id = 'componentLibraryOpen';
  link.textContent = 'المكوّنات الداخلية';
  $('exportLibrary').before(link);
  const dialog = document.createElement('dialog');
  dialog.id = 'advMeasureDialog';
  dialog.innerHTML = `<h3>قياس بين سطحين فعليين</h3><p>حدد القطعة في 3D ثم التقط A أو B، واختر سطحها. القياس للوضع المغلق ولا يتغير مع الكاميرا.</p><div class="two"><label>القطعة A<select id="advMeasureA"></select></label><button id="advCaptureA">التقط المحددة كـ A</button><label>القطعة B<select id="advMeasureB"></select></label><button id="advCaptureB">التقط المحددة كـ B</button><label>المحور<select id="advMeasureAxis"><option value="x">العرض X</option><option value="y">الارتفاع Y</option><option value="z">العمق Z</option></select></label><label>سطح A<select id="advMeasureFaceA"><option value="max">نهاية القطعة +</option><option value="min">بداية القطعة −</option></select></label><label>سطح B<select id="advMeasureFaceB"><option value="min">بداية القطعة −</option><option value="max">نهاية القطعة +</option></select></label></div><p id="advMeasureResult" role="status"></p><label>المسافة المطلوبة مم<input id="advMeasureValue" type="number" min="0" step=".1"></label><p>التعديل يحرك القطعة B والأجزاء المرتبطة بها؛ قطع القالب قد تصبح ثابتة. راجع المعاينة ونتيجة Preflight.</p><button id="advMeasureApply">معاينة تحريك B لهذه المسافة</button><button id="advMeasureClose">إغلاق وإبقاء القياس</button><button id="advMeasureClear">مسح القياس</button>`;
  document.body.append(dialog);
  let measurement = null,
    lastTarget = null,
    lastInternalSignature = null;
  const list = () =>
    repository.readCollection('furnitureStudioComponentsV1').map(validateComponent);
  const refreshList = () => {
    const old = $('advComponents').value;
    $('advComponents').replaceChildren(...list().map((c) => new Option(c.name, c.id)));
    if (list().some((c) => c.id === old)) $('advComponents').value = old;
  };
  const area = () =>
    freeRegions(read())
      .concat(freeSpaces(read()))
      .find((a) => a.id === target());
  for (const axis of ['W', 'H'])
    $('advSet' + axis).onclick = () =>
      act(() =>
        preview(
          setCellDimension(
            read(),
            target(),
            axis,
            Number($('advCell' + axis).value),
            $('advLock' + axis).checked,
          ),
          'مراجعة المقاس الصافي وقفل الخلية',
        ),
      );
  $('advUnlock').onclick = () =>
    act(() => preview(clearCellLocks(read(), target()), 'تحرير أقفال الخلية دون تغيير مقاسها'));
  mirror.onclick = () =>
    act(() =>
      preview(
        mirrorDesign(read()),
        'عكس هندسة الوحدة والتقسيمات والواجهات مع مراجعة الحواف والإكسسوارات',
      ),
    );
  $('advComponentSave').onclick = () =>
    act(() => {
      const c = captureComponent(read(), target(), $('advComponentName').value);
      validateComponent(c);
      repository.writeCollection('furnitureStudioComponentsV1', [...list(), c]);
      refreshList();
      $('advComponents').value = c.id;
      $('advComponentStatus').textContent = 'تم حفظ المكوّن.';
    });
  $('advComponentApply').onclick = () =>
    act(() => {
      const c = list().find((c) => c.id === $('advComponents').value);
      preview(applyComponent(read(), target(), c), 'وضع مكوّن مستقل: راجع الخامة والقطع المضافة');
    });
  $('advComponentDelete').onclick = () =>
    act(() => {
      repository.writeCollection(
        'furnitureStudioComponentsV1',
        list().filter((c) => c.id !== $('advComponents').value),
      );
      refreshList();
    });
  $('advComponentExport').onclick = () =>
    act(() =>
      download(
        'furniture-components.json',
        JSON.stringify(
          {
            componentVersion: hasRefinements(list()) ? 3 : hasDrawerGroove(list()) ? 2 : 1,
            components: list(),
          },
          null,
          2,
        ),
        'application/json',
      ),
    );
  $('advComponentImport').onclick = () => $('advComponentFile').click();
  $('advComponentFile').onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      const d = JSON.parse(await f.text());
      if (
        ![1, 2, 3].includes(d.componentVersion) ||
        !Array.isArray(d.components) ||
        d.components.length > 200
      )
        throw Error('نسخة مكوّنات غير صالحة.');
      if (hasDrawerGroove(d.components) && !(d.componentVersion >= 2))
        throw Error('المفحار يحتاج ملف مكونات2.');
      if (hasRefinements(d.components) && d.componentVersion !== 3)
        throw Error('الضبط الجديد يحتاج مكونات3.');
      const incoming = d.components.map(validateComponent),
        all = list();
      for (const c of incoming)
        all.push({
          ...c,
          id:
            'CMP_IMPORT_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
        });
      repository.writeCollection('furnitureStudioComponentsV1', all);
      refreshList();
    } catch (e) {
      alert(e.message);
    } finally {
      e.target.value = '';
    }
  };
  $('advInnerApply').onclick = () =>
    act(() => {
      for (const id of ['Left', 'Right', 'Recess'])
        if ($('advInner' + id).value.trim() === '')
          throw Error('أدخل الاحتياطي الجانبي وخلوص الضلفة صراحة، حتى لو كانت القيمة صفرًا.');
      const config = {
        ...structuredClone(internalDrawerForArea(read(), area()) || {}),
        count: Number($('advInnerCount').value),
        heights: $('advInnerHeights').value,
        bottomMode: $('advInnerBottomMode').value,
        bottomGroove: Number($('advInnerBottomGroove').value),
        bottomRise: Number($('advInnerBottomRise').value),
        left: Number($('advInnerLeft').value),
        right: Number($('advInnerRight').value),
        recess: Number($('advInnerRecess').value),
        slide: Number($('advInnerSlide').value),
        rear: Number($('advInnerRear').value),
        topOffset: Number($('advInnerTop').value),
        bottomOffset: Number($('advInnerBottom').value),
      };
      preview(
        setInternalDrawers(read(), target(), config),
        'أدراج داخلية مع الاحتفاظ بالضلفة: راجع الخلوصات ومسار الخروج',
      );
    });
  $('advInnerRemove').onclick = () =>
    act(() =>
      preview(
        setInternalDrawers(read(), target(), null),
        'إزالة الصناديق الداخلية فقط مع بقاء الضلفة',
      ),
    );
  $('advGrainApply').onclick = () =>
    act(() =>
      preview(
        setGrainGroup(read(), ids(), $('advGrainAxis').value),
        'اعتماد مجموعة عروق فعلية على نفس اللوح: قد يزيد الهالك',
      ),
    );
  $('advGrainClear').onclick = () =>
    act(() => preview(clearGrainGroups(read(), ids()), 'فك تتابع العروق للقطع المحددة'));
  const refreshMeasure = () =>
    act(() => {
      measurement = measureSurfaces(
        read(),
        $('advMeasureA').value,
        $('advMeasureB').value,
        $('advMeasureAxis').value,
        $('advMeasureFaceA').value,
        $('advMeasureFaceB').value,
      );
      $('advMeasureResult').textContent =
        `المسافة الفعلية ${measurement.distance.toFixed(2)} مم · فرق الاتجاه ${measurement.signed.toFixed(2)} مم`;
      $('advMeasureValue').value = measurement.distance.toFixed(2);
      redraw();
    });
  measureButton.onclick = () =>
    act(() => {
      const s = read(),
        p = s.panels;
      for (const key of ['A', 'B']) {
        const old = $('advMeasure' + key).value;
        $('advMeasure' + key).replaceChildren(
          ...p.map((p) => new Option(p.id + ' · ' + p.name, p.id)),
        );
        if (p.some((p) => p.id === old)) $('advMeasure' + key).value = old;
      }
      if ($('advMeasureA').value === $('advMeasureB').value)
        $('advMeasureB').selectedIndex = Math.min(1, p.length - 1);
      if (selected()) $('advMeasureB').value = selected();
      dialog.showModal();
      if (p.length > 1) refreshMeasure();
    });
  for (const id of ['A', 'B', 'Axis', 'FaceA', 'FaceB'])
    $('advMeasure' + id).onchange = refreshMeasure;
  for (const id of ['A', 'B'])
    $('advCapture' + id).onclick = () => {
      if (selected()) {
        $('advMeasure' + id).value = selected();
        refreshMeasure();
      }
    };
  $('advMeasureClose').onclick = () => dialog.close();
  $('advMeasureClear').onclick = () => {
    measurement = null;
    dialog.close();
    redraw();
  };
  $('advMeasureApply').onclick = () =>
    act(() => {
      if (!measurement) throw Error('حدد سطحي القياس.');
      const next = changeMeasuredDistance(read(), measurement, Number($('advMeasureValue').value));
      dialog.close();
      preview(next, 'تحريك القطعة B إلى المسافة المحددة');
    });
  doors.onclick = () => {
    view.open = false;
    view.doorsOpen = !view.doorsOpen;
    view.drawersOpen = false;
    redraw();
  };
  drawers.onclick = () => {
    view.open = false;
    view.drawersOpen = !view.drawersOpen;
    redraw();
  };
  tracker.onclick = () =>
    window.dispatchEvent(
      new CustomEvent('fds-track-part', {
        detail: { partId: selected(), identity: projectIdentity() },
      }),
    );
  link.onclick = () => {
    show('free');
    components.open = true;
    components.scrollIntoView({ block: 'center' });
    redraw();
  };
  act(refreshList);
  return {
    measurement: () => measurement,
    render() {
      const s = read(),
        a = act(area),
        t = target();
      measureButton.disabled = s.panels.length < 2;
      const isPanel = !!s.designerTools?.installationType;
      for (const id of ['advSetW', 'advSetH', 'advUnlock', 'advComponentApply'])
        $(id).disabled = !a || isPanel;
      inner.hidden =
        !a ||
        isPanel ||
        !s.panels.some(
          (p) =>
            p.meta?.role === 'face' &&
            p.meta.drawer === undefined &&
            !p.meta.sliding &&
            !p.meta.blindFixed &&
            Math.min(p.x + p.w, a.x + a.w) - Math.max(p.x, a.x) > 0.01 &&
            Math.min(p.y + p.h, a.y + a.h) - Math.max(p.y, a.y) > 0.01,
        );
      if (a) {
        $('advLockStatus').textContent =
          `الخلية ${a.number ?? ''}: ${a.w.toFixed(2)} × ${a.h.toFixed(2)} مم`;
        for (const axis of ['W', 'H'])
          if (document.activeElement !== $('advCell' + axis)) {
            $('advCell' + axis).value = (axis === 'W' ? a.w : a.h).toFixed(2);
            $('advLock' + axis).checked = !!s.designerTools?.locks.some(
              (l) => l.axis === axis && lockMatchesArea(l, a),
            );
          }
      } else $('advLockStatus').textContent = 'اختر خلية من المسقط.';
      const q = internalDrawerForArea(s, a);
      const internalSignature = JSON.stringify(q);
      if (t !== lastTarget || internalSignature !== lastInternalSignature) {
        for (const [id, key] of [
          ['Left', 'left'],
          ['Right', 'right'],
          ['Recess', 'recess'],
        ])
          $('advInner' + id).value = q?.[key] ?? '';
        $('advInnerBottomMode').value = q ? (q.bottomMode ?? 'inside') : 'groove';
        $('advInnerBottomGroove').value = q?.bottomGroove ?? 8;
        $('advInnerBottomRise').value = q?.bottomRise ?? 10;
        $('advInnerCount').value = q?.count ?? 2;
        $('advInnerHeights').value = q?.heights ?? '';
        for (const [id, key, fallback] of [
          ['Slide', 'slide', 12.5],
          ['Rear', 'rear', 30],
          ['Top', 'topOffset', 30],
          ['Bottom', 'bottomOffset', 30],
        ])
          $('advInner' + id).value = q?.[key] ?? fallback;
        lastTarget = t;
        lastInternalSignature = internalSignature;
      }
      $('advInnerStatus').textContent = !!q
        ? 'لهذه المساحة أدراج داخلية محفوظة.'
        : 'اختر المساحة خلف الضلفة، ثم أدخل خلوصاتك.';
      doors.hidden = drawers.hidden = !s.designerTools?.innerDrawers.length;
      $('advGrainStatus').textContent =
        (s.designerTools?.grainGroups || [])
          .map((g, i) => `مجموعة ${i + 1}: ${g.parts.length} واجهات`)
          .join(' · ') || 'لا توجد مجموعة عروق.';
      if (measurement) {
        try {
          measurement = measureSurfaces(
            s,
            measurement.a,
            measurement.b,
            measurement.axis,
            measurement.aFace,
            measurement.bFace,
          );
        } catch {
          measurement = null;
        }
      }
    },
  };
}
