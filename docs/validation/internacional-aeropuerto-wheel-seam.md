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
