# Stock BRZ pavement elevations on the I-5 return

Validation parent `934ae55e459249a1d9fe4d37cd31ef3433a8fd7f`. This
independent offline screen uses Road Integration's inactive 4291 → 3608
candidate at `3e68bbffec9cdba4929cd3d06fa80411c8e744e4`, world
`binational_practice` at `8936913b77ce71f693213561c2d261402719a2d1`,
and fixed-pose input SHA-256
`528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a`.
The probe interpolates the candidate pavement elevation beneath each of
the four stock wheel offsets on the exported f32 mesh. It checks both
face orders and rejects a missing intersection or multiple distinct levels.

All 64 wheel locations across 16 stationary interior poses had one pavement
elevation in each winding. Corresponding heights agreed within 0.000001 m.

| Measured slope | Minimum | Maximum |
| --- | ---: | ---: |
| Front axle, left to right | −2.5917% (row 35) | −0.9127% (row 5) |
| Rear axle, left to right | −2.5916% (row 35) | −0.9128% (row 5) |
| Rear axle midpoint to front | −2.4666% (row 5) | −0.4475% (row 35) |

Run from the validation branch on Node 24 with a clean checkout of the
pinned road tool and the world commit available to Git there.

```sh
node --test scripts/validation/i5-return-{axle-heights,corner-support}.test.mjs
probe="$PWD/scripts/validation/i5-return-axle-heights.mjs"
(cd "$road_checkout" && NODE_OPTIONS=--max-old-space-size=340 node "$probe")
```

The new probe, its test and this checkpoint are the changed files. Five
offline tests passed. The probe prints per-row heights for both windings
and the paired release digest. Road Integration's native runner owns the
next comparison of wheel contact, collider attribution and chassis clearance.
This screen excludes the two end transitions and vehicle dynamics.
The original-input Coronado 4600 → 4602 repeat still needs its trace.
