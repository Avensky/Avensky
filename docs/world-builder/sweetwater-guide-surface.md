# Held Sweetwater navigation face/profile and replay obligation

December 19, 2026. Continue draft #661 at
`fde43885401c1b3bfa7f259514174a167e449127` on
`review/sweetwater-smooth-sweeps`, based on
`review/freeway-gps-directed-alignment` (`f86f5d7cf8208ecf72860424c5de4ceab2f71124`).
See the [preceding composed ownership receipt](sweetwater-composed-ownership.md).

## Canonical world check and hold

Owner's December 19 direction: target only the existing San Diego–Baja /
Barrio Logan world, `binational_practice`. Read current main
`7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd` without modifying it:
the saved collider authored layout and road catalog identify the same map,
and its checkpoint is in the Barrio Logan area. They are **not** the same
regional source revision. The [exact comparison](sweetwater-main-baseline-2026-12-19.json)
records all incompatible intervals, not just the common map ID.

| Saved authored payload | Main | Held parent branch |
|---|---:|---:|
| Objects | 2,468 | 3,461 |
| Road catalog sections | 183 | 216 |
| Logical roads in catalog | 141 | 167 |
| Candidate source interval/catalog mismatches | 67 | 3 |
| Blocking interval/catalog mismatches | 55 | 0 |

Main lacks 23 of the adapted logical roads, including E Street and J Street,
southbound braid and northbound merge approaches; do not install the held
transaction against this older payload. The three held catalog deviations
are fully replaced roads. A row/catalog match is only a structural
precondition; it is not a full geometry hash or runtime installation check.
The source-only compiler now refuses wrong map IDs, absent catalog objects,
missing roads or incompatible retained row intervals. No rebase, activation,
map regeneration, save edit or deployment occurred. Continue independent
navigation and review work only; reconcile exact canonical region source
with the parent branch before any world transaction.

## Next concrete contact step

The previous raw source guides had 65 midpoint probes more than 10 mm off
the serialized road faces (maximum 101.143 mm; seven affected guides),
though all 100,224 source-knot probes passed. Not a native replay.

Compile each of the 614 directed guide chords against the same physical
terrain-grid triangles from the held road-only transaction. Index faces
separately in XZ; restrict to source-observed owners and sibling sections
of the same logical road, not the highest crossing deck. Affine clipping
gives triangle-entry/exit parameters and face heights. Carry exact object
and triangle ID on each interval; preserve source graph, endpoints, station,
XZ chords, normalized lateral normals and 3.65 m lane widths. True open
holes and level discontinuities are blockers. Microscopic serialization
gaps of at most 50 micrometres are explicitly marked null-owner guide
connectors, **not** physical triangles.

Then fit a continuous vertical-only navigation profile using intersected
±10 mm constraints at both ends of each physical face; 8% grade is the
initial feasibility limit, not an excuse to alter the contact surface.
If infeasible, compute the minimum required cap and report the actual
grade as a blocker. Reduce redundant vertical knots only if every
intervening face boundary remains within 10 mm. Independently trace the
near-edge tracks (50 mm inset); normalize the source cross-section at
each probe, subdividing rotating offset chords to ≤1 mm width deficit.
Report actual crossfall/side elevations rather than flattening the deck.
This is analytical held contact and not suspension, steering or runtime.

| Actual held compiled evidence | Result |
|---|---:|
| Guide edges | 614 |
| Exact contact vertices / intervals | 48,218 / 47,604 |
| Vertical-only navigation vertices / chords | 33,454 / 32,840 |
| Maximum contact vertex correction | 122.323 mm |
| Maximum exact centre face residual | 5.902 mm |
| Maximum simplified centre face residual | 10.000 mm |
| Open centre/edge gaps above numerical threshold | 0 / 0 |
| Explicit tiny centre seams / cumulative length | 15 / 14.876 µm |
| Explicit tiny edge seams / cumulative length | 30 / 26.444 µm |
| Independent centre/near-edge contact probes (≤0.5 m spacing) | 376,914 |
| Missing/off-level (>0.2 m) probes | 0 / 0 |
| Max physical centre/edge face grade | 17.018% / 17.022% |
| Max simplified nav grade | 11.242% |
| Max actual crossfall / centre-to-side difference | 1.837% / 75.686 mm |

19 guides have numerical seams, 5 have actual face grades above 8%, 39
retain a source radius below 45 m. Four nav profiles still need a physical
grade solution, eight chords totalling 18.432 m:

| Guide | Nav maximum |
|---|---:|
| ramp-i805-sr54-6-retained-lane-0 | 9.730% |
| ramp-i805-sr54-3-retained-lane-0 | 10.362% |
| swr-west-native-exit | 11.242% |
| swr-west-retained-north-entry | 9.592% |

The 10 mm result applies to the centre path only. Wheel offsets permit
physical crossfall within the separate 0.2 m level screen. This cannot
prove that a BRZ actually steers/suspends safely; nor can a guide fit
repair a steep pavement face or a quantized seam.

## Directed route obligation (source only)

The candidate graph now yields a deterministic set of 504 root-to-sink
courses with **614/614 edges, 1,203/1,203 legal consecutive directed
edge pairs and 147/147 reachable source-boundary lane pairs** covered.
No unreachable or uncovered obligations in this local graph.
Total planned source-chord length 601,953.456 m (not driven distance).
The manifest includes graph node IDs, ordered guide IDs, coverage counts
and `executed:false` for every course. It includes lane changes/tapers,
not merely each named ramp. A disconnected directed cycle remains
an uncovered obligation. Native replay must bind exact regional external
lane ports, actual authoritative meshes and vehicle controller; zero of
these planned courses has been replayed natively.

## CI status and reproduction

At the inspected parent head, World Builder placement run **50559266132**
failed the unrelated regional contract native IndexedDB LRU assertion
(`tests/regional-payload-indexeddb.test.mjs:56`, undefined vs
`[1,1,1,1]`; 98 passed, 1 failed, 1 skipped in that step).
That skipped the held Sweetwater audit and installed sign steps; no
ownership artifact was produced. Server job **156005837067** passed
17/17 installed BRZ and 2/2 readiness tests on the old installed world,
not the candidate. Four other workflows passed. Move the existing
source audit, receipt and installed sign test before the unrelated
regional gate without skipping or relaxing either gate. New evidence
artifact now includes the full per-guide profile, contact faces and
replay manifest, not an isolated design image.

```sh
node scripts/audit-sweetwater-ownership.mjs --full > sweetwater-held-ownership.json
node scripts/audit-sweetwater-guide-surface.mjs --profiles sweetwater-held-guide-profiles.json > sweetwater-held-guide-surface.json
node --test frontend/tests/binational-sweetwater-guide-surface.test.mjs frontend/tests/binational-sweetwater-ownership.test.mjs
# Optionally include pinned main collider JSON and regional catalog:
node scripts/audit-sweetwater-guide-surface.mjs --baseline-layout /path/to/main/colliders.json --baseline-catalog /path/to/main/southBayRoadSections.json
```

Local Node 24.24.0: existing ownership 5/5 and new profile/manifest
6/6 passed, including a stacked-deck true-hole regression. Full new CI
is pending. Source profile is not imported by live world/render/nav.

Remain held: physical steep faces, exact seam and E Street signal apron,
canonical main reconciliation, road-only 32,790/30,720 shape budget
(before remaining structure/terrain replacement), dry-end earthwork,
guardrails, bridge/support/rail/bike/river ownership and actual collider
synchronization. Existing sign regression still lists 18 uncovered
public regional forks, including `sr54-west-5 > ramp-i805-sr54-8`;
actual rightmost lane also continues, so no EXIT ONLY. Reconcile final
graph through existing signage planner; no duplicate generator or
public hidden-portal reveal. No new signage placement or world-wide
coverage claim. All native routes/transitions, new complete CI,
overhead and oblique **actual runtime** comparisons and reference fit
are still outstanding.
