import { frameModes } from '../domain/frame-assembly.js';
import { togglePart, closeAll } from '../rendering/open-state.js';
import {
  generalManufacturing,
  applyGeneralManufacturing,
} from '../application/manufacturing-settings.js';
import { sourceManufacturingDefaults } from '../application/unit-settings.js';
import { createUnitPicker } from './unit-picker.js';
import { mountKitchenControls, readKitchen } from './kitchen-controls.js';
import { createCatalogTemplate } from '../application/current-template.js';
import { mountFittingControls } from './fitting-controls.js';
import { withFitting } from '../domain/fittings.js';
import { validateBlind } from '../domain/kitchen.js';
import { calculateFreeDesign } from '../engine/free-designer.js';
import { defaultMaterialSet } from '../domain/material-catalog.js';
import { mountCatalogBindings } from './catalog-bindings.js';
import {
  bindFreeMaterials,
  defaultBindCabinet,
  selectPieceWood,
  selectPieceAccessory,
} from '../engine/material-binding.js';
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
  pickerSources,
  repository,
  read,
  preview,
  selected,
  selectedIds = () => [],
  view,
  redraw,
  onProject,
  onSaveProject,
  projectIdentity,
  onAppearance,
  catalogStore,
  openCatalog,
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
      closeAll(view);
      const t = templates.find((t) => t[1] === $('workspaceCatalog').value);
      preview(
        resolveFreeLayout({
          ...fromCabinetDocument(
            defaultBindCabinet(
              createCatalogTemplate(t[1], readKitchen(repository)),
              catalogStore.read(),
            ),
            t[2],
          ),
          autoEdgeVersion: 1,
        }),
        'تحميل القالب المرتبط بمحركه الأصلي',
      );
    });
  const loadCard = (item, data) => {
    closeAll(view);
    const n =
      data.documentType === 'free'
        ? structuredClone(data.state)
        : fromCabinetDocument(defaultBindCabinet(data, catalogStore.read()), item.name);
    preview(
      resolveFreeLayout({ ...n, autoEdgeVersion: n.autoEdgeVersion || 1 }),
      'فتح الوحدة المختارة',
    );
  };
  if (pickerSources) {
    const picker = createUnitPicker('designerUnitPicker', pickerSources);
    const button = document.createElement('button');
    button.id = 'workspaceBrowseUnits';
    button.className = 'primary';
    button.textContent = 'اختيار علبة بالصور';
    $('workspaceCatalog').parentElement.before(button);
    $('workspaceCatalog').parentElement.hidden = true;
    $('workspaceLoadTemplate').hidden = true;
    button.onclick = () => act(() => picker.open(loadCard));
  }
  mountKitchenControls(
    $('workspaceCatalog').closest('details') || $('workspaceCatalog').parentElement.parentElement,
    repository,
  );
  const fittings = mountFittingControls(
    $('workspaceCatalog').closest('details') || $('workspaceCatalog').parentElement.parentElement,
    {
      read: () => ({ documentType: 'free', state: read() }),
      parts: () => calculateFreeDesign(read()).parts,
      commit: (patch) => {
        let n = read();
        if ('fitting' in patch) n = withFitting(n, patch.fitting);
        if (patch.blindCorner) {
          n = structuredClone(n);
          if (!n.sourceDocument) throw Error('إعداد الركنة يخص قالب ركنة مرتبط.');
          n.sourceDocument.model.blindCorner = patch.blindCorner;
          validateBlind(n.sourceDocument.model);
        }
        preview(resolveFreeLayout(n), 'مراجعة تجهيز الوحدة أو الركنة');
      },
    },
  );
  const fields = {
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
      const s = read(),
        m = s.sourceDocument?.model || s.bodyConfig || {},
        old = frameModes(m),
        top = $('bodyAssembly').value === 'top' ? 'cover' : 'between',
        bottom = $('bodyBottomAssembly').value === 'top' ? 'cover' : 'between',
        supported =
          !s.sourceDocument?.template?.startsWith('studyDesk') &&
          !s.designerTools?.installationType;
      if (supported && (m.frameAssembly || old.top !== top || old.bottom !== bottom))
        patch.frameAssembly = { version: 1, top, bottom };
      preview(configureBody(s, patch), 'تجميع الجسم والوزرة وشرائح الربط');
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
  const catalogControls = mountCatalogBindings({
    element: $,
    store: catalogStore,
    read,
    applyMaterials: (set, accessories) =>
      preview(
        bindFreeMaterials(read(), set, accessories),
        'تطبيق خامات التصنيع والسماكات والإكسسوارات',
      ),
    openCatalog,
  });
  $('workspaceMaterial').onchange = () => {
    try {
      if (!selected()) throw Error('اختر قطعة أولًا.');
      let next = read();
      const ids = selectedIds().length ? selectedIds() : [selected()],
        ref = catalogControls.selectedWood();
      for (const id of ids)
        next = catalogControls.isCatalogChoice()
          ? ref?.kind === 'leg'
            ? selectPieceAccessory(next, id, ref)
            : selectPieceWood(next, id, ref)
          : setPartSettings(next, id, {
              woodRef: null,
              materialName: $('workspaceMaterial').value,
            });
      if (JSON.stringify(next) !== JSON.stringify(read()))
        preview(next, 'تحديث خامة القطعة', false);
    } catch (e) {
      alert(e.message);
      catalogControls.renderPiece(read().panels.find((p) => p.id === selected()));
    }
  };
  $('workspaceMaterialApply').onclick = () =>
    act(() => {
      if (!selected()) throw Error('اختر قطعة أولاً.');
      let next = read();
      const ids = selectedIds().length ? selectedIds() : [selected()];
      const ref = catalogControls.selectedWood();
      for (const id of ids) {
        next = catalogControls.isCatalogChoice()
          ? ref?.kind === 'leg'
            ? selectPieceAccessory(next, id, ref)
            : selectPieceWood(next, id, ref)
          : setPartSettings(next, id, {
              woodRef: null,
              materialName: $('workspaceMaterial').value,
            });
        next = setPartSettings(next, id, {
          grain: $('workspaceGrain').value,
          excludeFromCut:
            ref?.kind === 'leg' ||
            (!read().panels.find((p) => p.id === id)?.legRef && $('workspaceExclude').checked),
          shelfType: $('workspaceShelfType').value,
        });
      }
      preview(next, 'تحديث خامة القطعة والعروق والمطلوب قصه', false);
    });
  const appearanceControls = mountAppearanceControls({
    element: $,
    read,
    onChange: onAppearance,
    catalogStore,
    onWood: (group, wood) =>
      act(() => {
        const s = read(),
          set = { ...(s.materialSet || defaultMaterialSet(catalogStore.read())), [group]: wood };
        preview(
          bindFreeMaterials(s, set, s.accessorySet),
          'تغيير خامة ' + group,
          s.materialSet?.[group]?.T !== wood.T,
        );
      }),
  });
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
    if (!p || !['face', 'drawerbox'].includes(p.meta?.role))
      return alert('اختر ضلفة أو واجهة أو صندوق درج.');
    togglePart(view, p, read().panels);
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
          ...(s.materialSet ? { materialSet: s.materialSet, accessorySet: s.accessorySet } : {}),
          sourceManufacturing: sourceManufacturingDefaults(generalManufacturing(s)),
          bodyConfig:
            s.bodyConfig ||
            (s.sourceDocument
              ? Object.fromEntries(
                  [
                    ...Object.keys(fields),
                    'assembly',
                    'frameAssembly',
                    'hasBack',
                    'back',
                    'groove',
                    'setback',
                    'interiorRearGap',
                  ].map((k) => [k, s.sourceDocument.model[k]]),
                )
              : null),
        },
      });
      alert(
        'تم حفظ إعدادات الجسم والخامة والتصنيع العامة كافتراضي؛ دون المقاسات والتقسيمات أو تخصيصات الخلايا.',
      );
    });
  $('workspaceLoadDefaults').onclick = () =>
    act(() => {
      const stored = repository.readJson('furnitureStudioPreferences', {});
      let s = read();
      const d =
        stored?.freeWorkspace ||
        (s.sourceDocument && stored?.T !== undefined
          ? {
              T: stored.T,
              B: stored.B ?? s.B,
              E: stored.E ?? s.E,
              frontRecess: s.frontRecess ?? 0,
              finish: stored.finish ?? s.finish,
              sourceManufacturing: sourceManufacturingDefaults(stored),
              bodyConfig: Object.fromEntries(
                [
                  ...Object.keys(fields),
                  'assembly',
                  'frameAssembly',
                  'hasBack',
                  'back',
                  'groove',
                  'setback',
                  'interiorRearGap',
                ]
                  .filter((k) => stored[k] !== undefined)
                  .map((k) => [k, stored[k]]),
              ),
            }
          : null);
      if (!d)
        throw Error(
          'لا توجد إعدادات افتراضية متوافقة؛ الإعدادات القديمة الخاصة بالقالب تُطبق على وحدة بارامترية.',
        );
      Object.assign(s, { T: d.T, B: d.B, E: d.E, frontRecess: d.frontRecess, finish: d.finish });
      if (d.appearance) s.appearance = validateAppearance(d.appearance);
      else delete s.appearance;
      if (s.sourceDocument) {
        if (s.appearance) s.sourceDocument.model.appearance = structuredClone(s.appearance);
        else delete s.sourceDocument.model.appearance;
      }
      if (d.sourceManufacturing) {
        const patch = sourceManufacturingDefaults(d.sourceManufacturing);
        if (s.materialSet) for (const k of ['FT', 'drawerT', 'drawerBottomT']) delete patch[k];
        s = applyGeneralManufacturing(s, patch);
      }
      if (d.bodyConfig) s = configureBody(s, d.bodyConfig);
      if (d.materialSet) s = bindFreeMaterials(s, d.materialSet, d.accessorySet);
      preview(resolveFreeLayout(s), 'تطبيق إعداداتك الافتراضية');
    });
  return {
    render() {
      fittings.sync();
      const s = read(),
        p = s.panels.find((p) => p.id === selected()),
        m = s.sourceDocument?.model || s.bodyConfig || {};
      const mode = frameModes(m),
        supported =
          !s.sourceDocument?.template?.startsWith('studyDesk') &&
          !s.designerTools?.installationType;
      $('bodyAssemblyGroup').hidden = !supported;
      $('bodyBottomAssemblyGroup').hidden = !supported;
      $('bodyAssembly').value = mode.top === 'cover' ? 'top' : 'sides';
      $('bodyBottomAssembly').value = mode.bottom === 'cover' ? 'top' : 'sides';
      $('bodyAssembly').disabled = !m.hasTop && m.hasTop !== undefined;
      $('bodyBottomAssembly').disabled = !m.hasBottom && m.hasBottom !== undefined;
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
      $('workspaceOrigin').textContent = s.sourceDocument
        ? 'وحدة بارامترية: عدّل الجسم من التجميع، والتقسيمات من أدوات التقسيم، والواجهات من ضبط الخلايا. كل تعديل له معاينة على نفس الوحدة.'
        : 'ألواح حرة: اختر ارتباط اللوح بالخلية أو تثبيت مقاسه.';
      if (s.generatedDeleted?.length && s.layout?.cells?.length)
        $('workspaceOrigin').textContent +=
          ' بعض الواجهات لها تخصيص مستقل: عدّلها من ضبط الخلايا. الإعدادات العامة لا تلغي تخصيصاتها؛ راجع معاينة التغييرات المشتركة.';
      appearanceControls.render();
      const board = s.layout?.boards.find((b) => b.id === (p?.sourceId || p?.id)) || p;
      $('workspaceBinding').value =
        board?.binding ||
        (board?.bounds || board?.anchor || board?.templatePart ? 'linked' : 'fixed');
      catalogControls.render();
      catalogControls.renderPiece(p);
      const material =
        p?.materialName || (p?.material === 'back' ? 'HDF / خشب ظهر' : 'كونتر ملزوق');
      $('workspaceGrain').value = p?.grain || 'L';
      $('workspaceExclude').checked = !!p?.excludeFromCut || !!p?.legRef;
      $('workspaceExclude').disabled = !!p?.legRef;
      $('workspaceShelfType').value = p?.shelfType || p?.meta?.shelfType || 'adjustable';
      $('workspaceShelfType').closest('label').hidden = p?.layoutKind !== 'shelf';
      $('workspaceSaveProject').hidden = !projectIdentity?.()?.projectId;
    },
  };
}
