# Coastal approach collision checkpoint · December 10

Run from the repository root with Node 24.

```sh
node scripts/validation/coastal-approaches.mjs
node --test --test-isolation=none frontend/tests/coastal-{approach,shoulder}-regression.test.mjs
```

Validation parent `5ac187f4fdc238d0cf42a2bbae7ebf59c2e2b6fc` adds the
[ribbon and rail checks](coastal-shoulders.md) to main
`38420b5ee913751ba6e0c01e8728171cc805195a`. The report includes SHA-256
for both the saved fixture and the collision catalog. No layout was rebuilt.

Reviewed changes since the previous checkpoint in [#520](https://github.com/Avensky/Avensky/pull/520)
at `5b123eb1` (regional session and package checks), [#542](https://github.com/Avensky/Avensky/pull/542)
at `87b42294` (ramp mouths, level-aware seam checks and road clearance)
and [#547](https://github.com/Avensky/Avensky/pull/547) at `37923579`
(urban access and pavement conflicts). None changes this fixture or its
road catalog. These are comparison revisions only.

## Reproduce the right curb offset

Inspect `curbGaps[0]` on each right edge. The measured right curb begins
50.024 mm after the asphalt starts on both 96 m approaches. The first
station is about 125 mm in, so sampling alone would miss this. Inspect
the first 5 cm of the right curb on `road_narrow` at the harbor and
hillside joins before assuming the barrier reaches the socket. The largest
full-width interruption in the projected asphalt is 0.189 mm.

The check projects the actual scaled triangles onto local Z and reports
uncovered intervals in descending length order. This catches absent strips
but cannot identify every hole within a strip. A second check intersects
each side with 385 midpoint planes, 1,540 samples in all. The largest lateral
asphalt-to-curb separation is 17.396 mm. At those stations the adjoining
terrain sits 200 mm below the asphalt at both approaches. The check also
requires terrain under positive gap midpoints. A measured separation does
not establish a tire impact. Baseline ceilings allow improvements.

Node 24.22.3 passed 12 tests with zero skips. Two CLI reports matched byte
for byte. The combined test run used a local cache of Node's stripped
TypeScript for memory limits. No server replay, browser, multiplayer,
device or live-world check was performed. Next compare GPS samples with
the two deck triangles per viaduct cell. Wheel contact, wet/dry handling
and two-player recovery still need independent replay evidence.
