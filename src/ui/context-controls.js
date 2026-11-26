import { drawPiece } from '../rendering/piece-preview.js';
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
  const zoom = document.createElement('button');
  zoom.id = 'pieceEdgeZoom';
  zoom.textContent = 'تكبير ومراجعة الحواف ⛶';
  svg.after(zoom);
  const dialog = document.createElement('dialog');
  dialog.id = 'pieceEdgeDialog';
  dialog.innerHTML =
    '<h2>شريط حواف القطعة</h2><svg id="pieceEdgeLarge" style="width:min(750px,85vw)"></svg><p id="pieceEdgeName"></p><button id="pieceEdgeApply">اعتماد</button><button id="pieceEdgeCancel">إلغاء</button>';
  document.body.append(dialog);
  zoom.onclick = () => {
    const state = read(),
      p = state.panels.find((p) => p.id === selected());
    if (!p) return;
    let edges = { ...p.edges };
    const changed = new Set();
    const draw = () =>
      drawPiece(
        $('pieceEdgeLarge'),
        p,
        edges,
        (key) => {
          edges[key] = !edges[key];
          if (edges[key] === p.edges[key]) changed.delete(key);
          else changed.add(key);
          $('pieceEdgeName').textContent = $('pieceEdgeLarge')
            .querySelector(`[data-edge="${key}"]`)
            .getAttribute('aria-label');
          draw();
        },
        state.E,
      );
    draw();
    $('pieceEdgeApply').onclick = () => {
      if (changed.size) setEdges(Object.fromEntries([...changed].map((key) => [key, edges[key]])));
      dialog.close();
    };
    $('pieceEdgeCancel').onclick = () => dialog.close();
    dialog.showModal();
  };

  const refresh = document.createElement('button');
  refresh.textContent = 'اقتراح الحواف المكشوفة للوحدة';
  refresh.id = 'contextAutoEdges';
  refresh.onclick = autoEdges;
  $('fpEdges').after(refresh);
  const drawerDetails = $('freeCellRear').closest('details');
  $('freeCellMount').closest('label').after($('freeCellThickness').closest('label'));
  const front = [
    'freeCellThickness',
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
    'freeCellBottomGroove',
    'freeCellBottomRise',
  ];
  const door = ['freeCellDoors', 'freeCellHinge'];
  function visibility() {
    const m = mode.value;
    for (const id of front)
      $(id).closest('label').hidden = !['door', 'drawer', 'sliding'].includes(m);
    for (const id of door) $(id).closest('label').hidden = m !== 'door';
    for (const id of drawer) $(id).closest('label').hidden = m !== 'drawer';
    $('freeCellBottomGroove').closest('label').hidden =
      m !== 'drawer' || $('freeCellBottomMode').value !== 'groove';
    drawerDetails.hidden = m !== 'drawer';
    $('slidingSettings').hidden = m !== 'sliding';
    for (const id of ['freeCellMount', 'freeCellGap', 'freeCellBetweenGap'])
      if (m === 'sliding') $(id).closest('label').hidden = true;
    $('freeShared').hidden = !['door', 'sliding'].includes(m);
    $('freeUnshare').hidden = !['door', 'sliding'].includes(m);
  }
  return {
    visibility,
    render() {
      const s = read(),
        p = s.panels.find((p) => p.id === selected()),
        spaces = [
          ...new Map(
            freeSpaces(s)
              .concat(freeRegions(s))
              .map((c) => [c.id, c]),
          ).values(),
        ];
      choice.replaceChildren(
        new Option('اختار خلية أو مساحة خلف واجهة', ''),
        ...spaces.map(
          (c) =>
            new Option(`${c.label || c.number} · ${Math.round(c.w)} × ${Math.round(c.h)} مم`, c.id),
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
      if (p) drawPiece(svg, p, p.edges, (key) => setEdges({ [key]: !p.edges[key] }), s.E);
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
