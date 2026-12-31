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

### Fitted approach on the same installed inputs

Validation parent `081e0a0c4168fd3f00285458f04def43bc1ef6e8`.
The same independent triangle sampler checks the fitted approach generated
at `c2c6df5ac373722b85111b522109bfd6c09b43a3` with `--fit-approach`.
The earlier west witness is still 62.926 mm below its assigned pavement.
Across 105 west triangle vertex visits the greatest measured difference
is now 496.738 mm below pavement. At face 53, game X/Z
(1081.403096, 2084.165348), the approach reaches Y 4.822542 m and the
installed west receiver reaches Y 5.319281 m. All 234 ramp vertex visits
agree with the assigned ramp within 0.001 mm.

```sh
git fetch origin c2c6df5ac373722b85111b522109bfd6c09b43a3 f786ff72879b2acc134aae3755ae703cfd0e4f34 e6d1551542d539bbd05ad2a8afd8a86578916ca0
node --test --test-name-pattern='fitted approach' scripts/validation/i5-sr905-terminal-receiver-height.test.mjs
```

This offline regression pins the observed defect. Road Integration owns the
west tie-in. Independent Validation can repeat these two witnesses on its
replacement. Driven wheel contact and chassis clearance remain unmeasured here.

### Direct crossing of the bounded west tie

Independent Validation pinned Road Integration's inactive fixture
`south-bay-i5-sr905-west-tie-v1` at `988e029ac2eb5c000d1ffcda3f97be3c3f3fc7a0`.
The test reads the original firm freeway and west receiver meshes at world
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. It clips a straight line
across the generated faces and samples each endpoint independently of the
generator's edge-path witness and reported fit error.

| Direct crossing in game coordinates | Measurement |
| --- | ---: |
| Continuous horizontal distance from freeway to west pavement | 3.936649 m |
| Faces crossed, with coincident heights at the joins | 7 |
| Installed west height minus installed freeway height | 0.711389 m |
| Maximum rise available at the trial 10% grade | 0.393665 m |
| Unavoidable shortfall at this endpoint | 0.317724 m |
| Observed shortfall at this endpoint | 0.317763 m |

The observed fit is within 0.04 mm of the direct crossing bound. Keeping
the endpoint heights would require at least 7.114 m of developed horizontal
run at this grade. A longer route alone cannot fix the existing cross-section
while the direct surface connection between these endpoints is retained.
Road Integration owns relocating the join or reshaping its adjoining
pavement. The 3602 → 4290 adjacency and all 234 ramp vertex visits still
match their pinned sources. This measurement concerns authored geometry;
the original-input Coronado driving gate remains open.

On Node 24 with Python 3, NumPy and SciPy available to the road generator:

```sh
git fetch origin 988e029ac2eb5c000d1ffcda3f97be3c3f3fc7a0 c2c6df5ac373722b85111b522109bfd6c09b43a3 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test --test-name-pattern='bounded west tie|fitted approach' scripts/validation/i5-sr905-terminal-receiver-height.test.mjs
```

Both matched offline regressions passed without skips. Independent
Validation will repeat the direct crossing on revised geometry.
