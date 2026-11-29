/** Layout and folding only; document calculations remain in the engine. */
export function mountWorkspaceSections({ element: $, selected, redistribute }) {
  const grid = $('free').querySelector('.grid'),
    left = $('free').querySelector('.rightcol'),
    controls = $('free').querySelector('.leftcol');
  const inspector = $('freeInspector').closest('.card'),
    parts = $('freeParts').closest('.card'),
    cuts = $('freeCuts').closest('.card');
  inspector.querySelector('h2').textContent = 'ضبط القطعة';
  left.prepend(inspector);
  const moveCard = $('freeMoveStep').closest('.card');
  const moveTitle = document.createElement('h3');
  moveTitle.textContent = 'تحريك القطعة المحددة';
  inspector.append(moveTitle);
  for (const child of [...moveCard.children]) if (child.tagName !== 'H2') inspector.append(child);
  moveCard.remove();
  parts.querySelector('h2').firstChild.textContent = 'مكونات التصميم ';
  cuts.id = 'workspaceDetailedCuts';
  grid.append(cuts);
  const hardware = document.createElement('div');
  hardware.className = 'card';
  hardware.innerHTML =
    '<h2>بيان الإكسسوارات</h2><div class="table-scroll"><table><thead><tr><th>الكود والبند</th><th>المقاس مم</th><th>الكمية</th><th>الوحدة</th><th>سعر الوحدة</th><th>الإجمالي</th></tr></thead><tbody id="designAccessories"></tbody></table></div>';
  grid.append(hardware);
  const recess = $('freeFrontRecess').closest('label'),
    apply = $('freeClearancesApply'),
    add = $('freeAddShelves').closest('.card');
  const title = document.createElement('h3');
  title.textContent = 'التقسيمات الداخلية';
  add.prepend(title, recess, apply);
  recess.firstChild.textContent = 'ارتداد الأرفف والقواطيع من حافة الجسم الأمامية (مم)';
  $('fpD').previousElementSibling.textContent = 'عمق القطعة (مم)';
  const redistributeButton = document.createElement('button');
  redistributeButton.id = 'redistributeShelves';
  redistributeButton.textContent = 'إضافة وإعادة توزيع أرفف المساحة بالتساوي';
  redistributeButton.onclick = redistribute;
  $('freeCellShelvesApply').after(redistributeButton);
  const folded = new Map();
  let lastSelected = null,
    lastTarget = null;
  for (const [i, card] of [...$('free').querySelectorAll('.grid .card')].entries()) {
    if (
      card === cuts ||
      card.contains($('freeCanvas')) ||
      card.closest('#unitDivisionSettings, #unitDeskSettings, #unitManufacturingSettings')
    )
      continue;
    const heading = card.querySelector(':scope > h2');
    if (!heading) continue;
    const details = document.createElement('details');
    details.dataset.section = String(i);
    const summary = document.createElement('summary');
    summary.append(heading);
    details.append(summary);
    while (card.firstChild) details.append(card.firstChild);
    card.append(details);
    folded.set(card, details);
  }
  const header = $('freeCuts').closest('table').querySelector('thead tr');
  header.innerHTML = [
    'القطعة',
    'النهائي L × W × T',
    'القص L × W × T',
    'الخامة',
    'العروق',
    'الحواف',
    'القص',
    'التصنيع',
  ]
    .map((t) => `<th>${t}</th>`)
    .join('');
  return {
    render() {
      const id = selected();
      const role = $('fpRole').value;
      $('fpD').previousElementSibling.textContent =
        role === 'vertical' ? 'سمك اللوح (مم)' : 'عمق القطعة (مم)';
      $('fpH').previousElementSibling.textContent =
        role === 'horizontal' ? 'سمك اللوح (مم)' : 'ارتفاع القطعة (مم)';
      $('fpW').previousElementSibling.textContent =
        role === 'side' ? 'سمك اللوح (مم)' : 'عرض القطعة (مم)';
      if (id && id !== lastSelected) folded.get(inspector).open = true;
      lastSelected = id;
      const target = $('freeSpaceTarget').value;
      if (target && target !== lastTarget)
        folded.get($('freeCellMode').closest('.card')).open = true;
      lastTarget = target;
      const p = id;
      $('freeCuts')
        .querySelectorAll('[data-cut-part]')
        .forEach((row) => {
          row.classList.toggle('selected', row.dataset.cutPart === p);
          row.onclick = () =>
            $('freeParts')
              .querySelector(`[data-free-part="${CSS.escape(row.dataset.cutPart)}"]`)
              ?.click();
        });
    },
  };
}
