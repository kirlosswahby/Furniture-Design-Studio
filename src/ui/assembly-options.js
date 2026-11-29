import { woodDepth, setWoodDepth } from '../engine/depth-reference.js';
import { configureBody, resolveFreeLayout } from '../engine/free-layout.js';
export function mountAssemblyOptions({ element: $, read, preview }) {
  const card = document.createElement('div');
  card.className = 'card embedded';
  card.innerHTML =
    '<label>خلوص الأرفف والقواطيع أمام الظهر مم<input id="interiorRearGap" type="number" min="0" value="0"></label><button id="interiorRearGapApply">معاينة خلوص الظهر</button><label>مرجع إدخال العمق<select id="depthInputMode"><option value="body">عمق الجسم</option><option value="overall">العمق الكلي شامل الواجهة المقفولة والظهر، دون المقابض</option></select></label><label>العمق المطلوب مم<input id="woodDepthValue" type="number" min="1"></label><button id="woodDepthApply">معاينة العمق</button><p id="woodDepthInfo"></p>';
  $('workspaceBodyApply').after(card);
  const act = (fn) => {
    try {
      fn();
    } catch (e) {
      alert(e.message);
    }
  };
  $('interiorRearGapApply').onclick = () =>
    act(() => {
      const gap = Number($('interiorRearGap').value);
      if (!Number.isFinite(gap) || gap < 0 || gap > 1000) throw Error('خلوص غير صالح.');
      const s = configureBody(read(), { interiorRearGap: gap });
      s.rearClearance = gap;
      preview(resolveFreeLayout(s), 'تحديث الخلوص الخلفي للأرفف والقواطيع');
    });
  $('woodDepthApply').onclick = () =>
    act(() =>
      preview(
        setWoodDepth(read(), Number($('woodDepthValue').value), $('depthInputMode').value),
        'عمق الجسم والعمق الكلي',
      ),
    );
  $('depthInputMode').onchange = () => {
    const d = woodDepth(read());
    $('woodDepthValue').value = $('depthInputMode').value === 'overall' ? d.total : d.body;
  };
  return {
    update() {
      const s = read(),
        d = woodDepth(s);
      $('interiorRearGap').value =
        s.sourceDocument?.model.interiorRearGap ??
        s.bodyConfig?.interiorRearGap ??
        s.rearClearance ??
        2;
      $('depthInputMode').value = s.depthInput || s.sourceDocument?.model.depthInput || 'body';
      $('woodDepthValue').value = $('depthInputMode').value === 'overall' ? d.total : d.body;
      $('woodDepthInfo').textContent =
        'عمق الجسم: ' + d.body + ' مم؛ الكلي للخشب المغلق: ' + d.total + ' مم. المقابض مستبعدة.';
    },
  };
}
