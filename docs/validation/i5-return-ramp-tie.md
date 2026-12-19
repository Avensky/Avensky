# I-5 return pavement overlap

Independent Validation tested Road Integration commit `de0e5485683274493e727f929d54142d8ab2e562`
against the `binational_practice` navigation and collider documents at
`e5538aceb9724de52be45b7444d93a65ec425bff`. The directed 4291 → 3608
connection runs from `bi-i5-905-ramp-0` to `bi-i5-1-0`.

All 101 candidate faces point upward and meet the 3% grade limit. On face 29
at game X/Z (1065.712008, 2073.356470), source collider 214 reaches Y 4.995363 m
and the proposed surface reaches Y 4.887214 m. The sampled interior difference
of 0.108149 m establishes a lower bound on the largest overlap. The test
uses the producer to generate the mesh and independently interpolates the two
source triangles at interior samples of each candidate face.

Validation parent `17f9b3566050ea0f0d8d4c02120065e5fb16046f`. Run from the
validation checkout with Node 24, NumPy 2.3.5 and SciPy 1.17.0:

```sh
git fetch origin de0e5485683274493e727f929d54142d8ab2e562 e5538aceb9724de52be45b7444d93a65ec425bff
node --test scripts/validation/i5-return-ramp-tie.test.mjs
```

One offline regression passed. Road Integration owns the next ramp footprint.
Validation can repeat the separation and grade measurements on its replacement.
Native wheel contact, effective shared-room geometry and the independent
Coronado trace replay remain open.
