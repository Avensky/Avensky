# Wheel support at the Internacional to Aeropuerto deck seam

On World Core `160cff9bd59b09d1f431bb28122f1b9929976952` (installed map
blob `6a1fb1df60a31d0362bb5683525f90302a0285dd`), all four stock BRZ wheel
tracks exceeded the existing 5 mm pavement join tolerance at the first
deck junction of the proposed Otay detour. The fixture independently
rebuilds the installed GPS lane pair 184 → 188 identified by Road Integration
at `8d0f08093e31a72ea0c3eb4441523fe0edeb2ce4`.

| Wheel | Rays missing both decks | Largest sampled drop across a pavement join |
| --- | ---: | ---: |
| Front left | 45 | 78.2 mm |
| Front right | 25 | 38.8 mm |
| Rear left | 46 | 79.6 mm |
| Rear right | 26 | 36.8 mm |

Each track has 721 downward Rapier rays, at most 25 mm apart on each GPS
chord, with the wheel offsets rotated into that chord's heading. All rays
found pavement when the separate `bi-chaparral-centro-0` mesh was included.
Each maximum drop occurs leaving `bi-internacional-deck-1` for that road.
The rear-left witness brackets chassis stations 9.413–9.438 m from the
start of lane 184. This static test evaluates three authored pavement
objects. Suspension loads, chassis contact and the driven trip remain open.

With Node 24 and the locked frontend dependencies in both checkouts,
run from the validation branch with TARGET at the pinned World Core SHA:

```sh
node frontend/tests/fixtures/aeropuerto-wheel-support.mjs "$TARGET"
node --test frontend/tests/{905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

Two executions emitted identical reports and exited 1 on the seam check.
The seven existing geometric controls passed. Changed files are the new
fixture and this checkpoint, based on validation parent
`ea0ef41e3427b33ff929394d8004e24d60069831`. Road Integration owns checking
the pavement ties across both wheel tracks before proposing the detour for
a driven replay. The direct Ysidro connector remains a separate gate.

## Independent replay of the fitted through-deck joint

Validation replayed the two pavement objects exported by Road Integration
at `c88fdc5cb9edf0d2358d8b687723e2a0180f644b` against the World Core
target and map blob above. The fixture pins the SHA-256 of the two objects,
retains the original Centro road and tests both GPS traces for lane 184
to lane 188. It also sweeps a 4.24 × 1.78 m BRZ footprint against all six
solid Internacional and Aeropuerto parapets. The clearance envelope extends
from 0.5 m below to 1.5 m above the GPS surface and includes rotation at
each waypoint.

| GPS trace on the candidate | Rays across four wheels | Missing deck | Maximum sampled pavement join step | Parapet sweep hits |
| --- | ---: | ---: | ---: | ---: |
| Original, 11 waypoints | 2,884 | 0 | 0 mm | 0 of 19 intervals |
| Rebuilt, 10 waypoints | 2,880 | 0 | 0 mm | 0 of 17 intervals |

The installed baseline still fails with 142 deck misses and a largest
sampled step of 79.6 mm. Both candidate runs produced identical reports.
Seven geometric control tests passed. The validation change updates this
checkpoint and `frontend/tests/fixtures/aeropuerto-wheel-support.mjs` from
parent `e02116b4e5e87168946152a0c1e4a0495b97d962`.

With Node 24 and locked frontend dependencies, set `CORE` and `ROAD` to
absolute checkout paths at the World Core and Road Integration SHAs above.
From the validation checkout run:

```sh
node "$ROAD/frontend/scripts/ysidro-through-deck.mjs" "$CORE" --export-pavement > /tmp/through-deck.json
node frontend/tests/fixtures/aeropuerto-wheel-support.mjs "$CORE" /tmp/through-deck.json
node --test frontend/tests/{905-opening-sweep,ysidro-port-wheel-step,ysidro-side-budget}.test.mjs
```

This closes the static through-deck wheel-support and parapet check for
the exported trial. Road Integration owns the next test: drive a stock BRZ
across just this fitted joint in an isolated native replay and record wheel
contact and suspension travel. The direct Ysidro exit and World Core's
original-garage trip remain open.
