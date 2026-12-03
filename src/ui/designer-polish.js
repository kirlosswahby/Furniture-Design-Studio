import { selectedDoorOwnsCell } from '../engine/door-selection.js';
import { drawerSupportGaps } from '../engine/drawer-vertical.js';
import { drawFinishSample } from '../rendering/wood-texture.js';
import { resolveFreeLayout } from '../engine/free-layout.js';
export function mountDesignerPolish({ element: $, read, selected, preview }) {
  const first = $('workspaceCatalog').closest('.card'),
    materials = $('assemblyMaterials');
  $('workspaceBodyApply').closest('.card').querySelector('h2').textContent = '3. التجميع';
  $('freeAddShelves').closest('.card').querySelector('h2').textContent = '4. إضافة ألواح وتقسيمات';
  first.after(materials);
  materials.querySelector('h2').textContent = '2. خامات الخشب';
  materials.classList.add('wood-section');
  const dialog = document.createElement('dialog');
  dialog.id = 'woodPicker';
  dialog.innerHTML =
    '<h2>اختيار خامة الخشب</h2><div data-woods></div><button data-close>إغلاق</button>';
  document.body.append(dialog);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  const pairs = [];
  for (const select of $('assemblyMaterialFields').querySelectorAll('select')) {
    const parent = select.parentElement;
    parent.classList.add('wood-field');
    select.classList.add('wood-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wood-choice';
    b.setAttribute('aria-haspopup', 'dialog');
    b.dataset.woodSelect = select.id;
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 48;
    const text = document.createElement('span');
    b.append(canvas, text);
    parent.append(b);
    pairs.push({ select, b, canvas, text });
    b.onclick = () => {
      const list = dialog.querySelector('[data-woods]');
      list.replaceChildren();
      for (const [i, o] of [...select.options].entries()) {
        const ref = JSON.parse(o.dataset.ref);
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'wood-choice';
        row.dataset.woodOption = String(i);
        const c = document.createElement('canvas');
        c.width = 80;
        c.height = 48;
        drawFinishSample(c, ref.finishId);
        const t = document.createElement('span');
        t.textContent = o.textContent;
        row.append(c, t);
        row.onclick = () => {
          select.selectedIndex = i;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          sync();
          dialog.close();
        };
        list.append(row);
      }
      dialog.showModal();
    };
    select.addEventListener('change', () => sync());
  }
  // Keep accessories in assembly; wood choices occupy a dedicated full-width row each.
  const accessories = document.createElement('details');
  accessories.id = 'assemblyAccessories';
  accessories.innerHTML = '<summary>إكسسوارات الوحدة</summary>';
  accessories.append($('assemblyAccessoryFields'));
  $('workspaceBodyApply').after(accessories);
  const h3 = [...materials.querySelectorAll('h3')].find((x) => x.textContent.includes('إكسسوارات'));
  if (h3) h3.remove();
  for (const p of materials.querySelectorAll('p'))
    if (p.textContent.trim().startsWith('المجاري')) accessories.append(p);
  const card = $('freeCanvas').closest('.card'),
    old = $('freeViewUndo').parentElement,
    toolbar = card.querySelector('.free-view-toolbar');
  const actions = document.createElement('div');
  actions.className = 'designer-action-row';
  for (const id of ['workspaceFullscreen', 'freeViewUndo', 'freeViewRedo', 'freeViewRemove'])
    actions.append($(id));
  actions.append($('pointMeasureToggle').parentElement);
  const views = document.createElement('div');
  views.className = 'designer-view-row';
  for (const id of [
    'freeIso',
    'freeFront',
    'freeTop',
    'freeRear',
    'freeHideFaces',
    'freeHideBack',
    'freeGhost',
    'freeHardware',
    'freeZoomIn',
    'freeZoomOut',
  ])
    views.append($(id));
  const more = document.createElement('details');
  more.id = 'designerMore';
  more.innerHTML = '<summary>المزيد ▾</summary><div class="designer-more-items"></div>';
  const moreItems = more.querySelector('div');
  for (const id of [
    'advMeasureOpen',
    'advDoorsOnly',
    'advInnerView',
    'freeExplode',
    'freeOpen',
    'freeLabels',
    'workspaceDims',
    'workspaceOpenPart',
    'workspaceHidePart',
    'workspaceShowAll',
  ])
    moreItems.append($(id));
  views.append(more);
  for (const el of [...toolbar.querySelectorAll('button,select')]) moreItems.append(el);
  toolbar.replaceChildren(actions, views);
  for (const child of [...old.children]) moreItems.append(child);
  old.remove();
  for (const b of toolbar.querySelectorAll('button')) {
    b.type = 'button';
    b.title ||= b.textContent;
  }
  const note = document.createElement('p');
  note.id = 'drawerVerticalInfo';
  note.className = 'notice';
  const enable = document.createElement('button');
  enable.id = 'enableDrawerVertical';
  enable.textContent = 'معاينة ضمان20 مم فوق وتحت صناديق الأدراج';
  enable.onclick = () => {
    try {
      const s = read();
      s.drawerVerticalMin = 20;
      if (s.sourceDocument) s.sourceDocument.model.drawerVerticalMin = 20;
      const next = resolveFreeLayout(s);
      if (drawerSupportGaps(next.panels).some((g) => g.gap < 20 - 0.01))
        throw Error(
          'لا يمكن ضمان20 مم مع الألواح الحالية؛ راجع التقسيم أو الألواح الثابتة. لم يتغير التصميم.',
        );
      preview(next, 'مراجعة الخلوص الرأسي20 مم؛ المجرى الجانبي كما هو');
    } catch (e) {
      alert(e.message);
    }
  };
  $('freeCellBottomRise').closest('.two').after(note, enable);
  document.addEventListener('keydown', (e) => {
    if (
      e.key !== 'Delete' ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      $('free').hidden ||
      !selected() ||
      document.querySelector('dialog[open]') ||
      e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')
    )
      return;
    e.preventDefault();
    $('freeRemove').click();
  });
  function sync() {
    for (const x of pairs) {
      const o = x.select.selectedOptions[0];
      if (!o?.dataset.ref) continue;
      const ref = JSON.parse(o.dataset.ref);
      x.text.textContent = o.textContent;
      drawFinishSample(x.canvas, ref.finishId);
      x.b.setAttribute(
        'aria-label',
        x.select.parentElement.firstChild.textContent + ': ' + o.textContent,
      );
    }
    const s = read(),
      p = s.panels.find((p) => p.id === selected());
    if (
      selectedDoorOwnsCell(s, p?.id, $('freeSpaceTarget').value) &&
      p?.meta?.role === 'face' &&
      p.meta.drawer === undefined &&
      !p.meta.sliding
    )
      $('freeCellHinge').value = p.meta.hinge || 'right';
    const min = s.drawerVerticalMin ?? s.sourceDocument?.model.drawerVerticalMin;
    note.textContent =
      min === 20
        ? 'الخلوص الرأسي التلقائي:20 مم على الأقل عند القاعدة والرفوف؛ الواجهات والخلوص الجانبي كما هي. قيم أعلى/أسفل الصندوق مفضلة قبل التصحيح الهندسي.'
        : 'التصميم محفوظ بالقاعدة السابقة؛ تطبيق20 مم يحتاج المعاينة أدناه.';
    $('freeCellBottomOffset').closest('label').firstChild.textContent =
      min === 20 ? 'إزاحة سفلية مفضلة عن الواجهة (مم)' : 'فراغ أسفل صندوق الدرج (مم)';
    $('freeCellTopOffset').closest('label').firstChild.textContent =
      min === 20 ? 'إزاحة علوية مفضلة عن الواجهة (مم)' : 'فراغ أعلى صندوق الدرج (مم)';
    const gaps = drawerSupportGaps(s.panels);
    if (gaps.length)
      note.textContent +=
        ' أقل خلوص فعلي: ' + Math.min(...gaps.map((g) => g.gap)).toFixed(1) + ' مم.';
    enable.hidden = min === 20;
    $('freeViewRemove').disabled = !selected();
  }
  return { sync };
}
