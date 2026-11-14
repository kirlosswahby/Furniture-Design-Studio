import { cats } from '../domain/templates.js';
import { batchParts } from '../engine/batch-parts.js';
export function mountDesignExperience({
  element: $,
  repository,
  read,
  selected,
  ids,
  propose,
  view,
  redraw,
}) {
  const field = (id) => $(id).closest('label');
  field('bodyOpenTop').after(field('bodyRail'));
  const railVisibility = () => {
    field('bodyRail').hidden = !$('bodyOpenTop').checked && $('bodyExtraRails').value !== '1';
  };
  $('bodyOpenTop').addEventListener('change', railVisibility);
  $('bodyExtraRails').addEventListener('change', railVisibility);
  const hardware = $('freeHardware');
  hardware.addEventListener(
    'click',
    () => (hardware.textContent = 'الإكسسوارات: ' + (view.hardware ? 'ظاهرة' : 'مخفية')),
  );
  const canvasCard = $('freeCanvas').closest('.card'),
    fullscreen = document.createElement('button');
  fullscreen.id = 'workspaceFullscreen';
  fullscreen.textContent = 'تكبير العرض ⛶';
  canvasCard.querySelector('h2').after(fullscreen);
  const exit = () => {
    document.body.classList.remove('design-fullscreen');
    fullscreen.textContent = 'تكبير العرض ⛶';
    redraw();
  };
  fullscreen.onclick = () => {
    if (document.body.classList.contains('design-fullscreen')) exit();
    else {
      document.body.classList.add('design-fullscreen');
      fullscreen.textContent = 'استعادة العرض';
      redraw();
    }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') exit();
  });
  canvasCard.id = 'workspace3DCard';
  const category = document.createElement('label');
  category.textContent = 'قسم المكتبة';
  const select = document.createElement('select');
  select.id = 'freeSaveCategory';
  select.add(new Option('وحدة خاصة', 'custom'));
  for (const [k, v] of Object.entries(cats)) select.add(new Option(v, k));
  category.append(select);
  $('freeSaveLibrary').closest('label').after(category);
  $('freeSaveLibrary').onchange = () => (category.hidden = !$('freeSaveLibrary').checked);
  const newButton = document.createElement('button');
  newButton.id = 'workspaceNew';
  newButton.textContent = 'بدء تصميم جديد';
  $('free').querySelector('.nav').append(newButton);
  const startDialog = document.createElement('dialog');
  startDialog.id = 'newWorkspaceDialog';
  startDialog.innerHTML =
    '<h2>يوجد تصميم في المسودة</h2><button id="draftSaveBeforeNew">حفظ كوحدة أولاً</button><button id="draftReplace">استبدال المسودة وبدء جديد</button><button id="draftKeep">متابعة الحالي</button>';
  document.body.append(startDialog);
  newButton.onclick = () =>
    read().panels.length
      ? startDialog.showModal()
      : window.dispatchEvent(new Event('fds-confirm-new'));
  let saveThenNew = false;
  window.addEventListener('fds-unit-saved', () => {
    if (saveThenNew) {
      saveThenNew = false;
      window.dispatchEvent(new Event('fds-confirm-new'));
    }
  });
  $('freeSaveDialog').addEventListener('close', () => (saveThenNew = false));
  $('draftSaveBeforeNew').onclick = () => {
    saveThenNew = true;
    startDialog.close();
    $('freeSave').click();
  };
  $('draftKeep').onclick = () => startDialog.close();
  $('draftReplace').onclick = () => {
    startDialog.close();
    window.dispatchEvent(new Event('fds-confirm-new'));
  };
  const resume = $('freeBtn');
  resume.className = '';
  resume.textContent = 'متابعة التصميم الحالي';
  $('free').querySelector('.nav').append(resume);
  $('newBtn').firstChild.textContent = '✎ مصمم الوحدات ';
  $('newBtn').setAttribute('aria-label', 'مصمم الوحدات');
  const status = document.createElement('small');
  status.id = 'draftStatus';
  status.setAttribute('role', 'status');
  $('free').querySelector('.nav').append(status);
  const panel = document.createElement('div');
  panel.id = 'batchProperties';
  panel.innerHTML =
    '<h3>ضبط القطع المحددة</h3><p id="batchCount"></p><label>عمق القطعة (مم)<input id="batchDepth" type="number" min="1" placeholder="قيم متعددة"></label><label>الارتداد الأمامي (مم)<input id="batchRecess" type="number" min="0" placeholder="قيم متعددة"></label><label>الخامة<input id="batchMaterial" placeholder="قيم متعددة"></label><label>العروق<select id="batchGrain"><option value="">قيم متعددة</option><option value="L">طولي</option><option value="W">عرضي</option><option value="free">غير مهم</option></select></label><button id="batchApply">معاينة التعديل الجماعي</button>';
  $('freeInspector').before(panel);
  const dirty = new Set();
  for (const id of ['batchDepth', 'batchRecess', 'batchMaterial', 'batchGrain'])
    $(id).onchange = () => dirty.add(id);
  $('batchApply').onclick = () => {
    try {
      const keys = {
          batchDepth: 'depth',
          batchRecess: 'recess',
          batchMaterial: 'materialName',
          batchGrain: 'grain',
        },
        patch = {};
      for (const id of dirty)
        patch[keys[id]] =
          id === 'batchDepth' || id === 'batchRecess' ? Number($(id).value) : $(id).value;
      if (!dirty.size) throw Error('عدّل حقلًا أولاً.');
      propose(batchParts(read(), ids(), patch), 'تعديل مجموعة القطع كعملية واحدة');
    } catch (e) {
      alert(e.message);
    }
  };
  let selectionKey = '';
  return {
    render() {
      railVisibility();
      hardware.textContent = 'الإكسسوارات: ' + (view.hardware ? 'ظاهرة' : 'مخفية');
      const state = read(),
        list = ids(),
        many = list.length > 1;
      panel.hidden = !many;
      if (many) {
        $('freeInspector').hidden = true;
        const key =
          list.join('|') + JSON.stringify(state.panels.filter((p) => list.includes(p.id)));
        if (key !== selectionKey) {
          selectionKey = key;
          dirty.clear();
          const parts = state.panels.filter((p) => list.includes(p.id)),
            common = (k) => (parts.every((p) => p[k] === parts[0][k]) ? parts[0][k] : '');
          $('batchCount').textContent = list.length + ' قطع؛ تُعدّل الحقول المتغيرة فقط';
          $('batchDepth').value = common('d');
          $('batchRecess').value = common('z');
          const materials = parts.map(
            (p) => p.materialName || (p.material === 'back' ? 'HDF / خشب ظهر' : 'كونتر ملزوق'),
          );
          $('batchMaterial').value = materials.every((v) => v === materials[0]) ? materials[0] : '';
          $('batchGrain').value = common('grain');
          const all = parts.every((p) => ['shelf', 'divider'].includes(p.layoutKind));
          field('batchDepth').hidden = !all;
          field('batchRecess').hidden = !all;
        }
      } else selectionKey = '';
      $('freeParts')
        .querySelectorAll('[data-free-part]')
        .forEach((e) =>
          e.classList.toggle(
            'selected',
            list.includes(e.dataset.freePart) || e.dataset.freePart === selected(),
          ),
        );
    },
  };
}
