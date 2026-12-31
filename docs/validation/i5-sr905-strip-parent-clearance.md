# SR-905 downstream strip and parent pavement overlap

Independent Validation on `pipeline/world-road-regressions`, parent
`213b5b2aed9d632bcbbfffb3eb29008580355f11`. This new scripted case
uses Road Integration's inactive study at
`a38fbf32674fb18137478be1d11e0496706411d9` and the installed-source
`binational_practice` world at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
The fixture retains the directed 3602 → 4290 link.

The test regenerates both meshes, verifies their independent geometry hashes,
clips each downstream triangle against each parent triangle in X/Z, and
evaluates both height planes at the vertices of every positive-area
intersection. Plane-height differences are affine within each intersection,
so their extrema occur at those vertices.

| Measurement | Result |
| --- | ---: |
| Common pavement footprint | 6.042604 m² |
| Minimum strip height minus parent height | 0.000000 m |
| Maximum strip height minus parent height | +0.369537 m |
| X/Z at maximum | 1078.666908, 2085.529245 |
| Strip face 0 / parent face 1 height there | 4.970707 / 4.601170 m |

**Acceptance:** the witness reproduces, but the two full meshes fail the
single-owner pavement check. Road Integration owns trimming or replacing the
parent faces in the overlap and defining a continuous perimeter. Independent
Validation can test the replacement against this witness before native driving.
These are offline triangle measurements. Wheel contact, effective shared-room
state and the independent Coronado 4600 → 4602 replay remain open.

## Reproduction

From the validation checkout with Git, tar and Node 24:

```sh
git fetch origin a38fbf32674fb18137478be1d11e0496706411d9 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-strip-parent-clearance.test.mjs
SR905_REQUIRE_DISJOINT_PAVEMENT=1 node --test scripts/validation/i5-sr905-strip-parent-clearance.test.mjs
```

The first command after fetch runs the pinned witness and a synthetic winding,
height and disjointness control. The final command requires disjoint pavement
and exits 1 on this candidate. Only this checkpoint and the standalone
validation test were added.
