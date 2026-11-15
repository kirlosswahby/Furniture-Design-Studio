import { mountAppearanceControls } from './appearance-controls.js';
import { appearanceForFinish, validateAppearance } from '../domain/appearance.js';
import { templates, cats } from '../domain/templates.js';
import { createTemplateDesign } from '../domain/template-design.js';
import {
  fromCabinetDocument,
  configureBody,
  setBoardBinding,
  setPartSettings,
  resolveFreeLayout,
} from '../engine/free-layout.js';
import { escapeHtml } from '../rendering/html.js';
/** Additional workspace controls depend on a document API, never on the legacy active model. */
export function mountWorkspaceTools({
  element: $,
  repository,
  read,
  preview,
  selected,
  view,
  redraw,
  onTemplateOptions,
  onProject,
  onSaveProject,
  projectIdentity,
  onAppearance,
}) {
  const act = (fn) => {
    try {
      fn();
    } catch (e) {
      alert(e.message);
    }
  };
  $('workspaceCatalog').innerHTML = Object.entries(cats)
    .map(
      ([cat, name]) =>
        `<optgroup label="${escapeHtml(name)}">${templates
          .filter((t) => t[0] === cat)
          .map((t) => `<option value="${t[1]}">${escapeHtml(t[2])}</option>`)
          .join('')}</optgroup>`,
    )
    .join('');
  $('workspaceCatalog').value = 'base2';
  $('workspaceLoadTemplate').onclick = () =>
    act(() => {
      const t = templates.find((t) => t[1] === $('workspaceCatalog').value);
      preview(
        resolveFreeLayout({
          ...fromCabinetDocument(createTemplateDesign(t[1]), t[2]),
          autoEdgeVersion: 1,
        }),
        'تحميل القالب المرتبط بمحركه الأصلي',
      );
    });
  $('workspaceTemplateOptions').onclick = () => onTemplateOptions?.(read().sourceDocument);
  const fields = {
    assembly: 'bodyAssembly',
    baseType: 'bodyBase',
    baseHeight: 'bodyBaseHeight',
    baseRecess: 'bodyBaseRecess',
    rail: 'bodyRail',
    extraRails: 'bodyExtraRails',
    backSections: 'bodyBackSections',
    openTop: 'bodyOpenTop',
    hasLeft: 'bodyLeft',
    hasRight: 'bodyRight',
    hasTop: 'bodyTop',
    hasBottom: 'bodyBottom',
  };
  $('workspaceBodyApply').onclick = () =>
    act(() => {
      const patch = {};
      for (const [k, id] of Object.entries(fields)) {
        const e = $(id);
        patch[k] =
          e.type === 'checkbox'
            ? e.checked
            : e.type === 'number'
              ? Number(e.value)
              : ['extraRails'].includes(k)
                ? Number(e.value)
                : e.value;
      }
      preview(configureBody(read(), patch), 'تجميع الجسم والوزرة وشرائح الربط');
    });
  $('workspaceBindingApply').onclick = () =>
    act(() =>
      preview(
        setBoardBinding(
          read(),
          selected(),
          $('workspaceBinding').value,
          $('freeSpaceTarget').value || null,
        ),
        'تحديث ارتباط القطعة بالمقاس أو الخلية',
      ),
    );
  $('workspaceMaterialApply').onclick = () =>
    act(() => {
      if (!selected()) throw Error('اختر قطعة أولاً.');
      preview(
        setPartSettings(read(), selected(), {
          materialName: $('workspaceMaterial').value,
          grain: $('workspaceGrain').value,
          excludeFromCut: $('workspaceExclude').checked,
          shelfType: $('workspaceShelfType').value,
        }),
        'تحديث خامة القطعة والعروق والمطلوب قصه',
        false,
      );
    });
  const appearanceControls = mountAppearanceControls({ element: $, read, onChange: onAppearance });
  $('workspaceFinish').onchange = () =>
    act(() => {
      const finish = $('workspaceFinish').value;
      onAppearance(appearanceForFinish(finish), finish);
    });
  for (const [id, key] of [['workspaceDims', 'dimensions']])
    $(id).onclick = () => {
      view[key] = !view[key];
      $(id).classList.toggle('active', view[key]);
      redraw();
    };
  $('workspaceHidePart').onclick = () => {
    if (!selected()) return;
    view.hiddenIds ??= new Set();
    view.hiddenIds.has(selected())
      ? view.hiddenIds.delete(selected())
      : view.hiddenIds.add(selected());
    redraw();
  };
  $('workspaceShowAll').onclick = () => {
    view.hiddenIds?.clear();
    view.hideFaces = false;
    view.hideBack = false;
    redraw();
  };
  $('workspaceOpenPart').onclick = () => {
    const p = read().panels.find((p) => p.id === selected());
    if (!p || p.meta?.role !== 'face') return alert('اختر ضلفة أو واجهة درج.');
    view.openedIds ??= new Set();
    const key = p.motionGroup || p.id;
    view.openedIds.has(key) ? view.openedIds.delete(key) : view.openedIds.add(key);
    redraw();
  };
  $('workspaceProject').onclick = () => onProject?.();
  $('workspaceSaveProject').onclick = () => onSaveProject?.();
  $('workspaceSaveDefaults').onclick = () =>
    act(() => {
      const s = read(),
        old = repository.readJson('furnitureStudioPreferences', {});
      repository.writeJson('furnitureStudioPreferences', {
        ...old,
        freeWorkspace: {
          T: s.T,
          B: s.B,
          E: s.E,
          frontRecess: s.frontRecess ?? 0,
          finish: s.finish || 'wood',
          ...(s.appearance ? { appearance: s.appearance } : {}),
          bodyConfig:
            s.bodyConfig ||
            (s.sourceDocument
              ? Object.fromEntries(
                  [...Object.keys(fields), 'hasBack', 'back', 'groove', 'setback'].map((k) => [
                    k,
                    s.sourceDocument.model[k],
                  ]),
                )
              : null),
        },
      });
      alert('تم حفظ إعدادات الجسم والخامة والارتداد كافتراضي.');
    });
  $('workspaceLoadDefaults').onclick = () =>
    act(() => {
      const d = repository.readJson('furnitureStudioPreferences', {})?.freeWorkspace;
      if (!d) throw Error('لا توجد إعدادات افتراضية للمصمم الموحّد.');
      let s = read();
      Object.assign(s, { T: d.T, B: d.B, E: d.E, frontRecess: d.frontRecess, finish: d.finish });
      if (d.appearance) s.appearance = validateAppearance(d.appearance);
      else delete s.appearance;
      if (s.sourceDocument) {
        if (s.appearance) s.sourceDocument.model.appearance = structuredClone(s.appearance);
        else delete s.sourceDocument.model.appearance;
      }
      if (d.bodyConfig) s = configureBody(s, d.bodyConfig);
      preview(resolveFreeLayout(s), 'تطبيق إعداداتك الافتراضية');
    });
  return {
    render() {
      const s = read(),
        p = s.panels.find((p) => p.id === selected()),
        m = s.sourceDocument?.model || s.bodyConfig || {};
      for (const [k, id] of Object.entries(fields)) {
        const el = $(id);
        const value =
          m[k] ??
          {
            assembly: 'sides',
            baseType: 'none',
            baseHeight: 100,
            baseRecess: 50,
            rail: 80,
            backSections: 1,
            extraRails: 0,
            hasLeft: true,
            hasRight: true,
            hasTop: true,
            hasBottom: true,
            openTop: false,
          }[k];
        if (el.type === 'checkbox') el.checked = !!value;
        else el.value = value;
      }
      $('workspaceTemplateOptions').hidden = !s.sourceDocument;
      $('workspaceOrigin').textContent = s.sourceDocument
        ? 'قالب مرتبط: ألواحه وتجهيزاته تتبع إعدادات القالب التفصيلية. الخلايا والتقسيمات الحرة هنا لإضافاتك الجديدة؛ راجع أي تداخل قبل التصنيع.'
        : 'ألواح حرة: اختر ارتباط اللوح بالخلية أو تثبيت مقاسه.';
      appearanceControls.render();
      const board = s.layout?.boards.find((b) => b.id === (p?.sourceId || p?.id)) || p;
      $('workspaceBinding').value =
        board?.binding ||
        (board?.bounds || board?.anchor || board?.templatePart ? 'linked' : 'fixed');
      const material =
        p?.materialName || (p?.material === 'back' ? 'HDF / خشب ظهر' : 'كونتر ملزوق');
      if (![...$('workspaceMaterial').options].some((o) => o.value === material))
        $('workspaceMaterial').add(new Option(material, material));
      $('workspaceMaterial').value = material;
      $('workspaceGrain').value = p?.grain || 'L';
      $('workspaceExclude').checked = !!p?.excludeFromCut;
      $('workspaceShelfType').value = p?.shelfType || p?.meta?.shelfType || 'adjustable';
      $('workspaceShelfType').closest('label').hidden = p?.layoutKind !== 'shelf';
      $('workspaceSaveProject').hidden = !projectIdentity?.()?.projectId;
    },
  };
}
