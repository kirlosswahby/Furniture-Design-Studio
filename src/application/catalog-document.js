import { stockIdentity } from '../domain/material-catalog.js';
import { defaultBindFree, defaultBindCabinet } from '../engine/material-binding.js';
/** Refresh prices only for a newly issued document; never apply to captured orders. */
export function catalogDocument(input, catalog) {
  const doc =
    input.documentType === 'free'
      ? { documentType: 'free', state: defaultBindFree(input.state, catalog) }
      : defaultBindCabinet(input, catalog);
  function refresh(v) {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(refresh);
    if (v.code?.startsWith('MAT-') && v.core) {
      const now = catalog.woods.find((w) => w.code === v.code);
      if (now && stockIdentity(now) === stockIdentity(v)) return structuredClone(now);
    }
    if (v.code?.startsWith('ACC-') && v.kind) {
      const now = catalog.accessories.find((a) => a.code === v.code);
      if (
        now &&
        ['kind', 'lengthMm', 'color'].every((k) => now[k] === v[k]) &&
        JSON.stringify(now.mounting) === JSON.stringify(v.mounting)
      )
        return structuredClone(now);
    }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, refresh(x)]));
  }
  return refresh(doc);
}
