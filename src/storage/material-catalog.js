import {
  catalogKey,
  initialCatalog,
  validateCatalog,
  saveCatalogItem,
} from '../domain/material-catalog.js';
export function materialCatalog(repository) {
  return {
    read() {
      return validateCatalog(repository.readJson(catalogKey, initialCatalog()));
    },
    save(kind, item, code) {
      const next = saveCatalogItem(this.read(), kind, item, code);
      repository.writeJson(catalogKey, next);
      return next;
    },
    import(text) {
      const data = JSON.parse(text);
      if (![1, 2, 3].includes(data.materialsVersion)) throw Error('نسخة كتالوج غير مدعومة.');
      const checked = validateCatalog(data.catalog);
      repository.writeJson(catalogKey, checked);
      return checked;
    },
    export() {
      return JSON.stringify(
        { materialsVersion: this.read().version, catalog: this.read() },
        null,
        2,
      );
    },
  };
}
