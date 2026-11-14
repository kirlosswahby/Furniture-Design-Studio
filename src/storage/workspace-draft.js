import { validateFreeData } from '../engine/free-designer.js';
const key = 'furnitureStudioWorkspaceDraftV1';
export function workspaceDraft(repository) {
  let previous = '',
    blocked = false;
  return {
    read() {
      try {
        const d = repository.readJson(key, null);
        if (!d) return null;
        if (d.version !== 1 || !d.state) throw Error('مسودة غير مدعومة.');
        if (d.camera && ['yaw', 'pitch', 'zoom'].some((k) => !Number.isFinite(d.camera[k])))
          throw Error('كاميرا المسودة غير صالحة.');
        if (
          d.view &&
          ['hiddenIds', 'openedIds'].some(
            (k) =>
              d.view[k] !== undefined &&
              (!Array.isArray(d.view[k]) || d.view[k].some((v) => typeof v !== 'string')),
          )
        )
          throw Error('إعدادات عرض المسودة غير صالحة.');
        if (d.editingId !== undefined && d.editingId !== null && typeof d.editingId !== 'string')
          throw Error('تعريف المسودة غير صالح.');
        d.state = validateFreeData(d.state);
        return d;
      } catch (e) {
        blocked = true;
        throw e;
      }
    },
    write(data) {
      if (blocked)
        throw Error('المسودة السابقة غير صالحة؛ احتفظ بنسخة JSON قبل متابعة جلسة جديدة.');
      const text = JSON.stringify(data);
      if (text !== previous) {
        repository.writeJson(key, { version: 1, ...data });
        previous = text;
      }
    },
  };
}
