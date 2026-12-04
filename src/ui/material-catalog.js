import { finishes } from '../domain/appearance.js';
import { materialCatalog } from '../storage/material-catalog.js';
import { escapeHtml } from '../rendering/html.js';
export function mountMaterialCatalog({ element: $, repository, download }) {
  const store = materialCatalog(repository);
  let tab = 'wood',
    editing = null;
  const home = document.createElement('button');
  home.className = 'choice';
  home.id = 'materialsBtn';
  home.innerHTML =
    '▦ الخامات والإكسسوارات<span>الأخشاب · شريط الحرف · المفصلات · المجاري · المقابض · الأسعار</span>';
  $('home').querySelector('.choices').append(home);
  const screen = document.createElement('section');
  screen.id = 'materials';
  screen.className = 'screen';
  screen.hidden = true;
  screen.innerHTML =
    '<div class="nav"><button data-catalog-home>⌂ الرئيسية</button><h2>الخامات والإكسسوارات</h2><span class="grow"></span><button id="catalogExport">تصدير الكتالوج JSON</button><button id="catalogImport">استيراد الكتالوج</button><input id="catalogFile" type="file" accept=".json" hidden></div><div class="card"><div class="row"><button id="catalogWoodTab" class="primary">الأخشاب</button><button id="catalogAccessoryTab">الإكسسوارات</button><button id="catalogBandTab">شريط الحرف</button><button id="catalogAdd">＋ إضافة بند</button></div><p class="muted">كل بند له كود ثابت. السعر الفارغ غير محدد. أسعار الخشب للوح الكامل والإكسسوارات للقطعة أو زوج المجاري. تُحفظ الوحدات والأوامر بنسخ من بيانات بنودها؛ تعديل الكتالوج لا يعيد تسعير أوامر سابقة.</p><div class="table-scroll"><table><thead id="catalogHead"></thead><tbody id="catalogRows"></tbody></table></div><p id="catalogStatus" role="status"></p></div>';
  document.querySelector('main').append(screen);
  const dialog = document.createElement('dialog');
  dialog.id = 'catalogDialog';
  dialog.className = 'catalog-dialog';
  dialog.innerHTML =
    '<form id="catalogForm"><h2 id="catalogTitle"></h2><p id="catalogCode"></p><label>اسم البند<input id="catalogName" maxlength="160" required></label><div id="catalogWoodFields" class="two"><label>نوع اللوح<input id="catalogCore" required></label><label>السمك مم<input id="catalogThickness" type="number" min="3" max="150" step=".1"></label><label>لون / نقشة<select id="catalogFinish"></select></label><label>طول اللوح مم<input id="catalogL" type="number" min="100" max="6000"></label><label>عرض اللوح مم<input id="catalogW" type="number" min="100" max="6000"></label><label>عروق اللوح<select id="catalogGrain"><option value="L">طولي L</option><option value="W">عرضي W</option><option value="free">غير مقيد / سادة</option></select></label></div><div id="catalogAccessoryFields" class="two"><label>نوع الإكسسوار<select id="catalogKind"><option value="bar">مقبض معدني</option><option value="knob">مقبض زرار معدني</option><option value="hinge">مفصلة عادية</option><option value="slide">مجرى درج عادي</option><option value="leg">رجل جاهزة</option><option value="sliding">نظام ضلف جرار</option><option value="other">إكسسوار آخر — تسجيل بند</option></select></label><label>الطول مم — فارغ للمقاس المحسوب<input id="catalogLength" type="number" min="1" max="2000" step=".1"></label><label>لون المعدن<input id="catalogMetalColor" type="color" value="#53616e"></label></div><label id="catalogPriceLabel">السعر<input id="catalogPrice" type="number" min="0" step=".01"></label><label><input id="catalogActive" type="checkbox" checked> متاح للاختيار</label><p id="catalogFormError" role="alert"></p><div class="row"><button type="submit" class="primary">حفظ البند</button><button type="button" id="catalogCancel">إلغاء</button></div></form>';
  document.body.append(dialog);
  const spec = document.createElement('details');
  spec.id = 'catalogMountingPanel';
  spec.innerHTML =
    '<summary>مواصفات تركيب من المورد — اختيارية</summary><label><input type="checkbox" id="catalogHasSpec"> إضافة مواصفات لهذا البند</label><label>مرجع المواصفات<input id="catalogSpecReference" maxlength="200"></label><div id="catalogSpecFields" class="two"></div><label>تركيب المفصلة<select id="catalogSpecMount"><option value="any">حسب اعتماد المورد: كلا النوعين</option><option value="inset">غاطسة</option><option value="overlay">خارجية</option></select></label><p>المواصفات أرقام تدخلها من مرجعك؛ البنود العامة بلا مواصفات لا تولد تخريمًا تلقائيًا. لتغيير مواصفات بند محفوظ أضف بندًا جديدًا.</p>';
  $('catalogAccessoryFields').after(spec);
  const bands = document.createElement('div');
  bands.id = 'catalogBandFields';
  bands.className = 'two';
  bands.innerHTML =
    '<label>عرض الشريط مم<input id="catalogBandWidth" type="number" min="1" max="200" step=".1"></label><label>سمك الشريط مم<input id="catalogBandThickness" type="number" min=".1" max="10" step=".1"></label><label>اللون<select id="catalogBandFinish"></select></label>';
  $('catalogPriceLabel').before(bands);
  for (const f of finishes) $('catalogBandFinish').add(new Option(f.name, f.id));
  $('catalogBandTab').onclick = () => {
    tab = 'band';
    safe(render);
  };
  const specKinds = {
    slide: { sideClearance: 'خلوص المجرى لكل جانب مم', rearClearance: 'خلوص الصندوق الخلفي مم' },
    hinge: {
      cupDiameter: 'قطر كأس المفصلة مم',
      cupDepth: 'عمق حفر الكأس مم',
      cupCenterFromEdge: 'مركز الكأس من حرف الضلفة مم',
      hingeEndOffset: 'مركز أول/آخر مفصلة من أسفل/أعلى مم',
    },
    bar: {
      holePitch: 'المسافة بين مركزي ثقبي المقبض مم',
      holeDiameter: 'قطر ثقب المقبض مم',
      holeDepth: 'عمق ثقب المقبض مم',
    },
  };
  for (const [key, label] of Object.entries(Object.assign({}, ...Object.values(specKinds)))) {
    const l = document.createElement('label');
    l.textContent = label;
    const input = document.createElement('input');
    input.id = 'catalogSpec_' + key;
    input.type = 'number';
    input.min = '0';
    input.step = '.1';
    l.append(input);
    $('catalogSpecFields').append(l);
  }
  function specVisibility() {
    const fields = specKinds[$('catalogKind').value] || {};
    spec.hidden = tab !== 'accessory' || !Object.keys(fields).length;
    for (const el of $('catalogSpecFields').querySelectorAll('input'))
      el.closest('label').hidden = !Object.hasOwn(fields, el.id.slice(12));
    $('catalogSpecMount').closest('label').hidden = $('catalogKind').value !== 'hinge';
  }
  $('catalogKind').onchange = specVisibility;

  for (const f of finishes) $('catalogFinish').add(new Option(f.name, f.id));
  const safe = (fn) => {
    try {
      return fn();
    } catch (e) {
      $('catalogStatus').textContent = e.message;
      alert(e.message);
    }
  };
  function render() {
    const c = store.read(),
      items =
        tab === 'wood'
          ? c.woods
          : c.accessories.filter((a) => (a.kind === 'edgeBand') === (tab === 'band'));
    $('catalogWoodTab').classList.toggle('primary', tab === 'wood');
    $('catalogAccessoryTab').classList.toggle('primary', tab === 'accessory');
    $('catalogBandTab').classList.toggle('primary', tab === 'band');
    $('catalogHead').innerHTML =
      '<tr>' +
      [
        'الكود',
        'البند',
        tab === 'wood' ? 'السمك / اللوح' : 'الوحدة / المقاس',
        'السعر',
        'الحالة',
        '',
      ]
        .map((s) => '<th>' + s + '</th>')
        .join('') +
      '</tr>';
    $('catalogRows').innerHTML = items
      .map(
        (x) =>
          '<tr><td dir="ltr">' +
          escapeHtml(x.code) +
          '</td><td>' +
          escapeHtml(x.name) +
          '</td><td>' +
          escapeHtml(
            tab === 'wood'
              ? x.T + ' مم · ' + x.sheetL + ' × ' + x.sheetW
              : (x.unit === 'pair' ? 'زوج' : x.unit === 'meter' ? 'متر طولي' : 'قطعة') +
                  ' · ' +
                  (x.lengthMm === null ? 'حسب التصميم' : x.lengthMm + ' مم'),
          ) +
          '</td><td>' +
          (x.price === null ? 'غير محدد' : x.price.toFixed(2)) +
          '</td><td>' +
          (x.active ? 'متاح' : 'مؤرشف') +
          '</td><td><button data-catalog-edit="' +
          x.code +
          '">تعديل</button></td></tr>',
      )
      .join('');
    $('catalogRows')
      .querySelectorAll('[data-catalog-edit]')
      .forEach(
        (b) => (b.onclick = () => open(items.find((x) => x.code === b.dataset.catalogEdit))),
      );
  }
  function open(item = null) {
    editing = item?.code || null;
    $('catalogTitle').textContent =
      (editing ? 'تعديل' : 'إضافة') +
      ' ' +
      (tab === 'wood' ? 'خامة خشب' : tab === 'band' ? 'شريط حرف' : 'إكسسوار');
    $('catalogCode').textContent = editing || 'الكود يُنشأ تلقائيًا عند الحفظ';
    $('catalogName').value = item?.name || '';
    $('catalogPrice').value = item?.price ?? '';
    $('catalogActive').checked = item?.active ?? true;
    $('catalogWoodFields').hidden = tab !== 'wood';
    $('catalogAccessoryFields').hidden = tab !== 'accessory';
    bands.hidden = tab !== 'band';
    $('catalogBandWidth').value = item?.widthMm ?? 22;
    $('catalogBandThickness').value = item?.thicknessMm ?? 1;
    $('catalogBandFinish').value = item?.finishId ?? 'solid-white';
    for (const el of bands.querySelectorAll('input,select'))
      el.disabled = tab !== 'band' || !!editing;
    for (const e of $('catalogWoodFields').querySelectorAll('input,select'))
      e.disabled = tab !== 'wood';
    for (const e of $('catalogAccessoryFields').querySelectorAll('input,select'))
      e.disabled = tab !== 'accessory';
    $('catalogCore').value = item?.core || 'كونتر HPL';
    $('catalogThickness').value = item?.T || 18;
    $('catalogFinish').value = item?.finishId || 'walnut';
    $('catalogL').value = item?.sheetL || 2440;
    $('catalogW').value = item?.sheetW || 1220;
    $('catalogGrain').value = item?.sheetGrain || 'L';
    $('catalogKind').value = item?.kind || 'bar';
    $('catalogLength').value = item?.lengthMm ?? '';
    $('catalogMetalColor').value = item?.color || '#53616e';
    for (const id of ['catalogCore', 'catalogThickness', 'catalogLength'])
      $(id).readOnly = !!editing;
    for (const id of ['catalogFinish', 'catalogGrain', 'catalogKind', 'catalogMetalColor'])
      $(id).disabled =
        !!editing ||
        (tab === 'wood'
          ? ['catalogKind', 'catalogMetalColor'].includes(id)
          : ['catalogFinish', 'catalogGrain'].includes(id));
    $('catalogHasSpec').checked = !!item?.mounting;
    $('catalogHasSpec').disabled = !!editing;
    $('catalogSpecReference').value = item?.mounting?.reference || '';
    $('catalogSpecReference').readOnly = !!editing;
    $('catalogSpecMount').value = item?.mounting?.mount || 'any';
    $('catalogSpecMount').disabled = !!editing;
    for (const el of $('catalogSpecFields').querySelectorAll('input')) {
      el.value = item?.mounting?.[el.id.slice(12)] ?? '';
      el.readOnly = !!editing;
    }
    specVisibility();
    $('catalogFormError').textContent = '';
    $('catalogPriceLabel').firstChild.textContent =
      tab === 'wood'
        ? 'سعر اللوح الكامل'
        : tab === 'band'
          ? 'سعر المتر الطولي'
          : 'سعر القطعة / زوج المجاري';
    dialog.showModal();
  }
  $('catalogWoodTab').onclick = () => {
    tab = 'wood';
    safe(render);
  };
  $('catalogAccessoryTab').onclick = () => {
    tab = 'accessory';
    safe(render);
  };
  $('catalogAdd').onclick = () => open();
  $('catalogCancel').onclick = () => dialog.close();
  $('catalogForm').onsubmit = (e) => {
    e.preventDefault();
    try {
      const item = {
        name: $('catalogName').value.trim(),
        price: $('catalogPrice').value === '' ? null : Number($('catalogPrice').value),
        active: $('catalogActive').checked,
      };
      if (tab === 'wood')
        Object.assign(item, {
          core: $('catalogCore').value.trim(),
          T: Number($('catalogThickness').value),
          finishId: $('catalogFinish').value,
          sheetL: Number($('catalogL').value),
          sheetW: Number($('catalogW').value),
          sheetGrain: $('catalogGrain').value,
        });
      else if (tab === 'band')
        Object.assign(item, {
          kind: 'edgeBand',
          unit: 'meter',
          lengthMm: null,
          color: '#53616e',
          widthMm: Number($('catalogBandWidth').value),
          thicknessMm: Number($('catalogBandThickness').value),
          finishId: $('catalogBandFinish').value,
        });
      else
        Object.assign(item, {
          kind: $('catalogKind').value,
          unit: $('catalogKind').value === 'slide' ? 'pair' : 'piece',
          lengthMm: $('catalogLength').value === '' ? null : Number($('catalogLength').value),
          color: $('catalogMetalColor').value,
        });
      if (tab === 'accessory' && $('catalogHasSpec').checked) {
        item.mounting = { version: 1, reference: $('catalogSpecReference').value.trim() };
        for (const key of Object.keys(specKinds[item.kind] || {}))
          item.mounting[key] = Number($('catalogSpec_' + key).value);
        if (item.kind === 'hinge') item.mounting.mount = $('catalogSpecMount').value;
      }
      store.save(tab, item, editing);
      dialog.close();
      render();
      window.dispatchEvent(new Event('fds-catalog-changed'));
    } catch (err) {
      $('catalogFormError').textContent = err.message;
    }
  };
  $('catalogExport').onclick = () =>
    safe(() => download('furniture-materials-catalog.json', store.export(), 'application/json'));
  $('catalogImport').onclick = () => $('catalogFile').click();
  $('catalogFile').onchange = async (e) => {
    try {
      if (!e.target.files[0]) return;
      const text = await e.target.files[0].text();
      if (
        !confirm(
          'استبدال الكتالوج الحالي؟ الوحدات والأوامر تحتفظ بنسخ بنودها. صدّر الكتالوج الحالي أولًا لو محتاجه.',
        )
      )
        return;
      store.import(text);
      render();
      window.dispatchEvent(new Event('fds-catalog-changed'));
    } catch (err) {
      alert(err.message);
    } finally {
      e.target.value = '';
    }
  };
  return { store, render, screen, home };
}
