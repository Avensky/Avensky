# Cays causeway and residential spine, node 4351

Independent Validation, `pipeline/world-road-regressions`, parent
`d55564d7c75797e63c77db7c3b0d90969dbdbc39`. This check follows the
Silver Strand junction at node 1400 inland to the next turn. It uses
the serialized `binational_practice` graph, the candidate's own GPS
route builder and its terrain survey.

| Input at shared-road draft #638 | Git revision or blob |
| --- | --- |
| Road candidate | `8936913b77ce71f693213561c2d261402719a2d1` |
| Collision | `abe8db4a346bf45e5b47aed60a2024f8ae227f08` |
| Navigation | `0c0c2e11dd95a2061ebd4368e470376632358dc3` |
| Vehicle configuration | `2f5dd30f382c3fd632f22eb3d8f191a484161bfa` |

From the validation checkout, use Node 24 and a separate clean checkout of
the candidate. To create a disposable copy and run the complete test:

```sh
target=$(mktemp -d)
git fetch --depth=1 origin 8936913b77ce71f693213561c2d261402719a2d1
git worktree add --detach "$target" 8936913b77ce71f693213561c2d261402719a2d1
CAYS_ROAD_CHECKOUT="$target" node --test scripts/validation/cays-spine-turn-support.test.mjs
```

The test places the stock BRZ's front and rear wheel centers using the
server axle offsets and track widths. It samples each straight GPS polyline
span at intervals of at most 0.10 m, using each adjacent heading at a shared
vertex. Each wheel sample must find one of the two named firm road panels
within 0.03 m of the guide elevation. Counts include vertex samples from
both headings. They measure geometry at simulated poses, independently of
vehicle speed or tick rate.

| Directed turn | Poses | Wheel samples off the two panels | Acceptance |
| --- | ---: | ---: | --- |
| Causeway → spine, 11646 → 11648 | 422 | 0 of 1,688 | Pass |
| Spine → causeway, 11649 → 11647 | 490 | 29 of 1,960 | Fail |

All 29 returning samples had sand beneath them on
`south-bay-coast-strand-17`. At the first witness (x 17.944965,
z 1198.976723) the GPS elevation was 1.10 m and sand was at 0.99 m.
Fourteen samples occurred at the front wheel and fifteen at the rear wheel
on the same side. Removing only the spine from the passing inbound measurement produces
missing pavement at all four wheel positions on the same route. Node 24.24.0 reported two tests passed, one failed, zero skipped.
The strict pavement assertion returns exit code 1 on this candidate.

Road Integration owns review of the returning GPS turn against the corner
of `south-bay-coast-cays-spine` and `south-bay-coast-cays-causeway`.
Independent Validation can compare both movements on a successor once its
road inputs are pinned. Native wheel contacts, suspension response, chassis
clearance, effective room revision and staged driving remain unmeasured.
The separate original-input Coronado 4600 → 4602 replay remains open.
