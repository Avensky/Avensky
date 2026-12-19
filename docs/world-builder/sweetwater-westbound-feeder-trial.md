# Western SR-54 regional feeder — held trial, not accepted

2026-12-19. Continue the existing draft #661 from exact parent
`f06e8150a07dcf4f6a03699dbebdee803950c3d4`. The previous held
E Street NB pack and all of its directed guide edges remain intact.

## Actual regional directions

The old prose mislabeled the last outstanding movement. Native ramp
`ramp-i805-sr54-4` starts at `i805:forward:487.6317`, exactly the
junction between `i805-south-2` and `i805-south-3`, and ends at
`sr54:reverse:322.9271`. This is **I-805 S → SR-54 W**.
`ramp-i805-sr54-2` is the retained NB → W movement
(`i805:reverse:707.6317`). The real intervening western exit
`ramp-i805-sr54-8` is **SR-54 W → I-805 S**, at
`sr54:reverse:542.9271` (shared end/start of west-5/west-6) to
`i805:forward:707.6317`. Historical NB/SB prose labels should
not drive new signs. The fitted road IDs, stable nodes and previously
installed route/asset data are unchanged.

## Concrete source trial

Screened direct and two-stage C2/grade approaches from the original
native ramp; the retained exit's real loop blocks direct late entries.
Preserved the best clear early two-piece arch from ramp row 9 to the
right-hand auxiliary offset of actual `sr54-west-5` row 9, together
with a reproducible after-exit alternative to west-6 row 2. Build
`sweetwaterWestboundFeeder.mjs` from the native survey, rigid local
reference frame, parent terrain/road sources and original seam widths.
The candidate is packed by the existing pavement fitter; no affine
rescaling or narrowing of the four travel lanes, no fill or support
ownership under the trial arch.

| Early arch source receipt | Result |
|---|---:|
| Total length | 204.092 m |
| Analytic minimum radii | 54.564 / 53.730 m |
| Highest analytic grade | 7.821% |
| Packed triangles | 248 |
| Lane-edge and centre contact probes | 858, 0 missing |
| Highest sampled height residual | 5.983 mm |
| Max pack plan/surface residual | 33.805 / 6.612 mm |
| Native, intermediate and receiver edge seam gaps | under 1e-8 m |
| Raw/packed conflicts with protected and composed roads, rail and both trails on arch alone | 0 m² |

The packed arch has a 60.442 m² crossing over the retained Sweetwater
off-S connector (minimum deck-top gap 6.538 m) and a 55.603 m² crossing
over the retained SR-54 W → I-805 S exit loop (6.236 m). Other screened
native crossing gaps exceed 13 m. No arch water/trail/rail overlap.
The deck screen is **not** a soffit, structural, vehicle, or final world
acceptance test.

## Why this is NOT a valid merge

Opening a full 3.65 m fifth lane at the early mouth and recovering the
four-lane section over 60 m keeps the native lane-centre datum.
However, the existing exit is only 16.215 m downstream and the
existing two-plus-two system fork is just 82.814 m downstream.
The widened receiving window produces 199.915 m² same-level overlap
with the retained exit (existing native projection has 181.335 m²
at its mouth; additional overlap 18.581 m²). No new merge-to-exit
weaving opportunity can be inferred from that overlap. The later
arch to west-6 row 2 has 29.267 m² raw / 29.227 m² packed
insufficient-clearance overlap with the same exit loop, so simply
moving the merge after that exit is also not an accepted solution.

Retain both reproducible trial fits and the blocked receiver footprint.
Do not append their guides to the composed directed graph, remove the
missing movement, or emit installed bridge/terrain/sign geometry.
Next: solve the real upstream exit and the incoming ramp as a coupled
grade-separated braid or coordinated relocated inland fork, including
full-width transition distance and access to **both** I-5 terminal
directions, then screen the entire assembled footprint and supports.
Preserve the I-805 NB → W entry and SR-54 W → I-805 S exit, including
the existing public sign ownership; derive revised lane arrows,
exit plaque, advance and gore signs through the existing guide
generator once the true graph is resolved. No new yellow EXIT ONLY
inferred from this trial, no GPS exposure for hidden routes.

## Verification and gates

`node scripts/audit-sweetwater-westbound-feeder.mjs` prints raw and
packed actual-source geometry, baseline exit overlap, contact and
direction receipts. `node --test frontend/tests/binational-sweetwater-westbound-feeder.test.mjs`
passed **3/3** locally on Node 24.24.0; the negative receiving tests
intentionally assert the unresolved regression, not an accepted merge.
The complete held source test command also passed locally **92/92**,
zero failures (107.0 s). Both commands are included in the held
source CI step.

At the exact parent, [World Builder placement run 50075954635](https://github.com/Avensky/Avensky/actions/runs/50075954635)
(job 154383576400) passed **89/89** held source and **7/7** installed
sign tests, then failed the production export budget (31,997 shapes
versus 30,720). Server job 154383576935 passed the installed 17-route
South Bay driving suite and regional-readiness 2/2; the other four
workflows succeeded. Those are installed-world replays, not replay
of the held candidate. Do not relax the production budget.

No native runtime source activation, reference-fit comparison images,
candidate replay, integrated terrain/structure/collider acceptance,
or staging approval. All original gates and global public exit
inventory remain open. Staging remains held.
