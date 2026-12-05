import { adaptTrimIncumbent } from './nesting-trim-incumbent.js';
import { compactBottomCandidates } from './nesting-bottom-compact.js';
import { repeatedGroups } from './nesting-repeat-grid.js';
import { legacyNestOrder } from './nesting-legacy.js';
import { grainMatchBlocks } from './grain-match.js';
import { facadeBlocks, facadePlacements } from './facade-match.js';
import { provePlacement } from './guillotine-layout.js';
import {
  validateOrderCuts,
  validateSheetPlan,
  stockOptions,
  replayCuts,
  allowedOrientations,
} from './nesting-contract.js';
import { packSequence, comparePlans, planMetrics, prepareIncumbent } from './nesting-packer.js';
import { maxRectsSequence } from './nesting-maxrects.js';
export function seededRandom(seed = 1901) {
  let x = Number(seed) >>> 0;
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
export function* searchNesting(rows, settings, options = {}) {
  validateOrderCuts(rows);
  const stock = stockOptions(settings),
    items = rows
      .filter((p) => p.cut)
      .map((p) => ({ ...p, L: Number(p.L), W: Number(p.W), T: Number(p.T) })),
    rng = seededRandom(options.seed ?? settings.seed ?? 1901),
    started = Date.now(),
    budget = options.timeMs ?? settings.timeMs ?? 5000,
    iterations = options.iterations ?? settings.iterations ?? 160,
    fast = options.fast ?? settings.quality !== 'advanced';
  let best = null,
    bestOrder = items,
    attempts = 0,
    evacuations = 0;
  if (settings.manualLayoutLocked) {
    if (!options.incumbent?.length)
      throw Error('التوزيع اليدوي المثبت مفقود؛ فك التثبيت لإعادة الحساب.');
    const layouts = prepareIncumbent(
      options.incumbent,
      items,
      settings,
      validateSheetPlan,
      replayCuts,
    );
    yield {
      layouts,
      metrics: planMetrics(layouts, settings),
      attempts: 1,
      evacuations: 0,
      phase: 'manual',
    };
    return { layouts, attempts: 1, evacuations: 0, elapsedMs: Date.now() - started };
  }
  const blocks = facadeBlocks(grainMatchBlocks(items, settings.kerf));
  for (const block of blocks.filter((p) => p.facadeMembers)) {
    try {
      provePlacement(
        { x: 0, y: 0, w: block.L, h: block.W },
        facadePlacements(block, false),
        settings.kerf,
      );
    } catch (e) {
      throw Error('تعذر الحفاظ على ثمرة الواجهة مع سلاح القطع والخلوصات الحالية: ' + e.message);
    }
  }
  for (const block of blocks.filter((p) => p.matchMembers || p.facadeMembers))
    if (
      !stock.some((s) =>
        allowedOrientations(block, settings, s).some(
          (o) => o.l <= s.L - 2 * settings.trim + 1e-5 && o.w <= s.W - 2 * settings.trim + 1e-5,
        ),
      )
    )
      throw Error(
        'مجموعة تتابع العروق/الواجهة لا تدخل في لوح واحد بالعروق والهوامش الحالية: ' +
          block.code +
          '؛ اختر لوحًا مناسبًا أو فك المجموعة صراحة.',
      );
  const accept = (plan, order) => {
    validateSheetPlan(plan, items, settings);
    attempts++;
    if (comparePlans(plan, best, settings) < 0) {
      best = plan;
      bestOrder = [...order];
      return true;
    }
    return false;
  };
  if (options.incumbent?.length && options.incumbentSettings) {
    try {
      const adapted = adaptTrimIncumbent(
        options.incumbent,
        items,
        options.incumbentSettings,
        settings,
      );
      accept(
        adapted,
        adapted.flatMap((sh) => sh.placements.map((p) => items.find((q) => q.code === p.code))),
      );
    } catch {}
  }
  if (options.incumbent?.length) {
    try {
      const p = prepareIncumbent(options.incumbent, items, settings, validateSheetPlan, replayCuts);
      accept(
        p,
        p.flatMap((s) => s.placements.map((q) => items.find((p) => p.code === q.code))),
      );
    } catch {}
  }
  if (!settings.stock?.length && (!settings.sheetGrain || settings.sheetGrain === 'L')) {
    try {
      const p = legacyNestOrder(items, settings);
      for (const sh of p) {
        sh.free = replayCuts(sh, settings);
        sh.stockId = 'standard';
      }
      accept(
        p,
        p.flatMap((s) => s.placements.map((q) => items.find((p) => p.code === q.code))),
      );
    } catch {}
  }
  const sorters = [
    (a, b) => b.L * b.W - a.L * a.W,
    (a, b) => Math.max(b.L, b.W) - Math.max(a.L, a.W),
    (a, b) => Math.min(b.L, b.W) - Math.min(a.L, a.W),
    (a, b) => b.L - a.L,
    (a, b) => b.W - a.W,
    (a, b) => Number(a.grain === 'free') - Number(b.grain === 'free') || b.L * b.W - a.L * a.W,
  ];
  if (best)
    yield {
      layouts: best,
      metrics: planMetrics(best, settings),
      attempts,
      evacuations,
      phase: 'initial',
    };
  const ranks = [
    [],
    ...(stock.length > 1
      ? [
          [...stock].sort((a, b) => b.L * b.W - a.L * a.W).map((s) => s.id),
          [...stock].sort((a, b) => (a.cost ?? a.L * a.W) - (b.cost ?? b.L * b.W)).map((s) => s.id),
        ]
      : []),
  ];
  initial: for (const stockRank of ranks)
    for (const sort of sorters)
      for (const score of [0, 1, 2])
        for (const split of [0, 1, 2, 3]) {
          try {
            const order = [...items].sort(sort);
            const improved = accept(
              packSequence(order, settings, { score, split, stockRank }),
              order,
            );
            if (improved)
              yield {
                layouts: best,
                metrics: planMetrics(best, settings),
                attempts,
                evacuations,
                phase: 'initial',
              };
          } catch {}
          if (best && Date.now() - started >= budget) break initial;
        }
  if (!best)
    throw Error(
      'لم نجد توزيعًا صالحًا بالمخزون والعروق الحالية؛ جرّب زيادة المخزون أو مقاسًا مناسبًا.',
    );
  yield {
    layouts: best,
    metrics: planMetrics(best, settings),
    attempts,
    evacuations,
    phase: 'initial',
  };
  if (settings.mode === 'workshop' && settings.workshopPolicy === 2) {
    regular: for (const regularRotation of [false, true])
      for (const sort of sorters.slice(0, 3))
        for (const split of [0, 1, 2, 3]) {
          if (Date.now() - started >= budget) break regular;
          try {
            const order = [...items].sort(sort);
            if (accept(packSequence(order, settings, { regularRotation, split }), order))
              yield {
                layouts: best,
                metrics: planMetrics(best, settings),
                attempts,
                evacuations,
                phase: 'regular',
              };
          } catch {}
        }
  }
  if (fast) return { layouts: best, attempts, evacuations, elapsedMs: Date.now() - started };
  let stagnation = 0;
  for (let i = 0; i < iterations && Date.now() - started < budget; i++) {
    let order = [...bestOrder];
    const pick = (n) => Math.floor(rng() * n);
    if (i % 5 === 0) {
      for (let j = order.length - 1; j > 0; j--) {
        const k = pick(j + 1);
        [order[j], order[k]] = [order[k], order[j]];
      }
    } else if (order.length > 1) {
      const a = pick(order.length),
        b = pick(order.length);
      if (i % 2) {
        const [p] = order.splice(a, 1);
        order.splice(b, 0, p);
      } else [order[a], order[b]] = [order[b], order[a]];
    }
    if (stagnation > 10)
      for (let m = 0; m < Math.min(12, Math.floor(stagnation / 5)); m++) {
        const a = pick(order.length),
          b = pick(order.length);
        [order[a], order[b]] = [order[b], order[a]];
      }
    const rank = stock.map((s) => s.id);
    if (rank.length > 1) {
      for (let j = rank.length - 1; j > 0; j--) {
        const k = pick(j + 1);
        [rank[j], rank[k]] = [rank[k], rank[j]];
      }
    }
    if (i % 16 === 0 && !settings.stock?.length && items.length < 400)
      order = maxRectsSequence(order, settings, i % 32 ? 0 : 1);
    let improved = false;
    try {
      improved = accept(
        packSequence(order, settings, {
          score: i % 4,
          split: i % 4,
          random: rng,
          restricted: i % 7 === 0 ? 3 : 1,
          stockRank: rank,
        }),
        order,
      );
    } catch {}
    // Repack all recipients as well as the least-filled sheet: no dependence on their current holes.
    if (i % 4 === 0 && best.length > 1) {
      const sparse = [...best].sort(
          (a, b) =>
            a.placements.reduce((n, p) => n + p.L * p.W, 0) / (a.L * a.W) -
            b.placements.reduce((n, p) => n + p.L * p.W, 0) / (b.L * b.W),
        )[0],
        codes = new Set(sparse.placements.map((p) => p.code));
      const evacuation = [
        ...bestOrder.filter((p) => codes.has(p.code)),
        ...bestOrder.filter((p) => !codes.has(p.code)),
      ];
      if (i % 8) evacuation.reverse();
      evacuations++;
      try {
        improved =
          accept(
            packSequence(evacuation, settings, {
              score: i % 3,
              split: (i / 4) % 4 | 0,
              maxSheets: best.length - 1,
              random: rng,
              restricted: 2,
              stockRank: rank,
            }),
            evacuation,
          ) || improved;
      } catch {}
    }
    stagnation = improved ? 0 : stagnation + 1;
    yield {
      layouts: improved ? best : null,
      metrics: planMetrics(best, settings),
      attempts,
      evacuations,
      iteration: i + 1,
      phase: 'search',
    };
  }
  // The reference search runs unchanged first. Repeats use only its remaining time;
  // stopping/cancellation always retains the best already validated reference plan.
  let repeatAttempts = 0,
    repeatImprovements = 0;
  if (
    options.repeatBlocks !== false &&
    Date.now() - started < budget &&
    [...repeatedGroups(items).values()].some((g) => g.length > 1)
  ) {
    const deadline = Math.min(
      started + budget,
      Date.now() + (Number.isFinite(budget) ? Math.max(30, budget * 0.15) : Infinity),
    );
    const byFrequency = [...items];
    const groups = repeatedGroups(items),
      counts = new Map([...groups.values()].flatMap((list) => list.map((p) => [p, list.length]))),
      frequency = (p) => counts.get(p) || 1;
    byFrequency.sort((a, b) => frequency(b) - frequency(a) || b.L * b.W - a.L * a.W);
    const variants = [1, 2, 3, 1, 4, 2, 3, 4];
    for (let j = 0; j < variants.length && Date.now() < deadline; j++) {
      repeatAttempts++;
      try {
        const order = j % 2 ? byFrequency : bestOrder;
        const plan = packSequence(order, settings, {
          repeatBatch: variants[j],
          score: j % 3,
          split: j % 4,
          stockRank: ranks[j % ranks.length],
          deadline,
        });
        if (accept(plan, order)) {
          repeatImprovements++;
          yield {
            layouts: best,
            metrics: planMetrics(best, settings),
            attempts,
            evacuations,
            repeatAttempts,
            repeatImprovements,
            phase: 'repeat',
          };
        }
      } catch {}
    }
  }
  if (options.compactBottom !== false && Date.now() - started < budget) {
    const deadline = Number.isFinite(budget)
      ? Math.min(started + budget, Date.now() + 100)
      : Infinity;
    for (const plan of compactBottomCandidates(best, items, settings, deadline))
      if (accept(plan, bestOrder))
        yield {
          layouts: best,
          metrics: planMetrics(best, settings),
          attempts,
          evacuations,
          phase: 'compact',
        };
  }
  return {
    layouts: best,
    attempts,
    evacuations,
    repeatAttempts,
    repeatImprovements,
    elapsedMs: Date.now() - started,
  };
}
export function runNesting(rows, settings, options = {}) {
  const it = searchNesting(rows, settings, options);
  let step;
  do {
    step = it.next();
  } while (!step.done);
  return step.value;
}
