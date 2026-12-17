# Held high flyover E Street feeder and shared downstream signal braid

Continuation of draft PR #661 at
`96aafa0337446a0ade16d372ba299ce57b68a381`.
**Held source candidate only. No activation, merge, deployment or
asset approval.** This composes the earlier independent direct
I-5 S E exit and high-return solution; it does not modify the
installed network or reference projection.

## Preserve the central spans; form the actual outer fork

The native high feeder is one lane, the high freeway return has
two lanes, and the actual shared E Street signal approach has two.
Fitting these as separate direct lines to the same signal node
would stack several lanes of pavement at grade. Instead open one
full-width 3.65 m outside lane on the high flyover, starting at
existing row 503 after the major central crossings and finishing
25 m before its dry-side fork. Keep the two original high center
lines, their heights, heading and inner shoulder, and the earlier
west adapter. This widens the outer part of the high bridge over
the southern water/trail edge; it is not a new filled embankment.
The 65.781 m opening ends on the previously fitted high-return
tail, beyond reference row 563. The high flyover's center geometry
through that earlier reference cut remains verbatim.

| Site | Local X / Y / Z (game m) |
|---|---|
| One-lane outer departure, composed high row 608 | -53.348 / 18.046 / 106.115 |
| High feeder intermediate | -68.000 / 19.700 / 175.000 |
| One-lane merge into direct exit, composed direct row 404 | -12.590 / 16.896 / 247.873 |

The feeder stays west of the descending high return before turning
east and crossing above it, not through it. The two quintic stages
match tangent, curvature and -1.5% grade at their intermediate.
This requires a dry-side crest, not a linear projection of the
existing native feeder. The high return and the subsequent six-lane
SB/H Street weave retain their previously held plans/grades.
The revised high fork partitions the entire cross section: the
two through lanes retain full width, the exit occupies lane 2,
and each immediate shared edge is one boundary. Both independent
shoulders open only when separation allows.

| Connector | Length | Minimum plan radius | Maximum grade |
|---|---:|---:|---:|
| High outer feeder | 72.191 m | 50.519 m | 6.071% |
| High crossover to shared signal | 93.508 m | 50.304 m | 4.530% |

## Shared signal merge, not a second signal road

The original direct upper branch centerline and lane spacing are
unchanged. Close its outer shoulder before the arrival of the
one-lane high branch. At the common cross section, two through
lanes and the high arrival form a three-lane receiver, with the
original inside shoulder, one 3 m outside shoulder, and no
duplicated inside pavement. The high lane eases into the adjacent
lane over **33.056 m** on the exact authored direct/signal datum.
The width and center/edge geometry of actual native signal row 8
are restored, before the tighter existing signal bend. Native
signal rows 8–38 remain unchanged; only the early connector and
first eight-row interval acquire the prospective merging auxiliary.
There are no changes to the existing signal's local street ports.

15 edge/center seam checks agree within a nanometre. Source
guardrail edges derive from the same packed row geometry; shared
gore edges are not automatically classified as barriers, and no
physical barrier is approved here. All six replacement pieces
reserve open structure, pending flyover/rail support and actual
collider construction.

## Directed graph and signage source

31 new local guides replace only the older high prefix/upper and
direct-upper/signal guides in the composed graph. The west native
lane-group adapter, direct feeder's river approach, high return
after its intermediate, southern approach and H exit, and all
unrelated prior guides remain intact. Both actual western incoming
SR-54 W high lanes and each of four northern I-5 S lanes reach
both lanes of the retained E Street signal window, all four real
downstream I-5 S lanes and the real H Street exit window. All
transitions are between adjacent full-width lanes. The high arrival
tapers into signal lane 1; the unchanged slow signal bend permits
either adjacent lane transition in the held graph. Those turns
are subject to actual native driving and junction control.

The directed high fork now identifies lane 2 (only) as a genuine
E Street exit-only lane, with lanes 0 and 1 through to I-5 S.
The independent direct I-5 exit's previous two exit-only lanes
and the six-lane H fork's genuine lane drop are preserved.
The three-to-two *merge* is not a separately signed freeway exit.
The existing public directed exit guide generator must consume
these actual fork decisions when activated, including destination,
route/direction, exit-number plaque, advance guides, lane-specific
arrows, gore confirmation and yellow EXIT ONLY only for the
genuine drops. No duplicate sign generator, public GPS change,
or hidden access/quest reveal. Readable placement and clearance
remain unverified for this held geometry.

## Source receipt (raw and fitted; not runtime acceptance)

Reproduce with
`node scripts/audit-sweetwater-high-e-street-braid.mjs` and
`node --test frontend/tests/binational-sweetwater-high-e-street-braid.test.mjs`.
The new test file executed directly locally under Node 24.24.0
with 5/5 passing; the audit also ran to completion. Both are
included in the held source CI step. Local memory pressure killed
several exploratory process attempts before the successful final
runs; the completed receipts are for the exact final source.

| Measurement | Result |
|---|---:|
| Six replacement packed pieces, gross triangles | 522 |
| Owned pavement guide probes incl. retained high/signal windows | 9,720 |
| Missing probes | 0 |
| Maximum height residual | 9.760 mm |
| Minimum sampled non-signal guide radius | 49.547 m |
| Maximum sampled guide grade | 7.431% |
| Insufficient protected road clearance | 0 m² |
| Insufficient existing candidate clearance | 0 m² |
| Same-grade overlap among six replacement pieces | 0 m² |
| Rail or low-trail clearance conflict | 0 m² |

The packed high exit crosses the held two-lane return over
362.727 m² with a minimum surface-to-surface gap of 6.636 m.
The small crossing of its earlier upper tail has 5.787 m² of
projection with a minimum 6.442 m surface separation. These
are **not** measured soffit, pillar, or guardrail clearance.
The widened high auxiliary has 423.387 m² of packed water
projection and 116.474 m² of projection over the southern
low trail, with 17.678 m of deck-surface clearance above the
trail. No fill is allowed below it. Elsewhere all new pieces
are outside the river and low trail footprints. The legacy
installed braid still conflicts with these prospective pieces
by 2,838.075 m² packed: it has not been falsely counted as removed.

## Exact-head CI and remaining gates

Exact previous head `96aafa0`: [World Builder placement run
50042135294](https://github.com/Avensky/Avensky/actions/runs/50042135294).
Placement job 154266761125 passed all 76 held source tests
and all 7 installed directed signage tests, then failed the
full installed export shape limit (31,997 > 30,720). Server
job 154266760729 completed successfully, including the installed
South Bay/BRZ native drive and connected coastal climb replays.
Cloud asset streaming, environment isolation, world object inventory,
and world residency accounting runs also passed. Those installed
native replays are not replays of the held braid. The new revision
requires a fresh CI receipt.

The high/direct downstream **source topology** is now composed;
the remaining regional directed movement `ramp-i805-sr54-4` and
retained E Street NB tail/final merge are still outstanding.
Next reconcile those actual sockets and transitions, then compose
one authoritative source and remove only superseded installed
pieces. Synchronize terrain, lane/paint, bridge/rail, barriers,
signs and native colliders, resolve the existing export budget
failure without weakening safety gates, and capture all directed
native replays including signal turns and transitions. Compare
actual overhead and oblique runtime image captures against the
owner reference. No comparison image or runtime match is claimed
here; staging remains held.
