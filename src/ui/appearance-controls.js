import { finishes, appearanceOf, appearanceForFinish } from '../domain/appearance.js';
import { drawFinishSample } from '../rendering/wood-texture.js';
/** Shared palette is visual metadata; all edits go through one document transaction. */
export function mountAppearanceControls({ element: $, read, onChange, catalogStore, onWood }) {
  let target = 'body',
    lastKey = '',
    woodKey = '';
  const card = document.createElement('div');
  card.className = 'card';
  card.id = 'appearanceCard';
  card.innerHTML =
    '<h2>خامات الجسم والواجهات</h2><p class="muted">اختار الجسم أو الواجهات، وبعدها اضغط عينة الخامة.</p><div class="appearance-targets" role="group" aria-label="تطبيق الخامة على"><button id="appearanceBody" type="button" aria-pressed="true"><canvas width="120" height="70"></canvas><span>الجسم والأجزاء الداخلية</span><b></b></button><button id="appearanceFront" type="button" aria-pressed="false"><canvas width="120" height="70"></canvas><span>الضلف ووشوش الأدراج</span><b></b></button></div><p id="appearanceTargetName" class="appearance-target-name"></p><div id="appearanceSamples" class="appearance-samples" role="group" aria-label="عينات خامات العرض"></div><div class="row"><button id="appearanceMatch">نفس خامة الجسم للواجهات</button></div><label>حجم عروق الخشب <output id="appearanceScaleValue"></output><input id="appearanceScale" type="range" min="50" max="200" step="10" value="100"></label><p class="muted">معاينة بصرية؛ خامة التصنيع واتجاه العروق يتحددان من إعدادات القطعة. العينات عامة وليست أكواد شركة محددة.</p>';
  $('freeCanvas').closest('.card').after(card);
  const anchor = document.createComment('appearance palette');
  card.before(anchor);
  const dialog = document.createElement('dialog');
  dialog.id = 'appearanceDialog';
  dialog.className = 'appearance-dialog';
  const close = document.createElement('button');
  close.textContent = 'رجوع للعرض';
  close.onclick = () => dialog.close();
  dialog.append(close);
  document.body.append(dialog);
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') e.stopPropagation();
  });
  dialog.addEventListener('close', () => anchor.after(card));
  // Retain the old uniform finish control and its saved finish field.
  const uniform = $('workspaceFinish').closest('label');
  uniform.firstChild.textContent = 'تطبيق لون موحّد على الجسم والواجهات';
  card.append(uniform);
  const prompt = new Option('اختيار لون موحّد…', '');
  prompt.disabled = true;
  $('workspaceFinish').add(prompt, 0);
  const samples = $('appearanceSamples');
  function legacySamples() {
    samples.replaceChildren();
    for (const f of finishes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.finish = f.id;
      b.className = 'appearance-sample';
      b.setAttribute('aria-label', f.name);
      b.setAttribute('aria-pressed', 'false');
      const c = document.createElement('canvas');
      c.width = 144;
      c.height = 112;
      drawFinishSample(c, f.id);
      b.append(c);
      const span = document.createElement('span');
      span.textContent = f.name;
      b.append(span);
      b.onclick = () => onChange({ ...appearanceOf(read()), [target]: f.id });
      samples.append(b);
    }
  }
  legacySamples();
  const render = () => {
    const a = appearanceOf(read()),
      key = JSON.stringify([a, target, read().finish, read().materialSet, catalogStore?.read()]);
    if (key === lastKey) return;
    lastKey = key;
    const current = read();
    uniform.hidden = !!current.materialSet;
    if (current.materialSet) {
      const woods = catalogStore.read().woods.filter((w) => w.active),
        k = JSON.stringify(woods);
      if (k !== woodKey) {
        woodKey = k;
        samples.replaceChildren();
        for (const w of woods) {
          const b = document.createElement('button');
          b.type = 'button';
          b.dataset.wood = w.code;
          b.className = 'appearance-sample';
          const canvas = document.createElement('canvas');
          canvas.width = 144;
          canvas.height = 112;
          drawFinishSample(canvas, w.finishId);
          const title = document.createElement('span');
          title.textContent = w.code + ' · ' + w.name;
          b.append(canvas, title);
          b.setAttribute('aria-label', w.code + ' ' + w.name);
          b.onclick = () => onWood(target, w);
          b.setAttribute('aria-pressed', String(current.materialSet[target].code === w.code));
          samples.append(b);
        }
      }
    }

    if (!current.materialSet && woodKey) {
      woodKey = '';
      legacySamples();
    }
    $('workspaceFinish').value =
      ['wood', 'white', 'gray', 'dark'].find((key) => {
        const u = appearanceForFinish(key);
        return a.body === u.body && a.front === u.front;
      }) || '';
    for (const [group, id] of [
      ['body', 'appearanceBody'],
      ['front', 'appearanceFront'],
    ]) {
      const b = $(id);
      b.setAttribute('aria-pressed', String(target === group));
      b.querySelector('b').textContent = current.materialSet
        ? current.materialSet[group].code + ' · ' + current.materialSet[group].name
        : finishes.find((f) => f.id === a[group]).name;
      drawFinishSample(b.querySelector('canvas'), a[group]);
    }
    $('appearanceTargetName').textContent =
      target === 'body'
        ? 'العينة هتتطبق على الجسم والأجزاء الداخلية'
        : 'العينة هتتطبق على الضلف ووشوش الأدراج';
    samples
      .querySelectorAll('[data-finish]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.finish === a[target])));
    $('appearanceScale').value = a.grainScale * 100;
    $('appearanceScaleValue').value = Math.round(a.grainScale * 100) + '%';
  };
  $('appearanceBody').onclick = () => {
    target = 'body';
    render();
  };
  $('appearanceFront').onclick = () => {
    target = 'front';
    render();
  };
  $('appearanceMatch').onclick = () => {
    if (read().materialSet) return onWood('front', read().materialSet.body);
    const a = appearanceOf(read());
    onChange({ ...a, front: a.body });
  };
  $('appearanceScale').oninput = () => {
    $('appearanceScaleValue').value = $('appearanceScale').value + '%';
  };
  $('appearanceScale').onchange = () =>
    onChange({ ...appearanceOf(read()), grainScale: Number($('appearanceScale').value) / 100 });
  const open = document.createElement('button');
  open.id = 'appearanceOpen';
  open.textContent = 'خامات العرض';
  open.onclick = () => {
    const d = card.querySelector('details');
    if (d) d.open = true;
    if (document.body.classList.contains('design-fullscreen')) {
      dialog.append(card);
      dialog.showModal();
    } else card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  $('free').querySelector('.free-view-toolbar').append(open);
  return { render };
}
