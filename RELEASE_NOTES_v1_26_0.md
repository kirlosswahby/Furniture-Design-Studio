# v1.26.0 — Facade continuity and manual nesting rotation

- New manufacturing orders capture coplanar grained fronts as an assembled two-dimensional raw-cut pattern, including actual band allowances and front gaps. Independent desk banks stay separate. Existing explicit strip groups remain authoritative.
- Rotation is available from the board's piece options. A matched group rotates atomically; all other placements remain fixed. Bounds, stock, grain, kerf, counts and a newly proved Guillotine cut tree must pass before apply.
- Optional whole-layout pin, explicit unlock and guarded one-step undo. Design geometry and captured cut dimensions are unchanged by layout rotation.
- New workshop policy keeps stock objectives first, then repeated-orientation regularity, fewer cuts and larger reusable remnants. Existing orders retain their settings; economy and the previous workshop comparator remain available.
- Reduced-trim incumbents are proved directly in the expanded root instead of first removing the extra margin. Grain display on wooden fronts uses a shared assembled origin.
- Project envelope16 protects the new captured pattern/lock semantics. Prior formats remain readable; v1.25.1 HTML is preserved byte-for-byte.
- See [Arabic guide and comparison](docs/FACADE_MANUAL_v1_26_0_AR.md). Final strict Windows/Linux CI passed: 1231 unit tests, 1644 browser assertions and20 direct-file offline gates on each platform; see the linked evidence report.
