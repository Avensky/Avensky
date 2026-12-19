# Which road supports the I-5/SR-905 west entry?

Road Integration fixture `south-bay-i5-sr905-west-entry-ownership-v1`
pins the protected west strip from draft parent
`7d852298aa31a602306d8678bca4a293001820ce` and the
`binational_practice` release at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
Main `bb51ae8da6b49636cc4b520b43872c07df7bd13b` has identical collision
and navigation blobs. The measured polygons and lane lengths are in authored
game coordinates. The five named road ribbons are the query domain.

At X/Z (1078.666908, 2085.529245), the west pavement and I-5 both cover the
entry, at Y 5.247025 m and 4.601170 m. To test whether I-5 can take sole
ownership there, the probe clips the fitted west triangles against the
I-5 ribbon, then clips directed lane centerlines to the resulting polygons.

| Candidate area assigned to I-5 | Area | I-5 lanes crossing | West SR-905 lanes crossing | Ramp lanes crossing |
| --- | ---: | --- | --- | --- |
| Entire overlap | 359.870 m² | 3600–3604 | 4154–4156 | 4290–4291 |
| Overlap confined to triangles touching the entry vertex | 46.879 m² | 3600–3602 | 4155 | None |

Even the smaller footprint contains 2.494 m of west lane 4155 and 4.292 m
of freeway lane 3602. Assigning all of it to I-5 would remove the named
west pavement under that part of 4155. The footprint is rejected as a
simple cut. The directed 3602 → 4290 link remains the reference movement.
The next Road Integration fit must protect the width of lane 4155 while
resolving the raised entry at 3602. Independent Validation can use the
emitted polygons, lane IDs and lengths to check that fit before native replay.

## Reproduce

From the draft root with Node 24 and the pinned source fetched:

```sh
node frontend/scripts/i5-sr905-entry-ownership.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{entry-ownership,west-side-transition}.test.mjs
```

The probe, its focused test and this checkpoint are the changed files.
Three offline tests passed with zero skips on Node 24.24.0, including the
non-overlap check for the summed areas. Effective room state, native wheel
and chassis contact, staging, multiplayer and physical-device evidence remain
open. The inactive fixture emits JSON and does not update installed geometry.

## Protecting the west lane width

Fixture `south-bay-i5-sr905-lane-protected-cut-v1` uses road-tool parent
`c3d22305e5613f57208495914580a8ce4db21899` and the same pinned world.
Lanes 4154 and 4155 run parallel between nodes 1257 and 1258 with a
3.650 m centre spacing. The trial uses half that spacing as the modeled
half-width of 4155. Clipping the proposed cut to the outside edge retains
the full west lane. The cut occupies 36.988 m² and covers 3.777 m of the
I-5 lane 3602 centreline on movement 3602 → 4290.

Keep the cut inactive. At X/Z (1075.612031, 2083.308744) the fitted west
edge sits at Y 5.193165 m and the I-5 face at Y 4.595217 m. Their 0.597948 m
step is the largest along the new lane-edge cut. Each clipped polygon comes
from one face of each mesh, so their height difference varies linearly
between consecutive cut vertices. This is an offline geometric failure.

The entry-ownership generator and its focused test changed alongside this
checkpoint. Reproduce with Node 24 from the draft root:

```sh
node frontend/scripts/i5-sr905-entry-ownership.mjs f786ff72879b2acc134aae3755ae703cfd0e4f34 --protect-west-lane
node --test frontend/scripts/i5-sr905-{entry-ownership,west-side-transition}.test.mjs
```

Four tests passed with zero skipped. Independent Validation can check the
cut polygons against the emitted edge and reproduce both witness heights.
Road Integration owns fitting a continuous transition outside the protected
lane and checking its grade and ramp footprint before native replay.
