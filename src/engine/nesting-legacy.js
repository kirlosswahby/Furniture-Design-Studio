// Preserved guillotine rules, scoring, kerf, trim and grain constraints.
export function validateOrderCuts(rows) {
  const seen = new Set();
  for (const p of rows.filter((v) => v.cut)) {
    if (!p.code || seen.has(p.code))
      throw Error('كود قطعة مكرر أو مفقود: ' + (p.code || 'بدون كود'));
    seen.add(p.code);
    if (![p.L, p.W, p.T].every((v) => Number.isFinite(Number(v)) && Number(v) > 0))
      throw Error('أبعاد قص غير صالحة: ' + p.code);
    if (!p.material || !['L', 'W', 'free'].includes(p.grain))
      throw Error('خامة أو اتجاه ثمرة غير محدد: ' + p.code);
    const edge = p.edges || {},
      thickness = Number(p.edgeMm || 0),
      bandL = Number(!!edge.top) + Number(!!edge.bottom),
      bandW = Number(!!edge.left) + Number(!!edge.right);
    if (Number.isFinite(Number(p.finalL)) && Number.isFinite(Number(p.finalW)) && thickness >= 0) {
      if (
        Math.abs(Number(p.finalL) - Number(p.L) - bandL * thickness) > 1.1 ||
        Math.abs(Number(p.finalW) - Number(p.W) - bandW * thickness) > 1.1
      )
        throw Error('فرق غير متطابق بين مقاس القص والتشطيب في ' + p.code);
    }
  }
  return seen.size;
}

export function allowedOrientations(p, settings) {
  const base = [{ l: Number(p.L), w: Number(p.W), rotated: false }];
  if (p.grain === 'W') return [{ l: Number(p.W), w: Number(p.L), rotated: true }];
  if (p.grain === 'free' && !settings.grainLock && p.L !== p.W)
    base.push({ l: Number(p.W), w: Number(p.L), rotated: true });
  return base;
}

export function validateSheetPlan(layouts, rows, settings) {
  const wanted = rows.filter((x) => x.cut),
    byCode = new Map(wanted.map((x) => [x.code, x]));
  if (wanted.length !== byCode.size) throw Error('أكواد قطعيات مكررة داخل أمر التصنيع');
  const seen = new Set(),
    epsilon = 1e-5,
    kerf = settings.kerf;
  for (const sheet of layouts) {
    for (let i = 0; i < sheet.placements.length; i++) {
      const a = sheet.placements[i],
        original = byCode.get(a.code);
      if (!original || seen.has(a.code))
        throw Error('قطعة غير معروفة أو مكررة في مخطط القص: ' + a.code);
      seen.add(a.code);
      if (
        ![a.x, a.y, a.L, a.W].every(Number.isFinite) ||
        a.L <= 0 ||
        a.W <= 0 ||
        a.x < settings.trim - epsilon ||
        a.y < settings.trim - epsilon ||
        a.x + a.L > sheet.L - settings.trim + epsilon ||
        a.y + a.W > sheet.W - settings.trim + epsilon
      )
        throw Error('قطعة خارج حدود اللوح: ' + a.code);
      if (sheet.material !== original.material || sheet.T !== original.T)
        throw Error('خلط الخامات أو السماكات: ' + a.code);
      if (
        !allowedOrientations(original, settings).some(
          (v) =>
            Math.abs(v.l - a.L) < epsilon &&
            Math.abs(v.w - a.W) < epsilon &&
            v.rotated === a.rotated,
        )
      )
        throw Error('اتجاه ثمرة أو دوران غير مسموح: ' + a.code);
      for (let j = 0; j < i; j++) {
        const b = sheet.placements[j],
          xGap = Math.max(b.x - a.x - a.L, a.x - b.x - b.L),
          yGap = Math.max(b.y - a.y - a.W, a.y - b.y - b.W);
        if (xGap < kerf - epsilon && yGap < kerf - epsilon)
          throw Error('تداخل أو عدم مراعاة سلاح القطع بين ' + a.code + ' و ' + b.code);
      }
    }
  }
  if (seen.size !== wanted.length)
    throw Error('قطع مطلوبة غير موجودة في خطة القص: ' + (wanted.length - seen.size));
  return {
    pieces: seen.size,
    sheets: layouts.length,
    cuts: layouts.reduce((n, x) => n + (x.cuts || []).length, 0),
  };
}

export function makeGuillotineCandidate(group, settings, sortStyle, splitStyle, placementStyle) {
  const L = settings.sheetL,
    W = settings.sheetW,
    trim = settings.trim,
    kerf = settings.kerf;
  const useL = L - 2 * trim,
    useW = W - 2 * trim;
  const items = [...group].sort((a, b) => {
    if (sortStyle === 0) return b.L * b.W - a.L * a.W || Math.max(b.L, b.W) - Math.max(a.L, a.W);
    if (sortStyle === 1) return Math.max(b.L, b.W) - Math.max(a.L, a.W) || b.L * b.W - a.L * a.W;
    if (sortStyle === 2) return Math.min(b.L, b.W) - Math.min(a.L, a.W) || b.L * b.W - a.L * a.W;
    return (a.grain === 'free' ? 1 : 0) - (b.grain === 'free' ? 1 : 0) || b.L * b.W - a.L * a.W;
  });
  const sheets = [];
  for (const part of items) {
    const opts = allowedOrientations(part, settings),
      candidates = [];
    for (let si = 0; si <= sheets.length; si++) {
      const sheet = sheets[si] || {
        free: [{ x: trim, y: trim, w: useL, h: useW }],
        placements: [],
        cuts: [],
      };
      for (let fi = 0; fi < sheet.free.length; fi++) {
        const r = sheet.free[fi];
        for (const op of opts) {
          const dx = r.w - op.l,
            dy = r.h - op.w;
          if (dx < -1e-6 || dy < -1e-6) continue;
          // Room for a saw kerf is required whenever a material strip remains.
          if ((dx > 1e-6 && dx < kerf - 1e-6) || (dy > 1e-6 && dy < kerf - 1e-6)) continue;
          const vacant = Math.max(0, r.w * r.h - op.l * op.w),
            shortSide = Math.min(dx, dy);
          const score =
            placementStyle === 0 ? vacant : placementStyle === 1 ? shortSide : Math.max(dx, dy);
          candidates.push({ si, fi, op, score, newSheet: si === sheets.length, dx, dy });
        }
      }
      if (si === sheets.length) break;
    }
    if (!candidates.length)
      throw Error(
        'القطعة ' +
          part.code +
          ' (' +
          part.L +
          ' × ' +
          part.W +
          ') لا تدخل في اللوح المتاح، مع اتجاه الثمرة والهامش الحالي.',
      );
    candidates.sort(
      (a, b) =>
        (a.newSheet ? 1 : 0) - (b.newSheet ? 1 : 0) ||
        a.score - b.score ||
        a.si - b.si ||
        a.fi - b.fi,
    );
    const chosen = candidates[0];
    if (chosen.newSheet)
      sheets.push({ free: [{ x: trim, y: trim, w: useL, h: useW }], placements: [], cuts: [] });
    const sh = sheets[chosen.si],
      fr = sh.free.splice(chosen.fi, 1)[0];
    const a = chosen.op.l,
      b = chosen.op.w,
      dx = fr.w - a,
      dy = fr.h - b;
    sh.placements.push({
      code: part.code,
      L: a,
      W: b,
      x: fr.x,
      y: fr.y,
      rotated: chosen.op.rotated,
    });
    // Split the currently separable free rectangle only. Order of cuts is achievable.
    let verticalFirst =
      splitStyle === 0
        ? dx >= dy
        : splitStyle === 1
          ? false
          : splitStyle === 2
            ? true
            : dx * fr.h >= dy * fr.w;
    if (settings.mode === 'workshop' && splitStyle === 0) verticalFirst = dx >= dy;
    function addCut(axis, at, x, y, length) {
      sh.cuts.push({ axis, at, x, y, length, step: sh.cuts.length + 1 });
    }
    if (verticalFirst) {
      if (dx > 1e-6) {
        addCut('V', fr.x + a, fr.x, fr.y, fr.h);
        if (dx - kerf > 1e-6) sh.free.push({ x: fr.x + a + kerf, y: fr.y, w: dx - kerf, h: fr.h });
      }
      if (dy > 1e-6) {
        addCut('H', fr.y + b, fr.x, fr.y, a);
        if (dy - kerf > 1e-6) sh.free.push({ x: fr.x, y: fr.y + b + kerf, w: a, h: dy - kerf });
      }
    } else {
      if (dy > 1e-6) {
        addCut('H', fr.y + b, fr.x, fr.y, fr.w);
        if (dy - kerf > 1e-6) sh.free.push({ x: fr.x, y: fr.y + b + kerf, w: fr.w, h: dy - kerf });
      }
      if (dx > 1e-6) {
        addCut('V', fr.x + a, fr.x, fr.y, b);
        if (dx - kerf > 1e-6) sh.free.push({ x: fr.x + a + kerf, y: fr.y, w: dx - kerf, h: b });
      }
    }
    sh.free.sort((a, b) => a.y - b.y || a.x - b.x);
  }
  return sheets;
}

export function legacyNestOrder(rows, settings) {
  validateOrderCuts(rows);
  const groups = new Map();
  for (const part of rows.filter((p) => p.cut)) {
    if (![part.L, part.W, part.T].every((v) => Number.isFinite(+v) && +v > 0))
      throw Error('أبعاد قص غير صحيحة: ' + part.code);
    const key = JSON.stringify([part.material, part.T]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(part);
  }
  const layouts = [];
  for (const [key, group] of groups) {
    const [material, T] = JSON.parse(key);
    let best = null,
      bestScore = Infinity;
    for (const sortStyle of [0, 1, 2, 3])
      for (const splitStyle of [0, 1, 2, 3])
        for (const placementStyle of [0, 1]) {
          let result;
          try {
            result = makeGuillotineCandidate(
              group,
              settings,
              sortStyle,
              splitStyle,
              placementStyle,
            );
          } catch (e) {
            continue;
          }
          const piecesArea = group.reduce((sum, p) => sum + p.L * p.W, 0);
          const sheetsCount = result.length,
            cuts = result.reduce((v, s) => v + s.cuts.length, 0);
          // Both modes prioritize sheet count; workshop favours simpler cut sequence.
          const score =
            settings.mode === 'workshop'
              ? sheetsCount * 1e12 +
                cuts * 1e7 +
                result.reduce((n, s) => n + s.free.length, 0) * 1e4
              : sheetsCount * 1e12 + cuts * 100 + result.reduce((n, s) => n + s.free.length, 0);
          if (score < bestScore) {
            bestScore = score;
            best = result;
          }
        }
    if (!best)
      throw Error(
        'لم نجد تخطيطاً قابلاً للقص لخامة ' + material + '، راجع مقاس اللوح واتجاه الثمرة.',
      );
    for (const sheet of best)
      layouts.push({
        id: layouts.length + 1,
        material,
        T,
        L: settings.sheetL,
        W: settings.sheetW,
        placements: sheet.placements,
        cuts: sheet.cuts,
      });
  }
  validateSheetPlan(layouts, rows, settings);
  return layouts;
}
