# Furniture Design Studio — Development Guide

## Purpose and scope

Develop Furniture Design Studio into a reliable, practical product suitable for future commercial distribution. Act as an engineering partner: inspect evidence, challenge assumptions, recommend better solutions, and improve architecture, features, usability, and performance when justified. This is a development guide, not a freeze on the existing implementation.

This root guide applies throughout the repository, starting with the structured v1.0.14 project. Explicit owner instructions for the current task take precedence over this guide; a review-only or documentation-only request does not authorize program changes. Respect higher-priority platform instructions. Keep this guide aligned with the actual repository as it evolves.

## Core principle: one coherent design

Dimensions, divisions, physical part geometry, interactive 3D, cutting/manufacturing output, and saved projects must remain consistent. Relevant edits must propagate to dependent results. Rendering and manufacturing should consume the same calculated geometry; do not duplicate manufacturing equations in the renderer. Display-only actions, such as camera movement, hiding parts, or opening a door, must not change manufacturing dimensions.

A visually correct scene is not proof of correct cutting dimensions or assembly. Conversely, matching the previous implementation proves compatibility, not necessarily correctness; use independent calculation checks too.

## Source of truth and current project map

Inspect the current code, tests, `package.json`, and relevant documentation before planning changes. The following map describes the structured project through v1.14.0 and may evolve:

- `src/domain/`: design data, defaults, templates, numeric helpers, and compatibility normalization.
- `src/engine/`: cabinet/desk generation, part dimensions and codes, nesting, and free-designer calculations. Keep it independent of the DOM, UI, rendering, and storage.
- `src/application/`: document preparation, template initialization, history, and application operations.
- `src/rendering/`: 2D/3D projection and display behavior, using calculated parts.
- `src/storage/`: persistence adapters and backup parsing/compatibility.
- `src/platform/`: platform-specific file and runtime integration.
- `src/ui/`, `src/index.html`, and `src/styles.css`: screens, editing controls, styles, and orchestration.
- `tests/`, `scripts/`, and `.github/workflows/`: regression fixtures, automated checks, building, and CI.

Develop from structured source. The standalone HTML in the repository root and `dist/` is generated distribution output: regenerate it through the build rather than editing it directly. Preserve designated historical reference artifacts unless their replacement is explicitly authorized. See `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, and `docs/VALIDATION.md` for context; reconcile any outdated descriptions with the code rather than perpetuating them.

Keep calculations repeatable and independent of whichever document is open. Do not switch or mutate the active editor just to calculate another unit's manufacturing output. Prefer explicit inputs over hidden dependencies on shared state or creation order.

## Delivery, platform, and data compatibility

- Preserve a self-contained HTML deliverable that runs locally in modern Chrome without internet or a server, unless the owner explicitly authorizes a different requirement. Bundle necessary runtime assets; avoid CDN dependencies. Development tools, build steps, and test servers may use multiple files and internet access without changing the user's offline runtime requirement.
- Keep the path to a future Windows application open through suitable platform/storage boundaries. Do not mandate a particular desktop framework now; evaluate alternatives when that phase is authorized.
- Preserve existing units, projects, custom libraries, free designs, per-part settings, and manufacturing-order references. When formats evolve, use versioned migrations or compatible readers and test representative older files.
- Treat storage keys and backup-envelope versions as compatibility contracts, not permanent bans on change. An application version bump alone does not require a data-format bump. Report corrupted or unsupported data clearly; do not silently replace it with empty data or discard fields.
- Maintain meaningful version history, document important changes, and keep a practical rollback/backup path. Never expose secrets or user project data in commits or test fixtures; use synthetic or owner-approved examples.

## Manufacturing correctness

Manufacturing output is production-critical: errors can waste material or produce parts that do not fit. Check relevant dimensions, material thicknesses, edge-band deductions, clearances, grooves, drawer boxes/slides, door mounting/hinges, shelf positions, grain, and sheet layouts. Do not infer that this validates physical strength, tooling, or installation specifications.

- Validate relevant overlaps, limits, clearances, duplicate IDs, and per-piece overrides. Preserve traceability between parts, orders, and nesting placements. If an ID scheme must evolve, provide an explicit compatibility/mapping strategy.
- Values such as 18 mm body material, 8 mm back, 1 mm edge band, 3 mm kerf, 8 mm groove depth, 2 mm door gap, 3 mm drawer-front gap, 12.5 mm slide clearance per side, and 30 mm rear drawer clearance are historical examples, not mandatory global rules. Current settings, hardware specifications, and explicit owner choices govern. Do not silently overwrite configurable values.
- Preserve units, orientation conventions, precision, and tolerances during behavior-preserving refactoring. Distinguish numerical comparison tolerance, display rounding, and actual manufacturing clearance; document intentional changes rather than mechanically forcing them to one value.
- When a basic assembly rule is ambiguous or a proposed change alters manufacturing intent, explain the reason, alternatives, and impact on dimensions, geometry, cutting, and existing projects before implementation. Obtain the owner's decision unless the current request already clearly authorizes that specific change.

### Agreed free-designer behavior from v1.3.0

New free designs place shelves/dividers against the inner back surface (zero rear gap). Their front recess is measured from the cabinet body front and is independent of door/drawer settings. Existing saved geometry keeps its previous convention until an explicit assembly update. Shared fronts may span adjacent rectangular cell groups while retaining internal boards; batch cell editing keeps cells independent and changes only touched fields. Keep these two operations distinct.

For new free-cell settings from v1.4.0, distinguish per-edge perimeter clearance from the total gap between fronts. Split a shared external-front gap once at the supporting board centre; inset fronts in separate openings still reveal the intervening board plus each opening clearance. Hardware display meshes and routed groove display geometry must never become wooden cut-list parts or silently introduce drilling operations.

From v1.5.0, an outer free-design front owns stable support-bound region references independent of leaf subdivisions. Adding nested shelves/dividers must preserve that front; do not restore blanket rejection of equipped-cell subdivision. Keep real collision checks. Saved thumbnails must be generated with isolated render state and must not alter the active camera or design.

From v1.6.0, new-design/library entry points share the unified workspace. Preserve `sourceDocument` for imported parametric templates and use the original cabinet engine to regenerate them; do not reconstruct their equations in the renderer or silently replace source fronts with free-cell fronts. Keep source-template controls available in the workspace dialog. Original generated assemblies retain their original engine's checks; modified geometry and new free boards require free-layout collision validation. Explicit fixed/linked board sizing is separate from the manufacturing description of a fixed/adjustable shelf. Project units may contain legacy cabinet documents or typed free documents; orders must preserve captured revisions and dimensions when units change. New metadata overrides must not inject geometry.

## Engineering autonomy and decision boundaries

Proceed within the requested scope with routine fixes, compatible refactoring, UI/UX improvements, meaningful validation, tests, performance work, and justified tooling or dependency changes. Check offline packaging and commercial-license suitability when introducing dependencies. Do not introduce a new framework or dependency without a concrete benefit.

Do not request approval for every internal change or ordinary visible improvement. A focused fix restoring clearly intended behavior may legitimately correct erroneous dimensions: demonstrate the defect, add independent regression coverage, and explain the before/after effect. Do not classify every changed number as a new manufacturing rule. If the intended physical result is uncertain or competing assembly conventions are plausible, seek the product decision instead of guessing.

Ask before an unapproved change to a basic manufacturing rule, destructive or incompatible handling of user data, removal of an existing capability, or departure from an agreed product/delivery requirement. Compatible migrations, nonbreaking format evolution, and routine UI improvements do not automatically require a new approval. Avoid asking again when the owner has already authorized the specific action.

Do not rewrite the application wholesale by default. Prefer incremental changes that preserve useful behavior; propose a broader replacement only with evidence, trade-offs, and an agreed scope.

## Testing and acceptance

- Select checks proportional to the change. For calculations, geometry, persistence, manufacturing output, or substantive 3D interaction changes, add or update focused regression tests and verify affected dependencies end to end as applicable: inputs → divisions → physical parts/3D → manufacturing/export → save/reopen.
- Preserve approved reference fixtures and regression cases. Never silently delete capabilities or alter equations just to make tests pass. Update expectations only for a documented, intentional correction or approved behavior change; do not automatically regenerate the reference from the implementation being tested.
- Combine compatibility comparisons with independently calculated examples and geometric invariants. Keep tests deterministic where practical. Test counts are evidence, not a guarantee or a fixed acceptance quota.
- Read the current `package.json` for commands. In v1.0.14, use `npm ci` for setup; `npm run test:unit` for core checks; `npm run test:browser` for browser workflows; `npm run build`, `npm run check:build`, and `npm run format:check` as relevant. `npm test` runs unit and browser tests. Node.js 22+ and a Playwright browser are development requirements, not user installation requirements. See the README for browser setup and environment variables.
- For runtime or packaging changes, validate the built distribution, not only source modules: local `file://` startup, offline operation, and no missing external assets. A test server is not proof of direct-file support. Use Windows/Linux CI where applicable; distinguish passed, failed, pending, blocked, and unexecuted checks explicitly.
- Documentation-only changes normally need content, link/path, and scope review, not rebuilding HTML or rerunning the complete application suite. Run additional checks when they provide relevant evidence.

## Communication and completion

Communicate with the owner in clear Egyptian Arabic unless asked otherwise. Explain substantial changes briefly, work autonomously within scope, then report what changed, relevant test results, material limitations/open decisions, and actual deliverables. Be candid about uncertainty; never claim zero bugs.

For a runnable release, provide a verified accessible repository/download link and identify the exact HTML file to open. A path in a remote workspace is not a download on the owner's device. For review-only or documentation-only work, report that result without implying a new program release.

Proactively recommend improvements with concrete benefits and trade-offs. Update this guide when product decisions or manufacturing rules are agreed; do not use it to block justified innovation or to expand a task beyond the owner's request.

From v1.7.0, linked free dividers stop below continuous top rails, including the configured joint gap. Grooved backs may use a sufficiently deep rear rail. Cell equipment replacement must explicitly remove owned source fronts and drawer-box parts in a preview, without deleting internal shelves. Context controls must follow equipment/part type. Automatic edge banding is geometric and camera-independent, with rear frame edges unbanded for overlay backs and banded for grooved backs. Preserve manual per-edge overrides and old documents on opening; new workspace documents opt into automatic banding (layout 7, free envelope 8). Internal drawers behind a door remain a separate future feature.

From v1.8.0, editing shelf/divider depth anchors its rear plane and removes material from the front. New interior operations fit linked boards behind inset fronts plus 2 mm; fixed geometry remains explicit. Redistribution is an explicit preview, preserves existing shelf IDs and settings, and differs from ordinary leaf-only additions. Carving a drawer out of a spanning door must preserve rectangular remaining coverage or reject unsupported topology. Keep 3D visible, fold settings without resetting on render, place the piece editor above components at the left and detailed cuts below the workspace. Use layout 8/free envelope 9 for the new interior behavior.

From v1.9.0, persist the unified workspace draft separately from units, libraries and project revisions. Never silently overwrite a corrupt draft; show storage failures and preserve explicit JSON backup paths. Home resumes one designer, and a new design offers saving before replacing its draft. Library category is optional metadata. Effective cell settings must reflect saved/inherited/source values; mixed fields remain mixed and edits apply only touched fields. Batch part edits are transactional previews with one undo, preserving rear planes. The fixed isolated edge preview and enlarged dialog share one projection and edge-axis mapping, without mutating the design camera. Retain automatic banding and explicit manual overrides.

From v1.10.0, nesting consumes approved per-piece cut L/W unchanged (never deduct banding again). Keep material, thickness and stockGroup separated, honor part and sheet grain, rotation flags, trim and global per-order stock quantities. Kerf applies once to cuts; a boundary cut may overhang the stock rather than requiring a full kerf of waste. Replay full-span cuts and isolate every final part; geometric MaxRects placement alone is insufficient proof of guillotine feasibility. MaxRects supplies sequence proposals to a proof-generating guillotine decoder. Search and seeded benchmarks must retain the best valid incumbent under the documented count/area/cost comparator. The embedded Blob Worker must work offline and cancel while retaining a validated best result. Protect against stale order/settings responses. New nesting settings/layouts export project envelope 3; read earlier envelopes and reindex tree part references. Keep benchmark inputs synthetic, old nesting reference immutable, and publish measured improvements and trade-offs without claiming optimality. See docs/NESTING_v1_10_0.md.

From v1.11.0, appearance version 1 is optional visual metadata: body/front finish IDs and grainScale. Do not derive manufacturing material names, dimensions, band deductions or grain permissions from finish selection. Use physical panel axes for texture direction, local coordinates for continuity across routed tiles, and preserve transforms when opening/exploding parts. Keep collision tint, hardware and selection highlights. Appearance edits bypass topology operations and create a single undo step; ignore repeated no-op edits. Save sourceDocument.model appearance consistently with workspace appearance, retaining old finish fields and backup envelopes. Textures are original deterministic procedural samples cached locally; keep offline packaging and avoid unlicensed commercial catalogue assets. Saved thumbnails use isolated render state. Keep palettes usable in enlarged view and narrow screens.


From v1.12.0, explicit owner approval supersedes the v1.11 visual-only restriction for catalogue-bound documents. Manufacturing wood references are snapshots with stable MAT codes, core, thickness, finish and sheet grain. Default wood is brown HPL 18 mm for body/front/shelves/drawer box, brown MDF 8 mm for back/bottom; the owner's correction supersedes prior white defaults and the mistaken 8 mm HPL request. Material thickness drives assembly recalculation through the engine; individual assignments must match the physical part thickness. Use the same wood reference for rendering, cut rows and exact-SKU stock separation; never infer physical material identity from a visual sample or free-text label. Preserve legacy readers and captured orders. Refresh prices only in editing/new orders for matching physical specifications; never retrospectively change captured orders. Empty price is unknown, distinct from zero.

ACC references supply handle/hinge/slide appearance and the actual bill of hardware. Generic slides are represented by drawer-box depth, not a claim of commercially available length. Explicit fixed hardware lengths must fit; catalogue selection does not silently alter drawer clearances or introduce drilling. Keep part-vs-pair quantities distinct from project unit codes. Square cabinet legs remain 50×50 mm and require actual matching stock or an explicitly assigned ready-made leg accessory; never label them HPL 18 or silently choose a new construction. Keep catalogue export/import independent and self-contained snapshots in unit/project backups. The corrected bound desk rear rail is vertical (W−2T × railHeight × T); historical calculations/orders stay archived, and known invalid desk-rail orders require reissue before manufacture. See RELEASE_NOTES_v1_12_0.md.


From v1.13.0, the owner explicitly supersedes the all-brown defaults: brown HPL18 for fronts and plinths, white HPL18 for body/shelves/drawer boxes, white MDF8 for backs/bottoms. Material-set version2 makes plinths inherit front material and actual thickness, including a matching rear-plane update, while explicit individual wood overrides remain independent. Preserve material-set version1 calculations in historical documents; upgrade known initial group defaults in editing/new-order preparation without mutating captured orders or silently resetting custom individual references. Per-piece material changes apply immediately and transactionally; reject invalid assignments and keep inspector/render/cuts/nesting consistent. Existing fixed geometry stays explicit. New envelopes unit10/library4/project5/free11 protect these semantics. The room assembly workspace is DEFERRED by the owner: retain docs/ROOM_WORKSPACE_PROPOSAL.md as a proposal only; do not implement room UI/models/renderers or add dependencies without new authorization.


From v1.14.0, desk workshopVersion1 uses support-bound left/right bank areas plus an unequippable seating area. Preserve the original desk generator; per-bank width, mount and drawer parameters override defaults only on that bank. Report effective saved values. Shared drawer allocation treats zero/missing heights as automatic and derives net capacity from actual engine fronts; never duplicate clearance equations in UI. Older pure-engine fixtures remain authoritative for unupgraded documents.

The owner now authorizes optional vendor/user mounting specifications and validated machining. This supersedes the earlier blanket statement that catalogue selection cannot change clearances or introduce drilling, only for explicitly specified profiles: slide side/rear clearances recalculate through the existing engine; hinge cup/bar holes use supplied dimensions and shared render positions. Generic seeded accessories retain no manufacturing drill defaults. Require an identified reference and immutable physical specifications per ACC code. Manual joint relationships do not silently introduce joinery allowances, strength claims or drilling patterns.

Keep drilling U/V in final panel L/W coordinates with an explicit face; capture the derived pre-band wood cutU/cutV exactly once. Validate IDs, raw-wood bounds, thickness and same-face hole collisions. Preserve machining/joint snapshots and optional connector BOM in captured orders and validate them on import/nesting. New compatible readers accept unit11/library5/project6/free12 and catalogue version2; historical orders must not refresh. Technical drawings/assembly pictures consume the same physical parts and never alter camera or manufacturing state. Assembly steps remain advisory; no unprovided vendor patterns, CNC output or structural certification are implied. Room assembly remains deferred: retain its proposal without implementing it in this release.
