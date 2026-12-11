# R06 westbound opening sweep

Independent offline acceptance for synthetic fixture `r06-sr905-west-to-i5-south`.
Target #542 is `23482110ff703206dabab9ddc15a5312ff8b284f`; the reproducible
fixture SHA-256 is `7490750afd16c7c254838401278e053115bf895176f4ef55822087f54e03bb50`.
Validation parent is `c1639ba9853a52eb493e3ac2d94761a7e829fa03`.
The target's test checks individual chassis poses. This test also checks
the intervals between poses using the supplied solid barrier parts.

| Vehicle | Swept intervals | Fitted opening hits | Intact median hits | First intact interval (zero-based) |
| --- | ---: | ---: | ---: | ---: |
| BRZ | 2,298 | 0 | 111 | 916 |
| Sierra | 2,283 | 0 | 138 | 894 |

Both first witnesses identify `barrier-foot-bi-sr905-west-0-median`.
The route runs from `bi-sr905-0` across shared west pavement to
`bi-i5-0-1`. The query sweeps the target's level chassis box along
each linear center chord. To bound intermediate yaw, it expands both
horizontal half-extents by the maximum corner displacement over the
shortest angular arc. Maximum expansion was 28.2 mm for the BRZ and
37.9 mm for the Sierra. An expanded-box hit is a conservative flag.
Counts are intervals, so adjacent hits can be on the same barrier.

## Reproduction

Use Node 24 and the locked frontend dependencies in both checkouts.
From the validation checkout, set `ROAD_CHECKOUT` to an isolated clean
checkout of the target SHA and run:

```sh
test "$(git -C "$ROAD_CHECKOUT" rev-parse HEAD)" = 23482110ff703206dabab9ddc15a5312ff8b284f
node "$ROAD_CHECKOUT/frontend/scripts/905-westbound-clearance-fixture.mjs" > /tmp/r06-westbound.json
node --test frontend/tests/905-opening-sweep.test.mjs
node frontend/tests/fixtures/905-opening-sweep.mjs /tmp/r06-westbound.json
```

The replay checks both revision and content digest. A synthetic narrow
barrier midway between clear endpoints exercises the missed-contact control.
The acceptance command exits nonzero for fitted hits or a missing intact
control response.

**Next owner:** #542 roadway integration can use these barrier IDs and
intervals to compare the moving, server-side rail representation. This
receipt covers static geometry and interpolated poses. Wheel contact,
suspension motion, surveyed construction, staged driving and device behavior
remain separate. The validation checkout contains only the runner, its
test and this record for this change.

Two independent exports and replay reports matched byte for byte. Nine
validation tests passed, including a rotating-box control whose two endpoint
poses both clear the post. The target's own fixture test passed separately.
