# Downstream SR-905 trial width

Independent Validation, parent `a654545df6411e4a7ff73aab18bee784a27ccf75` on
`pipeline/world-road-regressions`. Road Integration study `da5f8723e8651a16d749e8a0c894afd70464ec32`
uses installed-source world `binational_practice` at `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
The test regenerates the inactive study and independently queries the pinned world's
land survey on the specific westbound SR-905 and I-5 pavement triangles.
The GPS input retains the directed link 3602 → 4290.

The center section drops from 5.193165 to 4.604496 m over 5.886690 m,
reproducing the proposed 10% endpoint grade. Translate that section
perpendicular to its plan direction, keeping its run and orientation fixed:

| Signed offset | SR-905 start Y | I-5 end Y | Endpoint grade |
| ---: | ---: | ---: | ---: |
| −0.8 m | 5.208541 m | Outside named pavement | — |
| 0 m | 5.193165 m | 4.604496 m | 10.000000% |
| +0.8 m | 5.177788 m | 4.604398 m | 9.740438% |

On a 1 mm scan toward the negative offset the first sample already misses
`bi-i5-0-1`. The −0.8 m endpoint is at X/Z (1080.844087, 2086.122763).
The offsets define a synthetic 1.6 m strip. Only the two named supports
were sampled. This measures the available tie on the receiving pavement;
other underlying geometry, a drivable downstream patch and wheel contact
are outside this check.

## Reproduction

From the validation checkout with Node 24, git and tar:

```sh
git fetch origin da5f8723e8651a16d749e8a0c894afd70464ec32 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-downstream-width.test.mjs
SR905_REQUIRE_STRIP_SUPPORT=1 node --test scripts/validation/i5-sr905-downstream-width.test.mjs
```

On Node 24.24.0 the witness passed and the strip-support requirement exited 1.
Road Integration owns fitting a receiving edge with usable width. Independent
Validation can repeat both offsets on that revision. The effective shared room
was not loaded. The original-input Coronado 4600 → 4602 replay remains pending.
