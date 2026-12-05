import { hasFrameAssembly } from '../domain/frame-assembly.js';
import { hasFactoryFeatures } from '../domain/factory-features.js';
import { hasNestingFeatures } from '../domain/nesting-features.js';
import { addInstallationPiece } from '../application/installation-pieces.js';
import { createUnitPicker } from './unit-picker.js';
import { mountKitchenControls, readKitchen } from './kitchen-controls.js';
import { kitchenKind, kitchenElevation, validateBlind } from '../domain/kitchen.js';
import { mountFittingControls } from './fitting-controls.js';
import { withFitting } from '../domain/fittings.js';
import { resolveFreeLayout } from '../engine/free-layout.js';
import { collectWorkspaceCuts, validateWorkspaceDocument } from '../engine/workspace.js';
import { applianceTypes, roomItems, roomBackupVersion } from '../domain/room-appliances.js';
import { newRoom, validateRoom, validateProjectRooms } from '../domain/room.js';
import {
  createProjectRoom,
  addRoomUnit,
  setRoomPose,
  resizeRoomUnit,
  roomUnits,
  addRoomAppliance,
  updateRoomAppliance,
  removeRoomItem,
} from '../application/room-workspace.js';
import {
  roomUnitGeometry,
  roomBounds,
  alignRoomUnit,
  roomIssues,
  roomNudge,
  nearestRoomWall,
  roomWallDistances,
  snapRoomPose,
} from '../engine/room-geometry.js';
import { workspaceDimensions } from '../engine/workspace.js';
import { projectSerial } from '../application/codes.js';
import { createRoomRenderer } from '../rendering/room-renderer.js';
import { escapeHtml as esc } from '../rendering/html.js';
import { finishes } from '../domain/appearance.js';
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
  number = (v) => Number(v.toFixed(2));
export function mountRoomWorkspace({
  element: $,
  readProjects,
  writeProjects,
  sources,
  prepare,
  show,
  editUnit,
  onFactory,
  repository,
  download,
  example,
  catalog,
}) {
  const section = document.createElement('section');
  section.id = 'rooms';
  section.className = 'screen';
  section.hidden = true;
  section.innerHTML = `<div class="nav"><button id="roomHome">⌂ الرئيسية</button><h2>تصميم المساحة والمطبخ</h2><span class="grow"></span><button id="roomUndo">تراجع ↶</button><button id="roomRedo">إعادة ↷</button><button id="roomExport">تصدير المشروع JSON</button><button id="roomManufacture" class="primary">تصنيع وحدات المساحة</button></div>
 <div class="room-bar card"><label>المشروع<select id="roomProject"></select></label><button id="roomNewProject">＋ مشروع</button><label>المساحة<select id="roomChoice"></select></label><button id="roomNew">＋ مساحة</button><button id="roomExample">مثال مطبخ للتجربة</button><button id="roomDelete">حذف المساحة</button><span id="roomSaveState" role="status">التغييرات المعتمدة تُحفظ تلقائيًا داخل المشروع</span></div>
 <p id="roomError" role="alert" class="error" hidden></p><div id="roomEmpty" class="card">اختر مشروعًا وأنشئ مساحة للبدء، أو استورد نسخة مشروع من قسم المشاريع.</div>
 <div id="roomWorkspace" class="room-grid" hidden>
 <aside class="room-sidebar"><details class="card" open><summary>الغرفة والحوائط</summary><label>اسم المساحة<input id="roomName" maxlength="160"></label><div class="two"><label>العرض X مم<input id="roomWidth" type="number" min="500"></label><label>العمق Z مم<input id="roomDepth" type="number" min="500"></label><label>ارتفاع الحائط مم<input id="roomHeight" type="number" min="500"></label><label>سمك الحائط مم<input id="roomWallThickness" type="number" min="20"></label></div><label>الأرضية<select id="roomFloor"></select></label><label>لون الحوائط<input id="roomWallColor" type="color"></label><button id="roomApplyDimensions">اعتماد إعدادات المساحة</button><p>الأبعاد صافية من الداخل. الأرضية صفر؛ X يمينًا وZ للداخل. تغيير الغرفة لا يصغّر الوحدات تلقائيًا.</p></details>
 <details class="card" open><summary>إضافة وحدة من المكتبة</summary><input id="roomLibrarySearch" placeholder="ابحث باسم الوحدة"><select id="roomSource" aria-label="الوحدات المتاحة"></select><label>ارتفاع الإضافة عن الأرض مم<input id="roomAddElevation" type="number" value="0" min="0"></label><button id="roomAdd" class="primary">＋ إضافة نسخة مستقلة للمساحة</button><p>المكتبة الأصلية لا تتغير. كل إضافة لها كود وحدة مشروع مستقل.</p></details>
 <details class="card" id="roomAppliances"><summary>إضافة جهاز</summary><label>نوع الجهاز<select id="roomApplianceType"></select></label><label>الاسم<input id="roomApplianceName" maxlength="160"></label><div class="two"><label>العرض مم<input id="roomApplianceW" type="number" min="100" max="10000"></label><label>الارتفاع مم<input id="roomApplianceH" type="number" min="100" max="10000"></label><label>العمق مم<input id="roomApplianceD" type="number" min="100" max="10000"></label></div><label>اللون<input id="roomApplianceColor" type="color" value="#d9dfe3"></label><button id="roomApplianceAdd" class="primary">＋ إضافة الجهاز</button><p>مقاسات افتراضية للتجربة؛ أدخل أبعاد جهازك الفعلية. الجهاز لا يدخل قطعيات الخشب، وخلوص التهوية والتركيب يُراجع من المورد.</p></details>
 <details class="card"><summary>الأبواب والشبابيك</summary><select id="roomOpeningChoice"><option value="">فتحة جديدة</option></select><label>الحائط<select id="roomOpeningWall"><option value="north">الخلفي Z+</option><option value="south">الأمامي Z−</option><option value="west">الأيسر X−</option><option value="east">الأيمن X+</option></select></label><label>النوع<select id="roomOpeningType"><option value="door">باب</option><option value="window">شباك</option></select></label><div class="two"><label>المسافة من بداية الحائط مم<input id="roomOpeningStart" type="number" value="300"></label><label>عرض الفتحة مم<input id="roomOpeningWidth" type="number" value="900"></label><label>ارتفاع الفتحة مم<input id="roomOpeningHeight" type="number" value="2100"></label><label>منسوب أسفل الفتحة مم<input id="roomOpeningSill" type="number" value="0"></label></div><p>المسافة على الحائط الخلفي/الأمامي من X=0، وعلى الأيسر/الأيمن من Z=0. الفتحة صافية؛ لا نضيف تفاصيل تركيب معمارية.</p><button id="roomOpeningApply">اعتماد الفتحة</button><button id="roomOpeningDelete">حذف الفتحة</button></details>
 </aside>
 <div class="room-stage"><div class="room-toolbar card"><button id="roomViewUndo" title="تراجع">تراجع ↶</button><button id="roomViewRedo" title="إعادة">إعادة ↷</button><button id="roomPerspective">منظور ثلاثي</button><button id="roomTop">مسقط علوي</button><button id="roomFit">احتواء المشهد</button><button id="roomFocus">تكبير العرض ⛶</button><label><input id="roomDragMode" type="checkbox"> سحب الوحدات</label><label><input id="roomMagnet" type="checkbox" checked> 🧲 التقاط</label><label>مدى الالتقاط مم<input id="roomMagnetRange" type="number" min="1" max="200" value="30"></label><span id="roomMagnetStatus" role="status"></span><label><input id="roomSnap" type="checkbox" checked> Snap</label><input id="roomSnapStep" type="number" min="1" max="1000" value="50" aria-label="خطوة Snap مم"><span>مم</span></div><div id="roomFrontControls" class="room-toolbar card" hidden><b>عرض الوحدة المحددة</b><button id="roomDoors" aria-pressed="false">فتح الضلف</button><button id="roomDrawers" aria-pressed="false">سحب الأدراج</button><button id="roomFaces" aria-pressed="false">إخفاء الواجهات</button><span>عرض فقط؛ لا يغير التصنيع أو فحص الوضع المغلق.</span></div><div class="room-canvas-wrap"><canvas tabindex="0" id="roomCanvas" aria-label="عرض الغرفة ثلاثي الأبعاد"></canvas><div id="roomCanvasCaption">اسحب لتدوير الكاميرا · Shift + سحب لتحريك المنظور · عجلة الماوس للتقريب · انقر وحدة لتحديدها</div></div><div class="card room-visibility"><b>إظهار الحوائط</b>${[
   ['north', 'الخلفي'],
   ['south', 'الأمامي'],
   ['west', 'الأيسر'],
   ['east', 'الأيمن'],
 ]
   .map(
     ([k, n]) =>
       `<label><input type="checkbox" data-room-wall="${k}" ${k !== 'south' ? 'checked' : ''}>${n}</label>`,
   )
   .join(
     '',
   )}<span>إخفاء الحائط للعرض فقط؛ يظل ضمن فحص التداخل.</span></div><div class="card"><h3>مراجعة توزيع الوحدات</h3><div id="roomIssues"></div></div></div>
 <aside class="room-sidebar"><details class="card" open><summary>العنصر المحدد</summary><select id="roomInstance" aria-label="اختيار وحدة موضوعة"></select><p id="roomUnitInfo"></p><p id="roomActualBounds"></p><p>تحديد ثم <bdi>Delete</bdi> للحذف · <bdi>Ctrl + ← / →</bdi> للحركة بمحاذاة أقرب حائط. خطوة Snap عند تفعيله، و1 مم عند إلغائه. اليمين والشمال وأنت تواجه الحائط من داخل الغرفة.</p><div class="two"><label>X مم<input id="roomX" type="number" step=".1"></label><label>Z مم<input id="roomZ" type="number" step=".1"></label><label>منسوب أسفل الوحدة مم<input id="roomY" type="number" step=".1"></label><label>الدوران درجة<input id="roomRotation" type="number" step="1"></label></div><div class="row"><button id="roomPoseApply">اعتماد الموضع</button><button id="roomRotate90">دوران90°</button></div><details><summary id="roomSizeTitle">تغيير مقاس نسخة الوحدة</summary><div class="two"><label>عرض الجسم W مم<input id="roomUnitW" type="number"></label><label>ارتفاع الجسم H مم<input id="roomUnitH" type="number"></label><label>عمق الجسم D مم<input id="roomUnitD" type="number"></label></div><button id="roomResize">معاينة المقاسات الجديدة</button><p id="roomSizeHint">تُعاد الحسابات بالمحرك الأصلي؛ لا تكبير بصري بديلًا عن التصنيع.</p></details><label id="roomDeviceColorLabel" hidden>لون الجهاز<input id="roomDeviceColor" type="color"></label><button id="roomEditUnit">فتح الوحدة في المصمم التفصيلي</button><div class="row"><button id="roomDuplicate">تكرار الوحدة</button><button id="roomRemove">حذف النسخة</button></div></details>
 <details class="card" open><summary>المحاذاة والخلوصات</summary><button id="roomAttach">إسناد لأقرب حائط</button><button id="roomDetach">فك الالتقاط للتحريك الحر</button><label><input id="roomWallRotate" type="checkbox"> توجيه ظهر الوحدة للحائط عند الإسناد</label><p id="roomWallDistance"></p><p>المغناطيس مستقل عن شبكة Snap. Alt أثناء السحب يلغي الالتقاط مؤقتًا. بعد الإسناد يظل السحب بمحاذاة الحائط؛ ألغِ الالتقاط لسحب الوحدة بعيدًا. Ctrl+C ثم Ctrl+V لتكرار مستقل.</p><label>إلى<select id="roomAlignTarget"><option value="">حدود الغرفة</option></select></label><label>الخلوص مم<input id="roomAlignGap" type="number" value="0" min="0"></label><div class="two">${[
   ['west', 'يسار'],
   ['east', 'يمين'],
   ['north', 'خلف'],
   ['south', 'أمام'],
 ]
   .map(([k, n]) => `<button data-room-align="${k}">${n}</button>`)
   .join(
     '',
   )}</div><p>المحاذاة تراعي الظهر والمقابض الفعلية. الإحداثيات الدقيقة لا تُجبر على شبكة Snap.</p></details>
 <details class="card" open><summary>مكونات المساحة</summary><div id="roomUnitList"></div><p id="roomStats"></p></details></aside></div>
 <dialog id="roomResizeDialog"><h2 id="roomResizeTitle">مراجعة تعديل نسخة الوحدة</h2><p id="roomResizeText"></p><p id="roomResizeHint">التعديل يخص هذه الوحدة داخل المشروع. المكتبة وأوامر التصنيع السابقة تحتفظ ببياناتها.</p><button id="roomResizeConfirm" class="primary">اعتماد</button><button id="roomResizeCancel">إلغاء</button></dialog>`;
  $('home').parentNode.append(section);
  // One ordered settings column, with independent scrolling and a persistent drawing area.
  const sidebars = section.querySelectorAll('.room-sidebar'),
    sidebar = sidebars[0],
    stage = section.querySelector('.room-stage');
  sidebar.id = 'roomSettings';
  sidebar.setAttribute('aria-label', 'إعدادات المساحة');
  sidebar.append(...sidebars[1].children);
  sidebars[1].remove();
  stage.querySelector('.room-toolbar').append(section.querySelector('.room-visibility'));
  stage.querySelector('.room-visibility').className = 'room-visibility';
  const review = document.createElement('details');
  review.className = 'card';
  review.open = true;
  review.innerHTML = '<summary>مراجعة توزيع الوحدات والأجهزة</summary>';
  const issueCard = $('roomIssues').parentElement;
  review.append($('roomIssues'));
  issueCard.remove();
  sidebar.append(review);
  const installation = document.createElement('details');
  installation.className = 'card';
  installation.id = 'roomInstallation';
  installation.innerHTML =
    '<summary>قطع التركيب والحشوات</summary><label>النوع<select id="installType"><option value="filler">حشوة</option><option value="endPanel">لوح نهاية</option><option value="sharedPlinth">وزرة أمامية مشتركة</option></select></label><label>الاسم<input id="installName" value="قطعة تركيب" maxlength="120"></label><label>الخامة<select id="installWood"></select></label><div class="two"><label>العرض X مم<input id="installW" type="number" min="1" value="60"></label><label>الارتفاع Y مم<input id="installH" type="number" min="1" value="720"></label><label>العمق Z مم<input id="installD" type="number" min="1" value="18"></label><label>سمك الشريط مم<input id="installE" type="number" min="0" max="3" value="1"></label><label>X في المساحة مم<input id="installX" type="number" value="0"></label><label>Y من الأرض مم<input id="installY" type="number" value="0"></label><label>Z في المساحة مم<input id="installZ" type="number" value="0"></label><label>الدوران درجة<input id="installRotation" type="number" value="0"></label></div><label>استبدال الوزرات الأمامية لهذه الوحدات فقط<select id="installReplace" multiple size="4"></select></label><p>قطعة خشب فعلية تدخل القطعيات. استبدال الوزرات يحذف أجزاءها الأمامية من نسخ المشروع بعد تأكيدك، مع بقاء المكتبة والأوامر القديمة.</p><button id="installAdd">معاينة وإضافة قطعة التركيب</button>';
  $('roomAppliances').before(installation);
  $('installType').onchange = $('installWood').onchange = () => {
    const w = catalog?.().woods.find((w) => w.code === $('installWood').value);
    if (w) {
      if ($('installType').value === 'endPanel') {
        $('installW').value = w.T;
        $('installD').value = 560;
      } else $('installD').value = w.T;
    }
  };
  $('installAdd').onclick = () =>
    safe(() => {
      if (!room()) throw Error('أنشئ مساحة أولًا.');
      const type = $('installType').value,
        wood = catalog().woods.find((w) => w.code === $('installWood').value),
        replaceUnits = [...$('installReplace').selectedOptions].map((o) => o.value);
      const data = {
        type,
        name: $('installName').value,
        W: Number($('installW').value),
        H: Number($('installH').value),
        D: Number($('installD').value),
        wood,
        edgeMm: Number($('installE').value),
        pose: {
          x: Number($('installX').value),
          y: Number($('installY').value),
          z: Number($('installZ').value),
          rotation: Number($('installRotation').value),
        },
        replaceUnits,
      };
      const identity = ids(),
        next = addInstallationPiece(project, roomId, data, identity);
      if (
        !confirm(
          'إضافة ' +
            data.name +
            ' ' +
            data.W +
            ' × ' +
            data.H +
            ' × ' +
            data.D +
            ' مم. عدد الوحدات المستبدلة وزراتها: ' +
            replaceUnits.length +
            '؟',
        )
      )
        return;
      selected = identity.instance;
      commit(next);
    });
  function fitWorkspace() {
    if (section.hidden) return;
    const top = Math.max(0, $('roomWorkspace').getBoundingClientRect().top);
    section.style.setProperty('--room-height', Math.max(340, window.innerHeight - top - 14) + 'px');
    renderer?.schedule();
  }
  window.addEventListener('resize', fitWorkspace);
  $('roomApplianceType').replaceChildren(...applianceTypes.map((t) => new Option(t.name, t.id)));
  $('roomFloor').replaceChildren(...finishes.map((f) => new Option(f.name, f.id)));
  let project = null,
    roomId = null,
    selected = null,
    renderer = null,
    past = [],
    future = [],
    pending = null,
    sourceItems = [],
    drag = null,
    revision = 0,
    clipboard = null;
  const views = new Map();
  const safe = (fn) => {
    try {
      $('roomError').hidden = true;
      return fn();
    } catch (e) {
      $('roomError').textContent = e.message;
      $('roomError').hidden = false;
      return null;
    }
  };
  const room = () => project?.rooms?.find((r) => r.id === roomId),
    pose = () => room() && roomItems(room()).find((i) => i.id === selected),
    appliance = () => room()?.appliances?.find((a) => a.id === selected),
    label = (i) =>
      i.unitId
        ? (() => {
            const u = project.units.find((u) => u.id === i.unitId);
            return u.code + ' · ' + u.name;
          })()
        : 'جهاز · ' + i.name,
    unit = () => project?.units.find((u) => u.id === pose()?.unitId);
  const ids = () => ({
    unit: uid('unit'),
    instance: uid('placed'),
    date: new Date().toISOString(),
  });
  function persist(next) {
    validateProjectRooms(next);
    const all = readProjects(),
      at = all.findIndex((p) => p.id === next.id);
    if (at < 0) throw Error('المشروع حُذف أو لم يعد موجودًا.');
    const current = { units: all[at].units, rooms: all[at].rooms },
      expected = { units: project.units, rooms: project.rooms };
    if (JSON.stringify(current) !== JSON.stringify(expected))
      throw Error('المشروع اتعدل خارج المساحة. افتح المساحة مجددًا قبل اعتماد التعديل.');
    next.orders = structuredClone(all[at].orders || []);
    all[at] = next;
    writeProjects(all);
    $('roomSaveState').textContent = '✓ محفوظ داخل ' + next.name;
  }
  function commit(next, { remember = true } = {}) {
    persist(next);
    if (remember) {
      past.push(structuredClone(project));
      if (past.length > 40) past.shift();
      future = [];
    }
    project = next;
    revision++;
    render();
  }
  function updateRoom(change) {
    const next = structuredClone(project),
      r = next.rooms.find((r) => r.id === roomId);
    change(r);
    validateRoom(r, next.units);
    commit(next);
  }
  function hiddenWalls() {
    return new Set(
      [...section.querySelectorAll('[data-room-wall]')]
        .filter((e) => !e.checked)
        .map((e) => e.dataset.roomWall),
    );
  }
  const collisionEntries = () =>
    renderer
      .entries()
      .map((e) => ({ ...e, parts: e.appliance ? e.parts : e.visual.filter((p) => !p.hardware) }));
  function applianceDefaults() {
    const t = applianceTypes.find((t) => t.id === $('roomApplianceType').value);
    $('roomApplianceName').value = t.name;
    for (const k of ['W', 'H', 'D']) $('roomAppliance' + k).value = t[k];
  }
  $('roomApplianceType').onchange = applianceDefaults;
  applianceDefaults();
  $('roomApplianceAdd').onclick = () =>
    safe(() => {
      if (!room()) throw Error('أنشئ مساحة أولًا.');
      const a = {
        id: uid('device'),
        type: $('roomApplianceType').value,
        name: $('roomApplianceName').value.trim(),
        color: $('roomApplianceColor').value,
        ...Object.fromEntries(
          ['W', 'H', 'D'].map((k) => [k, Number($('roomAppliance' + k).value)]),
        ),
        x: Math.max(
          20,
          ...renderer
            .entries()
            .filter((e) => Math.abs(e.pose.y) < 1)
            .map((e) => e.bounds.maxX + 20),
        ),
        y: 0,
        z: 0,
        rotation: 0,
      };
      a.z = room().depth - a.D;
      const next = addRoomAppliance(project, roomId, a);
      selected = a.id;
      commit(next);
    });
  $('roomDeviceColor').onchange = () =>
    safe(() => {
      if (appliance())
        commit(
          updateRoomAppliance(project, roomId, selected, { color: $('roomDeviceColor').value }),
        );
    });
  for (const [id, key] of [
    ['roomDoors', 'doorsOpen'],
    ['roomDrawers', 'drawersOpen'],
    ['roomFaces', 'hideFaces'],
  ])
    $(id).onclick = () =>
      safe(() => {
        if (!unit()) return;
        views.set(selected, { ...views.get(selected), [key]: !views.get(selected)?.[key] });
        render();
      });
  function choose(id) {
    selected = id;
    render();
  }
  function refreshSources() {
    const search = $('roomLibrarySearch').value.toLocaleLowerCase(),
      before = $('roomSource').value;
    sourceItems = sources();
    $('roomSource').replaceChildren(
      ...sourceItems
        .filter((s) => s.name.toLocaleLowerCase().includes(search))
        .map((s) => new Option(s.name, s.id)),
    );
    if ([...$('roomSource').options].some((o) => o.value === before))
      $('roomSource').value = before;
  }
  function render() {
    const r = room();
    $('roomEmpty').hidden = !!r;
    $('roomWorkspace').hidden = !r;
    $('roomUndo').disabled = !past.length;
    $('roomRedo').disabled = !future.length;
    $('roomViewUndo').disabled = !past.length;
    $('roomViewRedo').disabled = !future.length;
    $('roomChoice').replaceChildren(...(project?.rooms ?? []).map((r) => new Option(r.name, r.id)));
    $('roomChoice').value = roomId ?? '';
    if (!r) return;
    const woods = catalog?.().woods || [],
      oldWood = $('installWood').value;
    $('installWood').replaceChildren(
      ...woods
        .filter((w) => w.active !== false)
        .map((w) => new Option(w.name + ' · ' + w.T + ' مم', w.code)),
    );
    if (woods.some((w) => w.code === oldWood)) $('installWood').value = oldWood;
    $('installReplace').replaceChildren(
      ...r.instances.map((i) => {
        const u = project.units.find((u) => u.id === i.unitId);
        return new Option(u.code + ' · ' + u.name, u.id);
      }),
    );
    requestAnimationFrame(fitWorkspace);
    for (const [id, key] of [
      ['roomName', 'name'],
      ['roomWidth', 'width'],
      ['roomDepth', 'depth'],
      ['roomHeight', 'height'],
      ['roomWallThickness', 'wallThickness'],
      ['roomFloor', 'floorFinish'],
      ['roomWallColor', 'wallColor'],
    ])
      $(id).value = r[key];
    $('roomSnap').checked = r.snap.enabled;
    $('roomSnapStep').value = r.snap.step;
    $('roomInstance').replaceChildren(
      new Option('اختر وحدة', ''),
      ...roomItems(r).map((i) => new Option(label(i), i.id)),
    );
    if (!roomItems(r).some((i) => i.id === selected)) selected = null;
    $('roomInstance').value = selected ?? '';
    $('roomAttach').disabled = !pose();
    const i = pose(),
      u = unit(),
      a = appliance();
    for (const key of ['x', 'y', 'z', 'rotation'])
      $('room' + key[0].toUpperCase() + key.slice(1)).value = i ? number(i[key]) : '';
    for (const k of ['W', 'H', 'D'])
      $('roomUnit' + k).value = a ? a[k] : u ? workspaceDimensions(u.data)[k] : '';
    $('roomUnitInfo').textContent = u
      ? u.code + ' · ' + u.name + ' · مراجعة ' + (u.revision || 1)
      : a
        ? 'جهاز · ' + a.name + ' · خارج قطعيات الخشب'
        : 'حدد وحدة أو جهازًا من المشهد أو القائمة.';
    $('roomSizeTitle').textContent = a ? 'تعديل مقاسات الجهاز' : 'تغيير مقاس نسخة الوحدة';
    $('roomSizeHint').textContent = a
      ? 'المقاسات تشمل الشكل بالكامل؛ تفاصيل رمزية دون مواصفات تركيب أو تهوية.'
      : 'تُعاد الحسابات بالمحرك الأصلي؛ لا تكبير بصري بديلًا عن التصنيع.';
    $('roomDeviceColorLabel').hidden = !a;
    if (a) $('roomDeviceColor').value = a.color;
    $('roomEditUnit').hidden = !!a;
    $('roomFrontControls').hidden = !u;
    const view = views.get(selected) || {};
    for (const [id, key, off, on] of [
      ['roomDoors', 'doorsOpen', 'فتح الضلف', 'قفل الضلف'],
      ['roomDrawers', 'drawersOpen', 'سحب الأدراج', 'إغلاق الأدراج'],
      ['roomFaces', 'hideFaces', 'إخفاء الواجهات', 'إظهار الواجهات'],
    ]) {
      $(id).textContent = view[key] ? on : off;
      $(id).setAttribute('aria-pressed', String(!!view[key]));
    }
    for (const id of [
      'roomPoseApply',
      'roomRotate90',
      'roomResize',
      'roomEditUnit',
      'roomDuplicate',
      'roomRemove',
    ])
      $(id).disabled = !i;
    const oldTarget = $('roomAlignTarget').value;
    $('roomAlignTarget').replaceChildren(
      new Option('حدود الغرفة', ''),
      ...roomItems(r)
        .filter((i) => i.id !== selected)
        .map((i) => new Option(label(i), i.id)),
    );
    $('roomAlignTarget').value = oldTarget;
    $('roomUnitList').innerHTML =
      roomItems(r)
        .map((i) => {
          return (
            '<button class="room-unit ' +
            (i.id === selected ? 'active' : '') +
            '" data-room-unit="' +
            esc(i.id) +
            '"><b>' +
            esc(i.unitId ? project.units.find((u) => u.id === i.unitId).code : 'جهاز') +
            '</b> ' +
            esc(i.unitId ? project.units.find((u) => u.id === i.unitId).name : i.name) +
            '<small>X ' +
            number(i.x) +
            ' · Z ' +
            number(i.z) +
            ' · ' +
            number(i.rotation) +
            '°</small></button>'
          );
        })
        .join('') || '<p>أضف أول وحدة من المكتبة.</p>';
    section
      .querySelectorAll('[data-room-unit]')
      .forEach((b) => (b.onclick = () => choose(b.dataset.roomUnit)));
    const choice = $('roomOpeningChoice').value;
    $('roomOpeningChoice').replaceChildren(
      new Option('فتحة جديدة', ''),
      ...r.openings.map(
        (o) =>
          new Option((o.type === 'door' ? 'باب' : 'شباك') + ' · ' + o.wall + ' · ' + o.start, o.id),
      ),
    );
    $('roomOpeningChoice').value = choice;
    renderer ??= createRoomRenderer($('roomCanvas'));
    renderer.setScene(project, r, selected, hiddenWalls(), views);
    const selectedEntry = renderer.entries().find((e) => e.pose.id === selected);
    $('roomWallDistance').textContent = selectedEntry
      ? 'المسافات الفعلية مم: ' +
        Object.entries(roomWallDistances(r, selectedEntry))
          .map(
            ([k, v]) =>
              ({ north: 'خلف', south: 'أمام', west: 'يسار', east: 'يمين' })[k] + ' ' + number(v),
          )
          .join(' · ')
      : '';
    const chosen = renderer.entries().find((e) => e.pose.id === selected);
    const faces =
      chosen?.parts.filter((p) => p.meta?.role === 'face' || p.layoutKind === 'face') || [];
    $('roomDoors').disabled = !faces.some((p) => p.meta?.drawer === undefined);
    $('roomDrawers').disabled = !faces.some((p) => p.meta?.drawer !== undefined);
    $('roomFaces').disabled = !faces.length;
    $('roomActualBounds').textContent = chosen
      ? 'الامتداد الفعلي X × Y × Z بعد الدوران، مع الوزرة والإكسسوارات الخارجية: ' +
        [
          chosen.bounds.maxX - chosen.bounds.minX,
          chosen.bounds.maxY - chosen.bounds.minY,
          chosen.bounds.maxZ - chosen.bounds.minZ,
        ]
          .map(number)
          .join(' × ') +
        (a
          ? ' مم. الجهاز مستقل عن قطعيات الخشب.'
          : ' مم. مقاسات الجسم بالأسفل هي مقاسات مستند التصميم.')
      : '';
    const entries = renderer
        .entries()
        .map((e) => ({ ...e, parts: e.appliance ? e.parts : e.visual.filter((p) => !p.hardware) })),
      issues = roomIssues(r, entries);
    renderer.highlight(issues);
    fittingPanel.sync();
    $('roomIssues').innerHTML = issues.length
      ? issues
          .map(
            (o) =>
              '<button class="room-issue" data-room-issue="' +
              esc(o.ids[0]) +
              '">' +
              esc(o.message) +
              '</button>',
          )
          .join('')
      : '<p class="good">✓ لا توجد تداخلات خشب أو حوائط مكتشفة في الوضع الحالي.</p>';
    section
      .querySelectorAll('[data-room-issue]')
      .forEach((b) => (b.onclick = () => choose(b.dataset.roomIssue)));
    $('roomStats').textContent =
      r.instances.length +
      ' وحدات خشب · ' +
      (r.appliances?.length || 0) +
      ' أجهزة · ' +
      Math.round(renderer.stats().triangles).toLocaleString() +
      ' مثلث عرض. تحريك الوحدة لا يغير قطعياتها.';
  }
  function enter(pid = null, rid = null) {
    safe(() => {
      const all = readProjects();
      let memory = null;
      try {
        memory = repository.readJson('furnitureStudioRoomSelectionV1');
      } catch (e) {
        $('roomSaveState').textContent = e.message;
      }
      const before = project?.id,
        previous = JSON.stringify(project);
      project = all.find((p) => p.id === (pid || project?.id || memory?.pid)) || all[0] || null;
      if (before !== project?.id) views.clear();
      $('roomProject').replaceChildren(
        new Option('اختر مشروعًا', ''),
        ...all.map((p) => new Option(p.code + ' · ' + p.name, p.id)),
      );
      $('roomProject').value = project?.id ?? '';
      if (project) validateProjectRooms(project);
      roomId =
        project?.rooms?.find((r) => r.id === (rid || roomId || memory?.rid))?.id ||
        project?.rooms?.[0]?.id ||
        null;
      if (before !== project?.id || previous !== JSON.stringify(project)) {
        past = [];
        future = [];
        selected = null;
      }
      refreshSources();
      render();
      if (room()) {
        renderer.fit();
        repository.writeJson('furnitureStudioRoomSelectionV1', { pid: project.id, rid: roomId });
      }
    });
  }
  const picker = createUnitPicker('roomUnitPicker', sources),
    browse = document.createElement('button');
  browse.id = 'roomBrowseUnits';
  browse.className = 'primary';
  browse.textContent = '＋ إضافة وحدة بالصور';
  const libraryPanel = $('roomSource').closest('details');
  libraryPanel.append(browse);
  for (const e of [
    $('roomSource'),
    $('roomLibrarySearch'),
    $('roomAdd'),
    $('roomAddElevation').parentElement,
  ])
    e.hidden = true;
  browse.onclick = () =>
    safe(() => {
      if (!room()) throw Error('أنشئ مساحة أولًا.');
      picker.open((source, data) => addChosen(source, data));
    });
  mountKitchenControls(libraryPanel, repository);
  const fittingPanel = mountFittingControls($('roomInstance').closest('details'), {
    read: () => unit()?.data,
    parts: () => renderer?.entries().find((e) => e.pose.id === selected)?.parts || [],
    commit: (patch) =>
      safe(() => {
        const next = structuredClone(project),
          u = next.units.find((u) => u.id === pose()?.unitId);
        if (!u) throw Error('اختر وحدة خشبية.');
        if ('fitting' in patch) {
          if (u.data.documentType === 'free')
            u.data.state = withFitting(u.data.state, patch.fitting);
          else u.data = withFitting(u.data, patch.fitting);
        }
        if (patch.blindCorner) {
          const m = u.data.model || u.data.state.sourceDocument?.model;
          if (!m?.blindCorner) throw Error('اختر ركنة مرتبطة.');
          m.blindCorner = patch.blindCorner;
          validateBlind(m);
        }
        if (u.data.documentType === 'free') u.data.state = resolveFreeLayout(u.data.state);
        u.data = validateWorkspaceDocument(u.data);
        collectWorkspaceCuts(next, u);
        u.revision = (u.revision || 1) + 1;
        u.modified = new Date().toISOString();
        commit(next);
      }),
  });
  $('roomHome').onclick = () => show('home');
  $('roomProject').onchange = () => enter($('roomProject').value);
  $('roomChoice').onchange = () => enter(project.id, $('roomChoice').value);
  $('roomNewProject').onclick = () =>
    safe(() => {
      const name = prompt('اسم المشروع', 'مشروع مطبخ');
      if (!name?.trim()) return;
      const all = readProjects(),
        p = {
          id: uid('proj'),
          code: projectSerial(all),
          name: name.trim(),
          units: [],
          orders: [],
          created: new Date().toISOString(),
        };
      writeProjects([...all, p]);
      enter(p.id);
    });
  $('roomExample').onclick = () =>
    safe(() => {
      const all = readProjects(),
        p = example({ id: uid('proj'), code: projectSerial(all) });
      writeProjects([...all, p]);
      enter(p.id, p.rooms[0].id);
    });
  $('roomNew').onclick = () =>
    safe(() => {
      if (!project) throw Error('أنشئ مشروعًا أو اختره أولًا.');
      const name = prompt('اسم المساحة', 'مطبخ');
      if (!name?.trim()) return;
      const id = uid('room');
      commit(createProjectRoom(project, id, name.trim()));
      roomId = id;
      enter(project.id, id);
    });
  $('roomDelete').onclick = () =>
    safe(() => {
      if (!room()) return;
      if (!confirm('حذف المساحة ونسخ وحداتها؟ أوامر التصنيع السابقة محفوظة.')) return;
      const next = structuredClone(project),
        r = next.rooms.find((r) => r.id === roomId),
        codes = new Set(r.instances.map((i) => i.unitId));
      next.rooms = next.rooms.filter((x) => x.id !== roomId);
      next.units = next.units.filter((u) => !codes.has(u.id));
      commit(next);
      roomId = next.rooms[0]?.id ?? null;
      render();
    });
  $('roomApplyDimensions').onclick = () =>
    safe(() =>
      updateRoom((r) => {
        for (const [id, k] of [
          ['roomName', 'name'],
          ['roomWidth', 'width'],
          ['roomDepth', 'depth'],
          ['roomHeight', 'height'],
          ['roomWallThickness', 'wallThickness'],
          ['roomFloor', 'floorFinish'],
          ['roomWallColor', 'wallColor'],
        ])
          r[k] = ['name', 'floorFinish', 'wallColor'].includes(k)
            ? $(id).value
            : Number($(id).value);
      }),
    );
  $('roomLibrarySearch').oninput = () => safe(refreshSources);
  $('roomSource').onchange = () => {
    $('roomAddElevation').value = $('roomSource').value.startsWith('template:wall') ? 1500 : 0;
  };
  function addChosen(source, chosenData) {
    return safe(() => {
      if (!room()) throw Error('أنشئ مساحة أولًا.');
      if (!source) throw Error('اختر وحدة من المكتبة.');
      const data = prepare(chosenData || source.data()),
        next = addRoomUnit(project, roomId, data, source.name, ids()),
        r = next.rooms.find((r) => r.id === roomId),
        i = r.instances.at(-1),
        g = roomUnitGeometry(data),
        b = roomBounds(g.parts, i, g.minY),
        elevation =
          source.id.startsWith('template:') &&
          source.category === 'kitchen' &&
          kitchenKind(source.template) === 'wall'
            ? kitchenElevation(readKitchen(repository))
            : Number($('roomAddElevation').value),
        existing = renderer
          .entries()
          .filter(
            (e) =>
              e.bounds.maxY > elevation + 0.1 &&
              e.bounds.minY < elevation + Math.max(...g.parts.map((p) => p.y + p.h)) - g.minY - 0.1,
          );
      i.y = elevation;
      i.x += Math.max(20, ...existing.map((e) => e.bounds.maxX + 20)) - b.minX;
      i.z += r.depth - b.maxZ;
      selected = i.id;
      commit(next);
    });
  }
  $('roomAdd').onclick = () => addChosen(sourceItems.find((s) => s.id === $('roomSource').value));
  $('roomInstance').onchange = () => choose($('roomInstance').value);
  $('roomPoseApply').onclick = () =>
    safe(() =>
      commit(
        setRoomPose(
          project,
          roomId,
          selected,
          Object.fromEntries(
            ['x', 'y', 'z', 'rotation'].map((k) => [
              k,
              Number($('room' + k[0].toUpperCase() + k.slice(1)).value),
            ]),
          ),
        ),
      ),
    );
  $('roomRotate90').onclick = () =>
    safe(() =>
      commit(setRoomPose(project, roomId, selected, { rotation: (pose().rotation + 90) % 360 })),
    );
  $('roomResize').onclick = () =>
    safe(() => {
      const values = Object.fromEntries(
        ['W', 'H', 'D'].map((k) => [k, Number($('roomUnit' + k).value)]),
      );
      pending = appliance()
        ? updateRoomAppliance(project, roomId, selected, {
            ...values,
            color: $('roomDeviceColor').value,
          })
        : resizeRoomUnit(project, roomId, selected, values, new Date().toISOString());
      $('roomResizeTitle').textContent = appliance()
        ? 'مراجعة أبعاد الجهاز'
        : 'مراجعة تعديل نسخة الوحدة';
      $('roomResizeHint').textContent = appliance()
        ? 'التعديل يخص الجهاز داخل المساحة؛ لا يضيف قطع خشب ولا يغيّر الأوامر السابقة.'
        : 'التعديل يخص هذه الوحدة داخل المشروع. المكتبة وأوامر التصنيع السابقة تحتفظ ببياناتها.';
      $('roomResizeText').textContent =
        'المقاسات الجديدة: ' +
        values.W +
        ' × ' +
        values.H +
        ' × ' +
        values.D +
        (appliance()
          ? ' مم. ستتحدث أبعاد الجهاز في المساحة دون إضافة قطعيات.'
          : ' مم. ستتحدث هندسة الوحدة وقطعياتها دون تغيير أصل المكتبة.');
      $('roomResizeDialog').showModal();
    });
  $('roomResizeConfirm').onclick = () =>
    safe(() => {
      commit(pending);
      pending = null;
      $('roomResizeDialog').close();
    });
  $('roomResizeCancel').onclick = () => {
    pending = null;
    $('roomResizeDialog').close();
    render();
  };
  $('roomEditUnit').onclick = () =>
    safe(() => {
      if (!unit()) throw Error('اختر وحدة.');
      editUnit(project.id, unit().code, roomId);
    });
  function pasteItem(snapshot) {
    if (!snapshot || !room()) return;
    let next;
    if (snapshot.appliance)
      next = addRoomAppliance(project, roomId, {
        ...structuredClone(snapshot.appliance),
        id: uid('device'),
        name: 'نسخة من ' + snapshot.name,
      });
    else
      next = addRoomUnit(
        project,
        roomId,
        structuredClone(snapshot.data),
        'نسخة من ' + snapshot.name,
        ids(),
      );
    const r = next.rooms.find((r) => r.id === roomId),
      n = snapshot.appliance ? r.appliances.at(-1) : r.instances.at(-1);
    selected = n.id;
    const entry = snapshot.entry,
      b = roomBounds(entry.footprint || entry.parts, entry.pose, entry.minY),
      a = (entry.pose.rotation * Math.PI) / 180,
      shift = Math.abs(Math.cos(a)) * (b.maxX - b.minX) + Math.abs(Math.sin(a)) * (b.maxZ - b.minZ);
    Object.assign(n, {
      x: entry.pose.x + Math.cos(a) * shift * ((snapshot.pastes || 0) + 1),
      y: entry.pose.y,
      z: entry.pose.z - Math.sin(a) * shift * ((snapshot.pastes || 0) + 1),
      rotation: entry.pose.rotation,
    });
    commit(next);
    snapshot.pastes = (snapshot.pastes || 0) + 1;
  }
  function copyItem() {
    const entry = renderer?.entries().find((e) => e.pose.id === selected);
    if (!entry) return null;
    return structuredClone({
      entry,
      name: appliance()?.name || unit()?.name,
      appliance: appliance(),
      data: unit()?.data,
    });
  }
  $('roomDuplicate').onclick = () => safe(() => pasteItem(copyItem()));
  $('roomDetach').onclick = () => {
    $('roomMagnet').checked = false;
    $('roomMagnetStatus').textContent = 'تحريك حر؛ الالتقاط متوقف';
  };
  $('roomAttach').onclick = () =>
    safe(() => {
      const entries = renderer.entries().map((e) => ({ ...e, parts: e.footprint })),
        entry = entries.find((e) => e.pose.id === selected);
      if (!entry) throw Error('اختر وحدة.');
      const [wall] = nearestRoomWall(room(), entry);
      let rotation = entry.pose.rotation;
      if ($('roomWallRotate').checked)
        rotation = { north: 0, south: 180, west: 270, east: 90 }[wall];
      const changed = entries.map((e) =>
        e === entry ? { ...e, pose: { ...e.pose, rotation } } : e,
      );
      const patch = alignRoomUnit(room(), changed, selected, wall, Number($('roomAlignGap').value));
      commit(setRoomPose(project, roomId, selected, patch));
      $('roomMagnet').checked = true;
    });
  $('roomRemove').onclick = () =>
    safe(() => {
      commit(removeRoomItem(project, roomId, selected));
      selected = null;
      render();
    });
  section.querySelectorAll('[data-room-align]').forEach(
    (b) =>
      (b.onclick = () =>
        safe(() =>
          commit(
            setRoomPose(
              project,
              roomId,
              selected,
              alignRoomUnit(
                room(),
                renderer.entries().map((e) => ({ ...e, parts: e.footprint })),
                selected,
                b.dataset.roomAlign,
                Number($('roomAlignGap').value),
                $('roomAlignTarget').value || null,
              ),
            ),
          ),
        )),
  );
  $('roomOpeningChoice').onchange = () => {
    const o = room()?.openings.find((o) => o.id === $('roomOpeningChoice').value);
    if (!o) return;
    for (const [id, k] of [
      ['roomOpeningWall', 'wall'],
      ['roomOpeningType', 'type'],
      ['roomOpeningStart', 'start'],
      ['roomOpeningWidth', 'width'],
      ['roomOpeningHeight', 'height'],
      ['roomOpeningSill', 'sill'],
    ])
      $(id).value = o[k];
  };
  $('roomOpeningType').onchange = () => {
    $('roomOpeningSill').value = $('roomOpeningType').value === 'window' ? 900 : 0;
    $('roomOpeningHeight').value = $('roomOpeningType').value === 'window' ? 1200 : 2100;
  };
  $('roomOpeningApply').onclick = () =>
    safe(() =>
      updateRoom((r) => {
        const id = $('roomOpeningChoice').value || uid('opening'),
          o = {
            id,
            wall: $('roomOpeningWall').value,
            type: $('roomOpeningType').value,
            start: Number($('roomOpeningStart').value),
            width: Number($('roomOpeningWidth').value),
            height: Number($('roomOpeningHeight').value),
            sill: Number($('roomOpeningSill').value),
          };
        r.openings = r.openings.filter((x) => x.id !== id);
        r.openings.push(o);
      }),
    );
  $('roomOpeningDelete').onclick = () =>
    safe(() =>
      updateRoom(
        (r) => (r.openings = r.openings.filter((o) => o.id !== $('roomOpeningChoice').value)),
      ),
    );
  const snapSave = () =>
    safe(() =>
      updateRoom(
        (r) => (r.snap = { enabled: $('roomSnap').checked, step: Number($('roomSnapStep').value) }),
      ),
    );
  $('roomSnap').onchange = snapSave;
  $('roomSnapStep').onchange = snapSave;
  $('roomUndo').onclick = () =>
    safe(() => {
      if (!past.length) return;
      const next = past.at(-1);
      persist(next);
      past.pop();
      future.push(project);
      project = next;
      render();
    });
  $('roomRedo').onclick = () =>
    safe(() => {
      if (!future.length) return;
      const next = future.at(-1);
      persist(next);
      future.pop();
      past.push(project);
      project = next;
      render();
    });
  $('roomViewUndo').onclick = () => $('roomUndo').click();
  $('roomViewRedo').onclick = () => $('roomRedo').click();
  document.addEventListener('keydown', (e) => {
    if (
      section.hidden ||
      !room() ||
      drag ||
      e.defaultPrevented ||
      e.altKey ||
      e.metaKey ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) ||
      e.target.isContentEditable ||
      document.querySelector('dialog[open]') ||
      getSelection()?.toString()
    )
      return;
    if (e.ctrlKey && !e.shiftKey && ['c', 'v'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      safe(() => {
        if (e.key.toLowerCase() === 'c') {
          clipboard = copyItem();
          $('roomMagnetStatus').textContent = 'تم نسخ الوحدة؛ Ctrl+V للصق';
        } else pasteItem(clipboard);
      });
    } else if (!pose()) return;
    else if (e.key === 'Delete' && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      $('roomRemove').click();
    } else if (e.ctrlKey && !e.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      safe(() =>
        commit(
          setRoomPose(
            project,
            roomId,
            selected,
            roomNudge(
              room(),
              renderer.entries().find((x) => x.pose.id === selected),
              e.key === 'ArrowRight' ? 1 : -1,
            ),
          ),
        ),
      );
    }
  });
  $('roomManufacture').onclick = () =>
    safe(() => {
      if (!room()?.instances.length) throw Error('أضف وحدات أولًا.');
      const issues = roomIssues(
        room(),
        renderer.entries().map((e) => ({
          ...e,
          parts: e.appliance ? e.parts : e.visual.filter((p) => !p.hardware),
        })),
      );
      if (
        issues.length &&
        !confirm(
          'فيه ' +
            issues.length +
            ' ملاحظات تداخل أو حدود في المساحة. راجعها قبل التصنيع. الانتقال لمراجعة أمر التصنيع؟',
        )
      )
        return;
      onFactory(
        project.id,
        roomId,
        roomUnits(project, roomId).map((u) => u.code),
      );
    });
  $('roomExport').onclick = () =>
    safe(() => {
      if (!project) throw Error('اختر مشروعًا.');
      download(
        'furniture-room-project.json',
        JSON.stringify(
          {
            projectVersion: hasFrameAssembly([project])
              ? 17
              : hasNestingFeatures([project])
                ? 16
                : hasFactoryFeatures([project])
                  ? 15
                  : roomBackupVersion([project]),
            projects: [project],
          },
          null,
          2,
        ),
        'application/json',
      );
    });
  $('roomPerspective').onclick = () => renderer?.perspective();
  $('roomTop').onclick = () => renderer?.top();
  $('roomFit').onclick = () => renderer?.fit();
  $('roomFocus').onclick = () => {
    section.classList.toggle('room-focused');
    $('roomFocus').textContent = section.classList.contains('room-focused')
      ? 'تصغير العرض ⛶'
      : 'تكبير العرض ⛶';
    renderer?.schedule();
  };
  section.querySelectorAll('[data-room-wall]').forEach((b) => (b.onchange = () => safe(render)));
  const canvas = $('roomCanvas');
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      renderer?.zoom(e.deltaY);
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (e) =>
    safe(() => {
      if (!renderer) return;
      canvas.focus({ preventScroll: true });
      const hit = renderer.pick(e.clientX, e.clientY);
      if (hit) selected = hit;
      render();
      const moving = !e.shiftKey && e.button === 0 && $('roomDragMode').checked && hit,
        point = moving ? renderer.floorPoint(e.clientX, e.clientY, pose().y) : null;
      drag = {
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        before: structuredClone(project),
        pose: pose() ? { ...pose() } : null,
        point,
        entries: renderer.entries(),
        lockedWall:
          moving &&
          $('roomMagnet').checked &&
          Math.abs(
            nearestRoomWall(
              room(),
              renderer.entries().find((v) => v.pose.id === hit),
            )[1] - Number($('roomAlignGap').value),
          ) < 0.01
            ? nearestRoomWall(
                room(),
                renderer.entries().find((v) => v.pose.id === hit),
              )[0]
            : null,
        moving,
        pan: e.shiftKey || e.button === 1,
      };
      canvas.setPointerCapture(e.pointerId);
    }),
  );
  canvas.addEventListener('pointermove', (e) =>
    safe(() => {
      if (!drag) return;
      const dx = e.clientX - drag.lastX,
        dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3) drag.moved = true;
      if (drag.moving && drag.point) {
        const q = renderer.floorPoint(e.clientX, e.clientY, drag.pose.y);
        if (!q) return;
        const r = room(),
          snap = (v) => (r.snap.enabled ? Math.round(v / r.snap.step) * r.snap.step : v);
        let proposed = {
          x: snap(drag.pose.x + q[0] - drag.point[0]),
          z: snap(drag.pose.z + q[2] - drag.point[2]),
        };
        if ($('roomMagnet').checked && !e.altKey) {
          const result = snapRoomPose(r, drag.entries, drag.pose.id, proposed, {
            tolerance: Number($('roomMagnetRange').value),
            gap: Number($('roomAlignGap').value),
            lockedWall: drag.lockedWall,
          });
          proposed = { x: result.pose.x, z: result.pose.z };
          $('roomMagnetStatus').textContent = result.guides.length
            ? 'التقاط: ' +
              result.guides
                .map(
                  (g) =>
                    ({
                      north: 'الحائط الخلفي',
                      south: 'الحائط الأمامي',
                      west: 'الحائط الأيسر',
                      east: 'الحائط الأيمن',
                    })[g] || 'وحدة مجاورة',
                )
                .join(' · ')
            : '';
        } else $('roomMagnetStatus').textContent = 'تحريك حر';
        project = setRoomPose(drag.before, roomId, drag.pose.id, proposed);
        renderer.setScene(project, room(), selected, hiddenWalls(), views);
        renderer.highlight(roomIssues(room(), collisionEntries()));
      } else if (drag.moved) {
        if (drag.pan) renderer.pan(dx, dy);
        else renderer.orbit(dx, dy);
      }
    }),
  );
  canvas.addEventListener('pointerup', () =>
    safe(() => {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (d.moving && d.moved) {
        const next = project;
        project = d.before;
        try {
          commit(next);
        } catch (e) {
          render();
          throw e;
        }
      } else render();
    }),
  );
  canvas.addEventListener('pointercancel', () => {
    if (drag?.moving) project = drag.before;
    drag = null;
    safe(render);
  });
  new ResizeObserver(() => renderer?.schedule()).observe(canvas);
  return {
    enter,
    open: (pid, rid) => {
      enter(pid, rid);
      show('rooms');
    },
    read: () => ({
      project: structuredClone(project),
      roomId,
      selected,
      stats: renderer?.stats(),
      views: Object.fromEntries(views),
      revision,
    }),
    returnTo: (pid, rid, code) => {
      past = [];
      future = [];
      enter(pid, rid);
      const u = project?.units.find((u) => u.code === code);
      selected = room()?.instances.find((i) => i.unitId === u?.id)?.id ?? null;
      render();
      show('rooms');
    },
    invalidateHistory: () => {
      past = [];
      future = [];
    },
  };
}
