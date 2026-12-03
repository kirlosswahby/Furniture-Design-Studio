import { drawerSupportGaps } from './drawer-vertical.js';
import { internalDrawerParts, internalDrawerAreas } from './internal-drawers.js';
import { generateCabinet } from './generated-cabinet.js';
import { cellParts } from './free-cell.js';
import { freeSpaces, freeRegions } from './free-layout.js';

const sizes = { x: 'w', y: 'h', z: 'd' };
const overlap = (a, b, axes) =>
  axes.every(
    (k) => Math.min(a[k] + a[sizes[k]], b[k] + b[sizes[k]]) - Math.max(a[k], b[k]) > 0.011,
  );

/** Read existing generators for declared envelopes; measure the actual resolved boards independently.
 * No new default geometry, resizing, clearance or manufacturing policy is introduced here. */
export function clearanceMeasurements(state, parts) {
  const measurements = [],
    map = new Map(parts.map((p) => [p.id, p]));
  const add = (label, partIds, actual, required, exact = false) =>
    measurements.push({ label, partIds, actual, required, exact });
  if (state.drawerVerticalMin === 20 || state.sourceDocument?.model.drawerVerticalMin === 20)
    for (const g of drawerSupportGaps(parts))
      add('خلوص رأسي للصندوق عند لوح ' + g.direction, g.ids, g.gap, 20);
  const generated = generateCabinet(state)?.parts || [];
  let cellReference = [];
  if (state.layout?.cells?.length) {
    const regions = freeRegions(state),
      ids = new Set(regions.map((r) => r.id));
    const spaces = freeSpaces(state, true)
      .filter((r) => !ids.has(r.id))
      .concat(regions);
    cellReference = cellParts(state, spaces);
  }
  if (state.designerTools?.innerDrawers.length)
    cellReference.push(
      ...internalDrawerParts(
        state,
        internalDrawerAreas(state, freeSpaces(state, true).concat(freeRegions(state))),
      ),
    );
  for (const ref of generated.concat(cellReference)) {
    const p = map.get(ref.id);
    if (!p) continue; // Explicitly deleted source boards remain excluded, not regenerated.
    if (['face', 'drawerbox'].includes(ref.meta?.role)) {
      // Exact front/box envelopes retain the configured perimeter, inter-front and slide gaps.
      // Compare physical planes, including when they have no solid overlap at all.
      for (const axis of ['x', 'y', 'z']) {
        if (ref.meta?.role === 'face' && p.binding === 'fixed') {
          if (axis !== 'z') {
            add('حد خلوص الواجهة الخاصة ' + axis, [p.id], p[axis] - ref[axis], 0);
            add(
              'حد نهاية الواجهة الخاصة ' + axis,
              [p.id],
              ref[axis] + ref[sizes[axis]] - p[axis] - p[sizes[axis]],
              0,
            );
          }
          continue;
        }
        add('مستوى بداية ' + axis + ' للواجهة/الصندوق', [p.id], p[axis], ref[axis], true);
        add(
          'مستوى نهاية ' + axis + ' للواجهة/الصندوق',
          [p.id],
          p[axis] + p[sizes[axis]],
          ref[axis] + ref[sizes[axis]],
          true,
        );
      }
    }
    if (['shelf', 'divider'].includes(ref.layoutKind) && p.rearDepth === undefined) {
      add('ارتداد الجزء الأصلي عن المقدمة', [p.id], p.z, ref.z);
      add('خلوص الجزء الأصلي عند الخلف', [p.id], state.D - p.z - p.d, state.D - ref.z - ref.d);
    }
  }
  // Independently measure neighbour gaps, rather than accepting only front envelopes.
  const fronts = parts.filter((p) => p.meta?.role === 'face' && !p.meta?.sliding);
  const references = new Map(generated.concat(cellReference).map((p) => [p.id, p]));
  const supports = generated.filter((p) =>
    ['sideL', 'sideR', 'divider', 'shelf', 'top', 'bottom', 'rail', 'back'].includes(p.layoutKind),
  );
  for (const ref of generated.concat(cellReference)) {
    const actual = map.get(ref.id);
    if (!actual) continue;
    const role = ref.meta?.role;
    if (!['face', 'drawerbox', 'shelf', 'divider'].includes(role)) continue;
    if (['shelf', 'divider'].includes(role) && actual.rearDepth !== undefined) continue;
    for (const axis of role === 'drawerbox'
      ? ['x', 'y', 'z']
      : role === 'face'
        ? ['x', 'y']
        : ['z']) {
      if (role === 'face' && ref.z < 0) continue; // Overlay perimeter is defined by its declared front envelope.
      const size = sizes[axis],
        other = axis === 'x' ? ['y'] : axis === 'y' ? ['x'] : ['x', 'y'];
      const candidates = supports.filter(
        (b) => b.id !== ref.id && map.has(b.id) && overlap(ref, b, other),
      );
      for (const direction of [-1, 1]) {
        const side = candidates
          .filter((b) =>
            direction < 0
              ? b[axis] + b[size] <= ref[axis] + 0.011
              : b[axis] >= ref[axis] + ref[size] - 0.011,
          )
          .sort((a, b) =>
            direction < 0 ? b[axis] + b[size] - a[axis] - a[size] : a[axis] - b[axis],
          );
        const b = side[0];
        if (!b) continue;
        const ab = map.get(b.id);
        const required =
          direction < 0 ? ref[axis] - b[axis] - b[size] : b[axis] - ref[axis] - ref[size];
        const measured =
          direction < 0
            ? actual[axis] - ab[axis] - ab[size]
            : ab[axis] - actual[axis] - actual[size];
        add(
          'خلوص فعلي مع الدعامة ' + axis,
          [actual.id, ab.id],
          measured,
          required,
          role === 'drawerbox' && axis === 'x',
        );
      }
    }
  }
  for (let i = 0; i < fronts.length; i++)
    for (const b of fronts.slice(i + 1)) {
      const a = fronts[i],
        ra = references.get(a.id),
        rb = references.get(b.id);
      if (!ra || !rb) continue;
      for (const axis of ['x', 'y']) {
        const other = axis === 'x' ? 'y' : 'x';
        if (!overlap(ra, rb, [other])) continue;
        const [lo, hi] = ra[axis] < rb[axis] ? [ra, rb] : [rb, ra];
        const required = hi[axis] - lo[axis] - lo[sizes[axis]];
        if (required < -0.011) continue;
        const ap = map.get(lo.id),
          bp = map.get(hi.id);
        add(
          'المسافة الفعلية بين الواجهتين ' + axis,
          [ap.id, bp.id],
          bp[axis] - ap[axis] - ap[sizes[axis]],
          required,
        );
      }
    }
  const boards = state.layout?.boards || [],
    gap = state.layout?.gap || 0;
  const frame = {
    $left: parts.find((p) => p.layoutKind === 'sideL'),
    $right: parts.find((p) => p.layoutKind === 'sideR'),
    $bottom: parts.find((p) => p.layoutKind === 'bottom'),
    $top: parts.find((p) => p.layoutKind === 'top'),
  };
  const edge = (ref, side) => {
    if (Number.isFinite(ref)) return ref;
    const p = frame[ref] || map.get(ref);
    if (p)
      return ['left', 'bottom'].includes(side)
        ? p[side === 'left' ? 'x' : 'y'] + p[side === 'left' ? 'w' : 'h']
        : p[side === 'right' ? 'x' : 'y'];
    if (ref === '$top')
      return Math.min(
        state.H,
        ...parts.filter((p) => p.layoutKind === 'rail' && p.y >= state.H / 2).map((p) => p.y),
      );
    return ref === '$right' ? state.W : ref === '$top' ? state.H : 0;
  };
  const backs = parts.filter((p) => p.layoutKind === 'back');
  for (const p of parts.filter((p) => ['shelf', 'divider'].includes(p.layoutKind))) {
    const board = boards.find((b) => b.id === (p.sourceId || p.id));
    if (board?.bounds && !p.templatePart) {
      const horizontal = p.layoutKind === 'shelf',
        axis = horizontal ? 'x' : 'y',
        size = sizes[axis];
      const ends = horizontal ? ['left', 'right'] : ['bottom', 'top'];
      const segment = p.segmentKey?.split('|');
      for (let i = 0; i < 2; i++) {
        const splitRef = segment?.[i + 1],
          ref = splitRef && !['start', 'end'].includes(splitRef) ? splitRef : board.bounds[ends[i]];
        const isInternal = typeof ref === 'string' && !ref.startsWith('$');
        const required =
          isInternal ||
          (ends[i] === 'top' &&
            ref === '$top' &&
            !frame.$top &&
            parts.some((p) => p.layoutKind === 'rail'))
            ? gap
            : 0;
        const plane = edge(ref, ends[i]);
        add(
          'خلوص اتصال ' + ends[i],
          [p.id, ...(isInternal ? [ref] : [])],
          i ? plane - p[axis] - p[size] : p[axis] - plane,
          required,
        );
      }
    }
    if (!p.templatePart) {
      const explicit = p.cellRecess ?? state.frontRecess;
      if (explicit !== undefined && !p.depthOverride && p.binding !== 'fixed')
        add('ارتداد المقدمة المحدد', [p.id], p.z, explicit);
      if (backs.length) {
        const required =
          p.binding === 'fixed' ? (state.rearClearance ?? 0) : (state.rearClearance ?? 2);
        for (const b of backs.filter((b) => overlap(p, b, ['x', 'y'])))
          add('الخلوص خلف الرف/القاطع', [p.id, b.id], b.z - p.z - p.d, required);
      }
    }
    for (const f of parts.filter((p) => p.meta?.role === 'face')) {
      if (f.meta?.sliding) {
        const zone = {
          x: f.meta.systemX,
          w: f.meta.systemWidth,
          y: f.meta.systemY,
          h: f.meta.systemHeight,
        };
        if (overlap(p, zone, ['x', 'y']))
          add('حيز الجرار وخلوصه', [p.id, f.id], p.z, f.meta.systemDepth + f.meta.clearance);
      } else if (
        p.templatePart &&
        references.has(p.id) &&
        references.has(f.id) &&
        f.z >= 0 &&
        overlap(p, f, ['x', 'y'])
      ) {
        const rp = references.get(p.id),
          rf = references.get(f.id);
        if (overlap(rp, rf, ['x', 'y']) && rp.z >= rf.z + rf.d - 0.011)
          add('خلوص الجزء الأصلي خلف الواجهة', [p.id, f.id], p.z - f.z - f.d, rp.z - rf.z - rf.d);
      } else if (
        !p.templatePart &&
        f.z >= 0 &&
        overlap(p, f, ['x', 'y']) &&
        (state.interiorVersion === 1 ||
          (state.frontRecess === undefined && p.cellRecess === undefined && f.cellId))
      ) {
        add('خلوص الرف/القاطع خلف الواجهة الغاطسة', [p.id, f.id], p.z - f.z - f.d, 2);
      }
    }
  }
  return measurements;
}
