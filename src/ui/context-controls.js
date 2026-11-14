import { edgeAxes } from '../engine/free-edges.js';
import { freeSpaces, freeRegions } from '../engine/free-layout.js';
/** Context-only presentation. No manufacturing equations live in this controller. */
export function mountContextControls({
  element: $,
  read,
  selected,
  target,
  selectSpace,
  setEdges,
  autoEdges,
}) {
  const mode = $('freeCellMode'),
    card = mode.closest('.card');
  const choice = document.createElement('select');
  choice.id = 'contextCellChoice';
  choice.setAttribute('aria-label', 'اختيار الخلية');
  card.querySelector('h2').after(choice);
  choice.onchange = () => {
    if (choice.value) selectSpace(choice.value);
  };
  const behind = document.createElement('button');
  behind.id = 'contextBehind';
  behind.textContent = 'اختيار المساحة خلف الواجهة';
  $('freeSourceInfo').after(behind);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'contextEdges';
  svg.setAttribute('viewBox', '0 0 300 190');
  svg.style.width = '100%';
  svg.setAttribute('aria-label', 'شريط الحواف: الأخضر مفعّل');
  $('fpEdges').before(svg);
  const refresh = document.createElement('button');
  refresh.textContent = 'اقتراح الحواف المكشوفة للوحدة';
  refresh.id = 'contextAutoEdges';
  refresh.onclick = autoEdges;
  $('fpEdges').after(refresh);
  const front = [
    'freeCellMount',
    'freeCellGap',
    'freeCellBetweenGap',
    'freeCellHandle',
    'freeCellHandleSize',
    'freeCellHandlePosition',
  ];
  const drawer = [
    'freeCellDrawers',
    'freeCellSlide',
    'freeCellDepth',
    'freeCellRear',
    'freeCellTopOffset',
    'freeCellBottomOffset',
    'freeCellDrawerT',
    'freeCellBottomT',
    'freeCellHeights',
    'freeCellBottomMode',
    'freeCellBottomRise',
  ];
  const door = ['freeCellDoors', 'freeCellHinge'];
  function visibility() {
    const m = mode.value;
    for (const id of front) $(id).closest('label').hidden = !['door', 'drawer'].includes(m);
    for (const id of door) $(id).closest('label').hidden = m !== 'door';
    for (const id of drawer) $(id).closest('label').hidden = m !== 'drawer';
    $('freeCellThickness').closest('details').hidden = m !== 'drawer';
    $('freeShared').hidden = m !== 'door';
    $('freeUnshare').hidden = m !== 'door';
  }
  return {
    visibility,
    render() {
      const s = read(),
        p = s.panels.find((p) => p.id === selected()),
        spaces = freeSpaces(s).concat(freeRegions(s));
      choice.replaceChildren(
        new Option('اختار خلية أو مساحة خلف واجهة', ''),
        ...spaces.map(
          (c) => new Option(`${c.number} · ${Math.round(c.w)} × ${Math.round(c.h)} مم`, c.id),
        ),
      );
      choice.value = target() || '';
      behind.hidden = p?.meta?.role !== 'face';
      behind.onclick = () => {
        const r =
          freeRegions(s).find((c) => c.sourceFaces?.includes(p.id)) ||
          spaces.find((c) => c.id === p.cellSpace);
        if (r) selectSpace(r.id);
      };
      svg.style.display = p ? '' : 'none';
      if (p) {
        const a = edgeAxes(p),
          labels = { x: 'العرض', y: 'الارتفاع', z: 'العمق' };
        svg.innerHTML = `<rect x="35" y="30" width="230" height="125" fill="#f6eddc"/><text x="150" y="92" text-anchor="middle" font-size="13">${labels[a[0]]} × ${labels[a[1]]}</text><text x="150" y="180" text-anchor="middle" font-size="11">اضغط الحرف؛ أخضر = شريط · رمادي = بدون</text>`;
        for (const [key, xy] of [
          ['top', [35, 30, 265, 30]],
          ['bottom', [35, 155, 265, 155]],
          ['left', [35, 30, 35, 155]],
          ['right', [265, 30, 265, 155]],
        ]) {
          const line = document.createElementNS(svg.namespaceURI, 'rect');
          ['x1', 'y1', 'x2', 'y2'].forEach((k, i) => line.setAttribute(k, xy[i]));
          line.setAttribute('x', Math.min(xy[0], xy[2]) - 5);
          line.setAttribute('y', Math.min(xy[1], xy[3]) - 5);
          line.setAttribute('width', Math.max(10, Math.abs(xy[2] - xy[0])));
          line.setAttribute('height', Math.max(10, Math.abs(xy[3] - xy[1])));
          line.setAttribute('fill', p.edges[key] ? '#16a34a' : '#94a3b8');
          line.setAttribute('stroke', p.edges[key] ? '#16a34a' : '#94a3b8');
          line.setAttribute('stroke-width', '10');
          line.setAttribute('tabindex', '0');
          line.setAttribute('role', 'button');
          line.setAttribute('aria-label', key);
          line.dataset.edge = key;
          line.style.cursor = 'pointer';
          line.onclick = () => setEdges({ [key]: !p.edges[key] });
          line.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              line.onclick();
            }
          };
          svg.append(line);
          const axis = ['top', 'bottom'].includes(key) ? a[0] : a[1];
          const names = { x: ['يسار', 'يمين'], y: ['أسفل', 'أعلى'], z: ['أمام', 'خلف'] };
          const text = document.createElementNS(svg.namespaceURI, 'text');
          text.textContent = names[axis][['bottom', 'right'].includes(key) ? 1 : 0];
          text.setAttribute('x', key === 'left' ? 17 : key === 'right' ? 282 : 150);
          text.setAttribute('y', key === 'top' ? 17 : key === 'bottom' ? 171 : 92);
          text.setAttribute('text-anchor', 'middle');
          text.setAttribute('font-size', '10');
          text.style.pointerEvents = 'none';
          svg.append(text);
        }
      }
      $('workspaceBinding').disabled = !p || !['shelf', 'divider'].includes(p.layoutKind);
      $('workspaceBindingApply').disabled = $('workspaceBinding').disabled;
      if (p) {
        $('fpFit').closest('.field').hidden = !['shelf'].includes(p.layoutKind);
        $('fpRole').closest('.field').hidden = !!p.templatePart;
      }
      visibility();
    },
  };
}
