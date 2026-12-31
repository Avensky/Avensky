# I-5 exit apron diagonal

Independent Validation measured the disposable apron from road revision
`504f65bcb0922b7cafa017c567211f01bffcc0a5` against installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. Validation branch parent
was `4cd4be21cbcbe586db37283121f2bd188e065cac`. The standalone test
regenerates the four vertices, checks their placement digest and the
navigation blob digest, and computes both triangle gradients from the vertices.
It intersects the shared diagonal with each finite freeway lane segment.

| Triangle vertices | Grade along lane 3600 | Grade along the perpendicular (-dz, dx) |
| --- | ---: | ---: |
| 0, 2, 1 | +11.842377% | +0.002266% |
| 1, 2, 3 | −0.789433% | +2.253455% |

All six centerlines (3600–3605) cross the interior of the diagonal. The two
triangles share edge heights, but their longitudinal slopes differ by
12.631810 percentage points and their transverse slopes by 2.251189 points.
The earlier 11.842377% endpoint check therefore covers only part of the
transition. These are signed authored slopes in one fixed coordinate frame.

Run from the validation branch root using Node 24:

```sh
git fetch origin 504f65bcb0922b7cafa017c567211f01bffcc0a5 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-apron-crossfall.test.mjs
```

Acceptance: one offline regression passed, zero skipped. This document and
the named test comprise the batch. Road Integration owns the revised exit
footprint. On its replacement, check which through lanes still cross a slope
break and measure both sides before native replay. The original Coronado
4600→4602 control trace and native runner remain dependencies for the
separate wheel-contact, clearance and continuous-progress check.

## Outer shoulder at road revision d875f412

From validation parent `57b4b3ebf292b8980e84dfb50f3ad01e234e2e12`,
the same test regenerates the separate shoulder study on the pinned world above.
It hashes the placement and navigation bytes and measures both triangle faces
from their world vertices. Projecting all four corners onto each lane normal
gives a lower bound on horizontal distance to the corresponding finite lane.

| Lane centerline | 3600 | 3601 | 3602 | 3603 | 3604 | 3605 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lateral clearance to shoulder (m) | 9.125 | 5.475 | 1.825 | 14.375 | 18.025 | 21.675 |

The entire shoulder clears all six centerlines. The 3600 approach to successor
4290 runs at least 9.125 m from the shoulder. Its directed GPS edge alone
therefore cannot establish physical support from this patch along lane 3600.
Longitudinal grades on the two shoulder triangles are +11.842377% and
+7.698062%. Their signed transverse grades are +0.012151% and +6.670396%.

Run from the validation repository with Node 24:

```sh
git fetch origin d875f4120e3ff4b09f2ec7bcdcb266a190087437 504f65bcb0922b7cafa017c567211f01bffcc0a5 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-apron-crossfall.test.mjs
```

Both offline cases passed. Road Integration owns the next exit alignment
with a supported approach and receiver. The separate Coronado native gate
still requires four-wheel contacts, chassis clearance and uninterrupted progress.
