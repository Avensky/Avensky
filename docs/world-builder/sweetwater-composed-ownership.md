# Held Sweetwater composition and regional ownership receipt

December 19, 2026. Continue draft #661 from
`2fecdd3fe615c957781d82414c7665e8ed2f1339` (the
[western distributor fit](sweetwater-western-distributor-fit.md)).
The latest pre-change World Builder placement job **155988732847**
passed 96 source geometry tests and 7 installed sign tests, but failed
the full regional export: **31,997 / 30,720 shapes**. Server job
155988732575 passed the installed BRZ replays (17/17); neither the
installed replays nor those signs cover the replacement candidate.

## One final source inventory, not another map

`buildSweetwaterOwnership` consumes the retained native road list from
the western distributor's own clearance screen. The earlier proposed
dry-tail routes and previous contact-window helper meshes are not
additional physical owners. The final graph has **614** directed guides
and the previous explicit missing-movement list is empty at source level.

- 60 distinct final road top-contact ribbons, including both northern
  adapters; 76 total candidate terrain-grid surfaces including the
  regional bed, paired bank surfaces, both low bike paths/benches and
  rail deck. The candidate bundle has 6,398 terrain triangles and
  passes the actual layout document schema in isolation.
- Of 158 adapted native roads: preserve 118 whole, replace 28 whole
  and retain exact contiguous source-row slices of 12.
- Use the saved regional authored layout and its actual navigation
  section catalog for a **road-only dry-run**. Retain complete existing
  sections by object identity. Name the removed section IDs and refit
  only the twelve retained cut sections at the exact source rows; do
  not rebuild unchanged roads or road-adjacent projects. Three saved
  catalog source-row counts differ from the current source (the
  fully replaced lower/high flyovers and E Street ramp); flag them,
  rather than implying this snapshot is the current full export.
- All structural intervals with no reviewed earthwork remain
  no-fill reservations. The retained high prefix carries the exact
  internal reference break at station 287.0124577 m, rather than
  declaring its entire length a dry mound. The short inner rail
  bridge and both central I-5 river sections retain their source
  structure intervals. The actual legacy terrain still needs to be cut.
- List 295 exact saved non-road owners for subsequent review:
  102 road-derived seam/support/grade objects, 5 road-support or
  earthwork objects, 31 rail, 75 bike, 8 waterway, and 74 regional
  land/water tiles. These are conservative **cut-or-preserve
  candidates, not a deletion list**. The retired river bridge is
  untouched; other projects and their unrelated objects are unchanged.

## All-piece geometry, actual saved and candidate triangles

The new audit tests each final road against every other final road
and the retained road ribbons. Packed screening reconstructs the
actual world coordinates of the two-column candidate/saved contact
objects (including the new cuts). It does not use a nominal deck or
the highest road at a crossing.

| Screen | Raw | Packed |
|---|---:|---:|
| Overlapping road-pair footprints | 47 | 53 |
| Nonzero below-clearance overlaps (including signal) | 7 | 12 |
| Road/rail clearance conflicts | 0 | 0 |
| Road/low-trail clearance conflicts | 0 | 0 |

The two largest overlaps are the existing at-grade E Street
signal junction, not bridge collisions. The raw new/old overlaps
are 28.218/34.785 m² with the E Street bridge and 21.457/26.554 m²
with E Street east. The actual packed/saved contact overlap areas
are 28.292 and 21.532 m². This signal still needs the actual
junction apron, directional native navigation and replay; do not
label it clear by excluding the overlap. All other individual
raw and packed conflicts are below 0.001 m²; the largest is the
0.000534 m² H Street/NB auxiliary seam. Newly composed screens
also expose the lower flyover/north adapter, south core/north
adapter and cut-slice seam slivers. Record every pair in the full
receipt (no rounding down to zero). Seven river-crossing
pieces overlap water; all remain no-fill reservations.

## Directed contact and interpolation

Earlier guide samples without source normals could produce false
off-level edge probes on two retained I-805 curves. Supply the
actual cross-section normal and offset from the same source rows
for the bank, retained native and northern auxiliary guides.
Use the triangle height closest to each guide's expected level,
never the surface highest in XZ. Persist consecutive owner IDs
for all centre samples and the exact failure samples.

| All 614 guides, including lane-change and taper edges | Probes | Missing | >10 mm residual | Max residual |
|---|---:|---:|---:|---:|
| Source knots, centre + both near-edges | 100,224 | 0 | 0 | 9.760 mm |
| Linear segment midpoints, same three offsets | 98,382 | 0 | 65 | 101.143 mm |

The seven midpoint-defect guides are the retained I-805 west
exit and north entry, retained east entry and exit, and three
northbound native straight-lane runs. Refine the actual native
navigation interpolation against the appropriate deck triangles,
not the road width or a raised collision proxy. 39 sampled edge
paths have a radius below the 45 m centreline screen, including
unchanged native loops and new adjacent transfers; this is not
native BRZ acceptance. All directed ingress, exits, merges, lane
changes, shared signals and physical steering still need native
replay.

## Budget and sign regression

| Saved layout / proposed road-only replacement | Pieces | Layout shapes |
|---|---:|---:|
| Saved installed payload | 3,461 | 30,696 |
| Remove 54 old road sections, add 72 final/cut road sections | 3,479 | 32,790 |
| Regional limits | 3,584 | 30,720 |

2,000 saved road triangles would be removed; 4,094 road triangles
added. This is **2,070 shapes over** the limit, even before new
water/rail/trail/support/guardrail owners replace old ones.
The full source export before this change already exceeds the
limit. Do not raise limits, delete unrelated objects or treat
the isolated candidate validation as a regional export.

The previous parent four-lane terminal sign choices are
superseded by the final five-lane distributor; only the final
three-plus-two direction choice and E Street non-exit merge
are carried forward. The existing planner reports **18 uncovered
regional freeway forks**, including in-scope
`sr54-west-5 > ramp-i805-sr54-8` (I-805 S).
The actual rightmost source lane has both continuation and exit
paths, so no yellow EXIT ONLY. This remains a missing guide
regression, not an installed sign. The existing eastbound
I-805 S sign also refers to the *old* path and must be reconciled
to the real new northbound exit after graph installation. Reuse
`southBayExitGuides` and its signed public lane graph; no second
generator, invented exit numbers, or hidden portal/GPS changes.
Advance/decision/gore signs and native readable clearance are
pending. Global Bay Link, recreational spurs and restricted
portal coverage remain unverified.

## Reproduction and hold

```sh
node scripts/audit-sweetwater-ownership.mjs --full > sweetwater-held-ownership.json
node --test frontend/tests/binational-sweetwater-ownership.test.mjs
```

The placement workflow saves the full receipt as
`sweetwater-held-ownership` before the existing export gate.
The draft remains held; no production build, saved map payload,
server navigation or deployment is changed by this source-only
audit. Next: resolve seam/junction and midpoint contact, then
cut/rebuild precise road-derived and regional ground/structure
owners from the final interval source within world budgets.
Actual overhead and oblique runtime reference comparisons
and complete native movement replay have **not** been produced.

Local Node 24.24.0 targeted run: **19/19** source tests passed
(including all 5 new composed-ownership tests). The additional
installed `south-bay-roadside.test.mjs` suite could not load locally
because `three` was absent from this sparse checkout; this is not
an installed sign pass. CI installs frontend dependencies before
running the sign tests. The complete new CI result is pending.
