# v1.19.0 — Design tools linked to manufacturing

- Persistent support-bound clear-width/height locks; redistribute unlocked openings on resize and reject inconsistent constraints without committing the preview.
- Actual closed-part surface measurements and previewed movement of part B through the existing geometry editor.
- Independent cell-component library with JSON backup, proportional shelf arrangements, equipment and internal drawer configurations. Instances inherit the target unit's material thicknesses.
- Parametric left/right mirroring of actual parts, source-template subdivisions, supports, hinges, band edges and equipment. Explicit or derived machining prevents automatic mirroring; no vendor hole patterns are guessed.
- Internal drawer boxes behind retained hinged fronts, using the existing drawer generator and explicit user side/door allowances. Include their boards, slides, material references and motions in existing outputs.
- Real filler/end-panel/shared-plinth project units in rooms, with exact physical dimensions, ordinary cuts/materials/nesting and explicit project-only front-plinth replacement. Undo retains captured orders.
- Part trace between current design, captured order rows and actual sheet placements; stale revisions remain visible rather than refreshing old orders.
- Atomic, ordered grain-matched front strips on one sheet, including kerf, rotation and guillotine cut-tree validation. Never silently break a group that cannot fit.
- Protected advanced envelopes: free15, library8, project11. Preserve older readers/producers when features are absent; native unit12 remains unchanged.
- Preserve v1.18.4 and earlier artifacts and all preliminary workshop pilots. No new runtime dependency, supplier certification, drilling standard or workshop release.

[Arabic guide, exact UI locations, verification and limitations](docs/DESIGNER_v1_19_0_AR.md).
