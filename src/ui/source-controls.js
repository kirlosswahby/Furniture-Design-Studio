import { sourceManufacturingKeys } from '../application/unit-settings.js';
/** Inline access to the existing parametric controllers. No manufacturing formulas live here.
 * Each event runs synchronously against a fresh isolated source session; only its document is
 * offered to the workspace's normal preview/history transaction. Native session identity,
 * history and display state are restored even when a control or validation throws.
 */
export function createSourceControls({
  element: $,
  captureSession,
  restoreSession,
  openDocument,
  snapshot,
  getError,
}) {
  let read,
    commit,
    busy = false,
    signature = null;
  const roots = [];
  function isolated(doc, task) {
    const session = captureSession();
    busy = true;
    try {
      openDocument(structuredClone(doc));
      task?.();
      return { document: snapshot(), error: getError() };
    } finally {
      restoreSession(session);
      busy = false;
    }
  }
  function prune() {
    // Cell equipment already has one editor. Keep source topology/shelf positioning only.
    for (const el of $('bayControls').querySelectorAll('[data-cell]')) {
      const key = el.dataset.cell.split(':').at(-1);
      el.closest('.field').hidden = !['shelves', 'shelfDepth'].includes(key);
    }
    for (const el of $('bayControls').querySelectorAll(
      '[data-drawerheight], [data-equal-drawers]',
    )) {
      const block = el.closest('.embedded');
      if (block) block.hidden = true;
    }
    // Width/equipment/drawer fields for a desk bank already exist in cell settings.
    for (const el of $('deskSettings').querySelectorAll('[data-dcell]')) {
      const keep = ['hasBack', 'baseStyle', 'baseHeight', 'shelves', 'shelfDepth'].includes(
        el.dataset.dcell.split(':')[1],
      );
      const field = el.closest('.field') || el.closest('label');
      if (field) field.hidden = !keep;
    }
    for (const el of $('deskSettings').querySelectorAll(
      '[data-ddrawer-height], [data-desk-equal-drawers]',
    )) {
      const block = el.closest('.embedded');
      if (block) block.hidden = true;
    }
    $('unitDrawerDefaults').hidden = !!read().sourceDocument?.template?.startsWith('studyDesk');
    const mount = $('deskSettings').querySelector('[data-desk="mount"]');
    if (mount) mount.closest('.field').hidden = true;
    $('splitSection').querySelector('h2').textContent = 'تقسيم الفتحات والمستويات وأرفف الوحدة';
    $('deskSettings')
      .querySelector('h2')
      ?.replaceChildren(document.createTextNode('تكوين المكتب والجسم الجانبي'));
  }
  function selector(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    const entries = Object.entries(el.dataset).filter(([key]) => key !== 'sourceControl');
    if (!entries.length) return null;
    return (
      el.tagName.toLowerCase() +
      entries
        .map(
          ([key, value]) =>
            `[data-${key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${CSS.escape(value)}"]`,
        )
        .join('')
    );
  }
  function handle(e) {
    if (busy) return;
    const el = e.target.closest('input,select,button');
    if (!el || (e.type === 'click' && el.tagName !== 'BUTTON')) return;
    const path = selector(el),
      doc = read().sourceDocument;
    if (!path || !doc) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const value = el.value,
      checked = el.checked;
    try {
      const result = isolated(doc, () => {
        const fresh = document.querySelector(path);
        if (!fresh) throw Error('تغيرت القطعة أو الخلية؛ أعد اختيارها.');
        fresh.value = value;
        if (fresh.type === 'checkbox') fresh.checked = checked;
        fresh.dispatchEvent(new Event(e.type, { bubbles: true, cancelable: true }));
      });
      sync(true);
      if (result.error) throw Error(result.error);
      if (JSON.stringify(result.document) !== JSON.stringify(doc)) commit(result.document);
    } catch (err) {
      sync(true);
      alert(err.message);
    }
  }
  function sync(force = false) {
    if (!read || busy) return;
    const doc = read().sourceDocument;
    for (const root of roots) root.hidden = !doc;
    const desk = doc?.template?.startsWith('studyDesk');
    if (roots.length) {
      roots[0].hidden = !doc || desk;
      roots[1].hidden = !doc || !desk;
    }
    if (!doc) {
      signature = null;
      return;
    }
    const next = JSON.stringify(doc);
    if (!force && signature === next) return;
    isolated(doc);
    prune();
    signature = next;
  }
  return {
    mount(options) {
      ({ read, commit } = options);
      const make = (id, title, note, host) => {
        const root = document.createElement('details');
        root.className = 'card embedded';
        root.id = id;
        const summary = document.createElement('summary');
        summary.textContent = title;
        const p = document.createElement('p');
        p.className = 'notice';
        p.textContent = note;
        root.append(summary, p);
        host.append(root);
        roots.push(root);
        for (const name of ['change', 'click']) root.addEventListener(name, handle, true);
        return root;
      };
      const divisions = make(
        'unitDivisionSettings',
        'الفتحات والمستويات وأرفف الوحدة',
        'تعديل التقسيم القائم وأرففه؛ لإضافة ألواح حرة استخدم أدوات الإضافة. كل تغيير يُعرض في معاينة قبل الاعتماد.',
        $('freeAddShelves').closest('.card'),
      );
      divisions.append($('splitSection'));
      const desk = make(
        'unitDeskSettings',
        'تكوين المكتب',
        'يظهر للمكاتب: الجسم والظهر والأرجل لكل جانب، وعارضة الربط. الواجهة والأدراج وعرض الوحدة الجانبية تُعدل من ضبط الخلايا.',
        $('workspaceBodyApply').parentElement,
      );
      desk.append($('deskSettings'));
      const general = make(
        'unitManufacturingSettings',
        'إعدادات التصنيع العامة للوحدة',
        'قيم المصدر العامة؛ تؤثر على الأجزاء التي تتبعها. التخصيصات المحلية في ضبط الخلايا تظل مستقلة. راجع معاينة القطع قبل الاعتماد.',
        $('workspaceBodyApply').parentElement,
      );
      const grid = document.createElement('div');
      grid.className = 'two';
      const drawers = document.createElement('details');
      drawers.id = 'unitDrawerDefaults';
      const drawerTitle = document.createElement('summary');
      drawerTitle.textContent = 'القيم العامة لتصنيع الأدراج';
      const drawerGrid = document.createElement('div');
      drawerGrid.className = 'two';
      drawers.append(drawerTitle, drawerGrid);
      general.append(grid, drawers);
      // Actual general-source fields have no equivalent global controller in the workspace.
      for (const id of sourceManufacturingKeys) {
        const field = $(id).closest('.field');
        (['FT', 'G', 'mount', 'doorGap', 'shelfType', 'shelfRecess'].includes(id)
          ? grid
          : drawerGrid
        ).append(field);
      }
      $('mount').previousElementSibling.textContent = 'تركيب الواجهات العام للوحدة';
      const label = $('shelfRecess').previousElementSibling;
      label.textContent = 'ارتداد أرفف المصدر الافتراضي من الأمام (مم)';
      sync();
    },
    sync,
  };
}
