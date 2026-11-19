import { cats } from '../domain/templates.js';
import { kitchenKind } from '../domain/kitchen.js';
import { workspaceDimensions } from '../engine/workspace.js';
import { createCatalogThumbnails } from '../rendering/catalog-thumbnails.js';
/** One reusable visual chooser for room and designer; thumbnails use isolated render state. */
export function createUnitPicker(id, sources) {
  const thumbnail = createCatalogThumbnails();
  const dialog = document.createElement('dialog');
  dialog.id = id;
  dialog.className = 'unit-picker';
  dialog.innerHTML =
    '<div class="row"><button data-back>← الأقسام</button><h2>اختيار وحدة</h2><button data-close aria-label="إغلاق المكتبة">×</button></div><div class="row"><input data-search placeholder="ابحث باسم الوحدة" aria-label="بحث الوحدات"><select data-group aria-label="نوع وحدات المطبخ"><option value="">كل وحدات المطبخ</option><option value="base">سفلية</option><option value="wall">علوية</option><option value="tall">طويلة</option><option value="corner">ركنات</option><option value="equipment">حوض وأجهزة</option></select></div><div data-grid class="picker-grid"></div><button data-more>عرض المزيد</button><p data-error role="alert"></p>';
  document.body.append(dialog);
  const q = (s) => dialog.querySelector(s),
    cache = new Map();
  let category = '',
    limit = 12,
    items = [],
    select = null,
    generation = 0;
  const categories = { ...cats, custom: 'تصميماتي والمحفوظات' };
  function draw() {
    const gen = ++generation,
      search = q('[data-search]').value.trim().toLocaleLowerCase(),
      grid = q('[data-grid]');
    grid.replaceChildren();
    q('[data-error]').textContent = '';
    q('[data-group]').hidden = category !== 'kitchen';
    if (!category && !search) {
      for (const [key, name] of Object.entries(categories)) {
        const b = document.createElement('button');
        b.className = 'picker-category';
        b.textContent = name;
        b.dataset.pickerCategory = key;
        b.onclick = () => {
          category = key;
          limit = 12;
          draw();
        };
        grid.append(b);
      }
      q('[data-more]').hidden = true;
      return;
    }
    const group = q('[data-group]').value,
      filtered = items.filter(
        (s) =>
          (!category ||
            (category === 'custom'
              ? !s.id.startsWith('template:')
              : (s.category || 'custom') === category)) &&
          (!search || s.name.toLocaleLowerCase().includes(search)) &&
          (!group ||
            category !== 'kitchen' ||
            (group === 'corner'
              ? s.template?.startsWith('blind') || s.template === 'corner'
              : group === 'equipment'
                ? ['sink', 'hood', 'oven'].includes(s.template)
                : kitchenKind(s.template || '') === group)),
      );
    q('[data-more]').hidden = filtered.length <= limit;
    for (const item of filtered.slice(0, limit)) {
      const b = document.createElement('button');
      b.className = 'picker-unit';
      b.dataset.pickerId = item.id;
      const img = document.createElement('img');
      img.alt = item.name;
      img.width = 160;
      img.height = 125;
      const name = document.createElement('small');
      name.textContent = item.name;
      const dims = document.createElement('small');
      dims.className = 'muted';
      b.append(img, name, dims);
      grid.append(b);
      b.onclick = () => {
        try {
          const data = item.data();
          dialog.close();
          select(item, data);
        } catch (e) {
          q('[data-error]').textContent = e.message;
          if (!dialog.open) dialog.showModal();
        }
      };
      requestAnimationFrame(() => {
        if (!dialog.open || gen !== generation) return;
        try {
          const data = item.data(),
            m = workspaceDimensions(data);
          dims.textContent = [m.W, m.H, m.D].join(' × ') + ' مم';
          const sig = JSON.stringify(data);
          let thumb = cache.get(sig);
          if (!thumb) {
            thumb = thumbnail(data);
            if (cache.size > 150) cache.clear();
            cache.set(sig, thumb);
          }
          img.src = thumb;
        } catch (e) {
          img.hidden = true;
          dims.textContent = 'تعذر المعاينة: ' + e.message;
          b.disabled = true;
        }
      });
    }
    if (!filtered.length) grid.textContent = 'لا توجد وحدات مطابقة.';
  }
  q('[data-close]').onclick = () => dialog.close();
  q('[data-back]').onclick = () => {
    category = '';
    q('[data-search]').value = '';
    q('[data-group]').value = '';
    draw();
  };
  q('[data-search]').oninput = () => {
    limit = 12;
    draw();
  };
  q('[data-group]').onchange = () => {
    limit = 12;
    draw();
  };
  q('[data-more]').onclick = () => {
    limit += 12;
    draw();
  };
  dialog.addEventListener('close', () => generation++);
  return {
    open(onSelect) {
      items = sources();
      select = onSelect;
      category = '';
      limit = 12;
      q('[data-search]').value = '';
      q('[data-group]').value = '';
      dialog.showModal();
      draw();
    },
    dialog,
  };
}
