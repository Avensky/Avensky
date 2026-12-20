# Sweetwater I-5 NB → SR-54 EB grade review

Road Integration, draft #542 from 11dc0663be34743fd18119f43132c88c17a48b00.
Target: the Barrio Logan San Diego–Baja world, binational_practice.
The script reads the named saved collider blobs directly from Git. It converts
the two grid columns to world coordinates and measures rise over horizontal
run on both edges and the midpoint. Each interval includes XYZ endpoints for
the longitudinal center profile. Rows are zero-based. A positive grade change
indicates a sag and a negative change a crest.

| Saved source | Piece and row | Center grade before → after | Change on edges (percentage points) |
| --- | --- | --- | --- |
| Main 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd | 0-154, row 5 | −0.0082% → +8.0019% | +7.902, +8.121 |
| #638 9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac | 0-56, row 22 | −0.0109% → +8.0001% | +7.907, +8.117 |

The #638 boundary from 0-56 to 56-86 has a maximum edge plan gap of
0.015 mm and less than 0.001 mm of elevation mismatch. The 8-point
break occurs inside the first piece. Main also has a separate −7.997
point crest at row 20. That crest still requires review.

The script generates a separate parabolic sag study for each source,
tangent to the adjoining center grades. It retains the lateral section
and bank and adds 11 rows locally. The centerline fit spans 35.78 m
on main and 11.93 m on #638. All successive center and edge grade
changes in the tested windows are below 0.75 percentage points.
Subdivision alone cannot establish ride comfort. The short #638 fit
still changes grade over substantially less distance than the main fit.
These are computed rows, with no installed collider or terrain replacement.

## Separate replacement comparison

At #661 fde43885401c1b3bfa7f259514174a167e449127 the saved collider
blob still equals #638. The generated composition designates the old ramp
for replacement. Measured separately, the packed swr-i5-north-east-feeder
has 38 intervals. Its largest successive center grade change is +0.8655
percentage points at row 34, entering a +2.2170% grade. The ownership
generator marks its 124.33 m span unclassified and forbids fill.
This feeder measurement covers only that generated object.

## Reproduce and continue

From #542 on Node 24:

```sh
git fetch origin 7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd 9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac
node frontend/scripts/sweetwater-nb-grade-profile.mjs > /tmp/nb-grade-profile.json
node --test frontend/scripts/sweetwater-nb-grade-profile.test.mjs
```

To reproduce the separate feeder comparison, generate the object in an
isolated checkout of the exact #661 revision above, then measure it from #542:

```sh
node --input-type=module -e "import {buildSweetwaterOwnership} from './frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs'; console.log(JSON.stringify(buildSweetwaterOwnership().roads.find(r=>r.id==='swr-i5-north-east-feeder').object))" > /tmp/nb-feeder.json
# In the #542 checkout
node --input-type=module -e "import {measurePieces} from './frontend/scripts/sweetwater-nb-grade-profile.mjs'; import fs from 'node:fs'; console.log(JSON.stringify(measurePieces([JSON.parse(fs.readFileSync('/tmp/nb-feeder.json'))])))"
```

Two focused tests passed. Road Integration next needs to pair the fitted
heights with actual terrain, shoulder extents and structural owners at
each edge and midpoint before choosing curve lengths. Ground-supported
share is unmeasured; no 80% finding is available. Long bridge spans,
dry-end mounds, LOD transitions and crossing clearances need separate
checks. Same-revision runtime overhead, driver and underside views,
native vehicle replay and the effective staging room remain unverified.
