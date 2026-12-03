import { drawerCapacity } from '../engine/drawer-capacity.js';
import { allocateDrawerHeights } from '../engine/drawer-allocation.js';
import { cellConfigurations } from '../engine/cell-configuration.js';
export function mountDrawerPlanner({ element: $, read, ids, changed }) {
  const panel = document.createElement('div');
  panel.id = 'drawerPlanner';
  panel.className = 'card embedded';
  panel.innerHTML =
    '<h3>توزيع ارتفاعات الأدراج — من أسفل لأعلى</h3><p>حدد المقاسات المطلوبة واترك باقي الأدراج تلقائية. الحساب يراعي خلوصات الواجهات.</p><div id="drawerHeightRows"></div><p id="drawerBalance" role="status"></p><button type="button" id="drawerRemainder">توزيع الباقي تلقائيًا</button><button type="button" id="drawerEqual">كل الأدراج بالتساوي</button>';
  $('freeCellHeights').closest('label').before(panel);
  let values = [],
    net = 0,
    last = [];
  function write() {
    $('freeCellHeights').value = values.join(',');
    changed('heights');
    balance();
  }
  function config() {
    const selected = ids();
    if (selected.length !== 1)
      throw Error('اختر خلية واحدة لضبط ارتفاعاتها؛ التعديل المتعدد متاح من إعدادات الخلايا.');
    const cfg = { ...cellConfigurations(read(), selected[0])[0] };
    for (const [id, k] of Object.entries({
      freeCellMode: 'mode',
      freeCellMount: 'mount',
      freeCellDrawers: 'drawers',
      freeCellGap: 'gap',
      freeCellBetweenGap: 'betweenGap',
      freeCellSlide: 'slide',
      freeCellDepth: 'depth',
      freeCellRear: 'rear',
      freeCellTopOffset: 'topOffset',
      freeCellBottomOffset: 'bottomOffset',
      freeCellBottomMode: 'bottomMode',
      freeCellBottomGroove: 'bottomGroove',
      freeCellBottomRise: 'bottomRise',
      freeCellDrawerT: 'drawerT',
      freeCellBottomT: 'bottomT',
      freeCellThickness: 'thickness',
    }))
      cfg[k] = ['mode', 'mount', 'bottomMode'].includes(k) ? $(id).value : Number($(id).value);
    cfg.clearanceVersion = 2;
    return { id: selected[0], cfg };
  }
  function balance() {
    let summary = '';
    net = 0;
    try {
      const { id, cfg } = config();
      net = drawerCapacity(read(), id, cfg);
      const fixed = values.reduce((n, v) => n + v, 0),
        n = values.filter((v) => v === 0).length;
      summary =
        'الصافي المتاح للواجهات: ' +
        net.toFixed(2) +
        ' مم · المحدد: ' +
        fixed.toFixed(2) +
        ' مم · المتبقي: ' +
        (net - fixed).toFixed(2) +
        ' مم · تلقائي: ' +
        n;
      $('drawerBalance').textContent = summary;
      const result = allocateDrawerHeights(values, cfg.drawers, net);
      last = result.heights;
      for (const [i, el] of [...panel.querySelectorAll('[data-result]')].entries())
        el.textContent = 'الفعلي: ' + last[i].toFixed(2) + ' مم';
      $('drawerBalance').className = 'good';
    } catch (e) {
      last = [];
      for (const el of panel.querySelectorAll('[data-result]')) el.textContent = '';
      $('drawerBalance').className = 'error';
      $('drawerBalance').textContent = (summary ? summary + ' · ' : '') + e.message;
    }
  }
  function sync() {
    net = 0;
    panel.hidden = $('freeCellMode').value !== 'drawer';
    if (panel.hidden) return;
    const count = Number($('freeCellDrawers').value);
    if (!Number.isInteger(count) || count < 1 || count > 12) {
      $('drawerHeightRows').replaceChildren();
      $('drawerBalance').textContent = 'عدد الأدراج من1 إلى12.';
      return;
    }
    let raw = $('freeCellHeights').value.trim();
    values = raw ? raw.split(/[,،;؛]/).map(Number) : [];
    if (values.length > count) {
      values = values.slice(0, count);
      $('freeCellHeights').value = values.join(',');
      changed('heights');
    }
    while (values.length < count) values.push(0);
    $('drawerHeightRows').replaceChildren();
    for (let i = 0; i < count; i++) {
      const row = document.createElement('div');
      row.className = 'two';
      const l = document.createElement('label');
      l.textContent = 'درج ' + (i + 1) + ' — الارتفاع مم';
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '1';
      input.step = '.1';
      input.dataset.drawerHeight = i;
      input.value = values[i] || '';
      input.disabled = values[i] === 0;
      l.append(input);
      const autoLabel = document.createElement('label'),
        auto = document.createElement('input');
      auto.type = 'checkbox';
      auto.dataset.drawerAuto = i;
      auto.checked = values[i] === 0;
      autoLabel.append(auto, ' تلقائي ');
      const result = document.createElement('span');
      result.dataset.result = i;
      autoLabel.append(result);
      input.oninput = () => {
        values[i] = Number(input.value);
        write();
      };
      input.onchange = () =>
        $('freeCellHeights').dispatchEvent(new Event('change', { bubbles: true }));
      auto.onchange = () => {
        values[i] = auto.checked ? 0 : last[i] || 100;
        write();
        sync();
        $('freeCellHeights').dispatchEvent(new Event('change', { bubbles: true }));
      };
      row.append(l, autoLabel);
      $('drawerHeightRows').append(row);
    }
    $('drawerBalance').textContent = '';
    balance();
  }
  $('drawerRemainder').onclick = () => {
    if (!values.includes(0)) values[values.length - 1] = 0;
    write();
    sync();
    $('freeCellHeights').dispatchEvent(new Event('change', { bubbles: true }));
  };
  $('drawerEqual').onclick = () => {
    values = values.map(() => 0);
    write();
    sync();
    $('freeCellHeights').dispatchEvent(new Event('change', { bubbles: true }));
  };
  return { sync };
}
