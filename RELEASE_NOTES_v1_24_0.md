# v1.24.0 — Repeated-piece nesting candidate

- Additional bounded corner-grid candidates in advanced optimization, after the original search and only within its remaining time budget.
- Exact original piece codes, material/grain/rotation/stock constraints, raw cuts and kerf retained; actual guillotine cut trees validated before acceptance.
- Fast search and saved-data formats unchanged. Existing v1.23.1 includes opening/default-bottom/shelf fixes and is retained byte-for-byte.
- Actual benchmark: see [Arabic report](docs/REPEAT_NESTING_v1_24_0_AR.md) and [machine-readable results](docs/experiments/repeat-nesting-results.json). No sheet-count savings claimed.
- Final platform gates will be recorded in the report after the exact runtime commit finishes Windows/Linux CI.
