# Sweetwater regional river and two-bank fit — held

Continuation from draft revision `6d75b45978de646d00b5bef88b04225176b7b968`.
**Do not merge, deploy, or present as an integrated visual match.** This
pass reconciles a real native shoreline boundary and creates actual
World Builder terrain-grid sources, without installing them in the
regional world.

## Native boundary and central crossing

The old channel departs from the reference straight datum by up to
197.74 m on the inland side. Moving the road centreline alone could place
dry ramp earthwork in water. This pass extracts the existing native bank
cross sections into `sweetwaterBankGeometry.mjs`, with **zero changed
vertices**: evaluation of the previous source block vs the extracted
function returned identical JSON (SHA-256
`3af19908969cc7aae83073054bbb0b1b45960e829d5e599bb466e482149a4a74`).
The installed coast still consumes exactly those original rows.

The held candidate uses these real boundaries:

- Mouth, native bank row 0, world X/Z **215 / 947**.
- Inland tie, native bank row 11, world X/Z **714 / 694**, halfway
  along the straight native section from 638/745 to 790/643. Both
  existing bank cross sections and every downstream native bank row
  after that cut are preserved exactly in the candidate source.

C2 quintic coordinate transitions join the existing straight-segment
tangents onto the reference channel center Z=8 over local X **−30 to
190**. This preserves the river under straight I-5, central flyovers,
and the short rail opening in the local plan. The western mouth and
eastern tail do not remain unrealistically straight through the native
coast. Bank elevation/width profiles fade to the real surveyed vertices;
an 80 m lip-to-lip channel is preserved through the reference core.
The inland cut is a provisional choice ahead of the actual I-805
crossing; do not move I-805 or its legal links to make this candidate fit.

Bundled sources supply both tidal banks and channel bed from identical
retained stations, so no independent chord fits open coincident-edge
seams. The terrain cap reads those packed physical triangles and only
lowers underlying terrain inside their footprint; it does not modify
unrelated terrain. A regional replacement must remove the old channel
cut and rebuild its tile ownership, not overlay these objects on the
previous flooded shape.

## Two continuous low bicycle ribbons

The fitted bank axis drives the 3.7 m bicycle surfaces, with profile
offsets derived directly from the reference width and low trail
positions. Keep Y=1.1 m and Z=−40 / 56 through the unchanged core.
The full riding widths stay fixed while the tails bend smoothly along
the channel. Candidate dry-side benches start at local X=−30 and share
the path source. Candidate low western deck ends start at X=−55; their
connections and foundations at the retained Bayside bikeway must be
fitted separately. The eastern ends are continuation sockets, **not**
connected paths to an existing regional endpoint.

The output is physical-style terrain-grid objects, not a screenshot
or registered world. The paths have no motor traffic flags. Native
physical wheel replay and the retained Bayside junctions are not
verified.

| Measured source/mesh result | Value |
| --- | ---: |
| Candidate channel length | 602.15 m |
| Minimum sampled centerline radius | 76.06 m |
| Minimum offset curve factor (must stay positive) | 0.208 |
| Bank/bed retained common stations | 69 |
| Bank plan / height vertex fit residual | 197.8 / 10.0 mm |
| North / south path rows | 90 / 98 |
| North / south riding contact probes (wheel-width inboard) | 2455 / 2455 |
| Missing riding probes | 0 / 0 |
| North / south dry bench probes | 2330 / 2330 |
| Missing dry bench probes | 0 / 0 |
| Minimum riding plane to bench gap | 0.095 m |
| Terrain/bed triangles | 1496 |
| Cycleway triangles | 372 |
| Dry-side bench triangles | 588 |
| Total candidate physical triangles | **2456** |

The probe uses normalized terrain triangles with the shared collision
diagonal, not the guide elevation. The candidate triangle count is gross,
not a net installed increase; old terrain and trails must be removed
by precise ownership and the full 30,720-shape ceiling enforced. It is
not proof of a budget-compliant regional export.

## Critical new constraints for the road fit

With the real channel tied inland, the unchanged reference SR-54 west
tails can no longer be accepted as dry ends. Full paved envelope
intersection, raw and fitted, reports:

- SR-54 W → I-5 S **1,321.56 m²** of water-lip envelope under a
  nominal embankment interval (raw 1,320.23).
- SR-54 W → I-5 N **1,210.19 m²** under a nominal embankment interval
  (raw 1,209.23).

The two long central flyovers and I-5 retain their intended bridge
intersections. The I-5 decks' minimum modeled deck-to-bike height gap
is 4.0 m (3.25 m after the modeled 0.75 m soffit). No insufficient
trail gap found on the screened reference pavement. This is a
pavement screen only, **not** clearance from actual piers, rail, guards,
retained ground or final terrain.

The inland tie must be solved together with the eastern road
continuations: move only the outer dry road tails while preserving all
four main connector curves and lane widths, reattach every I-805
movement to stable existing ports, and keep the rail opening on the
correct side. Do not simply make those dry spans longer bridges to
hide the conflict.

Full lip-envelope intersection against retained native road source,
before → fitted candidate:

| Protected road | Area (m²) before → after | Min. deck above water datum after |
| --- | ---: | ---: |
| ramp-i805-sr54-3 | 0 → 314.10 | 18.81 m |
| ramp-i805-sr54-6 | 0 → 408.73 | 19.04 m |
| ramp-sweetwater-i805-on-s | 387.70 → 457.65 | 6.93 m |
| i805-south-4 | 892.23 → 920.75 | 11.25 m |
| i805-north-7 | 49.37 → 49.77 | 11.82 m |

Existing I-805 road rows remain unchanged. Those newly affected
footprints require retained understructure and earthwork clearance
checks, not only a centerline screen. The user-requested dry bridge
ends must not be converted to water-support fill.

## Verification

- Prior head `6d75b45978de646d00b5bef88b04225176b7b968`: World
  Builder placement [run 49950937281](https://github.com/Avensky/Avensky/actions/runs/49950937281),
  placement job 153962405716, **16/16 focused source tests passed**.
  Four other workflows and the installed-map native server replay
  passed. The production export check failed again:
  `Layout limit: 30720 shapes (this layout uses 31997)`. The latter
  replay was the existing installed world, not the new reference
  candidate. No gate was relaxed.
- This pass: `node scripts/audit-sweetwater-regional-waterway.mjs`
  prints all source measurements, raw and fitted overlap, and protected
  roads. The first 22 focused source tests passed locally (six new).
  Five additional earthwork profile tests passed. Attempted the old
  isolated playable review test too, but this sparse executor has no
  local `@dimforge/rapier3d-compat`; it could not start. This is not
  a native driver's replay.
- The focused World Builder CI step runs the waterway receipt and
  tests before the full regional export gate. It does not replace
  that gate.

Still held: regional road and rail ties, exact downstream E Street
braid, both real Bayside path junctions and their continued routes,
protected I-805/other structure clearance, dry-end road earthwork,
synchronized terrain/collider/navigation/paint/guardrails, shape
budget, complete native movement replay, and overhead plus oblique
actual regional game renders compared to the user's satellite
references on the same revision.
