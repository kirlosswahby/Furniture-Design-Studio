# v1.19.1 — Adjustable drawer-bottom grooves

- Add explicit grooved drawer bottoms with editable penetration,8mm initial value, independently from the cabinet-back groove. Keep underside mounting and the legacy inside mode unchanged.
- Apply real four-edge allowances in cabinet, desk-bank, free-cell and internal-drawer generators; render routed host wood and record groove width/depth/height/inside face in manufacturing operations.
- Exempt only matching, bounded drawer-bottom/host groove contact from collision checks. Preserve bottom raw-cut band deductions, material grouping and nesting.
- Add controls to drawer cell settings, internal drawers behind doors and native manufacturing/desk settings. Preserve effective values across JSON and undo/redo.
- New grooved documents require unit13/free16/library9/project12 or component2 envelopes. Previous files keep their original calculations until explicitly converted; captured orders and v1.19.0 HTML are unchanged.

[Arabic guide and actual test gates](docs/DRAWER_BOTTOM_v1_19_1_AR.md).
