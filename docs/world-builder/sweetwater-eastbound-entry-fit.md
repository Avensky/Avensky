# I-805 NB → SR-54 E right-loop candidate — held

Continuation from draft PR #661 revision
`1d5d8ec75ccf38e33599d46140ca4e07d010df20`.
**Source-only regional alternative, NOT an accepted reference match.
Do not merge, activate or deploy.**

The preceding [shared eastbound exit fit](sweetwater-eastbound-exit-fit.md)
reconnected SR-54 E → I-805 NB for both I-5 approaches. The original
I-805 NB entry loop then conflicted with the new carrier by 246.027 m²
of insufficient vertical clearance. This pass constructs a provisional
right-hand receiving loop using the real native origin and unchanged
four-lane shared carrier. It preserves the previous NB exit and I-805
SB exit, the local central flyovers, dry approach geometry, water and
cycleway source candidates, and the western bank pair.

## Fit and explicit footprint limitation

The old ramp `ramp-i805-sr54-3` begins at
`i805:forward:807.6317`. Its native source prefix through row 11
(station 72.2 m) is retained exactly, including the original
junction. The old receiving node is displaced by the replacement
carrier. The new candidate joins a right auxiliary port at carrier
row 208, station 232.746 m, **after** the preceding exit split at
station 86.015 m. Three explicitly recorded local waypoints enable
a right turn around the new exit and a grade-separated return.
All four pieces use the same quintic port fitter, with exact
position, normal, curvature, grade and widths at each seam.

| Candidate piece | Length (game m) | Min radius (m) | Max grade |
| --- | ---: | ---: | ---: |
| Native prefix to southern loop | 200.919 | 47.165 | 6.892% |
| Western return | 115.280 | 46.764 | 3.500% |
| Elevated northeast return | 125.276 | 47.619 | 3.500% |
| Right receiving connection | 99.661 | 46.461 | 7.118% |
| **Replacement tail** | **541.135** | **46.461** | **7.118%** |

The original replaced tail is 211.500 m. The candidate is **2.56×
as long**, with a wider southern loop and an additional grade-separated
self-crossing. This is a consequential regional design choice, not
proof of the expected regional footprint. It is held as a feasible
source alternative for further compact fitting or comparison; the
final runtime must not be accepted on this basis alone. The original
native prefix contains the existing tight tangent transition near
rows 9–10; this new fit does not repair that retained transition.

A direct shared-carriageway tie preserving the old receiving junction
was screened first: the native east-4 logical start yielded about
55 m minimum radius and 547 m² water overlap. Earlier ports likewise
failed radius and/or water constraints; the dry accepted earlier
row 5 still had 181.8 m² conflict against the old entry. A three-piece
right return also crossed the carrier at inadequate separation.
A left-hand alternative would change the receiving side and the
sampled three-piece fits did not reach the earlier carrier port.
The selected four-piece right-hand alternative preserves the native
receiving side and all existing directed junction IDs outside the
held replacement, but still needs footprint refinement.

## Lane and physical source

The right shoulder eases toward the receiving seam over 55 m.
At the seam the four through lanes and incoming independent lane
share coincident pavement edges. The auxiliary narrows only as a
merge taper over 75 m, not by compressing a through lane. The
source lane guide shifts from the full-width auxiliary center into
the rightmost through lane over 80.894 m, before the unchanged
native east-4 row 7. All through lanes retain 3.65 m widths.

The source graph keeps every prior eastbound through/exit path and
adds a path from the retained I-805 NB entry into the retained
rightmost SR-54 eastbound lane. It does not introduce a wrong-way
path to the upstream NB exit. It **does not** claim immediate access
from that entry to all four lanes before the native boundary, nor
native movement replay. The merge guide's minimum measured
trajectory radius is 78.515 m.

| Measured source result | Value |
| --- | ---: |
| Maximum cross-section seam residual | 1.61e-13 m |
| New guide inboard contact probes | 4,893 |
| Missing probes | 0 |
| Max contact residual | 7.423 mm |
| Gross solid pavement triangles (all eastbound parts) | 628 |
| Raw/packed water envelope intersections | 0 m² |
| Raw/packed crest overlaps with either low trail | 0 m² |
| Raw/packed protected native conflicts > 0.001 m² | none |
| Raw/packed retained core conflicts | none |

Each new guide is probed on the **owned packed physical road level**.
A single global top-surface land survey is not valid at stacked
crossings. The full-width raw and packed ribbon screens separately
measure those vertical separations. The minimum packed deck-to-deck
gap at the new loop's crossing of the NB exit is **6.026 m** (only
0.076 m above the 5.95 m provisional screen), and the loop's own
stacked return has 6.672 m minimum deck separation. The right
receiving seam has a tiny 0.000104 m² insufficient-clearance sliver
from the packed fit, explicitly reported. These measurements do not
prove that final bridge supports, guardrails, vehicle swept volumes
or native colliders clear the lower road.

The old eastbound carrier's open reserve remains. The new loop
emits **no fill strips**; its support intervals are conservatively
reserved open pending final structure ownership. The four upper-loop
reservations are deliberately deferred from the old base-restoring
raster: applying that operation across a lower supported road
would erase its embankment. The regression verifies that the
lower auxiliary approach retains its supporting terrain under
one actual stacked crossing. This is not an integrated terrain
export; final fill toes, pier placements and lower-road ownership
need new layered verification. Exterior packed edge guides are
available; no rail is generated across the receiving seam.

The previous NB entry is now present in the held source graph.
The remaining **missing source movement** is
`ramp-i805-sr54-4` (I-805 NB → SR-54 W). Both native entry
acceptance and the expanded regional loop's footprint remain held.

## Verification and follow-up

- Parent `1d5d8ec7`: [World Builder placement run 49975868770](https://github.com/Avensky/Avensky/actions/runs/49975868770),
  placement job 154045040441: **39/39 focused source tests passed**.
  The full production export still failed at
  `Layout limit: 30720 shapes (this layout uses 31997)`.
  Job 154045040845 passed the existing installed South Bay BRZ
  replay; the four other workflows passed. This was not a replay
  of the held Sweetwater candidate.
- `node scripts/audit-sweetwater-eastbound-entry.mjs` prints the
  provisional shape/width/grade, exact native cuts and seams,
  per-level probe results, raw/packed intersection screens, open
  and deferred support reservations, and remaining movement.
- Local: **44 passed, 0 failed** using `node --test --test-concurrency=1`
  over the new entry, exit, eastern adapters, regional waterway,
  northern auxiliaries, regional ports, reference plan, mound
  footprints, and road earthwork profile tests (five new tests).
- CI runs the expanded held source preflight before the unchanged
  full regional export gate. No cap or release gate was relaxed.

Next: refine the enlarged right receiving loop against the native
regional footprint and resolve the remaining westbound entry;
continue real rail and south I-5/E Street port ties and both Bayside
trail endpoints. Then precise world ownership, synchronized
structure/land/road/paint/navigation/collider export, shape budget,
native replay of every movement and transition, and actual overhead
plus oblique regional runtime comparison are required. No candidate
game-render image or native movement replay exists on this revision.
