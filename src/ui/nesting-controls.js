export function mountNestingControls($) {
  const panel = document.createElement('div');
  panel.id = 'nestingControls';
  panel.innerHTML =
    '<div class="two"><label>سرعة البحث<select id="nestQuality"><option value="fast">توزيع سريع</option><option value="advanced">تحسين متقدم — أفضل حل تم العثور عليه</option></select></label><label>ميزانية البحث بالثواني<input id="nestSeconds" type="number" min="1" max="30" value="5"></label><label>هدف المقاسات المتعددة<select id="nestObjective"><option value="area">أقل مساحة خام ثم العدد</option><option value="count">أقل عدد ثم المساحة</option><option value="cost">أقل تكلفة ثم المساحة</option></select></label><label>أقل ضلع للباقي القابل للاستخدام (مم)<input id="offcutMin" type="number" min="1" value="100"></label></div><label><input id="nestRegular" type="checkbox"> تفضيل انتظام القطع المتكررة في وضع الورشة</label><p class="muted">بعد عدد/مساحة/تكلفة الألواح: انتظام الاتجاهات، أقل قصات، ثم أكبر باقي قابل للاستخدام. قد تقل المساحة الإجمالية للبواقي قليلًا. اتصال ثمرة الواجهة شرط مستقل.</p><details><summary>مقاسات ومخزون الألواح — اختياري</summary><p>اترك الجدول فارغًا لاستخدام المقاس الرئيسي. الكمية الفارغة غير محدودة. عروق اللوح باتجاه الطول أو العرض. المخزون يُحسب لكل معرّف في هذا الأمر فقط ولا يُخصم من سجل مخزن خارجي.</p><div class="table-scroll"><table><thead><tr><th>المعرف</th><th>L</th><th>W</th><th>الكمية</th><th>التكلفة</th><th>العروق</th><th>الخامة (فارغ لأي)</th><th>كود الخامة</th><th>السمك (فارغ لأي)</th><th></th></tr></thead><tbody id="stockRows"></tbody></table></div><button id="stockAdd">إضافة مقاس</button></details><button id="nestCancel" hidden>إيقاف والاحتفاظ بأفضل نتيجة صحيحة</button><span id="nestProgress" role="status"></span>';
  $('optimizeSheets').parentElement.before(panel);
  function row(value = {}) {
    const tr = document.createElement('tr');
    tr.dataset.stockmeta = JSON.stringify(
      Object.fromEntries(
        ['materialId', 'stockGroup'].filter((k) => value[k]).map((k) => [k, value[k]]),
      ),
    );
    for (const [key, type] of [
      ['id', 'text'],
      ['L', 'number'],
      ['W', 'number'],
      ['quantity', 'number'],
      ['cost', 'number'],
      ['grain', 'select'],
      ['material', 'text'],
      ['materialId', 'text'],
      ['T', 'number'],
    ]) {
      const td = document.createElement('td'),
        input =
          type === 'select' ? document.createElement('select') : document.createElement('input');
      input.dataset.stock = key;
      if (type === 'select') {
        input.add(new Option('طولي', 'L'));
        input.add(new Option('عرضي', 'W'));
        input.add(new Option('بدون عروق', 'free'));
      } else {
        input.type = type;
        input.style.minWidth = '85px';
      }
      input.value = value[key] ?? (key === 'grain' ? 'L' : '');
      td.append(input);
      tr.append(td);
    }
    const td = document.createElement('td'),
      del = document.createElement('button');
    del.textContent = 'حذف';
    del.onclick = () => tr.remove();
    td.append(del);
    tr.append(td);
    $('stockRows').append(tr);
  }
  $('stockAdd').onclick = () =>
    row({ id: 'S' + ($('stockRows').children.length + 1), L: 2440, W: 1220 });
  return {
    read() {
      const stock = [...$('stockRows').rows].map((tr) => ({
        ...JSON.parse(tr.dataset.stockmeta || '{}'),
        ...Object.fromEntries(
          [...tr.querySelectorAll('[data-stock]')].map((e) => [
            e.dataset.stock,
            e.value === ''
              ? null
              : ['L', 'W', 'quantity', 'cost', 'T'].includes(e.dataset.stock)
                ? Number(e.value)
                : e.value,
          ]),
        ),
      }));
      const seconds = Number($('nestSeconds').value),
        min = Number($('offcutMin').value);
      if (
        !Number.isFinite(seconds) ||
        seconds < 1 ||
        seconds > 30 ||
        !Number.isFinite(min) ||
        min < 1
      )
        throw Error('ميزانية البحث أو حد البواقي غير صالح.');
      return {
        quality: $('nestQuality').value,
        workshopPolicy: $('nestRegular').checked ? 2 : undefined,
        timeMs: seconds * 1000,
        objective: $('nestObjective').value,
        offcutMin: min,
        stock: stock.length ? stock : undefined,
        seed: 1901,
      };
    },
    load(s) {
      $('nestQuality').value = s.quality || 'fast';
      $('nestRegular').checked = s.workshopPolicy === 2;
      $('nestSeconds').value = (s.timeMs || 5000) / 1000;
      $('nestObjective').value = s.objective || 'area';
      $('offcutMin').value = s.offcutMin || 100;
      $('stockRows').replaceChildren();
      for (const v of s.stock || []) row(v);
    },
    busy(b) {
      $('optimizeSheets').disabled = b;
      $('nestCancel').hidden = !b;
    },
  };
}
