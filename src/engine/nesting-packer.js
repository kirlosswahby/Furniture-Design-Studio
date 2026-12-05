import { repeatKey, repeatedGroups, gridChoices } from './nesting-repeat-grid.js';
import { grainMatchBlocks } from './grain-match.js';
import { facadeBlocks, facadePlacements } from './facade-match.js';
import { provePlacement } from './guillotine-layout.js';
import { stockOptions, groupKey, allowedOrientations, EPS, splitRect } from './nesting-contract.js';
export function packSequence(
  items,
  settings,
  {
    score = 0,
    split = 0,
    stockRank = [],
    random = () => 0,
    restricted = 1,
    maxSheets = Infinity,
    repeatBatch = 0,
    deadline = Infinity,
    regularRotation = null,
  } = {},
) {
  const stock = stockOptions(settings),
    used = new Map(),
    sheets = [];
  const workItems = facadeBlocks(grainMatchBlocks(items, settings.kerf)),
    pending = repeatBatch ? new Set(workItems) : null,
    groups = repeatBatch ? repeatedGroups(workItems) : null;
  for (const part of workItems) {
    if (pending && !pending.has(part)) continue;
    if (repeatBatch && Date.now() > deadline) throw Error('انتهت ميزانية مرشح التكرار.');
    const available = repeatBatch
      ? (groups.get(repeatKey(part)) || [part]).filter((p) => pending.has(p))
      : [part];
    const choices = [];
    for (let si = 0; si < sheets.length + stock.length; si++) {
      const existing = si < sheets.length,
        sh = existing ? sheets[si] : null,
        product = existing ? stock.find((s) => s.id === sh.stockId) : stock[si - sheets.length];
      if (
        (existing && groupKey(part) !== groupKey(sh)) ||
        (!existing &&
          (sheets.length >= maxSheets ||
            (product.quantity !== null && (used.get(product.id) || 0) >= product.quantity))) ||
        (part.materialId && settings.stock?.length && product.materialId !== part.materialId) ||
        (product.materialId && product.materialId !== part.materialId) ||
        (product.material &&
          !(product.materialId && product.materialId === part.materialId) &&
          product.material !== part.material) ||
        (product.stockGroup && product.stockGroup !== part.stockGroup) ||
        (product.T && Number(product.T) !== Number(part.T))
      )
        continue;
      const free = existing
        ? sh.free
        : [
            {
              x: settings.trim,
              y: settings.trim,
              w: product.L - 2 * settings.trim,
              h: product.W - 2 * settings.trim,
              node: 0,
            },
          ];
      for (let fi = 0; fi < free.length; fi++)
        for (const op of allowedOrientations(part, settings, product)
          .filter(
            (o, _, opts) =>
              regularRotation === null ||
              opts.length < 2 ||
              o.rotated === regularRotation ||
              part.matchMembers ||
              part.facadeMembers,
          )
          .flatMap((o) =>
            repeatBatch
              ? gridChoices(o, free[fi], available.length, settings.kerf, repeatBatch)
              : [o],
          )) {
          const r = free[fi],
            dx = r.w - op.l,
            dy = r.h - op.w;
          if (dx < -EPS || dy < -EPS) continue;
          const fit =
            score === 0
              ? r.w * r.h - op.l * op.w
              : score === 1
                ? Math.min(dx, dy)
                : score === 2
                  ? Math.max(dx, dy)
                  : r.y * 1e6 + r.x;
          const rank = stockRank.indexOf(product.id),
            cost = settings.objective === 'cost' ? product.cost : product.L * product.W;
          choices.push({
            si,
            fi,
            op,
            product,
            existing,
            fit,
            batchCount: op.batchCount || 1,
            rank: rank < 0 ? stock.length : rank,
            cost,
          });
        }
    }
    choices.sort(
      (a, b) =>
        Number(b.existing) - Number(a.existing) ||
        (!a.existing ? (stockRank.length ? a.rank - b.rank : a.cost - b.cost) : 0) ||
        (repeatBatch ? b.batchCount - a.batchCount : 0) ||
        a.fit - b.fit ||
        a.si - b.si ||
        a.fi - b.fi ||
        Number(a.op.rotated) - Number(b.op.rotated),
    );
    if (!choices.length) throw Error('القطعة لا تدخل في المخزون مع العروق والهوامش: ' + part.code);
    // Diversify only among existing sheets or the same best stock choice, never bypass stock constraints.
    const pool = choices
        .filter(
          (c) =>
            c.existing === choices[0].existing &&
            (c.existing || c.product.id === choices[0].product.id),
        )
        .slice(0, restricted),
      chosen = pool[Math.floor(random() * pool.length)] || choices[0];
    let sh;
    if (chosen.existing) sh = sheets[chosen.si];
    else {
      const p = chosen.product,
        r = {
          x: settings.trim,
          y: settings.trim,
          w: p.L - 2 * settings.trim,
          h: p.W - 2 * settings.trim,
        };
      sh = {
        id: sheets.length + 1,
        material: part.material,
        ...(part.materialId ? { materialId: part.materialId } : {}),
        T: Number(part.T),
        stockGroup: part.stockGroup || '',
        stockId: p.id,
        L: p.L,
        W: p.W,
        grain: p.grain,
        cost: p.cost,
        free: [{ ...r, node: 0 }],
        tree: { root: 0, nodes: [r] },
        placements: [],
        cuts: [],
        schemaVersion: 2,
      };
      sheets.push(sh);
      used.set(p.id, (used.get(p.id) || 0) + 1);
    }
    let r = sh.free.splice(chosen.fi, 1)[0];
    const { l, w } = chosen.op,
      dx = r.w - l,
      dy = r.h - w,
      vertical =
        split === 0 ? dx >= dy : split === 1 ? false : split === 2 ? true : dx * r.h >= dy * r.w;
    const cut = (axis, at) => {
      const rects = splitRect(r, axis, at, settings.kerf),
        n = sh.tree.nodes[r.node],
        children = rects.map((rect) => {
          const clean = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
          sh.tree.nodes.push(clean);
          return { ...clean, node: sh.tree.nodes.length - 1 };
        });
      n.axis = axis;
      n.at = at;
      n.children = children.map((c) => c.node);
      sh.cuts.push({
        axis,
        at,
        x: r.x,
        y: r.y,
        length: axis === 'V' ? r.h : r.w,
        step: sh.cuts.length + 1,
      });
      if (children[1]) sh.free.push(children[1]);
      r = children[0];
    };
    if (vertical) {
      if (dx > EPS) cut('V', r.x + l);
      if (dy > EPS) cut('H', r.y + w);
    } else {
      if (dy > EPS) cut('H', r.y + w);
      if (dx > EPS) cut('V', r.x + l);
    }
    if (chosen.op.batchCount > 1) {
      const { columns, rows, itemL, itemW } = chosen.op,
        members = available.slice(0, chosen.op.batchCount);
      let rowRect = r,
        index = 0;
      for (let row = 0; row < rows; row++) {
        r = rowRect;
        if (row < rows - 1) {
          cut('H', r.y + itemW);
          rowRect = sh.free.pop();
        }
        let columnRect = r;
        for (let col = 0; col < columns; col++) {
          r = columnRect;
          if (col < columns - 1) {
            cut('V', r.x + itemL);
            columnRect = sh.free.pop();
          }
          const member = members[index++];
          sh.tree.nodes[r.node].partCode = member.code;
          sh.placements.push({
            code: member.code,
            x: r.x,
            y: r.y,
            L: itemL,
            W: itemW,
            rotated: chosen.op.rotated,
          });
          pending.delete(member);
        }
      }
    } else if (part.facadeMembers) {
      const placements = facadePlacements(part, chosen.op.rotated, r.x, r.y),
        local = provePlacement({ x: r.x, y: r.y, w: l, h: w }, placements, settings.kerf, {
          deadline,
        });
      const mapping = local.tree.nodes.map((_, i) =>
        i === 0 ? r.node : sh.tree.nodes.length + i - 1,
      );
      for (let i = 1; i < local.tree.nodes.length; i++) sh.tree.nodes.push({});
      local.tree.nodes.forEach((n, i) => {
        sh.tree.nodes[mapping[i]] = {
          ...n,
          ...(n.children ? { children: n.children.map((j) => mapping[j]) } : {}),
        };
      });
      sh.cuts.push(...local.cuts.map((c, i) => ({ ...c, step: sh.cuts.length + i + 1 })));
      sh.free.push(...local.free.map((q) => ({ ...q, node: mapping[q.node] })));
      sh.placements.push(...placements);
    } else if (part.matchMembers) {
      const rotated = chosen.op.rotated,
        vertical = (part.matchAxis === 'L') !== rotated;
      const ordered =
        rotated && part.matchAxis === 'W' ? [...part.matchMembers].reverse() : part.matchMembers;
      let remainder = r;
      for (let i = 0; i < ordered.length; i++) {
        r = remainder;
        const member = ordered[i],
          ml = rotated ? Number(member.W) : Number(member.L),
          mw = rotated ? Number(member.L) : Number(member.W);
        if (i < ordered.length - 1) {
          const before = sh.free.length;
          cut(vertical ? 'V' : 'H', vertical ? r.x + ml : r.y + mw);
          if (sh.free.length !== before + 1) throw Error('تعذر فصل مجموعة العروق.');
          remainder = sh.free.pop();
        }
        sh.tree.nodes[r.node].partCode = member.code;
        sh.placements.push({ code: member.code, x: r.x, y: r.y, L: ml, W: mw, rotated });
      }
    } else {
      sh.tree.nodes[r.node].partCode = part.code;
      sh.placements.push({
        code: part.code,
        x: r.x,
        y: r.y,
        L: l,
        W: w,
        rotated: chosen.op.rotated,
      });
    }
    pending?.delete(part);
    sh.free.sort((a, b) => a.y - b.y || a.x - b.x);
  }
  return sheets;
}
export function planMetrics(plan, settings) {
  const min = settings.offcutMin ?? 100,
    free = plan.flatMap((s) => s.free || []),
    usable = free.filter((r) => r.w >= min && r.h >= min),
    area = plan.reduce((n, s) => n + s.L * s.W, 0),
    piecesArea = plan.reduce((n, s) => n + s.placements.reduce((n, p) => n + p.L * p.W, 0), 0);
  const rotations = new Map();
  for (const sh of plan)
    for (const p of sh.placements) {
      if (Math.abs(p.L - p.W) < EPS) continue;
      const l = p.rotated ? p.W : p.L,
        w = p.rotated ? p.L : p.W,
        key = JSON.stringify([groupKey(sh), l, w]);
      const counts = rotations.get(key) || [0, 0];
      counts[Number(p.rotated)]++;
      rotations.set(key, counts);
    }
  return {
    mixedRotations: [...rotations.values()].reduce((n, c) => n + Math.min(...c), 0),
    sheets: plan.length,
    area,
    piecesArea,
    utilization: area ? piecesArea / area : 0,
    reusableArea: usable.reduce((n, r) => n + r.w * r.h, 0),
    largestReusable: Math.max(0, ...usable.map((r) => r.w * r.h)),
    cuts: plan.reduce((n, s) => n + s.cuts.length, 0),
    cost: plan.reduce((n, s) => n + (s.cost || 0), 0),
    fragments: free.length,
  };
}
export function comparePlans(a, b, settings) {
  if (!b) return -1;
  const A = planMetrics(a, settings),
    B = planMetrics(b, settings),
    multi = new Set(stockOptions(settings).map((s) => s.L + 'x' + s.W)).size > 1,
    obj = multi ? settings.objective || 'area' : 'count';
  const vector = (x) =>
    obj === 'cost'
      ? [x.cost, x.area, x.sheets, -x.reusableArea, -x.largestReusable, x.cuts, x.fragments]
      : obj === 'area'
        ? [x.area, x.sheets, -x.reusableArea, -x.largestReusable, x.cuts, x.fragments]
        : [
            x.sheets,
            ...(multi ? [x.area] : settings.objective === 'cost' ? [x.cost] : []),
            -x.reusableArea,
            -x.largestReusable,
            x.cuts,
            x.fragments,
          ];
  const av = vector(A),
    bv = vector(B);
  if (settings.mode === 'workshop' && settings.workshopPolicy === 2) {
    // Preserve stock count/area/cost priorities. Then prefer a regular workshop
    // setup and one large useful remnant over small gains in fragmented total.
    av.splice(
      av.length - 4,
      4,
      A.mixedRotations,
      A.cuts,
      -A.largestReusable,
      -A.reusableArea,
      A.fragments,
    );
    bv.splice(
      bv.length - 4,
      4,
      B.mixedRotations,
      B.cuts,
      -B.largestReusable,
      -B.reusableArea,
      B.fragments,
    );
  }
  if (settings.mode === 'economy') {
    [av[av.length - 1], av[av.length - 2]] = [av[av.length - 2], av[av.length - 1]];
    [bv[bv.length - 1], bv[bv.length - 2]] = [bv[bv.length - 2], bv[bv.length - 1]];
  }
  for (let i = 0; i < av.length; i++)
    if (Math.abs(av[i] - bv[i]) > EPS) return av[i] < bv[i] ? -1 : 1;
  return 0;
}

export function prepareIncumbent(plan, rows, settings, validate, replay) {
  validate(plan, rows, settings);
  const stocks = stockOptions(settings);
  return plan.map((sh) => {
    const product = stocks.find(
      (p) =>
        (!sh.stockId || p.id === sh.stockId) &&
        Math.abs(p.L - sh.L) < EPS &&
        Math.abs(p.W - sh.W) < EPS,
    );
    return {
      ...structuredClone(sh),
      cost: product.cost,
      grain: product.grain,
      stockId: product.id,
      free: replay(sh, settings),
    };
  });
}
