import { slidingDefaults } from '../engine/sliding-front.js';
import { addCellShelves } from '../engine/free-layout.js';
import {
  generalManufacturing,
  transitionCellManufacturing,
  localDefaults,
  manufacturingFields,
  applyGeneralManufacturing,
} from '../application/manufacturing-settings.js';
import { cellConfigurations } from '../engine/cell-configuration.js';
export function mountSettingsOrganization({
  element: $,
  read,
  ids,
  preview,
  catalogStore,
  liveCell,
}) {
  const make = (tag, text) => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    return e;
  };
  const hide = (id) => {
    const e = $(id);
    if (e) (e.closest('label') || e.closest('.field') || e).hidden = true;
  };
  const general = make('div');
  general.className = 'card';
  general.id = 'organizedManufacturing';
  const detail = make('details'),
    title = make('summary', '4. إعدادات التصنيع العامة');
  title.style.fontWeight = '700';
  detail.append(title);
  general.append(detail);
  const info = make(
    'p',
    'تُطبق الحقول التي غيّرتها فقط. القيم المختلفة في الخلايا تُحفظ كتخصيصات؛ القيمة المطابقة للعام تتبعه. لا يتغير التصميم قبل التطبيق والمعاينة.',
  );
  info.className = 'notice';
  detail.append(info);
  const fields = new Map(),
    dirty = new Set(),
    groups = {};
  for (const [key, text] of Object.entries({
    front: 'الواجهات والخلوصات',
    drawer: 'قواعد تصنيع الأدراج',
    shelf: 'الأرفف والتقسيمات الداخلية',
    legacy: 'سماكات قديمة بدون خامات',
  })) {
    const d = make('details');
    d.open = true;
    d.append(make('summary', text));
    detail.append(d);
    groups[key] = d;
  }
  const extra = {
    shelfRecess: ['ارتداد الأرفف والقواطيع من الأمام مم', 'freeFrontRecess'],
    shelfType: ['نوع الأرفف الافتراضي', 'workspaceShelfType'],
    FT: ['سمك الواجهة — للتصميم غير المرتبط بخامة', 'freeCellThickness'],
    drawerT: ['سمك صندوق الدرج — بدون خامة', 'freeCellDrawerT'],
    drawerBottomT: ['سمك قاع الدرج — بدون خامة', 'freeCellBottomT'],
  };
  for (const [key, [text, id]] of Object.entries({ ...manufacturingFields, ...extra })) {
    const label = make('label', text),
      source = $(id),
      input = source.cloneNode(true);
    input.id = 'general_' + key;
    input.removeAttribute('readonly');
    if (key === 'mount') input.querySelector('option[value="overlay"]')?.remove();
    label.append(input);
    (key.startsWith('shelf')
      ? groups.shelf
      : ['FT', 'drawerT', 'drawerBottomT'].includes(key)
        ? groups.legacy
        : key.startsWith('drawer') || key === 'slideClearance'
          ? groups.drawer
          : groups.front
    ).append(label);
    fields.set(key, input);
    input.onchange = () => {
      dirty.add(key);
      if (key === 'drawerBottomMode' && input.value === 'groove') {
        const groove = fields.get('drawerBottomGroove');
        if (!Number(groove.value)) groove.value = 8;
        dirty.add('drawerBottomGroove');
      }
      generalVisibility();
    };
  }
  function generalVisibility() {
    fields.get('drawerBottomGroove').closest('label').hidden =
      fields.get('drawerBottomMode').value !== 'groove';
    fields.get('drawerBottomRise').closest('label').hidden =
      fields.get('drawerBottomMode').value === 'under';
  }
  const resetLabel = make('label'),
    reset = make('input');
  reset.type = 'checkbox';
  reset.id = 'resetManufacturingCustom';
  resetLabel.append(reset, ' إرجاع التخصيصات للقيم العامة للحقول المعدلة');
  detail.append(resetLabel);
  const apply = make('button', 'معاينة تطبيق إعدادات التصنيع على الوحدة');
  apply.id = 'generalManufacturingApply';
  apply.onclick = () => {
    try {
      if (!dirty.size) throw Error('غيّر إعدادًا أولًا.');
      const patch = Object.fromEntries(
        [...dirty].map((k) => {
          const e = fields.get(k);
          let v = e.tagName === 'SELECT' ? e.value : Number(e.value);
          if (k === 'mount' && v === 'full-overlay') v = 'overlay';
          return [k, v];
        }),
      );
      preview(
        applyGeneralManufacturing(read(), patch, reset.checked),
        'تطبيق القواعد العامة مع مراجعة التخصيصات',
      );
    } catch (e) {
      alert(e.message);
    }
  };
  detail.append(apply, $('workspaceSaveDefaults'), $('workspaceLoadDefaults'));
  const assembly = $('workspaceBodyApply').closest('.card');
  assembly.after(general);
  // Retain hidden adapters for compatibility with existing isolated native controllers.
  for (const id of [
    'freeT',
    'freeB',
    'fpGrain',
    'fpMaterial',
    'fpEdges',
    'freeFitDepth',
    'freeClearancesApply',
    'freeCellHeights',
    'freeCellShelfRecess',
    'freeCellShelfCount',
    'freeCellShelvesApply',
    'redistributeShelves',
    'freeFrontRecess',
  ]) {
    if (
      [
        'fpEdges',
        'freeFitDepth',
        'freeClearancesApply',
        'freeCellShelvesApply',
        'redistributeShelves',
      ].includes(id)
    )
      $(id).hidden = true;
    else hide(id);
  }
  const woodBody =
    $('assemblyMaterials').querySelector(':scope > details') || $('assemblyMaterials');
  woodBody.append($('freeE').closest('.field'));
  const legacy = make('details');
  legacy.append(make('summary', 'سماكات التصميم القديم بدون خامات'));
  legacy.append($('freeT').closest('.field'), $('freeB').closest('.field'));
  ($('assemblyMaterials').querySelector(':scope > details') || $('assemblyMaterials')).append(
    legacy,
  );
  $('appearanceCard').querySelector('h2').textContent = 'إعدادات العرض البصرية';
  for (const p of $('appearanceCard').querySelectorAll('p'))
    p.textContent =
      'حجم العروق للعرض فقط؛ الخامات والسماكات من خامات الخشب، واتجاه القص من ضبط القطعة.';
  for (const selector of [
    '.appearance-targets',
    '#appearanceTargetName',
    '#appearanceSamples',
    '#appearanceMatch',
  ])
    $('appearanceCard').querySelector(selector).hidden = true;
  const woodAnchor = document.createComment('physical wood editor');
  $('assemblyMaterials').before(woodAnchor);
  $('appearanceDialog').addEventListener('close', () => woodAnchor.after($('assemblyMaterials')));
  $('appearanceOpen').textContent = 'خامات الخشب';
  $('appearanceOpen').onclick = () => {
    $('assemblyMaterials').querySelector('details').open = true;
    if (document.body.classList.contains('design-fullscreen')) {
      $('appearanceDialog').append($('assemblyMaterials'));
      $('appearanceDialog').showModal();
    } else $('assemblyMaterials').scrollIntoView({ block: 'center' });
  };
  // A single addition editor with a visible target, distinct from existing source shelf counts.
  const add = $('freeAddShelves').closest('.card'),
    addBody = add.querySelector(':scope > details') || add;
  add.querySelector('h2').textContent = '5. إضافة ألواح وتقسيمات';
  const scopeField = $('freeSpaceTarget').closest('.field');
  const addSummary = addBody.querySelector(':scope > summary');
  if (addSummary) addSummary.after(scopeField);
  else addBody.prepend(scopeField);
  $('freeShelfCount').value = $('freeCellShelfCount').value;
  $('freeShelfCount').closest('.field').querySelector('label').textContent =
    'عدد الأرفف الجديدة في النطاق المحدد';
  const addCustom = make('label'),
    addToggle = make('input');
  addToggle.type = 'checkbox';
  addToggle.id = 'customShelfAddition';
  addCustom.append(addToggle, ' تخصيص ارتداد الأرفف الجديدة');
  const addRecess = $('freeCellShelfRecess').closest('label');
  addBody.append(addCustom, addRecess);
  addToggle.onchange = () => {
    addRecess.hidden = !addToggle.checked;
  };
  const addShelves = $('freeAddShelves').onclick;
  $('freeAddShelves').onclick = () => {
    if (!addToggle.checked) return addShelves();
    try {
      const target = $('freeSpaceTarget').value;
      if (!target) throw Error('اختر خلية لتخصيص أرففها الجديدة.');
      preview(
        addCellShelves(
          { ...read(), interiorVersion: 1 },
          target,
          Number($('freeShelfCount').value),
          Number($('freeCellShelfRecess').value),
        ),
        'إضافة أرفف بارتداد مخصص',
      );
    } catch (e) {
      alert(e.message);
    }
  };
  $('freeAddShelves').after($('redistributeShelves'));
  $('redistributeShelves').hidden = false;
  $('redistributeShelves').onclick = () => {
    $('freeCellShelfCount').value = $('freeShelfCount').value;
    window.dispatchEvent(new Event('fds-redistribute-request'));
  };
  const cells = $('freeCellMode').closest('.card'),
    cellBody = cells.querySelector(':scope > details') || cells;
  cells.querySelector('h2').textContent = '6. إعدادات الخلية المختارة';
  const topology = make('details');
  topology.id = 'selectedCellTopology';
  topology.append(make('summary', 'مقاسات وتقسيم الخلايا القائمة'));
  topology.append($('unitDivisionSettings'));
  cellBody.append(topology);
  const locks = $('advCellW').closest('details');
  cellBody.append(locks);
  // Future-template preferences are not current-unit edits.
  const prefs = make('details');
  prefs.append(make('summary', 'إعدادات المكتبة والقوالب الجديدة'));
  const kitchen = [...$('free').querySelectorAll('summary')].find(
    (e) => e.textContent === 'افتراضيات قوالب المطبخ الأصلية',
  )?.parentElement;
  if (kitchen) prefs.append(kitchen);
  $('workspaceCatalog').closest('.card').append(prefs);
  // One body/overall depth editor next to unit dimensions.
  $('freeD').closest('.field').hidden = true;
  $('freeD')
    .closest('.two')
    .after(
      $('depthInputMode').closest('label'),
      $('woodDepthValue').closest('label'),
      $('woodDepthApply'),
      $('woodDepthInfo'),
    );
  $('woodDepthValue').closest('label').firstChild.textContent = 'العمق مم';
  // One physical catalogue selector for both one and many parts.
  const oldBatch = $('batchMaterial'),
    batch = make('select');
  batch.id = 'batchMaterial';
  oldBatch.replaceWith(batch);
  batch.onchange = () => {
    $('workspaceMaterial').value = batch.value;
    $('workspaceMaterial').dispatchEvent(new Event('change'));
  };
  let signature = '',
    localControls = [];
  for (const [key, [text, id]] of Object.entries(manufacturingFields)) {
    if (key === 'faceGap') continue;
    const field = $(id).closest('label'),
      row = make('label'),
      toggle = make('input'),
      status = make('span');
    toggle.type = 'checkbox';
    toggle.dataset.customSetting = key;
    row.append(toggle, status);
    field.before(row);
    toggle.onchange = () => {
      field.hidden = !toggle.checked;
      if (!toggle.checked) {
        const mode = $('freeCellMode').value,
          d = localDefaults(read(), mode),
          map = {
            mount: 'mount',
            G: 'gap',
            doorGap: 'betweenGap',
            slideClearance: 'slide',
            drawerDepth: 'depth',
            drawerRearClearance: 'rear',
            drawerTopOffset: 'topOffset',
            drawerBottomOffset: 'bottomOffset',
            drawerBottomMode: 'bottomMode',
            drawerBottomGroove: 'bottomGroove',
            drawerBottomRise: 'bottomRise',
          };
        $(id).value = d[map[key]];
        $(id).dispatchEvent(new Event('change', { bubbles: true }));
        $('freeCellApply').click();
      }
    };
    localControls.push({ key, id, field, row, toggle, status });
  }
  const innerControls = [];
  for (const [suffix, key] of Object.entries({
    Slide: 'slideClearance',
    Rear: 'drawerRearClearance',
    Top: 'drawerTopOffset',
    Bottom: 'drawerBottomOffset',
    BottomMode: 'drawerBottomMode',
    BottomGroove: 'drawerBottomGroove',
    BottomRise: 'drawerBottomRise',
  })) {
    const e = $('advInner' + suffix),
      field = e.closest('label'),
      row = make('label'),
      toggle = make('input'),
      text = make('span');
    toggle.type = 'checkbox';
    row.append(toggle, text);
    field.before(row);
    toggle.onchange = () => {
      field.hidden = !toggle.checked;
      if (!toggle.checked) {
        e.value = generalManufacturing(read())[key];
        $('advInnerApply').click();
      }
    };
    innerControls.push({ e, field, row, toggle, text, key });
  }
  $('freeCellBottomMode').addEventListener('change', () => {
    if ($('freeCellBottomMode').value === 'groove' && !Number($('freeCellBottomGroove').value))
      $('freeCellBottomGroove').value = 8;
  });
  const cellShelfBox = make('details');
  cellShelfBox.id = 'cellShelfAddition';
  cellShelfBox.append(make('summary', 'إضافة أرفف داخل الخلية'));
  const countLabel = make('label', 'عدد الأرفف الجديدة'),
    count = make('input');
  count.id = 'cellShelfCount';
  count.type = 'number';
  count.min = 1;
  count.max = 20;
  count.value = 1;
  countLabel.append(count);
  const recessLabel = make('label', 'ارتداد الأرفف عن الواجهة مم'),
    recess = make('input');
  recess.id = 'cellShelfRecess';
  recess.type = 'number';
  recess.min = 0;
  recess.value = generalManufacturing(read()).shelfRecess ?? 0;
  recessLabel.append(recess);
  const addCellButton = make('button', 'معاينة إضافة الأرفف للخلية');
  addCellButton.id = 'cellShelfAdd';
  addCellButton.onclick = () => {
    $('freeCellShelfCount').value = count.value;
    $('freeCellShelfRecess').value = recess.value;
    $('freeCellShelvesApply').click();
  };
  cellShelfBox.append(countLabel, recessLabel, addCellButton);
  cellBody.append(cellShelfBox);
  $('freeCellApply').textContent = 'معاينة تغيير نوع التجهيز أو عدده';
  const liveIds = new Set([
    ...Object.values(manufacturingFields).map((v) => v[1]),
    'freeCellHinge',
    'freeCellHandle',
    'freeCellHandleSize',
    'freeCellHandlePosition',
    'freeCellHeights',
    ...Object.keys(slidingDefaults),
    'slidingReference',
  ]);
  cells.addEventListener('change', (e) => {
    if (!liveIds.has(e.target.id)) return;
    const mode = $('freeCellMode').value,
      configs = ids().flatMap((id) => cellConfigurations(read(), id));
    if (configs.length && configs.every((c) => c.mode === mode && c.mode !== 'open')) liveCell?.();
  });
  $('advInnerBottomMode').addEventListener('change', () => refresh());
  $('freeCellMode').addEventListener('change', () => {
    const state = read(),
      prior = ids().flatMap((id) => cellConfigurations(state, id)),
      mode = $('freeCellMode').value;
    const configs = prior.map((c) => transitionCellManufacturing(state, c, mode));
    const map = {
      mount: 'mount',
      G: 'gap',
      doorGap: 'betweenGap',
      slideClearance: 'slide',
      drawerDepth: 'depth',
      drawerRearClearance: 'rear',
      drawerTopOffset: 'topOffset',
      drawerBottomOffset: 'bottomOffset',
      drawerBottomMode: 'bottomMode',
      drawerBottomGroove: 'bottomGroove',
      drawerBottomRise: 'bottomRise',
    };
    for (const [key, [, id]] of Object.entries(manufacturingFields))
      if (
        key !== 'faceGap' &&
        configs.length &&
        configs.every((c) => c[map[key]] === configs[0][map[key]])
      )
        $(id).value = configs[0][map[key]];
    refresh();
  });
  for (const card of $('free').querySelectorAll('.grid .card')) {
    const fold = card.querySelector(':scope > details[data-section]');
    if (fold) for (const node of [...card.childNodes]) if (node !== fold) fold.append(node);
  }
  function refresh() {
    const state = read(),
      m = generalManufacturing(state),
      sig = JSON.stringify(state);
    if (sig !== signature) {
      signature = sig;
      dirty.clear();
      reset.checked = false;
      for (const [k, e] of fields) {
        e.value =
          k === 'mount' && m[k] === 'overlay'
            ? 'full-overlay'
            : (m[k] ?? (k === 'drawerBottomGroove' ? 8 : ''));
        e.closest('label').hidden =
          !!state.materialSet && ['FT', 'drawerT', 'drawerBottomT'].includes(k);
      }
    }
    generalVisibility();
    groups.legacy.hidden = !!state.materialSet;
    $('unitManufacturingSettings').hidden = true;
    $('workspaceFinish').closest('label').hidden = true;
    hide('freeCellHeights');
    hide('freeFrontRecess');
    $('freeClearancesApply').hidden = true;
    $('freeFitDepth').hidden = true;
    $('fpEdges').hidden = true;
    for (const c of innerControls) {
      const custom = String(c.e.value) !== String(m[c.key]);
      c.toggle.checked = custom;
      c.text.textContent =
        ' تخصيص الدرج الداخلي — ' +
        manufacturingFields[c.key][0] +
        ' (' +
        (custom ? 'محلي' : 'يتبع الوحدة') +
        ')';
      const relevant =
        !(c.key === 'drawerBottomGroove' && $('advInnerBottomMode').value !== 'groove') &&
        !(c.key === 'drawerBottomRise' && $('advInnerBottomMode').value === 'under');
      c.field.hidden = !custom || !relevant;
      c.row.hidden =
        !relevant || (c.key === 'drawerBottomGroove' && $('advInnerBottomMode').value !== 'groove');
    }

    for (const id of ['freeCellThickness', 'freeCellDrawerT', 'freeCellBottomT'])
      $(id).closest('label').hidden = true;
    const selected = ids(),
      cfgs = selected
        .flatMap((id) => cellConfigurations(state, id))
        .map((c) =>
          c.mode !== $('freeCellMode').value
            ? transitionCellManufacturing(state, c, $('freeCellMode').value)
            : c,
        );
    const mode = $('freeCellMode').value,
      defs = localDefaults(state, mode);
    for (const c of localControls) {
      const local = {
        mount: 'mount',
        G: 'gap',
        doorGap: 'betweenGap',
        slideClearance: 'slide',
        drawerDepth: 'depth',
        drawerRearClearance: 'rear',
        drawerTopOffset: 'topOffset',
        drawerBottomOffset: 'bottomOffset',
        drawerBottomMode: 'bottomMode',
        drawerBottomGroove: 'bottomGroove',
        drawerBottomRise: 'bottomRise',
      }[c.key];
      const visible =
        selected.length > 0 &&
        ['door', 'drawer'].includes(mode) &&
        (['mount', 'G', 'doorGap'].includes(c.key) || mode === 'drawer') &&
        (c.key !== 'drawerBottomGroove' || $('freeCellBottomMode').value === 'groove');
      const custom = cfgs.some((v) => v[local] !== undefined && v[local] !== defs[local]);
      c.row.hidden = !visible;
      c.toggle.checked = custom;
      c.status.textContent =
        ' تخصيص ' +
        (c.key === 'doorGap' && mode === 'drawer'
          ? manufacturingFields.faceGap[0]
          : manufacturingFields[c.key][0]) +
        ' — ' +
        (custom ? 'قيمة محلية: ' + $(c.id).value : 'يتبع الوحدة: ' + defs[local]);
      c.field.hidden = !visible || !custom;
    }
    // Legacy independent fields remain usable; catalogue-bound fields become a compact status.
    let thickness = $('actualWoodThickness');
    if (!thickness) {
      thickness = make('p');
      thickness.id = 'actualWoodThickness';
      $('assemblyMaterialFields').after(thickness);
    }
    thickness.textContent = state.materialSet
      ? 'السماكات: الجسم ' +
        state.materialSet.body.T +
        ' مم · الواجهات ' +
        state.materialSet.front.T +
        ' مم · الظهر ' +
        state.materialSet.back.T +
        ' مم · قاع الدرج ' +
        state.materialSet.bottom.T +
        ' مم'
      : 'تصميم قديم: سماكات الجسم والظهر قابلة للتعديل أدناه.';
    legacy.hidden = !!state.materialSet;
    $('freeT').closest('.field').hidden = !!state.materialSet;
    $('freeB').closest('.field').hidden = !!state.materialSet;
    for (const el of [$('fpGrain'), $('fpMaterial')]) el.closest('.field').hidden = true;
    batch.replaceChildren(...[...$('workspaceMaterial').options].map((o) => o.cloneNode(true)));
    batch.value = $('workspaceMaterial').value;
    const more = $('designerMore');
    if (more) {
      more.open = true;
      more.querySelector('summary').hidden = true;
      more.classList.add('organized-tools-row');
    }
    // The source adapters keep their actual handlers and ownership; only shelf editors move.
    $('unitDivisionSettings').querySelector('summary').textContent =
      'الفتحات والمستويات والأرفف الموجودة';
  }
  return { sync: refresh };
}
