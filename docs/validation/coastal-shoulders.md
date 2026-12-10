# Coastal pavement and rail regression checkpoint

Run these independent checks from the repository root with Node 24.

```sh
node --test frontend/tests/coastal-shoulder-regression.test.mjs
node scripts/validation/coastal-shoulders.mjs
node scripts/validation/coastal-shoulders.mjs .02
```

The test suite checks for regressions against the measured baseline. The
report prints the fixture digest and the worst location for every edge.
The optional positive argument sets a maximum absolute shoulder step in
metres for that invocation. The 2 cm example is an investigative target,
not an adopted release threshold. It exits 1 on the recorded fixture.
All seven focused tests passed on Node 24.22.3, including negative controls
for missing support, a depressed bank, an elevated lip and broken rails.

## Measured baseline

Source [38420b5e](https://github.com/Avensky/Avensky/commit/38420b5ee913751ba6e0c01e8728171cc805195a)
on main, using the checked-in [coastal fixture](../../frontend/tests/fixtures/regional-coastal-route.json).
The raw LF file SHA-256 was `4806dcd4207d0e5310c17530ed5ffacff110b1539693d05ffc4b29d668c3e137`.

| Pavement section | Maximum edge 0 step | Maximum edge 1 step |
| --- | ---: | ---: |
| Harbor grade | 20.74 cm | 20.00 cm |
| Bluffs | 21.71 cm | 20.20 cm |
| Hillside grade | 20.00 cm | 20.27 cm |

At 3,728 stations along the six edges, the diagnostic compares the
transformed road edge with the highest other solid terrain triangle at
the same x/z. Positive values mean the pavement sits above the adjoining
support. It samples endpoints and intervals no longer than 25 cm. The
largest measured step is at x −25.717, z −7.969 on bluffs edge 0. Inspect
`shoulderRow` in the coastal generator and test a graded shoulder before
changing vehicle suspension. A physical barrier can limit access to an
edge. This measurement alone does not establish a wheel impact or an
accessible route. The two model approaches are outside the ribbon check.

The three protected runs contain 108 physical beams and 105 adjoining
pairs. The largest 3D separation between beam centre endpoints is 0.015 mm
rounded up. The test allows 1 mm. The two rest-stop openings are intentional.
The test accounts for yaw and grade and excludes decorative posts. It does
not simulate vehicle impact, terminal coverage or rail deformation.

## Next run

The initial contract review covered #520 at `617515ee` (regional routing),
#542 at `133584e5` (survey and design validation) and #547 at `efb8b1bf`
(urban kits). None was merged into this test branch. Recheck their latest
changes first. Extend the edge measurement to the measured approaches,
then compare GPS heights against the viaduct's two collision triangles.
Use server wheel-contact and wet/dry replays for handling evidence. No
server, browser, multiplayer, physical-device or staging run was performed
for this checkpoint.
