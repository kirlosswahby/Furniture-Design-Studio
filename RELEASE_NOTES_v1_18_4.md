# v1.18.4 — Manufacturing Preflight phase 1

- Isolated cutting/clearance/closed-display audit before new manufacturing orders; consume the same prepared snapshot for issued cuts and preserve all existing equations.
- Measure physical gaps, including non-overlapping but undersized clearances. Validate raw/finished dimensions, band axes, material thickness and identities.
- Revalidate complete guillotine plans before sheet printing/export; stale physical settings require repacking, while search quality/price alone do not invalidate a plan.
- Keep editing, saving, undo and generic accessories without supplier/drill patterns available. Preserve captured orders and JSON formats.
- Correct reproduced active-order selection drift after issuing a new order beside an existing one.
- Preserve v1.18.3 HTML and the three engineering-only workshop pilots unchanged.

[Arabic report, scope, tests and limitations](docs/MANUFACTURING_PREFLIGHT_v1_18_4_AR.md).
