# I-5 return chassis-corner footprint

Validation parent `8db2321aee67daa8238996912e80ec617863f63c`. The standalone
probe uses the fixed poses, both index buffers and f32 vertices exported by
Road Integration at `0d4da24a4ed85b34cadedff1ae4961c754b619f0`. It reads the
stock BRZ half-extents from that same revision. For each bottom corner it
applies the replay yaw and tests whether a vertical ray can intersect the
candidate in plan. This is a necessary condition for measuring clearance.

Run on Node 24 from the validation checkout, with a clean road checkout at
the revision above and world commit `8936913b77ce71f693213561c2d261402719a2d1`
available in its Git database.

```sh
node --test scripts/validation/i5-return-corner-support.test.mjs
probe="$PWD/scripts/validation/i5-return-corner-support.mjs"
(cd "$road_checkout" && node "$probe")
```

The geometry unit tests passed. The second command produced exit 1 with 69
of 72 corners covered in each winding. Its JSON lists each uncovered corner.
Road Integration owns the pose or endpoint-support correction. Independent
Validation can repeat this screen on the corrected input before native
wheel and chassis measurements. The separate Coronado original-input gate
is still pending.

## Independent repeat on the revised interior poses

Validation parent `0362c449f75a57c45e1c749d1f9591ee549318c6`.
Using the commands above on the clean road fixture
`0359a5797604b9dd9df39beaba8ee3077795fc55` reproduced input SHA-256
`528e80806c799141bdc82c8d2d559dca1d78863e36a1b70e1e462f9983ec409a`
for the same world revision. All 64 projected stock-BRZ corners were inside
the isolated pavement in each winding across 16 stationary poses. The
smallest horizontal distance to a perimeter segment was 0.358131 m, at row 5
and local chassis coordinates X −0.89 m, Z −2.12 m, in both windings.
Shared triangle diagonals were excluded from the perimeter calculation.
Three offline geometry tests passed. The script continues to accept the
original pinned input for reproducing its three endpoint misses.

Changed this checkpoint and the two corner-support scripts named above.
Road Integration's native runner can now measure wheel contacts and vertical
chassis clearance on these interior poses. Both omitted end transitions
still need adjoining pavement for a driven trial. The separate Coronado
4600 → 4602 original-trace repeat remains open.
