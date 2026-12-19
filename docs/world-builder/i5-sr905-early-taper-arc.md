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

### Grading the exterior between the freeway and terminal edge

Road Integration parent `c7890be3f878b7b593d1cf66ab79629dbcbff1c8`.
Independent Validation isolated a transverse rise of 0.452174 m across
0.299913 m on face 8 of the split widening in draft #631 at
`d0444ae6aecfcfb204abea4db3e91d5521eb6f70`. The opt-in
`south-bay-i5-sr905-graded-edge-v1` uses the same 88 exterior triangles
and directed 3602 → 4290 connection. Each exterior vertex interpolates
between the nearest freeway pavement and the terminal cross-section using
its plan distances to those two boundaries. Both terminal corners and the
retained pavement seam keep their source heights.

On the pinned main collision map the transverse rise falls to 0.000519 m.
The largest grade in any direction across all 88 faces falls from 150.79%
to 7.99%. These are disposable game geometry measurements. At the existing
receiver witness X/Z (1082.097808, 2078.161055), the graded exterior
now reaches Y 4.955614 m, **0.422538 m below the west receiver** and
0.359612 m below the ramp. The earlier split reached the west receiver at
that point. This trial remains inactive. Matching endpoint heights alone
does not resolve overlapping surfaces inside the transition.

```sh
node frontend/scripts/i5-sr905-edge-split.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --grade-transition
node --test frontend/scripts/i5-sr905-{edge-split,early-taper,receiver-fit}.test.mjs
```

All nine focused tests passed on Node 24.24.0.
Exterior SHA-256: `5e9082f6d8277e9558a68c5892934f3da1e7d36d37427f56a81e4cf3b798146b`.
Independent Validation can repeat face 8 and the receiver witness. Road
Integration next needs to split the overlapping ramp and west receiver at
a designated handoff and fit that boundary. Native contact, effective-room
geometry, staged driving and physical-device checks remain open.

### Terminal pavement ownership study

On road parent `bc45fdcad223d51dab8917206653a512dbb99d5e`, independent
validation found the graded widening up to 0.661 m below the west receiver.
The disposable `south-bay-i5-sr905-terminal-partition-v1` fixture splits
that widening along both installed receiver meshes. Within the footprint,
the directed exit ramp receives priority over the west receiver; the
remaining polygons supply the infill. All three use the same vertex height
at a shared cut. This is a proposed arrangement in game coordinates.

| Owner inside the 91.513416 m² footprint | Area (m²) | Steepest triangle, rise/run |
| --- | ---: | ---: |
| bi-i5-905-ramp-0 | 36.531143 | 0.025874 |
| bi-sr905-west-0 | 24.136627 | 1.710405 |
| New infill | 30.845646 | 1.232132 |

The 170 candidate faces cover the graded footprint once. The west overlap
no longer duplicates the ramp there. However, snapping the west surface
to the ramp at its boundary produces a 171% local slope. The fixture stays
inactive. Adding it over existing colliders would reintroduce duplicate
surfaces. Road Integration next needs to fit the approach over a longer
distance and check the transition to retained pavement outside the cut.
Independent Validation can compare the partition areas, shared vertices
and steepest faces before a driving replay.

From the root on Node 24.24.0, with the pinned shared-world source available:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-terminal-partition.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{edge-split,terminal-partition}.test.mjs
```

The partition script reuses the polygon splitter in `i5-sr905-edge-split.mjs`.
The focused regression checks the source direction (3602 → 4290), containment,
single ownership, area, shared heights and the residual steep faces. Serialized
`faces` SHA-256 is `02f77ada604cc1bb0e1320750993873486e9a3156a2339f97d2e5be45a6f0b32`.
Three offline test records passed. Effective-room geometry, wheel contact,
clearance, multiplayer and physical-device verification remain open.

### Freeway-to-ramp approach fit

The optional `--fit-approach` study on parent
`5bdd97614b92e7cd05e0be4a6d80a62f4b17dcc8` interpolates between
the nearest points on the fixed freeway and directed ramp using horizontal
distance. The 170 faces retain their X/Z coordinates and owner assignments.
The fixture is `south-bay-i5-sr905-terminal-approach-fit-v1`.

| Steepest triangle rise/run | Partition control | Approach fit |
| --- | ---: | ---: |
| West receiver | 1.710405 | 0.087766 |
| Widening | 1.232132 | 0.094505 |
| Directed ramp | 0.025874 | 0.025874 |

The four offline tests passed on Node 24.24.0. They cover shared vertices,
the ramp surface, and 73 freeway-contact vertex visits. The fit trades
agreement with the installed west ribbon for a gentler approach. Its largest
absolute west-owned vertex residual is 0.496738 m, versus 0.062926 m in
Independent Validation's partition control. Keep the fit inactive.
Road Integration owns a compatible tie-in to the retained west pavement.
Independent Validation can compare the exterior joins on the two fixtures.
Native wheel contact and staged driving remain open.

```sh
node frontend/scripts/i5-sr905-terminal-partition.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --fit-approach
node --test frontend/scripts/i5-sr905-{edge-split,terminal-partition}.test.mjs
```

### West receiver tie-in under a bounded face grade

Road Integration tested the same directed 3602 → 4290 approach on parent
`c2c6df5ac373722b85111b522109bfd6c09b43a3`. The disposable fixture
`south-bay-i5-sr905-west-tie-v1` keeps the 170 triangles, their plan
coordinates and owners, and all sampled freeway and ramp contact heights.
The input is the `binational_practice` collision mesh from main
`f786ff72879b2acc134aae3755ae703cfd0e4f34`, SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.

The offline solver minimizes the largest west-owned vertex error under a
trial 10% grade limit in every direction on every triangle. It bounds the
gradient using an inscribed 16-sided polygon, then minimizes total vertex
height change from the previous approach at that error. The regression
measures actual triangle gradients and pinned source heights independently.

| Game geometry measurement | Previous approach | West tie |
| --- | ---: | ---: |
| Largest west-owned vertex mismatch | 0.496738 m | 0.317763 m |
| Steepest infill face | 9.451% | 10.000% |
| Steepest west-owned face | 8.777% | 8.777% |
| Steepest ramp face | 2.587% | 2.587% |

**The retained west pavement still fails the tie-in.** The emitted
`fixedEdgeWitness.pathXZ` follows existing triangle edges for 3.945923 m
from the fixed freeway to the west source point. Their source heights
differ by 0.711389 m. At 10% grade, that path can absorb only 0.394592 m.
At least 0.316797 m must remain while both endpoints and the footprint are
kept. The bound follows from the path and can be checked independently of
the optimizer. The trial grade is a design input in game coordinates.

Run from the draft root with the pinned commit present. Tested with Node
24.24.0, Python 3, NumPy 2.3.5 and SciPy 1.17.0. All five focused
tests passed.

```sh
node frontend/scripts/i5-sr905-west-tie.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{edge-split,terminal-partition,west-tie}.test.mjs
```

Independent Validation can replay the edge path between
`bi-i5-0-1` and `bi-sr905-west-0`. Road Integration next needs to
relocate the west tie beyond this footprint or reshape the adjoining west
pavement in a disposable replacement. Repeating vertex-height fits within
the same footprint cannot close the measured step at the trial grade.
This fixture remains inactive. Effective-room, native wheel contact,
staged driving, multiplayer and device verification are open.

### Relocated west tie across the freeway edge

Road Integration parent `988e029ac2eb5c000d1ffcda3f97be3c3f3fc7a0`.
Independent Validation's seven-face crossing on `d045ad9` bounded the
old west tie shortfall below by 0.317724 m. The new disposable fixture
`south-bay-i5-sr905-relocated-west-tie-v1` starts at the same fixed
freeway edge, turns perpendicular to that edge, and carries a 3.5 m wide
cross-section 12 m to a new end on `bi-sr905-west-0`. Both distances
are trial dimensions in authored game metres. This is a cross-section
of the transition, with two open sides.

The generator reads the collision and navigation blobs from pinned main
`f786ff72879b2acc134aae3755ae703cfd0e4f34`; both match main
`b485756378838412c63f3ee89c2f7bdae8e6087b`. It emits the local strip
and the west receiver triangles left after clipping it out. The previous
candidate faces are excluded from this standalone study.

| Offline measurement | Result |
| --- | ---: |
| Surface | 24 triangles covering 42.000 m² |
| West receiver area removed under the strip | 23.405378 m² |
| Freeway and relocated west end-cap height errors | Within 0.000001 m across both caps |
| Largest triangle grade in any direction | 8.512% |
| Overlap with the two I-5 ribbons, exit ramp and other SR-905 receiver | Below 0.000001 m² each |
| Largest remaining side step against west pavement | 0.580185 m |

At side 0, 1.950028 m from the freeway cap, the strip is at Y 4.718794 m
and the west source is at Y 5.298979 m (X/Z 1080.634322, 2084.548556).
The local caps meet, but this side still needs a transition before it can
support a continuous drive. The original directed connection 3602 → 4290
remains the navigation control. This fixture supplies neither a lane
realignment nor a vehicle replay.

Reproduce from the draft root with Node 24, and Python 3 with NumPy/SciPy
for the prior west-tie control:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-relocated-west-tie.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{west-tie,relocated-west-tie}.test.mjs
```

Independent Validation can repeat the end caps, single west coverage and
side-step witness. Road Integration owns extending the transition laterally
to the retained west ribbon and checking its intersection with the ramp.
Keep the fixture inactive. Effective-room, native wheel/contact and physical
device acceptance remain open.
Both focused offline regressions passed on Node 24.24.0 with zero skips.

### Lateral transition to the retained SR-905 west pavement

Road Integration checkpoint on `feature/sd-baja-highway-soledad-design`,
parent `9605fa81cab2ca7af567cf6d1e80abd79659839b`. The inactive fixture
`south-bay-i5-sr905-west-side-transition-v1` reshapes only the retained
west pavement in a trial 8 m band beside each side of the 12 m strip.
It preserves the strip faces, both cap heights and the directed 3602 → 4290
source connection. World and collision/navigation digests use the same
pinned main inputs as the relocated west tie above.

| Offline result | Measurement |
| --- | ---: |
| Largest side step before the transition | 0.580185 m |
| Height error along the full shared portions of both sides after fitting | <0.000001 m |
| Shared side intervals measured from the freeway cap | left 1.950028–12 m, right 8.675470–12 m |
| Changed west pavement footprint | 91.075813 m² |
| Largest grade in any direction on the retained west mesh | 24.752% |
| Changed west pavement inside the existing ramp footprint | 50.186975 m² |
| Largest west height change inside that overlap | 0.206009 m |

The emitted west faces preserve the original retained footprint, upward
winding and single coverage. The two fixed I-5 ribbons and the other
SR-905 receiver have less than 0.000001 m of west height change in their
overlaps. The ramp itself keeps its original geometry. Its overlap with
the adjusted west surface remains a blocker.

The original side witness at game X/Z (1080.634322, 2084.548556)
has strip Y 4.718794 m. At (1078.339904, 2080.098684), inside the ramp
footprint, the original west height is 5.278454 m. The direct 5.006567 m
chord is covered by the west mesh over its full length. Holding those two
heights requires at least **11.179%** grade somewhere on that chord.
Changing the blend width alone cannot meet the trial 10% limit there.

From the draft root with Node 24:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-west-side-transition.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{relocated-west-tie,west-side-transition}.test.mjs
```

The new generator and focused test are under `frontend/scripts/`; this
section records their checkpoint. Both offline tests passed with zero
skips. Independent Validation can reproduce the side edges and chord
on this fixture. Road Integration's next test is a revised strip profile
against the fixed ramp-overlap height and the 10% limit. Keep the fixture
inactive pending that fit and native wheel/chassis evidence. Effective-room
revision, staging, multiplayer and physical-device acceptance remain open.

### Protected exit-ramp footprint and west entry constraint

Road Integration parent `ff05701f7fe54a8e7b42fdbb8499f8f065f34dd4`.
The source-only `--protect-ramp` variant emits
`south-bay-i5-sr905-ramp-protected-west-v1`. It clips the lateral
transition at the existing ramp triangles and fades the west height
adjustment to zero at their edges. Its trial strip climbs at 9.5% over
the first two metres and returns to the original end cap. Both cap
elevations, the plan footprint, directed lane link and support IDs are
preserved. The working inputs are the same pinned main blobs as above.

| Offline measurement | First lateral fit | Protected ramp |
| --- | ---: | ---: |
| Largest west height change under exit ramp | 0.206009 m | <0.000001 m |
| West area adjusted | 91.075813 m² | 39.255593 m² |
| Minimum grade on the 5.006567 m chord to the ramp overlap | 11.179% | 9.796% |
| Largest measured west triangle grade | 24.752% | 21.430% |

Both supported side seams still meet within 0.000001 m across their
full intervals. Each triangle on the revised strip stays below 10%.
The west approach still fails the trial grade. At game X/Z
(1078.666908, 2085.529245), the pinned west pavement is at Y 5.247025 m
and the I-5 ribbon `bi-i5-0-1` is at Y 4.601170 m. Both authored
surfaces cover this coordinate. A single west triangle connects it to the
strip's left side 2.198287 m away. Even a 10% rise along the strip from
the freeway cap reaches only Y 4.797772 m there. Keeping that west entry
height and triangle requires at least **20.437%** grade along their edge.

Run from this draft with Node 24 and the pinned input fetched:

```sh
node frontend/scripts/i5-sr905-west-side-transition.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --protect-ramp
node --test frontend/scripts/i5-sr905-{relocated-west-tie,west-side-transition}.test.mjs
```

The generator, its test and this checkpoint changed. Three focused offline
tests passed with zero skips. Independent Validation can repeat the edge
bound and identify the two source heights. The next Road Integration
dependency is a support-attribution probe at that shared coordinate,
followed by a footprint that resolves which pavement owns the entry.
Keep the fixture inactive. Native wheel and chassis contact, effective-room
revision, staged driving and device evidence remain open.
