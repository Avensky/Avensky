# Sweetwater northern lane-group transitions (held)

Continuation of the coordinated native port fit at
`876e8a200570306258560abeeb11c76c3fec685b`. Neither the separate candidate
layout nor these adapters are installed in the regional world. Do not merge
or deploy this draft.

## Exact-width northern adapter candidate

Use the same real retained cuts and four-lane centreline pair as the preceding
fit. Read the actual two-lane companion branch's mouth, tangent and shoulder
from the projected reference rather than assuming a symmetric six-lane
carriageway. Keep four through-lane centres at fixed 3.65 m spacing; expand
one landward auxiliary lane at a time using quintic easing. The SB opens
two, the NB drops the outside lane and then the next one. The native
boundary's asymmetric shoulders are preserved, and the local six-lane
group is 27.9 m including two 3 m shoulders.

| | SB (from native north) | NB (to native north) |
|---|---:|---:|
| Retained road and row | i5-south-1, 53 | i5-north-5, 14 |
| Length | 340.04 m | 328.37 m |
| Each taper length | 78.21 m | 75.52 m |
| Fully opened intermediate lane interval | 23.80 m | 22.99 m |
| Native outside shoulder | 1.65 m | 1.90 m |
| Fitted physical triangles | 156 | 146 |
| Source-to-fitted plan error | 34.27 mm | 34.19 mm |
| Source-to-fitted surface error | 3.69 mm | 2.80 mm |
| Guide footprint samples | 5,409 | 5,334 |
| Missing samples after explicit boundary probe | 0 | 0 |
| Samples requiring 0.1 mm inward boundary probe | 0 | 20 |
| Maximum sampled guide height discrepancy | 3.66 mm | 2.76 mm |

Taper lengths are provisional game-design values, not a road-design
standard or validated speed envelope. The candidate builds 26 explicit
directed guide segments per carriageway. Internal transition vertices
are shared at coincident points; the four direct through routes and
the outer through lane's routes to both auxiliaries (reverse for NB)
are reachable without illegal direction reversal. These are candidate
per-lane graph links, not the installed navigation file or a native
car passing those links. Lane changes from the other through lanes
remain for integration with the full route graph.

The production South Bay road fitter pins the taper window boundaries.
One two-column firm pavement grid per direction uses those retained rows,
as does the outside barrier guide; this avoids independent rounding at
internal taper knots. The terrain-patch contact screen uses actual
normalized triangles, not raw guide elevations. The 20 NB external-end
samples which rounded off the exact boundary are separately reported,
not claimed as exact contact. The future installed seam must pass
physical replay with the adjacent road. Barrier guide positions are
not an installed guardrail, fill, or retaining structure.

Both raw and fitted-row full-width ribbons have no mutual overlap and
no significant insufficient vertical clearance with other retained
South Bay road ribbons. Both report the same 0.001019 m² contact at the
NB reference branch seam, where outer edge mismatch is 0.306 mm
(SB 0.046 mm). This residual is explicitly retained, not a clean
zero-overlap assertion. It still needs a shared exact installed seam
and screening against retained regional objects and infrastructure.

## Verification and remaining blockers

Run from repository root with Node 24:

- `node scripts/audit-sweetwater-northern-auxiliaries.mjs` — source-only
  metrics above and the retained overlap residual.
- `node --test --test-concurrency=1 frontend/tests/binational-sweetwater-northern-auxiliaries.test.mjs frontend/tests/binational-sweetwater-regional-ports.test.mjs frontend/tests/sweetwater-reference-plan.test.mjs frontend/tests/sweetwater-mound-footprints.test.mjs`
  — **16/16 passing** locally.
- The focused checks run before the full regional export check in World
  Builder placement CI, without removing or relaxing that check.

The preceding commit's World Builder placement run **49943051262**
(job 153935883197) failed at
`node scripts/build-binational-practice.mjs --check`:
`Layout limit: 30720 shapes (this layout uses 31997)`.
The same failure was reproduced in this run. The preceding regional source
contract tests reported 99 passes, one skip; 4 other workflows passed.
The separate Three Cities server job passed installed South Bay native
BRZ replay, **not** replay over this new candidate. Keep the production
shape cap and existing assets intact. A local exact grid consolidation
experiment freed only 78 triangles, insufficient for the 1,277-shape
overage (and final reserve); it was not committed. Resolve the budget
within the affected source geometry / validated equivalent compaction,
not by raising limits or degrading unrelated districts.

Still held: five unresolved regional road ports, rail and river
reconciliation (prior audit), the downstream E Street directed braid and
contiguous two-bank trails, dry-end fill and rail bridge, synchronized
regional placement, paint, rails, authoritative colliders and navigation,
production shape budget, every directed native movement including both
native adapters, and same-revision overhead and oblique **runtime**
images against the user reference. No runtime comparison was produced
in this pass; do not mistake this source-only integration step for it.
