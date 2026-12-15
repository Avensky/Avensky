# I-5 exit approach and arc elevation study

Road Integration, parent `fd26bd6dccb8b77a9d4be8bab6e96edddf403da4`.
Disposable fixture `south-bay-i5-sr905-early-taper-arc-v1` uses main
`f786ff72879b2acc134aae3755ae703cfd0e4f34` and directed lanes 3602 → 4290.
The source map is binational_practice. The generator extends the freeway
crossfall through a widening starting 3.65 m along lane 3602. At station
92.795658 m the same two vertices start the 15 m radius arc. Each edge
interpolates to the corresponding installed ramp elevation. The 49 sections
form a single firm terrain grid with 96 triangles. Serialized patch SHA-256
is `e51e568d35dbcfffb39d1ac722975ceed29edb60006257b5ab8c7e1d5115fb95`.

Eight focused Node 24 tests passed, including reconstruction of every arc
section from the serialized collider and both edge heights at the ramp.
Triangle clipping found the trial surface up to 0.331732 m above the freeway
and 0.300966 m below the west receiver. Keep this linear elevation profile
inactive. The Independent Validation handoff is the emitted patch and the
three named overlap extrema. Road Integration next fits the overlapping
triangle edges and rechecks the downstream ramp seam. Native driving,
clearance, effective room revision and device acceptance remain open.

```sh
node frontend/scripts/i5-sr905-early-taper.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{early-taper,receiver-turn,exit-taper}.test.mjs
```

## Support-fitted trial on directed lanes 3602 → 4290

Road Integration parent `ec72060eeee2ffdf351d00ebe5df44f198293acd`.
Fixture `south-bay-i5-sr905-support-fit-v1` uses the same installed source,
plan, width and terminal ramp seam. Along each edge it takes the highest
of the three named firm surfaces where present, interpolating by edge
distance across unsupported spans. The first and last rows retain the
control elevations. The CLI emits the candidate and a full triangle-overlap
comparison. Patch SHA-256 is
`c5d1a917660018819e2b830676f16b90130a6dc4b33b64553d83aa580fcf5fc9`.

| Offline geometric measure | Linear control | Support fit |
| --- | ---: | ---: |
| Greatest height above I-5 | 0.331732 m | 0.445369 m |
| Greatest depth below west SR-905 | 0.300966 m | 0.040137 m |

The steepest fitted edge climbs 16.64% (rows 26–27, side 1). The greatest
crossfall magnitude is 18.67% (row 26). Keep the trial inactive.

Clipping the two installed receiver/ramp surfaces to each candidate triangle
also exposes an unavoidable conflict at game X/Z (1082.097808, 2078.161055).
The west receiver is at Y 5.378152 m and the directed ramp at Y 5.315226 m.
A single height there must differ from at least one by 31.46 mm or more.
These are authored game coordinates. The effective room revision, wheel
contact, native clearance, staging and device behavior are unverified.

Reproduce in the road checkout with Node 24 and the pinned main commit available:

```sh
node frontend/scripts/i5-sr905-early-taper.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --fit-support
node --test frontend/scripts/i5-sr905-{early-taper,receiver-turn,exit-taper,receiver-fit}.test.mjs
```

The generator, receiver-fit geometry helpers and early-taper test changed;
all 13 focused tests passed. Independent Validation can reproduce the clipped
witness and grade extrema from the emitted patch. Road Integration next needs
a disposable fit that splits the taper at the freeway pavement boundary and
gives the overlapping terminal surfaces an explicit transition. The named
installed control remains the integration reference.

### I-5 pavement boundary split

Road Integration parent `5d16dc5b6b251cbad8e35439a4df7492c3cea270`.
The disposable `south-bay-i5-sr905-edge-split-v1` mesh retains the installed
`bi-i5-0-1` surface across 345.319125 m² of the fitted taper. Only the
91.513416 m² outside that ribbon is emitted, as 88 world-space XYZ triangles.
The new boundary vertices on the freeway take its interpolated elevation.
The test clips every output face against the parent and the freeway, checks
pairwise overlap, conserved area and boundary heights. These are offline
geometry checks for directed lanes 3602 → 4290, on the pinned main map.
Exterior mesh SHA-256:
`98aa7221e87f204b7ba711bae6eb3d9bc2bf9a4e7f6ae0c37eab3f8296420f60`.

```sh
node frontend/scripts/i5-sr905-edge-split.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{edge-split,early-taper,receiver-fit}.test.mjs
```

Eight focused tests passed with Node 24.24.0. The generator and regression
are the two new edge-split scripts. Independent Validation can compare the
emitted exterior with the pinned freeway triangles. Road Integration retains
the terminal transition between the west receiver and ramp, where the two
existing heights differ. This triangle fixture is inactive. Native contact,
staged room geometry and driving acceptance remain open.
