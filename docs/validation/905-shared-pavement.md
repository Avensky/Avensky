# Westbound SR-905 shared pavement

Offline acceptance passed on #542 at `fa060c955dced4f11b59ba190c7ba4639c2c4c02`.
Validation parent was `b15c1638c9662b39d61754a8e289b200cc93329a` on
`pipeline/world-road-regressions`. The two new files are this record and
`frontend/tests/fixtures/905-shared-pavement.mjs`.

For synthetic fixture `r06-sr905-west-to-i5-south`, the independent Rapier
probe casts down at the midpoint between consecutive chassis centers. A hit
must lie within 5 mm of the interpolated pavement height. Both paths crossed
the three collider owners in order, from SR-905 to shared west pavement to
southbound I-5. Dropping only the shared pavement from an in-memory copy
exposed the expected gap.

| Path | Midpoints | Intact misses | Missing-pavement control misses | First missing interval (zero-based) |
| --- | ---: | ---: | ---: | ---: |
| BRZ | 2,298 | 0 | 640 | 339 |
| Sierra | 2,283 | 0 | 635 | 331 |

With Node 24 and the locked frontend dependencies in both checkouts, set
`ROAD_CHECKOUT` to the isolated #542 checkout. Run from the validation root.

```sh
test "$(git -C "$ROAD_CHECKOUT" rev-parse HEAD)" = fa060c955dced4f11b59ba190c7ba4639c2c4c02
node "$ROAD_CHECKOUT/frontend/scripts/905-westbound-clearance-fixture.mjs" > /tmp/r06-shared.json
node frontend/tests/fixtures/905-shared-pavement.mjs /tmp/r06-shared.json
node --test frontend/tests/905-opening-sweep.test.mjs
```

The runner verifies the SHA and fixture digest. Both existing sweep controls
also passed. The result covers sampled centerline geometry. Wheel loads,
gaps between samples, staged driving and physical-device behavior remain
outside this measurement. The next independent validation step is to
reconstruct the individual tire positions at the two owner transitions and
check their supporting faces against the same pinned geometry.
