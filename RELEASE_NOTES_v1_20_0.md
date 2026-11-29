# Furniture Design Studio v1.20.0

- Explicit zero rear-contact defaults for current UI originals; editable interior rear gap, independent of front recess and drawer clearances.
- Owner-approved upgrade of saved units, library entries, project current units and workspace draft, with verified original-data backup, per-document failure reporting and immutable captured orders. Matching draft revisions follow the migration; pre-existing stale drafts remain stale.
- Source-aware cell edits preserve original hinge/door identities and source settings. Ownership matching avoids adjacent overlay fronts. Source regeneration cannot resurrect fronts/boxes owned by free equipment; unrelated manually hidden parts remain independent.
- Native opening metadata supports source edits after opening/reclosing a cell without recreating manufacturing equations. Blind fixed fronts/fillers are not cells; the access-door hinge honors its own existing part setting.
- Point-to-point wood measurement on the existing Canvas view, live millimetres, corners/midpoints/surface picking, direct/X/Y/Z, Esc and retained surface tool. No manufacturing mutation; accessories and open/exploded geometry are excluded.
- Body versus actual closed wooden overall depth input. Individual front/back geometry determines the difference; handles are excluded. Canonical D remains body depth. Fixed geometry that prevents the requested overall size is reported.
- New optional manufacturing settings use unit14/library10/project13/free17; older files remain readable. v1.19.3 HTML remains unchanged.

See [Arabic use, upgrade, integration review and actual verification](docs/DESIGN_SYNC_v1_20_0_AR.md).
