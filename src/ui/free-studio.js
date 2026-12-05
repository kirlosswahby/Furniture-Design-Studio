import { hasFrameAssembly } from '../domain/frame-assembly.js';
import { proposeMovableFrontEdges } from '../engine/free-layout.js';
import { closeAll, toggleAll, anyOpen, partOpen } from '../rendering/open-state.js';
import { mountSettingsOrganization } from './settings-organization.js';
import {
  localDefaults,
  editableCellConfiguration,
  transitionCellManufacturing,
} from '../application/manufacturing-settings.js';
import { mountDesignerPolish } from './designer-polish.js';
import { setSelectedDoorHinge, selectedDoorOwnsCell } from '../engine/door-selection.js';
import { hasRefinements } from '../domain/design-options.js';
import { applyTemplateSource } from '../engine/template-ownership.js';
import { mountPointMeasurement } from './point-measurement.js';
import { mountAssemblyOptions } from './assembly-options.js';
import { hasDesignOptions } from '../domain/design-options.js';
import { updateSourceCell } from '../engine/source-cell-edit.js';
import { mountBackStockReview } from './back-stock-review.js';
import { hasDrawerGroove } from '../domain/drawer-bottom.js';
import { mountDesignerTools } from './designer-tools.js';
import { hasKitchenFeatures } from '../domain/fittings.js';
import { slidingDefaults } from '../engine/sliding-front.js';
import { resizePiece } from '../engine/piece-resize.js';
import { mountWorkshop } from './workshop.js';
import { mountDrawerPlanner } from './drawer-planner.js';
import { catalogDocument } from '../application/catalog-document.js';
import { defaultBindFree, defaultBindCabinet } from '../engine/material-binding.js';
import { defaultMaterialSet, defaultAccessorySet } from '../domain/material-catalog.js';
import { accessoryBill } from '../engine/accessories.js';
import { appearanceOf } from '../domain/appearance.js';
import { withAppearance } from '../application/appearance.js';
import { cellConfigurations } from '../engine/cell-configuration.js';
import { workspaceDraft } from '../storage/workspace-draft.js';
import { mountDesignExperience } from './design-experience.js';
import { workspaceOperations } from '../engine/workspace.js';
import { editPieceDepth, redistributeShelves, equipLeaf } from '../engine/interior-workflow.js';
import { mountWorkspaceSections } from './workspace-sections.js';
import { receivesBackGroove } from '../engine/free-geometry.js';
import { mountContextControls } from './context-controls.js';
import { captureThumbnail } from '../rendering/thumbnails.js';
import { mountWorkspaceTools } from './workspace-tools.js';
import { drawSideSection } from '../rendering/free-sections.js';
import { isGeneratedJoint } from '../engine/generated-cabinet.js';
import { createFreeRenderer } from '../rendering/free-designer.js';
import { escapeHtml } from '../rendering/html.js';
import {
  createFreeContext,
  calculateFreeDesign,
  freeRound,
  validateFreeData,
} from '../engine/free-designer.js';
import {
  newFreeDesign,
  setPartSettings,
  fromCabinetDocument,
  configureBody,
  createFreeCabinet,
  appendFreePanel,
  addSpaceBoards,
  resolveFreeLayout,
  changeAssembly,
  freeSpaces,
  freeRegions,
  logicalBoards,
  selectedBoard,
  editFreeBoard,
  removeFreeBoard,
  duplicateFreeBoard,
  resizeFreeDesign,
  layoutPreview,
  overlaps,
  isGrooveJoint,
  independentShelves,
  configureCell,
  addCellShelves,
  configureSharedFront,
  removeSharedFront,
  setAssemblyClearances,
  configureBack,
  detachFreeSegments,
} from '../engine/free-layout.js';
import { decodeFreeBackup } from '../storage/backups.js';
import { storageKeys } from '../storage/repository.js';
import { createHistory } from '../application/history.js';

/** Free designer owns its document, relationships, previews and history; cabinet editor is untouched. */
export function createFreeStudio({
  element: $,
  show,
  repository,
  download,
  sourceControls,
  pickerSources,
  onProject,
  onSaveProject,
  catalogStore,
  openCatalog,
}) {
  const fresh = () => {
    const s = { ...newFreeDesign(), autoEdgeVersion: 1, drawerVerticalMin: 20 };
    try {
      const c = catalogStore.read();
      s.materialSet = defaultMaterialSet(c);
      s.accessorySet = defaultAccessorySet(c);
    } catch (e) {
      alert('تعذر قراءة الكتالوج؛ استورد نسخته الاحتياطية من الخامات والإكسسوارات. ' + e.message);
    }
    return setAssemblyClearances(s, 0);
  };
  let draftWritesPaused = false;
  let state = fresh(),
    selected = null,
    ownerPicked = null,
    pieceIds = new Set(),
    target = null,
    targets = new Set(),
    dirtyFields = new Set(),
    editingId = null,
    projectLink = null,
    history = createHistory(60),
    camera = { yaw: -0.54, pitch: 0.26, zoom: 1 },
    projected = [],
    error = '',
    pending = null,
    pendingSelection = null,
    context = createFreeContext(state),
    showNames = false,
    view = {
      hardware: true,
      hideFaces: false,
      hideBack: false,
      ghost: false,
      explode: false,
      open: false,
    },
    invalidIds = [];
  const canvas = $('freeCanvas'),
    renderer = createFreeRenderer({
      onView(view, id, state) {
        const p = state.panels.find((p) => p.id === id),
          active = !!p && ['face', 'drawerbox'].includes(p.meta?.role),
          open = active && partOpen(view, p);
        $('freeOpen').textContent = anyOpen(view) ? 'غلق الكل' : 'فتح الكل';
        $('freeOpen').classList.toggle('active', anyOpen(view));
        $('freeOpen').setAttribute('aria-pressed', String(anyOpen(view)));
        $('workspaceOpenPart').disabled = !active;
        $('workspaceOpenPart').textContent = open ? 'غلق المحدد' : 'فتح المحدد';
        $('workspaceOpenPart').classList.toggle('active', open);
        $('workspaceOpenPart').setAttribute('aria-pressed', String(open));
      },
      canvas,
      element: $,
      derive: (p) => context.freeDerived(p),
      state: () => ({
        freeState: state,
        view,
        freeCamera: camera,
        freeSelected: selected,
        selectedIds: [...pieceIds],
        invalidIds,
        showNames,
        selectedSource: source()?.id,
        measurement: pointMeasure?.measurement() || advanced?.measurement(),
      }),
    });
  const snapshot = () => structuredClone(state),
    source = () => selectedBoard(state, selected),
    currentParts = () => calculateFreeDesign(state).parts;
  function apply(next, { selection = selected } = {}) {
    pointMeasure?.clear();
    history.remember(state);
    state = next;
    selected = state.panels.some((p) => p.id === selection) ? selection : null;
    pending = null;
    render(true);
  }
  let liveCellEdit = false;
  function propose(next, title, preview = true, allowIndependent = true) {
    if (liveCellEdit) preview = false;
    $('freeStatus').dataset.editMode = liveCellEdit ? 'live' : 'preview';
    if (allowIndependent && next.layout && $('freeIndependent').checked)
      next = independentShelves(next);
    const calc = calculateFreeDesign(next);
    if (calc.issues.length) throw Error(calc.issues.join(' | '));
    const info = layoutPreview(state, next);
    if (!preview) {
      apply(next);
      if (liveCellEdit) {
        $('freeStatus').textContent = calc.collisions.length
          ? calc.collisions.join(' | ')
          : 'تم التحديث المباشر للرسم والمساقط والقطعيات.';
        if (calc.collisions.length) alert(calc.collisions.join(' | '));
      }
      return;
    }
    pending = next;
    const oldSources = new Set((state.layout?.boards || state.panels).map((p) => p.id));
    pendingSelection =
      (next.layout?.boards || next.panels).filter((p) => !oldSources.has(p.id)).at(-1)?.id ||
      selected;
    render(true);
    $('freePlanTitle').textContent = title;
    $('freePlanSummary').textContent =
      `قبل: ${info.before} قطع · بعد: ${info.after} قطع تصنيع · ${info.splitSources} ألواح مقسّمة. الخلوص عند كل جهة من القاطع: ${next.layout?.gap || 0} مم.`;
    $('freePlanRows').innerHTML =
      info.changed
        .concat(
          state.panels
            .filter((p) => !next.panels.some((q) => q.id === p.id))
            .map((p) => ({ ...p, name: 'سيُحذف: ' + p.name })),
        )
        .map(
          (p) =>
            `<tr><td>${escapeHtml(p.id)}</td><td>${escapeHtml(p.name)}</td><td dir="ltr">${[p.w, p.h, p.d].map(freeRound).join(' × ')}</td></tr>`,
        )
        .join('') || '<tr><td colspan="3">لا يتغير مقاس القطع؛ يتم تحديث العلاقات فقط.</td></tr>';
    $('freePlanWarnings').textContent = calc.collisions.length
      ? calc.collisions.join(' | ')
      : '✓ لا توجد تقاطعات حجمية في التكوين المقترح.';
    $('freePlanWarnings').className = calc.collisions.length ? 'error' : 'good';
    drawFront(next, $('freePlanSvg'), null, false);
    $('freePlan').showModal();
    $('freePlanConfirm').focus();
  }
  function action(task) {
    try {
      task();
    } catch (e) {
      $('freeStatus').textContent = e.message;
      $('freeStatus').className = 'notice error';
      alert(e.message);
      render(true);
    }
  }
  function closePlan() {
    pending = null;
    $('freePlan').close();
    render(true);
  }
  $('freePlanCancel').onclick = closePlan;
  $('freePlan').addEventListener('cancel', () => {
    pending = null;
    render(true);
  });
  $('freePlanConfirm').onclick = () => {
    if (!pending) return;
    const next = pending,
      selection = pendingSelection;
    $('freePlan').close();
    apply(next, { selection });
  };
  function drawFront(document, svg, chosen, interactive = true) {
    const parts = calculateFreeDesign(document).parts,
      spaces = freeSpaces(document),
      scale = Math.min(740 / document.W, 330 / document.H),
      pad = 35,
      w = document.W * scale,
      h = document.H * scale;
    svg.setAttribute('viewBox', `0 0 ${w + 2 * pad} ${h + 2 * pad}`);
    svg.innerHTML =
      `<rect x="${pad}" y="${pad}" width="${w}" height="${h}" fill="#f9f6ef" stroke="#b4a288"/>` +
      spaces
        .map(
          (c) =>
            `<g data-free-space="${escapeHtml(c.id)}" tabindex="${interactive ? '0' : '-1'}" role="button" aria-label="فراغ ${c.number}: ${freeRound(c.w)} في ${freeRound(c.h)} مم"><rect x="${pad + c.x * scale}" y="${pad + (document.H - c.y - c.h) * scale}" width="${c.w * scale}" height="${c.h * scale}" fill="${(interactive ? targets.has(c.id) : c.id === chosen) ? '#dbeafe' : '#f8fafc'}" stroke="${c.id === chosen ? '#2563eb' : '#dbe3ea'}"/><text x="${pad + (c.x + c.w / 2) * scale}" y="${pad + (document.H - c.y - c.h / 2) * scale - 4}" text-anchor="middle" font-size="13" fill="#284d68">${c.number}</text><text x="${pad + (c.x + c.w / 2) * scale}" y="${pad + (document.H - c.y - c.h / 2) * scale + 13}" text-anchor="middle" font-size="10" fill="#52677c" direction="ltr">${freeRound(c.w)} × ${freeRound(c.h)}</text></g>`,
        )
        .join('') +
      parts
        .filter((p) => p.role !== 'vertical')
        .map(
          (p) =>
            `<rect x="${pad + p.x * scale}" y="${pad + (document.H - p.y - p.h) * scale}" width="${p.w * scale}" height="${p.h * scale}" fill="${p.id === selected ? '#3b82f6' : '#c19a68'}" stroke="#8d6d44" stroke-width=".6" pointer-events="none"/>`,
        )
        .join('') +
      `<text x="${pad + w / 2}" y="20" text-anchor="middle" font-size="12" fill="#425a70">عرض ${document.W} مم</text><text x="${pad + w / 2}" y="${h + pad + 22}" text-anchor="middle" font-size="11" fill="#425a70">كل فراغ: العرض الصافي × الارتفاع الصافي بالمليمتر</text>`;
    if (interactive)
      svg.querySelectorAll('[data-free-space]').forEach((el) => {
        const choose = (e) => {
          const id = el.dataset.freeSpace;
          if (e?.ctrlKey || e?.metaKey || $('freeMulti').checked) {
            if (targets.has(id)) targets.delete(id);
            else targets.add(id);
          } else targets = new Set([id]);
          target = [...targets].at(-1) || null;
          render();
        };
        el.onclick = choose;
        el.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            choose(e);
          }
        };
      });
  }
  function render(sync = false) {
    pointMeasure?.sync(state);
    context = createFreeContext(state);
    const calc = calculateFreeDesign(state);
    error = calc.issues.join(' | ');
    invalidIds = [];
    for (let i = 0; i < calc.parts.length; i++)
      for (let j = i + 1; j < calc.parts.length; j++)
        if (
          overlaps(calc.parts[i], calc.parts[j]) &&
          !isGrooveJoint(state, calc.parts[i], calc.parts[j]) &&
          !isGeneratedJoint(calc.parts[i], calc.parts[j])
        )
          invalidIds.push(calc.parts[i].id, calc.parts[j].id);
    const leafSpaces = freeSpaces(state),
      spaces = leafSpaces.concat(
        freeRegions(state).filter((r) => !leafSpaces.some((c) => c.id === r.id)),
      );
    if (target && !spaces.some((c) => c.id === target)) target = null;
    targets = new Set([...targets].filter((id) => spaces.some((c) => c.id === id)));
    if (target && !targets.size) targets.add(target);
    if (sync) {
      $('freeName').value = state.name;
      for (const k of ['W', 'H', 'D', 'T', 'B', 'E']) $('free' + k).value = state[k];
    }
    for (const id of ['freeCellThickness', 'freeCellDrawerT', 'freeCellBottomT'])
      $(id).readOnly = !!state.materialSet;
    $('freeT').readOnly = !!state.materialSet;
    $('freeB').readOnly = !!state.materialSet;
    $('freeT').title = $('freeB').title = state.materialSet
      ? 'السمك حسب الخامة؛ غيّره من قسم الخامات المرتبطة بالتصنيع'
      : '';
    $('freeAssembly').value = state.layout?.policy || 'divider-continuous';
    $('freeJointGap').value = state.layout?.gap || 0;
    $('freeSpaceTarget').innerHTML =
      '<option value="">الوحدة كلها</option>' +
      spaces
        .map(
          (c) =>
            `<option value="${escapeHtml(c.id)}">فراغ ${c.number} · ${freeRound(c.w)} × ${freeRound(c.h)} مم</option>`,
        )
        .join('');
    $('freeSpaceTarget').value = target || '';
    const picked = state.panels.find((p) => p.id === selected);
    if (
      selected !== ownerPicked &&
      picked?.meta?.role === 'face' &&
      !picked.meta.sliding &&
      !picked.meta.blindFixed
    ) {
      if (picked.cellSpace) {
        target = picked.cellSpace;
        const own = state.layout?.cells?.find((c) => c.id === picked.cellId);
        targets = new Set(own?.spaces || [target]);
      } else {
        const a = freeRegions(state).find((a) => a.sourceFaces?.includes(picked.id));
        if (a) {
          target = a.id;
          targets = new Set([target]);
        }
      }
    }
    if (selected !== ownerPicked && picked?.meta?.blindFixed) {
      target = null;
      targets.clear();
    }
    ownerPicked = selected;
    cellFields();
    if (sync) {
      $('freeFrontRecess').value = state.frontRecess ?? 0;
      $('freeBackMode').value =
        state.backConfig?.mode ||
        (state.panels.some((p) => p.layoutKind === 'back' || p.anchor === 'back')
          ? 'legacy'
          : 'none');
      $('freeBackGroove').value = state.backConfig?.groove ?? 8;
      $('freeBackSetback').value = state.backConfig?.setback ?? 10;
    }
    const scope = spaces.find((c) => c.id === target);
    $('freeScopeInfo').textContent = scope
      ? `الإضافة داخل فراغ ${scope.number}: ${freeRound(scope.w)} عرض × ${freeRound(scope.h)} ارتفاع مم`
      : 'الإضافة على الوحدة كلها. اختَر فراغاً من المسقط لإضافة أجزاء داخله فقط.';
    $('freeMetricSpaces').textContent = spaces.length;
    $('freeMetricBoards').textContent = state.layout?.boards.length ?? state.panels.length;
    $('freeMetricParts').textContent = state.panels.length;
    $('freeCount').textContent = state.panels.length + ' قطعة';
    for (const el of $('freeInspector').querySelectorAll('input,select'))
      el.disabled = !!source()?.cellId;
    $('freeUndo').disabled = !history.past.length;
    $('freeViewUndo').disabled = !history.past.length;
    $('freeRedo').disabled = !history.future.length;
    $('freeViewRedo').disabled = !history.future.length;
    $('freeParts').innerHTML =
      state.panels
        .map(
          (p) =>
            `<div class="part ${selected === p.id ? 'selected' : ''} ${invalidIds.includes(p.id) ? 'free-collision' : ''}" data-free-part="${escapeHtml(p.id)}"><span class="name"><b>${escapeHtml(p.id)}</b> · ${escapeHtml(p.name)}${p.sourceId && p.sourceId !== p.id ? `<small class="free-origin">من اللوح ${escapeHtml(p.sourceId)}</small>` : ''}</span><small dir="ltr">${context.freeDimensions(p).map(freeRound).join(' × ')}</small></div>`,
        )
        .join('') || '<div class="muted">ابدأ بجسم جاهز، أو أضف ألواحاً يدويًا.</div>';
    $('freeParts')
      .querySelectorAll('[data-free-part]')
      .forEach(
        (el) =>
          (el.onclick = (event) => {
            const id = el.dataset.freePart;
            if (event.ctrlKey || event.metaKey) {
              pieceIds.has(id) ? pieceIds.delete(id) : pieceIds.add(id);
            } else pieceIds = new Set([id]);
            ownerPicked = null;
            selected = id;
            const p = state.panels.find((p) => p.id === selected);
            if (p?.cellSpace) {
              target = p.cellSpace;
              const c = state.layout?.cells?.find((c) => c.id === p.cellId);
              targets = new Set(c?.spaces || [target]);
            }
            render();
          }),
      );
    $('freeCuts').innerHTML = state.panels
      .map((p) => {
        const d = context.freeDimensions(p),
          c = context.freeCut(p);
        return `<tr data-cut-part="${escapeHtml(p.id)}" class="${invalidIds.includes(p.id) ? 'free-collision' : ''}"><td>${escapeHtml(p.id)} · ${escapeHtml(p.name)}${p.excludeFromCut ? ' · مستبعد من القص' : ''}</td><td dir="ltr">${d.map(freeRound).join(' × ')}</td><td dir="ltr">${c.join(' × ')}</td><td>${escapeHtml(p.materialName || (p.material === 'back' ? 'HDF / خشب ظهر' : 'كونتر ملزوق'))}</td><td>${escapeHtml(p.grain)}</td><td>${Object.entries(
          p.edges,
        )
          .filter(([, v]) => v)
          .map(([k]) => ({ top: 'طول 1', bottom: 'طول 2', left: 'عرض 1', right: 'عرض 2' })[k])
          .join(
            ' · ',
          )}</td><td>${p.excludeFromCut ? 'مستبعد' : 'نعم'}</td><td>${escapeHtml(workspaceOperations(state, p).join(' · '))}</td></tr>`;
      })
      .join('');
    const board = source(),
      physical = state.panels.find((p) => p.id === selected);
    $('freeInspector').hidden = !board;
    $('freeNoSelection').hidden = !!board;
    if (board) {
      const raw = state.layout
          ? logicalBoards(state).find((p) => p.id === board.id) || context.freeDerived(board)
          : context.freeDerived(board),
        siblings = state.panels.filter((p) => (p.sourceId || p.id) === board.id);
      $('freeSourceInfo').textContent = board.cellId
        ? 'قطعة محسوبة تلقائياً؛ عدّل التجهيز من بطاقة الخلية، أو اختر مفتوحة لإزالته.'
        : siblings.length > 1
          ? `اللوح ${board.id} ينتج ${siblings.length} قطع. التعديلات هنا تخص اللوح كله. استخدم «فصل الأجزاء» لتحريرها كل واحدة بمفردها.`
          : `القطعة ${physical.id} · ${board.bounds ? 'مرتبطة بالفراغ وتتبع تغيره' : 'مقاسات يدوية أو جسم مرتبط بالأبعاد الكلية'}`;
      for (const [key, field] of [
        ['name', 'Name'],
        ['x', 'X'],
        ['y', 'Y'],
        ['z', 'Z'],
        ['w', 'W'],
        ['h', 'H'],
        ['d', 'D'],
        ['role', 'Role'],
        ['fit', 'Fit'],
        ['material', 'Material'],
        ['grain', 'Grain'],
      ])
        $('fp' + field).value = ['x', 'y', 'z', 'w', 'h', 'd'].includes(key)
          ? freeRound((siblings.length === 1 ? physical : raw)[key])
          : physical[key];
      $('fpFit').value = board.fit;
      if (board.templatePart) {
        $('fpRole').disabled = true;
        $('fpFit').disabled = true;
      }
      for (const box of $('fpEdges').querySelectorAll('input'))
        box.checked = !!physical.edges[box.dataset.edge];
      $('freeDetach').disabled = siblings.length < 2;
    }
    $('freeValidation').innerHTML =
      (error
        ? `<span class="error">${escapeHtml(error)}</span>`
        : '<span class="good">✓ المقاسات الأساسية سليمة.</span>') +
      (calc.collisions.length
        ? `<div class="error">${escapeHtml(calc.collisions.join(' | '))}</div>`
        : '<div class="good">✓ لا توجد تقاطعات حجمية بين القطع.</div>') +
      '<p class="muted">الخلوصات والوصلات والتخريم تحتاج مراجعة حسب الخامة والإكسسوارات الفعلية.</p>';
    $('freeStatus').textContent =
      `${state.W} × ${state.H} × ${state.D} مم · ${state.panels.length} قطعة تصنيع · ${calc.collisions.length ? 'راجع القطع المظللة بالأحمر' : 'الرسم وبيان القطعيات من نفس الألواح'}`;
    $('freeStatus').className = 'notice';
    drawFront(state, $('freeFrontPlan'), target);
    if ($('designAccessories')) {
      let bill = [];
      try {
        bill = accessoryBill(state, state.panels);
      } catch {}
      $('designAccessories').innerHTML = bill
        .map(
          (a) =>
            `<tr><td>${escapeHtml(a.code + ' · ' + a.name)}</td><td>${a.lengthMm ?? '—'}${a.sizing === 'represented' ? ' (عمق الصندوق)' : ''}</td><td>${a.quantity}</td><td>${a.unit === 'pair' ? 'زوج' : 'قطعة'}</td><td>${a.price === null ? 'غير محدد' : a.price}</td><td>${a.total === null ? 'غير محدد' : a.total}</td></tr>`,
        )
        .join('');
    }
    tools.render();
    polish?.sync();
    sourceControls?.sync();
    advanced?.render();
    workshop?.update();
    backReview?.update();
    assemblyOptions?.update();
    contextControls.render();
    sections?.render();
    experience?.render();
    organization?.sync();
    persistDraft();
    drawSideSection($('workspaceSide'), state, calc.parts, selected, (id) => {
      ownerPicked = null;
      selected = id;
      render();
    });
    projected = renderer.draw();
  }
  function add(type, count = 1) {
    action(() => {
      const base = { ...state, interiorVersion: 1, rearClearance: state.rearClearance ?? 0 };
      const next = ['shelf', 'divider'].includes(type)
        ? addSpaceBoards(base, target, type, count)
        : appendFreePanel(state, type);
      propose(
        next,
        type === 'divider'
          ? 'إضافة قواطيع ومعالجة الأرفف المتقاطعة'
          : type === 'shelf'
            ? 'إضافة أرفف ومعالجة القواطيع المتقاطعة'
            : 'إضافة لوح',
        true,
      );
    });
  }

  const deskWidthLabel = document.createElement('label');
  deskWidthLabel.hidden = true;
  deskWidthLabel.innerHTML =
    'عرض وحدة المكتب المختارة (مم)<input id="deskCellWidth" type="number" min="240" max="550">';
  $('freeCellMode').closest('label').after(deskWidthLabel);
  const slidingPanel = document.createElement('div');
  slidingPanel.id = 'slidingSettings';
  slidingPanel.className = 'card embedded';
  const slidingLabels = {
    slidingCount: 'عدد الضلف',
    trackCount: 'عدد المسارات',
    trackDepth: 'الحيز الكلي لنظام الجرار مم',
    trackClearance: 'خلوص خلف النظام وبين المسارات مم',
    slidingOverlap: 'التراكب عند كل ملتقى مم',
    slidingSideGap: 'الخلوص بكل جانب مم',
    slidingTopGap: 'خلوص أعلى الضلف مم',
    slidingBottomGap: 'خلوص أسفل الضلف مم',
  };
  slidingPanel.innerHTML =
    '<h3>ضلف جرار — مقاسات قابلة للضبط</h3><p>قيم مبدئية للتجربة، راجع مقاسات نظام المورد قبل التصنيع. الرأس والقاعدة يظلان بأبعادهما. الأرفف والقواطيع المرتبطة ترتد إلى الحيز + الخلوص.</p><div class="two">' +
    Object.entries(slidingLabels)
      .map(
        ([k, n]) =>
          '<label>' +
          n +
          '<input id="' +
          k +
          '" type="number" min="0" step=".1" value="' +
          slidingDefaults[k] +
          '"></label>',
      )
      .join('') +
    '</div><label>نظام الجرار من الكتالوج<select id="slidingReference"><option value="">غير محدد — مراجعة مطلوبة</option></select></label>';
  $('freeCellMode').closest('.card').append(slidingPanel);
  $('freeCellMode').add(new Option('ضلف جرار', 'sliding'));
  for (const k of Object.keys(slidingDefaults))
    $(k).onchange = () => {
      dirtyFields.add(k);
      $('freeCellApply').disabled = false;
    };
  $('slidingReference').onchange = () => {
    dirtyFields.add('slidingRef');
    $('freeCellApply').disabled = false;
  };
  let drawerPlanner, workshop, backReview, assemblyOptions, pointMeasure, polish, organization;
  function cellFields() {
    dirtyFields.clear();
    const selectedIds = targets.size ? [...targets] : target ? [target] : [];
    const configs = [
      ...new Map(
        selectedIds
          .flatMap((id) => cellConfigurations(state, id))
          .map((c) => [c.ownerId || JSON.stringify(c), c]),
      ).values(),
    ];
    $('freeSelectionInfo').textContent =
      `${selectedIds.length} خلايا محددة؛ التعديل يخص الحقول التي تغيّرها فقط. الواجهة المشتركة إجراء منفصل.`;
    for (const [id, key, def] of [
      ['freeCellMode', 'mode', 'open'],
      ['deskCellWidth', 'width', 380],
      ['freeCellMount', 'mount', 'inset'],
      ['freeCellDoors', 'doors', 1],
      ['freeCellDrawers', 'drawers', 2],
      ['freeCellHinge', 'hinge', 'right'],
      ['freeCellSlide', 'slide', 12.5],
      ['freeCellDepth', 'depth', 0],
      ['freeCellGap', 'gap', 2],
      ['freeCellBetweenGap', 'betweenGap', 2],
      ['freeCellHandle', 'handle', 'bar'],
      ['freeCellHandleSize', 'handleSize', 96],
      ['freeCellHandlePosition', 'handlePosition', 'auto'],
      ['freeCellThickness', 'thickness', state.T],
      ['freeCellRear', 'rear', 30],
      ['freeCellTopOffset', 'topOffset', 30],
      ['freeCellBottomOffset', 'bottomOffset', 30],
      ['freeCellDrawerT', 'drawerT', 18],
      ['freeCellBottomT', 'bottomT', 8],
      ['freeCellHeights', 'heights', ''],
      ['freeCellBottomMode', 'bottomMode', 'inside'],
      ['freeCellBottomRise', 'bottomRise', 10],
      ['freeCellBottomGroove', 'bottomGroove', 8],
    ]) {
      const el = $(id),
        values = configs.map((c) => c?.[key] ?? (key === 'betweenGap' && c ? (c.gap ?? def) : def)),
        mixed = values.length > 1 && values.some((v) => v !== values[0]);
      if (el.tagName === 'SELECT') {
        el.querySelector('option[value="__mixed__"]')?.remove();
        if (mixed) {
          const op = document.createElement('option');
          op.value = '__mixed__';
          op.textContent = 'متعددة';
          el.append(op);
        }
      }
      el.value = mixed ? (el.tagName === 'SELECT' ? '__mixed__' : '') : (values[0] ?? def);
      el.placeholder = mixed ? 'متعددة' : el.placeholder;
      el.onchange = () => {
        dirtyFields.add(key);
        $('freeCellApply').disabled = false;
        contextControls.visibility();
        drawerPlanner?.sync();
      };
    }
    for (const [k, v] of Object.entries(slidingDefaults)) $(k).value = configs[0]?.[k] ?? v;
    const saved = configs[0]?.slidingRef,
      items = catalogStore.read().accessories.filter((a) => a.kind === 'sliding' && a.active);
    if (saved && !items.some((a) => a.code === saved.code)) items.push(saved);
    $('slidingReference').replaceChildren(
      new Option('غير محدد — مراجعة مطلوبة', ''),
      ...items.map((a) => new Option(a.code + ' · ' + a.name, a.code)),
    );
    $('slidingReference').value = saved?.code ?? '';
    $('deskCellWidth').closest('label').hidden = !configs[0]?.deskSide;
    $('freeCellApply').disabled = !!configs[0]?.seating || !dirtyFields.size;
    drawerPlanner?.sync();
  }
  $('freeCellShelvesApply').onclick = () =>
    action(() => {
      if (!target) throw Error('حدد خلية أولاً.');
      let next = state;
      for (const id of targets.size ? [...targets] : [target])
        next = addCellShelves(
          { ...next, interiorVersion: 1, rearClearance: next.rearClearance ?? 0 },
          id,
          Number($('freeCellShelfCount').value),
          Number($('freeCellShelfRecess').value),
        );
      propose(next, 'إضافة أرفف داخل الخلية مع الحفاظ على الواجهة الخارجية');
    });
  $('freeCellApply').onclick = () =>
    action(() => {
      if (!target) throw Error('اختار خلية من المسقط أولاً.');
      const cfg = {
        ...Object.fromEntries(Object.keys(slidingDefaults).map((k) => [k, Number($(k).value)])),
        slidingRef:
          catalogStore.read().accessories.find((a) => a.code === $('slidingReference').value) ??
          null,
        mode: $('freeCellMode').value,
        width: Number($('deskCellWidth').value),
        mount: $('freeCellMount').value,
        doors: Number($('freeCellDoors').value),
        drawers: Number($('freeCellDrawers').value),
        hinge: $('freeCellHinge').value,
        slide: Number($('freeCellSlide').value),
        depth: Number($('freeCellDepth').value),
        gap: Number($('freeCellGap').value),
        betweenGap: Number($('freeCellBetweenGap').value),
        handle: $('freeCellHandle').value,
        handleSize: Number($('freeCellHandleSize').value),
        handlePosition: $('freeCellHandlePosition').value,
        thickness: Number($('freeCellThickness').value),
        rear: Number($('freeCellRear').value),
        topOffset: Number($('freeCellTopOffset').value),
        bottomOffset: Number($('freeCellBottomOffset').value),
        drawerT: Number($('freeCellDrawerT').value),
        bottomT: Number($('freeCellBottomT').value),
        heights: $('freeCellHeights').value,
        bottomMode: $('freeCellBottomMode').value,
        bottomGroove: Number($('freeCellBottomGroove').value),
        bottomRise: Number($('freeCellBottomRise').value),
      };
      let next = { ...state, interiorVersion: 1 };
      const ids = targets.size ? [...targets] : [target];
      if (!dirtyFields.size) return;
      const patch = Object.fromEntries(Object.entries(cfg).filter(([k]) => dirtyFields.has(k)));
      if (
        Object.keys(patch).length === 1 &&
        patch.hinge &&
        ids.every((id) => selectedDoorOwnsCell(state, selected, id)) &&
        state.panels.find((p) => p.id === selected)?.meta?.role === 'face'
      ) {
        propose(
          setSelectedDoorHinge(state, selected, patch.hinge),
          'تغيير اتجاه الضلفة المحددة فقط',
          true,
          false,
        );
        return;
      }
      if (
        patch.mode === 'drawer' &&
        ids.some((id) => cellConfigurations(state, id).some((c) => c.mode !== 'drawer'))
      )
        patch.drawerVerticalMin = 20;
      if (
        patch.mode === 'drawer' &&
        !patch.bottomMode &&
        ids.every((id) => cellConfigurations(state, id).every((c) => c.mode !== 'drawer'))
      ) {
        patch.bottomMode = localDefaults(state, 'drawer').bottomMode || 'groove';
        patch.bottomGroove = Number($('freeCellBottomGroove').value);
      }
      if (patch.bottomMode === 'groove' && patch.bottomGroove === undefined)
        patch.bottomGroove = Number($('freeCellBottomGroove').value);
      if (patch.mode === 'sliding') {
        Object.assign(
          patch,
          Object.fromEntries(Object.keys(slidingDefaults).map((k) => [k, cfg[k]])),
          { slidingRef: cfg.slidingRef },
        );
        if (!dirtyFields.has('handle')) patch.handle = 'none';
      }
      for (const id of ids) {
        const region = freeRegions(next).find((r) => r.id === id);
        const sourceFace = next.panels.find((p) => region?.sourceFaces?.includes(p.id));
        const m = next.sourceDocument?.model;
        const old = cellConfigurations(next, id)[0];
        const useNew =
          old?.clearanceVersion === 2 ||
          !old ||
          ['mount', 'gap', 'betweenGap', 'mode'].some((k) => dirtyFields.has(k));
        const effective = cellConfigurations(next, id)[0];
        const destination = !dirtyFields.has('mode') ? effective?.ownerId || id : id;
        const routed = updateSourceCell(next, destination, patch);
        if (routed) {
          next = routed;
          continue;
        }
        next = equipLeaf(next, destination, {
          ...localDefaults(next, patch.mode || old?.mode || 'door'),
          mode: old?.mode || 'open',
          ...(old?.mode !== 'open' || sourceFace
            ? patch.mode && patch.mode !== old.mode
              ? editableCellConfiguration(transitionCellManufacturing(next, old, patch.mode))
              : editableCellConfiguration(old)
            : {}),
          ...patch,
          ...(useNew
            ? {
                clearanceVersion: 2,
                betweenGap:
                  patch.betweenGap ??
                  (old?.mode === 'open'
                    ? localDefaults(next, patch.mode).betweenGap
                    : (old?.betweenGap ?? old?.gap ?? 2)),
              }
            : {}),
        });
      }
      if (patch.hinge) {
        for (const p of next.panels.filter((p) =>
          ids.some((id) => selectedDoorOwnsCell(next, p.id, id)),
        ))
          if (next.partSettings?.[p.id]?.hinge !== undefined)
            next.partSettings[p.id].hinge = patch.hinge;
        next = resolveFreeLayout(next);
      }
      propose(next, 'استبدال تجهيز الخلية: راجع القطع المحذوفة والمضافة قبل الاعتماد');
    });
  $('freeShared').onclick = () =>
    action(() =>
      propose(
        configureSharedFront(state, [...targets], {
          ...Object.fromEntries(Object.keys(slidingDefaults).map((k) => [k, Number($(k).value)])),
          slidingRef:
            catalogStore.read().accessories.find((a) => a.code === $('slidingReference').value) ??
            null,
          mode: $('freeCellMode').value === 'sliding' ? 'sliding' : 'door',
          doors: Number($('freeCellDoors').value) || 1,
          mount: ['inset', 'overlay', 'full-overlay'].includes($('freeCellMount').value)
            ? $('freeCellMount').value
            : 'inset',
          clearanceVersion: 2,
          betweenGap: Number($('freeCellBetweenGap').value) || 0,
          handle: $('freeCellMode').value === 'sliding' ? 'none' : $('freeCellHandle').value,
          handleSize: Number($('freeCellHandleSize').value) || 96,
          handlePosition: $('freeCellHandlePosition').value,
          gap: Number($('freeCellGap').value) || 0,
          thickness: Number($('freeCellThickness').value) || state.T,
          hinge: $('freeCellHinge').value === 'left' ? 'left' : 'right',
        }),
        'واجهة مشتركة تغطي الخلايا المحددة',
      ),
    );
  $('freeUnshare').onclick = () =>
    action(() =>
      propose(removeSharedFront(state, [...targets]), 'فك الواجهة المشتركة مع إبقاء التقسيمات'),
    );
  $('freeClearancesApply').onclick = () =>
    action(() =>
      propose(
        setAssemblyClearances(state, Number($('freeFrontRecess').value)),
        'تلامس الظهر وارتداد الأرفف والقواطيع من مقدمة الجسم',
      ),
    );
  $('freeBackApply').onclick = () =>
    action(() =>
      propose(
        configureBack(setAssemblyClearances(state, Number($('freeFrontRecess').value)), {
          mode: $('freeBackMode').value,
          groove: Number($('freeBackGroove').value),
          setback: Number($('freeBackSetback').value),
        }),
        'تغيير الظهر ومقاسات الأجزاء الداخلية',
      ),
    );
  for (const [id, key] of [
    ['freeHideFaces', 'hideFaces'],
    ['freeHideBack', 'hideBack'],
    ['freeGhost', 'ghost'],
    ['freeExplode', 'explode'],
    ['freeOpen', 'open'],
    ['freeHardware', 'hardware'],
  ])
    $(id).onclick = () => {
      if (key === 'open') toggleAll(view);
      else view[key] = !view[key];
      $(id).classList.toggle('active', view[key]);
      $(id).setAttribute('aria-pressed', String(view[key]));
      projected = renderer.draw();
    };
  $('freeSpaceTarget').onchange = (e) => {
    target = e.target.value || null;
    targets = new Set(target ? [target] : []);
    render();
  };
  $('freeWholeUnit').onclick = () => {
    target = null;
    targets.clear();
    render();
  };
  $('freeAssembly').onchange = () =>
    action(() =>
      propose(
        changeAssembly(state, $('freeAssembly').value, Number($('freeJointGap').value)),
        'تغيير طريقة استمرار الألواح',
      ),
    );
  $('freeJointGap').onchange = () =>
    action(() =>
      propose(
        changeAssembly(state, $('freeAssembly').value, Number($('freeJointGap').value)),
        'تحديث خلوص الوصلات',
      ),
    );
  $('freeResolve').onclick = () =>
    action(() =>
      propose(
        changeAssembly(state, $('freeAssembly').value, Number($('freeJointGap').value)),
        'معالجة التقاطعات الحالية',
      ),
    );
  $('freeFitDepth').onclick = () =>
    action(() =>
      propose(
        setAssemblyClearances(state, Number($('freeFrontRecess').value)),
        'ضبط عمق الأرفف والقواطيع على الظهر',
      ),
    );
  $('freeDetach').onclick = () =>
    action(() =>
      propose(detachFreeSegments(state, selected), 'فصل أجزاء اللوح لتحرير كل قطعة بمفردها'),
    );
  $('freePlanExport').onclick = () => {
    drawFront(state, $('freeFrontPlan'), target);
    download(
      'furniture-free-front.svg',
      new XMLSerializer().serializeToString($('freeFrontPlan')),
      'image/svg+xml',
    );
  };
  $('freeLabels').onclick = () => {
    showNames = !showNames;
    $('freeLabels').classList.toggle('active', showNames);
    projected = renderer.draw();
  };
  $('freePresetApply').onclick = () =>
    action(() => {
      if (
        state.panels.length &&
        !confirm(
          'التكوين الجاهز سيستبدل التكوين المفتوح بعد المعاينة. احفظ نسخة لو محتاجه. هل تكمل؟',
        )
      )
        return;
      let next = changeAssembly(
        setAssemblyClearances({ ...createFreeCabinet(readSettings()), drawerVerticalMin: 20 }, 0),
        $('freeAssembly').value,
        Number($('freeJointGap').value),
      );
      const p = $('freePreset').value;
      if (p === 'bookcase') {
        next = addSpaceBoards(next, null, 'shelf', 3);
        next = addSpaceBoards(next, null, 'divider', 1);
      } else if (p === 'storage') {
        next = addSpaceBoards(next, null, 'shelf', 2);
        next = addSpaceBoards(next, null, 'divider', 2);
      } else if (p === 'shelves') next = addSpaceBoards(next, null, 'shelf', 4);
      propose(next, 'معاينة التكوين الجاهز');
    });
  function readSettings() {
    const values = {
      name: $('freeName').value.trim() || 'تصميم حر',
      autoEdgeVersion: 1,
      finish: state.finish,
      ...(state.appearance ? { appearance: structuredClone(state.appearance) } : {}),
      materialSet: state.materialSet,
      accessorySet: state.accessorySet,
    };
    for (const k of ['W', 'H', 'D', 'T', 'B', 'E']) values[k] = Number($('free' + k).value);
    return values;
  }
  $('freeCabinet').onclick = () =>
    action(() => {
      if (state.panels.length && !confirm('إنشاء جسم جديد سيستبدل التصميم المفتوح. هل تكمل؟'))
        return;
      const next = changeAssembly(
        setAssemblyClearances({ ...createFreeCabinet(readSettings()), drawerVerticalMin: 20 }, 0),
        $('freeAssembly').value,
        Number($('freeJointGap').value),
      );
      if (calculateFreeDesign(next).issues.length)
        throw Error(calculateFreeDesign(next).issues.join(' | '));
      closeAll(view);
      view.explode = false;
      history.clear();
      pieceIds.clear();
      state = resolveFreeLayout({ ...next, autoEdgeVersion: 1 });
      selected = null;
      target = null;
      targets.clear();
      editingId = null;
      projectLink = null;
      render(true);
    });
  $('freeBlank').onclick = () => {
    if (state.panels.length && !confirm('بدء تصميم جديد؟ احفظ التصميم الحالي أولاً.')) return;
    history.clear();
    pieceIds.clear();
    closeAll(view);
    view.explode = false;
    state = fresh();
    selected = null;
    target = null;
    targets.clear();
    editingId = null;
    projectLink = null;
    render(true);
  };
  document
    .querySelectorAll('[data-free-add]')
    .forEach((b) => (b.onclick = () => add(b.dataset.freeAdd)));
  $('freeAddShelves').onclick = () => add('shelf', Number($('freeShelfCount').value));
  $('freeAddDividers').onclick = () => add('divider', Number($('freeDividerCount').value));
  for (const k of ['W', 'H', 'D', 'T', 'B', 'E'])
    $('free' + k).onchange = (e) =>
      action(() => {
        const next = state.layout
          ? resizeFreeDesign(state, { [k]: Number(e.target.value) })
          : { ...snapshot(), [k]: Number(e.target.value) };
        propose(next, 'تحديث أبعاد التصميم والأجزاء المرتبطة', !!state.panels.length);
      });
  $('freeName').onchange = (e) =>
    apply({ ...snapshot(), name: e.target.value.trim() || 'تصميم حر' });
  for (const [dim, label] of [
    ['W', 'العرض: تثبيت'],
    ['H', 'الارتفاع: تثبيت'],
    ['D', 'العمق: تثبيت'],
  ]) {
    const l = document.createElement('label');
    l.textContent = label;
    const sel = document.createElement('select');
    sel.id = 'resizeAnchor' + dim;
    for (const [v, n] of [
      ['auto', 'تلقائي حسب موضع القطعة'],
      ['low', dim === 'W' ? 'الحافة اليسرى' : dim === 'H' ? 'الحافة السفلية' : 'الحافة الأمامية'],
      ['high', dim === 'W' ? 'الحافة اليمنى' : dim === 'H' ? 'الحافة العلوية' : 'الحافة الخلفية'],
      ['center', 'المنتصف'],
    ])
      sel.add(new Option(n, v));
    l.append(sel);
    $('fp' + dim)
      .closest('.field')
      .append(l);
  }
  const editable = [
    ['Name', 'name'],
    ['X', 'x'],
    ['Y', 'y'],
    ['Z', 'z'],
    ['W', 'w'],
    ['H', 'h'],
    ['D', 'd'],
    ['Role', 'role'],
    ['Fit', 'fit'],
    ['Material', 'material'],
    ['Grain', 'grain'],
  ];
  for (const [field, key] of editable)
    $('fp' + field).onchange = (e) =>
      action(() => {
        const value = ['name', 'role', 'fit', 'material', 'grain'].includes(key)
          ? e.target.value
          : Number(e.target.value);
        const next =
          key === 'd' &&
          $('resizeAnchorD').value === 'auto' &&
          ['shelf', 'divider'].includes(source()?.layoutKind)
            ? editPieceDepth(state, selected, value)
            : ['w', 'h', 'd'].includes(key)
              ? resizePiece(
                  $('freeIndependent').checked ? independentShelves(state) : state,
                  selected,
                  key,
                  value,
                  $('resizeAnchor' + field).value,
                )
              : editFreeBoard(
                  $('freeIndependent').checked ? independentShelves(state) : state,
                  selected,
                  { [key]: value },
                );
        propose(
          next,
          'تعديل اللوح وتحديث القطع المرتبطة',
          ['x', 'y', 'z', 'w', 'h', 'd', 'role', 'fit'].includes(key),
        );
      });
  $('fpEdges')
    .querySelectorAll('input')
    .forEach(
      (el) =>
        (el.onchange = (e) =>
          action(() => {
            const board = source();
            if (!board) return;
            propose(
              editFreeBoard(
                $('freeIndependent').checked ? independentShelves(state) : state,
                selected,
                {
                  edges: { ...board.edges, [e.target.dataset.edge]: e.target.checked },
                },
              ),
              'تحديث شريط الحرف',
              false,
            );
          })),
    );
  $('freeRemove').onclick = () =>
    action(() => {
      if (!selected) return;
      const board = source(),
        count = state.panels.filter((p) => (p.sourceId || p.id) === board.id).length;
      if (
        !confirm(
          `حذف اللوح ${board.id}${count > 1 ? ' وأجزائه الـ' + count : ''} من الرسم والقطعيات؟`,
        )
      )
        return;
      propose(
        board.cellId
          ? configureCell(state, board.cellSpace, { mode: 'open' })
          : removeFreeBoard(state, selected),
        'حذف اللوح وتحديث التقسيمات',
      );
    });
  $('freeDuplicate').onclick = () =>
    action(() => {
      if (source()?.cellId) throw Error('اختار خلية أخرى وجهّزها لإنشاء مجموعة مستقلة.');
      propose(duplicateFreeBoard(state, selected), 'نسخة مستقلة من اللوح في موضع خال');
    });
  $('freeUndo').onclick = () => {
    const s = history.undo(state);
    if (s) {
      state = s;
      selected = null;
      render(true);
    }
  };
  $('freeViewUndo').onclick = () => $('freeUndo').click();
  $('freeViewRedo').onclick = () => $('freeRedo').click();
  $('freeRedo').onclick = () => {
    const s = history.redo(state);
    if (s) {
      state = s;
      selected = null;
      render(true);
    }
  };
  function move(dir, multiplier = 1) {
    if (!selected) return;
    if (source()?.cellId) {
      alert('استخدم إعدادات الخلية لتعديل الواجهة والصندوق معاً.');
      return;
    }
    action(() => {
      const step = Number($('freeMoveStep').value);
      if (!Number.isFinite(step) || step < 0.5 || step > 100)
        throw Error('خطوة الحركة من 0.5 إلى 100 مم.');
      const board = source(),
        p = state.layout
          ? logicalBoards(state).find((p) => p.id === board.id) || context.freeDerived(board)
          : context.freeDerived(board);
      const patch = {};
      if (dir === 'left' || dir === 'right')
        patch.x = p.x + (dir === 'left' ? -1 : 1) * step * multiplier;
      else patch.y = p.y + (dir === 'down' ? -1 : 1) * step * multiplier;
      propose(
        editFreeBoard(
          $('freeIndependent').checked ? independentShelves(state) : state,
          selected,
          patch,
        ),
        'تحريك اللوح وإعادة حساب أجزائه',
        false,
      );
    });
  }
  document
    .querySelectorAll('[data-free-move]')
    .forEach((b) => (b.onclick = () => move(b.dataset.freeMove)));
  document.addEventListener('keydown', (e) => {
    if (
      $('free').hidden ||
      !e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      !selected ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) ||
      e.target.isContentEditable ||
      $('freePlan').open
    )
      return;
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (dir) {
      e.preventDefault();
      move(dir, e.shiftKey ? 10 : 1);
    }
  });
  for (const [button, view] of [
    ['freeIso', { yaw: -0.54, pitch: 0.26, zoom: 1 }],
    ['freeFront', { yaw: 0, pitch: 0, zoom: 1 }],
    ['freeTop', { yaw: 0, pitch: 1.36, zoom: 1 }],
    ['freeRear', { yaw: Math.PI, pitch: 0.2, zoom: 1 }],
  ])
    $(button).onclick = () => {
      camera = { ...view };
      projected = renderer.draw();
    };
  $('freeZoomIn').onclick = () => {
    camera.zoom = Math.min(3, camera.zoom * 1.15);
    projected = renderer.draw();
  };
  $('freeZoomOut').onclick = () => {
    camera.zoom = Math.max(0.35, camera.zoom / 1.15);
    projected = renderer.draw();
  };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: camera.yaw, pitch: camera.pitch, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
    camera.yaw = drag.yaw - dx * 0.008;
    camera.pitch = Math.max(-1.35, Math.min(1.35, drag.pitch + dy * 0.008));
    projected = renderer.draw();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag && !drag.moved) {
      const r = canvas.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      for (let i = projected.length - 1; i >= 0; i--) {
        const vs = projected[i].vs;
        let hit = false;
        for (let j = 0, k = vs.length - 1; j < vs.length; k = j++) {
          const a = vs[j],
            b = vs[k];
          if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
        }
        if (hit) {
          const id = projected[i].id;
          if (e.ctrlKey || e.metaKey) {
            pieceIds.has(id) ? pieceIds.delete(id) : pieceIds.add(id);
          } else pieceIds = new Set([id]);
          ownerPicked = null;
          selected = id;
          const p = state.panels.find((p) => p.id === selected);
          if (p?.cellSpace) {
            target = p.cellSpace;
            const c = state.layout?.cells?.find((c) => c.id === p.cellId);
            targets = new Set(c?.spaces || [target]);
          }
          render();
          break;
        }
      }
    }
    drag = null;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camera.zoom = Math.max(0.3, Math.min(3, camera.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
      projected = renderer.draw();
    },
    { passive: false },
  );
  window.addEventListener('resize', () => {
    if (!$('free').hidden) projected = renderer.draw();
  });
  $('freeSavedBtn').onclick = () => show('saved');
  $('freeSave').onclick = () => {
    $('freeSaveName').value = state.name;
    const old = repository.readCollection(storageKeys.free).find((x) => x.id === editingId);
    $('freeSaveLibrary').checked = old?.inLibrary ?? false;
    $('freeSaveCategory').value = old?.category || state.sourceDocument?.category || 'custom';
    $('freeSaveCategory').closest('label').hidden = !$('freeSaveLibrary').checked;
    $('freeSaveCopy').checked = false;
    $('freeSaveError').textContent = '';
    $('freeSaveDialog').showModal();
  };
  $('freeSaveCancel').onclick = () => $('freeSaveDialog').close();
  $('freeSaveForm').onsubmit = (event) => {
    event.preventDefault();
    action(() => {
      const name = $('freeSaveName').value.trim();
      if (!name) throw Error('اكتب اسم الوحدة.');
      const checked = validateFreeData({ ...state, name }),
        calc = calculateFreeDesign(checked);
      if (calc.issues.length) throw Error(calc.issues.join(' | '));
      if (!checked.panels.length) throw Error('أضف قطعاً قبل الحفظ.');
      const list = repository.readCollection(storageKeys.free),
        key =
          (!$('freeSaveCopy').checked && editingId) ||
          'free' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        item = {
          id: key,
          name,
          inLibrary: $('freeSaveLibrary').checked,
          category: $('freeSaveCategory').value,
          date: new Date().toISOString(),
          state: checked,
          thumbnail: captureThumbnail(checked, 'free'),
        };
      const i = list.findIndex((x) => x.id === key);
      if (i >= 0) list[i] = item;
      else list.unshift(item);
      repository.writeCollection(storageKeys.free, list);
      editingId = key;
      state = checked;
      $('freeSaveDialog').close();
      render(true);
      download(
        'furniture-free-design-' + key + '.json',
        JSON.stringify(
          {
            freeDesignerVersion: hasFrameAssembly(state)
              ? 19
              : hasRefinements(state)
                ? 18
                : hasDesignOptions(state)
                  ? 17
                  : hasDrawerGroove(state)
                    ? 16
                    : state.designerTools
                      ? 15
                      : hasKitchenFeatures({ documentType: 'free', state })
                        ? 14
                        : state.layout?.cells?.some((c) => c.mode === 'sliding')
                          ? 13
                          : state.materialSet?.version === 2
                            ? 12
                            : state.materialSet
                              ? 10
                              : 9,
            item,
          },
          null,
          2,
        ),
        'application/json',
      );
      window.dispatchEvent(new Event('fds-unit-saved'));
      alert('تم حفظ التصميم وتنزيل نسخة JSON. راجع تحذيرات التجميع قبل التصنيع.');
    });
  };
  $('freeImport').onclick = () => $('freeImportFile').click();
  $('freeImportFile').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const next = decodeFreeBackup(await file.text());
      if (state.panels.length && !confirm('استبدال التصميم المفتوح بالتصميم المستورد؟')) return;
      closeAll(view);
      view.explode = false;
      state = next;
      editingId = null;
      projectLink = null;
      selected = null;
      target = null;
      targets.clear();
      history.clear();
      pieceIds.clear();
      render(true);
    } catch (err) {
      alert('فشل الاستيراد: ' + err.message);
    } finally {
      e.target.value = '';
    }
  };
  let exportingAll = false;
  $('freeExportCsv').onclick = () =>
    action(() => {
      const calc = calculateFreeDesign(state);
      if (calc.issues.length || calc.collisions.length)
        throw Error('صحح الأخطاء والتقاطعات قبل تصدير قطعيات التصنيع.');
      const rows = [
        [
          'الكود',
          'الاسم',
          'النهائي طول',
          'عرض',
          'سمك',
          'القص طول',
          'عرض',
          'سمك',
          'الخامة',
          'الثمرة',
          'حواف طول',
          'حواف عرض',
          'اللوح الأصلي',
          'عمليات الظهر',
          'مطلوب قصه',
        ],
      ];
      for (const p of state.panels.filter((p) => exportingAll || !p.excludeFromCut)) {
        const e = p.edges || {};
        rows.push([
          p.id,
          p.name,
          ...context.freeDimensions(p).map(freeRound),
          ...context.freeCut(p),
          p.materialName || (p.material === 'back' ? 'HDF / خشب ظهر' : 'كونتر ملزوق'),
          p.grain,
          Number(!!e.top) + Number(!!e.bottom),
          Number(!!e.left) + Number(!!e.right),
          p.sourceId || p.id,
          receivesBackGroove(state, p)
            ? `مجرى ظهر: عرض ${state.B} مم؛ عمق ${state.backConfig.groove} مم؛ الحافة الخلفية للمجرى تبعد ${state.backConfig.setback} مم عن مؤخرة الجسم`
            : '',
          p.excludeFromCut ? 'لا' : 'نعم',
        ]);
      }
      if (state.designerTools?.grainGroups.length) {
        rows[0].push('مجموعة العروق', 'تسلسل المجموعة', 'محور المجموعة');
        const exported = state.panels.filter((p) => exportingAll || !p.excludeFromCut);
        exported.forEach((p, i) => {
          const g = state.designerTools.grainGroups.find((g) => g.parts.includes(p.id));
          rows[i + 1].push(g?.id || '', g ? g.parts.indexOf(p.id) + 1 : '', g?.axis || '');
        });
      }
      download(
        'furniture-free-design-cuts.csv',
        '\ufeff' +
          rows
            .map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','))
            .join('\r\n'),
        'text/csv;charset=utf-8',
      );
    });
  $('workspaceExportAll').onclick = () => exportAllCuts();
  function exportAllCuts() {
    exportingAll = true;
    try {
      $('freeExportCsv').click();
    } finally {
      exportingAll = false;
    }
  }
  let sections, experience, advanced;
  const draft = workspaceDraft(repository);
  function persistDraft() {
    if (draftWritesPaused) return true;
    try {
      draft.write({
        state: snapshot(),
        editingId,
        projectLink,
        camera,
        view: {
          ...view,
          hiddenIds: [...(view.hiddenIds || [])],
          openedIds: [...(view.openedIds || [])],
        },
      });
      if ($('draftStatus')) $('draftStatus').textContent = 'المسودة محفوظة تلقائيًا';
      return true;
    } catch (e) {
      if ($('draftStatus')) $('draftStatus').textContent = 'تعذر حفظ المسودة: ' + e.message;
      return false;
    }
  }
  try {
    const d = draft.read();
    if (d) {
      state = d.state;
      if (!state.materialSet || state.materialSet.version === 1)
        try {
          state = defaultBindFree(state, catalogStore.read());
        } catch (e) {
          alert('لم نربط خامات المسودة تلقائيًا: ' + e.message);
        }
      editingId = d.editingId || null;
      projectLink = d.projectLink || null;
      if (d.camera) Object.assign(camera, d.camera);
      if (d.view)
        Object.assign(view, d.view, {
          hiddenIds: new Set(d.view.hiddenIds || []),
          openedIds: new Set(d.view.openedIds || []),
        });
    }
  } catch (e) {
    alert('تعذر استعادة المسودة: ' + e.message);
  }
  window.addEventListener('pagehide', persistDraft);

  const contextControls = mountContextControls({
    element: $,
    read: snapshot,
    selected: () => selected,
    target: () => target,
    selectSpace(id) {
      target = id;
      targets = new Set([id]);
      render();
    },
    autoEdges() {
      action(() =>
        propose(
          proposeMovableFrontEdges(resolveFreeLayout({ ...state, autoEdgeVersion: 1 })),
          'اقتراح الحواف المكشوفة مع حفظ اختياراتك اليدوية',
        ),
      );
    },
    setEdges(edges) {
      action(() =>
        propose(setPartSettings(state, selected, { edges }), 'مراجعة شريط الحواف', false),
      );
    },
  });
  const tools = mountWorkspaceTools({
    pickerSources,
    element: $,
    repository,
    catalogStore,
    openCatalog,
    read: snapshot,
    preview: (next, title, preview = true) => propose(next, title, preview, false),
    selected: () => selected,
    selectedIds: () => [...pieceIds],
    view,
    redraw: () => {
      projected = renderer.draw();
    },
    onAppearance: (appearance, finish) =>
      action(() => {
        if (
          state.appearance &&
          JSON.stringify(appearanceOf(state)) === JSON.stringify(appearance) &&
          (finish === undefined || finish === state.finish)
        )
          return;
        apply(withAppearance(state, appearance, finish));
      }),
    projectIdentity: () => projectLink,
    onProject,
    onSaveProject,
  });
  sourceControls?.mount({
    read: snapshot,
    commit: (next) =>
      action(() => {
        let s = snapshot();
        s = applyTemplateSource(s, next);
        if (next.model.interiorRearGap !== undefined) s.rearClearance = next.model.interiorRearGap;
        if (next.model.materialSet) s.materialSet = structuredClone(next.model.materialSet);
        if (next.model.accessorySet) s.accessorySet = structuredClone(next.model.accessorySet);
        s.finish = next.model.finish;
        if (next.model.appearance) s.appearance = structuredClone(next.model.appearance);
        else delete s.appearance;
        Object.assign(
          s,
          Object.fromEntries(['W', 'H', 'D', 'T', 'B', 'E'].map((k) => [k, next.model[k]])),
        );
        propose(resolveFreeLayout(s), 'مراجعة تعديل إعدادات الوحدة');
      }),
  });
  const delete3d = document.createElement('button');
  delete3d.id = 'freeViewRemove';
  delete3d.textContent = 'حذف المحدد';
  delete3d.onclick = () => $('freeRemove').click();
  $('freeViewUndo').before(delete3d);
  sections = mountWorkspaceSections({
    element: $,
    selected: () => selected,
    redistribute: () =>
      action(() =>
        propose(
          redistributeShelves(state, target, Number($('freeCellShelfCount').value)),
          'إعادة توزيع الأرفف: راجع المقاسات والواجهات',
        ),
      ),
  });
  window.addEventListener('fds-redistribute-request', () =>
    action(() =>
      propose(
        redistributeShelves(state, target, Number($('freeShelfCount').value)),
        'إعادة توزيع أرفف النطاق',
      ),
    ),
  );
  drawerPlanner = mountDrawerPlanner({
    element: $,
    read: snapshot,
    ids: () => (targets.size ? [...targets] : target ? [target] : []),
    changed: (key) => {
      dirtyFields.add(key);
      $('freeCellApply').disabled = false;
    },
  });
  pointMeasure = mountPointMeasurement({
    element: $,
    canvas,
    faces: () => projected,
    view,
    redraw: () => {
      projected = renderer.draw();
    },
  });
  assemblyOptions = mountAssemblyOptions({ element: $, read: snapshot, preview: propose });
  backReview = mountBackStockReview({ element: $, read: snapshot, preview: propose, catalogStore });
  workshop = mountWorkshop({
    element: $,
    read: snapshot,
    selected: () => selected,
    select: (id) => {
      ownerPicked = null;
      selected = id;
      pieceIds.clear();
      pieceIds.add(id);
      render();
    },
    propose: (next, title) => propose(next, title, true, false),
    catalogStore,
    download,
  });
  experience = mountDesignExperience({
    element: $,
    repository,
    read: snapshot,
    selected: () => selected,
    ids: () => [...pieceIds].filter((id) => state.panels.some((p) => p.id === id)),
    propose,
    view,
    redraw: () => {
      projected = renderer.draw();
      persistDraft();
    },
  });
  advanced = mountDesignerTools({
    element: $,
    read: snapshot,
    target: () => target,
    selected: () => selected,
    ids: () => [...pieceIds],
    preview: (next, title) => propose(next, title, true, false),
    repository,
    download,
    view,
    redraw: () => {
      projected = renderer.draw();
      persistDraft();
    },
    projectIdentity: () => projectLink,
    show,
  });
  polish = mountDesignerPolish({
    element: $,
    read: snapshot,
    selected: () => selected,
    preview: (s, t) => propose(s, t, true, false),
  });
  organization = mountSettingsOrganization({
    element: $,
    read: snapshot,
    ids: () => (targets.size ? [...targets] : target ? [target] : []),
    preview: (s, t) => propose(s, t, true, false),
    catalogStore,
    liveCell: () => {
      if (
        [...dirtyFields].some((k) =>
          ['mode', 'drawers', 'doors', 'width', 'slidingCount', 'trackCount'].includes(k),
        )
      )
        return;
      liveCellEdit = true;
      try {
        $('freeCellApply').click();
      } finally {
        liveCellEdit = false;
      }
    },
  });
  window.addEventListener('fds-confirm-new', () => {
    closeAll(view);
    view.explode = false;
    state = fresh();
    editingId = null;
    projectLink = null;
    selected = null;
    pieceIds.clear();
    target = null;
    targets.clear();
    history.clear();
    render(true);
  });
  $('freeBtn').onclick = () => {
    show('free');
    render(true);
  };
  return {
    render,
    refreshCatalog() {
      if (state.materialSet)
        state = catalogDocument({ documentType: 'free', state }, catalogStore.read()).state;
    },
    add,
    resume() {
      show('free');
      render(true);
    },
    flushDraft: persistDraft,
    pauseDraftWrites() {
      if (!persistDraft()) return false;
      draftWritesPaused = true;
      return true;
    },
    resumeDraftWrites() {
      draftWritesPaused = false;
    },
    startNew() {
      if (state.panels.length && !confirm('بدء وحدة جديدة؟ احفظ التعديلات الحالية أولاً.')) return;
      closeAll(view);
      view.explode = false;
      state = fresh();
      editingId = null;
      projectLink = null;
      selected = null;
      target = null;
      targets.clear();
      history.clear();
      pieceIds.clear();
      show('free');
      render(true);
    },
    openTemplate(document, name, identity = null, fresh = false) {
      closeAll(view);
      view.explode = false;
      try {
        document = catalogDocument(document, catalogStore.read());
      } catch (e) {
        alert('الوحدة تحتاج مراجعة قبل ربط الخامات: ' + e.message);
      }
      state = fresh
        ? proposeMovableFrontEdges(
            resolveFreeLayout({ ...fromCabinetDocument(document, name), autoEdgeVersion: 1 }),
          )
        : fromCabinetDocument(document, name);
      editingId = null;
      projectLink = identity;
      selected = null;
      target = null;
      targets.clear();
      history.clear();
      pieceIds.clear();
      show('free');
      render(true);
    },
    projectIdentity: () => projectLink,
    attachProject(identity, name) {
      projectLink = identity;
      if (name) state.name = name;
      render();
    },
    openSaved(item, identity = null) {
      closeAll(view);
      view.explode = false;
      state = validateFreeData(item.state);
      if (!state.materialSet || state.materialSet.version === 1)
        try {
          state = defaultBindFree(state, catalogStore.read());
        } catch (e) {
          alert('الوحدة تحتاج مراجعة قبل ربط الخامات: ' + e.message);
        }
      if (identity && item.name) state.name = item.name;
      if (state.materialSet)
        state = catalogDocument({ documentType: 'free', state }, catalogStore.read()).state;
      editingId = item.id;
      projectLink = identity;
      selected = null;
      target = null;
      targets.clear();
      history.clear();
      pieceIds.clear();
      show('free');
      render(true);
    },
    read: () => ({
      freeState: snapshot(),
      freeError: error,
      freeHistory: { past: history.past.length, future: history.future.length },
      freeTarget: target,
      freeSelected: selected,
      selectedIds: [...pieceIds],
    }),
    select(id) {
      ownerPicked = null;
      selected = id;
      render();
    },
  };
}
