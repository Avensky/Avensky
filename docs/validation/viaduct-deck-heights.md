# Viaduct GPS height checkpoint · December 10

Verified parent `7cab1afc95ac34979dcda46f2d275ccb907c4ea3` on
`pipeline/world-road-regressions`. See the [coastal checkpoint](coastal-approaches.md)
for the main revision and comparison drafts. No feature files changed.

```sh
node scripts/validation/viaduct-deck-heights.mjs
node --test --test-isolation=none frontend/tests/viaduct-deck-heights.test.mjs
```

The offline probe uses generated Three Cities sections. Each panel has
four test lines at 1/8, 3/8, 5/8 and 7/8 of the carriageway width.
It binds each line to the actual GPS height helpers, splits it at the
diagonal and compares the endpoints, seam and two midpoints to a separate
terrain triangle survey. Only the two inner columns of that panel supply
support. Overhead surfaces and raised parapets cannot mask a bad height.

Across 15 sections and 170 panels, all 680 lines split and all 3,400
sample heights agreed within one micrometre. Omitting the split in a
comparison line would miss the deck by up to 172 mm on ring 0, row 10,
track 3/8. The rotated, stacked negative control is synthetic. Its unsplit
error is 468.75 mm. Neither comparison describes an observed driving fault.

Two reports matched byte for byte. Node 24 passed three deck, five approach
and seven shoulder/rail tests with no skips. The shoulder suite reused
the memory workaround recorded in the coastal checkpoint. No browser,
physics replay, multiplayer or physical-device testing.

Next, compare full route polylines including trimmed lane ends and junction
turns with their bound deck panels. The probes here exercise the GPS
height helpers independently of route search. Wheel-contact, dry/wet
braking and two-client recovery still require separate evidence.
