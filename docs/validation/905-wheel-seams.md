# SR-905 wheel support across the two pavement joins

Offline acceptance passed for the synthetic R06 westbound connector on #542 at
`2f2ef36784baa92f0d3927459be7a444dbef3b5c`. The export digest was
`7490750afd16c7c254838401278e053115bf895176f4ef55822087f54e03bb50`.
Validation parent on `pipeline/world-road-regressions` was
`315b76f3450cf99c346ad667e099c556186cce81`. This batch adds this record
and `frontend/tests/fixtures/905-wheel-seams.mjs`.

The probe reconstructs four wheel centers from each exported chassis pose
using the target's BRZ and Sierra axle offsets and track widths. At each
position it casts a vertical Rapier ray from one metre above the chassis
center's pavement elevation to one metre below. It also probes each road
collider separately to measure height disagreement where two faces overlap.

| Vehicle | Wheel positions | Missing hits | Two owners at wheel | Missing hits with shared pavement removed |
| --- | ---: | ---: | ---: | ---: |
| BRZ | 9,196 | 0 | 647 | 2,507 |
| Sierra | 9,136 | 0 | 664 | 2,490 |

The greatest sampled overlap height difference was 0.00024 mm. Near the I-5
exit, the left tires could pick up the I-5 face, return to the shared face
and then reach I-5 again. For example, the BRZ front left first hit I-5 at
pose 842, returned to shared pavement at 858 and reached I-5 again at 940.
At pose 842 both faces were at Y 4.57 m. Requiring exactly two collider ID
changes would flag supported tires. Removing the shared collider exposed gaps
on all eight tracks. Raising it 20 mm in memory produced a 20.00 mm mismatch
on the BRZ front-left track, above the 5 mm tolerance.

Use Node 24 and the locked frontend dependencies in the validation and target
checkouts. Run these commands from the validation checkout:

```sh
test "$(git -C "$ROAD_CHECKOUT" rev-parse HEAD)" = 2f2ef36784baa92f0d3927459be7a444dbef3b5c
node "$ROAD_CHECKOUT/frontend/scripts/905-westbound-clearance-fixture.mjs" > /tmp/r06-wheel-seams.json
node frontend/tests/fixtures/905-wheel-seams.mjs /tmp/r06-wheel-seams.json
node --test frontend/tests/905-opening-sweep.test.mjs
```

Repeated ray reports matched byte for byte. Both existing opening-sweep tests
passed. These samples establish geometric support along the exported path.
Dynamic suspension loads, motion between samples, staging and physical-device
driving remain open. The next independent test is to compare the actual
native replay wheel coordinates at the shared-to-I-5 handoff with the two
pavement faces. The #542 owner supplies the replay trace for that comparison.
