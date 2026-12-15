# I-5/SR-905 terminal partition height check

Validation branch `pipeline/world-road-regressions`, parent `17b9bb6b1857b7ed40f15f35dd5304486cae1583`. The standalone test generates the disposable partition at Road Integration revision `5bdd97614b92e7cd05e0be4a6d80a62f4b17dcc8`. It verifies the installed collision and navigation digests on main `f786ff72879b2acc134aae3755ae703cfd0e4f34` and the directed 3602 → 4290 link. Independent barycentric interpolation measures the signed vertical difference from each emitted receiver vertex to its assigned installed triangle.

| Surface | Triangle vertex visits | Greatest absolute difference |
| --- | ---: | ---: |
| bi-i5-905-ramp-0 | 234 | <0.001 mm |
| bi-sr905-west-0 | 105 | 62.926 mm below pavement |

At X/Z (1082.097808, 2078.161055), west face 71 has Y 5.315226 m. The installed west ribbon there has Y 5.378152 m. Shared vertices count once per incident face. These offline samples identify a vertical fit conflict. Wheel loads, contact continuity and chassis clearance require native replay.

Run from the validation branch root using Node 24.

```sh
git fetch origin 5bdd97614b92e7cd05e0be4a6d80a62f4b17dcc8 f786ff72879b2acc134aae3755ae703cfd0e4f34 e6d1551542d539bbd05ad2a8afd8a86578916ca0
node --test scripts/validation/i5-sr905-terminal-receiver-height.test.mjs
```

Road Integration owns the west/ramp boundary fit. Independent Validation can compare both receivers at this coordinate on its successor. The original-input Coronado native replay remains open.
