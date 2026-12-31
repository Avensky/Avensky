# BRZ wheel tracks leaving the Internacional deck

**Offline pavement continuity failed on all four tracks.** At waypoints 21–22
on the directed route to Imperial Beach Palm bay `curb-park-bin-ib-palm-3-0-0`,
the installed Ysidro Port surface sits below the deck at each wheel's exit.
The probe includes only the solid Internacional deck pavement and
`bi-ysidro-port-0`. The previously reproduced parapet hit is a separate
finding in [the clearance checkpoint](ysidro-port-clearance.md).

| BRZ wheel ID | Chassis travel from waypoint 21 at deck edge (m) | Downward pavement step (m) |
| --- | ---: | ---: |
| FL | 6.322 | 1.377 |
| FR | 8.821 | 1.622 |
| RL | 8.848 | 1.370 |
| RR | 11.495 | 1.630 |

The static probe fixes the chassis heading along the directed chord and uses
axle and track dimensions from the target's `vehicle_setup.rs`. It brackets
each wheel center's deck exit to 1 mm, then samples the two named pavement
meshes 10 mm before and after that edge. The existing validation tolerance
for a pavement join is 5 mm. All distances are in game meters. Wheel forces,
actual vehicle pose, recovery, staging and physical devices remain untested.

## Reproduction

Use Node 24 and the locked frontend dependencies in both checkouts. Set
`TARGET` to a clean #520 checkout of
`c6c2e7f5da359af3bd1ba3e2f666be3898fd8498`. From the validation checkout:

```sh
node --test frontend/tests/ysidro-port-wheel-step.test.mjs frontend/tests/905-opening-sweep.test.mjs
RUN_DIR=$(mktemp -d)
AVENSKY_GARAGE_TRIP_ROUTE="$RUN_DIR/route.json" node --test "$TARGET/frontend/tests/regional-garage-trip-route.test.mjs"
node frontend/tests/fixtures/ysidro-port-wheel-step.mjs "$TARGET" "$RUN_DIR/route.json"
```

Six control tests passed, including a flat join, a 200 mm rise and drop, and
missing receiving pavement. The target GPS test passed with 20 lanes. Two
fixture runs produced identical JSON and exited 1 on the join tolerance.
The fixture verifies the target revision, waypoint digest and installed map
blob `6a1fb1df60a31d0362bb5683525f90302a0285dd` before measuring.

Validation parent on `pipeline/world-road-regressions` was
`1194170d29c8f6afb3fdde1984a4c99465e72642`. This batch adds the standalone
fixture, its control test and this checkpoint. Road Integration owns the
connector. On a candidate revision, export the directed route again, identify
the connector's actual pavement objects and check both wheel tracks across
each join before handing the crossing back for a driven test.
