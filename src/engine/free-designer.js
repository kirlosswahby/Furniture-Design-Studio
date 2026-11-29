import { validateDesignOptions } from '../domain/design-options.js';
import { validateDesignerTools } from '../domain/designer-tools.js';
import { validateFitting } from '../domain/fittings.js';
import { machiningForPart, jointForPart } from './machining.js';
import { accessoryBill } from './accessories.js';
import {
  validateMaterialSet,
  validateAccessory,
  validateWood,
  validateAccessorySet,
  decorateWood,
  woodFor,
} from '../domain/material-catalog.js';
import { validateAppearance } from '../domain/appearance.js';
import { isGeneratedJoint, isCanonicalGenerated, prepareGenerated } from './generated-cabinet.js';
import { dims } from './parts.js';
import { validatePartSettings } from '../domain/part-settings.js';
import { deriveFreePanel } from './free-geometry.js';
import { resolveFreeLayout, validateLayout, isGrooveJoint } from './free-layout.js';
import { clone } from '../domain/numbers.js';
export function freeRound(v) {
  return Math.round(v * 100) / 100;
}
export function validateFreeData(state) {
  validateDesignOptions(state);
  if (state.bodyConfig) validateDesignOptions(state.bodyConfig);
  validateDesignerTools(state);
  validateFitting(state?.fitting);
  if (
    !state ||
    !Array.isArray(state.panels) ||
    state.panels.length > 1000 ||
    typeof state.name !== 'string' ||
    !Number.isInteger(state.nextId) ||
    state.nextId < 1
  )
    throw Error('هيكل التصميم الحر غير مكتمل.');
  for (const k of ['W', 'H', 'D', 'T', 'B', 'E'])
    if (typeof state[k] !== 'number' || !Number.isFinite(state[k]))
      throw Error('قيمة غير صالحة: ' + k);
  if (
    state.W < (state.designerTools?.installationType ? 1 : 100) ||
    state.H < (state.designerTools?.installationType ? 1 : 100) ||
    state.D < (state.designerTools?.installationType ? 1 : 100) ||
    state.T < 6 ||
    state.B < 3 ||
    state.E < 0 ||
    (!state.designerTools?.installationType && (state.W <= 2 * state.T || state.H <= 2 * state.T))
  )
    throw Error('الأبعاد الأساسية للتصميم غير صالحة.');
  if (state.autoEdgeVersion !== undefined && state.autoEdgeVersion !== 1)
    throw Error('إصدار اقتراح الشريط غير مدعوم.');
  if (state.interiorVersion !== undefined && state.interiorVersion !== 1)
    throw Error('إصدار تقسيمات داخلية غير مدعوم.');
  if (state.materialSet) validateMaterialSet(state.materialSet);
  if (state.accessorySet) validateAccessorySet(state.accessorySet);
  if (state.appearance !== undefined) validateAppearance(state.appearance);
  const ids = new Set();
  for (const p of state.panels) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      ids.has(p.id) ||
      typeof p.name !== 'string' ||
      !['side', 'horizontal', 'vertical'].includes(p.role) ||
      !['body', 'back'].includes(p.material) ||
      !['L', 'W', 'free'].includes(p.grain) ||
      !p.edges ||
      ['x', 'y', 'z', 'w', 'h', 'd'].some(
        (k) => typeof p[k] !== 'number' || !Number.isFinite(p[k]),
      ) ||
      ['w', 'h', 'd'].some((k) => p[k] <= 0)
    )
      throw Error('بيانات لوح غير صالحة.');
    if (p.woodRef) validateWood(p.woodRef);
    if (p.legRef) {
      validateAccessory(p.legRef);
      if (p.legRef.kind !== 'leg' || p.meta?.role !== 'leg')
        throw Error('إكسسوار جاهز لا يطابق نوع القطعة.');
    }
    ids.add(p.id);
  }
  const copy = structuredClone(state);
  delete copy._solvingLocks;
  delete copy._lockPrevious;
  copy.nextId = Math.max(
    copy.nextId,
    ...copy.panels.map((p) => Number(p.id.match(/^FP(\d+)$/)?.[1] || 0) + 1),
  );
  if (copy.partSettings) {
    if (typeof copy.partSettings !== 'object' || Array.isArray(copy.partSettings))
      throw Error('إعدادات القطع غير صالحة.');
    Object.values(copy.partSettings).forEach(validatePartSettings);
  }
  validateLayout(copy);
  if (copy.layout)
    copy.nextId = Math.max(
      copy.nextId,
      ...[...copy.layout.boards.map((p) => p.id), ...Object.values(copy.layout.partIds)].map(
        (id) => Number(id.match(/^FP(\d+)$/)?.[1] || 0) + 1,
      ),
    );
  return copy.layout ? resolveFreeLayout(copy) : copy;
}
export function createFreeContext(input) {
  const freeState = input.layout ? resolveFreeLayout(input) : clone(input);
  function freeDerived(p) {
    return decorateWood(
      freeState,
      deriveFreePanel(
        freeState,
        input.layout ? freeState.panels.find((q) => q.id === p.id) || p : p,
      ),
    );
  }
  function freeDimensions(p) {
    let q = freeDerived(p);
    if (q.cellId || q.templatePart || q.meta?.role) return dims(q);
    if (q.role === 'side') return [q.h, q.d, q.w];
    if (q.role === 'horizontal') return [q.w, q.d, q.h];
    return [q.h, q.w, q.d];
  }
  function freeCut(p) {
    let [L, W, T] = freeDimensions(p),
      e = p.edges || {};
    return [
      freeRound(L - freeState.E * (+!!e.top + +!!e.bottom)),
      freeRound(W - freeState.E * (+!!e.left + +!!e.right)),
      freeRound(T),
    ];
  }
  function freeValidate() {
    const a = freeState,
      problems = [],
      parts = a.panels;
    for (let k of ['W', 'H', 'D', 'T', 'B', 'E'])
      if (!Number.isFinite(a[k]) || a[k] < (k === 'E' ? 0 : 1))
        problems.push('قيمة غير صالحة: ' + k);
    if (
      a.W < (a.designerTools?.installationType ? 1 : 100) ||
      a.H < (a.designerTools?.installationType ? 1 : 100) ||
      a.D < (a.designerTools?.installationType ? 1 : 100) ||
      a.W > 4000 ||
      a.H > 3000 ||
      a.D > 1500 ||
      a.T < 6 ||
      a.T > 40 ||
      a.B < 3 ||
      a.B > 30 ||
      a.E > 3
    )
      problems.push('أبعاد الوحدة أو سمك الخشب خارج الحدود المسموحة');
    if (!a.designerTools?.installationType && a.W <= 2 * a.T)
      problems.push('العرض لا يكفي للجوانب');
    let ids = new Set();
    for (let p of parts) {
      const q = freeDerived(p),
        v = [q.x, q.y, q.z, q.w, q.h, q.d];
      if (ids.has(p.id)) problems.push('كود قطعة متكرر: ' + p.id);
      ids.add(p.id);
      if (v.some((x) => !Number.isFinite(x)) || q.w <= 0 || q.h <= 0 || q.d <= 0)
        problems.push('أبعاد غير صحيحة: ' + p.name);
      const [L, W, T] = freeCut(p);
      if (Math.min(L, W, T) <= 0) problems.push('شريط الحرف أكبر من مقاس القطعة: ' + p.name);
      if (
        !isCanonicalGenerated(q) &&
        (q.x < -0.01 ||
          q.y < -0.01 ||
          q.x + q.w > a.W + 0.01 ||
          q.y + q.h > a.H + 0.01 ||
          (q.z + q.d > a.D + 0.01 &&
            !(a.backConfig?.mode === 'overlay' && q.layoutKind === 'back')) ||
          q.z < -(q.cellId && q.meta?.role === 'face' ? Math.max(a.T, q.d) : a.T) - 0.01)
      )
        problems.push('قطعة خارج الحدود الاسمية للوحدة: ' + p.name);
      if (
        p.role === 'side' &&
        Math.abs(q.w - a.T) > 0.01 &&
        p.material === 'body' &&
        !p.customThickness
      )
        problems.push('تحذير: سمك الجنب مختلف عن السمك العام: ' + p.name);
      if (
        p.role === 'horizontal' &&
        Math.abs(q.h - a.T) > 0.01 &&
        p.material === 'body' &&
        !p.customThickness
      )
        problems.push('تحذير: سمك الرف مختلف عن السمك العام: ' + p.name);
      if (
        !p.templatePart &&
        p.role === 'vertical' &&
        p.material === 'back' &&
        Math.abs(q.d - a.B) > 0.01
      )
        problems.push('تحذير: سمك الظهر مختلف عن الإعداد العام: ' + p.name);
    }
    for (const p of parts) {
      const w = woodFor(a, p);
      if (w && Math.abs(freeDimensions(p)[2] - w.T) > 0.01)
        problems.push('سمك ' + p.name + ' لا يطابق الخامة ' + w.code + ' (' + w.T + ' مم).');
    }
    for (const p of parts)
      try {
        machiningForPart(a, p, freeDimensions(p));
        jointForPart(a, p);
      } catch (e) {
        problems.push(e.message);
      }
    if (a.accessorySet)
      try {
        accessoryBill(a, parts);
      } catch (e) {
        problems.push(e.message);
      }
    return [...new Set(problems)];
  }
  function freeCollisionWarnings() {
    const panels = freeState.panels.map(freeDerived),
      warnings = [];
    for (let i = 0; i < panels.length; i++)
      for (let j = i + 1; j < panels.length; j++) {
        const a = panels[i],
          b = panels[j];
        if (
          !isGrooveJoint(freeState, a, b) &&
          !isGeneratedJoint(a, b) &&
          ['x', 'y', 'z'].every(
            (axis, k) =>
              Math.min(a[axis] + a[['w', 'h', 'd'][k]], b[axis] + b[['w', 'h', 'd'][k]]) -
                Math.max(a[axis], b[axis]) >
              0.01,
          )
        )
          warnings.push(
            `تداخل فعلي بين ${a.name} (${a.id}) و${b.name} (${b.id})؛ عدّل الأبعاد أو الموضع قبل التصنيع`,
          );
      }
    return warnings;
  }
  return { freeDerived, freeDimensions, freeCut, freeValidate, freeCollisionWarnings };
}
export function calculateFreeDesign(input) {
  const c = createFreeContext(input);
  return {
    parts: (input.layout ? resolveFreeLayout(input).panels : input.panels).map(c.freeDerived),
    issues: c.freeValidate(),
    collisions: c.freeCollisionWarnings(),
    cuts: (input.layout ? resolveFreeLayout(input).panels : input.panels).map((p) => ({
      id: p.id,
      final: c.freeDimensions(p),
      cut: c.freeCut(p),
    })),
  };
}
