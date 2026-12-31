# I-5/SR-905 relocated west pavement seam

Independent Validation reproduced a raised lateral seam on the disposable
Road Integration fixture at `9605fa81cab2ca7af567cf6d1e80abd79659839b`.
The strip starts at the freeway and runs 12 m toward the west receiver.
On its left edge, all 54 consecutive samples from 2.0 through 7.3 m
found the retained west pavement more than 0.25 m above the strip.
At 2.0 m the difference was 0.577132 m. The first sample below the
threshold after that run was 0.249062 m at 7.4 m.

| Side in fixture row order | Stations with heights on both surfaces | Range of paired stations | Samples above 0.25 m | Largest sampled rise |
| --- | ---: | --- | ---: | ---: |
| Left (first row vertex) | 100/119 | 2.0–11.9 m | 54 | 0.577132 m |
| Right (second row vertex) | 33/119 | 8.7–11.9 m | 0 | 0.181434 m |

The test regenerates the fixture, places probes 1 mm inside and outside
each side at 0.1 m intervals, and interpolates each height directly from the
emitted triangles. The outer probe checks only the clipped, retained
`bi-sr905-west-0` mesh. Unpaired stations give no information about other
road or terrain support. The 0.25 m threshold characterizes the step's
extent on this sampling grid. Driving acceptance requires native evidence.

The input world is `binational_practice` at
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. The generator verifies the
installed collision/navigation digests and directed lane link 3602 → 4290.
The validation test pins those digests and uses the replacement only in memory.

## Reproduce

From the validation branch root with Git, tar and Node 24:

```sh
git fetch origin 9605fa81cab2ca7af567cf6d1e80abd79659839b f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-relocated-west-side.test.mjs
```

Validation parent `d045ad9008565a73d6c50cd4f8dca018ed1ca7e9`. Node
24.24.0 passed the one offline regression with zero skips. Road Integration
owns the side join. On its next revision, Independent Validation can compare
the same two offset profiles, including coverage, at the same stations.
The independent Coronado 4600 → 4602 stock-BRZ replay remains open.
