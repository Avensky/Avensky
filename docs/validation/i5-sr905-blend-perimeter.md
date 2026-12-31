# I-5/SR-905 protected blend perimeter

Independent offline validation of the draft blend at directed connection 3602 → 4290.
The four-triangle candidate matches the intended source surface at the midpoint of
each of its two protected-side and two freeway-side edges. Both transition ends
fail the same height check against every continuing support ribbon tested.

| Transition midpoint (world X, Z in m) | Westbound SR-905 above blend | Blend above I-5 | Source ribbons present 1 mm outside |
| --- | ---: | ---: | --- |
| 1067.258248, 2089.344441 | 0.149801 m | 0.219544 m | Westbound SR-905 and I-5 |
| 1077.139470, 2084.418994 | 0.322928 m | 0.298974 m | Westbound SR-905 only |

The test extracts the candidate from Git, counts triangle-edge incidences to find
the six perimeter edges, and derives the protected boundary from westbound lanes
4154 and 4155. It interpolates each edge midpoint and independently samples the
pinned collision triangles at the same X/Z. A second probe 1 mm outward along
the edge normal checks which of the two surfaces continues. The height columns
are measured at the boundary itself. At the first midpoint neither choice
matches. At the second, I-5 ends while westbound SR-905 continues. Other
possible pavement patches and runtime collider selection are outside this test.

## Reproduction

Validation branch `pipeline/world-road-regressions`, parent
`32f8197c10e171654773ae7113d3916fd7c7ba62`. Road Integration generator
`546e010d5dad4fad7002a2d775f3418dfc856ef2`, fixture
`south-bay-i5-sr905-lane-protected-blend-v1`. Installed-source input
`binational_practice` at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
The test checks the navigation, collision and emitted geometry digests before
measuring. The source support IDs are `bi-sr905-west-0` and `bi-i5-0-1`.

From the validation branch with Node 24, Git and tar:

```sh
git fetch origin 546e010d5dad4fad7002a2d775f3418dfc856ef2 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-blend-perimeter.test.mjs
SR905_REQUIRE_CONTINUITY=1 node --test scripts/validation/i5-sr905-blend-perimeter.test.mjs
```

Node 24.24.0 reproduced both witnesses (one test passed). The continuity
command exited 1 as expected. Its 1e-7 m tolerance tests numerical agreement
of authored surfaces. It does not define a vehicle clearance threshold.

Road Integration owns the next candidate with an explicit adjacent surface and
continuous end treatment at each transition. Independent Validation can then
probe both ends and the new seams before the native wheel-contact run. The
effective shared room was not loaded. The separate original-input Coronado
4600 → 4602 replay still needs the original trace and an authorized native runner.
