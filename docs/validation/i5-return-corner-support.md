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
