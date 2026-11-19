// Development-only pilot paperwork generator. Does not participate in the application build.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createCatalogTemplate } from '../src/domain/kitchen.js';
import { initialCatalog, stockFromParts } from '../src/domain/material-catalog.js';
import { defaultBindCabinet } from '../src/engine/material-binding.js';
import { createCalculationContext, collectProjectUnitCuts } from '../src/engine/cabinet.js';
import { fromCabinetDocument } from '../src/engine/free-layout.js';
import { calculateFreeDesign } from '../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../src/engine/workspace.js';
import { accessoryBill } from '../src/engine/accessories.js';
import { nestOrder, validateSheetPlan } from '../src/engine/nesting.js';
import { decodeUnitBackup } from '../src/storage/backups.js';
import { elevation, assemblyImage } from '../src/rendering/workshop-drawings.js';
const root = fileURLToPath(new URL('../', import.meta.url)),
  out = path.join(root, 'pilot/v1.18.2');
fs.mkdirSync(out, { recursive: true });
const sha = (v) =>
  createHash('sha256')
    .update(typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v))
    .digest('hex');
const sourceCommit = '8ea1daec1146f4ae0259463cae19ae186166ae0c';
const lock = JSON.parse(fs.readFileSync(path.join(out, 'release-source-lock.json'), 'utf8'));
assert.equal(lock.sourceCommit, sourceCommit);
for (const [name, expected] of Object.entries(lock.files))
  assert.equal(
    sha(fs.readFileSync(path.join(root, name))),
    expected,
    'Pilot generator requires unchanged v1.18.2 source: ' + name,
  );
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const rich = (v) =>
  esc(v)
    .replace(/P[0-9]+-U[0-9]+-[A-Za-z0-9_-]+/g, (v) => '<bdi dir="ltr">' + v + '</bdi>')
    .replace(
      /(?<![A-Za-z0-9])\d+(?:\.\d+)?(?:\s*(?:×|−|\+|=|\/)\s*\d+(?:\.\d+)?)+(?:\s*مم)?/g,
      (v) => '<bdi dir="ltr">' + v + '</bdi>',
    );
const csv = (rows) =>
  '\ufeff' +
  rows
    .map((r) => r.map((x) => '"' + String(x ?? '').replaceAll('"', '""') + '"').join(','))
    .join('\r\n');
const table = (headers, rows) =>
  '<table><thead><tr>' +
  headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows.map((r) => '<tr>' + r.map((v) => '<td>' + rich(v) + '</td>').join('') + '</tr>').join('') +
  '</tbody></table>';
const list = (a) => '<ol>' + a.map((x) => '<li>' + rich(x) + '</li>').join('') + '</ol>';
const refs = {
  '01-grooved-back': {
    template: 'base1',
    title: 'Kitchen Cabinet with Grooved Back',
    arabic: 'علبة مطبخ بظهر داخل مجرى',
    W: 600,
    parts: 7,
    expected: {
      left: [720, 560, 18],
      right: [720, 560, 18],
      top: [564, 560, 18],
      bottom: [564, 560, 18],
      shelf_b0t0c0_0: [564, 540, 18],
      face_b0t0c0_0: [716, 596, 18],
      back: [700, 580, 8],
    },
    measure: [
      ['الجسم W', 600, '±1.0 مقترح'],
      ['الجسم H', 720, '±1.0 مقترح'],
      ['عمق الجسم وحده', 560, '±0.5 مقترح'],
      ['عمق كل الألواح مع الضلفة، دون المقابض', 578, 'مرجع أبعاد لا يشمل المقبض'],
      ['الصافي بين الجانبين', 564, '±0.5 مقترح'],
      ['الصافي بين الرأس والقاعدة', 684, '±0.5 مقترح'],
      ['الخلوص خلف الرف إلى وجه الظهر', 2, 'قرار مفتوح: الإبقاء على2 لهذه العينة فقط'],
      ['عمق المجرى من الوجه الداخلي', 8, '±0.2 مقترح'],
      ['بداية عرض المجرى Z من الواجهة النهائية', 542, '±0.3 مقترح'],
      ['نهاية عرض المجرى Z', 550, 'راجع عرض القاطع/سمك الظهر الفعلي'],
      ['ارتداد ظهر اللوح عن نهاية الجسم', 10, '±0.3 مقترح'],
      ['فرق قطري الجسم المطلق', 0, '≤1.0 مقترح'],
      ['خلوص محيط الضلفة لكل طرف', 2, '±0.5 مقترح'],
    ],
    formulas: [
      'الصافي العرضي600−2×18=564 والرأسي720−2×18=684.',
      'عرض الظهر600−36+16=580 وارتفاعه720−36+16=700.',
      'موضع الظهرX10،Y10،Z542. المجرى في الجنبين والرأس والقاعدة؛ لا مجرى في الرف.',
      'المجرى الاسمي بينZ542 و550، وعمقه8 من الوجه الداخلي. بعد شريط مقدمة1 مم يصبح الموضع541–549 من حافة الخشب الخام، إذا جرى الحفر قبل الشريط؛ لا تخلط المرجعين.',
      'عمق الرف الحالي540؛ وجه الظهر الداخلي542، أي خلوص خلفي2 مم. لم نغيّر هذه القاعدة إلىصفر.',
    ],
    operations: [
      'تحقق من المورد وسمكHPL/MDF والشريط والماكينة، ثم قص كوبون تجريبي للمجرى؛ لا تحفر عينة كاملة قبل اعتماد ملاءمة الكوبون.',
      'قص الألواح الخام وفق الجدول، وثبت أكوادها واتجاهاتها، وقسها قبل الشريط.',
      'الشريط حسب الحواف المسجلة فقط. نقترح للحصر هذه العينة تشغيل المجرى بعد الشريط بمرجع الواجهة النهائية؛ يحتاج ذلك اعتماد الورشة.',
      'تشغيل مجرى اسمي8 مم عرضًا و8 مم عمقًا على الأوجه الداخلية للجنبين والرأس والقاعدة؛ عرض التنفيذ لا يعتمد قبل قياس الظهر والقاطع فعليًا.',
      'تجميع جاف مع الظهر قبل إغلاق الرأس/الجنب الأخير، وقياس التربيع والصافي وموضع الظهر والخلوص خلف الرف.',
      'تخريم وتثبيت الجسم والرف والمفصلات والمقبض بعد توفير بيانات الوصلات والمورد فقط. لا توجد ثقوب مُعتمدة من البند العام.',
    ],
  },
  '02-three-drawers': {
    template: 'drawer3',
    title: 'Three-Drawer Cabinet',
    arabic: 'علبة بثلاثة أدراج مختلفة الارتفاع',
    W: 600,
    parts: 23,
    expected: {
      left: [720, 560, 18],
      right: [720, 560, 18],
      top: [564, 560, 18],
      bottom: [564, 560, 18],
      back: [720, 600, 8],
    },
    measure: [
      ['الجسم W', 600, '±1.0 مقترح'],
      ['الجسم H', 720, '±1.0 مقترح'],
      ['عمق الجسم وحده', 560, '±0.5 مقترح'],
      ['عمق الألواح بالظهر والواجهات دون المقابض', 586, 'مرجع فقط'],
      ['الصافي بين الجانبين', 564, '±0.5 مقترح'],
      ['عرض صندوق كل درج من الخارج', 539, 'حسب سماحيات المجرى المعتمد؛ غير محددة الآن'],
      ['عمق صندوق كل درج', 500, '±0.3 مقترح لحالة القص فقط'],
      ['عرض مقدمة/مؤخرة الصندوق', 503, '±0.3 مقترح'],
      ['قاع الصندوق L', 503, '±0.3 مقترح'],
      ['قاع الصندوق W', 464, '±0.3 مقترح'],
      ['واجهة الدرج السفلي H', 200, '±0.5 مقترح بعد الشريط'],
      ['واجهة الأوسط H', 240, '±0.5 مقترح بعد الشريط'],
      ['واجهة العلوي H', 270, '±0.5 مقترح بعد الشريط'],
      ['المسافة بين الواجهات', 3, '±0.5 مقترح'],
      ['خلوص أعلى/أسفل وحافتي الواجهات الخارجي', 2, '±0.5 مقترح'],
      ['خلوص المجرى لكل جهة', 12.5, 'يتوقف على كتالوج المورد؛ ليس سماحية معتمدة'],
      ['خلوص مؤخرة الصندوق إلى الوجه الداخلي للظهر', 60, 'بعدZ500 إلىZ560؛ أكبر من حد الإعداد30'],
      ['فرق قطري الجسم المطلق', 0, '≤1.0 مقترح'],
    ],
    formulas: [
      '200+240+270=710؛ مع فراغين3 ومحيط علوي/سفلي2:710+6+4=720. الترتيب من أسفل إلىأعلى.',
      'عرض كل واجهة600−4=596. أما ارتفاعات خشبها قبل شريط1 على الطرفين فهي198 و238 و268.',
      'صافي عرض الجسم564؛ صندوق الدرج564−2×12.5=539؛ المقدمة/المؤخرة539−2×18=503.',
      'عمق الصندوق محدد500، وليس العمق التلقائي530. يلزم مجرى فعلي مقاسه ومواصفاته ملائمة؛500 في الرسم ليست شهادة مورد.',
      'ارتفاعات الجوانب/المقدمات140 و180 و210 بسبب خصم30 أعلى و30 أسفل الواجهة.',
      'القاع داخلي بين الأجزاء503×(500−36)=503×464 بسمك8، ومرفوع10 عن أسفل جوانب الصندوق. ليس قاعًا معشّقًا في مجرى.',
    ],
    operations: [
      'اعتماد موديل مجرى500 مم ونشرة تركيبه، وتأكيد خلوصه الجانبي12.5 والحد الخلفي؛ إن اختلفت البيانات أوقف العينة وأعد مراجعة مدخلاتها دون تعديل خفي.',
      'قص وقياس الإطار والواجهات وصناديق الأدراج والقاع قبل الشريط وبعده حيث يلزم.',
      'تجميع صناديق الأدراج جافًا أولًا وقياس العرض الخارجي والتربيع وموضع القاع. اختيار تثبيت القاع والوصلات قبل التخريم.',
      'الظهر خارجي، دون مجرى؛ اعتمد طريقة تثبيته ووسائل تربيع الجسم.',
      'تركيب المجاري والمقابض بمراجع المورد فقط، ثم وزن وضبط فراغات الواجهات.',
      'اختبار فتح/غلق أولي بدون حمل (مقترح20 دورة بعد اعتماد التثبيت). اختبار الحمل والعمر التشغيلي مؤجل إلىتحديد حمل معتمد، ولا يستنتج من نجاح20 دورة.',
    ],
  },
  '03-blind-corner': {
    template: 'blindBaseLeft',
    title: 'Blind Corner Kitchen Unit',
    arabic: 'ركنة مطبخ عمياء — المخفي يسار',
    W: 1100,
    parts: 9,
    expected: {
      left: [720, 560, 18],
      right: [720, 560, 18],
      top: [1064, 560, 18],
      bottom: [1064, 560, 18],
      shelf_b0t0c0_0: [1064, 560, 18],
      back: [720, 1100, 8],
      blindFixed: [716, 550, 18],
      blindDoor: [716, 496, 18],
      blindFiller: [716, 50, 18],
    },
    measure: [
      ['الجسم W', 1100, '±1.0 مقترح'],
      ['الجسم H', 720, '±1.0 مقترح'],
      ['عمق الجسم وحده', 560, '±0.5 مقترح'],
      ['عمق الألواح بالظهر والواجهة دون المقابض', 586, 'مرجع فقط'],
      ['الصافي بين الجانبين', 1064, '±0.5 مقترح'],
      ['عرض الجزء الثابت المخفي', 550, '±0.5 مقترح بعد الشريط'],
      ['عرض الحشوة', 50, '±0.5 مقترح بعد الشريط'],
      ['عرض الضلفة النهائي', 496, '±0.5 مقترح'],
      ['بداية الضلفة X', 602, '±0.5 مقترح'],
      ['فتحة الوصول الهندسية دون بروز المفصلات', 482, 'مرجع600 إلى1082؛ ليست عرض الضلفة496'],
      ['عرض الرف المتصل', 1064, '±0.5 مقترح بعد الشريط'],
      ['خلوص الرف خلفيًا', 0, 'ملامسة الظهر حسب العينة؛ قياس عملي دون قوة'],
      ['الفاصل بين الحشوة والضلفة', 2, '±0.5 مقترح'],
      ['فرق قطري الجسم المطلق', 0, '≤1.0 مقترح'],
    ],
    formulas: [
      'جسم واحد وصافي عرض1100−36=1064؛ لا قاطع رأسي، والرف قطعة واحدة.',
      '550+50+2+496+2=1100: مخفي550، حشوة50، فاصل2، ضلفة496، وطرف أيمن2.',
      'اللوح الثابت عندX0؛ الحشوة عندX550؛ الضلفة عندX602 إلى1098. ارتفاع الواجهات716 منY2.',
      'عرض الضلفة496 لا يساوي الوصول الصافي: نهاية الحشوة600 إلىالوجه الداخلي للجنب1082 يعطي482 قبل خصم بروز أي إكسسوار.',
      'المفصلة على يمين ضلفة الوصول فقط. لا مقبض أو مفصلة على المخفي أو الحشوة.',
    ],
    operations: [
      'اعتماد اليسار كجانب مخفي وعرض550 وحشوة50، وتجهيز نموذج مجاور/قالب حائط لاختبار الفتح فعليًا؛50 ليس ضمان خلوص لكل مطبخ.',
      'قص وقياس الألواح وشريط الحواف كما في الملف؛ الظهر خارجي ولا يوجد مجرى في هذه العينة.',
      'تجميع الجسم والظهر والرف المتصل قبل تثبيت الواجهة الثابتة والحشوة؛ لا نفترض إمكان إخراج الرف لاحقًا عبر فتحة الوصول الصغيرة.',
      'تثبيت الواجهة الثابتة والحشوة بوصلة معتمدة قابلة للفحص، ثم ضلفة الوصول فقط بمفصلتيها.',
      'فحص الوصول الفعلي وبروز المفصلات وفتحة الضلفة على النموذج المجاور؛ لا تعتمد حركة3D كشهادة فتح.',
      'اختبار فتح وغلق أولي دون حمل، وتوثيق أي احتكاك أو عائق وصول قبل الموافقة علىالتنفيذ المتكرر.',
    ],
  },
};
const summary = [];
for (const [index, [id, ref]] of Object.entries(refs).entries()) {
  let d = defaultBindCabinet(createCatalogTemplate(ref.template), initialCatalog());
  Object.assign(d.model, {
    W: ref.W,
    H: 720,
    D: 560,
    openTop: false,
    extraRails: 0,
    baseType: 'none',
    back: index === 0 ? 'groove' : 'overlay',
  });
  d.bayTiers[0][0].columns[0].shelves = index === 1 ? 0 : 1;
  if (index === 1) {
    d.model.drawerDepth = 500;
    d.bayTiers[0][0].columns[0].heights = '200,240,270';
    for (let i = 0; i < 3; i++) {
      const h = [140, 180, 210][i];
      ref.expected['drawerFace_b0t0c0_' + i] = [[200, 240, 270][i], 596, 18];
      for (const suffix of ['SideL', 'SideR'])
        ref.expected[`box_b0t0c0_${i}${suffix}`] = [500, h, 18];
      for (const suffix of ['Front', 'Back'])
        ref.expected[`box_b0t0c0_${i}${suffix}`] = [503, h, 18];
      ref.expected[`box_b0t0c0_${i}Bottom`] = [503, 464, 8];
    }
  }
  const context = createCalculationContext(d);
  context.build();
  const result = context.result();
  assert.equal(result.error, '');
  d = result.document;
  assert.equal(result.parts.length, ref.parts);
  assert.deepEqual(result.parts.map((p) => p.id).sort(), Object.keys(ref.expected).sort());
  for (const c of result.cuts)
    assert.deepEqual(c.final, ref.expected[c.id], 'independent expected final ' + id + ' ' + c.id);
  const unit = {
      id: 'pilot-' + id,
      code: 'U01',
      name: 'مسودة غير معتمدة · ' + ref.arabic,
      revision: 1,
      data: d,
    },
    project = {
      id: 'pilot-project-' + id,
      code: 'P90' + (index + 1),
      name: ref.title,
      units: [unit],
      orders: [],
    };
  const rows = collectProjectUnitCuts(project, unit),
    free = fromCabinetDocument(d, unit.name),
    fc = calculateFreeDesign(free);
  assert.deepEqual(fc.issues, []);
  assert.deepEqual(fc.collisions, []);
  const freeRows = collectWorkspaceCuts(project, {
    ...unit,
    data: { documentType: 'free', state: free },
  });
  assert.deepEqual(
    rows.map((p) => [p.code, p.L, p.W, p.T, p.finalL, p.finalW, p.materialId, p.edges]),
    freeRows.map((p) => [p.code, p.L, p.W, p.T, p.finalL, p.finalW, p.materialId, p.edges]),
  );
  for (const p of rows) {
    const [l, w, t] = ref.expected[p.id];
    assert.equal(p.L, +(l - d.model.E * (+p.edges.top + +p.edges.bottom)).toFixed(2));
    assert.equal(p.W, +(w - d.model.E * (+p.edges.left + +p.edges.right)).toFixed(2));
    assert.equal(p.T, t);
  }
  const envelope = {
    app: 'FurnitureDesignStudio',
    version: 12,
    items: [{ id: unit.id, name: unit.name, data: d }],
  };
  assert.equal(decodeUnitBackup(JSON.stringify(envelope)).length, 1);
  const inputHash = sha(d),
    accessories = accessoryBill(d.model, result.parts),
    materials = [...new Map(rows.map((p) => [p.materialId, p.woodRef])).values()],
    settings = {
      stock: stockFromParts(rows),
      sheetL: 2440,
      sheetW: 1220,
      kerf: 3,
      trim: 10,
      grainLock: false,
      mode: 'workshop',
      quality: 'fast',
      seed: 1901,
    };
  const layouts = nestOrder(rows, settings);
  validateSheetPlan(layouts, rows, settings);
  const report = {
    status: 'DRAFT_NOT_RELEASED',
    sourceCommit,
    inputSHA256: inputHash,
    case: id,
    designErrors: [],
    checks: {
      calculation: 'PASS',
      independentFinalDimensions: 'PASS',
      rawBandDeductionOnce: 'PASS',
      uniquePartCodes: 'PASS',
      nativeVsUnifiedCuts: 'PASS',
      jsonRead: 'PASS',
      nestingEngineValidation: 'PASS',
      pieces: rows.length,
    },
    warnings: [
      { code: 'W01', message: 'إكسسوارات عامة بلا مرجع تركيب/تخريم معتمد' },
      { code: 'W02', message: 'لم تُعتمد بعد الوصلات وتثبيت الرف/القاع/الظهر' },
      {
        code: 'W03',
        message:
          'خريطة شريط المصدر مجمدة؛ بعض حواف خلف الإطار تظل معلّمة حتى مع ظهر خارجي. راجعها صراحة قبل أي اعتماد.',
      },
      ...(index === 0
        ? [
            {
              code: 'W04',
              message: 'خلوص الرف خلفيًا2 مم في القالب المصدر؛ قرار مفتوح لا يُغيّر تلقائيًا',
            },
          ]
        : []),
    ],
    pilotHoldPoints: [
      'موافقة صاحب المشروع على مدخلات وبصمة العينة وخريطة الشريط',
      'تعيين الموردين والمنتجات ومواصفات التركيب',
      'قياس الخامات والشريط والقاطع وضبط الماكينة',
      'اعتماد السماحيات وخطة القياس والوصلات',
      'توقيع مسؤول الورشة ومسؤول الفحص',
    ],
    workflowBlocker:
      'PILOT-01: تصدير مجموعة الوحدات المحفوظة التي تشمل الركنة يصدر غلاف9 بدل12 ولا يمكن إعادة استيراده؛ يحتاج تصحيحًا محدودًا واختبارًا قبل اعتماد هذا المسار.',
    releaseApproval: null,
  };
  fs.writeFileSync(path.join(out, id + '.unit.json'), JSON.stringify(envelope, null, 2) + '\n');
  fs.writeFileSync(
    path.join(out, id + '.reference.json'),
    JSON.stringify(
      {
        status: 'DRAFT_NOT_RELEASED',
        sourceCommit,
        inputSHA256: inputHash,
        inputs: d,
        expectedFinalDimensions: ref.expected,
        partsGeometry: result.parts,
        cuttingList: rows,
        materials,
        accessories,
        nesting: { status: 'REFERENCE_NOT_AUTHORIZED_FOR_CUTTING', settings, layouts },
        preflight: report,
        inspectionPoints: ref.measure,
      },
      null,
      2,
    ) + '\n',
  );
  fs.writeFileSync(
    path.join(out, id + '.cutting.csv'),
    csv([
      [
        'sample',
        'input_sha256',
        'code',
        'part',
        'final_L',
        'final_W',
        'cut_L',
        'cut_W',
        'T',
        'material_code',
        'material',
        'grain',
        'L_low_band',
        'L_high_band',
        'W_low_band',
        'W_high_band',
        'band_mm',
        'operations',
      ],
      ...rows.map((p) => [
        id,
        inputHash,
        p.code,
        p.name,
        p.finalL,
        p.finalW,
        p.L,
        p.W,
        p.T,
        p.materialId,
        p.material,
        p.grain,
        +p.edges.top,
        +p.edges.bottom,
        +p.edges.left,
        +p.edges.right,
        p.edgeMm,
        p.operations.join(' | '),
      ]),
    ]),
  );
  const measurements = [];
  for (const p of rows)
    for (const [phase, axis, expected, tol] of [
      ['قبل الشريط', 'L', p.L, '±0.3 مقترح'],
      ['قبل الشريط', 'W', p.W, '±0.3 مقترح'],
      ['خامة', 'T', p.T, 'راجع المورد؛±0.2 مؤشر مراجعة فقط'],
      ['بعد الشريط', 'L', p.finalL, '±0.5 مقترح'],
      ['بعد الشريط', 'W', p.finalW, '±0.5 مقترح'],
    ])
      measurements.push([
        id,
        inputHash,
        p.code,
        phase,
        axis,
        expected,
        '',
        '',
        tol,
        'غير معتمد',
        '',
        '',
        '',
        '',
        'غير مقاس',
      ]);
  for (const [point, expected, tol] of ref.measure)
    measurements.push([
      id,
      inputHash,
      'الجسم/التجميع',
      'بعد التجميع',
      point,
      expected,
      '',
      '',
      tol,
      'غير معتمد',
      '',
      '',
      '',
      '',
      'غير مقاس',
    ]);
  fs.writeFileSync(
    path.join(out, id + '.inspection.csv'),
    csv([
      [
        'العينة',
        'بصمة المدخلات',
        'كود القطعة',
        'مرحلة',
        'بند القياس',
        'المتوقع مم',
        'الفعلي مم',
        'الفرق=الفعلي-المتوقع',
        'السماحية المقترحة فقط',
        'اعتماد السماحية',
        'أداة/دقة/رقم معايرة',
        'المسؤول/التاريخ',
        'رقم عدم المطابقة',
        'السبب/الإجراء/إعادة الفحص',
        'الحالة',
      ],
      ...measurements,
    ]),
  );
  const bounds = result.parts.reduce(
    (b, p) => ({
      x: Math.min(b.x, p.x),
      y: Math.min(b.y, p.y),
      z: Math.min(b.z, p.z),
      X: Math.max(b.X, p.x + p.w),
      Y: Math.max(b.Y, p.y + p.h),
      Z: Math.max(b.Z, p.z + p.d),
    }),
    { x: Infinity, y: Infinity, z: Infinity, X: -Infinity, Y: -Infinity, Z: -Infinity },
  );
  const header = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${esc(ref.title)} — Pilot draft</title><style>body{font:15px Arial;line-height:1.7;margin:30px;color:#17202b}h1,h2{color:#173b52}.hold{border:2px solid #a34b24;padding:14px;background:#fff3e8}table{border-collapse:collapse;width:100%;margin:16px 0;font-size:12px}td,th{border:1px solid #999;padding:6px;vertical-align:top}th{background:#e5edf0}pre{white-space:pre-wrap;overflow-wrap:anywhere;direction:ltr;text-align:left;font-size:11px}svg{max-width:100%;height:auto}code{direction:ltr;unicode-bidi:embed}.page{break-before:page}@media print{body{margin:10mm}thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}.hold{background:white}}</style>`;
  const body = `<h1>${esc(ref.title)}</h1><h2>${esc(ref.arabic)}</h2><p class="hold"><b>مسودة استعداد للتجربة — غير معتمدة للقص أو التخريم أو التجميع النهائي.</b> هذه عينة اختبار على منضدة بلا وزرة/أرجل/رخامة؛ ليست تغييرًا لافتراضيات المطبخ. صلاحية الحساب لا تعني تصريح ورشة. جميع القراءات الفعلية فارغة ولم نجرّب تصنيعًا.</p><p>المصدر v1.18.2 / <code>${sourceCommit}</code><br>بصمة مدخلات العينة SHA256: <code>${inputHash}</code></p><h2>المدخلات والحدود</h2>${table(
    ['بند', 'قيمة'],
    [
      ['قالب', ref.template],
      ['الجسم W×H×D', ref.W + ' ×720×560 مم'],
      ['الخامات/السمك', 'جسم وأرفف وصندوق HPL أبيض18؛ واجهات HPL بني18؛ ظهر وقاع MDF أبيض8'],
      ['الإطار', 'الجوانب كاملة، الرأس والقاعدة بينهما؛ رأس كامل؛ لا شرائح تدعيم إضافية'],
      ['الواجهات', 'أوفرلاي؛ خلوص محيط2، بين ضلف2/أدراج3؛ شريط1 مم حسب الجدول'],
      ['الظهر', index === 0 ? 'داخل مجرى اسمي8×8، ارتداد10' : 'خارجي على الجسم بسمك8'],
      [
        'الغلاف الخشبي مع الواجهات والظهر دون المقابض',
        bounds.X - bounds.x + '×' + (bounds.Y - bounds.y) + '×' + (bounds.Z - bounds.z) + ' مم',
      ],
      [
        'الخشب الخام والعروق',
        '2440×1220، تشذيب10 لكل حد، سلاح3 مم. هذه مدخلات خطة مرجعية لا قياس ماكينة.',
      ],
      ['تخريم مُعتمد مسجل في المدخل', 'لا يوجد؛ بنود الإكسسوارات عامة، ومعطيات المورد مطلوبة'],
    ],
  )}<h2>حسابات مرجعية مستقلة</h2>${list(ref.formulas)}<h2>رسم استرشادي من قطع العينة</h2>${assemblyImage(free.panels, [])}${elevation(free.panels, 'front')}${elevation(free.panels, 'side')}<p>الرسوم ليست باترون تخريم أو CNC. تتبع الهوية الأصلية لكل قطعة وفق البيان.</p><h2>الخامات</h2>${table(
    ['الكود', 'الاسم', 'السمك', 'العروق', 'اللوح الاسمي'],
    materials.map((w) => [w.code, w.name, w.T, w.sheetGrain, w.sheetL + '×' + w.sheetW]),
  )}<h2>الإكسسوارات</h2>${table(
    ['الكود', 'البند', 'الكمية', 'الوحدة', 'الطول الممثل/المختار', 'مرجع تركيب معتمد'],
    accessories.map((a) => [
      a.code,
      a.name,
      a.quantity,
      a.unit,
      a.lengthMm ?? 'غير محدد',
      a.reference.mounting?.reference || 'غير متوفر؛ يحتاج مورد',
    ]),
  )}<p>96 مم للمقبض شكل ممثل، وليس إثبات تباعد ثقوب. طول مجرى500 مم ممثل للصندوق؛ ليس رقم منتج تجاري معتمد.</p><h2 class="page">بيان القطعيات — صف واحد لكل قطعة</h2><p>الأبعاد النهائية تشمل الشريط المختار؛ الخام قبله. لا تخصم الشريط مرة أخرى، ولا تضف سلاح3 مم إلىمقاس قطعة. ترتيبL/W ليس اختيارًا آليًا لأطول ضلع. الحوافL−/L+/W−/W+ تقابل مفاتيح البرنامج top/bottom/left/right.</p>${table(
    ['الكود/القطعة', 'نهائي L×W×T', 'خام L×W×T', 'الخامة', 'العروق', 'حواف الشريط'],
    rows.map((p) => [
      p.code + ' / ' + p.name,
      p.finalL + '×' + p.finalW + '×' + p.T,
      p.L + '×' + p.W + '×' + p.T,
      p.materialId,
      p.grain,
      [
        p.edges.top ? 'L−' : '',
        p.edges.bottom ? 'L+' : '',
        p.edges.left ? 'W−' : '',
        p.edges.right ? 'W+' : '',
      ]
        .filter(Boolean)
        .join('، ') || 'لا',
    ]),
  )}<p>خريطة المصدر مجمدة كما حسبها الإصدار؛ بعض حواف خلف الإطار ما زالت معلّمة مع الظهر الخارجي. لا تحذف شريطًا من الورقة في الورشة دون إعادة إصدار المقاسات وبصمة العينة بعد موافقة.</p><h2>عمليات مطلوبة ومسار التجميع والقياس</h2>${list(ref.operations)}<h2>تعليمات كل قطعة من المحرك</h2>${table(
    ['الكود', 'العمليات'],
    rows.map((p) => [p.code, p.operations.join('؛ ')]),
  )}<h2>Preflight — نتيجة العينة</h2><p>أخطاء حسابية مكتشفة:0؛ تحقق الأبعاد المستقلة والعدد والخامة والمقارنة بين المحرك والمصمم الموحد وقراءةJSON: ناجح. حالة الإطلاق للورشة: <b>انتظار الاعتماد/بيانات المورد والماكينة</b>. ليس في البرنامج حتى الآن زر إلزامي جديد يفرض نموذج الموافقات هذا.</p>${'<p class="hold">' + esc(report.workflowBlocker) + '</p>'}${list(report.warnings.map((w) => w.code + ' — ' + w.message))}${list(report.pilotHoldPoints)}<h2 class="page">نموذج القياس قبل وبعد التجميع</h2><p>هذا جدول القياسات التجميعية. ملفinspection.csv المرافق يشمل قياسات الخام والنهائي لكل قطعة. ارصد قياساتL/W قبل الشريط وبعده على كود القطعة نفسه؛Δ=الفعلي−المتوقع. للسماحيات المقترحة خانة اعتماد مستقلة، ولا يجوز تحويلها إلىقرار قبول تلقائي.</p>${table(
    [
      'بند',
      'المتوقع مم',
      'مقترح للمراجعة فقط',
      'الفعلي1',
      'الفعلي2',
      'Δ/فرق الأقطار',
      'السبب/الإجراء',
      'المفتش/التاريخ',
    ],
    ref.measure.map((m) => [...m, '', '', '', '', '']),
  )}<h2>بيانات يجب استكمالها</h2>${table(
    ['بند', 'المطلوب تسجيله'],
    [
      [
        'الخامات والشريط',
        'شركة/منتج/دفعة/سمك فعلي عدة نقاط/اتجاه عروق/سمك الشريط الفعلي بعد اللصق',
      ],
      [
        'الماكينة',
        'نوع ورقم المنشار/القاطع/الفريزة، سلاح فعلي، مقاسات تشذيب، ضبط الزاوية، مرجع التشغيل وترتيبه',
      ],
      ['الوصلات', 'نوع وربط كل اتصال جسم/رف/ظهر/قاع أو واجهة ثابتة، المقاس والعدد ومخطط التخريم'],
      ['المورد', 'رقم موديل المفصلة/المقبض/المجرى ونشرة القياسات والخلوصات وثقوب التثبيت'],
      ['القياس', 'اسم الأداة ودقتها وآخر تحقق، درجة حرارة/ظروف إن لزم، مسؤول التنفيذ والفحص'],
      [
        'الاعتماد',
        'موافقة المدخلات، اختيار السماحيات، إغلاق التحذيرات بمراجع، ثم توقيع إطلاق تجريبي',
      ],
    ],
  )}<h2>قرار العينة</h2><p>المدخلات معتمدة؟ ____ الخامات/المورد؟ ____ الماكينة/الوصلات؟ ____ السماحيات؟ ____<br>قرار: □ انتظار بيانات □ إعادة إعداد/إصدار □ سماح بتجربة محدودة معتمدة<br>الاسم/التاريخ/المرجع: ______________________</p><h2 class="page">المدخل الكامل المستقل</h2><p>نسخة نصية كاملة من ملف الوحدة؛ يمكن حفظ الملف المرافق${esc(id)}.unit.json واستيراده فيv1.18.2. المعاينة لا تمنح تصريح تصنيع.</p><pre>${esc(JSON.stringify(envelope, null, 2))}</pre></html>`;
  fs.writeFileSync(path.join(out, id + '.html'), header + body);
  summary.push({
    id,
    title: ref.title,
    arabic: ref.arabic,
    inputSHA256: inputHash,
    parts: rows.length,
    materials: materials.length,
    sheetsFound: layouts.length,
    softwareChecks: 'PASS',
    pilotRelease: 'NOT_RELEASED',
    files: [
      id + '.html',
      id + '.unit.json',
      id + '.reference.json',
      id + '.cutting.csv',
      id + '.inspection.csv',
    ],
  });
}
fs.writeFileSync(
  path.join(out, 'samples-manifest.json'),
  JSON.stringify(
    {
      status: 'DRAFT_FOR_OWNER_REVIEW',
      sourceCommit,
      htmlSHA256: sha(fs.readFileSync(path.join(root, 'furniture_design_studio_v1_18_2.html'))),
      samples: summary,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify(
    summary.map((s) => ({
      id: s.id,
      parts: s.parts,
      sheets: s.sheetsFound,
      software: s.softwareChecks,
      pilot: s.pilotRelease,
    })),
    null,
    2,
  ),
);
