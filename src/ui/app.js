import { hasFrameAssembly, capturedFrameAssembly } from '../domain/frame-assembly.js';
import { sheetPrint } from '../rendering/sheet-print.js';
import {
  lengthNumber,
  lengthText,
  cutSizeText,
  dimensionsText,
  unitLabel,
} from '../rendering/manufacturing-units.js';
import { hasFactoryFeatures } from '../domain/factory-features.js';
import { hasNestingFeatures } from '../domain/nesting-features.js';
import { mountFactoryLayoutEdit } from './factory-layout-edit.js';
import { mountFactoryEdgeEdit } from './factory-edge-edit.js';
import { mountManufacturingCost } from './manufacturing-cost.js';
import { validateCosting, initialOrderCosting } from '../engine/manufacturing-cost.js';
import { nestingLabel } from '../rendering/nesting-label.js';
import { hasRefinements } from '../domain/design-options.js';
import { upgradeStoredRearGaps } from '../application/rear-gap-upgrade.js';
import { hasDesignOptions } from '../domain/design-options.js';
import { hasDrawerGroove } from '../domain/drawer-bottom.js';
import { mountPartTrace } from './part-trace.js';
import { featureProjectVersion, hasDesignerFeatures } from '../domain/designer-tools.js';
import { prepareManufacturing, preflightMessage } from '../application/manufacturing-preflight.js';
import { preflightNesting, sameCutSettings } from '../engine/cutting-preflight.js';
import { manufacturingPieceMarks } from '../rendering/manufacturing-marks.js';
import { hasKitchenFeatures, fittingOf } from '../domain/fittings.js';
import { createCatalogTemplate } from '../application/current-template.js';
import { readKitchen } from './kitchen-controls.js';
import { roomBackupVersion } from '../domain/room-appliances.js';
import { createKitchenExample } from '../application/room-example.js';
import { mountRoomWorkspace } from './room-workspace.js';
import { needsRailReissue } from '../application/order-review.js';
import { mountMaterialCatalog } from './material-catalog.js';
import { catalogDocument } from '../application/catalog-document.js';
import { stockFromParts } from '../domain/material-catalog.js';
import { accessoryBill } from '../engine/accessories.js';
import { calculateFreeDesign } from '../engine/free-designer.js';
import { appearanceForFinish } from '../domain/appearance.js';
import { createNestingJob } from '../platform/nesting-job.js';
import { mountNestingControls } from './nesting-controls.js';
import { comparePlans, planMetrics } from '../engine/nesting.js';
import { createSourceControls } from './source-controls.js';
import {
  isFreeDocument,
  validateWorkspaceDocument,
  workspaceDimensions,
  collectWorkspaceCuts,
} from '../engine/workspace.js';
import { captureThumbnail, thumbnailMarkup } from '../rendering/thumbnails.js';
import { createFreeStudio } from './free-studio.js';
import { createTemplateDesign } from '../application/templates.js';
import { projectSerial, unitSerial, orderSerial } from '../application/codes.js';
import {
  decodeUnitBackup,
  unitBackupVersion,
  decodeLibraryBackup,
  decodeProjectBackup,
  decodeFreeBackup,
} from '../storage/backups.js';
import { escapeHtml } from '../rendering/html.js';
import { clone, parseNums, requirePositive, approx, round } from '../domain/numbers.js';
import { templates, cats, defaults, tmpl } from '../domain/templates.js';
import {
  newCell,
  deskCellDefault,
  deskDefaultsForTemplate,
  validateDesignData,
  normalizeDesign,
  captureDesign,
} from '../domain/design.js';
import { changeBalancedWidths, fitWidths } from '../domain/widths.js';
import {
  createCalculationContext,
  calculateDesign,
  collectProjectUnitCuts,
} from '../engine/cabinet.js';
import { dims, partShortCode } from '../engine/parts.js';
import {
  validateOrderCuts,
  allowedOrientations,
  validateSheetPlan,
  makeGuillotineCandidate,
  nestOrder,
  replayCuts,
} from '../engine/nesting.js';
import { createCabinetRenderer, hit } from '../rendering/cabinet.js';

import { prepareDocumentOpen } from '../application/documents.js';
import { createHistory } from '../application/history.js';
import { createStorageRepository, storageKeys, StorageError } from '../storage/repository.js';
import { download } from '../platform/browser-files.js';

('use strict');
const $ = (id) => document.getElementById(id);
window.addEventListener('error', (event) => {
  if (event.error instanceof StorageError) {
    event.preventDefault();
    alert(event.error.message);
  }
});
const history = createHistory(70),
  repository = createStorageRepository(() => window.localStorage);
const factoryDisplayKey = 'furnitureStudioManufacturingDisplayUnitV1';
let factoryDisplayUnit = 'mm';
try {
  const saved = repository.readJson(factoryDisplayKey, 'mm');
  if (['mm', 'cm'].includes(saved)) factoryDisplayUnit = saved;
} catch (e) {
  setTimeout(() => alert(e.message), 0);
}
$('factoryDisplayUnit').value = factoryDisplayUnit;
const factoryNumber = (value) => lengthNumber(value, factoryDisplayUnit),
  factoryLength = (value) => lengthText(value, factoryDisplayUnit),
  factorySize = (L, W) => cutSizeText(L, W, factoryDisplayUnit);
let rearUpgradeReport;
try {
  rearUpgradeReport = upgradeStoredRearGaps(repository);
} catch (e) {
  alert(e.message);
}
if (rearUpgradeReport?.failed.length)
  setTimeout(
    () =>
      alert(
        'تعذر تحديث بعض الوحدات؛ بقيت كما هي. ' +
          rearUpgradeReport.failed.map((x) => x.label + ': ' + x.message).join('\n'),
      ),
    0,
  );
const upgradeNotice = document.createElement('div');
upgradeNotice.className = 'notice';
upgradeNotice.id = 'rearUpgradeNotice';
upgradeNotice.innerHTML =
  '<p>تحديث خلوص الظهر: تم تجهيز نسخة احتياطية قبل التحديث. الوحدات التي تعذر تحديثها تبقى كما هي.</p><button id="rearUpgradeBackup">تنزيل النسخة قبل تحديث الظهر</button><button id="rearUpgradeRepeat">تحديث جميع المحفوظات إلى خلوص صفر مع نسخة احتياطية</button><p id="rearUpgradeStatus"></p>';
$('home').append(upgradeNotice);
const showRearReport = () => {
  $('rearUpgradeStatus').textContent =
    'وحدات محدثة: ' +
    (rearUpgradeReport?.changed || 0) +
    '؛ تحتاج مراجعة: ' +
    (rearUpgradeReport?.failed.length || 0) +
    (rearUpgradeReport?.failed.length
      ? ' — ' + rearUpgradeReport.failed.map((x) => x.label + ': ' + x.message).join(' | ')
      : '');
};
showRearReport();
$('rearUpgradeBackup').onclick = () => {
  try {
    download(
      'before-rear-gap-upgrade.json',
      JSON.stringify(
        (() => {
          const b = repository.readJson(rearUpgradeReport.backupKey);
          return {
            version: (() => {
              try {
                return unitBackupVersion(b[storageKeys.units] || []);
              } catch {
                return 15;
              }
            })(),
            items: b[storageKeys.units] || [],
            libraryVersion: hasFrameAssembly(b) ? 12 : hasRefinements(b) ? 11 : 10,
            templates: b[storageKeys.library] || [],
            freeDesigns: b[storageKeys.free] || [],
            projectVersion: hasFrameAssembly(b[storageKeys.projects])
              ? 17
              : hasNestingFeatures(b[storageKeys.projects])
                ? 16
                : hasFactoryFeatures(b[storageKeys.projects])
                  ? 15
                  : hasRefinements(b)
                    ? 14
                    : 13,
            projects: b[storageKeys.projects] || [],
            originalCollections: b,
          };
        })(),
        null,
        2,
      ),
      'application/json',
    );
  } catch (e) {
    alert(e.message);
  }
};
$('rearUpgradeRepeat').onclick = () => {
  try {
    if (
      !confirm(
        'سيتم تحديث جميع الوحدات الحالية إلى خلوص خلفي صفر، بما فيها القيم المخصصة؛ ستُحفظ نسخة احتياطية وتبقى الأوامر القديمة كما هي. متابعة؟',
      )
    )
      return;
    if (!freeStudio.pauseDraftWrites()) throw Error('تعذر حفظ المسودة قبل تحديث المحفوظات.');
    try {
      rearUpgradeReport = upgradeStoredRearGaps(repository, { force: true });
      showRearReport();
      window.location.reload();
    } catch (e) {
      freeStudio.resumeDraftWrites();
      throw e;
    }
  } catch (e) {
    alert(e.message);
  }
};
const catalogPanel = mountMaterialCatalog({ element: $, repository, download });
catalogPanel.home.onclick = () => show('materials');
catalogPanel.screen.querySelector('[data-catalog-home]').onclick = () => show('home');
let cabinetRenderer;
let activeWorkspace = 'cabinet';
let saveWorkspaceDraft = () => true;

let openedIds = new Set(),
  showAccessories = true,
  ghostBody = false;
let model = clone(defaults),
  category = 'kitchen',
  template = 'base2',
  bayModes = ['door', 'door'],
  bayShelves = [0, 0],
  bayDrawers = [3, 3],
  bayZones = [],
  bayDrawerHeights = [],
  bayTiers = [],
  partConfig = {},
  parts = [],
  selectedId = null,
  hiddenIds = new Set(),
  hideFaces = false,
  hideBack = false,
  exploded = false,
  dimensions = true,
  rotation = { yaw: -0.48, pitch: 0.23, zoom: 1 },
  savedId = null,
  savedName = '',
  overrides = {},
  error = '',
  suspend = false;
const storageKey = 'furnitureStudioV06';

function show(s) {
  if (s !== 'free' && activeWorkspace === 'free' && !saveWorkspaceDraft())
    alert('تعذر حفظ المسودة تلقائيًا؛ صدّر JSON قبل إغلاق الصفحة.');
  if (s === 'free') activeWorkspace = 'free';
  if (s === 'editor') activeWorkspace = 'cabinet';
  [
    'home',
    'saved',
    'library',
    'projects',
    'factory',
    'editor',
    'free',
    'materials',
    'rooms',
  ].forEach((id) => ($(id).hidden = id !== s));
  if (s === 'materials')
    try {
      catalogPanel.render();
    } catch (e) {
      alert(e.message);
    }
  if (s === 'saved') renderSaved();
  if (s === 'library') renderLibrary();
  if (s === 'projects') renderProjects();
  if (s === 'rooms') roomWorkspace.enter();
  if (s === 'factory') {
    factoryRoomScope = null;
    renderFactory();
  }
  if (s === 'editor') requestAnimationFrame(render3d);
  if (s === 'free') requestAnimationFrame(freeRender);
}
document
  .querySelectorAll('[data-screen]')
  .forEach((b) => (b.onclick = () => show(b.dataset.screen)));
// Reorganize the existing inputs once, regardless of whether the user opens a new, saved or library design.
function organizeSettings() {
  if ($('bodySection')) return;
  const dims = $('dimensionsSection'),
    manufacturing = $('manufacturingSection'),
    body = $('bodyPanel');
  const bodySection = document.createElement('div');
  bodySection.className = 'card';
  bodySection.id = 'bodySection';
  bodySection.innerHTML = '<h2>3. جسم الوحدة والظهر</h2>';
  dims.after(bodySection);
  const moveField = (id, dest) => {
    const el = $(id);
    if (!el) return;
    const field = el.closest('.field') || el.closest('label');
    if (field) dest.appendChild(field);
  };
  const makeGrid = (parent) => {
    const d = document.createElement('div');
    d.className = 'two';
    parent.appendChild(d);
    return d;
  };
  const technical = makeGrid(manufacturing);
  [
    'T',
    'FT',
    'B',
    'E',
    'G',
    'groove',
    'setback',
    'rail',
    'shelfRecess',
    'doorGap',
    'backSections',
    'extraRails',
  ].forEach((id) => moveField(id, technical));
  const drawerSection = document.createElement('div');
  drawerSection.className = 'card embedded';
  drawerSection.id = 'drawerManufacturing';
  drawerSection.innerHTML =
    '<h3>إعدادات تصنيع الأدراج</h3><p class="muted">الإعدادات التالية عامة لكل صناديق الأدراج. ارتفاع كل واجهة يُحدد بشكل مستقل داخل تقسيمات الوحدة، والصندوق يُحسب منها تلقائياً. المجاري الجانبية التلسكوبية هي الافتراضية.</p>';
  manufacturing.appendChild(drawerSection);
  const drawerGrid = makeGrid(drawerSection);
  [
    'slideClearance',
    'drawerT',
    'faceGap',
    'drawerDepth',
    'drawerBottomT',
    'drawerBottomMode',
    'drawerBottomGroove',
    'drawerBottomRise',
  ].forEach((id) => moveField(id, drawerGrid));
  const addOffset = (id, label) => {
    const f = document.createElement('div');
    f.className = 'field';
    f.innerHTML =
      '<label for="' +
      id +
      '">' +
      label +
      '</label><input id="' +
      id +
      '" type="number" min="0" step="1">';
    drawerGrid.appendChild(f);
  };
  addOffset('drawerTopOffset', 'خلوص أعلى الوش عن أعلى صندوق الدرج (مم)');
  addOffset('drawerBottomOffset', 'خلوص أسفل الوش عن أسفل صندوق الدرج (مم)');
  addOffset('drawerRearClearance', 'الخلوص الخلفي بين صندوق الدرج وضهر الوحدة (مم)');
  const oldNotice = manufacturing.querySelector('.notice');
  if (oldNotice) drawerSection.appendChild(oldNotice);
  const construction = makeGrid(bodySection);
  [
    'mount',
    'assembly',
    'back',
    'hasBack',
    'baseType',
    'baseHeight',
    'baseRecess',
    'shelfType',
    'openTop',
  ].forEach((id) => moveField(id, construction));
  bodySection.appendChild(body);
  bodySection.appendChild($('assemblyNote'));
  // Remove emptied layout wrappers left by moving the original fields.
  [dims, manufacturing, bodySection].forEach((section) =>
    section.querySelectorAll('.two').forEach((grid) => {
      if (!grid.children.length) grid.remove();
    }),
  );
  $('splitSection').querySelector('h2').textContent = '4. تقسيمات الوحدة';
  const deskSection = document.createElement('div');
  deskSection.className = 'card';
  deskSection.id = 'deskSettings';
  deskSection.hidden = true;
  $('splitSection').before(deskSection);
  const note = drawerSection.querySelector('.notice');
  if (note)
    note.textContent =
      'الافتراضي: صندوق الدرج أقل من ارتفاع الوش بمقدار 30 مم أعلى و30 مم أسفل. لا تتغير مقاسات الواجهات عند تعديل خلوص الصندوق. خلوص المجرى الجانبي ثابت على القيمة التي تحددها؛ يجب مطابقتها مع المجرى الفعلي قبل القص. القاع والتخريم والإكسسوارات المعروضة توضيحية وليست رسومات تركيب تنفيذية.';
}
organizeSettings();
$('projectsBtn').onclick = () => show('projects');
$('factoryBtn').onclick = () => show('factory');
$('newBtn').onclick = () => freeStudio.resume();
$('savedBtn').onclick = () => show('saved');
$('libraryBtn').onclick = () => show('library');
function templateChoices() {
  let t = tmpl(template);
  $('category').innerHTML = Object.entries(cats)
    .map(([k, v]) => `<option value="${k}">${v}</option>`)
    .join('');
  $('category').value = category;
  $('template').innerHTML = templates
    .filter((x) => x[0] === category)
    .map((x) => `<option value="${x[1]}">${x[2]}</option>`)
    .join('');
  $('template').value = template;
  let n = t[6],
    m = t[7];
  let out = '<rect x="10" y="7" width="80" height="75" fill="#c59b6d" stroke="#7c5935"/>';
  for (let i = 0; i < n; i++) {
    let w = 80 / n;
    out += `<rect x="${10 + i * w + 1}" y="9" width="${w - 2}" height="71" fill="#eedec6" stroke="#96724e"/>`;
  }
  $('thumb').innerHTML = out;
}
function loadTemplate(id, clear) {
  activeWorkspace = 'cabinet';
  if (clear) {
    detachDocument();
  }
  applyDesign(createCatalogTemplate(id, readKitchen(repository)));
  hiddenIds.clear();
  openedIds.clear();
  selectedId = null;
  hideFaces = false;
  hideBack = false;
  exploded = false;
  sync();
  rebuild();
}
let cutExcluded = new Set(),
  deletedParts = new Set();
function detachDocument() {
  currentProjectId = null;
  currentProjectUnitId = null;
  savedId = null;
  savedName = '';
  history.clear();
  updateHistory();
}
function openDocument(data, { id = null, name = '', projectId = null, unitCode = null } = {}) {
  activeWorkspace = 'cabinet';
  const prepared = prepareDocumentOpen(data, { id, name, projectId, unitCode });
  const checked = prepared.document;
  detachDocument();
  hideFaces = false;
  hideBack = false;
  exploded = false;
  restore(checked);
  savedId = id;
  savedName = name;
  currentProjectId = projectId;
  currentProjectUnitId = unitCode;
  sync();
  rebuild();
  updateHistory();
}

function snapshot() {
  return captureDesign({
    model,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    template,
    category,
    overrides,
    bayTiers,
    partConfig,
    cutExcluded,
    deletedParts,
  });
}
function applyDesign(s) {
  ({
    model,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    bayTiers,
    partConfig,
    template,
    category,
    overrides,
  } = s);
  cutExcluded = new Set(s.cutExcluded);
  deletedParts = new Set(s.deletedParts);
}
function restore(s) {
  applyDesign(normalizeDesign(s));
  hiddenIds.clear();
  openedIds.clear();
  selectedId = null;
  sync();
  rebuild();
}
function remember() {
  history.remember(snapshot());
  updateHistory();
}
function updateHistory() {
  $('undoBtn').disabled = !history.past.length;
  $('redoBtn').disabled = !history.future.length;
}
$('undoBtn').onclick = () => {
  const previous = history.undo(snapshot());
  if (previous) restore(previous);
  updateHistory();
};
$('redoBtn').onclick = () => {
  const next = history.redo(snapshot());
  if (next) restore(next);
  updateHistory();
};
function sync() {
  suspend = true;
  templateChoices();
  $('drawerBottomGroove').value = model.drawerBottomGroove ?? 8;
  for (let [k, v] of Object.entries(model))
    if ($(k)) {
      $(k).type === 'checkbox' ? ($(k).checked = v) : ($(k).value = v);
    }
  for (const id of ['T', 'FT', 'B', 'drawerT', 'drawerBottomT'])
    $(id).readOnly = !!model.materialSet;
  renderBayControls();
  $('designName').textContent = savedName || 'تصميم جديد';
  suspend = false;
  setupProjectEditorButton();
  if (currentProjectId && currentProjectUnitId)
    $('designName').textContent = currentProjectUnitId + ' · ' + (savedName || 'وحدة');
}
$('category').onchange = () => {
  let first = templates.find((t) => t[0] === $('category').value);
  if (first) {
    remember();
    loadTemplate(first[1], false);
  }
};
$('template').onchange = () => {
  remember();
  loadTemplate($('template').value, false);
};
for (let k of [...Object.keys(defaults), 'drawerBottomGroove']) {
  if (!$(k)) continue;
  $(k).addEventListener('change', () => {
    if (suspend) return;
    const before = snapshot(),
      oldWidthInfo = bayWidthInfo();
    const el = $(k),
      v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
    remember();
    try {
      model[k] = v;
      if (k === 'drawerBottomMode' && v === 'groove')
        model.drawerBottomGroove ??= Number($('drawerBottomGroove').value);
      if (k === 'finish' && model.appearance) model.appearance = appearanceForFinish(v);
      if (k === 'bays') {
        const n = Math.max(1, Math.min(8, v || 1));
        bayModes = Array.from({ length: n }, (_, i) => bayModes[i] || 'door');
        bayShelves = Array.from({ length: n }, (_, i) => bayShelves[i] ?? model.shelves);
        bayDrawers = Array.from({ length: n }, (_, i) => bayDrawers[i] ?? 3);
        bayZones = Array.from({ length: n }, (_, i) => bayZones[i] || null);
        bayDrawerHeights = Array.from({ length: n }, (_, i) => bayDrawerHeights[i] || '');
        bayTiers = Array.from(
          { length: n },
          (_, i) => bayTiers[i] || [{ height: null, columns: [newCell('door', model.shelves, 3)] }],
        );
        model.bayExact = '';
        model.ratios = '';
      }
      if (['W', 'T', 'bays', 'hasLeft', 'hasRight'].includes(k)) {
        const nextFree = bayWidthInfo().free;
        if (k !== 'bays' && model.bayExact && oldWidthInfo.widths.length === model.bays) {
          model.bayExact = fitWidths(oldWidthInfo.widths, nextFree).join(',');
        }
        const nextWidths = bayWidthInfo().widths;
        for (let i = 0; i < bayTiers.length; i++)
          for (let j = 0; j < bayTiers[i].length; j++) {
            const tier = bayTiers[i][j],
              existing = parseNums(tier.columnWidths);
            if (!existing.length) continue;
            tier.columnWidths = fitWidths(
              existing,
              nextWidths[i] - (tier.columns.length - 1) * model.T,
            ).join(',');
          }
      }
      if (k === 'assembly') delete model.frameAssembly;
      if (k === 'baseType' && v === 'integrated' && !model.frameAssembly) model.assembly = 'sides';
      if (k === 'assembly' && v === 'top' && model.baseType === 'integrated')
        model.baseType = 'none';
      sync();
      rebuild();
    } catch (e) {
      restore(before);
      history.past.pop();
      updateHistory();
      alert('لا يمكن تطبيق التعديل: ' + e.message);
    }
  });
}

function ensureTiers() {
  const calculation = createCalculationContext(snapshot());
  calculation.ensureTiers();
  applyDesign(calculation.document());
}
function bayWidthInfo(...args) {
  return createCalculationContext(snapshot()).bayWidthInfo(...args);
}
function columnWidthInfo(...args) {
  return createCalculationContext(snapshot()).columnWidthInfo(...args);
}

function showWidthError(el, message) {
  el.setAttribute('aria-invalid', 'true');
  el.style.borderColor = '#b42318';
  let info = el.parentElement.querySelector('.width-error');
  if (!info) {
    info = document.createElement('div');
    info.className = 'error width-error';
    el.after(info);
  }
  info.textContent = message;
}
function editBayWidth(el) {
  const index = Number(el.dataset.baywidth),
    value = Number(el.value);
  try {
    if (el.value.trim() === '') throw Error('اكتب عرض الفتحة بالمليمتر.');
    const info = bayWidthInfo();
    if (info.widths.length !== model.bays) throw Error('عروض الفتحات الحالية غير مكتملة.');
    const next = changeBalancedWidths(info.widths, index, value, info.free);
    const updated = [];
    for (let i = 0; i < model.bays; i++) {
      updated[i] = [];
      for (let j = 0; j < bayTiers[i].length; j++) {
        const tier = bayTiers[i][j];
        if (!parseNums(tier.columnWidths).length) continue;
        const old = columnWidthInfo(i, j, info.widths[i]);
        updated[i][j] = fitWidths(old.widths, next[i] - (tier.columns.length - 1) * model.T);
      }
    }
    remember();
    model.bayExact = next.map(round).join(',');
    model.ratios = '';
    for (let i = 0; i < model.bays; i++)
      for (let j = 0; j < updated[i].length; j++)
        if (updated[i][j]) bayTiers[i][j].columnWidths = updated[i][j].join(',');
    rebuild();
  } catch (e) {
    showWidthError(el, e.message);
  }
}
function editColumnWidth(el) {
  const [i, j, k] = el.dataset.colwidth.split(':').map(Number),
    value = Number(el.value);
  try {
    if (el.value.trim() === '') throw Error('اكتب عرض الخلية بالمليمتر.');
    const bw = bayWidthInfo().widths[i],
      info = columnWidthInfo(i, j, bw);
    if (info.widths.length !== bayTiers[i][j].columns.length)
      throw Error('عروض الخلايا الحالية غير مكتملة.');
    const next = changeBalancedWidths(info.widths, k, value, info.free);
    remember();
    bayTiers[i][j].columnWidths = next.map(round).join(',');
    rebuild();
  } catch (e) {
    showWidthError(el, e.message);
  }
}
function actualDrawerHeights(...args) {
  return createCalculationContext(snapshot()).actualDrawerHeights(...args);
}
const isStudyDesk = () => template.startsWith('studyDesk');
function deskSides(...args) {
  return createCalculationContext(snapshot()).deskSides(...args);
}

function deskCell(side) {
  if (!model.deskCells) model.deskCells = deskDefaultsForTemplate(template);
  const c = model.deskCells[side] || (model.deskCells[side] = deskCellDefault());
  return c;
}
function deskShelfY(...args) {
  return createCalculationContext(snapshot()).deskShelfY(...args);
}
function deskEditorVisibility() {
  const desk = isStudyDesk();
  $('deskSettings').hidden = !desk;
  $('splitSection').hidden = desk;
  $('bodySection').hidden = desk;
  // Desk drawer configuration is now in its own dedicated controls.
  $('drawerManufacturing').hidden = desk;
  for (const k of [
    'B',
    'groove',
    'setback',
    'rail',
    'shelfRecess',
    'doorGap',
    'backSections',
    'extraRails',
    'drawerT',
    'drawerBottomT',
  ]) {
    const el = $(k);
    if (el) {
      const f = el.closest('.field');
      if (f) f.hidden = desk;
    }
  }
}
function renderDeskControls() {
  deskEditorVisibility();
  const m = model,
    sides = deskSides(),
    T = +m.T;
  const pedW = +m.deskPedWidth,
    space =
      m.W -
      sides.reduce(
        (n, side) => n + (m.workshopVersion === 1 ? (deskCell(side).width ?? pedW) : pedW),
        0,
      );
  const input = (key, label, v, min = 0, max = '') =>
    `<div class="field"><label>${label}</label><input type="number" step="1" min="${min}" ${max !== '' ? 'max="' + max + '"' : ''} data-desk="${key}" value="${v}"></div>`;
  const opt = (value, curr, label) =>
    `<option value="${value}" ${value === curr ? 'selected' : ''}>${label}</option>`;
  let html =
    '<h2>4. مكاتب المذاكرة — التكوين والقطعيات</h2><p class="muted">مساحة الجلوس في المنتصف مفتوحة بدون قاعدة. كل خلية جانبية لها جسم وظهر ونوع واجهة ونظام أرجل مستقل. المقاسات المعروضة نهائية قبل خصم شريط الحرف من قطعيات القص.</p>';
  if (sides.length) {
    html += `<div class="two">${input('deskPedWidth', 'العرض الافتراضي للوحدة الجانبية (مم)', pedW, 240, 550)}${sides.length === 1 ? `<div class="field"><label>جانب وحدة التخزين</label><select data-desk="deskPedSide">${opt('left', m.deskPedSide, 'شمال')}${opt('right', m.deskPedSide, 'يمين')}</select></div>` : ''}</div><div class="notice">عرض مساحة الجلوس: <b>${round(space)} مم</b> · العرض الصافي للخلية: <b>${round(pedW - 2 * T)} مم</b></div>`;
  }
  html += `<div class="field"><label>تركيب الواجهات</label><select data-desk="mount">${opt('overlay', m.mount, 'على الوش')}${opt('inset', m.mount, 'غاطسة')}</select></div>`;
  html += `<div class="two">${input('deskRearRailHeight', 'ارتفاع عارضة الربط خلف مساحة الجلوس (مم)', m.deskRearRailHeight, 60)}</div>`;
  for (const side of sides) {
    const c = deskCell(side),
      key = side === 'left' ? 'الشمال' : 'اليمين',
      prefix = side + ':';
    html += `<div class="card embedded"><h3>الخلية ${key} — إعدادات مستقلة</h3><label>عرض هذه الوحدة مم<input type="number" min="240" max="550" data-dcell="${prefix}width" value="${c.width ?? pedW}"></label><div class="two">
   <div class="field"><label>نوع الواجهة</label><select data-dcell="${prefix}mode">${opt('door', c.mode, 'ضلفة وأرفف داخلية')}${opt('drawer', c.mode, 'أدراج')}${opt('open', c.mode, 'أرفف مفتوحة')}</select></div>
   <div class="field"><label>ظهر الخلية</label><select data-dcell="${prefix}hasBack">${opt('yes', c.hasBack ? 'yes' : 'no', 'يوجد ظهر 8 مم')}${opt('no', c.hasBack ? 'yes' : 'no', 'بدون ظهر')}</select></div>
   <div class="field"><label>نظام الأرجل والقاعدة</label><select data-dcell="${prefix}baseStyle">${opt('raised', c.baseStyle, 'جوانب ممتدة والقاعدة مرتفعة')}${opt('legs', c.baseStyle, 'أرجل خشبية منفصلة')}${opt('none', c.baseStyle, 'بدون أرجل — قاعدة سفلية')}</select></div>
   ${input('ignored', 'ارتفاع الأرجل / رفع القاعدة (مم)', c.baseHeight, 0, 240).replace('data-desk="ignored"', `data-dcell="${prefix}baseHeight"`).replace('>ارتفاع الأرجل', '>ارتفاع الأرجل')}
  </div>`;
    if (c.mode !== 'drawer') {
      html += `<h4>إعدادات الأرفف</h4><div class="two">${input('ignored', 'عدد الأرفف (0–6)', c.shelves, 0, 6).replace('data-desk="ignored"', `data-dcell="${prefix}shelves"`)}${input('ignored', 'عمق الرف (0 = تلقائي حسب الظهر)', c.shelfDepth, 0).replace('data-desk="ignored"', `data-dcell="${prefix}shelfDepth"`)}</div>`;
      const ys = deskCellShelfYs(side);
      html += `<div class="two">${ys.map((y, i) => input('ignored', 'منسوب أسفل الرف ' + (i + 1) + ' من الأرض (مم)', round(y), 0).replace('data-desk="ignored"', `data-dshelf="${side}:${i}"`)).join('')}</div>`;
      if (ys.length)
        html += `<button class="mini" data-desk-equal="${side}">توزيع الأرفف بالتساوي</button>`;
    }
    if (c.mode === 'door')
      html += `<div class="field"><label>مفصلات الضلفة</label><select data-dcell="${prefix}hinge">${opt('left', c.hinge, 'شمال')}${opt('right', c.hinge, 'يمين')}</select></div>`;
    if (c.mode === 'drawer') {
      const hs = deskDrawerHeights(side);
      html += `<div class="card embedded"><h3>إعدادات الأدراج — الخلية ${key}</h3><div class="two">${input('ignored', 'عدد الأدراج (1–12)', c.drawers, 1, 12).replace('data-desk="ignored"', `data-dcell="${prefix}drawers"`)}${input('ignored', 'خلوص مجرى جانبي (مم لكل جانب)', c.slideClearance ?? m.slideClearance, 0).replace('data-desk="ignored"', `data-dcell="${prefix}slideClearance"`)}${input('ignored', 'سُمك جسم صندوق الدرج (مم)', c.drawerT ?? m.drawerT, 6).replace('data-desk="ignored"', `data-dcell="${prefix}drawerT"`)}<div class="field"><label>تركيب قاع الدرج</label><select data-dcell="${prefix}drawerBottomMode">${opt('groove', c.drawerBottomMode ?? m.drawerBottomMode, 'داخل مفحار')}${opt('under', c.drawerBottomMode ?? m.drawerBottomMode, 'من أسفل')}${opt('inside', c.drawerBottomMode ?? m.drawerBottomMode, 'داخلي قديم بدون مفحار')}</select></div>${input('ignored', 'عمق مفحار القاع لكل جهة (مم)', c.drawerBottomGroove ?? m.drawerBottomGroove ?? 8, 0).replace('data-desk="ignored"', `data-dcell="${prefix}drawerBottomGroove"`)}${input('ignored', 'ارتفاع أسفل القاع داخل الصندوق (مم)', c.drawerBottomRise ?? m.drawerBottomRise, 0).replace('data-desk="ignored"', `data-dcell="${prefix}drawerBottomRise"`)}${input('ignored', 'سُمك قاع الدرج (مم)', c.drawerBottomT ?? m.drawerBottomT, 3).replace('data-desk="ignored"', `data-dcell="${prefix}drawerBottomT"`)}${input('ignored', 'خلوص وشوش الأدراج (مم)', c.faceGap ?? m.faceGap, 0).replace('data-desk="ignored"', `data-dcell="${prefix}faceGap"`)}${input('ignored', 'عمق صندوق الدرج (0 = تلقائي)', c.drawerDepth ?? m.drawerDepth, 0).replace('data-desk="ignored"', `data-dcell="${prefix}drawerDepth"`)}${input('ignored', 'خلوص خلفي (مم)', c.drawerRearClearance ?? m.drawerRearClearance, 0).replace('data-desk="ignored"', `data-dcell="${prefix}drawerRearClearance"`)}${input('ignored', 'خصم أعلى الوش عن الصندوق (مم)', c.drawerTopOffset ?? m.drawerTopOffset, 0).replace('data-desk="ignored"', `data-dcell="${prefix}drawerTopOffset"`)}${input('ignored', 'خصم أسفل الوش عن الصندوق (مم)', c.drawerBottomOffset ?? m.drawerBottomOffset, 0).replace('data-desk="ignored"', `data-dcell="${prefix}drawerBottomOffset"`)}</div><div class="two">${hs.map((h, i) => input('ignored', 'ارتفاع وش درج ' + (i + 1) + ' (مم)', round(h), 1).replace('data-desk="ignored"', `data-ddrawer-height="${side}:${i}"`)).join('')}</div><button class="mini" data-desk-equal-drawers="${side}">توزيع ارتفاعات وشوش الأدراج بالتساوي</button><p class="muted">إعدادات هذه الوحدة مستقلة؛ استخدم ضبط الخلايا للتوزيع التلقائي للارتفاعات.</p></div>`;
    }
    html += '</div>';
  }
  html +=
    '<p class="warning-note">القطعيات قابلة للمراجعة قبل القص. الوصلات والتخريم ونوع تحميل السطح ومواصفات الأرجل تحتاج اعتماداً هندسياً حسب الخامة والحمل الفعلي.</p>';
  if (Object.keys(m.deskCells || {}).some((k) => k.startsWith('${prefix}')))
    html +=
      '<p class="notice">توجد حقول قديمة غير مرتبطة ببنك محدد. راجع إعدادات الشمال واليمين واحفظ نسخة JSON؛ لم يتم تخمين القيم المقصودة أو تغييرها تلقائيًا.</p>';
  $('deskSettings').innerHTML = html;
  $('deskSettings')
    .querySelectorAll('[data-desk]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let v = el.tagName === 'SELECT' ? el.value : Number(el.value);
          if (el.tagName !== 'SELECT' && !Number.isFinite(v)) {
            renderDeskControls();
            return;
          }
          remember();
          model[el.dataset.desk] = v;
          rebuild();
        }),
    );
  $('deskSettings')
    .querySelectorAll('[data-dcell]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          const [side, key, extra] = el.dataset.dcell.split(':');
          if (!['left', 'right'].includes(side) || !key || extra !== undefined)
            return alert('حقل إعداد بنك الأدراج غير صالح؛ لم تتغير البيانات.');
          let v = el.tagName === 'SELECT' ? el.value : Number(el.value);
          if (el.tagName !== 'SELECT' && !Number.isFinite(v)) return alert('أدخل رقماً صحيحاً');
          remember();
          let c = deskCell(side);
          model.workshopVersion = 1;
          c[key] = key === 'hasBack' ? v === 'yes' : v;
          if (key === 'drawerBottomMode' && v === 'groove')
            c.drawerBottomGroove ??= model.drawerBottomGroove ?? 8;
          if (['mode', 'drawers', 'baseHeight', 'baseStyle'].includes(key)) c.drawerHeights = '';
          if (key === 'shelves') c.shelfPositions = [];
          rebuild();
        }),
    );
  $('deskSettings')
    .querySelectorAll('[data-ddrawer-global]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let v = Number(el.value);
          if (!Number.isFinite(v)) return alert('أدخل رقماً صحيحاً');
          remember();
          model[el.dataset.ddrawerGlobal] = v;
          rebuild();
        }),
    );
  $('deskSettings')
    .querySelectorAll('[data-dshelf]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          const [side, i] = el.dataset.dshelf.split(':');
          let v = Number(el.value);
          if (!Number.isFinite(v)) return alert('ارتفاع الرف غير صحيح');
          remember();
          let c = deskCell(side);
          if (!Array.isArray(c.shelfPositions)) c.shelfPositions = [];
          c.shelfPositions[+i] = v;
          rebuild();
        }),
    );
  $('deskSettings')
    .querySelectorAll('[data-desk-equal]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          remember();
          deskCell(el.dataset.deskEqual).shelfPositions = [];
          rebuild();
        }),
    );
  $('deskSettings')
    .querySelectorAll('[data-desk-equal-drawers]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          remember();
          deskCell(el.dataset.deskEqualDrawers).drawerHeights = '';
          rebuild();
        }),
    );
  $('deskSettings')
    .querySelectorAll('[data-ddrawer-height]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          const [side, indexText] = el.dataset.ddrawerHeight.split(':'),
            index = +indexText,
            c = deskCell(side),
            heights = deskDrawerHeights(side),
            v = Number(el.value),
            targets = heights
              .map((_, i) => i)
              .filter((i) => (index === heights.length - 1 ? i < index : i > index));
          if (!Number.isFinite(v) || v < 55 || !targets.length) {
            alert('الحد الأدنى لوش الدرج 55 مم، ولابد من وجود درج آخر للتعويض.');
            rebuild();
            return;
          }
          let delta = v - heights[index],
            next = [...heights];
          next[index] = v;
          for (let i of targets) next[i] -= delta / targets.length;
          if (next.some((h) => h < 55)) {
            alert('التعديل يجعل أحد وشوش الأدراج أقل من 55 مم.');
            rebuild();
            return;
          }
          remember();
          c.drawerHeights = next.map((n) => round(n)).join(',');
          rebuild();
        }),
    );
}
function deskCellBaseY(...args) {
  return createCalculationContext(snapshot()).deskCellBaseY(...args);
}
function deskCellShelfYs(...args) {
  return createCalculationContext(snapshot()).deskCellShelfYs(...args);
}
function deskDrawerHeights(...args) {
  return createCalculationContext(snapshot()).deskDrawerHeights(...args);
}
function renderBayControls() {
  if (isStudyDesk()) {
    renderDeskControls();
    return;
  }
  deskEditorVisibility();
  ensureTiers();
  const bayInfo = bayWidthInfo(),
    bayWidths = bayInfo.widths;
  const modeOptions = (val) =>
    ['door', 'drawer', 'open']
      .map(
        (v) =>
          `<option value="${v}" ${val === v ? 'selected' : ''}>${{ door: 'ضلفة', drawer: 'أدراج', open: 'مفتوحة' }[v]}</option>`,
      )
      .join('');
  const cellUI = (c, i, j, k) => {
    const key = `${i}:${j}:${k}`,
      isDrawer = c.mode === 'drawer',
      isDoor = c.mode === 'door',
      hasShelves = !isDrawer;
    const slots = Array.isArray(c.shelfSlots)
      ? c.shelfSlots
      : Array.from({ length: +c.shelves || 0 }, (_, n) => ({ id: n, pos: null }));
    const shelfGapInfo = (() => {
      if (!slots.length) return null;
      const tiers = bayTiers[i],
        T = Number(model.T),
        base = model.baseType === 'integrated' ? Number(model.baseHeight) : 0;
      const total =
        Number(model.H) -
        (model.hasTop ? T : 0) -
        base -
        (model.hasBottom ? T : 0) -
        (tiers.length - 1) * T;
      const specified = tiers.map((t) =>
        t.height === null || t.height === '' ? null : Number(t.height),
      );
      const h =
        specified[j] === null
          ? (total - specified.reduce((a, b) => a + (b || 0), 0)) /
            Math.max(1, specified.filter((v) => v === null).length)
          : specified[j];
      const thickness = (sl) => panelThickness(`shelf_b${i}t${j}c${k}_${sl.id}`, T);
      const sortedSlots = [...slots]
        .map((sl, n) => ({ ...sl, pos: sl.pos ?? (h * (n + 1)) / (slots.length + 1) }))
        .sort((a, b) => a.pos - b.pos);
      const centers = slots
        .map((sl, n) =>
          sl.pos === null || sl.pos === undefined
            ? (h * (n + 1)) / (slots.length + 1)
            : Number(sl.pos),
        )
        .sort((a, b) => a - b);
      const gaps = [
        centers[0] - thickness(sortedSlots[0]) / 2,
        ...centers
          .slice(1)
          .map(
            (v, n) =>
              v - centers[n] - (thickness(sortedSlots[n]) + thickness(sortedSlots[n + 1])) / 2,
          ),
        h - centers[centers.length - 1] - thickness(sortedSlots[sortedSlots.length - 1]) / 2,
      ];
      return { h, gaps };
    })();
    const shelfGapInputs = shelfGapInfo
      ? shelfGapInfo.gaps
          .map(
            (v, n) =>
              `<div class="field"><label>ارتفاع الفراغ ${n + 1} من أسفل (مم)</label><input type="number" step="0.1" min="1" data-shelfgap="${key}:${n}" value="${round(v)}"></div>`,
          )
          .join('')
      : '';
    const shelfInputs = slots
      .map(
        (sl, n) =>
          `<div class="field"><label>الرف ${n + 1} من أسفل — ارتفاع مركز الرف من أرضية الخلية (مم)</label><input type="number" step="1" min="0" data-shelfpos="${key}:${sl.id}" value="${sl.pos ?? ''}" placeholder="تلقائي"></div>`,
      )
      .join('');
    const heights = isDrawer ? actualDrawerHeights(i, j, k) : [];
    const drawerInputs = heights
      .map(
        (v, n) =>
          `<div class="field"><label>واجهة الدرج ${n + 1} من أسفل — ارتفاعها (مم)</label><input type="number" step="0.1" min="1" data-drawerheight="${key}:${n}" value="${round(v)}"></div>`,
      )
      .join('');
    return `<div class="sub-cell"><b>خلية ${k + 1}</b><div class="two"><div class="field"><label>الواجهة</label><select data-cell="${key}:mode">${modeOptions(c.mode)}</select></div>${isDoor ? `<div class="field"><label>عدد الضلف</label><select data-cell="${key}:doorCount"><option value="1" ${+c.doorCount === 1 ? 'selected' : ''}>1</option><option value="2" ${+c.doorCount === 2 ? 'selected' : ''}>2</option></select></div>${+c.doorCount === 2 ? '<div class="notice">اتجاه مفصلة كل ضلفة يُحدد من خصائص القطعة المحددة (القسم 7).</div>' : `<div class="field"><label>اتجاه المفصلة</label><select data-cell="${key}:hinge"><option value="right" ${c.hinge === 'right' ? 'selected' : ''}>يمين</option><option value="left" ${c.hinge === 'left' ? 'selected' : ''}>شمال</option></select></div>`}` : ''}${isDrawer ? `<div class="field"><label>عدد الأدراج</label><input type="number" min="1" max="12" data-cell="${key}:drawers" value="${c.drawers}"></div>` : ''}${hasShelves ? `<div class="field"><label>عدد الأرفف</label><input type="number" min="0" max="12" data-cell="${key}:shelves" value="${c.shelves}"></div><div class="field"><label>عمق الرف (فارغ = تلقائي)</label><input type="number" min="50" data-cell="${key}:shelfDepth" value="${c.shelfDepth ?? ''}" placeholder="تلقائي"></div>` : ''}</div>${hasShelves && slots.length ? `<div class="card embedded"><b>مواضع الأرفف — اترك المربع فارغاً للتوزيع التلقائي</b><div class="two">${shelfInputs}</div><b>ارتفاعات الفراغات — الفرق يتوزع على الفراغات التالية بالتساوي</b><div class="two">${shelfGapInputs}</div><button class="mini" data-equal-shelves="${key}">إعادة توزيع الأرفف بالتساوي</button></div>` : ''}${isDrawer ? `<div class="card embedded"><b>ارتفاعات واجهات الأدراج — تعديل درج يوزّع الفرق بالتساوي على كل الأدراج التالية (والأخير على السابقة)</b><div class="two">${drawerInputs}</div><p class="muted">إجمالي الواجهات: <strong>${round(heights.reduce((a, b) => a + b, 0))} مم</strong> · الخلوصات بينها: ${round((heights.length - 1) * model.faceGap)} مم · الإجمالي بالخلوصات: ${round(heights.reduce((a, b) => a + b, 0) + (heights.length - 1) * model.faceGap)} مم</p><button class="mini" data-equal-drawers="${key}">واجهات متساوية</button></div>` : ''}</div>`;
  };
  const widthUI = `<div class="card embedded"><b>العروض الصافية للفتحات — محسوبة تلقائياً</b><p class="muted">العرض المتاح بعد خصم الجوانب والقواطيع: <strong>${round(bayInfo.free)} مم</strong> · إجمالي الفتحات: <strong>${round(bayWidths.reduce((a, b) => a + b, 0))} مم</strong>. غيّر عرض فتحة؛ تتعدل الأخيرة تلقائياً، ولو بتغيّر الأخيرة تتعدل السابقة. اضغط Enter أو اخرج من المربع لاعتماد الرقم.</p><div class="two">${bayWidths.map((w, i) => `<div class="field"><label>العرض الصافي للفتحة ${i + 1} (مم)</label><input type="number" min="65" step="0.1" data-baywidth="${i}" value="${round(w)}" ${bayWidths.length === 1 ? 'readonly' : ''}></div>`).join('')}</div><button class="mini" data-equal-bays>توزيع الفتحات بالتساوي</button></div>`;
  $('bayControls').innerHTML =
    widthUI +
    bayTiers
      .map(
        (tiers, i) =>
          `<div class="bay-mini"><div class="tier-title"><b>فتحة ${i + 1} — من الشمال لليمين حسب الرسم</b><button class="tier-action" data-add-tier="${i}">＋ مستوى أفقي</button></div>${tiers
            .map(
              (tr, j) =>
                `<div class="tier"><div class="tier-title"><b>مستوى ${j + 1} (من أسفل لأعلى)</b><button class="tier-action" data-remove-tier="${i}:${j}" ${tiers.length === 1 ? 'disabled' : ''}>حذف المستوى</button></div><div class="two"><div class="field"><label>صافي ارتفاع المستوى (مم)</label><input type="number" min="60" placeholder="تلقائي" data-tier="${i}:${j}:height" value="${tr.height ?? ''}"></div><div class="field"><label>عدد الخلايا الرأسية داخل المستوى</label><select data-cols="${i}:${j}">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${tr.columns.length === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>${(() => {
                  const ci = columnWidthInfo(i, j, bayWidths[i]);
                  return `<div class="subzone"><b>العروض الصافية للخلايا</b><p class="muted">العرض الصافي المتاح داخل المستوى: <strong>${round(ci.free)} مم</strong> بعد خصم القواطيع الداخلية. تعديل عرض خلية يضبط الأخيرة تلقائياً.</p><div class="two">${ci.widths.map((w, k) => `<div class="field"><label>عرض الخلية ${k + 1} (مم)</label><input type="number" step="0.1" min="65" data-colwidth="${i}:${j}:${k}" value="${round(w)}" ${ci.widths.length === 1 ? 'readonly' : ''}></div>`).join('')}</div><button class="mini" data-equal-cols="${i}:${j}">توزيع الخلايا بالتساوي</button></div>`;
                })()}${tr.columns.map((c, k) => cellUI(c, i, j, k)).join('')}</div>`,
            )
            .join('')}</div>`,
      )
      .join('');
  $('bayControls')
    .querySelectorAll('[data-baywidth]')
    .forEach((el) => (el.onchange = () => editBayWidth(el)));
  $('bayControls')
    .querySelectorAll('[data-colwidth]')
    .forEach((el) => (el.onchange = () => editColumnWidth(el)));
  $('bayControls')
    .querySelectorAll('[data-equal-cols]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          const [i, j] = el.dataset.equalCols.split(':').map(Number);
          remember();
          bayTiers[i][j].columnWidths = null;
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-equal-bays]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          try {
            const before = bayWidthInfo(),
              newWidth = before.free / model.bays,
              updated = [];
            for (let i = 0; i < model.bays; i++) {
              updated[i] = [];
              for (let j = 0; j < bayTiers[i].length; j++) {
                const tr = bayTiers[i][j];
                if (!parseNums(tr.columnWidths).length) continue;
                updated[i][j] = fitWidths(
                  columnWidthInfo(i, j, before.widths[i]).widths,
                  newWidth - (tr.columns.length - 1) * model.T,
                );
              }
            }
            remember();
            model.bayExact = '';
            model.ratios = '';
            for (let i = 0; i < updated.length; i++)
              for (let j = 0; j < updated[i].length; j++)
                if (updated[i][j]) bayTiers[i][j].columnWidths = updated[i][j].join(',');
            rebuild();
          } catch (e) {
            alert(e.message);
          }
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-add-tier]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          remember();
          bayTiers[+el.dataset.addTier].push({
            height: null,
            columns: [newCell('open', model.shelves)],
          });
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-remove-tier]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          let [i, j] = el.dataset.removeTier.split(':').map(Number);
          if (bayTiers[i].length < 2) return;
          remember();
          bayTiers[i].splice(j, 1);
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-cols]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let [i, j] = el.dataset.cols.split(':').map(Number),
            n = +el.value;
          remember();
          let arr = bayTiers[i][j].columns;
          while (arr.length < n) arr.push(newCell('open', model.shelves));
          arr.length = n;
          bayTiers[i][j].columnWidths = null;
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-tier]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let [i, j, key] = el.dataset.tier.split(':');
          remember();
          bayTiers[+i][+j][key] = el.value.trim() === '' ? null : Number(el.value);
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-shelfgap]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          const [i, j, k, n] = el.dataset.shelfgap.split(':').map(Number),
            c = bayTiers[i][j].columns[k],
            slots = Array.isArray(c.shelfSlots)
              ? c.shelfSlots
              : Array.from({ length: +c.shelves || 0 }, (_, id) => ({ id, pos: null }));
          const T = Number(model.T),
            tiers = bayTiers[i],
            base = model.baseType === 'integrated' ? Number(model.baseHeight) : 0;
          const total =
            Number(model.H) -
            (model.hasTop ? T : 0) -
            base -
            (model.hasBottom ? T : 0) -
            (tiers.length - 1) * T;
          const specified = tiers.map((t) =>
            t.height === null || t.height === '' ? null : Number(t.height),
          );
          const h =
            specified[j] === null
              ? (total - specified.reduce((a, b) => a + (b || 0), 0)) /
                Math.max(1, specified.filter((v) => v === null).length)
              : specified[j];
          const sorted = slots
            .map((sl, z) => ({
              ...sl,
              pos:
                sl.pos === null || sl.pos === undefined
                  ? (h * (z + 1)) / (slots.length + 1)
                  : Number(sl.pos),
            }))
            .sort((a, b) => a.pos - b.pos);
          const st = (sl) => panelThickness(`shelf_b${i}t${j}c${k}_${sl.id}`, T);
          const gaps = [
            sorted[0].pos - st(sorted[0]) / 2,
            ...sorted.slice(1).map((v, z) => v.pos - sorted[z].pos - (st(v) + st(sorted[z])) / 2),
            h - sorted[sorted.length - 1].pos - st(sorted[sorted.length - 1]) / 2,
          ];
          const v = Number(el.value),
            delta = v - gaps[n],
            targets = gaps.map((_, z) => z).filter((z) => (n === gaps.length - 1 ? z < n : z > n));
          if (!Number.isFinite(v) || v < 1 || !targets.length) {
            alert('لا يمكن تعديل هذا الفراغ دون فراغ آخر للتعويض.');
            rebuild();
            return;
          }
          const next = [...gaps];
          next[n] = v;
          for (const z of targets) next[z] -= delta / targets.length;
          if (next.some((x) => x < 1)) {
            alert('التعديل يجعل أحد الفراغات أصغر من 1 مم.');
            rebuild();
            return;
          }
          const result = [];
          let cursor = 0;
          for (let z = 0; z < sorted.length; z++) {
            cursor += next[z] + st(sorted[z]) / 2;
            result.push({ id: sorted[z].id, pos: Number(cursor.toFixed(3)) });
            cursor += st(sorted[z]) / 2;
          }
          remember();
          c.shelfSlots = slots.map((sl) => result.find((x) => x.id === sl.id));
          c.shelfPositions = '';
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-shelfpos]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let [i, j, k, id] = el.dataset.shelfpos.split(':').map(Number),
            c = bayTiers[i][j].columns[k];
          remember();
          if (!Array.isArray(c.shelfSlots))
            c.shelfSlots = Array.from({ length: +c.shelves }, (_, n) => ({ id: n, pos: null }));
          let sl = c.shelfSlots.find((x) => x.id === id);
          if (sl) sl.pos = el.value.trim() === '' ? null : Number(el.value);
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-equal-shelves]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          let [i, j, k] = el.dataset.equalShelves.split(':').map(Number),
            c = bayTiers[i][j].columns[k];
          remember();
          c.shelfSlots = Array.from({ length: +c.shelves }, (_, n) => ({ id: n, pos: null }));
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-drawerheight]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let [i, j, k, n] = el.dataset.drawerheight.split(':').map(Number),
            c = bayTiers[i][j].columns[k];
          let vals = actualDrawerHeights(i, j, k),
            v = Number(el.value),
            target = n < vals.length - 1 ? n + 1 : n - 1;
          if (!Number.isFinite(v) || v < 1 || target < 0)
            return alert('ارتفاع غير صالح أو لا يوجد درج مجاور للتعويض');
          let next = [...vals],
            diff = v - next[n],
            targets =
              n < vals.length - 1
                ? vals.map((_, idx) => idx).filter((idx) => idx > n)
                : vals.map((_, idx) => idx).filter((idx) => idx < n);
          if (!targets.length) return alert('لا يوجد درج آخر لتعويض الفرق');
          const total = vals.reduce((a, b) => a + b, 0);
          next[n] = v;
          const each = diff / targets.length;
          for (const idx of targets) next[idx] -= each;
          if (targets.some((idx) => next[idx] < 1))
            return alert('لا يمكن توزيع الفرق؛ أحد ارتفاعات الأدراج سيصبح أقل من 1 مم.');
          const last = targets[targets.length - 1];
          next[last] =
            Math.round(
              (total - next.reduce((sum, x, idx) => (idx === last ? sum : sum + x), 0)) * 1000,
            ) / 1000;
          remember();
          c.heights = next.map((x) => Number(x.toFixed(3))).join(',');
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-equal-drawers]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          let [i, j, k] = el.dataset.equalDrawers.split(':').map(Number);
          remember();
          bayTiers[i][j].columns[k].heights = '';
          rebuild();
        }),
    );
  $('bayControls')
    .querySelectorAll('[data-cell]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let [i, j, k, key] = el.dataset.cell.split(':');
          remember();
          let c = bayTiers[+i][+j].columns[+k];
          if (['drawers', 'shelves', 'doorCount'].includes(key)) {
            c[key] = Number(el.value);
            if (key === 'shelves' && Array.isArray(c.shelfSlots)) {
              while (c.shelfSlots.length < c.shelves)
                c.shelfSlots.push({
                  id: Math.max(-1, ...c.shelfSlots.map((x) => x.id)) + 1,
                  pos: null,
                });
              c.shelfSlots.length = c.shelves;
            }
            if (key === 'drawers') c.heights = '';
          } else if (key === 'shelfDepth') c[key] = el.value.trim() === '' ? '' : Number(el.value);
          else if (key === 'hinge') {
            c.hinge = el.value;
            const prefix = `face_b${i}t${j}c${k}_`;
            for (const id of Object.keys(partConfig))
              if (id.startsWith(prefix)) delete partConfig[id].hinge;
          } else c[key] = el.value;
          rebuild();
        }),
    );
}
// Calculation engine: every panel is drawn and exported from the same physical geometry.

function panelThickness(...args) {
  return createCalculationContext(snapshot()).panelThickness(...args);
}
// Study desk construction: a genuine open knee bay, not a cabinet with a bottom panel.
// The top, supports, side pedestal, shelf and door are all real cutting-list panels.

function build() {
  const result = calculateDesign(snapshot());
  applyDesign(result.document);
  parts = result.parts;
  error = result.error;
}

function defaultSides(...args) {
  return createCalculationContext(snapshot()).defaultSides(...args);
}
function edgeSides(...args) {
  return createCalculationContext(snapshot()).edgeSides(...args);
}
function edge(...args) {
  return createCalculationContext(snapshot()).edge(...args);
}
function cutDims(...args) {
  return createCalculationContext(snapshot()).cutDims(...args);
}
function checkPanels() {
  createCalculationContext(snapshot()).validateParts(parts);
}
function runChecks() {
  let items = [];
  if (error) {
    $('cutChecks').className = 'warning-note';
    $('cutChecks').textContent = '✖ توقف الحساب: ' + error;
    return false;
  }
  try {
    checkPanels();
    for (const p of parts) {
      const ds = dims(p),
        cs = cutDims(p),
        e = edge(p);
      if (!approx(ds[0] - cs[0], e.l * model.E) || !approx(ds[1] - cs[1], e.w * model.E))
        throw Error('خطأ في معادلة الشريط: ' + p.name);
    }
    items.push('✓ الأبعاد الموجبة ومقاسات القص');
    items.push('✓ خصم الشريط من البعدين الصحيحين');
    items.push('✓ ربط القطعيات بأبعاد ألواح التصميم');
    if (model.baseType === 'integrated')
      items.push('✓ الجوانب تمتد إلى الأرض والقاعدة مرتفعة ' + model.baseHeight + ' مم');
    $('cutChecks').className = 'notice good';
    $('cutChecks').textContent =
      items.join('  |  ') +
      ' · ' +
      parts.length +
      ' قطعة. الفحص لا يغني عن مراجعة الوصلات والتخريم قبل التصنيع.';
    return true;
  } catch (e) {
    $('cutChecks').className = 'warning-note';
    $('cutChecks').textContent = '✖ ' + e.message;
    return false;
  }
}
let editingEdgeId = null,
  editingSides = null;
function edgeDialog(id) {
  const p = parts.find((p) => p.id === id);
  if (!p) return;
  editingEdgeId = id;
  editingSides = edgeSides(p);
  $('edgeTitle').textContent = 'شريط الحرف — ' + p.name;
  $('edgeModal').hidden = false;
  $('edgeModal').style.display = 'flex';
  drawEdgeDialog();
}
function drawEdgeDialog() {
  const p = parts.find((p) => p.id === editingEdgeId);
  if (!p) return;
  for (let btn of $('edgeModal').querySelectorAll('[data-side]')) {
    btn.classList.toggle('on', !!editingSides[btn.dataset.side]);
    btn.setAttribute('aria-pressed', !!editingSides[btn.dataset.side]);
  }
  let [L, W] = dims(p),
    role = p.meta.role;
  let labels =
    role === 'side' || role === 'divider'
      ? { top: 'أعلى', bottom: 'أسفل', left: 'أمام', right: 'خلف' }
      : role === 'bottom' || role === 'top' || role === 'shelf' || role === 'rail'
        ? { top: 'شمال الوحدة', bottom: 'يمين الوحدة', left: 'أمام', right: 'خلف' }
        : role === 'plinth'
          ? { top: 'شمال', bottom: 'يمين', left: 'أسفل', right: 'أعلى' }
          : { top: 'أعلى', bottom: 'أسفل', left: 'شمال', right: 'يمين' };
  for (let btn of $('edgeModal').querySelectorAll('[data-side]'))
    btn.textContent = labels[btn.dataset.side];
  const wood = $('edgeWood');
  let ratio = Math.max(0.25, Math.min(3, W / L));
  wood.style.width = (ratio > 1 ? 100 : Math.max(28, ratio * 100)) + '%';
  wood.style.height = (ratio < 1 ? 100 : Math.max(30, 100 / ratio)) + '%';
  wood.style.margin = 'auto';
  wood.style.borderRadius = '3px';
  let l = Number(editingSides.top) + Number(editingSides.bottom),
    w = Number(editingSides.left) + Number(editingSides.right);
  $('edgeWood').textContent = round(L) + ' × ' + round(W) + ' مم';
  $('edgeResults').innerHTML =
    `المقاس النهائي: <b>${round(L)} × ${round(W)}</b> مم · الشريط: <b>${l + w}</b> حواف · القص: <b>${round(L - l * model.E)} × ${round(W - w * model.E)}</b> مم`;
}
$('edgeModal')
  .querySelectorAll('[data-side]')
  .forEach(
    (btn) =>
      (btn.onclick = () => {
        editingSides[btn.dataset.side] = !editingSides[btn.dataset.side];
        drawEdgeDialog();
      }),
  );
function closeEdgeDialog() {
  $('edgeModal').hidden = true;
  $('edgeModal').style.display = 'none';
}
$('edgeClose').onclick = closeEdgeDialog;
$('edgeDone').onclick = () => {
  remember();
  overrides[editingEdgeId] = { sides: { ...editingSides } };
  closeEdgeDialog();
  rebuild();
};
$('edgeReset').onclick = () => {
  remember();
  delete overrides[editingEdgeId];
  closeEdgeDialog();
  rebuild();
};

function currentUnitCode() {
  return currentProjectId && currentProjectUnitId ? currentProjectUnitId : 'U00';
}
function fullPartCode(p, projectCode = 'P000', unitCode = currentUnitCode()) {
  return projectCode + '-' + unitCode + '-' + partShortCode(p);
}
function material(...args) {
  return createCalculationContext(snapshot()).material(...args);
}
function grain(...args) {
  return createCalculationContext(snapshot()).grain(...args);
}
function renderCuts() {
  $('cutRows').innerHTML = parts
    .map((p) => {
      const [L, W, T] = dims(p),
        c = cutDims(p),
        e = edge(p),
        s = edgeSides(p);
      const sides =
        ['top', 'bottom', 'left', 'right']
          .filter((k) => s[k])
          .map((k) => ({ top: 'أعلى', bottom: 'أسفل', left: 'يسار', right: 'يمين' })[k])
          .join('، ') || 'بدون';
      return `<tr data-id="${escapeHtml(p.id)}"><td><input type="checkbox" data-cut="${escapeHtml(p.id)}" ${cutExcluded.has(p.id) ? '' : 'checked'} title="مطلوب قص القطعة" style="width:16px;height:16px"></td><td><b style="font-family:monospace;direction:ltr;display:inline-block">${escapeHtml(currentUnitCode() + '-' + partShortCode(p))}</b></td><td><button class="cut-link" data-open-edge="${escapeHtml(p.id)}">${escapeHtml(p.name)} ✎</button></td><td>1</td><td>${round(L)}</td><td>${round(W)}</td><td>${round(T)}</td><td>${e.l}</td><td>${e.w}</td><td>${sides}</td><td>${escapeHtml(material(p))}</td><td>${grain(p) === 'L' ? 'طولي' : grain(p) === 'W' ? 'عرضي' : 'غير مهم'}</td><td><strong>${c[0]}</strong></td><td><strong>${c[1]}</strong></td></tr>`;
    })
    .join('');
  $('cutRows')
    .querySelectorAll('[data-cut]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          remember();
          if (el.checked) cutExcluded.delete(el.dataset.cut);
          else cutExcluded.add(el.dataset.cut);
          updateCutSummary();
        }),
    );
  updateCutSummary();
  $('cutRows')
    .querySelectorAll('[data-open-edge]')
    .forEach((el) => (el.onclick = () => edgeDialog(el.dataset.openEdge)));
  $('csvBtn').disabled = !!error || !parts.length;
}
function updateCutSummary() {
  let n = parts.filter((p) => !cutExcluded.has(p.id)).length;
  let el = $('cutSummary');
  if (el) el.textContent = `مطلوب قص ${n} قطعة من إجمالي ${parts.length} قطعة في التصميم`;
}
function changeCut(id, dim, value) {
  alert(
    'لتجنب تعارض القطعيات: عدّل الأبعاد من لوحة التصميم أو خصائص القطعة، والجدول يعاد حسابه تلقائياً.',
  );
}

function rebuild() {
  build();
  let full = model.assembly === 'sides',
    t = model.T,
    baseY = model.baseType === 'integrated' ? model.baseHeight : 0;
  $('assemblyNote').innerHTML = isStudyDesk()
    ? 'المكتب: سطح كامل وجوانب حاملة، ومساحة الجلوس مفتوحة.'
    : model.frameAssembly
      ? 'تركيب مستقل للرأس والقاعدة؛ المقاسات الفعلية موضحة في الرسم وبيان القطعيات.'
      : full
        ? `الجوانب كاملة: طول كل جنب <b>${round(model.H)}</b> مم، عرض القاعدة/الرأس بين الجانبين <b>${round(model.W - (model.hasLeft ? t : 0) - (model.hasRight ? t : 0))}</b> مم${baseY ? `، القاعدة على ارتفاع <b>${round(baseY)}</b> مم` : ''}.`
        : `الرأس والقاعدة كاملان: طول الجنب <b>${round(model.H - (model.hasTop ? t : 0) - (model.hasBottom ? t : 0))}</b> مم، عرض الرأس/القاعدة <b>${round(model.W)}</b> مم.`;
  $('validation').textContent = error;
  renderBayControls();
  if (selectedId && !parts.some((x) => x.id === selectedId)) selectedId = null;
  openedIds = new Set([...openedIds].filter((id) => parts.some((p) => p.id === id)));
  renderCuts();
  renderParts();
  renderSelected();
  refreshOpenButton();
  render2d();
  render3d();
  runChecks();
  $('partCount').textContent = parts.length + ' قطعة';
  $('faceInfo').textContent = isStudyDesk()
    ? 'مكتب · ' + deskSides().length + ' وحدة جانبية'
    : model.bays + ' فتحة';
  $('totalDims').textContent = `${model.W} × ${model.H} × ${model.D} mm`;
  $('saveBtn').disabled = !!error;
  $('addToLibrary').disabled = !!error;
  if ($('saveProjectUnitBtn')) $('saveProjectUnitBtn').disabled = !!error;
}
function renderParts() {
  $('partsList').innerHTML = parts
    .map(
      (p) =>
        `<div class="part ${p.id === selectedId ? 'selected' : ''}" data-pid="${escapeHtml(p.id)}"><span class="name"><b>${escapeHtml(partShortCode(p))}</b> · ${p.name}</span><small>${dims(p).map(round).join(' × ')}</small><button data-toggle="${escapeHtml(p.id)}">${hiddenIds.has(p.id) ? 'إظهار' : 'إخفاء'}</button></div>`,
    )
    .join('');
  $('partsList')
    .querySelectorAll('[data-pid]')
    .forEach(
      (el) =>
        (el.onclick = () => {
          selectPart(el.dataset.pid);
        }),
    );
  $('partsList')
    .querySelectorAll('[data-toggle]')
    .forEach(
      (el) =>
        (el.onclick = (e) => {
          e.stopPropagation();
          hiddenIds.has(el.dataset.toggle)
            ? hiddenIds.delete(el.dataset.toggle)
            : hiddenIds.add(el.dataset.toggle);
          renderParts();
          render3d();
        }),
    );
}
function renderSelected() {
  const p = parts.find((x) => x.id === selectedId);
  $('selectedInfo').textContent = p
    ? `${currentUnitCode()}-${partShortCode(p)} · ${p.name} — ${dims(p).map(round).join(' × ')} مم${p.kind === 'face' && p.meta.drawer === undefined ? ' · مفصلات ' + (p.meta.hinge === 'right' ? 'يمين' : 'شمال') : ''}`
    : 'اضغط على لوح في 2D أو 3D أو من قائمة الأجزاء';
  if (!p) {
    $('selectedEditor').innerHTML = '';
    return;
  }
  const canThick = p.kind === 'face' || (p.kind === 'shelf' && !p.meta.structural),
    cfg = partConfig[p.id] || {};
  $('selectedEditor').innerHTML =
    `<div class="field"><label>اسم القطعة</label><input value="${escapeHtml(p.name)}" readonly></div>
 <div class="field"><label>خامة القطعة</label><select id="partMaterial"><option value="كونتر ملزوق" ${material(p) === 'كونتر ملزوق' ? 'selected' : ''}>كونتر ملزوق</option><option value="MDF مغلف" ${material(p) === 'MDF مغلف' ? 'selected' : ''}>MDF مغلف</option><option value="HDF / خشب ظهر" ${material(p) === 'HDF / خشب ظهر' ? 'selected' : ''}>HDF / خشب ظهر</option><option value="ميلامين" ${material(p) === 'ميلامين' ? 'selected' : ''}>ميلامين</option></select></div>
 <div class="field"><label>اتجاه العروق</label><select id="partGrain"><option value="L" ${grain(p) === 'L' ? 'selected' : ''}>باتجاه الطول</option><option value="W" ${grain(p) === 'W' ? 'selected' : ''}>باتجاه العرض</option><option value="free" ${grain(p) === 'free' ? 'selected' : ''}>غير مهم — يسمح بالتدوير</option></select></div>
 ${p.kind === 'face' && p.meta.drawer === undefined ? `<div class="field"><label>اتجاه مفصلات هذه الضلفة (من أمام الوحدة)</label><select id="selectedHinge"><option value="right" ${p.meta.hinge === 'right' ? 'selected' : ''}>يمين</option><option value="left" ${p.meta.hinge === 'left' ? 'selected' : ''}>شمال</option></select></div>` : ''}
 ${canThick ? `<div class="field"><label>سمك هذه القطعة وحدها (مم)</label><input type="number" min="6" max="35" id="partThickness" value="${round(dims(p)[2])}"><small>للأرفف والواجهات فقط؛ تغيير سماكة الجسم يتم من إعداداته العامة.</small></div>` : '<p class="muted">سمك القطعة إنشائي مرتبط بتجميع الجسم؛ عدّله من إعدادات سمك الجسم أو الدرج.</p>'}
 ${p.kind === 'shelf' ? (isStudyDesk() ? '<p class="muted">موضع الرف وعدد الأرفف يتغيران من قسم «مكاتب المذاكرة — التكوين والقطعيات».</p>' : `<div class="field"><label>موضع الرف من أرضية الخلية (مم)</label><input id="selectedShelfPos" type="number" step="1" value="${round(p.y - (p.meta.baseY || 0) + p.h / 2)}" disabled></div><button id="deleteSelected" style="background:#fff0ed;color:#9e2929">حذف الرف من التصميم</button>`) : ''}<div class="row"><button id="editSelectedEdge" class="primary">تحديد شريط الحرف</button><button id="toggleSelected">${hiddenIds.has(p.id) ? 'إظهار القطعة' : 'إخفاء القطعة'}</button></div>`;
  if ($('selectedHinge'))
    $('selectedHinge').onchange = () => {
      remember();
      const v = $('selectedHinge').value;
      (partConfig[p.id] ??= {}).hinge = v;
      const match = p.id.match(/^face_b(\d+)t(\d+)c(\d+)_(\d+)$/);
      if (match) {
        const c = bayTiers[+match[1]]?.[+match[2]]?.columns[+match[3]];
        if (c && (+c.doorCount || 1) === 1) c.hinge = v;
      }
      rebuild();
    };
  $('partMaterial').onchange = () => {
    remember();
    (partConfig[p.id] ??= {}).material = $('partMaterial').value;
    rebuild();
  };
  $('partGrain').onchange = () => {
    remember();
    (partConfig[p.id] ??= {}).grain = $('partGrain').value;
    rebuild();
  };
  if (canThick)
    $('partThickness').onchange = () => {
      let value = Number($('partThickness').value);
      if (value < 6 || value > 35 || !Number.isFinite(value)) {
        alert('السمك يجب أن يكون بين 6 و35 مم.');
        renderSelected();
        return;
      }
      remember();
      (partConfig[p.id] ??= {}).thickness = value;
      rebuild();
    };
  if ($('deleteSelected'))
    $('deleteSelected').onclick = () => {
      let c = bayTiers[p.meta.bay]?.[p.meta.tier]?.columns[p.meta.cell];
      if (!c) return;
      if (!confirm('حذف الرف المحدد نهائياً من التصميم والقطعيات؟ باقي الأرفف لن تتحرك.')) return;
      remember();
      if (!Array.isArray(c.shelfSlots))
        c.shelfSlots = Array.from({ length: c.shelves }, (_, n) => ({ id: n, pos: null }));
      let index = c.shelfSlots.findIndex((x) => x.id === p.meta.slotId);
      if (index >= 0) {
        let sl = c.shelfSlots[index];
        if (sl.pos === null) {
          let ys = parts.filter(
            (x) =>
              x.kind === 'shelf' &&
              x.meta.bay === p.meta.bay &&
              x.meta.tier === p.meta.tier &&
              x.meta.cell === p.meta.cell,
          );
          for (let sp of ys) {
            let slot = c.shelfSlots.find((x) => x.id === sp.meta.slotId);
            if (slot && slot.pos === null)
              slot.pos = round(sp.y - (ys[0].meta.baseY || 0) + sp.h / 2);
          }
        }
        c.shelfSlots.splice(index, 1);
        c.shelves = c.shelfSlots.length;
        selectedId = null;
        rebuild();
      }
    };
  $('editSelectedEdge').onclick = () => edgeDialog(p.id);
  $('toggleSelected').onclick = () => {
    hiddenIds.has(p.id) ? hiddenIds.delete(p.id) : hiddenIds.add(p.id);
    renderParts();
    renderSelected();
    render3d();
  };
}

function render2d() {
  if (cabinetRenderer) cabinetRenderer.render2d();
}
function selectedMoving() {
  return parts.find((p) => p.id === selectedId && p.kind === 'face');
}
function refreshOpenButton() {
  let p = selectedMoving(),
    b = $('openSelected');
  b.disabled = !p;
  b.textContent = p
    ? openedIds.has(p.id)
      ? 'غلق ' + (p.meta.drawer !== undefined ? 'الدرج' : 'الضلفة')
      : 'فتح ' + (p.meta.drawer !== undefined ? 'الدرج' : 'الضلفة')
    : 'اختر ضلفة أو درج للفتح';
}
$('openSelected').onclick = () => {
  let p = selectedMoving();
  if (!p) return;
  openedIds.has(p.id) ? openedIds.delete(p.id) : openedIds.add(p.id);
  refreshOpenButton();
  render3d();
};
$('toggleAccessories').onclick = () => {
  showAccessories = !showAccessories;
  $('toggleAccessories').textContent = showAccessories ? 'إخفاء الإكسسوارات' : 'إظهار الإكسسوارات';
  $('toggleAccessories').classList.toggle('active', showAccessories);
  render3d();
};
function selectPart(id) {
  selectedId = id;
  refreshOpenButton();
  renderParts();
  renderSelected();
  render2d();
  render3d();
}
const canvas = $('scene');
let projected = [];
cabinetRenderer = createCabinetRenderer({
  canvas,
  element: $,
  selectPart,
  state: () => ({
    partConfig,
    model,
    parts,
    selectedId,
    hideFaces,
    template,
    rotation,
    error,
    showAccessories,
    openedIds,
    hiddenIds,
    hideBack,
    exploded,
    dimensions,
    ghostBody,
  }),
});

function render3d() {
  if (cabinetRenderer) projected = cabinetRenderer.render3d();
}

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, yaw: rotation.yaw, pitch: rotation.pitch, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  let dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
  rotation.yaw = drag.yaw - dx * 0.008;
  rotation.pitch = Math.max(-1.35, Math.min(1.35, drag.pitch + dy * 0.008));
  render3d();
});
canvas.addEventListener('pointerup', (e) => {
  if (drag && !drag.moved) {
    let r = canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    for (let i = projected.length - 1; i >= 0; i--)
      if (hit(x, y, projected[i].points)) {
        selectPart(projected[i].p.id);
        break;
      }
  }
  drag = null;
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    rotation.zoom = Math.max(0.35, Math.min(3, rotation.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
    render3d();
  },
  { passive: false },
);
window.addEventListener('resize', render3d);
$('frontView').onclick = () => {
  rotation = { yaw: 0, pitch: 0, zoom: 1 };
  render3d();
};
$('isoView').onclick = () => {
  rotation = { yaw: -0.48, pitch: 0.23, zoom: 1 };
  render3d();
};
$('backView').onclick = () => {
  rotation = { yaw: Math.PI, pitch: 0, zoom: 1 };
  render3d();
};
$('ghostBody').onclick = () => {
  ghostBody = !ghostBody;
  $('ghostBody').classList.toggle('active', ghostBody);
  $('ghostBody').textContent = ghostBody ? '◫ إظهار الجسم عادي' : '◫ شفافية الجسم';
  render3d();
};
$('hideFront').onclick = () => {
  hideFaces = !hideFaces;
  $('hideFront').classList.toggle('active', hideFaces);
  render3d();
};
$('hideBack').onclick = () => {
  hideBack = !hideBack;
  $('hideBack').classList.toggle('active', hideBack);
  render3d();
};
$('explode').onclick = () => {
  exploded = !exploded;
  $('explode').classList.toggle('active', exploded);
  render3d();
};
$('showDims').onclick = () => {
  dimensions = !dimensions;
  $('showDims').classList.toggle('active', dimensions);
  render3d();
};
$('allVisible').onclick = () => {
  hiddenIds.clear();
  hideFaces = false;
  hideBack = false;
  renderParts();
  render3d();
};
$('hideAllFaces').onclick = () => {
  hideFaces = !hideFaces;
  render3d();
};
function savedItems() {
  return repository.readCollection(storageKeys.units);
}
function writeSaved(a) {
  repository.writeCollection(storageKeys.units, a);
}
function openSaveModal() {
  let modal = $('saveModal');
  $('saveName').value = savedName || tmpl(template)[2] + ' ' + model.W + 'mm';
  $('saveMessage').textContent = '';
  $('saveToLibrary').checked = false;
  $('saveAsCopy').checked = false;
  modal.hidden = false;
  modal.style.display = 'flex';
  $('saveName').focus();
  $('saveName').select();
}
function closeSaveModal() {
  $('saveModal').hidden = true;
  $('saveModal').style.display = 'none';
}
$('cancelSave').onclick = closeSaveModal;
$('saveModal').addEventListener('click', (e) => {
  if (e.target === $('saveModal')) closeSaveModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('saveModal').hidden) closeSaveModal();
});
$('saveForm').addEventListener('submit', (e) => {
  e.preventDefault();
  let name = $('saveName').value.trim();
  if (!name) return;
  let items = savedItems(),
    id =
      (!$('saveAsCopy').checked && savedId) ||
      'u' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    entry = {
      id,
      name,
      date: new Date().toISOString(),
      data: snapshot(),
      thumbnail: captureThumbnail(snapshot(), 'cabinet'),
    };
  let ix = items.findIndex((x) => x.id === id);
  if (ix >= 0) items[ix] = entry;
  else items.unshift(entry);
  try {
    writeSaved(items);
    let verify = savedItems().some((x) => x.id === id && x.name === name);
    if (!verify) throw Error('Storage unavailable');
    if ($('saveToLibrary').checked) {
      const list = customLibrary(),
        key = 'saved-' + id,
        item = {
          id: key,
          name,
          category,
          created: new Date().toISOString(),
          data: entry.data,
          thumbnail: entry.thumbnail,
        };
      const i = list.findIndex((x) => x.id === key);
      if (i >= 0) list[i] = item;
      else list.unshift(item);
      writeLibrary(list);
    }
    savedId = id;
    savedName = name;
    sync();
    closeSaveModal();
    renderSaved();
    $('designName').textContent = '✓ ' + name;
    download(
      'furniture-' + name.replace(/[\\/:*?"<>|]/g, '-') + '.json',
      JSON.stringify(
        {
          version: unitBackupVersion([entry]),
          items: [entry],
        },
        null,
        2,
      ),
      'application/json',
    );
    alert(
      'تم حفظ الوحدة محلياً باسم: ' +
        name +
        '، ونزلت نسخة احتياطية JSON تلقائياً. لو فتحت نسخة HTML مختلفة أو متصفح مختلف، استورد ملف JSON من صفحة الوحدات المحفوظة.',
    );
  } catch (err) {
    $('saveMessage').textContent =
      'المتصفح منع الحفظ المحلي. استخدم تصدير التصميم JSON كنسخة احتياطية.';
    $('saveMessage').style.color = '#b42318';
  }
});
$('saveBtn').onclick = () => {
  if (error) {
    alert('لا يمكن حفظ التصميم قبل تصحيح أخطاء القطعيات.');
    return;
  }
  openSaveModal();
};
$('duplicateBtn').onclick = () => {
  const originalName = savedName;
  detachDocument();
  savedName = 'نسخة من ' + (originalName || tmpl(template)[2]);
  sync();
  rebuild();
  alert('تم إنشاء نسخة مستقلة من التصميم الحالي. اضغط حفظ الوحدة لتسميتها وحفظها.');
};
function renderSaved() {
  let items = savedItems();
  $('savedItems').innerHTML = items.length
    ? items
        .map(
          (x) =>
            `<div class="saved-item">${thumbnailMarkup(x.thumbnail)}<h3>${escapeHtml(x.name)}</h3><p class="muted">${escapeHtml(tmpl(x.data.template)[2])} · ${escapeHtml(String(x.data.model.W))} × ${escapeHtml(String(x.data.model.H))} mm</p><div class="row"><button data-open="${escapeHtml(x.id)}" class="primary">فتح</button><button data-del="${escapeHtml(x.id)}">حذف</button></div></div>`,
        )
        .join('')
    : '<p class="muted">لا توجد وحدات محفوظة في مساحة التخزين الخاصة بهذه الصفحة. لو حفظت من نسخة HTML مختلفة، اضغط «استيراد JSON» واختر الملف الذي نزل وقت الحفظ.</p>';
  if (!items.length && freeSaved().length) $('savedItems').innerHTML = '';
  $('savedItems').insertAdjacentHTML(
    'beforeend',
    freeSaved()
      .map(
        (f) =>
          `<div class="saved-item">${thumbnailMarkup(f.thumbnail)}<div class="chip">تصميم حر محفوظ</div><h3>${escapeHtml(f.name)}</h3><button class="primary" data-saved-free="${escapeHtml(f.id)}">فتح واستكمال التعديل</button></div>`,
      )
      .join(''),
  );
  $('savedItems')
    .querySelectorAll('[data-saved-free]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          try {
            freeStudio.openSaved(freeSaved().find((f) => f.id === b.dataset.savedFree));
          } catch (e) {
            alert(e.message);
          }
        }),
    );
  $('savedItems')
    .querySelectorAll('[data-open]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          let x = savedItems().find((a) => a.id === b.dataset.open);
          if (!x) return;
          try {
            freeStudio.openTemplate(x.data, x.name);
          } catch (e) {
            alert('تعذر فتح الوحدة: ' + e.message);
          }
        }),
    );
  $('savedItems')
    .querySelectorAll('[data-del]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (confirm('حذف الوحدة المحفوظة؟')) {
            writeSaved(savedItems().filter((x) => x.id !== b.dataset.del));
            renderSaved();
          }
        }),
    );
}
const libraryKey = 'furnitureStudioCustomLibraryV1';
function customLibrary() {
  return repository.readCollection(storageKeys.library);
}
function writeLibrary(a) {
  repository.writeCollection(storageKeys.library, a);
}
function libraryThumb(id, custom) {
  const t = custom ? null : tmpl(id);
  if (!t)
    return `<div class="unit-thumb"><svg viewBox="0 0 180 125"><rect x="30" y="12" width="120" height="100" fill="#e8dcc9" stroke="#76664f"/><text x="90" y="65" text-anchor="middle" font-size="12" fill="#5d4d38">قالب محفوظ</text></svg></div>`;
  if (id.startsWith('studyDesk')) {
    const both = [
        'studyDeskWide',
        'studyDeskDrawBoth',
        'studyDeskDrawDoor',
        'studyDeskDrawShelf',
        'studyDeskDoorBoth',
      ].includes(id),
      simple = id === 'studyDeskSimple';
    const type = (side) => {
      if (id === 'studyDeskDrawBoth') return 'drawer';
      if (id === 'studyDeskDrawDoor') return side === 'left' ? 'drawer' : 'door';
      if (id === 'studyDeskDrawShelf') return side === 'left' ? 'drawer' : 'open';
      if (id === 'studyDeskDoorBoth') return 'door';
      if (id === 'studyDeskDrawOne') return 'drawer';
      if (id === 'studyDeskDoor') return 'door';
      return 'open';
    };
    let art =
      '<rect x="14" y="16" width="152" height="10" fill="#bd9566" stroke="#86633e"/><rect x="14" y="26" width="8" height="91" fill="#bd9566" stroke="#86633e"/><rect x="158" y="26" width="8" height="91" fill="#bd9566" stroke="#86633e"/>';
    const ped = (side) => {
      let x = side === 'left' ? 22 : 131,
        mode = type(side);
      art += `<rect x="${side === 'left' ? 51 : 124}" y="26" width="7" height="91" fill="#bd9566" stroke="#86633e"/>`;
      if (mode === 'door')
        art += `<rect x="${x}" y="30" width="27" height="85" fill="#d3b58a" stroke="#86633e"/>`;
      if (mode === 'drawer')
        for (let j = 0; j < 3; j++)
          art += `<rect x="${x}" y="${30 + j * 28}" width="27" height="25" fill="#d3b58a" stroke="#86633e"/>`;
      if (mode === 'open')
        art += `<path d="M${x} 58h27 M${x} 87h27" stroke="#86633e" stroke-width="3"/>`;
    };
    if (!simple) ped('left');
    if (both) ped('right');
    return `<div class="unit-thumb" aria-hidden="true"><svg viewBox="0 0 180 125">${art}</svg></div>`;
  }
  const count = Math.max(1, t[6]),
    mode = t[8],
    shelves = t[7],
    drawer = mode.startsWith('drawer'),
    open = mode === 'open';
  let art = `<rect x="14" y="8" width="152" height="108" rx="2" fill="#dfcba9" stroke="#76654d" stroke-width="3"/>`;
  const w = 148 / count;
  for (let i = 0; i < count; i++) {
    const x = 16 + i * w;
    art += `<rect x="${x + 1}" y="10" width="${w - 2}" height="104" fill="${open ? '#f6f0e5' : '#d3b58a'}" stroke="#826d51"/>`;
    if (drawer) {
      let n = Number(mode.slice(6)) || 3;
      for (let j = 1; j < n; j++)
        art += `<path d="M${x + 2} ${10 + (j * 104) / n}h${w - 4}" stroke="#866a48" stroke-width="2"/>`;
      for (let j = 0; j < n; j++)
        art += `<path d="M${x + w / 2 - 6} ${10 + ((j + 0.5) * 104) / n}h12" stroke="#7e6041" stroke-width="2"/>`;
    } else if (open) {
      for (let j = 1; j <= shelves; j++)
        art += `<path d="M${x + 2} ${10 + (j * 104) / (shelves + 1)}h${w - 4}" stroke="#826d51" stroke-width="3"/>`;
    } else {
      art += `<circle cx="${x + (i % 2 === 0 ? w - 8 : 8)}" cy="65" r="2" fill="#745b3b"/>`;
    }
  }
  return `<div class="unit-thumb" aria-hidden="true"><svg viewBox="0 0 180 125" preserveAspectRatio="xMidYMid meet">${art}</svg></div>`;
}
function libraryCard(name, subtitle, category, id, custom, thumbnail) {
  return `<div class="saved-item">${thumbnail ? thumbnailMarkup(thumbnail) : libraryThumb(id, custom)}<div class="chip">${escapeHtml(category)}</div><h3 style="margin-top:10px">${escapeHtml(name)}</h3><p class="muted">${escapeHtml(subtitle)}</p><div class="row"><button class="primary" data-use-template="${escapeHtml(id)}" data-custom="${custom ? '1' : '0'}">استخدام في تصميم جديد</button>${custom ? `<button data-copy-template="${escapeHtml(id)}">نسخ</button><button data-rename-template="${escapeHtml(id)}">تسمية</button><button data-delete-template="${escapeHtml(id)}">حذف القالب</button>` : ''}</div></div>`;
}
function renderLibrary() {
  let filter = $('libraryCategory').value,
    search = $('librarySearch').value.trim().toLowerCase(),
    html = '';
  if (filter !== 'custom' && filter !== 'free')
    for (let t of templates) {
      if (filter !== 'all' && t[0] !== filter) continue;
      if (search && !t[2].toLowerCase().includes(search)) continue;
      html += libraryCard(
        t[2],
        `${createCatalogTemplate(t[1], readKitchen(repository)).model.W} × ${createCatalogTemplate(t[1], readKitchen(repository)).model.H} × ${createCatalogTemplate(t[1], readKitchen(repository)).model.D} مم${['sink', 'oven', 'corner'].includes(t[1]) ? ' · قالب مبدئي، لا يشمل فتحات الأجهزة أو هندسة الركنة' : t[1].startsWith('studyDesk') ? ' · مكتب بمساحة جلوس مفتوحة وإعدادات تصميم مستقلة' : ''}`,
        cats[t[0]],
        t[1],
        false,
      );
    }
  for (let item of customLibrary()) {
    if (filter === 'free') continue;
    if (filter !== 'all' && filter !== 'custom' && item.category !== filter) continue;
    if (search && !item.name.toLowerCase().includes(search)) continue;
    html += libraryCard(
      item.name,
      `${item.data.model.W} × ${item.data.model.H} × ${item.data.model.D} مم`,
      (cats[item.category] || 'قوالبي الخاصة') + ' · قالب مخصص',
      item.id,
      true,
      item.thumbnail,
    );
  }
  for (let f of freeSaved().filter(
    (f) =>
      f.inLibrary !== false &&
      (filter === 'all' || filter === 'free' || (f.category || 'custom') === filter),
  )) {
    if (search && !f.name.toLowerCase().includes(search)) continue;
    html += `<div class="saved-item">${thumbnailMarkup(f.thumbnail)}<div class="chip">${escapeHtml(cats[f.category] || 'وحدات خاصة')} · تصميماتي</div><h3 style="margin-top:12px">${escapeHtml(f.name)}</h3><p class="muted">${f.state.W} × ${f.state.H} × ${f.state.D} مم · ${f.state.panels.length} قطع</p><div class="row"><button class="primary" data-free-open="${escapeHtml(f.id)}">فتح في المصمم الموحّد</button><button data-free-copy="${escapeHtml(f.id)}">استخدام نسخة جديدة</button><button data-free-delete="${escapeHtml(f.id)}">حذف</button></div></div>`;
  }
  $('libraryItems').innerHTML = html || '<p class="muted">لا توجد قوالب في هذا التصنيف بعد.</p>';
  $('libraryItems')
    .querySelectorAll('[data-free-open]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          let f = freeSaved().find((x) => x.id === b.dataset.freeOpen);
          if (!f) return;
          try {
            freeStudio.openSaved(f);
          } catch (error) {
            alert('تعذر فتح التصميم: ' + error.message);
          }
        }),
    );
  $('libraryItems')
    .querySelectorAll('[data-free-copy]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          try {
            freeStudio.openSaved({
              ...freeSaved().find((f) => f.id === b.dataset.freeCopy),
              id: null,
            });
          } catch (e) {
            alert(e.message);
          }
        }),
    );
  $('libraryItems')
    .querySelectorAll('[data-free-delete]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (!confirm('حذف التصميم الحر من المكتبة؟')) return;
          repository.writeJson(
            storageKeys.free,
            freeSaved().filter((x) => x.id !== b.dataset.freeDelete),
          );
          renderLibrary();
        }),
    );
  $('libraryItems')
    .querySelectorAll('[data-use-template]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (b.dataset.custom === '1') {
            let item = customLibrary().find((x) => x.id === b.dataset.useTemplate);
            if (!item) return;
            try {
              freeStudio.openTemplate(item.data, item.name);
            } catch (e) {
              return alert('تعذر فتح القالب: ' + e.message);
            }
          } else {
            const id = b.dataset.useTemplate;
            freeStudio.openTemplate(
              createCatalogTemplate(id, readKitchen(repository)),
              tmpl(id)[2],
              null,
              true,
            );
          }
        }),
    );
  $('libraryItems')
    .querySelectorAll('[data-delete-template]')
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (confirm('حذف القالب من المكتبة؟ التصميمات المحفوظة لن تتأثر.')) {
            writeLibrary(customLibrary().filter((x) => x.id !== b.dataset.deleteTemplate));
            renderLibrary();
          }
        }),
    );
}
$('libraryItems')
  .querySelectorAll('[data-copy-template]')
  .forEach(
    (b) =>
      (b.onclick = () => {
        let item = customLibrary().find((x) => x.id === b.dataset.copyTemplate);
        if (!item) return;
        let list = customLibrary();
        list.unshift({ ...clone(item), id: 'tpl' + Date.now(), name: 'نسخة من ' + item.name });
        writeLibrary(list);
        renderLibrary();
      }),
  );
$('libraryItems')
  .querySelectorAll('[data-rename-template]')
  .forEach(
    (b) =>
      (b.onclick = () => {
        let list = customLibrary(),
          item = list.find((x) => x.id === b.dataset.renameTemplate);
        if (!item) return;
        let name = prompt('اسم القالب:', item.name);
        if (!name?.trim()) return;
        item.name = name.trim();
        writeLibrary(list);
        renderLibrary();
      }),
  );
$('libraryCategory').onchange = renderLibrary;
$('librarySearch').oninput = renderLibrary;
$('addToLibrary').onclick = () => {
  if (error) {
    alert('راجع أخطاء أبعاد الوحدة قبل إضافتها للمكتبة.');
    return;
  }
  let name = prompt('اسم القالب الجديد في المكتبة:', savedName || tmpl(template)[2]);
  if (!name || !name.trim()) return;
  let list = customLibrary(),
    item = {
      id: 'tpl' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: name.trim(),
      category,
      created: new Date().toISOString(),
      data: snapshot(),
      thumbnail: captureThumbnail(snapshot(), 'cabinet'),
    };
  list.unshift(item);
  try {
    writeLibrary(list);
    if (!customLibrary().some((x) => x.id === item.id)) throw Error();
    download(
      'furniture-template-' + item.id + '.json',
      JSON.stringify(
        {
          libraryVersion: hasFrameAssembly(item.data)
            ? 12
            : hasRefinements(item.data)
              ? 11
              : hasDesignOptions(item.data)
                ? 10
                : hasDrawerGroove(item.data)
                  ? 9
                  : hasKitchenFeatures(item.data)
                    ? 7
                    : item.data.model.materialSet?.version === 2
                      ? 5
                      : item.data.model.materialSet
                        ? 3
                        : 1,
          templates: [item],
        },
        null,
        2,
      ),
      'application/json',
    );
    alert('تمت إضافة القالب للمكتبة. تقدر تلاقيه من الصفحة الرئيسية، وتم تنزيل نسخة احتياطية له.');
  } catch {
    alert('تعذر حفظ القالب في المتصفح.');
  }
};
$('exportLibrary').onclick = () =>
  download(
    'furniture-custom-library.json',
    JSON.stringify(
      {
        libraryVersion: hasFrameAssembly([customLibrary(), freeSaved()])
          ? 12
          : hasRefinements([customLibrary(), freeSaved()])
            ? 11
            : hasDesignOptions([customLibrary(), freeSaved()])
              ? 10
              : hasDrawerGroove([customLibrary(), freeSaved()])
                ? 9
                : freeSaved().some((f) => hasDesignerFeatures(f.state))
                  ? 8
                  : customLibrary().some((t) => hasKitchenFeatures(t.data)) ||
                      freeSaved().some((f) =>
                        hasKitchenFeatures({ documentType: 'free', state: f.state }),
                      )
                    ? 7
                    : freeSaved().some((f) =>
                          f.state?.layout?.cells?.some((c) => c.mode === 'sliding'),
                        )
                      ? 6
                      : 5,
        templates: customLibrary(),
        freeDesigns: freeSaved().filter((f) => f.inLibrary !== false),
      },
      null,
      2,
    ),
    'application/json',
  );
$('importLibrary').onclick = () => $('libraryFile').click();
$('libraryFile').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const incoming = decodeLibraryBackup(await file.text());
    const list = customLibrary();
    const free = freeSaved();
    for (const item of incoming) {
      const id =
        (item.kind === 'free' ? 'free' : 'tpl') +
        Date.now() +
        Math.random().toString(36).slice(2, 8);
      if (item.kind === 'free') free.push({ ...item, id });
      else list.push({ ...item, id });
    }
    if (incoming.some((i) => i.kind === 'free')) repository.writeCollection(storageKeys.free, free);
    writeLibrary(list);
    renderLibrary();
    alert('تم استيراد ' + incoming.length + ' قالب.');
  } catch (err) {
    alert('ملف المكتبة غير صالح: ' + err.message);
  } finally {
    e.target.value = '';
  }
};

$('backupBtn').onclick = () => {
  const items = savedItems();
  download(
    'furniture-units-backup.json',
    JSON.stringify({ version: unitBackupVersion(items), items }, null, 2),
    'application/json',
  );
};
$('importBtn').onclick = () => $('importInput').click();
$('importInput').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const incoming = decodeUnitBackup(await file.text(), file.name);
    const list = savedItems();
    for (const item of incoming)
      list.push({ ...item, id: 'import' + Date.now() + Math.random().toString(36).slice(2) });
    writeSaved(list);
    renderSaved();
    alert('تم الاستيراد.');
  } catch (err) {
    alert('ملف غير صالح: ' + err.message);
  } finally {
    e.target.value = '';
  }
};
$('jsonBtn').onclick = () =>
  download(
    'furniture-design.json',
    JSON.stringify(
      {
        version: unitBackupVersion([{ data: snapshot() }]),
        data: snapshot(),
      },
      null,
      2,
    ),
    'application/json',
  );
$('runChecksBtn').onclick = () => {
  if (runChecks())
    alert(
      'فحص الحسابات نجح لعدد ' +
        parts.length +
        ' قطعة. راجع التركيب الفعلي والتخريم قبل إرسال القطعيات للمصنع.',
    );
  else alert('القطعيات بها أخطاء، يرجى إصلاحها أولاً.');
};
function exportCuts(all = false) {
  if (!runChecks()) {
    alert('لا يمكن تصدير قطعيات بها أخطاء.');
    return;
  }
  let data = [
    [
      'رقم القطعة',
      'القطعة',
      'العدد',
      'الطول النهائي مم',
      'العرض النهائي مم',
      'السمك مم',
      'شريط حافة أعلى',
      'شريط حافة أسفل',
      'شريط حافة يسار',
      'شريط حافة يمين',
      'شريط حواف الطول',
      'شريط حواف العرض',
      'الخامة',
      'اتجاه العروق',
      'طول القص مم',
      'عرض القص مم',
      'ملاحظة',
    ],
  ];
  for (let p of parts.filter((p) => all || !cutExcluded.has(p.id))) {
    let [l, w, t] = dims(p),
      e = edge(p),
      s = edgeSides(p),
      c = cutDims(p);
    data.push([
      currentUnitCode() + '-' + partShortCode(p),
      p.name,
      1,
      round(l),
      round(w),
      round(t),
      Number(s.top),
      Number(s.bottom),
      Number(s.left),
      Number(s.right),
      e.l,
      e.w,
      material(p),
      grain(p) === 'L' ? 'طولي' : grain(p) === 'W' ? 'عرضي' : 'غير مهم',
      c[0],
      c[1],
      p.kind === 'drawerbox' ? 'بلا تخريم مجاري مسجل' : '',
    ]);
  }
  download(
    all ? 'furniture-all-parts-v092.csv' : 'furniture-to-cut-v092.csv',
    '\ufeff' +
      data
        .map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','))
        .join('\r\n'),
    'text/csv;charset=utf-8',
  );
}
$('csvBtn').onclick = () => exportCuts(false);
$('csvAllBtn').onclick = () => exportCuts(true);
const settingKeys = [
  'T',
  'FT',
  'B',
  'E',
  'G',
  'mount',
  'assembly',
  'frameAssembly',
  'back',
  'groove',
  'setback',
  'rail',
  'openTop',
  'slideClearance',
  'drawerT',
  'faceGap',
  'doorGap',
  'finish',
  'baseType',
  'baseHeight',
  'baseRecess',
  'shelfRecess',
  'shelfType',
  'hasBack',
  'hasLeft',
  'hasRight',
  'hasTop',
  'hasBottom',
  'drawerDepth',
  'drawerBottomT',
  'drawerBottomMode',
  'drawerBottomGroove',
  'drawerBottomRise',
  'drawerTopOffset',
  'drawerBottomOffset',
  'drawerRearClearance',
  'backSections',
  'extraRails',
];
$('saveDefaults').onclick = () => {
  try {
    repository.writeJson(
      storageKeys.preferences,
      Object.fromEntries(settingKeys.map((k) => [k, model[k]])),
    );
    alert('تم حفظ إعداداتك الافتراضية');
  } catch {
    alert('تعذر الحفظ المحلي');
  }
};
$('loadDefaults').onclick = () => {
  try {
    let prefs = repository.readJson(storageKeys.preferences, null);
    if (!prefs) {
      alert('لا توجد إعدادات افتراضية محفوظة');
      return;
    }
    remember();
    if ('assembly' in prefs && !('frameAssembly' in prefs)) delete model.frameAssembly;
    for (let k of settingKeys) if (k in prefs) model[k] = structuredClone(prefs[k]);
    sync();
    rebuild();
  } catch {
    alert('تعذر قراءة الإعدادات');
  }
};
// === Project and manufacturing workspace (v1.0.0) ===
const nestingControls = mountNestingControls($),
  nestingJob = createNestingJob();
const projectStorageKey = 'furnitureStudioProjectsV1';
let currentProjectId = null,
  currentProjectUnitId = null,
  activeOrderId = null,
  latestLayout = null;
function projectsStore() {
  return repository.readCollection(storageKeys.projects);
}
function persistProjects(a) {
  repository.writeCollection(storageKeys.projects, a);
}
function projectById(id) {
  return projectsStore().find((p) => p.id === id);
}

function saveProjectUnit() {
  const free = activeWorkspace === 'free',
    link = free
      ? freeStudio.projectIdentity()
      : { projectId: currentProjectId, unitCode: currentProjectUnitId };
  if (!link?.projectId || !link?.unitCode) return alert('افتح وحدة تابعة لمشروع أولاً.');
  if (!free && error) return alert('صحح أخطاء الوحدة قبل حفظها في المشروع.');
  const a = projectsStore(),
    p = a.find((x) => x.id === link.projectId),
    u = p?.units.find((x) => x.code === link.unitCode);
  if (!u) return alert('الوحدة غير موجودة بالمشروع');
  if (free && Number.isInteger(link.unitRevision) && link.unitRevision !== (u.revision || 1))
    return alert(
      'الوحدة اتعدلت في مراجعة أحدث داخل المشروع أو المساحة. مسودتك محفوظة؛ صدّرها JSON للمقارنة، أو افتح النسخة الحالية قبل الحفظ.',
    );
  const data = free ? { documentType: 'free', state: freeStudio.read().freeState } : snapshot();
  try {
    collectWorkspaceCuts(p, { ...u, data });
  } catch (e) {
    return alert(e.message);
  }
  u.data = data;
  u.revision = (u.revision || 1) + 1;
  u.modified = new Date().toISOString();
  u.name = free ? freeStudio.read().freeState.name : savedName || u.name;
  try {
    persistProjects(a);
  } catch (e) {
    alert(e.message);
    return false;
  }
  if (free) freeStudio.attachProject({ ...link, unitRevision: u.revision }, u.name);
  roomWorkspace.invalidateHistory();
  alert('تم حفظ مراجعة ' + u.revision + ' داخل ' + p.name + '؛ أوامر التصنيع السابقة لم تتغير.');
  return true;
}
function addCurrentToProject(pid) {
  const free = activeWorkspace === 'free';
  if (!free && error) return alert('أصلح حسابات التصميم أولاً');
  let a = projectsStore(),
    p = a.find((x) => x.id === pid);
  if (!p) return;
  let name = prompt(
    'اسم الوحدة داخل المشروع',
    free ? freeStudio.read().freeState.name : savedName || tmpl(template)[2],
  );
  if (!name?.trim()) return;
  let code = unitSerial(p.units);
  const data = free ? { documentType: 'free', state: freeStudio.read().freeState } : snapshot();
  try {
    collectWorkspaceCuts(p, { code, name: name.trim(), data });
  } catch (e) {
    return alert(e.message);
  }
  if (free) data.state.name = name.trim();
  p.units.push({
    id: 'unit' + Date.now() + Math.random().toString(36).slice(2, 7),
    code,
    name: name.trim(),
    revision: 1,
    data,
    created: new Date().toISOString(),
  });
  persistProjects(a);
  if (free)
    freeStudio.attachProject({ projectId: p.id, unitCode: code, unitRevision: 1 }, name.trim());
  else {
    currentProjectId = p.id;
    currentProjectUnitId = code;
    savedName = name.trim();
    sync();
  }
  alert('تمت إضافة ' + code + ' للمشروع. بعد التعديل استخدم «حفظ في المشروع».');
  renderProjects();
}
function openProjectUnit(pid, uid) {
  let p = projectById(pid),
    u = p?.units.find((v) => v.code === uid);
  if (!u) return;
  try {
    if (isFreeDocument(u.data))
      freeStudio.openSaved(
        { id: null, name: u.name, state: u.data.state },
        { projectId: pid, unitCode: uid, unitRevision: u.revision || 1 },
      );
    else
      freeStudio.openTemplate(u.data, u.name, {
        projectId: pid,
        unitCode: uid,
        unitRevision: u.revision || 1,
      });
  } catch (e) {
    alert('تعذر فتح وحدة المشروع: ' + e.message);
  }
}
(() => {
  const ws = $('orderWorkspace');
  if (ws && ws.children.length >= 2) ws.insertBefore(ws.children[1], ws.children[0]);
})();
function renderProjects() {
  const a = projectsStore(),
    out = $('projectsArea');
  out.innerHTML = a.length
    ? a
        .map(
          (p) =>
            `<div class="card"><div class="row" style="justify-content:space-between"><div><h2>📁 ${escapeHtml(p.name)} <span class="chip">${p.code}</span></h2><p class="muted">${p.units.length} وحدات · ${(p.orders || []).length} أوامر تصنيع</p></div><div class="row"><button data-roomproject="${escapeHtml(p.id)}">تصميم المساحات</button><button data-addcur="${escapeHtml(p.id)}">إضافة التصميم المفتوح</button><button data-addsaved="${escapeHtml(p.id)}">إضافة وحدة محفوظة</button><button data-build="${escapeHtml(p.id)}" class="primary">الذهاب للتصنيع</button><button data-rmproject="${escapeHtml(p.id)}" class="mini">حذف المشروع</button></div></div><div class="saved-grid">${p.units.map((u) => `<div class="saved-item"><b>${escapeHtml(u.code)} · ${escapeHtml(u.name)}</b><p class="muted">${workspaceDimensions(u.data).W} × ${workspaceDimensions(u.data).H} × ${workspaceDimensions(u.data).D} مم · مراجعة ${u.revision || 1}</p><div class="row"><button class="primary" data-editunit="${escapeHtml(p.id)}|${u.code}">فتح وتعديل</button><button data-copyunit="${escapeHtml(p.id)}|${u.code}">نسخ</button><button data-delunit="${escapeHtml(p.id)}|${u.code}">حذف</button></div></div>`).join('') || '<p class="muted">لا توجد وحدات بعد؛ افتح وحدة من المكتبة وأضفها للمشروع، أو أضف وحدة محفوظة.</p>'}</div></div>`,
        )
        .join('')
    : '<div class="card muted">لا يوجد أي مشروع حالياً. ابدأ بإنشاء مشروع جديد.</div>';
  out
    .querySelectorAll('[data-roomproject]')
    .forEach((b) => (b.onclick = () => roomWorkspace.open(b.dataset.roomproject)));
  out
    .querySelectorAll('[data-addcur]')
    .forEach((b) => (b.onclick = () => addCurrentToProject(b.dataset.addcur)));
  out.querySelectorAll('[data-addsaved]').forEach(
    (b) =>
      (b.onclick = () => {
        const a = projectsStore(),
          p = a.find((x) => x.id === b.dataset.addsaved),
          items = [
            ...savedItems(),
            ...freeSaved().map((f) => ({
              name: f.name,
              data: { documentType: 'free', state: f.state },
            })),
          ];
        if (!items.length) return alert('لا توجد وحدات محفوظة؛ احفظ وحدة من شاشة التصميم أولاً.');
        let name = prompt(
          'اكتب رقم الوحدة المحفوظة المطلوب إضافتها:\n' +
            items.map((x, i) => i + 1 + '. ' + x.name).join('\n'),
          '1',
        );
        let i = Number(name) - 1;
        if (!Number.isInteger(i) || !items[i]) return;
        let u = items[i],
          code = unitSerial(p.units);
        p.units.push({
          id: 'unit' + Date.now(),
          code,
          name: u.name,
          revision: 1,
          data: clone(u.data),
        });
        persistProjects(a);
        renderProjects();
      }),
  );
  out.querySelectorAll('[data-build]').forEach(
    (b) =>
      (b.onclick = () => {
        show('factory');
        $('factoryProject').value = b.dataset.build;
        renderFactorySelection();
      }),
  );
  out.querySelectorAll('[data-editunit]').forEach(
    (b) =>
      (b.onclick = () => {
        let [p, u] = b.dataset.editunit.split('|');
        openProjectUnit(p, u);
      }),
  );
  out.querySelectorAll('[data-copyunit]').forEach(
    (b) =>
      (b.onclick = () => {
        let [pid, uid] = b.dataset.copyunit.split('|'),
          a = projectsStore(),
          p = a.find((x) => x.id === pid),
          u = p.units.find((x) => x.code === uid);
        p.units.push({
          ...clone(u),
          id: 'unit' + Date.now(),
          code: unitSerial(p.units),
          name: 'نسخة من ' + u.name,
          revision: 1,
        });
        persistProjects(a);
        renderProjects();
      }),
  );
  out.querySelectorAll('[data-delunit]').forEach(
    (b) =>
      (b.onclick = () => {
        let [pid, uid] = b.dataset.delunit.split('|');
        if (
          !confirm('حذف الوحدة من المشروع ومواضعها داخل المساحات؟ أوامر التصنيع المحفوظة لن تتغير.')
        )
          return;
        let a = projectsStore(),
          p = a.find((x) => x.id === pid);
        const removed = p.units.find((u) => u.code === uid);
        for (const r of p.rooms ?? [])
          r.instances = r.instances.filter((i) => i.unitId !== removed?.id);
        p.units = p.units.filter((u) => u.code !== uid);
        persistProjects(a);
        if (currentProjectId === pid && currentProjectUnitId === uid) {
          currentProjectId = null;
          currentProjectUnitId = null;
        }
        renderProjects();
      }),
  );
  out.querySelectorAll('[data-rmproject]').forEach(
    (b) =>
      (b.onclick = () => {
        if (
          !confirm(
            'حذف المشروع وجميع وحداته وأوامر تصنيعه نهائياً؟ تأكد من وجود نسخة JSON احتياطية.',
          )
        )
          return;
        persistProjects(projectsStore().filter((x) => x.id !== b.dataset.rmproject));
        if (currentProjectId === b.dataset.rmproject) detachDocument();
        renderProjects();
      }),
  );
}
$('createProject').onclick = () => {
  let name = $('newProjectName').value.trim();
  if (!name) return alert('اكتب اسم المشروع');
  let a = projectsStore(),
    p = {
      id: 'proj' + Date.now() + Math.random().toString(36).slice(2, 7),
      code: projectSerial(a),
      name,
      units: [],
      orders: [],
      date: new Date().toISOString(),
    };
  a.push(p);
  persistProjects(a);
  $('newProjectName').value = '';
  renderProjects();
};
$('projectExport').onclick = () =>
  download(
    'furniture-projects-backup-v100.json',
    JSON.stringify(
      {
        app: 'FurnitureDesignStudio',
        projectVersion: hasFrameAssembly(projectsStore())
          ? 17
          : hasNestingFeatures(projectsStore())
            ? 16
            : hasFactoryFeatures(projectsStore())
              ? 15
              : hasRefinements(projectsStore())
                ? 14
                : hasDesignOptions(projectsStore())
                  ? 13
                  : hasDrawerGroove(projectsStore())
                    ? 12
                    : featureProjectVersion(projectsStore())
                      ? 11
                      : roomBackupVersion(projectsStore()) === 10
                        ? 10
                        : projectsStore().some(
                              (p) => p.rooms !== undefined || p.orders?.some((o) => o.roomSnapshot),
                            )
                          ? roomBackupVersion(projectsStore())
                          : projectsStore().some(
                                (p) =>
                                  p.units.some((u) =>
                                    u.data.state?.layout?.cells?.some((c) => c.mode === 'sliding'),
                                  ) ||
                                  p.orders?.some((o) =>
                                    o.parts.some((x) => x.id.includes('_sliding_')),
                                  ),
                              )
                            ? 7
                            : projectsStore().some(
                                  (p) =>
                                    p.units.some((u) =>
                                      isFreeDocument(u.data)
                                        ? u.data.state.materialSet
                                        : u.data.model.materialSet,
                                    ) || p.orders?.some((o) => o.parts.some((x) => x.materialId)),
                                )
                              ? 6
                              : projectsStore().some((p) =>
                                    (p.orders || []).some(
                                      (o) =>
                                        o.settings?.engineVersion === 2 ||
                                        o.layouts?.some((sh) => sh.schemaVersion === 2),
                                    ),
                                  )
                                ? 3
                                : projectsStore().some((p) =>
                                      p.units.some((u) => isFreeDocument(u.data)),
                                    )
                                  ? 2
                                  : 1,
        projects: projectsStore(),
      },
      null,
      2,
    ),
    'application/json',
  );
$('projectImport').onclick = () => $('projectFile').click();
$('projectFile').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const existing = projectsStore(),
      incoming = decodeProjectBackup(await file.text(), existing);
    persistProjects([...existing, ...incoming]);
    renderProjects();
    alert('تم استيراد ' + incoming.length + ' مشروع؛ أكواد المشاريع الجديدة مختلفة لتجنب التكرار.');
  } catch (err) {
    alert('تعذر استيراد المشاريع: ' + err.message);
  } finally {
    e.target.value = '';
  }
};
function setupProjectEditorButton() {
  let nav = $('editor').querySelector('.nav');
  if (!$('saveProjectUnitBtn')) {
    let b = document.createElement('button');
    b.id = 'saveProjectUnitBtn';
    b.className = 'primary';
    b.textContent = 'حفظ في المشروع';
    nav.insertBefore(b, $('saveBtn'));
    b.onclick = saveProjectUnit;
    let add = document.createElement('button');
    add.id = 'addProjectUnitBtn';
    add.textContent = 'إضافة لمشروع';
    nav.insertBefore(add, b);
    add.onclick = () => {
      let a = projectsStore();
      if (!a.length) return alert('أنشئ مشروعاً من صفحة المشاريع أولاً.');
      let answer = prompt(
        'اختار رقم المشروع:\n' + a.map((p, i) => i + 1 + '. ' + p.name).join('\n'),
        '1',
      );
      let p = a[Number(answer) - 1];
      if (p) addCurrentToProject(p.id);
    };
  }
  $('saveProjectUnitBtn').hidden = !(currentProjectId && currentProjectUnitId);
}
function collectUnitCuts(project, unit) {
  return collectWorkspaceCuts(project, {
    ...unit,
    data: catalogDocument(unit.data, catalogPanel.store.read()),
  });
}

function renderFactory() {
  let a = projectsStore(),
    sel = $('factoryProject'),
    selected = sel.value;
  sel.innerHTML =
    '<option value="">اختر مشروعاً...</option>' +
    a
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.code)} — ${escapeHtml(p.name)}</option>`,
      )
      .join('');
  if (a.some((p) => p.id === selected)) sel.value = selected;
  else if (a.length) sel.value = a[0].id;
  renderFactorySelection();
}
function renderFactorySelection() {
  let p = projectById($('factoryProject').value),
    u = $('factoryUnits');
  u.innerHTML = p
    ? p.units
        .map(
          (v) =>
            `<label class="saved-item" style="display:block;cursor:pointer"><input type="checkbox" data-funit="${v.code}" style="width:auto" checked> <b>${v.code}</b> — ${escapeHtml(v.name)} <small class="muted">مراجعة ${v.revision || 1}</small></label>`,
        )
        .join('')
    : '<p class="muted">ابدأ بإنشاء مشروع وإضافة وحدات له.</p>';
  let select = $('factoryOrder'),
    current = select.value;
  select.innerHTML =
    '<option value="">اختر أمراً محفوظاً...</option>' +
    (p?.orders || [])
      .map(
        (o) =>
          `<option value="${o.id}">${escapeHtml(o.code)} · ${o.units.map((u) => u.code).join(', ')} · ${new Date(o.date).toLocaleDateString('ar-EG')}</option>`,
      )
      .join('');
  if (p?.orders?.some((o) => o.id === current)) select.value = current;
  else if (p?.orders?.length) select.value = p.orders[p.orders.length - 1].id;
  activeOrderId = select.value || null;
  displayOrder();
}
$('factoryProject').onchange = () => {
  factoryRoomScope = null;
  renderFactorySelection();
};
$('factoryOrder').onchange = () => {
  activeOrderId = $('factoryOrder').value;
  displayOrder();
};
$('createOrder').onclick = () => {
  let a = projectsStore(),
    p = a.find((x) => x.id === $('factoryProject').value);
  if (!p) return alert('اختر مشروعاً');
  const observedProjectStore = JSON.stringify(a);
  let ids = [...$('factoryUnits').querySelectorAll('input:checked')].map((x) => x.dataset.funit),
    units = p.units.filter((x) => ids.includes(x.code));
  if (!units.length) return alert('اختر وحدة واحدة على الأقل');
  const checked = prepareManufacturing(p, units, catalogPanel.store.read(), { facadeMatch: true });
  if (!checked.ok) return alert(preflightMessage(checked));
  const grooveWarnings = checked.issues.filter((e) => e.code === 'DRILL_GROOVE');
  if (
    grooveWarnings.length &&
    !confirm(
      'تنبيه تخريم/مفحار: ' +
        grooveWarnings.map((e) => e.unitCode + ': ' + e.message).join('\n') +
        '\nيمكن إصدار قطعيات الخشب للمراجعة؛ هذا لا يعتمد عمليات التخريم. هل تريد المتابعة؟',
    )
  )
    return;
  const rows = checked.rows,
    accessories = checked.accessories;
  units = checked.units;
  if (
    units.some((u) => fittingOf(u.data.state || u.data)) &&
    !confirm(
      'تجهيز الحوض أو الشفاط معروض ببيانات تركيب للمراجعة؛ لا يضيف هذا الأمر فتحات قص في الجسم أو الرخامة. هل راجعت توافق التجهيز ومواصفات فتحاته قبل إصدار قطعيات الخشب؟',
    )
  )
    return;
  const scopeRoom =
    factoryRoomScope?.projectId === p.id
      ? p.rooms?.find((r) => r.id === factoryRoomScope.roomId)
      : null;
  const order = {
    ...(scopeRoom
      ? {
          roomSnapshot: {
            ...clone(scopeRoom),
            instances: clone(
              scopeRoom.instances.filter((i) => units.some((u) => u.id === i.unitId)),
            ),
          },
        }
      : {}),
    id: 'order' + Date.now() + Math.random().toString(36).slice(2, 7),
    code: orderSerial(p.orders || []),
    projectCode: p.code,
    projectName: p.name,
    date: new Date().toISOString(),
    units: units.map((x) => ({
      id: x.id,
      code: x.code,
      name: x.name,
      revision: x.revision || 1,
      ...(hasDesignerFeatures(x.data) ? { designerVersion: 1 } : {}),
      ...capturedFrameAssembly(x.data),
      ...(fittingOf(x.data.state || x.data)
        ? { fitting: clone(fittingOf(x.data.state || x.data)) }
        : {}),
      ...((x.data.model || x.data.state?.sourceDocument?.model)?.blindCorner
        ? { blindCorner: clone((x.data.model || x.data.state.sourceDocument.model).blindCorner) }
        : {}),
    })),
    parts: rows,
    accessories,
    settings: {
      stock: stockFromParts(rows),
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 5,
      grainLock: false,
      mode: 'workshop',
      workshopPolicy: 2,
      facadeMatch: true,
    },
    layouts: [],
    layoutSummary: null,
  };
  const initialCosts = initialOrderCosting(order, catalogPanel.store.read());
  if (Object.keys(initialCosts.bands).length) order.costing = initialCosts;
  if (JSON.stringify(projectsStore()) !== observedProjectStore)
    return alert('تغيّرت بيانات المشروع أثناء الفحص؛ أعد إصدار الأمر من النسخة الحالية.');
  p.orders ??= [];
  p.orders.push(order);
  try {
    persistProjects(a);
  } catch (e) {
    return alert('تعذر حفظ أمر التصنيع: ' + e.message);
  }
  renderFactorySelection();
  $('factoryOrder').value = order.id;
  activeOrderId = order.id;
  displayOrder();
  alert(
    'تم إنشاء ' +
      order.code +
      ' بعدد ' +
      rows.length +
      ' قطعة. عدّل إعدادات الألواح واضغط توزيع القطع.' +
      checked.issues
        .filter((e) => e.severity === 'warning' && e.code !== 'FITTING_ADVISORY')
        .map((e) => '\nملاحظة ' + e.unitCode + ': ' + e.message)
        .join(''),
  );
};
function activeOrder() {
  let p = projectById($('factoryProject').value);
  return p?.orders?.find((o) => o.id === activeOrderId) || null;
}
function displayOrder() {
  costSummary.render();
  const ws = $('orderWorkspace');
  if (ws?.children.length >= 2 && ws.children[0].querySelector('#orderHeading'))
    ws.insertBefore(ws.children[1], ws.children[0]);
  factorySelectedCodes.clear();
  factoryNameFilter = null;
  factoryNameDraft.clear();
  $('factoryNameFilterBtn').classList.remove('name-filter-active');
  $('factoryNameFilterPanel').hidden = true;
  let o = activeOrder();
  $('orderWorkspace').hidden = !o;
  if (!o) return;
  let p = projectById($('factoryProject').value);
  let stale = o.units.filter(
    (u) =>
      !p?.units.some(
        (x) => x.code === u.code && (!u.id || u.id === x.id) && (x.revision || 1) === u.revision,
      ),
  );
  $('orderHeading').textContent =
    `${o.code} — ${o.projectName}${o.revisionOf ? ' · مراجعة جديدة من ' + o.revisionOf : ''}`;
  $('orderMeta').innerHTML =
    `وحدات: ${o.units.map((u) => escapeHtml(u.code + ' ' + u.name + ' (مراجعة ' + u.revision + ')')).join(' · ')} · تاريخ: ${new Date(o.date).toLocaleString('ar-EG')}` +
    (stale.length
      ? ` <strong style="color:#b42318">⚠️ تم تعديل/حذف ${stale.map((u) => u.code).join(', ')} بعد إصدار هذا الأمر؛ خطته محفوظة كما كانت.</strong>`
      : '');
  $('nestMode').value = o.settings.mode || 'workshop';
  nestingControls.load(o.settings);
  $('sheetL').value = o.settings.sheetL;
  $('sheetW').value = o.settings.sheetW;
  $('sheetKerf').value = o.settings.kerf;
  $('sheetTrim').value = o.settings.trim;
  $('sheetGrainLock').checked = o.settings.grainLock;
  latestLayout = o.layouts?.length ? o.layouts : null;
  drawFactoryRows();
  drawSheetPlans(o);
}
let factoryNameFilter = null;
const factoryColumnFilters = {};
let factoryNameDraft = new Set();
function factoryDistinctNames() {
  const o = activeOrder();
  return [...new Set((o?.parts || []).map((p) => p.name))].sort((a, b) => a.localeCompare(b, 'ar'));
}
function drawNameFilterOptions() {
  const q = $('factoryNameFilterSearch').value.trim().toLocaleLowerCase();
  const names = factoryDistinctNames().filter((n) => n.toLocaleLowerCase().includes(q));
  $('factoryNameFilterValues').innerHTML =
    names
      .map(
        (n, i) =>
          `<label><input type="checkbox" data-name-filter="${i}" ${factoryNameDraft.has(n) ? 'checked' : ''}><span>${escapeHtml(n)}</span></label>`,
      )
      .join('') || '<p class="muted">لا توجد نتائج</p>';
  $('factoryNameFilterValues')
    .querySelectorAll('[data-name-filter]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          const name = names[+el.dataset.nameFilter];
          if (el.checked) factoryNameDraft.add(name);
          else factoryNameDraft.delete(name);
        }),
    );
}
$('factoryNameFilterBtn').onclick = (e) => {
  e.stopPropagation();
  const panel = $('factoryNameFilterPanel');
  panel.hidden = !panel.hidden;
  if (!panel.hidden) {
    factoryNameDraft = new Set(
      factoryNameFilter === null ? factoryDistinctNames() : factoryNameFilter,
    );
    $('factoryNameFilterSearch').value = '';
    drawNameFilterOptions();
    $('factoryNameFilterSearch').focus();
  }
};
$('factoryNameFilterSearch').oninput = drawNameFilterOptions;
$('factoryNameFilterAll').onclick = () => {
  const q = $('factoryNameFilterSearch').value.trim().toLocaleLowerCase();
  factoryDistinctNames()
    .filter((n) => n.toLocaleLowerCase().includes(q))
    .forEach((n) => factoryNameDraft.add(n));
  drawNameFilterOptions();
};
$('factoryNameFilterNone').onclick = () => {
  const q = $('factoryNameFilterSearch').value.trim().toLocaleLowerCase();
  factoryDistinctNames()
    .filter((n) => n.toLocaleLowerCase().includes(q))
    .forEach((n) => factoryNameDraft.delete(n));
  drawNameFilterOptions();
};
$('factoryNameFilterApply').onclick = () => {
  factoryNameFilter = new Set(factoryNameDraft);
  $('factoryNameFilterPanel').hidden = true;
  $('factoryNameFilterBtn').classList.add('name-filter-active');
  drawFactoryRows();
};
$('factoryNameFilterClear').onclick = () => {
  factoryNameFilter = null;
  $('factoryNameFilterPanel').hidden = true;
  $('factoryNameFilterBtn').classList.remove('name-filter-active');
  drawFactoryRows();
};
document.addEventListener('click', (e) => {
  const panel = $('factoryNameFilterPanel');
  if (panel && !panel.hidden && !panel.contains(e.target) && e.target !== $('factoryNameFilterBtn'))
    panel.hidden = true;
});
function factoryColumnValue(x, i) {
  const edge =
    Object.entries(x.edges || {})
      .filter((e) => e[1])
      .map((e) => ({ top: 'أعلى', bottom: 'أسفل', left: 'يسار', right: 'يمين' })[e[0]])
      .join('، ') || 'بدون';
  return String(
    {
      1: x.code,
      2: x.unit,
      3: x.name,
      4: x.cut ? 'نعم' : 'لا',
      5: x.L,
      6: x.W,
      7: x.T,
      8: x.material,
      9: edge,
      10: { L: 'بالطول', W: 'بالعرض', free: 'غير مهم' }[x.grain] || x.grain,
    }[i] ?? '',
  );
}
const factoryColumnDisplay = (value, col) =>
  [5, 6, 7].includes(col) ? factoryNumber(value) : value;
const factoryColumnContains = {};
function setupFactoryColumnFilters() {
  document.querySelectorAll('[data-column-filter]').forEach(
    (btn) =>
      (btn.onclick = (e) => {
        e.stopPropagation();
        const col = Number(btn.dataset.columnFilter),
          pop = document.querySelector(`[data-column-pop="${col}"]`),
          opening = pop.hidden;
        document.querySelectorAll('[data-column-pop]').forEach((p) => (p.hidden = true));
        if (!opening) return;
        const order = activeOrder();
        if (!order) return;
        const values = [...new Set(order.parts.map((p) => factoryColumnValue(p, col)))].sort(
          (a, b) => a.localeCompare(b, 'ar', { numeric: true }),
        );
        const chosen = factoryColumnFilters[col] === undefined ? null : factoryColumnFilters[col];
        pop.innerHTML = `<input type="text" placeholder="اكتب جزءاً من الاسم أو القيمة" data-filter-search value="${escapeHtml(factoryColumnContains[col] || '')}"><small class="muted">اكتب أي جزء من النص ثم اضغط تطبيق؛ لا يلزم اختيار مربعات.</small><div class="row"><button type="button" class="mini" data-filter-all>تحديد الكل</button><button type="button" class="mini" data-filter-none>إلغاء الكل</button><button type="button" class="mini primary" data-filter-apply>تطبيق</button><button type="button" class="mini" data-filter-clear>مسح</button></div><div class="factory-filter-options" style="max-height:210px;overflow:auto;border-top:1px solid #ddd;margin-top:6px">${values.map((v, i) => `<label data-filter-label><input type="checkbox" data-filter-val="${i}" ${chosen === null || chosen.has(v) ? 'checked' : ''}><span>${escapeHtml(factoryColumnDisplay(v, col))}</span></label>`).join('')}</div>`;
        const boxes = () => [...pop.querySelectorAll('[data-filter-val]')];
        const visible = () => boxes().filter((b) => !b.closest('label').hidden);
        pop.querySelector('[data-filter-search]').oninput = (e) => {
          const q = e.target.value.trim().toLocaleLowerCase();
          boxes().forEach(
            (b) =>
              (b.closest('label').hidden = !factoryColumnDisplay(
                values[Number(b.dataset.filterVal)],
                col,
              )
                .toLocaleLowerCase()
                .includes(q)),
          );
        };
        pop.querySelector('[data-filter-all]').onclick = () =>
          visible().forEach((b) => (b.checked = true));
        pop.querySelector('[data-filter-none]').onclick = () =>
          visible().forEach((b) => (b.checked = false));
        pop.querySelector('[data-filter-apply]').onclick = () => {
          const q = pop.querySelector('[data-filter-search]').value.trim();
          if (q && [5, 6, 7].includes(col)) {
            delete factoryColumnContains[col];
            factoryColumnFilters[col] = new Set(
              values.filter((v) => factoryColumnDisplay(v, col).includes(q)),
            );
          } else if (q) {
            factoryColumnContains[col] = q;
            delete factoryColumnFilters[col];
          } else {
            delete factoryColumnContains[col];
            factoryColumnFilters[col] = new Set(
              boxes()
                .filter((b) => b.checked)
                .map((b) => values[Number(b.dataset.filterVal)]),
            );
          }
          btn.classList.add('name-filter-active');
          pop.hidden = true;
          drawFactoryRows();
        };
        pop.querySelector('[data-filter-clear]').onclick = () => {
          delete factoryColumnFilters[col];
          delete factoryColumnContains[col];
          btn.classList.remove('name-filter-active');
          pop.hidden = true;
          drawFactoryRows();
        };
        pop.hidden = false;
        const search = pop.querySelector('[data-filter-search]');
        search.dispatchEvent(new Event('input'));
        search.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            pop.querySelector('[data-filter-apply]').click();
          }
        };
        search.focus();
      }),
  );
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-column-pop]') && !e.target.closest('[data-column-filter]'))
      document.querySelectorAll('[data-column-pop]').forEach((p) => (p.hidden = true));
  });
}
setupFactoryColumnFilters();
function filteredFactoryRows() {
  let o = activeOrder();
  if (!o) return [];
  let query = $('factorySearch').value.toLowerCase().trim(),
    type = $('factoryType').value,
    cut = $('factoryCut').value;
  return o.parts.filter(
    (x) =>
      (factoryNameFilter === null || factoryNameFilter.has(x.name)) &&
      (!query || [x.code, x.name, x.unitName].join(' ').toLowerCase().includes(query)) &&
      (type === 'all' ||
        (type === 'other'
          ? !['body', 'shelf', 'divider', 'face', 'drawerbox', 'back'].includes(x.kind)
          : x.kind === type)) &&
      (cut === 'all' || (cut === 'yes' ? x.cut : !x.cut)) &&
      Object.entries(factoryColumnFilters).every(
        ([col, vals]) => vals === null || vals.has(factoryColumnValue(x, Number(col))),
      ) &&
      Object.entries(factoryColumnContains).every(([col, q]) =>
        factoryColumnValue(x, Number(col)).toLocaleLowerCase().includes(q.toLocaleLowerCase()),
      ),
  );
}
const costSummary = mountManufacturingCost({
  element: $,
  read: activeOrder,
  catalog: () => catalogPanel.store.read(),
  displayUnit: () => factoryDisplayUnit,
  save: (original, costing) => {
    validateCosting(costing);
    const all = projectsStore();
    const project = all.find((p) => p.id === $('factoryProject').value),
      order = project?.orders.find((o) => o.id === original.id);
    if (!order || JSON.stringify(order) !== JSON.stringify(original))
      throw Error('تغير الأمر؛ افتحه مجددًا قبل تعديل التكلفة.');
    order.costing = costing;
    persistProjects(all);
  },
});
const factoryEdge = mountFactoryEdgeEdit({
  displayUnit: () => factoryDisplayUnit,
  trace: (code) => partTrace.open($('factoryProject').value, activeOrder().id, code),
  project: () => projectById($('factoryProject').value),
  readOrder: activeOrder,
  catalog: () => catalogPanel.store.read(),
  commit: (original, next, order) => {
    const all = projectsStore(),
      i = all.findIndex((p) => p.id === original.id);
    if (i < 0 || JSON.stringify(all[i]) !== JSON.stringify(original))
      throw Error('تغيّر المشروع أثناء التوزيع؛ لم يُحفظ التعديل.');
    all[i] = next;
    persistProjects(all);
    renderFactorySelection();
    activeOrderId = order.id;
    $('factoryOrder').value = order.id;
    displayOrder();
  },
});
const manualLayoutUndo = new Map();
function saveManualLayout(original, next, remember = true) {
  const all = projectsStore(),
    project = all.find((p) => p.id === $('factoryProject').value),
    index = project?.orders.findIndex((o) => o.id === original.id);
  if (
    index === undefined ||
    index < 0 ||
    JSON.stringify(project.orders[index]) !== JSON.stringify(original)
  )
    throw Error('تغير أمر التصنيع؛ لم يُحفظ التعديل اليدوي.');
  validateSheetPlan(next.layouts, next.parts, next.settings);
  project.orders[index] = next;
  persistProjects(all);
  if (remember) manualLayoutUndo.set(next.id, { before: original, after: next });
  else manualLayoutUndo.delete(next.id);
  displayOrder();
}
const factoryLayout = mountFactoryLayoutEdit({
  displayUnit: () => factoryDisplayUnit,
  read: activeOrder,
  commit: saveManualLayout,
  edges: (code) => factoryEdge.open(code),
});
const factorySelectedCodes = new Set();
const partTrace = mountPartTrace({
  displayUnit: () => factoryDisplayUnit,
  projects: projectsStore,
  showOrder: (pid, oid, code) => {
    show('factory');
    $('factoryProject').value = pid;
    renderFactorySelection();
    activeOrderId = oid;
    $('factoryOrder').value = oid;
    displayOrder();
    for (const r of $('sheetVisuals').querySelectorAll('[data-nest-part]'))
      if (r.dataset.nestPart === code) {
        r.setAttribute('stroke', '#dc178c');
        r.setAttribute('stroke-width', '4');
        r.scrollIntoView({ block: 'center' });
      }
  },
  openUnit: (pid, ucode, id) => {
    openProjectUnit(pid, ucode);
    const s = freeStudio.read().freeState;
    const match = s.panels.find((p) => p.id === id || p.id === 'TP_' + id);
    if (match) freeStudio.select(match.id);
    else alert('هذه القطعة غير موجودة في مراجعة التصميم الحالية؛ لقطة الأمر القديمة محفوظة.');
  },
});
function drawFactoryRows() {
  document
    .querySelectorAll('[data-factory-unit]')
    .forEach((e) => (e.textContent = unitLabel(factoryDisplayUnit)));
  let rows = filteredFactoryRows();
  $('factoryRows').innerHTML = rows
    .map(
      (x) =>
        `<tr><td><input type="checkbox" data-fselect="${escapeHtml(x.code)}" style="width:auto" ${factorySelectedCodes.has(x.code) ? 'checked' : ''}></td><td style="direction:ltr;font-family:monospace;font-weight:bold">${escapeHtml(x.code)} <button class="mini" data-ftrace="${escapeHtml(x.code)}" title="تتبع القطعة">↗</button></td><td>${escapeHtml(x.unit)}</td><td>${escapeHtml(x.name)}</td><td>${x.cut ? '✓' : '—'}</td><td title="${escapeHtml('النهائي: ' + dimensionsText(x.finalL, x.finalW, x.T, factoryDisplayUnit))}">${factoryNumber(x.L)}</td><td>${factoryNumber(x.W)}</td><td>${factoryNumber(x.T)}</td><td>${escapeHtml(x.material)}</td><td>${
          Object.entries(x.edges)
            .filter((e) => e[1])
            .map((e) => ({ top: 'أعلى', bottom: 'أسفل', left: 'يسار', right: 'يمين' })[e[0]])
            .join('، ') || 'بدون'
        }</td><td><select data-fgrain="${escapeHtml(x.code)}" style="min-width:110px"><option value="L" ${x.grain === 'L' ? 'selected' : ''}>بالطول</option><option value="W" ${x.grain === 'W' ? 'selected' : ''}>بالعرض</option><option value="free" ${x.grain === 'free' ? 'selected' : ''}>غير مهم</option></select></td></tr>`,
    )
    .join('');
  $('factoryRows')
    .querySelectorAll('[data-ftrace]')
    .forEach(
      (b) =>
        (b.onclick = () =>
          partTrace.open($('factoryProject').value, activeOrder().id, b.dataset.ftrace)),
    );
  $('factoryRows')
    .querySelectorAll('[data-fgrain]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          let o = activeOrder(),
            a = projectsStore(),
            project = a.find((p) => p.id === $('factoryProject').value),
            stored = project?.orders?.find((z) => z.id === o?.id),
            part = stored?.parts.find((z) => z.code === el.dataset.fgrain);
          if (!part) return;
          for (const r of stored.parts)
            if (
              r.code === part.code ||
              (part.facadeMatch && r.facadeMatch?.id === part.facadeMatch.id) ||
              (part.grainMatch && r.grainMatch?.id === part.grainMatch.id)
            )
              r.grain = el.value;
          stored.layouts = [];
          if (stored.settings.manualLayoutLocked) stored.settings.manualLayoutLocked = false;
          stored.layoutSummary = null;
          persistProjects(a);
          drawFactoryRows();
          drawSheetPlans(stored);
          costSummary.render();
          $('factorySummary').textContent =
            'تم تحديث اتجاه الثمرة للقطعة ومجموعتها إن وجدت. أعد توزيع الألواح لحساب النتيجة الجديدة.';
        }),
    );
  $('factoryRows')
    .querySelectorAll('[data-fselect]')
    .forEach(
      (el) =>
        (el.onchange = () => {
          if (el.checked) factorySelectedCodes.add(el.dataset.fselect);
          else factorySelectedCodes.delete(el.dataset.fselect);
          updateFactorySelection();
        }),
    );
  updateFactorySelection();
  let o = activeOrder();
  $('factoryPartCount').textContent =
    'المعروض ' +
    rows.length +
    ' من ' +
    (o?.parts.length || 0) +
    ' قطعة · مطلوب قصها ' +
    rows.filter((x) => x.cut).length;
}
$('factoryDisplayUnit').onchange = () => {
  const unit = $('factoryDisplayUnit').value;
  if (!['mm', 'cm'].includes(unit)) return;
  factoryDisplayUnit = unit;
  try {
    repository.writeJson(factoryDisplayKey, unit);
  } catch (e) {
    alert(e.message);
  }
  document.querySelectorAll('[data-column-pop]').forEach((p) => (p.hidden = true));
  drawFactoryRows();
  const order = activeOrder();
  if (order) {
    const auditHidden = $('nestAudit').hidden;
    drawSheetPlans(order);
    try {
      if (order.layouts?.length && !sameCutSettings(saveOrderSettings(), order.settings)) {
        $('factorySummary').textContent =
          '⚠️ إعدادات القص تغيّرت؛ أعد التوزيع قبل تصدير المخطط. تغيير وحدة العرض لا يعيد الحساب.';
      } else $('nestAudit').hidden = auditHidden;
    } catch (e) {
      $('factorySummary').textContent = '⚠️ ' + e.message;
    }
  }
  costSummary.render();
};
function updateFactorySelection() {
  const rows = filteredFactoryRows(),
    count = rows.filter((x) => factorySelectedCodes.has(x.code)).length;
  $('factorySelectedCount').textContent = 'المحدد من النتائج: ' + count;
  $('factorySelectAll').checked = rows.length > 0 && count === rows.length;
  $('factorySelectAll').indeterminate = count > 0 && count < rows.length;
}
$('factorySelectAll').onchange = (e) => {
  for (const r of filteredFactoryRows()) {
    if (e.target.checked) factorySelectedCodes.add(r.code);
    else factorySelectedCodes.delete(r.code);
  }
  drawFactoryRows();
};
$('factoryApplyBulk').onclick = () => {
  const o = activeOrder();
  if (!o) return;
  const visible = new Set(filteredFactoryRows().map((x) => x.code));
  const chosen = o.parts.filter((x) => visible.has(x.code) && factorySelectedCodes.has(x.code));
  if (!chosen.length) return alert('حدد قطعة أو أكثر من النتائج المعروضة أولاً');
  const value = $('factoryBulkGrain').value;
  const a = projectsStore(),
    p = a.find((x) => x.id === $('factoryProject').value),
    stored = p?.orders?.find((x) => x.id === o.id);
  if (!stored) return;
  const selected = new Set(chosen.map((p) => p.code)),
    matches = new Set(chosen.map((p) => p.facadeMatch?.id || p.grainMatch?.id).filter(Boolean));
  for (const part of stored.parts)
    if (selected.has(part.code) || matches.has(part.facadeMatch?.id || part.grainMatch?.id))
      part.grain = value;
  stored.layouts = [];
  if (stored.settings.manualLayoutLocked) stored.settings.manualLayoutLocked = false;
  stored.layoutSummary = null;
  persistProjects(a);
  drawFactoryRows();
  drawSheetPlans(stored);
  $('factorySummary').textContent =
    'تم تعديل اتجاه الثمرة لـ ' + chosen.length + ' قطعة. أعد توزيع الألواح.';
};
['factorySearch', 'factoryType', 'factoryCut'].forEach((id) =>
  $(id).addEventListener(id === 'factorySearch' ? 'input' : 'change', drawFactoryRows),
);
function saveOrderSettings() {
  let o = activeOrder();
  if (!o) return null;
  let L = Number($('sheetL').value),
    W = Number($('sheetW').value),
    kerf = Number($('sheetKerf').value),
    trim = Number($('sheetTrim').value);
  if (
    !Number.isFinite(L) ||
    !Number.isFinite(W) ||
    !Number.isFinite(kerf) ||
    !Number.isFinite(trim) ||
    L < 100 ||
    W < 100 ||
    kerf < 0 ||
    trim < 0 ||
    trim * 2 >= Math.min(L, W)
  )
    throw Error('مقاس اللوح أو سلاح القطعية أو هامش التنظيف غير صالح');
  return {
    sheetL: L,
    sheetW: W,
    kerf,
    trim,
    grainLock: $('sheetGrainLock').checked,
    mode: $('nestMode').value,
    ...(o.settings.facadeMatch !== undefined ? { facadeMatch: o.settings.facadeMatch } : {}),
    ...(o.settings.manualLayoutLocked !== undefined
      ? { manualLayoutLocked: o.settings.manualLayoutLocked }
      : {}),
    engineVersion: 2,
    ...nestingControls.read(),
  };
}
// Guillotine layout: every used rectangle is separated by complete straight cuts.
// Multiple deterministic sort orders / split directions, then validate the complete plan.

['sheetL', 'sheetW', 'sheetKerf', 'sheetTrim', 'sheetGrainLock', 'nestMode'].forEach((k) =>
  $(k).addEventListener('change', () => {
    let o = activeOrder();
    if (!o) return;
    try {
      let setting = saveOrderSettings();
      if (JSON.stringify(setting) !== JSON.stringify(o.settings))
        $('factorySummary').textContent =
          '⚠️ إعدادات القص تغيّرت؛ اضغط «توزيع القطع على الألواح» لإعادة الحساب. المخططات القديمة أدناه لا تعكس التغييرات الجديدة.';
    } catch (e) {
      $('factorySummary').textContent = '⚠️ ' + e.message;
    }
  }),
);
$('nestingControls').addEventListener('change', () => {
  if (activeOrder()?.layouts?.length)
    $('factorySummary').textContent =
      '⚠️ إعدادات البحث أو المخزون تغيّرت؛ أعد التوزيع لتحديث الخطة.';
});
$('optimizeSheets').onclick = () => {
  const o = activeOrder();
  if (needsRailReissue(o))
    return alert(
      'أمر قديم يتضمن سمكًا غير صحيح لعارضة المكتب؛ أصدر أمر تصنيع جديدًا من الوحدة بعد ربط الخامات. الأمر القديم محفوظ للأرشيف.',
    );
  if (!o) return;
  let settings;
  try {
    settings = saveOrderSettings();
  } catch (e) {
    return alert(e.message);
  }
  const parts = structuredClone(o.parts),
    pid = $('factoryProject').value,
    oid = o.id,
    fingerprint = JSON.stringify(parts);
  nestingControls.busy(true);
  $('nestProgress').textContent = 'بدء البحث في Worker…';
  const valid = () => {
    try {
      return (
        activeOrder()?.id === oid &&
        $('factoryProject').value === pid &&
        JSON.stringify(activeOrder().parts) === fingerprint &&
        JSON.stringify(saveOrderSettings()) === JSON.stringify(settings)
      );
    } catch {
      return false;
    }
  };
  const fail = (message) => {
    nestingControls.busy(false);
    $('nestProgress').textContent = message;
  };
  const commit = (layouts, stopped, stats = {}) => {
    nestingControls.busy(false);
    if (!layouts) return fail('توقف البحث قبل إيجاد حل؛ الخطة السابقة محفوظة.');
    if (!valid()) return fail('تغيّرت بيانات الأمر؛ لم تُستبدل الخطة.');
    try {
      const audit = validateSheetPlan(layouts, parts, settings),
        a = projectsStore(),
        p = a.find((p) => p.id === pid),
        stored = p?.orders.find((o) => o.id === oid);
      if (!stored) return;
      if (
        JSON.stringify(stored.settings) === JSON.stringify(settings) &&
        stored.layouts?.length &&
        comparePlans(
          layouts,
          stored.layouts.map((sh) => ({ ...sh, free: replayCuts(sh, settings) })),
          settings,
        ) > 0
      )
        return fail('احتفظنا بالخطة السابقة الأفضل.');
      stored.settings = settings;
      stored.layouts = layouts;
      const m = planMetrics(layouts, settings);
      stored.layoutSummary = {
        parts: audit.pieces,
        sheets: m.sheets,
        area: m.piecesArea,
        totalArea: m.area,
        reusableArea: m.reusableArea,
        cuts: m.cuts,
      };
      persistProjects(a);
      latestLayout = layouts;
      drawSheetPlans(stored);
      costSummary.render();
      $('nestAudit').hidden = false;
      $('nestAudit').textContent =
        `✓ ${audit.pieces} قطعة؛ فحص الحدود والعروق والمخزون وإعادة تنفيذ ${audit.cuts} قصات Guillotine صحيح.`;
      $('nestProgress').textContent =
        (stopped ? 'توقف البحث؛ ' : '') +
        `أفضل حل تم العثور عليه: ${m.sheets} ألواح · استغلال ${(m.utilization * 100).toFixed(1)}% · بواقي قابلة للاستخدام ${(m.reusableArea / 1e6).toFixed(3)} م²`;
    } catch (e) {
      fail(e.message);
    }
  };
  nestingJob.start(parts, settings, {
    stillCurrent: valid,
    incumbent: o.layouts,
    incumbentSettings: o.settings,
    progress: (data) => {
      if (data.layouts) validateSheetPlan(data.layouts, parts, settings);
      $('nestProgress').textContent =
        `أفضل حل حالي: ${data.metrics.sheets} ألواح · ${data.attempts} حلول صحيحة فُحصت · ${data.evacuations} محاولات إخلاء`;
    },
    done: commit,
    error: fail,
  });
};
$('nestCancel').onclick = () => nestingJob.stop(true);

function drawSheetPlans(o) {
  let sheets = o.layouts || [],
    sum = $('factorySummary');
  let manual = $('factoryManualControls');
  if (!manual) {
    manual = document.createElement('div');
    manual.id = 'factoryManualControls';
    manual.innerHTML =
      '<span id="factoryManualStatus"></span> <button id="factoryLayoutUnlock">فك تثبيت التوزيع اليدوي</button> <button id="factoryLayoutUndo">تراجع عن آخر تعديل يدوي</button>';
    sum.after(manual);
  }
  $('factoryManualStatus').textContent = o.settings.manualLayoutLocked
    ? 'التوزيع اليدوي مثبت؛ يلزم فك التثبيت قبل تغيير إعدادات القص أو إعادة التحسين.'
    : o.settings.facadeMatch
      ? 'ثمرة الواجهات مترابطة حسب التصميم؛ اضغط على قطعة لخياراتها.'
      : 'اضغط على قطعة لخيارات التدوير وشريط الحرف.';
  $('factoryLayoutUnlock').hidden = !o.settings.manualLayoutLocked;
  $('factoryLayoutUndo').hidden =
    !manualLayoutUndo.has(o.id) ||
    JSON.stringify(manualLayoutUndo.get(o.id).after) !== JSON.stringify(o);
  $('factoryLayoutUnlock').onclick = () => {
    try {
      const next = structuredClone(o);
      next.settings.manualLayoutLocked = false;
      saveManualLayout(o, next);
    } catch (e) {
      alert(e.message);
    }
  };
  $('factoryLayoutUndo').onclick = () => {
    try {
      const saved = manualLayoutUndo.get(o.id);
      if (!saved || JSON.stringify(saved.after) !== JSON.stringify(o))
        throw Error('تغير الأمر بعد التعديل اليدوي؛ تعذر التراجع دون فقد تغييرات أحدث.');
      saveManualLayout(o, saved.before, false);
    } catch (e) {
      alert(e.message);
    }
  };
  $('nestAudit').hidden = true;
  let review = $('orderReview');
  if (!review) {
    review = document.createElement('p');
    review.id = 'orderReview';
    sum.before(review);
  }
  review.hidden = !needsRailReissue(o);
  review.textContent = needsRailReissue(o)
    ? '⚠️ أمر قديم يحتاج إعادة إصدار لتصحيح سمك عارضة المكتب. الأبعاد القديمة محفوظة للأرشيف.'
    : '';
  let machining = $('orderMachining');
  if (!machining) {
    machining = document.createElement('div');
    machining.id = 'orderMachining';
    $('sheetVisuals').before(machining);
  }
  const drillRows = o.parts.flatMap((p) =>
    (p.machining || []).map((d) => [
      p.code,
      d.id,
      d.u,
      d.v,
      d.cutU,
      d.cutV,
      d.diameter,
      d.depth,
      d.side,
      d.note,
    ]),
  );
  machining.innerHTML = drillRows.length
    ? '<h3>التخريم — نسخة أمر التصنيع (مم)</h3><p>U/V للوح النهائي، وcutU/cutV للخشب قبل شريط الحرف. تحقق من وجه اللوح قبل التنفيذ.</p><button id="orderDrillingCsv">تصدير التخريم CSV</button><button id="orderDrillingPrint">طباعة التخريم</button><div class="table-scroll"><table><tr>' +
      ['القطعة', 'الثقب', 'U', 'V', 'cutU', 'cutV', 'قطر', 'عمق', 'وجه', 'مرجع']
        .map((h) => '<th>' + h + '</th>')
        .join('') +
      '</tr>' +
      drillRows
        .map(
          (row) =>
            '<tr>' + row.map((v) => '<td>' + escapeHtml(String(v)) + '</td>').join('') + '</tr>',
        )
        .join('') +
      '</table></div>'
    : '';
  if (drillRows.length) {
    $('orderDrillingCsv').onclick = () =>
      download(
        'order-machining.csv',
        '\ufeff' +
          [
            [
              'part',
              'operation',
              'finalU',
              'finalV',
              'cutU',
              'cutV',
              'diameter',
              'depth',
              'side',
              'reference',
            ],
            ...drillRows,
          ]
            .map((row) => row.map(csvEscape).join(','))
            .join('\r\n'),
        'text/csv;charset=utf-8',
      );
    $('orderDrillingPrint').onclick = () =>
      openPrintDocument(
        '<h1>' + escapeHtml(o.code) + '</h1>' + machining.querySelector('.table-scroll').innerHTML,
      );
  }
  let hardware = $('orderAccessories');
  if (!hardware) {
    hardware = document.createElement('div');
    hardware.id = 'orderAccessories';
    $('sheetVisuals').before(hardware);
  }
  hardware.innerHTML = o.accessories?.length
    ? '<h3>إكسسوارات أمر التصنيع — نسخة محفوظة</h3><div class="table-scroll"><table><tr><th>الكود والبند</th><th>المقاس مم</th><th>الكمية</th><th>الوحدة</th><th>سعر الوحدة</th><th>الإجمالي</th></tr>' +
      o.accessories
        .map(
          (a) =>
            '<tr><td>' +
            escapeHtml(a.code + ' · ' + a.name) +
            '</td><td>' +
            ((a.lengthMm ?? '—') + (a.sizing === 'represented' ? ' (عمق الصندوق)' : '')) +
            '</td><td>' +
            a.quantity +
            '</td><td>' +
            (a.unit === 'pair' ? 'زوج' : 'قطعة') +
            '</td><td>' +
            (a.price === null ? 'غير محدد' : a.price) +
            '</td><td>' +
            (a.total === null ? 'غير محدد' : a.total) +
            '</td></tr>',
        )
        .join('') +
      '</table></div>'
    : '';
  if (!sheets.length) {
    sum.textContent = 'لا توجد خطة قص لهذا الأمر بعد. اختر مقاس اللوح ثم اضغط «توزيع القطع».';
    $('sheetVisuals').innerHTML = '';
    return;
  }
  let area = sheets.reduce((v, s) => v + s.placements.reduce((z, x) => z + x.L * x.W, 0), 0),
    total = sheets.reduce((v, s) => v + s.L * s.W, 0);
  sum.textContent = `${sheets.length} ألواح · ${sheets.reduce((z, s) => z + s.placements.length, 0)} قطعة موزعة · استغلال مساحي ${((area / total) * 100 || 0).toFixed(1)}% (يشمل هوامش وأماكن غير مستخدمة ضمن نسبة الفاقد) · الوضع: ${o.settings?.mode === 'economy' ? 'تفضيل بواقي أقل تجزئة عند التعادل' : 'تفضيل عدد القصات عند التعادل'} · القصات المستقيمة: ${sheets.reduce((z, s) => z + (s.cuts || []).length, 0)} · راجع خطوات القص بالورشة.`;
  if (o.settings?.engineVersion === 2) {
    const m = planMetrics(sheets, o.settings);
    sum.textContent += ` · بواقي كلا ضلعيها ≥ ${factoryLength(o.settings.offcutMin || 100)}: ${(m.reusableArea / 1e6).toFixed(3)} م² · معيار المقاسات المتعددة: ${{ area: 'المساحة ثم العدد', count: 'العدد ثم المساحة', cost: 'التكلفة ثم المساحة' }[o.settings.objective] || 'المساحة ثم العدد'}`;
  }
  const partByCode = new Map(o.parts.map((p) => [p.code, p]));
  $('sheetVisuals').innerHTML = sheets
    .map((sh) => {
      const maxWidth = 900,
        scale = Math.min(maxWidth / sh.L, 430 / sh.W),
        sw = sh.L * scale,
        shh = sh.W * scale;
      return `<div class="card"><h3>لوح ${sh.id} · ${escapeHtml(sh.material)} · سمك ${factoryLength(sh.T)} · ${factorySize(sh.L, sh.W)}</h3><p>مقاس المخزون: ${escapeHtml(sh.stockId || 'standard')} · عروق اللوح: ${sh.grain === 'W' ? 'باتجاه W ↓' : sh.grain === 'free' ? 'بدون عروق' : 'باتجاه L →'}${sh.cost != null ? ` · تكلفة اللوح: ${sh.cost}` : ''}</p><div style="overflow:auto"><svg viewBox="0 0 ${sw + 3} ${shh + 3}" width="${sw + 3}" height="${shh + 3}" style="max-width:none;background:#f7ead8;border:1px solid #b48f64">${sh.placements.map((p, i) => `<rect data-nest-part="${escapeHtml(p.code)}" x="${(p.x * scale).toFixed(2)}" y="${(p.y * scale).toFixed(2)}" width="${(p.L * scale).toFixed(2)}" height="${(p.W * scale).toFixed(2)}" fill="${i % 2 ? '#dab17f' : '#c59b66'}" stroke="#755333" stroke-width=".8"><title>${escapeHtml(p.code)} · ${escapeHtml(partByCode.get(p.code)?.name || '')} · ${factorySize(p.L, p.W)}</title></rect>${manufacturingPieceMarks(partByCode.get(p.code), p, scale)}${nestingLabel(partByCode.get(p.code), p, scale, 'screen' + sheets.indexOf(sh) + '-' + i, factoryDisplayUnit)}`).join('')}</svg></div><p class="muted">الخط الأخضر = شريط حرف. الخط الأزرق المتقطع = مجرى حفر مؤكد البيانات (إن وُجد). الخطان منفصلان حتى لو كان المجرى بجوار الحرف. المجاري غير محددة الموضع لا تُرسم تخميناً.</p><p class="muted">خطة قص مقترحة بنظام القص المستقيم المتتابع. المقاسات داخل القطع: أفقي × رأسي حسب الرسم، بالـ${unitLabel(factoryDisplayUnit)}. ابدأ بتشذيب ${factoryLength(o.settings.trim)} من كل حد؛ القصات أدناه تبدأ من المساحة الداخلية بعد التشذيب. سلاح القطع ${factoryLength(o.settings.kerf)}. قد يخرج السلاح عن الحد الخارجي عند إزالة شريحة أضيق منه. تسلسل المراحل أدناه للمراجعة فقط ويحتاج تأكيد على المنشار الفعلي.</p>${sh.cuts?.length ? `<details><summary>عرض ترتيب القصات المقترح (${sh.cuts.length})</summary><ol>${sh.cuts.map((c, i) => `<li>قص ${i + 1}: ${c.axis === 'V' ? 'طولي' : 'عرضي'} عند ${factoryLength(c.at)} — من (${factoryNumber(c.x)}، ${factoryNumber(c.y)}) ${unitLabel(factoryDisplayUnit)} — طول التمريرة ${factoryLength(c.length)}</li>`).join('')}</ol></details>` : ''}</div>`;
    })
    .join('');
  $('sheetVisuals')
    .querySelectorAll('[data-nest-part]')
    .forEach(
      (r) =>
        (r.onclick = () => {
          if ($('optimizeSheets').disabled)
            return alert('انتظر انتهاء التوزيع الحالي أو أوقفه أولًا.');
          factoryLayout.open(r.dataset.nestPart);
        }),
    );
}
function csvEscape(v) {
  return '"' + String(v ?? '').replace(/"/g, '""') + '"';
}
$('factoryExportCsv').onclick = () => {
  if (needsRailReissue(activeOrder()))
    return alert(
      'أصدر أمرًا جديدًا بعد تصحيح عارضة المكتب؛ البيانات القديمة محفوظة في نسخة المشاريع JSON.',
    );
  let rows = filteredFactoryRows();
  if (!rows.length) return alert('لا توجد قطعيات في الفلتر الحالي.');
  let data = [
    [
      'الكود',
      'الوحدة',
      'اسم القطعة',
      'مطلوب قص',
      'طول القص مم',
      'عرض القص مم',
      'سمك مم',
      'الخامة',
      'اتجاه العروق',
      'أعلى',
      'أسفل',
      'يسار',
      'يمين',
      'سمك الشريط مم',
      'تعليمات',
      'التخريم المسجل',
      'الوصلة',
    ],
  ];
  for (let p of rows)
    data.push([
      p.code,
      p.unitName,
      p.name,
      p.cut ? 'نعم' : 'لا',
      p.L,
      p.W,
      p.T,
      p.material,
      p.grain,
      p.edges.top ? 1 : 0,
      p.edges.bottom ? 1 : 0,
      p.edges.left ? 1 : 0,
      p.edges.right ? 1 : 0,
      p.edgeMm,
      p.operations.join(' | '),
      JSON.stringify(p.machining || []),
      JSON.stringify(p.joint || null),
    ]);
  if (rows.some((p) => p.grainMatch)) {
    data[0].push('مجموعة العروق', 'تسلسل المجموعة', 'محور المجموعة');
    rows.forEach((p, i) =>
      data[i + 1].push(
        p.grainMatch?.id || '',
        p.grainMatch ? p.grainMatch.index + 1 : '',
        p.grainMatch?.axis || '',
      ),
    );
  }
  if (rows.some((p) => p.facadeMatch)) {
    data[0].push('مجموعة ثمرة الواجهة', 'مؤشر الواجهة', 'موضع الخام L مم', 'موضع الخام W مم');
    rows.forEach((p, i) =>
      data[i + 1].push(
        p.facadeMatch?.id || '',
        p.facadeMatch ? p.facadeMatch.index + 1 : '',
        p.facadeMatch?.x ?? '',
        p.facadeMatch?.y ?? '',
      ),
    );
  }
  download(
    'manufacturing-parts-v101.csv',
    '\ufeff' + data.map((row) => row.map(csvEscape).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  );
};
// Code39 barcode: each barcode encodes the permanent printed part code without external libraries.
const code39 = {
  0: 'nnnwwnwnn',
  1: 'wnnwnnnnw',
  2: 'nnwwnnnnw',
  3: 'wnwwnnnnn',
  4: 'nnnwwnnnw',
  5: 'wnnwwnnnn',
  6: 'nnwwwnnnn',
  7: 'nnnwnnwnw',
  8: 'wnnwnnwnn',
  9: 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '*': 'nwnnwnwnn',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
};
function barcodeSvg(value) {
  let code = '*' + String(value).toUpperCase() + '*',
    x = 4,
    rects = '';
  for (let c of code) {
    let pattern = code39[c];
    if (!pattern) continue;
    for (let i = 0; i < 9; i++) {
      let w = pattern[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) rects += `<rect x="${x}" y="2" width="${w}" height="34" fill="#111"/>`;
      x += w;
    }
    x += 1;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 3} 38" width="100%" height="42" preserveAspectRatio="none" style="max-width:100%">${rects}</svg>`;
}
function openPrintDocument(html) {
  let win = window.open('', '_blank');
  if (!win) return alert('اسمح بالنوافذ المنبثقة من المتصفح لطباعة الأوراق.');
  win.document.write(
    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>أوراق التصنيع</title><style>body{font:12px Tahoma,Arial,sans-serif;color:#111;margin:10mm}h1{font-size:20px}.page{break-inside:avoid;margin:8px;padding:12px;border:1px solid #666}.labels{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.label{border:1px solid #222;padding:10px;min-height:125px;break-inside:avoid}.code{direction:ltr;font:bold 16px monospace;display:block;text-align:left}.meta{font-size:11px;margin:5px 0}.edges{background:#f3f3f3;padding:4px}.sheet{max-width:100%;height:auto}button{display:none}@media print{.page{break-inside:avoid}@page{margin:10mm}}.unit-thumb{height:145px;border-radius:9px;background:#f3f5f8;display:flex;justify-content:center;align-items:center;margin-bottom:10px}.unit-thumb svg{height:100%;max-width:100%}.factory-filter-th{position:relative;white-space:nowrap}.factory-filter-th .mini{padding:3px 6px}.factory-filter-pop{position:absolute;top:100%;right:0;z-index:120;background:white;border:1px solid #a6b5ca;box-shadow:0 12px 30px #0003;border-radius:9px;padding:10px;width:240px;max-height:330px;overflow:auto;text-align:right;white-space:normal}.factory-filter-pop label{display:flex;gap:5px;align-items:center;margin:5px 0;font-weight:normal}.factory-filter-pop input[type=checkbox]{width:auto}.factory-filter-pop input[type=text]{width:100%}</style></head><body>' +
      html +
      '</body></html>',
  );
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
}
$('factoryPrint').onclick = () => {
  if (needsRailReissue(activeOrder()))
    return alert('أصدر أمرًا جديدًا قبل طباعة تصنيع عارضة المكتب المصححة.');
  let o = activeOrder();
  if (!o) return;
  let rows = filteredFactoryRows().filter((p) => p.cut);
  if (!rows.length) return alert('لا توجد قطع مطلوبة بالفلتر الحالي');
  let html =
    `<h1>ملصقات قطع · ${escapeHtml(o.projectName)} / ${o.code} · المقاسات بالـ${unitLabel(factoryDisplayUnit)}</h1><p>تنبيه: تعليمات الحفر مراجعة أولية وليست رسومات ثقوب معتمدة؛ الملصقات تحتوي باركود Code39 يمكن قراءته بعد الطباعة بجهاز متوافق.</p><div class="labels">` +
    rows
      .map((p) => {
        let edges = Object.entries(p.edges)
          .filter(([k, v]) => v)
          .map(([k]) => ({ top: 'أعلى', bottom: 'أسفل', left: 'يسار', right: 'يمين' })[k]);
        return `<div class="label"><span class="code">${escapeHtml(p.code)}</span>${barcodeSvg(p.code)}<b>${escapeHtml(p.name)}</b><div class="meta">${escapeHtml(p.unitName)} · ${escapeHtml(p.material)} · سمك ${factoryLength(p.T)}</div><div><strong>مقاس القص: ${factorySize(p.L, p.W)}</strong></div><div>المقاس النهائي: ${factorySize(p.finalL, p.finalW)}</div><div class="edges">الشريط: ${escapeHtml(edges.join('، ') || 'بدون')} · ${factoryLength(p.edgeMm)} · عروق ${p.grain === 'L' ? 'طولي' : p.grain === 'W' ? 'عرضي' : 'غير مهم'}</div><small>عمليات: ${escapeHtml(p.operations.join('؛ ') || 'قص فقط')}${p.grainMatch ? ' · مجموعة عروق ' + escapeHtml(p.grainMatch.id) + ' / ' + (p.grainMatch.index + 1) + ' من ' + p.grainMatch.count : ''}</small></div>`;
      })
      .join('') +
    '</div>';
  openPrintDocument(html);
};
$('factorySheetPrint').onclick = () => {
  let o = activeOrder();
  if (!o?.layouts?.length) return alert('وزع القطع أولاً.');
  const checked = preflightNesting(o);
  if (!checked.ok)
    return alert('لا يمكن تصدير خطة القص: ' + checked.issues.map((e) => e.message).join(' | '));
  try {
    if (!sameCutSettings(saveOrderSettings(), o.settings))
      return alert('إعدادات القص تغيّرت؛ أعد توزيع الألواح قبل تصدير الخطة.');
  } catch (e) {
    return alert(e.message);
  }

  openPrintDocument(sheetPrint(o, factoryDisplayUnit));
};

function freeSaved() {
  return repository.readCollection(storageKeys.free);
}
const sourceControls = createSourceControls({
  element: $,
  captureSession: () => ({
    data: snapshot(),
    identity: {
      id: savedId,
      name: savedName,
      projectId: currentProjectId,
      unitCode: currentProjectUnitId,
    },
    past: clone(history.past),
    future: clone(history.future),
    selectedId,
    hidden: [...hiddenIds],
    opened: [...openedIds],
    rotation: { ...rotation },
    hideFaces,
    hideBack,
    exploded,
    dimensions,
    ghostBody,
    active: activeWorkspace,
    parts,
    error,
  }),
  restoreSession: (s) => {
    applyDesign(s.data);
    savedId = s.identity.id;
    savedName = s.identity.name;
    currentProjectId = s.identity.projectId;
    currentProjectUnitId = s.identity.unitCode;
    parts = s.parts;
    error = s.error;
    history.past = s.past;
    history.future = s.future;
    selectedId = s.selectedId;
    hiddenIds = new Set(s.hidden);
    openedIds = new Set(s.opened);
    rotation = s.rotation;
    hideFaces = s.hideFaces;
    hideBack = s.hideBack;
    exploded = s.exploded;
    dimensions = s.dimensions;
    ghostBody = s.ghostBody;
    activeWorkspace = s.active;
    updateHistory();
  },
  openDocument,
  snapshot,
  getError: () => error,
});
const freeStudio = createFreeStudio({
  pickerSources: catalogSources,
  element: $,
  show,
  repository,
  download,
  catalogStore: catalogPanel.store,
  openCatalog: () => show('materials'),
  sourceControls,
  onSaveProject: saveProjectUnit,
  onProject: () => {
    const a = projectsStore();
    if (!a.length) return alert('أنشئ مشروعًا أولاً من صفحة المشاريع.');
    const answer = prompt(
      'اختر رقم المشروع:\n' + a.map((p, i) => i + 1 + '. ' + p.name).join('\n'),
      '1',
    );
    const p = a[Number(answer) - 1];
    if (p) addCurrentToProject(p.id);
  },
});
let factoryRoomScope = null,
  roomReturn = null;
const roomReturnButton = document.createElement('button');
roomReturnButton.id = 'roomReturn';
roomReturnButton.textContent = 'حفظ الوحدة والعودة للمساحة';
roomReturnButton.hidden = true;
$('workspaceProject').after(roomReturnButton);
roomReturnButton.onclick = () => {
  const link = freeStudio.projectIdentity();
  if (
    roomReturn &&
    link?.projectId === roomReturn.pid &&
    link?.unitCode === roomReturn.code &&
    saveProjectUnit()
  )
    roomWorkspace.returnTo(roomReturn.pid, roomReturn.rid, roomReturn.code);
};
function catalogSources() {
  return [
    ...templates.map((t) => ({
      id: 'template:' + t[1],
      name: t[2],
      category: t[0],
      template: t[1],
      data: () => createCatalogTemplate(t[1], readKitchen(repository)),
    })),
    ...customLibrary().map((t) => ({
      id: 'custom:' + t.id,
      name: 'قوالبي · ' + t.name,
      category: t.category || t.data.category,
      template: t.data.template,
      data: () => clone(t.data),
    })),
    ...savedItems().map((t) => ({
      id: 'saved:' + t.id,
      name: 'محفوظ · ' + t.name,
      category: t.data.category,
      template: t.data.template,
      data: () => clone(t.data),
    })),
    ...freeSaved().map((t) => ({
      id: 'free:' + t.id,
      name: 'تصميم حر · ' + t.name,
      category: t.category || t.state.sourceDocument?.category,
      template: t.state.sourceDocument?.template,
      data: () => ({ documentType: 'free', state: clone(t.state) }),
    })),
    ...projectsStore().flatMap((p) =>
      p.units.map((u) => ({
        id: 'project:' + p.id + ':' + u.code,
        name: p.name + ' · ' + u.code + ' · ' + u.name,
        category: u.data.category || u.data.state?.sourceDocument?.category,
        template: u.data.template || u.data.state?.sourceDocument?.template,
        data: () => clone(u.data),
      })),
    ),
  ].map((s) => ({ ...s, data: () => catalogDocument(s.data(), catalogPanel.store.read()) }));
}
const roomWorkspace = mountRoomWorkspace({
  catalog: () => catalogPanel.store.read(),
  example: (identity) =>
    createKitchenExample(identity, catalogPanel.store.read(), readKitchen(repository)),
  element: $,
  repository,
  show,
  readProjects: projectsStore,
  writeProjects: persistProjects,
  download,
  sources: catalogSources,
  prepare: (data) => catalogDocument(validateWorkspaceDocument(data), catalogPanel.store.read()),
  editUnit: (pid, code, rid) => {
    roomReturn = { pid, code, rid };
    openProjectUnit(pid, code);
    roomReturnButton.hidden = false;
  },
  onFactory: (pid, rid, codes) => {
    show('factory');
    factoryRoomScope = { projectId: pid, roomId: rid };
    $('factoryProject').value = pid;
    renderFactorySelection();
    $('factoryUnits')
      .querySelectorAll('[data-funit]')
      .forEach((e) => (e.checked = codes.includes(e.dataset.funit)));
  },
});
const roomHomeButton = document.createElement('button');
roomHomeButton.id = 'roomsBtn';
roomHomeButton.className = 'choice';
roomHomeButton.innerHTML =
  '▧ تصميم المساحة والمطبخ<span>غرفة ثلاثية الأبعاد · المكتبة · المشاريع والتصنيع</span>';
$('projectsBtn').after(roomHomeButton);
roomHomeButton.onclick = () => show('rooms');
saveWorkspaceDraft = freeStudio.flushDraft;
function freeRender() {
  try {
    freeStudio.refreshCatalog();
    freeStudio.render();
    const link = freeStudio.projectIdentity();
    roomReturnButton.hidden = !(
      roomReturn &&
      link?.projectId === roomReturn.pid &&
      link?.unitCode === roomReturn.code
    );
  } catch (e) {
    alert(e.message);
  }
}
function freeSync() {
  freeStudio.render(true);
}
const workspace = $('orderWorkspace');
if (workspace && workspace.children.length > 1) {
  workspace.insertBefore(workspace.children[1], workspace.children[0]);
}
loadTemplate('base2', true);
updateHistory();
show('home');

// Test diagnostics are stripped from the distributed build.
if (__FDS_TEST__)
  globalThis.__fdsTest = {
    loadTemplate,
    openDocument,
    restore,
    snapshot,
    rebuild,
    collectUnitCuts,
    show,
    selectPart,
    runChecks,
    read: () => ({
      document: snapshot(),
      parts,
      error,
      selectedId,
      hidden: [...hiddenIds],
      opened: [...openedIds],
      currentProjectId,
      currentProjectUnitId,
      savedName,
      history: { past: history.past.length, future: history.future.length },
      ...freeStudio.read(),
      projected,
    }),
    edit(fn) {
      fn({
        model,
        bayTiers,
        partConfig,
        overrides,
        cutExcluded,
        deletedParts,
        freeState: freeStudio.read().freeState,
      });
      rebuild();
    },
    freeSync,
    freeAdd: freeStudio.add,
    readProjects: projectsStore,
    readRoom: () => roomWorkspace.read(),
  };
