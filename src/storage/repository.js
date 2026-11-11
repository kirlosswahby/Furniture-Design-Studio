/** Legacy keys intentionally preserved for browser upgrades and JSON interoperability. */
export const storageKeys = Object.freeze({
  units: 'furnitureStudioV06',
  library: 'furnitureStudioCustomLibraryV1',
  projects: 'furnitureStudioProjectsV1',
  free: 'furnitureStudioFreeDesignerV1',
  preferences: 'furnitureStudioPreferences',
});
export class StorageError extends Error {
  constructor(operation, key, cause) {
    super(
      `تعذر ${operation === 'read' ? 'قراءة' : 'حفظ'} البيانات المحلية (${key}). احتفظ بنسخة JSON ولا تمسح التخزين.`,
      { cause },
    );
    this.name = 'StorageError';
    this.key = key;
    this.operation = operation;
  }
}
/** Inject a Storage-compatible object or a lazy browser provider; no browser imports. */
export function createStorageRepository(provider) {
  const storage = () => (typeof provider === 'function' ? provider() : provider);
  return {
    readJson(key, fallback = null) {
      try {
        const raw = storage().getItem(key);
        return raw === null ? structuredClone(fallback) : JSON.parse(raw);
      } catch (error) {
        throw new StorageError('read', key, error);
      }
    },
    writeJson(key, value) {
      try {
        const raw = JSON.stringify(value);
        storage().setItem(key, raw);
        if (storage().getItem(key) !== raw) throw Error('Storage verification failed');
      } catch (error) {
        throw new StorageError('write', key, error);
      }
    },
    readCollection(key) {
      const value = this.readJson(key, []);
      if (!Array.isArray(value)) throw new StorageError('read', key, Error('Expected collection'));
      return value;
    },
    writeCollection(key, value) {
      if (!Array.isArray(value)) throw new StorageError('write', key, Error('Expected collection'));
      this.writeJson(key, value);
    },
  };
}
