# Held SR-54 W high flyover return and I-5 S / H Street recovery

Continuation of draft PR #661 at `86288c7274a9b0de26d960463959b89a18c7e283`.
**Source candidate only; no activation, merge, deployment or asset approval.**
The independent I-5 S E Street exit from that revision is retained.
This pass does not install the high exit to E Street or complete the braid.

## Fit the return and downstream weave as a joint

The earlier fixed high bridge end (row 653, local Z=167, Y=17.021)
could not reach the real four-lane SB approach and retain a usable H Street
weave at the prescribed grade. Instead start at the exact high projected
row 563, **after the river and both low trails**. Preserve the western
paired native adapter, its row-272 joint, and every high source row through
563. This preserves the central near-mirrored flyover geometry at its
original elevated level. The final part of the previous reference bridge
is deliberately refitted earlier in the southern dry area; it no longer
ends at its prior Z=167 endpoint. Its continuation is reserved as open
structure rather than filled. This is a source accommodation to the real
regional ports, not an accepted runtime/reference-image match.

| Site | Local X / Y / Z (game m) |
|---|---|
| Preserved high span, row 563 | -44.116 / 18.710 / 77.008 |
| Exact intermediate high return port | -50.000 / 12.400 / 195.000 |
| Two-lane exit from high return into six-lane carrier | 2.107 / 6.800 / 290.803 |

The high return has two quintic plan fits joined at the same tangent,
curvature and -6.5% grade. The original SB plan from central row 505
(local Z=140) to native `i5-south-4` row 16 is unchanged in X/Z,
tangents, and four lane centers. Only the dry SB vertical profile is
refitted with continuous endpoint grades, rising gently to an intermediate
6.8 m at station 150.178 before descending to the native 0.75 m socket.
The lateral fit to the return shares the exact cross section at that
intermediate station. Do not compress the older four-lane datum to
make the branch fit.

The two full-width 3.65 m return lanes merge into the outer lanes 4
and 5. Approach and branch shoulders narrow into one shared edge,
not two stacked pavement strips. The SB approach shoulder finishes
closing 15 m before the shared station; the inner return shoulder
closes at the merge. Both travel lanes remain full width. The combined
six-lane carrier has 17.6 m outer half-width (four lane widths from
datum plus a 3 m shoulder). It provides 65.198 m of weave before the
H Street fork. Lane 5 peels off to the real H Street exit row 18,
and lane 4 transitions into lane 3 over the 79.057 m recovery to the
real four-lane through port. Both native retained tails are unchanged.

| Connector fit | Length | Min plan radius | Max grade |
|---|---:|---:|---:|
| High open span tail | 120.252 m | 90.663 m | 6.975% |
| Eased two-lane return | 109.878 m | 97.821 m | 6.500% |
| H Street exit | 41.069 m | 47.041 m | 6.127% |

All 14 shared center/edge joints agree within a nanometre. The two
reserved high return pieces remain open: they have no water/trail
projection or conflicting rail footprint, and no fill is permitted.
No physical abutments, pier locations or terrain embankments have been
approved. The new dry carrier passes beneath the protected E Street
signal and bridge; it does not replace any of those roads.

## Source navigation and signs

94 local guides with full 3.65 m lane widths, including adjacent
lane-change transitions, the retained high prefix, its two-lane
return, six-lane carrier, H fork and five-to-four recovery. Retain
the western native adapter's actual `sr54-west-6` lane nodes and
the north entrance and direct E Street graph. Remove only the prior
SB approach/recovery guides within the held composition, while keeping
their real native endpoint windows. Both western incoming high lanes
and each of four northern I-5 lanes reach all four southern native-lane
windows and H Street using directed transitions. The four I-5 lanes
still reach both direct E signal lanes. Do **not** invent an E Street
route from high west until the missing high feeder/signal braid is
jointly fitted.

The H fork graph classifies only lane 5 as a genuine exit-only lane:
lanes 0–4 continue (lane 4 tapers to lane 3). Use that real graph in
the existing public guide-sign generator after activation: route,
destination, exit-number plaques, advance guide signs, lane-specific
arrows, and gore confirmation; yellow EXIT ONLY for lane 5 only.
No sign generator duplicated, no public GPS reveals, no installed
signs changed. Readable physical clearance and all regional public
exit coverage remain separate validation gates.

## Source evidence, not runtime acceptance

The exact source receipt is reproducible with
`node scripts/audit-sweetwater-high-return.mjs`; the five assertions
are in `frontend/tests/binational-sweetwater-high-return.test.mjs`.
CI runs both within the held source stage, before installed-world
placement and native replay. Locally the new suite ran 5/5 passing
under Node 24.24.0 (test file executed directly; several process runs
were killed by the shared host before completing, then a complete
run passed). Local receipt (raw and packed):

| Measurement | Result |
|---|---:|
| Six replacement pieces, packed gross triangles | 404 |
| Owned pavement probes (incl. retained high prefix) | 15,492 |
| Missing probes | 0 |
| Maximum height residual | 9.189 mm |
| Minimum sampled guide radius | 47.054 m |
| Maximum sampled guide grade | 7.119% |
| Insufficient retained road clearance | 0 m² |
| Insufficient existing candidate clearance | 0 m² |
| Mutual overlap among six pieces | 0 m² |
| Rail clearance conflict | 0 m² |
| Water/low-trail conflict | 0 m² |

Minimum packed surface-to-surface separation from protected roads
is 9.039 m; from other candidate pieces 8.587 m. These are deck
surface gaps, **not** final soffit, pier or guardrail clearance.
The unchanged installed legacy braid still overlaps the prospective
fit (about 2433.617 m² packed conflict); it is not falsely counted as
removed. The existing isolated source screens do not simulate
vehicle dynamics or the authoritative native collision world.

## Hold and next integration gate

Previous exact-head CI run 50031880836 at `86288c7`: placement
job 154231510435 passed 71/71 held source tests and 7/7 installed
directed signage tests, then failed the full export shape budget
(31,997 > 30,720). Server job 154231510769 passed its installed
South Bay/BRZ drive step, then failed its connected coastal climb
wheel-contact replay (not this candidate). Neither is evidence of
runtime reference fit. Keep staging held. The new revision needs its
own CI receipt and does not change the exported installed scene.

Next fit the high feeder's E Street fork and both direct/high approaches
to the shared actual signal port. The high return source now supplies
a concrete grade and lane-ownership datum; select an earlier high
fork before descent, reserve the full-width exit lane/lanes, preserve
the river and trail clearances, and re-screen the revised return as
a single fit. Resolve the retained E Street NB tail and final merge,
remaining I-805 movement, and native H/E signal transition gates.
Then compose one authoritative terrain, road/lane, rail, bridge,
barrier, sign and collider export; shape budget, all directed native
transition replay, regional CI, and actual overhead/oblique rendered
reference comparisons must pass. No comparison image is claimed here.
