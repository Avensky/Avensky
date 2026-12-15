# I-5/SR-905 lane-protected elevation blend

Road Integration checkpoint on draft #542, parent
`773db51161d5bdae350a2ef4ca2996744feb7d2b`. The disposable fixture
`south-bay-i5-sr905-lane-protected-blend-v1` converts the accepted plan
boundary of the protected-lane cut into four source-bound triangles. Vertices
on the 1.825 m protected edge use the installed SR-905 west height; vertices
on the outer boundary use the installed I-5 height. It edits no installed map
or navigation record.

The fit closes both source seams to floating-point precision and has zero plan
overlap with the existing `bi-i5-905-ramp-0` footprint. Its 36.987982 m²
surface still fails the trial 10% grade gate: the largest face grade is
17.714529%. Matching the two source boundaries inside this short cut therefore
removes the 0.597948 m vertical discontinuity only by creating an excessively
steep face. The triangle SHA-256 is
`f2bd62724421874d5b9054370eaaa9135f27a3ecea3ed922b46fceed5476dd9c`.
The candidate remains inactive.

Reproduce from the draft root with Node 24:

```sh
git fetch origin f786ff72879b2acc134aae3755ae703cfd0e4f34
node frontend/scripts/i5-sr905-protected-cut-blend.mjs \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test frontend/scripts/i5-sr905-{entry-ownership,protected-cut-blend}.test.mjs
```

The next Road Integration geometry must start the elevation change farther
upstream or reshape a longer west/I-5 boundary while preserving lane 4155,
directed movement 3602 → 4290 and the ramp footprint. Independent Validation
owns reproduction of this named fixture. Native stock-BRZ/heavy-truck contact,
staging, multiplayer, effective-room and physical-device evidence remain open.
