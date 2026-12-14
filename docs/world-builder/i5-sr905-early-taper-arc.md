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
