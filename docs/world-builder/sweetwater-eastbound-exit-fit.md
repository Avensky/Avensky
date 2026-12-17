# Shared eastbound SR-54 and I-805 NB exit fit — held

Continuation from `e958ffcf31db7e7ce6b06a9d52189d73f92f3c1e`,
draft PR #661. **This is a held source candidate, not an installed
regional map or actual game render. Do not merge or deploy.**

The [previous dry-bank adapters](sweetwater-eastern-adapter-fit.md)
kept their two eastbound groups separate until almost the I-805
crossing. Reattaching the I-805 NB exit to only the right-hand group
would prohibit the other I-5 approach from reaching that movement.
This pass fits an **earlier shared four-lane carriageway** and a
full-width auxiliary exit from it, without modifying the reviewed
central flyovers, E Street premerge, western bank pair or installed
I-805 road arrays.

## Dry-bank source and real movement

The new cut rows are 603 / 266 on the existing reference I-5 S and
I-5 N (after E Street premerge) eastbound connectors, approximately
local X=190. They are after the original bridge ends, 38.0 m and
47.92 m respectively. The original core source coordinates, heights,
full shoulders and bridge intervals are unmodified before these
cuts. The new shared seam is the midpoint datum of the preceding
accepted pair at its sample row 10 (local X/Z about 249.50 / 77.92);
both C2 connectors join the two offset lane-group ports. The shared
carriageway then reaches **the same native `sr54-east-4` row 7** as
the previous fit. The downstream I-805 SB exit junction is retained.

A 75 m eased width opening on the shared carriageway provides the
fifth lane on the right. All four 3.65 m through lanes stay full
width. The approach maintains the 3 m outside shoulder while the
additional lane opens; at the fork the outer 3 m shoulder follows
the exit and the inner side is a shared edge. The four-lane through
shoulder reopens over 55 m and the one-lane exit shoulders ease to
the original 3.2 m pavement half-widths (1.375 m shoulders).
At dispatch, shared pavement width is 24.25 m; at the retained
four-lane port it is 20.6 m. The fork is a split of that exact
cross section, not two overlapping paved ribbons.

The reattached movement is `ramp-i805-sr54-6` (**SR-54 E → I-805 NB**).
It departs shared carriageway source row 85, station 86.015 m, and
reaches the original ramp's row 30, about 219.8 m along the old ramp.
Its entire native downstream suffix, including the original directed
I-805 junction `i805:forward:1027.6317`, is retained with identical
vertices, widths and grades. No retained native road arrays are
mutated. The candidate's through and exit pavements use the same
terrain-grid source and exact normalized vertices at each shared
edge, with maximum seam residual **1.61e-13 m**.

| Alignment | Length (game m) | Min radius (m) | Max grade |
| --- | ---: | ---: | ---: |
| I-5 S → shared eastbound | 59.490 | 162.124 | 0.138% |
| I-5 N → shared eastbound | 60.181 | 119.331 | 0.173% |
| Shared four-lane carriageway | 313.640 | 104.440 | 3.178% |
| I-805 NB exit reattachment | 113.223 | 62.481 | 7.900% |

The source graph includes the retained core and native suffix lane
runs, both approaches' lane changes, three common-carriageway
windows, the exit taper and the native four through lanes. All
four approach source lanes can reach each of the four retained
eastbound lanes and the retained I-805 exit terminal in directed
order; reverse paths are absent. Lane changes cross one adjacent
3.65 m lane at a time, with an earlier two-lane approach change
available to the leftmost entering lane. The common-carriageway
windows are 27.856 / 27.834 / 30.325 m. Minimum measured lane-change
trajectory radius is 26.69 m, significantly tighter than the road
alignment: **native steering/speed feasibility is unverified**.
Do not infer full-speed lane changing from this graph.

## Source physical geometry, exclusions and open reservation

| Measured result | Value |
| --- | ---: |
| Candidate source guide runs, including retained | 53 |
| New-guide full-lane inboard contact probes | 7,461 |
| Missing probes | 0 |
| Max contact height residual | 5.225 mm |
| Max packed plan / surface residual | 34.797 / 5.296 mm |
| Candidate gross solid pavement triangles | 260 |
| Raw and packed water envelope intersections | 0 m² |
| Raw and packed crest / either trail reserve intersections | 0 m² |
| Raw and packed new part seam overlap above 0.00001 m² | none |
| Raw and packed retained reference-core conflicts | none |

The receipt samples the actual packed terrain triangles under lane
guide centers and inboard lane footprint points, not the guide's
own expected elevation. The triangle count is **gross**, not an
installed net change; it cannot establish the regional shape budget.
The exterior edge guides follow the packed pavement. Inner/gore
edge ownership and actual paint, guardrails and collided guardrails
are still pending.

All observed native protected-road intersections occur in a
provisionally reserved open interval of the shared carriageway:
station 123.974 to 313.640, beginning before the first measured
intersection (136.152) and continuing to the elevated native port.
The actual overlap extends to station 297.775. The fill recipe
generates only the other dry strips and records these open rows,
which restore the base under the reserved opening during rastering.
No false end abutment is generated at the unreviewed native
elevated seam. This is **not** an accepted bridge or pier design:
the interval includes the old conflicting NB entry, whose future
alignment changes the scope of the final structural opening.
Roadside fill toes, retained structures and the actual regional
terrain ownership still require verification.

Compared with the previous fit, the raw and packed I-805 NB exit
conflicts have disappeared; that source movement now reaches the
real retained ramp suffix. The remaining same-level/insufficient
clearance conflict is the old NB entry:
`ramp-i805-sr54-3`, 246.027 m² packed insufficient clearance.
The new source reports it, including its unchanged original
directed node IDs. Other native road footprints have screened
minimum deck separation 7.840 m or greater. This is not a full
understructure clearance proof.

Two I-805 links remain unresolved:

- `ramp-i805-sr54-3` I-805 NB → SR-54 E: fit a new receiving/merge
  lane on the now-shared eastbound carriageway **after** the new NB
  exit, without taking its four through lanes or the retained I-805
  SB exit. The old loop's end crosses the new shared carrier.
- `ramp-i805-sr54-4` I-805 NB → SR-54 W: reattach with a coordinated
  entry/auxiliary lane and preserve the upstream NB exit.

## Verification

- On parent `e958ffcf`: World Builder placement
  [run 49968012436](https://github.com/Avensky/Avensky/actions/runs/49968012436),
  placement job 154019163880, **33/33 focused source tests passed**.
  Complete production export failed: `Layout limit: 30720 shapes
  (this layout uses 31997)`. The separate three-cities-server job
  154019163474 passed the existing installed South Bay BRZ replay;
  four other workflows passed. None of that is a native replay of
  the new reference candidate.
- This pass: `node scripts/audit-sweetwater-eastbound-exit.mjs`
  prints the exact source and native ports, pavement and guide
  receipts, shared edges, raw and packed protected intersections,
  open reservation, and missing directed movement IDs.
- Local test run: `node --test --test-concurrency=1` over the
  eastbound exit, eastern adapters, regional waterway, northern
  auxiliaries, regional ports, reference plan, mound footprints and
  road earthwork profiles tests: **39 passed, 0 failed** (six new).
- The held source audit/test step runs before the unchanged full
  regional CI gate. No cap, staging, publishing, or merge gate has
  been relaxed.

Still held: the two remaining I-805 links, real regional rail
and southern I-5/E Street braid connections, both low Bayside path
junctions, unified terrain/structure/navigation/road paint/guardrail
and collision exports, full-world shape budget, complete native
replay including every transition, and overhead plus oblique actual
regional runtime render comparisons with the supplied satellite
reference. No candidate runtime image exists on this revision.
