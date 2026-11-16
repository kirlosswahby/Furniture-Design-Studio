import {
  defaultMaterialSet,
  defaultAccessorySet,
  woodLabel,
  stockIdentity,
  materialGroup,
} from '../domain/material-catalog.js';
export function mountCatalogBindings({ element: $, store, read, applyMaterials, openCatalog }) {
  const card = document.createElement('div');
  card.className = 'card embedded';
  card.id = 'assemblyMaterials';
  card.innerHTML =
    '<h2>الخامات المرتبطة بالتصنيع</h2><p class="muted">اختيار الخامة يحدد سمكها ولونها ويفصلها في توزيع الألواح. جسم الوحدة يشمل الأرفف وصندوق الدرج ما لم تخصص خامة لقطعة.</p><div class="two" id="assemblyMaterialFields"></div><button id="applyAssemblyMaterials" class="primary">معاينة تطبيق الخامات والسماكات</button><button id="openMaterialCatalog">إدارة الخامات والإكسسوارات</button><h3>إكسسوارات التصميم</h3><div class="two" id="assemblyAccessoryFields"></div><p class="muted">المجاري غير محددة الطول تُسجل بطول الصندوق الممثل في التصميم. الطول المحدد لا يجوز أن يتجاوز عمق الصندوق. تمثيل الإكسسوارات لا يضيف عمليات تخريم.</p>';
  $('workspaceBodyApply').closest('.card').append(card);
  const labels = {
    body: 'الجسم والأرفف وصندوق الدرج',
    front: 'الضلف ووشوش الأدراج والوزرة',
    back: 'ظهر الوحدة',
    bottom: 'قاع الدرج',
  };
  for (const [k, name] of Object.entries(labels)) {
    const label = document.createElement('label');
    label.textContent = name;
    const select = document.createElement('select');
    select.id = 'materialGroup_' + k;
    label.append(select);
    $('assemblyMaterialFields').append(label);
  }
  for (const [k, name] of Object.entries({
    bar: 'المقبض المعدني',
    knob: 'المقبض الزرار',
    hinge: 'المفصلة',
    slide: 'مجرى الدرج',
  })) {
    const l = document.createElement('label');
    l.textContent = name;
    const select = document.createElement('select');
    select.id = 'accessoryGroup_' + k;
    l.append(select);
    $('assemblyAccessoryFields').append(l);
  }
  const piece = $('workspaceMaterial'),
    legacy = [...piece.options].map((o) => o.value);
  let options = new Map(),
    cached = '';
  function fill(el, list, current, label) {
    el.replaceChildren();
    for (const ref of list) {
      const o = new Option(label(ref), ref.code);
      o.dataset.ref = JSON.stringify(ref);
      el.add(o);
    }
    if (current) {
      let i = [...el.options].findIndex(
        (o) =>
          o.value === current.code &&
          JSON.parse(o.dataset.ref).revision === current.revision &&
          JSON.stringify(JSON.parse(o.dataset.ref)) === JSON.stringify(current),
      );
      if (i < 0) {
        const o = new Option(label(current) + ' — نسخة محفوظة', current.code + '@saved');
        o.dataset.ref = JSON.stringify(current);
        el.add(o);
        i = el.options.length - 1;
      }
      el.selectedIndex = i;
    }
  }
  function render() {
    const c = store.read(),
      s = read(),
      set = s.materialSet || defaultMaterialSet(c),
      acc = s.accessorySet || defaultAccessorySet(c),
      key = JSON.stringify([c, set, acc]);
    if (key !== cached) {
      cached = key;
      for (const k of Object.keys(labels))
        fill(
          $('materialGroup_' + k),
          c.woods.filter((w) => w.active),
          set[k],
          (w) => woodLabel(w) + ' · ' + w.T + ' مم',
        );
      for (const k of ['bar', 'knob', 'hinge', 'slide'])
        fill(
          $('accessoryGroup_' + k),
          c.accessories.filter((w) => w.active && w.kind === k),
          acc[k],
          (w) => w.code + ' · ' + w.name,
        );
    }
  }
  function renderPiece(p) {
    piece.disabled = !p;
    $('workspaceMaterialApply').disabled = !p;
    const c = store.read();
    const set = read().materialSet,
      group = materialGroup(p || {}),
      inherited = set?.[group] || (group === 'drawers' ? set?.body : null);
    piece.replaceChildren(
      new Option(
        p?.meta?.role === 'leg'
          ? 'يلزم اختيار خامة مستقلة مطابقة لمقطع الرجل'
          : inherited
            ? 'يتبع ' + woodLabel(inherited)
            : 'يتبع خامة مجموعة القطعة',
        '',
      ),
    );
    options = new Map();
    for (const w of c.woods.filter((w) => w.active)) {
      const o = new Option(woodLabel(w) + ' · ' + w.T + ' مم', w.code);
      o.dataset.ref = JSON.stringify(w);
      piece.add(o);
      options.set(w.code, w);
    }
    if (p?.meta?.role === 'leg')
      for (const ref of c.accessories.filter((a) => a.active && a.kind === 'leg')) {
        piece.add(new Option(ref.code + ' · ' + ref.name + ' — إكسسوار جاهز', ref.code));
        options.set(ref.code, ref);
      }
    for (const name of read().materialSet ? [] : legacy)
      piece.add(new Option(name + ' — خامة قديمة', name));
    const own =
      read().partSettings?.[p?.id]?.legRef ||
      read().partSettings?.[p?.id]?.woodRef ||
      p?.legRef ||
      (!p?.woodInherited ? p?.woodRef : null);
    if (own) {
      if (
        !options.has(own.code) ||
        stockIdentity(options.get(own.code)) !== stockIdentity(own) ||
        options.get(own.code).revision !== own.revision
      ) {
        const value = own.code + '@saved';
        piece.add(new Option(woodLabel(own) + ' — نسخة محفوظة', value));
        options.set(value, own);
        piece.value = value;
      } else piece.value = own.code;
    } else if (read().partSettings?.[p?.id]?.materialName)
      piece.value = read().partSettings[p.id].materialName;
    else piece.value = '';
  }
  $('applyAssemblyMaterials').onclick = () => {
    try {
      const set = { ...read().materialSet, version: 2 },
        acc = { version: 1 };
      for (const k of Object.keys(labels))
        set[k] = JSON.parse($('materialGroup_' + k).selectedOptions[0].dataset.ref);
      for (const k of ['bar', 'knob', 'hinge', 'slide'])
        acc[k] = JSON.parse($('accessoryGroup_' + k).selectedOptions[0].dataset.ref);
      applyMaterials(set, acc);
    } catch (e) {
      alert(e.message);
    }
  };
  $('openMaterialCatalog').onclick = openCatalog;
  return {
    render,
    renderPiece,
    selectedWood: () => options.get(piece.value) || null,
    isCatalogChoice: () => piece.value === '' || options.has(piece.value),
  };
}
