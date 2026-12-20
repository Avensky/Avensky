# Held packed E Street → I-5 N continuation and northern movement graph

Continuation of draft PR #661 at `5900daa1aa4465475008c9ae961097951cb7ca52`.
**No activation, merge or deployment.** This is the next packed source
and directed-graph composition, not an installed or replayed interchange.

## One source at the exact native ports

`buildSweetwaterEStreetNorthIntegration` consumes the reviewed raw feeder,
actual regional source, existing fitter and previously composed downstream
braid. It replaces the *held* guide from E Street NB row 40 to the old
curved I-5 datum, not a live installed road. The three-stage elevated
feeder is packed through both crossings and its dry north-side merge.
All four original NB lane centres remain fixed. The auxiliary stays full
for 15 m, then transitions into lane 3 over 60 m. Keep both precise river
bridge boundaries (446/578) and the prior southern H Street approach's
actual cut at row 380. The north core reaches the existing six-to-four
adapter at row 885.

The western inner SR-54 W return is packed from its actual bank adapter
(local row 284) to the same northern compound mouth (row 621), pinning
both endpoints of its short rail span (291/319). The sole local reference
row adjustment is at the final inner mouth: the sampled endpoint normal
was slightly different from the exact straight compound section. Pin its
centre and normal to the receiving cross-section without altering the
width, station, any preceding curve point, or the original reference
plan. Maximum edge adjustment **0.307 mm**; centre change below 1 nm.
This removes the previously reported small same-level overlap at the
compound edge. All 26 packed edge seams, including both exact native
port ties, are below 1 nm. The old lower-flyover/adapter node discrepancy
(0.013 mm) predates this work and remains explicitly in the graph audit.

No fill is emitted. The three feeder pieces reserve open structure,
including the entire channel and both bank-cycleway crossings. The NB
main and inner return preserve dry/bridge partitions. Actual earthwork,
layered base terrain, supports, abutments, fascia, physical rail barriers
and authoritative side/underside collider ownership still require
integration. Synchronized packed road-edge lines are provided, not
indiscriminate guardrails at the shared merges. There is no new physical
barrier approval.

## Measured packed surface and navigation evidence

| Receipt | Result |
|---|---:|
| New packed pieces | 10 |
| Solid top contact triangles | 518 |
| New source guide edges | 137 (538 in composition) |
| Owned surface probes | 23,208 |
| Missing probes | 0 |
| Highest sampled height residual | 5.388 mm |
| Minimum sampled radius (new guides outside retained tight bend) | 54.886 m |
| Max sampled grade | 7.567% |
| Protected native paved conflicts | 0 m² |
| Composed candidate paved conflicts | 0 m² |
| Mutual new piece conflicts | 0 m² |
| Rail clearance conflicts | 0 m² |
| Low trail clearance conflicts | 0 m² |

At the actual packed lower crossing, E Street passes **above** 90.457 m²
of the lower flyover, with minimum surface height gap 6.445 m. At the
actual packed high crossing it passes **below** 92.313 m², at minimum
6.924 m. These are signed deck-top gaps, *not* final soffit or pier
measurements. The packed inner rail bridge crosses 137.661 m² of the
regional rail ribbon, with minimum 7.669 m railhead-to-deck gap.
The E Street open piece crosses 514.123 m² of water and 47.392/48.098 m²
of the two low trails, with >11.187 m surface clearance. Mainline bridge
water overlap is 1644.8 m², both trail overlaps are 152.144 m² and gap
4.0 m. No neighboring dry pieces overlap these water/trail ribbons.
The pending superseded installed roads still show 11,819.717 m² of
conflicting packed projection; **they are not counted as removed**.

The previous north adapter's physical-style fitted object remains intact.
Two boundary probes of new adjacent-change guides fell on its rounded
end plane; the joined same-level retained native window supplies those
contacts (not a higher-road height lookup). The retained native northern
curve itself has existing tight lane radii of 24.656–35.588 m. Its
initial window has *travel only*, no new lane-change edge through that
bend. Adjacent changes after the adapter taper and in the following two
longer native windows reach all four real native lane endpoints. These
are sampled source guides and packed contact probes, not vehicle dynamics
or proof of the currently installed native surface.

Each southern I-5 NB lane, H Street NB entry, E Street premerge, and
both incoming west-inner lanes now have a directed path through the
actual I-5 N port to all four retained native lane endpoints at
`i5-north-5` row 66. The E Street/I-5/H entry graph still reaches the
previous SR-54 E receiving ports and I-805 exit. The direct SB E exit,
high flyover/H weave and their prior directed guides remain unchanged.
No false opposing-direction links; the old E Street NB continuation
is expressly removed only from this held graph. The previously fitted
western bank's real lane IDs are used: at `sr54-west-6` row 5, lanes 0/1
reach I-5 S; lanes 2/3 reach I-5 N. The upstream retained native westbound
lane changes still require reconciliation with the final western source
movement and native transitions. Do not claim that each westbound lane
can already choose both sides arbitrarily at the fork.

## Directed guide signage, not a separate generator

The terminal western fork's lane choices and receiving directions are
computed from actual outgoing graph edges and reachable native terminal
lanes. Both branches are system destinations, not a through lane drop.
No yellow EXIT ONLY is introduced there, or at E Street's incoming
five-to-four NB merge. Continue using the existing directed exit guide
planner for the 1A/1B destination, plaque, advance, lane arrows and gore
confirmations. Must re-fit the signs to the real upstream lane graph
and verify readability/physical clearance. No installed sign is modified,
no second sign system, no new public GPS reveal. Prior world-wide missing
exit inventory remains open (including public spurs under their own
ownership); no sign is added for hidden or quest-restricted portals.

## Reproducibility and CI

Run `node scripts/audit-sweetwater-e-street-north-integration.mjs` and
`node --test frontend/tests/binational-sweetwater-e-street-north-integration.test.mjs`.
Both ran locally on Node 24.24.0; **5/5** new focused regressions passed.
The raw source fixture also ran locally **3/3**. The complete held source CI test command ran locally **89/89 passed**, zero failures, in 54.0 seconds. The new audit and test
are included in the held CI source step, before the unchanged installed
export and native acceptance gates.

Previous exact head `5900daa1`:
[World Builder placement run 50064086362](https://github.com/Avensky/Avensky/actions/runs/50064086362).
Placement job 154342196503 passed **84/84** held source regressions,
including the three raw E Street NB tests, and **7/7** installed signage
regressions. It failed full production export: 31,997 shapes > 30,720.
Server job 154342179834 passed the installed native South Bay BRZ suite
(including both existing E Street entrance branches, Sweetwater through,
west fork, E exit and return), then failed the separate measured-model
regional-readiness replay: 2 of 4 tires supported at
(-17.816778, 6.8999915, 2). The four other workflows succeeded. These
replays used the existing installed network, **not this held geometry**.
Neither failure is relaxed or considered a pass.

Remaining next source task: resolve `ramp-i805-sr54-4` (I-805 SB →
SR-54 W) to the actual western compound and upstream lane choices;
then unify source ownership and generate native candidate roads, terrain,
rail, both trails, supports, guardrails, signs, navigation and colliders
from that same source. Reconcile the remaining local signal turns and
every directed transition; resolve global export and readiness gates
without changing guards or unrelated projects. Compare actual engine
overhead and oblique images with the supplied owner satellite reference.
No comparison images, actual runtime match, native candidate replay or
release approval are claimed by this pass; staging remains held.
