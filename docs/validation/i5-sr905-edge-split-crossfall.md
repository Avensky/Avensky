# Transverse rise on the I-5 widening

Independent validation on draft #631, parent `fdf13b92fa5d3a5890f16a3b5073311b8e476136`.
The inactive `south-bay-i5-sr905-edge-split-v1` at road revision
`c7890be3f878b7b593d1cf66ab79629dbcbff1c8` introduces a local crossfall
of 150.77% on exterior face 8. The parent strip rose 12.40% across the
same two positions. The edge is perpendicular in plan to installed I-5
lane 3602 on `bi-i5-0-1`, which has directed successor 4290.

| Game position | X (m) | Z (m) | Split Y (m) |
| --- | ---: | ---: | ---: |
| First vertex | 1090.262787 | 2093.957948 | 4.623766 |
| Second vertex | 1090.439125 | 2093.715352 | 5.075940 |

Across 0.299913 m in plan, the rise increased from 0.037188 m on the
support-fitted strip to 0.452174 m on the split mesh. The regression
regenerates both from the pinned road source, samples the parent triangles
independently, and checks orientation against the committed navigation.
It binds the mesh, parent patch, collision and navigation digests.

From the validation branch root with Node 24:

```sh
git fetch origin c7890be3f878b7b593d1cf66ab79629dbcbff1c8 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-edge-split-crossfall.test.mjs
```

One offline regression passed on Node 24.24.0, reproducing the defect in the
disposable geometry. Road Integration owns the fit between the freeway edge
and the exterior surface. Repeat this transverse measurement on the replacement
before native clearance testing. The separate Coronado 4600 → 4602 native
replay still needs its original inputs. This test supplies no effective-room,
wheel-contact, driving or device evidence.
