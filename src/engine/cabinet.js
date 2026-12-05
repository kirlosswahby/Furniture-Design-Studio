import { frameGeometry } from './frame-assembly.js';
import { automaticEdges } from './free-edges.js';
import { validateFrameAssembly, frameModes } from '../domain/frame-assembly.js';
import { fitDrawerVertical } from './drawer-vertical.js';
import { rearGap, interiorBackLimit } from '../domain/design-options.js';
import {
  drawerBottomDepth,
  drawerGrooveJoint,
  drawerGrooveOperations,
} from '../engine/drawer-bottom.js';
import { validateBlind } from '../domain/kitchen.js';
import { blindFronts } from './blind-corner.js';
import { machiningForPart, jointForPart } from './machining.js';
import { allocateDrawerHeights } from './drawer-allocation.js';
import { woodFor, woodLabel, woodOrderFields, decorateWood } from '../domain/material-catalog.js';
import { clone, parseNums, requirePositive, approx, round } from '../domain/numbers.js';
import { defaults } from '../domain/templates.js';
import {
  newCell,
  deskCellDefault,
  deskDefaultsForTemplate,
  normalizeDesign,
} from '../domain/design.js';
import { dims, partShortCode } from './parts.js';

// Each calculation owns its state. No DOM, storage, active editor or shared mutable cache.
export function createCalculationContext(input) {
  let {
    model,
    bayModes,
    bayShelves,
    bayDrawers,
    bayZones,
    bayDrawerHeights,
    bayTiers,
    partConfig,
    template,
    category,
    overrides,
    cutExcluded: excluded,
    deletedParts: deleted,
  } = normalizeDesign(input);
  let cutExcluded = new Set(excluded),
    deletedParts = new Set(deleted),
    parts = [],
    openings = [],
    error = '';
  const isStudyDesk = () => template.startsWith('studyDesk');
  function legacyTiers(i) {
    let z = bayZones[i];
    if (!z)
      return [
        {
          height: null,
          columns: [
            {
              ...newCell(bayModes[i] || 'door', bayShelves[i] || 0, bayDrawers[i] || 3),
              heights: bayDrawerHeights[i] || '',
            },
          ],
        },
      ];
    return [
      {
        height: z.height,
        columns: [newCell(z.bottom || 'door', z.bottomShelves || 0, z.bottomCount || 2)],
      },
      { height: null, columns: [newCell(z.top || 'open', z.topShelves || 0, z.topCount || 2)] },
    ];
  }

  function ensureTiers() {
    if (!Array.isArray(bayTiers)) bayTiers = [];
    for (let i = 0; i < model.bays; i++) {
      if (!bayTiers[i]?.length) bayTiers[i] = legacyTiers(i);
      for (let tr of bayTiers[i]) {
        if (!tr.columns?.length) tr.columns = [newCell()];
        tr.columns = tr.columns.map((c) => ({ ...newCell(), ...c }));
      }
    }
    bayTiers.length = model.bays;
  }

  function frameThickness(id) {
    const cfg = partConfig[id];
    const value = cfg?.woodRef?.T ?? panelThickness(id, Number(model.T));
    if (
      cfg?.thickness !== undefined &&
      (!Number.isFinite(cfg.thickness) || cfg.thickness < 6 || cfg.thickness > 35)
    )
      throw Error('سمك فردي غير صالح للوح الجسم: ' + id);
    if (
      !Number.isFinite(value) ||
      value < 6 ||
      value > 35 ||
      (cfg?.woodRef && cfg.thickness !== undefined && Math.abs(cfg.thickness - value) > 0.01)
    )
      throw Error('سمك لوح الجسم غير صالح أو يتعارض مع خامته: ' + id);
    return value;
  }
  function frame() {
    return frameGeometry(model, frameThickness);
  }

  function bayWidthInfo() {
    const n = model.bays,
      T = Number(model.T),
      free = frame().x1 - frame().x0 - (n - 1) * T;
    let widths = parseNums(model.bayExact);
    if (widths.length) return { free, widths };
    let ratios = parseNums(model.ratios);
    if (ratios.length !== n || ratios.some((x) => x <= 0)) ratios = Array(n).fill(1);
    const sum = ratios.reduce((a, b) => a + b, 0);
    return { free, widths: ratios.map((x) => (free * x) / sum) };
  }

  function columnWidthInfo(bay, tier, bayWidth) {
    const tr = bayTiers[bay][tier],
      num = tr.columns.length,
      free = bayWidth - (num - 1) * model.T;
    let widths = parseNums(tr.columnWidths);
    if (!widths.length) widths = Array(num).fill(free / num);
    return { free, widths };
  }

  function actualDrawerHeights(i, j, k) {
    const c = bayTiers[i][j].columns[k],
      count = Number(c.drawers) || 0;
    if (!count) return [];
    const { widths: bw } = bayWidthInfo();
    const tiers = bayTiers[i],
      m = model,
      T = Number(m.T),
      f = frame();
    const total = m.frameAssembly
      ? f.topBottom - f.bottomTop - (tiers.length - 1) * T
      : Number(m.H) -
        (m.hasTop ? T : 0) -
        (m.baseType === 'integrated' ? Number(m.baseHeight) : 0) -
        (m.hasBottom ? T : 0) -
        (tiers.length - 1) * T;
    const specified = tiers.map((t) =>
      t.height === null || t.height === '' ? null : Number(t.height),
    );
    const unspecified = specified.filter((v) => v === null).length;
    const used = specified.reduce((a, b) => a + (b || 0), 0);
    const h = specified[j] === null ? (total - used) / Math.max(1, unspecified) : specified[j];
    const G = Number(m.G),
      fg = Number(m.faceGap),
      isInset = m.mount === 'inset';
    const first = j === 0,
      last = j === tiers.length - 1;
    const fyL = isInset ? G : first ? G - f.bottomT : -T / 2 + fg / 2,
      fyR = isInset ? h - G : last ? h + f.topT - G : h + T / 2 - fg / 2;
    const available = fyR - fyL - (count - 1) * fg;
    if (available <= 0) return Array(count).fill(0);
    let vals = parseNums(c.heights || '');
    if (!vals.length) return Array(count).fill(available / count);
    vals = Array.from({ length: count }, (_, n) => vals[n] || 0);
    const blank = vals.filter((v) => v === 0).length,
      remain = available - vals.reduce((a, b) => a + b, 0);
    if (blank) return vals.map((v) => v || remain / blank);
    return vals;
  }

  function deskSides() {
    if (
      [
        'studyDeskWide',
        'studyDeskDrawBoth',
        'studyDeskDrawDoor',
        'studyDeskDrawShelf',
        'studyDeskDoorBoth',
      ].includes(template)
    )
      return ['left', 'right'];
    if (template === 'studyDeskSimple') return [];
    return [model.deskPedSide === 'right' ? 'right' : 'left'];
  }

  function deskWidth(side) {
    return model.workshopVersion === 1
      ? +(deskCell(side).width ?? model.deskPedWidth)
      : +model.deskPedWidth;
  }
  function deskModel(side) {
    if (model.workshopVersion !== 1) return model;
    const c = deskCell(side),
      m = { ...model };
    for (const k of [
      'slideClearance',
      'drawerRearClearance',
      'drawerTopOffset',
      'drawerBottomOffset',
      'drawerDepth',
      'G',
      'faceGap',
      'drawerT',
      'drawerBottomT',
      'drawerBottomMode',
      'drawerBottomRise',
      'drawerBottomGroove',
      'mount',
    ])
      if (c[k] !== undefined) m[k] = c[k];
    for (const k of [
      'slideClearance',
      'drawerRearClearance',
      'drawerTopOffset',
      'drawerBottomOffset',
      'drawerDepth',
      'G',
      'faceGap',
      'drawerT',
      'drawerBottomT',
      'drawerBottomRise',
    ])
      if (!Number.isFinite(m[k]) || m[k] < 0)
        throw Error('إعداد درج غير صالح في ' + side + ': ' + k);
    if (
      !['inset', 'overlay'].includes(m.mount) ||
      !['inside', 'under', 'groove'].includes(m.drawerBottomMode)
    )
      throw Error('تركيب درج غير صالح.');
    drawerBottomDepth(m);
    return m;
  }
  function deskCell(side) {
    if (!model.deskCells) model.deskCells = deskDefaultsForTemplate(template);
    const c = model.deskCells[side] || (model.deskCells[side] = deskCellDefault());
    return c;
  }

  function deskShelfY(side, n) {
    const m = model,
      T = +m.T,
      H = +m.H;
    const space = H - 2 * T - n * T,
      gap = space / (n + 1);
    const defaults = Array.from({ length: n }, (_, i) => T + gap + (gap + T) * i);
    const given = m[side === 'left' ? 'deskShelfPositionsLeft' : 'deskShelfPositionsRight'];
    return defaults.map((d, i) =>
      Array.isArray(given) && given[i] !== null && given[i] !== undefined && given[i] !== ''
        ? Number(given[i])
        : d,
    );
  }

  function deskCellBaseY(side) {
    let c = deskCell(side);
    return c.baseStyle === 'none' ? 0 : Number(c.baseHeight);
  }

  function deskCellShelfYs(side) {
    const c = deskCell(side),
      n = Number(c.shelves),
      T = +model.T,
      y0 = deskCellBaseY(side) + T,
      top = model.H - T;
    const space = top - y0 - n * T,
      gap = space / (n + 1);
    return Array.from(
      { length: Math.max(0, n) },
      (_, i) => c.shelfPositions?.[i] ?? y0 + gap + (gap + T) * i,
    );
  }

  function deskDrawerHeights(side) {
    const c = deskCell(side),
      m = deskModel(side),
      n = Number(c.drawers),
      y0 = deskCellBaseY(side) + m.T + m.G,
      top = m.H - m.T - m.G,
      available = top - y0 - (n - 1) * m.faceGap;
    if (model.workshopVersion === 1)
      return allocateDrawerHeights(c.drawerHeights, n, available).heights;
    const vals = parseNums(c.drawerHeights);
    return vals.length === n ? vals : Array(n).fill(available / n);
  }

  function valid() {
    const m = model;
    validateBlind(m);
    for (let k of [
      'W',
      'H',
      'D',
      'T',
      'FT',
      'B',
      'E',
      'G',
      'rail',
      'groove',
      'setback',
      'faceGap',
      'doorGap',
      'baseHeight',
      'baseRecess',
      'shelfRecess',
      'drawerT',
      'slideClearance',
      'drawerBottomT',
      'drawerBottomRise',
      'drawerDepth',
      'drawerTopOffset',
      'drawerBottomOffset',
      'drawerRearClearance',
    ]) {
      if (!Number.isFinite(+m[k]) || +m[k] < 0)
        throw Error('راجع قيمة ' + k + '؛ لا يمكن أن تكون سالبة أو غير رقمية.');
    }
    for (let k of ['W', 'H', 'D', 'T', 'FT', 'B']) requirePositive(+m[k], k);
    validateFrameAssembly(m.frameAssembly);
    if (m.frameAssembly && isStudyDesk())
      throw Error('تركيب الرأس والقاعدة المستقل يخص جسم العلبة؛ المكتب له تجميع مستقل.');
    if (m.frameAssembly) {
      const f = frame();
      if (f.x1 - f.x0 <= 80 || f.sideTop - f.sideY <= 80)
        throw Error('السماكات الفردية لا تترك فراغًا كافيًا داخل الجسم.');
      if (m.openTop && m.hasTop && Math.abs(frameThickness('rearRail') - f.topT) > 0.01)
        throw Error('شريحتا الرأس تحتاجان السمك نفسه لتحديد مستوى واحد للقواطيع.');
      if (
        m.hasBack === 'yes' &&
        m.back === 'groove' &&
        [f.leftT, f.rightT, f.topT, f.bottomT].some((t) => m.groove >= t)
      )
        throw Error('عمق مفحار الظهر يجب أن يقل عن سمك كل لوح من ألواح الجسم.');
    }
    if (m.W <= 2 * m.T + 80 || m.H <= 2 * m.T + 80 || m.D <= m.T + 40)
      throw Error('أبعاد الوحدة لا تسمح بجسم خشبي بالسمك المحدد.');
    if (m.FT <= m.E * 2 || m.T <= m.E * 2) throw Error('سمك الشريط كبير جداً بالنسبة لسمك الخشب.');
    if (!Number.isInteger(m.bays) || m.bays < 1 || m.bays > 8)
      throw Error('عدد الفتحات يجب أن يكون من 1 إلى 8.');
    if (
      m.baseType === 'integrated' &&
      ((m.frameAssembly ? frameModes(m).bottom !== 'between' : m.assembly !== 'sides') ||
        !m.hasBottom ||
        !m.hasLeft ||
        !m.hasRight)
    )
      throw Error('الوزرة بين الجوانب الممتدة تحتاج جوانب كاملة وقاعدة وجانبين موجودين.');
    if (m.baseType !== 'none' && (m.baseHeight <= 0 || m.baseRecess >= m.D - 2 * m.T))
      throw Error('ارتفاع الوزرة أو ارتدادها غير صالح.');
    if (m.openTop && m.hasTop && m.rail * 2 > m.D)
      throw Error('شريحتي الربط العلويتين متداخلتان، قلل عمقهما.');
    if (m.hasBack === 'yes' && m.back === 'groove') {
      if (m.groove <= 0 || (!m.frameAssembly && m.groove >= m.T) || m.setback + m.B >= m.D - 10)
        throw Error('عمق مجرى الظهر أو ارتداده أو السمك غير صالح.');
      if (!m.hasTop || !m.hasBottom || !m.hasLeft || !m.hasRight)
        throw Error('الظهر داخل مجرى يحتاج قاعدة وجانبين ورأسًا أو شرائح ربط مناسبة.');
    }
    if (m.back === 'groove' && m.hasBack === 'yes' && m.openTop && m.setback + m.B >= m.rail)
      throw Error('عرض الشريحة الخلفية لا يكفي لاحتواء مجرى الظهر.');
    if (m.shelfRecess >= m.D - 45) throw Error('ارتداد الأرفف أكبر من العمق المتاح.');
    if (!Number.isInteger(+m.backSections) || m.backSections < 1 || m.backSections > 4)
      throw Error('عدد أجزاء الظهر 1 إلى 4.');
    drawerBottomDepth(m);
    if (m.drawerT < 6 || m.drawerBottomT < 3)
      throw Error('سُمك ألواح صندوق الدرج أو قاعه غير صالح.');
    if (
      m.drawerDepth > 0 &&
      m.drawerDepth >
        m.D -
          m.drawerRearClearance -
          (m.hasBack === 'yes' && m.back === 'groove' ? m.setback + m.B : 0) -
          (m.mount === 'inset' ? m.FT : 0)
    )
      throw Error('عمق صندوق الدرج أكبر من العمق المتاح بعد الخلوص الخلفي؛ قلله.');
    if (!m.hasBottom && m.baseType === 'integrated')
      throw Error('لا يمكن استخدام الوزرة الممتدة بدون قاعدة.');
    ensureTiers();
    for (const tiers of bayTiers)
      for (const tr of tiers)
        for (const c of tr.columns)
          if (!Number.isInteger(+c.shelves) || +c.shelves < 0 || +c.shelves > 12)
            throw Error('عدد الأرفف يجب أن يكون عدداً صحيحاً من 0 إلى 12.');
  }

  function makePart(id, name, x, y, z, w, h, d, kind, edgeL = 0, edgeW = 0, meta = {}) {
    const vals = [x, y, z, w, h, d];
    if (vals.some((v) => !Number.isFinite(v)) || w <= 0 || h <= 0 || d <= 0)
      throw Error('أبعاد غير صحيحة للقطعة: ' + name);
    if (parts.some((p) => p.id === id)) throw Error('معرف قطعة مكرر: ' + id);
    parts.push({ id, name, x, y, z, w, h, d, kind, edgeL, edgeW, meta });
  }

  function addPanel(id, name, x, y, z, w, h, d, kind, edgeL = 0, edgeW = 0, meta = {}) {
    makePart(id, name, x, y, z, w, h, d, kind, edgeL, edgeW, meta);
  }

  function panelThickness(id, base) {
    let t = Number(partConfig[id]?.thickness);
    return Number.isFinite(t) && t >= 6 && t <= 35 ? t : base;
  }

  function generateStudyDesk() {
    const m = model,
      { W, H, D, T, FT, B, G } = m,
      sides = deskSides(),
      pedW = +m.deskPedWidth,
      railH = +m.deskRearRailHeight;
    if (W < 800 || W > 2500 || H < 600 || H > 1100 || D < 400 || D > 900)
      throw Error('أبعاد المكتب: العرض 800–2500، الارتفاع 600–1100، العمق 400–900 مم.');
    if (!Number.isFinite(railH) || railH < 60 || railH > Math.min(300, H - 2 * T - 60))
      throw Error('ارتفاع عارضة الربط الخلفية غير مناسب.');
    if (
      sides.length &&
      (sides.some(
        (side) =>
          !Number.isFinite(deskWidth(side)) ||
          deskWidth(side) < 240 ||
          deskWidth(side) > 550 ||
          deskWidth(side) <= 2 * T + 80,
      ) ||
        W - sides.reduce((n, side) => n + deskWidth(side), 0) < 540)
    )
      throw Error('عرض الوحدات الجانبية أو مساحة الجلوس غير صالح؛ مساحة الجلوس لا تقل عن 540 مم.');
    addPanel('deskTop', 'سطح المكتب', 0, H - T, 0, W, T, D, 'body', 0, 0, { role: 'top' });
    // The shared outer desk sides become the outside pedestal sides when present.
    for (const side of ['left', 'right']) {
      const withPed = sides.includes(side),
        c = withPed ? deskCell(side) : null;
      const start = withPed && c.baseStyle === 'legs' ? +c.baseHeight : 0;
      const x = side === 'left' ? 0 : W - T;
      if (start < 0 || start >= H - 2 * T) throw Error('ارتفاع الأرجل أكبر من ارتفاع جسم المكتب.');
      addPanel(
        side === 'left' ? 'deskLeft' : 'deskRight',
        'جانب المكتب ' + (side === 'left' ? 'الأيسر' : 'الأيمن'),
        x,
        start,
        0,
        T,
        H - T - start,
        D,
        'body',
        0,
        0,
        { role: 'side' },
      );
    }
    let railX = sides.includes('left') ? deskWidth('left') : T,
      railEnd = sides.includes('right') ? W - deskWidth('right') : W - T;
    addPanel(
      'deskRearRail',
      'عارضة ربط خلفية',
      railX,
      H - T - railH,
      D - T,
      railEnd - railX,
      railH,
      T,
      'body',
      0,
      0,
      { role: 'rail', position: 'rear', ...(m.materialSet ? { orient: 'verticalRail' } : {}) },
    );
    for (const side of sides) {
      const c = deskCell(side),
        m = deskModel(side),
        pedW = deskWidth(side),
        FT = m.FT,
        G = m.G,
        left = side === 'left',
        x = left ? 0 : W - pedW,
        prefix = left ? 'deskPedL' : 'deskPedR';
      const baseY = deskCellBaseY(side),
        supportY = c.baseStyle === 'legs' ? baseY : 0;
      if (
        !['none', 'raised', 'legs'].includes(c.baseStyle) ||
        !Number.isFinite(baseY) ||
        baseY < 0 ||
        baseY > 240 ||
        baseY + T > H - T - 180
      )
        throw Error('نظام أرجل أو ارتفاع قاعدة غير صالح في الخلية ' + side);
      if (!['open', 'door', 'drawer'].includes(c.mode)) throw Error('نوع واجهة غير صالح: ' + side);
      const innerX = x + T,
        innerW = pedW - 2 * T,
        innerSideX = left ? x + pedW - T : x;
      addPanel(
        prefix + 'Inner',
        'جنب داخلي للوحدة ' + (left ? 'الشمال' : 'اليمين'),
        innerSideX,
        supportY,
        0,
        T,
        H - T - supportY,
        D,
        'body',
        0,
        0,
        { role: 'side' },
      );
      addPanel(
        prefix + 'Bottom',
        'قاعدة الوحدة ' + (left ? 'الشمال' : 'اليمين'),
        innerX,
        baseY,
        0,
        innerW,
        T,
        D - B - 2,
        'body',
        0,
        0,
        { role: 'bottom' },
      );
      if (c.baseStyle === 'legs') {
        for (const sx of [x, x + pedW - T])
          for (const [j, z] of [0, D - 50].entries())
            addPanel(
              prefix + 'Leg' + ((left ? sx === x : sx !== x) ? 'O' : 'I') + j,
              'رجل خشبية ' + side,
              sx,
              0,
              z,
              T,
              baseY,
              50,
              'leg',
              0,
              0,
              { role: 'side' },
            );
      }
      const openingY = baseY + T,
        openingH = H - T - openingY;
      if (c.hasBack) {
        if (D - B - 2 < 150) throw Error('عمق المكتب لا يسمح بتركيب الظهر.');
        addPanel(
          prefix + 'Back',
          'ظهر الخلية ' + (left ? 'الشمال' : 'اليمين'),
          innerX,
          openingY,
          D - B,
          innerW,
          openingH,
          B,
          'back',
          0,
          0,
          { role: 'back' },
        );
      }
      const deskInset = m.mount === 'inset',
        frontInset = deskInset && c.mode === 'door' ? panelThickness(prefix + 'Door', FT) + G : 0;
      const shelfDepthMax = D - (c.hasBack ? B + rearGap(m) : 0) - frontInset,
        shelfDepth = Number(c.shelfDepth) || shelfDepthMax;
      if (c.mode !== 'drawer') {
        const n = +c.shelves;
        if (!Number.isInteger(n) || n < 0 || n > 6) throw Error('عدد أرفف المكتب من 0 إلى 6.');
        if (shelfDepth <= 0 || shelfDepth > shelfDepthMax)
          throw Error(
            'عمق الرف يتعارض مع الظهر في الخلية ' +
              side +
              '؛ الحد ' +
              round(shelfDepthMax) +
              ' مم.',
          );
        const ys = deskCellShelfYs(side);
        for (let j = 0; j < n; j++) {
          const id = prefix + 'Shelf' + (j + 1),
            st = panelThickness(id, T),
            y = +ys[j];
          if (
            y < openingY + 15 ||
            y + st > H - T - 15 ||
            (j && y < ys[j - 1] + panelThickness(prefix + 'Shelf' + j, T) + 15)
          )
            throw Error('أرفف الخلية ' + side + ' متداخلة أو خارج الارتفاع المتاح.');
          addPanel(
            id,
            'رف ' + (left ? 'شمال' : 'يمين') + ' رقم ' + (j + 1),
            innerX,
            y,
            frontInset,
            innerW,
            st,
            shelfDepth,
            'shelf',
            0,
            0,
            { role: 'shelf', deskSide: side },
          );
        }
      }
      if (c.mode === 'door') {
        const id = prefix + 'Door',
          ft = panelThickness(id, FT),
          fy = openingY + G,
          fh = openingH - 2 * G;
        addPanel(
          id,
          'ضلفة الخلية ' + (left ? 'الشمال' : 'اليمين'),
          (deskInset ? innerX : x) + G,
          fy,
          deskInset ? 0 : -ft,
          (deskInset ? innerW : pedW) - 2 * G,
          fh,
          ft,
          'face',
          0,
          0,
          { role: 'face', hinge: partConfig[id]?.hinge || c.hinge },
        );
      }
      if (c.mode === 'drawer') {
        const n = +c.drawers,
          hs = deskDrawerHeights(side),
          fg = +m.faceGap;
        if (
          !Number.isInteger(n) ||
          n < 1 ||
          n > (model.workshopVersion === 1 ? 12 : 5) ||
          hs.length !== n ||
          hs.some((h) => !Number.isFinite(h) || h < 55)
        )
          throw Error('عدد الأدراج غير صالح أو ارتفاع الوش أقل من 55 مم.');
        const avail = openingH - 2 * G - (n - 1) * fg;
        if (Math.abs(hs.reduce((a, b) => a + b, 0) - avail) > 0.1)
          throw Error('مجموع ارتفاعات وشوش الأدراج لا يساوي فتحة الخلية ' + side + '.');
        const boxW = innerW - 2 * m.slideClearance,
          dt = +m.drawerT,
          bt = +m.drawerBottomT;
        const frontSetback = m.mount === 'inset' ? FT : 0,
          boxDepth =
            m.drawerDepth > 0
              ? +m.drawerDepth
              : D - (c.hasBack ? B + 2 : 0) - m.drawerRearClearance - frontSetback;
        if (
          boxW < 2 * dt + 25 ||
          boxDepth < 2 * dt + 40 ||
          boxDepth > D - (c.hasBack ? B + 2 : 0) - m.drawerRearClearance - frontSetback + 0.01
        )
          throw Error('صندوق الدرج أكبر من الفراغ المتاح في الخلية ' + side + '.');
        let yy = openingY + G;
        for (let i = 0; i < n; i++) {
          const fh = hs[i],
            id = prefix + 'DrawerFace' + i,
            ft = panelThickness(id, FT);
          let bh = fh - m.drawerTopOffset - m.drawerBottomOffset;
          if (bh <= bt + 15)
            throw Error('ارتفاع صندوق درج ' + (i + 1) + ' غير صالح؛ قلل خلوص أعلى وأسفل الوش.');
          addPanel(
            id,
            'وش درج ' + (left ? 'شمال' : 'يمين') + ' رقم ' + (i + 1),
            (deskInset ? innerX : x) + G,
            yy,
            deskInset ? 0 : -ft,
            (deskInset ? innerW : pedW) - 2 * G,
            fh,
            ft,
            'face',
            0,
            0,
            {
              role: 'face',
              drawer: i,
              boxPrefix: prefix + 'Box' + i,
              ...(model.workshopVersion === 1
                ? {
                    deskSide: side,
                    hardware: {
                      handle: c.handle || 'bar',
                      handleSize: c.handleSize || 96,
                      handlePosition: c.handlePosition || 'auto',
                    },
                  }
                : {}),
            },
          );
          const bx = innerX + m.slideClearance,
            bz = deskInset ? ft : 0,
            bp = prefix + 'Box' + i;
          let by = yy + m.drawerBottomOffset;
          if (m.drawerVerticalMin === 20) {
            const fit = fitDrawerVertical({
              by,
              height: bh,
              under: m.drawerBottomMode === 'under' ? bt : 0,
              floor: openingY,
              ceiling: openingY + openingH,
              faceBottom: yy,
              faceTop: yy + fh,
              minHeight: bt + 15,
            });
            by = fit.by;
            bh = fit.height;
          }
          const actualDepth = m.drawerDepth > 0 ? boxDepth : boxDepth + frontSetback - bz;
          if (bz + actualDepth > D - (c.hasBack ? B + 2 : 0) - m.drawerRearClearance + 0.01)
            throw Error('عمق الدرج يتجاوز الخلوص الخلفي.');
          if (
            by < openingY ||
            by + bh > H - T ||
            (by - m.drawerBottomT < openingY && m.drawerBottomMode === 'under')
          )
            throw Error('صندوق الدرج خارج حدود فتحة الخلية ' + side + '.');
          addPanel(
            bp + 'SideL',
            'جنب صندوق درج ' + side + ' ' + i,
            bx,
            by,
            bz,
            dt,
            bh,
            actualDepth,
            'drawerbox',
            0,
            0,
            { role: 'drawerbox', orient: 'drawerSide' },
          );
          addPanel(
            bp + 'SideR',
            'جنب صندوق درج ' + side + ' ' + i,
            bx + boxW - dt,
            by,
            bz,
            dt,
            bh,
            actualDepth,
            'drawerbox',
            0,
            0,
            { role: 'drawerbox', orient: 'drawerSide' },
          );
          addPanel(
            bp + 'Front',
            'مقدمة صندوق درج ' + side + ' ' + i,
            bx + dt,
            by,
            bz + 0,
            boxW - 2 * dt,
            bh,
            dt,
            'drawerbox',
            0,
            0,
            { role: 'drawerbox', orient: 'drawerEnd' },
          );
          addPanel(
            bp + 'Back',
            'ظهر صندوق درج ' + side + ' ' + i,
            bx + dt,
            by,
            bz + actualDepth - dt,
            boxW - 2 * dt,
            bh,
            dt,
            'drawerbox',
            0,
            0,
            { role: 'drawerbox', orient: 'drawerEnd' },
          );
          if (m.drawerBottomMode !== 'under') {
            const g = drawerBottomDepth(m);
            if (m.drawerBottomRise + bt >= bh - 3)
              throw Error('ارتفاع قاع صندوق الدرج يتجاوز الجوانب.');
            addPanel(
              bp + 'Bottom',
              'قاع صندوق درج ' + side + ' ' + i,
              bx + dt - g,
              by + m.drawerBottomRise,
              bz + dt - g,
              boxW - 2 * dt + 2 * g,
              bt,
              actualDepth - 2 * dt + 2 * g,
              'drawerbox',
              0,
              0,
              {
                role: 'drawerbox',
                orient: 'drawerBottom',
                ...(g ? { drawerGroove: { depth: g } } : {}),
                ...(g ? { drawerGroove: { depth: g } } : {}),
              },
            );
          } else
            addPanel(
              bp + 'Bottom',
              'قاع صندوق درج ' + side + ' ' + i,
              bx,
              by - bt,
              bz,
              boxW,
              bt,
              actualDepth,
              'drawerbox',
              0,
              0,
              { role: 'drawerbox', orient: 'drawerBottom' },
            );
          yy += fh + fg;
        }
      }
    }
  }

  function generatePanels() {
    if (isStudyDesk()) {
      generateStudyDesk();
      return;
    }
    const m = model,
      { W, H, D, T, FT, B, G } = m,
      n = m.bays,
      f = frame();
    const { bY, x0, x1, bottomTop, topBottom, sideY, sideTop } = f,
      innerH = topBottom - bottomTop;
    if (innerH < 70) throw Error('الارتفاع الصافي بعد القاعدة والوزرة والرأس غير كافٍ.');
    if (m.hasLeft)
      addPanel('left', 'جنب شمال', 0, sideY, 0, f.leftT, sideTop - sideY, D, 'body', 0, 0, {
        role: 'side',
      });
    if (m.hasRight)
      addPanel(
        'right',
        'جنب يمين',
        W - f.rightT,
        sideY,
        0,
        f.rightT,
        sideTop - sideY,
        D,
        'body',
        0,
        0,
        {
          role: 'side',
        },
      );
    const hx = f.topX,
      hw = f.topW;
    if (m.hasBottom)
      addPanel('bottom', 'قاعدة الجسم', f.bottomX, bY, 0, f.bottomW, f.bottomT, D, 'body', 0, 0, {
        role: 'bottom',
      });
    if (m.hasTop) {
      if (m.openTop) {
        addPanel(
          'frontRail',
          'شريحة ربط علوية أمامية',
          hx,
          topBottom,
          0,
          hw,
          f.topT,
          m.rail,
          'body',
          0,
          0,
          {
            role: 'rail',
            position: 'front',
          },
        );
        addPanel(
          'rearRail',
          'شريحة ربط علوية خلفية',
          hx,
          topBottom,
          D - m.rail,
          hw,
          f.topT,
          m.rail,
          'body',
          0,
          0,
          { role: 'rail', position: 'rear' },
        );
      } else
        addPanel('top', 'رأس الجسم', hx, topBottom, 0, hw, f.topT, D, 'body', 0, 0, {
          role: 'top',
        });
    }
    if (+m.extraRails === 1) {
      if (m.hasTop && m.openTop)
        throw Error('لا يمكن إضافة شرائح تدعيم مع وجود شرائح ربط علوية بالفعل.');
      if (m.rail * 2 > D) throw Error('شرائح التدعيم تتداخل داخل العمق.');
      addPanel(
        'extraFrontRail',
        'شريحة تدعيم أمامية',
        x0,
        topBottom - T,
        0,
        x1 - x0,
        T,
        m.rail,
        'body',
        0,
        0,
        { role: 'rail', position: 'front' },
      );
      addPanel(
        'extraRearRail',
        'شريحة تدعيم خلفية',
        x0,
        topBottom - T,
        D - m.rail,
        x1 - x0,
        T,
        m.rail,
        'body',
        0,
        0,
        { role: 'rail', position: 'rear' },
      );
    }
    const { free, widths: bw } = bayWidthInfo();
    if (free < n * 65) throw Error('العرض لا يكفي للفتحات والقواطيع الرأسية.');
    if (
      bw.length !== n ||
      bw.some((v) => v < 65) ||
      !approx(
        bw.reduce((a, b) => a + b, 0),
        free,
      )
    )
      throw Error('عروض الفتحات غير متوافقة مع العرض الصافي ' + round(free) + ' مم.');
    let xs = [],
      cx = x0;
    for (let i = 0; i < n; i++) {
      xs.push(cx);
      cx += bw[i] + T;
    }
    for (let i = 0; i < n - 1; i++)
      addPanel(
        'divider' + i,
        'قاطع رأسي رئيسي ' + (i + 1),
        xs[i] + bw[i],
        bottomTop,
        0,
        T,
        innerH,
        interiorBackLimit(m, D, B),
        'divider',
        0,
        0,
        { role: 'divider', index: i },
      );
    if (m.baseType === 'integrated') {
      addPanel(
        'plinthFront',
        'وزرة أمامية بين الجوانب',
        x0,
        0,
        m.baseRecess,
        x1 - x0,
        bY,
        plinthThickness('plinthFront'),
        'plinth',
        0,
        0,
        { role: 'plinth', position: 'front' },
      );
      addPanel(
        'plinthRear',
        'وزرة خلفية بين الجوانب',
        x0,
        0,
        D - plinthThickness('plinthRear'),
        x1 - x0,
        bY,
        plinthThickness('plinthRear'),
        'plinth',
        0,
        0,
        { role: 'plinth', position: 'rear' },
      );
    } else if (m.baseType === 'plinth') {
      addPanel(
        'plinthFront',
        'وزرة أمامية منفصلة',
        0,
        -m.baseHeight,
        m.baseRecess,
        W,
        m.baseHeight,
        plinthThickness('plinthFront'),
        'plinth',
        0,
        0,
        { role: 'plinth', position: 'front' },
      );
      addPanel(
        'plinthRear',
        'وزرة خلفية منفصلة',
        0,
        -m.baseHeight,
        D - plinthThickness('plinthRear'),
        W,
        m.baseHeight,
        plinthThickness('plinthRear'),
        'plinth',
        0,
        0,
        { role: 'plinth', position: 'rear' },
      );
    } else if (m.baseType === 'legs') {
      for (let ix = 0; ix < 2; ix++)
        for (let iz = 0; iz < 2; iz++)
          addPanel(
            `leg${ix}${iz}`,
            `رجل ${ix + 1}/${iz + 1}`,
            ix ? W - 50 : 0,
            -m.baseHeight,
            iz ? D - 50 : 0,
            50,
            m.baseHeight,
            50,
            'leg',
            0,
            0,
            { role: 'leg' },
          );
    }
    const clearance = Number(m.slideClearance),
      dt = Number(m.drawerT),
      bottomT = Number(m.drawerBottomT);
    function drawerBox(
      prefix,
      name,
      fx,
      fy,
      frontH,
      openingX,
      openingW,
      cellY,
      cellH,
      drawerNo,
      faceThickness,
    ) {
      let rearLimit =
        D -
        (m.hasBack === 'yes' ? (m.back === 'groove' ? m.setback + m.B : 0) : 0) -
        m.drawerRearClearance;
      const actualFaceT = faceThickness;
      let frontSetback = m.mount === 'inset' ? actualFaceT : 0;
      let boxW = openingW - 2 * clearance,
        boxD = m.drawerDepth > 0 ? m.drawerDepth : rearLimit - frontSetback,
        boxH = frontH - m.drawerTopOffset - m.drawerBottomOffset;
      if (boxW <= 2 * dt + 20 || boxD <= 2 * dt + 35 || boxH <= bottomT + 15)
        throw Error(
          'صندوق الدرج ' +
            name +
            ' لا يسع السماكات والخلوصات. راجع ارتفاع الوش أو خلوص أعلى/أسفل الصندوق في إعدادات تصنيع الأدراج.',
        );
      let bx = openingX + clearance,
        by = fy + m.drawerBottomOffset,
        bz = frontSetback;
      if (m.drawerVerticalMin === 20) {
        const fit = fitDrawerVertical({
          by,
          height: boxH,
          under: m.drawerBottomMode === 'under' ? bottomT : 0,
          floor: cellY,
          ceiling: cellY + cellH,
          faceBottom: fy,
          faceTop: fy + frontH,
          minHeight: bottomT + 15,
          floorGap:
            m.drawerVerticalFloor === false || (!m.hasBottom && Math.abs(cellY) < 0.01) ? 0 : 20,
          ceilingGap:
            m.drawerVerticalCeiling === false || (!m.hasTop && Math.abs(cellY + cellH - H) < 0.01)
              ? 0
              : 20,
        });
        by = fit.by;
        boxH = fit.height;
      }
      if (
        by - (m.drawerBottomMode === 'under' ? bottomT : 0) < cellY + 3 ||
        by + boxH > cellY + cellH - 3 ||
        bz + boxD >
          D -
            (m.hasBack === 'yes' && m.back === 'groove' ? m.setback + m.B : 0) -
            m.drawerRearClearance +
            0.01
      )
        throw Error(
          'صندوق درج ' +
            name +
            ' خارج المساحة الداخلية. راجع خلوص أعلى/أسفل الصندوق أو ارتفاع الواجهة.',
        );
      const role = 'drawerbox';
      addPanel(
        prefix + 'SideL',
        name + ' — جانب شمال',
        bx,
        by,
        bz,
        dt,
        boxH,
        boxD,
        'drawerbox',
        0,
        0,
        { role, orient: 'drawerSide' },
      );
      addPanel(
        prefix + 'SideR',
        name + ' — جانب يمين',
        bx + boxW - dt,
        by,
        bz,
        dt,
        boxH,
        boxD,
        'drawerbox',
        0,
        0,
        { role, orient: 'drawerSide' },
      );
      addPanel(
        prefix + 'Front',
        name + ' — مقدمة الصندوق',
        bx + dt,
        by,
        bz,
        boxW - 2 * dt,
        boxH,
        dt,
        'drawerbox',
        0,
        0,
        { role, orient: 'drawerEnd' },
      );
      addPanel(
        prefix + 'Back',
        name + ' — ظهر الصندوق',
        bx + dt,
        by,
        bz + boxD - dt,
        boxW - 2 * dt,
        boxH,
        dt,
        'drawerbox',
        0,
        0,
        { role, orient: 'drawerEnd' },
      );
      if (m.drawerBottomMode !== 'under') {
        const g = drawerBottomDepth(m);
        if (m.drawerBottomRise + bottomT >= boxH - 3)
          throw Error('ارتفاع قاع الدرج داخل الصندوق أكبر من ارتفاع الجوانب.');
        addPanel(
          prefix + 'Bottom',
          name + ' — قاع داخلي',
          bx + dt - g,
          by + m.drawerBottomRise,
          bz + dt - g,
          boxW - 2 * dt + 2 * g,
          bottomT,
          boxD - 2 * dt + 2 * g,
          'drawerbox',
          0,
          0,
          { role, orient: 'drawerBottom', ...(g ? { drawerGroove: { depth: g } } : {}) },
        );
      } else
        addPanel(
          prefix + 'Bottom',
          name + ' — قاع من أسفل',
          bx,
          by - bottomT,
          bz,
          boxW,
          bottomT,
          boxD,
          'drawerbox',
          0,
          0,
          { role, orient: 'drawerBottom' },
        );
    }
    function cellParts(bayi, tieri, coli, x, w, y, h, tierCount, cellCount) {
      const c = bayTiers[bayi][tieri].columns[coli],
        prefix = `b${bayi}t${tieri}c${coli}`,
        desc = `فتحة ${bayi + 1} / مستوى ${tieri + 1} / خلية ${coli + 1}`;
      openings.push({ key: prefix, x, y, w, h });
      const shelfStart = Math.max(
        m.shelfRecess,
        c.mode === 'door' && m.mount === 'inset'
          ? Math.max(
              m.FT,
              ...Array.from({ length: +c.doorCount || 1 }, (_, j) =>
                panelThickness(`face_${prefix}_${j}`, m.FT),
              ),
            ) + m.G
          : 0,
      );
      const backLimit = interiorBackLimit(m, D, m.B);
      // Default shelf depth clears the recessed back; explicitly entered depths are validated.
      let shelfDepth = c.shelfDepth === '' ? backLimit - shelfStart : Number(c.shelfDepth);
      if (c.shelves > 0 && shelfStart + shelfDepth > backLimit + 0.05)
        throw Error(
          'عمق رف ' +
            desc +
            ' يتداخل مع الظهر؛ العمق المتاح ' +
            round(backLimit - shelfStart) +
            ' مم.',
        );
      if (c.shelves > 0 && shelfDepth <= 0) throw Error('عمق رف ' + desc + ' غير صالح.');
      let slots = Array.isArray(c.shelfSlots)
        ? c.shelfSlots
        : Array.from({ length: +c.shelves }, (_, j) => ({ id: j, pos: null }));
      let legacy = parseNums(c.shelfPositions);
      let shelfLoc = slots.map((sl, j) => ({
        id: sl.id,
        pos:
          sl.pos === null || sl.pos === undefined
            ? legacy.length === slots.length
              ? legacy[j]
              : (h * (j + 1)) / (slots.length + 1)
            : Number(sl.pos),
      }));
      if (shelfLoc.some((x) => !Number.isFinite(x.pos) || x.pos < T / 2 || x.pos > h - T / 2))
        throw Error('موضع رف خارج حدود ' + desc + '؛ ارتفاع الخلية الداخلي ' + round(h) + ' مم.');
      const sorted = [...shelfLoc].sort((a, b) => a.pos - b.pos);
      if (
        sorted.some(
          (x, j) =>
            j > 0 &&
            x.pos - sorted[j - 1].pos <
              (panelThickness(`shelf_${prefix}_${x.id}`, T) +
                panelThickness(`shelf_${prefix}_${sorted[j - 1].id}`, T)) /
                2 -
                0.001,
        )
      )
        throw Error(
          'رفوف متداخلة في ' + desc + '؛ راجع المسافة بين مراكز الأرفف وسماكة كل رف على حدة.',
        );
      if (c.mode === 'open' || c.mode === 'door') {
        for (let j = 0; j < shelfLoc.length; j++) {
          let id = `shelf_${prefix}_${shelfLoc[j].id}`,
            st = panelThickness(id, T),
            sy = y + shelfLoc[j].pos - st / 2;
          if (sy < y || sy + st > y + h) throw Error('سمك الرف يتداخل مع حدود ' + desc);
          addPanel(
            id,
            `رف ${desc} رقم ${j + 1}`,
            x,
            sy,
            shelfStart,
            w,
            st,
            shelfDepth,
            'shelf',
            0,
            0,
            {
              role: 'shelf',
              bay: bayi,
              shelfType: m.shelfType,
              slotId: shelfLoc[j].id,
              tier: tieri,
              cell: coli,
              baseY: y,
            },
          );
        }
      }
      const inset = m.mount === 'inset';
      let firstX = bayi === 0 && coli === 0,
        lastX = bayi === n - 1 && coli === cellCount - 1;
      let fxL = inset ? x + G : firstX ? G : x - T / 2 + m.doorGap / 2,
        fxR = inset ? x + w - G : lastX ? W - G : x + w + T / 2 - m.doorGap / 2;
      let firstY = tieri === 0,
        lastY = tieri === tierCount - 1;
      let fyL = inset ? y + G : firstY ? bY + G : y - T / 2 + m.faceGap / 2;
      let fyR = inset ? y + h - G : lastY ? H - G : y + h + T / 2 - m.faceGap / 2;
      // Explicit adapter bounds keep free-cell fronts and drawer boxes on the same calculation path.
      if (input.freeFaceBounds) {
        const b = input.freeFaceBounds;
        if (
          !['left', 'right', 'bottom', 'top'].every((k) => Number.isFinite(b[k])) ||
          b.left < 0 ||
          b.right > W ||
          b.bottom < 0 ||
          b.top > H ||
          b.right <= b.left ||
          b.top <= b.bottom
        )
          throw Error('حدود الواجهة غير صالحة.');
        fxL = b.left;
        fxR = b.right;
        fyL = b.bottom;
        fyR = b.top;
      }
      let faceW = fxR - fxL,
        faceH = fyR - fyL;
      if (faceW < 30 || faceH < 35) throw Error('الواجهات أصغر من المسموح في ' + desc);
      if (c.mode === 'door') {
        let nd = +c.doorCount || 1;
        if (nd > 2 || nd < 1) throw Error('عدد الضلف غير صالح في ' + desc);
        let oneW = (faceW - (nd - 1) * m.doorGap) / nd;
        for (let j = 0; j < nd; j++) {
          let id = `face_${prefix}_${j}`,
            ft = panelThickness(id, FT);
          addPanel(
            id,
            `ضلفة ${desc}${nd > 1 ? ' رقم ' + (j + 1) : ''}`,
            fxL + j * (oneW + m.doorGap),
            fyL,
            inset ? 0 : -ft,
            oneW,
            faceH,
            ft,
            'face',
            0,
            0,
            {
              role: 'face',
              bay: bayi,
              hinge:
                partConfig[id]?.hinge ||
                (nd === 2 ? (j === 0 ? 'left' : 'right') : c.hinge || 'right'),
            },
          );
        }
      }
      if (c.mode === 'drawer') {
        let count = +c.drawers || 0;
        if (!Number.isInteger(count) || count < 1 || count > 12)
          throw Error('عدد الأدراج غير صالح في ' + desc);
        const heights = allocateDrawerHeights(
          c.heights,
          count,
          faceH - (count - 1) * m.faceGap,
        ).heights;
        let yy = fyL;
        for (let j = 0; j < count; j++) {
          const id = `drawerFace_${prefix}_${j}`,
            ft = panelThickness(id, FT);
          addPanel(
            id,
            `واجهة درج ${desc} رقم ${j + 1}`,
            fxL,
            yy,
            inset ? 0 : -ft,
            faceW,
            heights[j],
            ft,
            'face',
            0,
            0,
            { role: 'face', bay: bayi, drawer: j, boxPrefix: `box_${prefix}_${j}` },
          );
          drawerBox(
            `box_${prefix}_${j}`,
            `صندوق درج ${desc} رقم ${j + 1}`,
            fxL,
            yy,
            heights[j],
            x,
            w,
            y,
            h,
            j,
            ft,
          );
          yy += heights[j] + m.faceGap;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const tiers = bayTiers[i],
        k = tiers.length;
      if (k > 12) throw Error('عدد المستويات أعلى من المسموح في الفتحة ' + (i + 1));
      let verticalNet = innerH - (k - 1) * T;
      if (verticalNet < k * 55) throw Error('الارتفاع لا يكفي المستويات والقواطع الأفقية.');
      let specified = tiers.map((t) =>
        t.height === null || t.height === '' ? null : Number(t.height),
      );
      if (specified.some((v) => v !== null && (!Number.isFinite(v) || v < 55)))
        throw Error('ارتفاع أحد المستويات غير صالح.');
      let fixed = specified.reduce((s, v) => s + (v || 0), 0),
        automatic = specified.filter((v) => v === null).length;
      if (automatic === 0 && !approx(fixed, verticalNet))
        throw Error(
          'مجموع ارتفاعات المستويات في الفتحة ' +
            (i + 1) +
            ' يجب أن يساوي ' +
            round(verticalNet) +
            ' مم.',
        );
      if (automatic && verticalNet - fixed < automatic * 55)
        throw Error('لا توجد مساحة للمستويات التلقائية في الفتحة ' + (i + 1));
      let heights = specified.map((v) => (v === null ? (verticalNet - fixed) / automatic : v)),
        yy = bottomTop;
      for (let j = 0; j < k; j++) {
        let tier = tiers[j],
          h = heights[j],
          num = tier.columns.length;
        if (num < 1 || num > 4) throw Error('عدد الخلايا داخل المستوى غير صالح.');
        let net = bw[i] - (num - 1) * T;
        if (net < num * 65) throw Error('العرض لا يكفي الخلايا الداخلية في الفتحة ' + (i + 1));
        let sizes = columnWidthInfo(i, j, bw[i]).widths;
        if (
          sizes.length !== num ||
          sizes.some((v) => v < 65) ||
          !approx(
            sizes.reduce((a, b) => a + b, 0),
            net,
          )
        )
          throw Error(
            'عروض خلايا المستوى ' +
              (j + 1) +
              ' في الفتحة ' +
              (i + 1) +
              ' يجب أن تساوي ' +
              round(net) +
              ' مم.',
          );
        let xx = xs[i];
        for (let c = 0; c < num; c++) {
          cellParts(i, j, c, xx, sizes[c], yy, h, k, num);
          xx += sizes[c];
          if (c < num - 1) {
            addPanel(
              `subDivider_${i}_${j}_${c}`,
              `قاطع داخلي ${i + 1}/${j + 1}/${c + 1}`,
              xx,
              yy,
              0,
              T,
              h,
              interiorBackLimit(m, D, B),
              'divider',
              0,
              0,
              { role: 'divider', sub: true },
            );
            xx += T;
          }
        }
        yy += h;
        if (j < k - 1) {
          addPanel(
            `tierDivider_${i}_${j}`,
            `فاصل أفقي فتحة ${i + 1} بعد المستوى ${j + 1}`,
            xs[i],
            yy,
            0,
            bw[i],
            T,
            interiorBackLimit(m, D, B),
            'shelf',
            0,
            0,
            { role: 'shelf', structural: true },
          );
          yy += T;
        }
      }
    }
    if (m.hasBack === 'yes') {
      let xx, yy, z, ww, hh;
      if (m.back === 'overlay') {
        xx = 0;
        yy = bY;
        z = D;
        ww = W;
        hh = H - bY;
      } else {
        xx = m.frameAssembly ? x0 - m.groove : T - m.groove;
        yy = m.frameAssembly ? bottomTop - m.groove : bY + T - m.groove;
        z = D - m.setback - B;
        ww = m.frameAssembly ? x1 - x0 + 2 * m.groove : W - 2 * T + 2 * m.groove;
        hh = m.frameAssembly ? topBottom - bottomTop + 2 * m.groove : H - bY - 2 * T + 2 * m.groove;
      }
      let pieces = +m.backSections;
      if (ww / pieces < 60) throw Error('عرض قطعة الظهر أصغر من المسموح.');
      for (let i = 0; i < pieces; i++)
        addPanel(
          'back' + (pieces > 1 ? i : ''),
          `لوح ظهر ${pieces > 1 ? 'جزء ' + (i + 1) : 'خلفي'}`,
          xx + (ww * i) / pieces,
          yy,
          z,
          ww / pieces,
          hh,
          B,
          'back',
          0,
          0,
          { role: 'back' },
        );
    }
  }

  function build() {
    parts = [];
    openings = [];
    error = '';
    try {
      valid();
      generatePanels();
      if (model.blindCorner) {
        parts = parts.filter((p) => p.kind !== 'face' && p.kind !== 'drawerbox');
        for (const p of blindFronts(model))
          addPanel(p.id, p.name, p.x, p.y, p.z, p.w, p.h, p.d, p.kind, 0, 0, {
            ...p.meta,
            ...(p.id === 'blindDoor' && partConfig[p.id]?.hinge
              ? { hinge: partConfig[p.id].hinge }
              : {}),
          });
      }
      parts = parts.filter((p) => !deletedParts.has(p.id));
      checkPanels();
    } catch (e) {
      error = e.message || 'خطأ في الحسابات';
      parts = [];
    }
  }

  function defaultSides(p) {
    let role = p.meta.role,
      assembly = model.assembly,
      all = { top: true, bottom: true, left: true, right: true },
      frontBack = { top: false, bottom: false, left: true, right: true },
      frontOnly = { top: false, bottom: false, left: true, right: false },
      none = { top: false, bottom: false, left: false, right: false };
    if (role === 'face' || p.id === 'deskTop') return all;
    if (role === 'side') return assembly === 'sides' ? all : frontBack;
    if (role === 'top' || role === 'bottom') return assembly === 'top' ? all : frontBack;
    if (role === 'divider' || role === 'shelf') return frontOnly;
    if (role === 'rail') return p.meta.position === 'rear' ? { ...none, right: true } : frontOnly;
    if (role === 'plinth') return none; // plinth is hidden between sides and beneath the bottom
    return none;
  }

  function edgeSides(p) {
    let o = overrides[p.id];
    if (o?.sides) return { ...o.sides };
    if (o && ('l' in o || 'w' in o))
      return {
        top: (o.l || 0) > 0,
        bottom: (o.l || 0) > 1,
        left: (o.w || 0) > 0,
        right: (o.w || 0) > 1,
      };
    if (model.frameAssembly && ['side', 'top', 'bottom', 'rail'].includes(p.meta.role)) {
      const adapt = (q) => ({
        ...q,
        role: q.meta.role === 'side' ? 'side' : 'horizontal',
        layoutKind: q.id === 'left' ? 'sideL' : q.id === 'right' ? 'sideR' : q.meta.role,
      });
      return automaticEdges(
        {
          panels: parts.filter((q) => !['face', 'drawerbox'].includes(q.kind)).map(adapt),
          backConfig: { mode: model.hasBack === 'yes' ? model.back : 'none' },
        },
        adapt(p),
      );
    }
    return defaultSides(p);
  }

  function edge(p) {
    let x = edgeSides(p);
    return { l: Number(x.top) + Number(x.bottom), w: Number(x.left) + Number(x.right) };
  }

  function cutDims(p) {
    let [L, W, T] = dims(p),
      e = edge(p),
      v = [round(L - model.E * e.l), round(W - model.E * e.w), round(T)];
    return v;
  }

  function checkPanels() {
    // A canonical source assembly is not exempt from physical interference checks.
    // Only the actual back penetration into a routed frame is an intended solid overlap.
    for (let i = 0; i < parts.length; i++)
      for (const b of parts.slice(i + 1)) {
        const a = parts[i],
          overlap = ['x', 'y', 'z'].map(
            (axis, k) =>
              Math.min(a[axis] + a[['w', 'h', 'd'][k]], b[axis] + b[['w', 'h', 'd'][k]]) -
              Math.max(a[axis], b[axis]),
          );
        if (!overlap.every((v) => v > 0.01)) continue;
        if (drawerGrooveJoint(a, b)) continue;
        if (a.meta.role === 'plinth' && b.meta.role === 'plinth') continue; // Retain the existing specific diagnostic below.
        const back = a.meta.role === 'back' ? a : b.meta.role === 'back' ? b : null,
          frame = back === a ? b : a;
        const normal = frame.meta.role === 'side' ? 0 : 1;
        if (
          back &&
          model.hasBack === 'yes' &&
          model.back === 'groove' &&
          ['side', 'top', 'bottom', 'rail'].includes(frame.meta.role) &&
          overlap[normal] <= model.groove + 0.01
        )
          continue;
        throw Error(
          'تداخل فعلي بين ' +
            a.name +
            ' (' +
            a.id +
            ') و' +
            b.name +
            ' (' +
            b.id +
            ')؛ راجع تركيب الشرائح والتقسيمات قبل التصنيع.',
        );
      }
    if (isStudyDesk()) {
      const part = (id) => parts.find((p) => p.id === id),
        eps = 0.01;
      for (const side of deskSides()) {
        const left = side === 'left',
          pre = left ? 'deskPedL' : 'deskPedR',
          outer = part(left ? 'deskLeft' : 'deskRight'),
          inner = part(pre + 'Inner'),
          bottom = part(pre + 'Bottom'),
          c = deskCell(side),
          m = deskModel(side);
        if (!inner || !outer || !bottom) throw Error('جانب أو قاعدة ناقصة بالخلية ' + side);
        const x0 = left ? outer.x + outer.w : inner.x + inner.w,
          x1 = left ? inner.x : outer.x;
        if (Math.abs(bottom.x - x0) > eps || Math.abs(bottom.x + bottom.w - x1) > eps)
          throw Error('قاعدة الخلية لا تتصل بالجوانب ' + side);
        if (Math.abs(bottom.y - deskCellBaseY(side)) > eps)
          throw Error('ارتفاع قاعدة الخلية غير مطابق للإعدادات.');
        for (const p of parts.filter(
          (q) => q.id.startsWith(pre) && (q.meta.role === 'shelf' || q.meta.role === 'back'),
        )) {
          if (Math.abs(p.x - x0) > eps || Math.abs(p.x + p.w - x1) > eps)
            throw Error('رف أو ظهر لا يتصل بالجوانب: ' + p.name);
          if (p.meta.role === 'shelf' && c.hasBack && p.z + p.d > model.D - model.B + eps)
            throw Error('رف يتداخل مع ظهر الخلية ' + side);
        }
        for (const p of parts.filter((q) => q.id.startsWith(pre) && q.kind === 'drawerbox')) {
          if (
            p.x < x0 - eps ||
            p.x + p.w > x1 + eps ||
            p.z + p.d > model.D - (c.hasBack ? model.B + 2 : 0) - m.drawerRearClearance + eps
          )
            throw Error('قطعة صندوق درج تتجاوز خلية ' + side);
        }
      }
    }
    const plinths = parts.filter((p) => p.meta?.role === 'plinth');
    for (let i = 0; i < plinths.length; i++)
      for (let j = i + 1; j < plinths.length; j++) {
        const a = plinths[i],
          b = plinths[j];
        if (
          ['x', 'y', 'z'].every(
            (axis, k) =>
              Math.min(a[axis] + a[['w', 'h', 'd'][k]], b[axis] + b[['w', 'h', 'd'][k]]) -
                Math.max(a[axis], b[axis]) >
              0.01,
          )
        )
          throw Error('سماكات الوزرة تتداخل داخل عمق الجسم.');
      }
    for (const p of parts) {
      const ds = dims(p),
        cs = cutDims(p),
        bank = isStudyDesk() ? p.id.match(/^deskPed([LR])/) : null,
        faceMount = bank ? deskModel(bank[1] === 'L' ? 'left' : 'right').mount : model.mount;
      if ([...ds, ...cs].some((v) => !Number.isFinite(v) || v < 1))
        throw Error('مقاس قص غير صالح في ' + p.name);
      if (p.kind === 'face' && (faceMount === 'inset' ? Math.abs(p.z) > 0.001 : p.z + p.d > 0.001))
        throw Error('مكان الواجهة غير صحيح: ' + p.name);
      if (
        partConfig[p.id]?.legRef &&
        (p.meta?.role !== 'leg' ||
          (partConfig[p.id].legRef.lengthMm !== null &&
            Math.abs(partConfig[p.id].legRef.lengthMm - p.h) > 0.01))
      )
        throw Error('إكسسوار الرجل لا يطابق نوع القطعة أو ارتفاعها.');
      if (model.materialSet) {
        const ref = partWood(p);
        if (ref && Math.abs(dims(p)[2] - ref.T) > 0.01)
          throw Error('سمك القطعة ' + p.name + ' لا يطابق خامتها ' + ref.code);
      }
      machiningForPart(
        { model, partConfig, panels: parts },
        { ...p, edges: edgeSides(p) },
        dims(p),
      );
      jointForPart({ model, partConfig, panels: parts }, p);
      if (p.w <= 0 || p.h <= 0 || p.d <= 0) throw Error('بعد غير موجب في ' + p.name);
      if (![p.x, p.y, p.z, p.w, p.h, p.d].every(Number.isFinite))
        throw Error('إحداثيات غير صالحة في ' + p.name);
      if (p.kind !== 'plinth' && p.kind !== 'leg' && p.y < -0.001)
        throw Error('قطعة خرجت أسفل جسم الوحدة: ' + p.name);
    }
  }

  function plinthThickness(id) {
    return model.materialSet?.version === 2
      ? (partConfig[id]?.woodRef?.T ?? model.materialSet.front.T)
      : model.T;
  }
  function partWood(p) {
    const cfg = partConfig[p.id] || {};
    if (cfg.legRef) return null;
    if (cfg.material && !cfg.woodRef) return null;
    return woodFor(model, {
      ...p,
      ...(Object.hasOwn(cfg, 'woodRef') ? { woodRef: cfg.woodRef } : {}),
    });
  }
  function material(p) {
    if (partConfig[p.id]?.legRef) return woodLabel(partConfig[p.id].legRef);
    const w = partWood(p);
    if (model.materialSet && p.meta.role === 'leg' && !w)
      return 'أرجل 50×50 مم — يلزم تحديد الخامة';
    if (w) return woodLabel(w);
    return (
      partConfig[p.id]?.material ||
      (p.kind === 'back' || p.meta.orient === 'drawerBottom' ? 'HDF / خشب ظهر' : 'كونتر ملزوق')
    );
  }

  function grain(p) {
    return partConfig[p.id]?.grain || 'L';
  }

  function operationsForPart(p) {
    let ops = drawerGrooveOperations(parts, p);
    const sides = edgeSides(p);
    if (Object.values(sides).some(Boolean)) ops.push('لصق شريط الحواف حسب المخطط');
    if (p.kind === 'back') ops.push('مراجعة طريقة تثبيت الظهر');
    if (p.kind === 'drawerbox') ops.push('فحص تجميع صندوق الدرج وقاعه');
    if (p.kind === 'face' && !p.meta.blindFixed && p.meta.drawer === undefined)
      ops.push('تحديد ثقوب المفصلات بعد اختيار الموديل');
    if (model.back === 'groove' && ['body', 'divider'].includes(p.kind))
      ops.push('مراجعة مجرى الظهر');
    return ops;
  }
  function document() {
    return clone({
      model,
      bayModes,
      bayShelves,
      bayDrawers,
      bayZones,
      bayDrawerHeights,
      bayTiers,
      partConfig,
      template,
      category,
      overrides,
      cutExcluded: [...cutExcluded],
      deletedParts: [...deletedParts],
    });
  }
  function verifyCuts() {
    checkPanels();
    const plinths = parts.filter((p) => p.meta?.role === 'plinth');
    for (let i = 0; i < plinths.length; i++)
      for (let j = i + 1; j < plinths.length; j++) {
        const a = plinths[i],
          b = plinths[j];
        if (
          ['x', 'y', 'z'].every(
            (axis, k) =>
              Math.min(a[axis] + a[['w', 'h', 'd'][k]], b[axis] + b[['w', 'h', 'd'][k]]) -
                Math.max(a[axis], b[axis]) >
              0.01,
          )
        )
          throw Error('سماكات الوزرة تتداخل داخل عمق الجسم.');
      }
    for (const p of parts) {
      const ds = dims(p),
        cs = cutDims(p),
        e = edge(p);
      if (!approx(ds[0] - cs[0], e.l * model.E) || !approx(ds[1] - cs[1], e.w * model.E))
        throw Error('خطأ في معادلة الشريط: ' + p.name);
    }
  }
  function result() {
    return {
      document: document(),
      openings: clone(openings),
      parts: parts.map((p) => {
        const q = {
          ...clone(p),
          ...(partConfig[p.id]?.woodRef ? { woodRef: clone(partConfig[p.id].woodRef) } : {}),
          ...(partConfig[p.id]?.legRef ? { legRef: clone(partConfig[p.id].legRef) } : {}),
          ...(partConfig[p.id]?.machining ? { machining: clone(partConfig[p.id].machining) } : {}),
          ...(partConfig[p.id]?.joint ? { joint: clone(partConfig[p.id].joint) } : {}),
        };
        return model.materialSet ? decorateWood(model, q) : q;
      }),
      error,
      cuts: parts.map((p) => ({
        id: p.id,
        code: partShortCode(p),
        final: dims(p),
        cut: cutDims(p),
        edges: edgeSides(p),
        material: material(p),
        grain: grain(p),
        ...woodOrderFields(partWood(p)),
      })),
    };
  }
  return {
    ensureTiers,
    bayWidthInfo,
    frameBounds: frame,
    columnWidthInfo,
    actualDrawerHeights,
    deskSides,
    deskCell,
    deskShelfY,
    deskCellBaseY,
    deskCellShelfYs,
    deskDrawerHeights,
    valid,
    panelThickness,
    build,
    defaultSides,
    edgeSides,
    edge,
    cutDims,
    checkPanels,
    material,
    partWood,
    grain,
    operationsForPart,
    verifyCuts,
    document,
    result,
    validateParts(value) {
      parts = clone(value);
      checkPanels();
    },
  };
}
export function calculateDesign(input) {
  const context = createCalculationContext(input);
  context.build();
  return context.result();
}
export function collectProjectUnitCuts(project, unit) {
  const context = createCalculationContext(unit.data);
  context.build();
  const result = context.result();
  if (result.error) throw Error('الوحدة ' + unit.code + ': ' + result.error);
  context.verifyCuts();
  const seen = new Set(),
    excluded = new Set(result.document.cutExcluded);
  return result.parts.map((p) => {
    const code = project.code + '-' + unit.code + '-' + partShortCode(p);
    if (seen.has(code)) throw Error('كود مكرر: ' + code);
    seen.add(code);
    const c = context.cutDims(p),
      d = dims(p);
    return {
      code,
      id: p.id,
      unit: unit.code,
      unitName: unit.name,
      unitRevision: unit.revision || 1,
      name: p.name,
      kind: p.kind,
      cut: !excluded.has(p.id) && !result.document.partConfig[p.id]?.legRef,
      L: c[0],
      W: c[1],
      T: c[2],
      finalL: round(d[0]),
      finalW: round(d[1]),
      material: context.material(p),
      ...woodOrderFields(context.partWood(p)),
      grain: context.grain(p),
      edgeMm: result.document.model.E,
      edges: context.edgeSides(p),
      operations: context.operationsForPart(p),
      ...(machiningForPart(
        { ...result.document, panels: result.parts },
        { ...p, edges: context.edgeSides(p) },
        d,
      ).length
        ? {
            machining: machiningForPart(
              { ...result.document, panels: result.parts },
              { ...p, edges: context.edgeSides(p) },
              d,
            ),
          }
        : {}),
      ...(jointForPart({ ...result.document, panels: result.parts }, p)
        ? { joint: jointForPart({ ...result.document, panels: result.parts }, p) }
        : {}),
    };
  });
}
