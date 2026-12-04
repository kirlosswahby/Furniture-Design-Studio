# v1.25.0 — Manufacturing cost and factory edge review

Adds an order-scoped material/cost summary and band catalogue, factory-local isolated edge editing with atomic project/new-order review and automatic validated offline nesting, new-shelf exposure repair preserving manual flags, clipped two-line sheet labels and bold general-manufacturing heading. A bounded advanced bottom-row candidate retains other placements and never accepts added boards/cuts or a worse plan.

See [Arabic locations, compatibility, measured compaction and gates](docs/MANUFACTURING_v1_25_0_AR.md). Catalogue4 and project15 protect new metadata; old formats and v1.24.0 remain. Runtime6eaee53d3ec016727335e21e9cf69654001bbd66 passed Windows/Linux CI47402511847: each1203 unit tests,1556 browser checks,18 direct-file gates, plus318-case independent engineering and90-case nesting audits. See release-gates JSON for actual job IDs and counts.
