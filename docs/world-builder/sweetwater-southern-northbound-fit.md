# Held southern I-5 northbound / H Street auxiliary fit

Continuation of draft PR #661 at
`ae74e48324691af34c84b3dd27e383a0b871f0e2`.
**Source candidate only. No activation, merge or staging.** The real H
Street and I-5 native source arrays, the E Street premerge and other
projects' installed assets are unchanged.

## Actual native road into the reference datum

The prospective outer socket from the E Street pass was not connected
to a legitimate I-5 lane. This pass retains the actual southern I-5 NB
rows through `i5-north-2` row 49 and the H Street on-ramp's rows
through `ramp-h-i5-on-n` row 8, with exact endpoints, headings,
curvature, grades and widths. The two routes meet as a five-lane main
bundle plus one full-width H Street entrance, then the complete six
lanes continue to the exact prior socket on `i5-north-3` row 10.
The sixth lane peels off to the already-fitted I-5 N → SR-54 E /
E Street premerge; the fifth eases into the fourth downstream.
The four-lane recovery meets the original straight NB core at row 380,
local Z=140, **66 m before the original river bridge**. The straight
central reference through-deck and its bridge boundaries remain
unchanged beyond that cut. The initial schematic core extension to
Z=520 is not a plausible regional tie-in; only this dry southern
adapter replaces that prefix in the held source plan.

| Actual native or fitted site | Local X / Y / Z (game m) |
|---|---|
| Retained I-5 NB row 49 | 82.444 / 0.750 / 421.373 |
| Retained H Street NB row 8 | 131.081 / 2.864 / 394.233 |
| Five-lane datum at H Street merge | 53.293 / 6.223 / 315.564 |
| H Street sixth-lane arrival | 65.688 / 6.223 / 312.473 |
| Prior outer feeder datum, native NB row 10 | 39.288 / 10.327 / 253.458 |
| Straight NB core row 380 | 12.000 / 5.100 / 140.000 |

Earlier candidate fits from upstream of the native street crossing had
insufficient deck gaps; cut 49 is downstream of that structure. No
vertical correction was made to existing unrelated street bridges.
The new H ramp and carrier both pass under the retained E Street
bridge with >10.4 m packed road-to-road separation.

| Fitted datum | Length | Minimum plan radius | Maximum grade |
|---|---:|---:|---:|
| Native I-5 through to previous socket | 173.444 m | 551.918 m | 6.724% |
| H Street entrance | 108.185 m | 47.980 m | 6.747% |
| Socket to straight four-lane core | 117.140 m | 101.741 m | 7.477% |

The fifth lane opens smoothly over 73.180 m; the H entrance arrives at
the full six-lane section with **63.675 m of full-width weaving** before
the SR-54 exit. The recovery drops its fifth over 70.284 m. The travel
lanes stay at 3.65 m, with actual native shoulder widths at the retained
cut and a 3 m outer recovery shoulder at the full six-lane interval.
The shared merge / split pavement boundary discrepancies are below one
nanometre. No duplicate shoulder occurs at the two lane group seams.

## Directed source movements and sign input

71 new held source guides include explicit adjacent lane changes over
the retained I-5 NB row 37–49 window, the fifth opening and subsequent
four/full-five travel stages, both directions of the six-lane weave,
and the fifth-to-fourth recovery taper. Every one of the four actual
incoming I-5 lanes and the H Street entrance can reach the straight
core cut and the existing premerge's SR-54 E / I-805 exit graph.
All guide vertices with shared IDs are coincident. No false connection
is added from either entry to the upper E Street NB continuation.
The graph ends at the straight core cut, not a fabricated completed
northbound regional route. The I-805 westbound movement remains missing.

The candidate fork directly admits only zero-based lane 5 to the SR-54
E feeder while lanes 0–4 continue I-5; the yellow EXIT ONLY eligibility
receipt derives from those actual outgoing guide edges. This is
different from the **installed** NB optional exit in the preceding
signage pass. When the candidate's physical graph is installed, the
existing directed guide renderer must use the real lane drop,
destination/number, actual approach / gore stations and advance sign
clearance; do not publish these candidate guide values now.
Other signage regression/access audits from the previous receipt are
unchanged.

## Owned packed surface and conflicts

| Measurement | Result |
|---|---:|
| Four new pavement pieces (gross packed triangles) | 242 |
| Guide contact probes (including re-fitted retained source windows) | 9,570 |
| Missing owned source probes | 0 |
| Maximum owned-level contact residual | 6.620 mm |
| Minimum sampled guide radius | 47.993 m |
| Maximum sampled guide grade | 7.540% |
| Packed conflict area with protected retained roads | 0 m² |
| Packed conflict area with other held candidate roads | 0 m² |
| Packed river / trail / rail conflict screen | 0 |

The initial normal-tolerance packed merge had 0.042805 m² overlap.
Pinning just the last 12 m of the converging approach and H entry
reduces it to the same 0.000534 m² residual as the raw source; it
does not tighten the entire dry road mesh (which consumed 440
triangles in the trial). Keep this tiny shared seam visible for final
physical ownership cleanup rather than claiming exact polygon
non-overlap. The new fitter option is opt-in; every earlier source
piece keeps its default tolerance and row retention.

A major conflict is explicit: the recovery from the real NB socket to
the straight datum overlaps the **old** southbound braid and
`i5-south-3` at insufficient clearance by 669.620 and 61.332 m²
respectively. These are named pending opposite-direction replacements,
not deleted roads or accepted overlaps. The proposed straight SB
core has no conflict with the NB candidate; the real southern SB
adapter and E Street exit braid must be fitted jointly before any
activation. Existing H Street SB approaches and other retained roads
were screened, not moved. The retained E Street NB tail still needs
its real final merge to the straight core. Both low cycle paths,
regional river and rail remain clear of the new approach; no terrain
fill, bridge support or guardrail collider is emitted in this pass.

## Evidence and hold

Previous HEAD [World Builder placement run 50004367882](https://github.com/Avensky/Avensky/actions/runs/50004367882):
job 154138156251 passed **55/55 held source** and **7/7 installed
signage** tests, then failed unchanged production export:
`Layout limit: 30720 shapes (this layout uses 31997)`.
Job 154138155704 passed the existing installed South Bay road and
public tunnel native BRZ replay and retained evidence, **not** a
candidate replay. Four other workflows passed.

- `node scripts/audit-sweetwater-southern-northbound.mjs`: reproducible
  source, packed geometry / guide contact and graph receipt.
- `node --test frontend/tests/binational-sweetwater-southern-northbound.test.mjs`
  (included in the full focused run): five new tests prove exact native
  cuts, full-width shared sections, reachability including transitions,
  packed probes and explicit conflict hold.
- Full focused held source suite: **60 passed, 0 failed** locally
  (55 previous plus five new tests). CI preflight includes the new
  source tests without skipping the existing signage, regional
  export or native server checks.

Next: fit the opposite SB pair's dry real-port joint and downstream
E Street braid against this NB recovery, then the NB E Street
continuation merge and remaining I-805 connector. Resolve the
shape budget in the integrated regional build, actual terrain and
structure ownership including rails, trails, guardrails/authoritative
colliders. Native transitions through all directed movements and actual
overhead / oblique game comparison images remain gates. A candidate
source probe is not native physics or a reference-match runtime image.
Keep staging held.
