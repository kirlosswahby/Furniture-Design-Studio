import test from 'node:test';
import assert from 'node:assert/strict';
import { templates } from '../../src/domain/templates.js';
import { createTemplateDesign } from '../../src/domain/template-design.js';
import { calculateDesign, collectProjectUnitCuts } from '../../src/engine/cabinet.js';
import {
  fromCabinetDocument,
  resizeFreeDesign,
  configureBody,
  setPartSettings,
  createFreeCabinet,
  setBoardBinding,
  addSpaceBoards,
  editFreeBoard,
  freeSpaces,
} from '../../src/engine/free-layout.js';
import { calculateFreeDesign, validateFreeData } from '../../src/engine/free-designer.js';
import { collectWorkspaceCuts } from '../../src/engine/workspace.js';
import { displayScene } from '../../src/rendering/free-scene.js';
for (const t of templates)
  test('unified template exact geometry and cuts: ' + t[1], () => {
    const d = createTemplateDesign(t[1]),
      original = calculateDesign(d);
    assert.equal(original.error, '');
    const s = fromCabinetDocument(d, t[2]),
      r = calculateFreeDesign(s);
    assert.deepEqual(r.issues, []);
    assert.deepEqual(r.collisions, []);
    assert.equal(r.parts.length, original.parts.length);
    for (const p of original.parts) {
      const actual = r.parts.find((q) => q.id === 'TP_' + p.id);
      for (const k of ['x', 'y', 'z', 'w', 'h', 'd']) assert.equal(actual[k], p[k]);
      const cut = r.cuts.find((c) => c.id === actual.id),
        ref = original.cuts.find((c) => c.id === p.id);
      assert.deepEqual(cut.final, ref.final);
      assert.deepEqual(cut.cut, ref.cut);
    }
    const project = { code: 'P001' },
      u = { code: 'U01', name: t[2], revision: 1 };
    const before = collectProjectUnitCuts(project, { ...u, data: d }),
      after = collectWorkspaceCuts(project, { ...u, data: { documentType: 'free', state: s } });
    assert.deepEqual(
      after.map((p) => [p.code, p.L, p.W, p.T, p.material, p.grain, p.cut]),
      before.map((p) => [p.code, p.L, p.W, p.T, p.material, p.grain, p.cut]),
    );
    before.forEach((row, i) =>
      row.operations.forEach((op) => assert.ok(after[i].operations.includes(op))),
    );
    assert.deepEqual(validateFreeData(s), s);
  });
test('linked template resize regenerates against original engine; explicit fixed shelf keeps its dimensions', () => {
  const d = createTemplateDesign('baseShelves2');
  let s = fromCabinetDocument(d);
  s = resizeFreeDesign(s, { W: 1100 });
  const ref = calculateDesign({ ...d, model: { ...d.model, W: 1100 } });
  assert.deepEqual(
    calculateFreeDesign(s).cuts.map((c) => c.cut),
    ref.cuts.map((c) => c.cut),
  );
  const shelf = s.panels.find((p) => p.layoutKind === 'shelf');
  s = setBoardBinding(s, shelf.id, 'fixed');
  s = resizeFreeDesign(s, { W: 1200 });
  assert.equal(s.panels.find((p) => p.id === shelf.id).w, shelf.w);
});
test('inspector metadata edits supersede earlier workspace overrides', () => {
  let s = createFreeCabinet();
  const id = s.panels[0].id;
  s = setPartSettings(s, id, { grain: 'W' });
  s = editFreeBoard(s, id, { grain: 'free' });
  assert.equal(s.panels.find((p) => p.id === id).grain, 'free');
  assert.deepEqual(validateFreeData(s), s);
});
test('source drawers use one motion group for front and box; hardware does not become wooden cuts', () => {
  const s = fromCabinetDocument(createTemplateDesign('drawer3')),
    r = calculateFreeDesign(s),
    mesh = displayScene(s, (p) => p, { hardware: true });
  const face = r.parts.find((p) => p.meta.drawer === 0),
    group = r.parts.filter((p) => p.motionGroup === face.motionGroup);
  assert.equal(group.length, 6);
  assert.ok(mesh.some((p) => p.hardware === 'slide-fixed'));
  assert.ok(!mesh.some((p) => p.hardware === 'hinge'));
  assert.ok(!r.parts.some((p) => p.hardware));
  assert.equal(
    displayScene(s, (p) => p, { hiddenIds: new Set([face.id]) }).filter(
      (p) => p.owner.id === face.id,
    ).length,
    0,
  );
});
test('part settings preserve display geometry and exclude only requested manufacturing row', () => {
  let s = createFreeCabinet();
  const id = s.panels[0].id;
  s = setPartSettings(s, id, { materialName: 'MDF مغلف', grain: 'free', excludeFromCut: true });
  const rows = collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'test', data: { documentType: 'free', state: s } },
  );
  assert.equal(rows[0].material, 'MDF مغلف');
  assert.equal(rows[0].cut, false);
  assert.equal(rows[0].grain, 'free');
  assert.equal(rows.length, 5);
});
test('source shelf notes respect fixed shelf type without a workspace override', () => {
  const d = createTemplateDesign('baseShelves2');
  d.model.shelfType = 'fixed';
  const s = fromCabinetDocument(d);
  const rows = collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'test', data: { documentType: 'free', state: s } },
  );
  assert.ok(
    rows
      .filter((p) => p.kind === 'shelf')
      .every((p) => p.operations.includes('رف ثابت — مراجعة وصلات التثبيت')),
  );
});
test('removing all source edge bands also removes stale edging instructions', () => {
  let s = fromCabinetDocument(createTemplateDesign('base2'));
  const p = s.panels.find((p) => Object.values(p.edges).some(Boolean));
  s = setPartSettings(s, p.id, { edges: { top: false, bottom: false, left: false, right: false } });
  const row = collectWorkspaceCuts(
    { code: 'P001' },
    { code: 'U01', name: 'test', data: { documentType: 'free', state: s } },
  ).find((q) => q.id === p.id);
  assert.ok(!row.operations.includes('لصق شريط الحواف حسب المخطط'));
});
test('manual shelf can be linked to its opening then follows width', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1);
  const p = s.panels.find((p) => p.layoutKind === 'shelf');
  s = setBoardBinding(s, p.id, 'fixed');
  s = setBoardBinding(s, p.id, 'linked');
  s = resizeFreeDesign(s, { W: 1000 });
  assert.equal(s.panels.find((q) => q.id === p.id).w, 964);
});
test('linking a fixed shelf to its adjacent leaf does not create a self dependency', () => {
  let s = addSpaceBoards(createFreeCabinet(), null, 'shelf', 1);
  const p = s.panels.find((p) => p.layoutKind === 'shelf');
  s = setBoardBinding(s, p.id, 'fixed');
  s = setBoardBinding(s, p.id, 'linked', freeSpaces(s)[0].id);
  assert.equal(s.panels.find((q) => q.id === p.id).y, p.y);
  assert.deepEqual(calculateFreeDesign(resizeFreeDesign(s, { W: 1000 })).issues, []);
});
test('manufacturing metadata rejects geometry injection, malformed flags and unknown pieces', () => {
  const s = createFreeCabinet(),
    id = s.panels[0].id;
  for (const patch of [
    { x: 20 },
    { excludeFromCut: 'yes' },
    { shelfType: 'invalid' },
    { edges: { left: 1 } },
  ]) {
    assert.throws(() => setPartSettings(s, id, patch));
    assert.throws(() => validateFreeData({ ...s, partSettings: { [id]: patch } }));
  }
  assert.throws(() => setPartSettings(s, 'missing', { grain: 'free' }));
});
for (const assembly of ['sides', 'top'])
  for (const baseType of ['none', 'plinth', 'integrated', 'legs'])
    test(`body frame ${assembly}/${baseType} includes manufacturing parts and split backs`, () => {
      if (assembly === 'top' && baseType === 'integrated') {
        assert.throws(() =>
          configureBody(createFreeCabinet(), { assembly, baseType, baseHeight: 100 }),
        );
        return;
      }
      const s = configureBody(createFreeCabinet(), {
        assembly,
        baseType,
        baseHeight: 100,
        baseRecess: 50,
        openTop: true,
        extraRails: 0,
        backSections: 2,
      });
      const r = calculateFreeDesign(s);
      assert.deepEqual(r.issues, []);
      assert.deepEqual(r.collisions, []);
      assert.equal(r.parts.filter((p) => p.layoutKind === 'back').length, 2);
      assert.ok(r.parts.some((p) => p.layoutKind === 'rail'));
      if (baseType === 'legs') assert.ok(r.parts.some((p) => p.layoutKind === 'leg'));
      if (['plinth', 'integrated'].includes(baseType))
        assert.ok(r.parts.some((p) => p.layoutKind === 'plinth'));
    });
test('extra reinforcement rails require a closed top and preserve core assembly constraints', () => {
  const s = configureBody(createFreeCabinet(), { openTop: false, extraRails: 1 });
  assert.deepEqual(calculateFreeDesign(s).issues, []);
  assert.ok(s.panels.filter((p) => p.layoutKind === 'rail').length >= 2);
  assert.throws(() => configureBody(s, { openTop: true, extraRails: 1 }));
});
