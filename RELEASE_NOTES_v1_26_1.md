# v1.26.1 — Manufacturing display units and cut dimensions

- Add a remembered mm/cm display selector beside manufacturing cut-list controls. Order rows, layout headings/cut steps, piece trace, manual rotation/edge previews, costing length descriptions and both print paths use one shared formatter.
- Every nested piece carries a bold raw-cut size below code/name, following the displayed horizontal/vertical axes. Narrow labels can rotate for readability; clipping, wrapping and full tooltips keep content inside each part.
- Portrait page rotation affects dimension labels once, without altering physical placements, grain, kerf, edge-band deductions or source/captured data.
- Machine settings, stock input, drilling and machine CSV remain explicitly in millimetres. Area and band-price quantities retain square metres/metres. Supplier catalogue names remain literal.
- No calculation equation, saved-order schema, project envelope or existing manufacturing rule changed. v1.26.0 is preserved byte-for-byte.
- See [Arabic guide and actual gates](docs/MANUFACTURING_UNITS_v1_26_1_AR.md). Final Windows/Linux gates passed:1236 unit tests,1738 browser checks and21 direct-file offline gates on each platform.
