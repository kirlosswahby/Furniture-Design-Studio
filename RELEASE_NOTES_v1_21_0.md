# Furniture Design Studio v1.21.0

- One unit-editing workspace: remove the original-template modal and its entry point; retain the existing parametric engine and native field handlers through an isolated synchronous UI adapter.
- Place native opening widths, tier/column topology, source shelf counts/depth/positions/clear gaps and redistribution in the existing addition/division section. Existing cell-equipment controls remain in cell settings.
- Place contextual desk body/back/base configuration and rear-rail height under assembly; bank width/equipment/drawer settings retain their existing cell editor.
- Place global source manufacturing defaults under assembly with explicit scope and retained per-cell overrides, while body/back/material settings retain their existing single control locations.
- Unify manufacturing-default save/apply with the workspace preferences path, retaining an explicit compatibility path for older native preferences. No unit data-format bump or equation change.
- Add Delete selected to the 3D toolbar, invoking the same confirmation, preview and undo operation as the existing deletion button.
- Preserve v1.20.0, historical references and captured orders. No automatic dimension or topology migration.

See [Arabic guide and actual validation](docs/UNIFIED_SETTINGS_v1_21_0_AR.md).
