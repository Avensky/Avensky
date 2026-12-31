# I-5 to SR-905 fitted taper at the receiver overlap

Validation draft #631, parent `98ce3a42a2af69ebc3b0da84f826b08f3f5e579f`.
The standalone test regenerates Road Integration's inactive support-fit patch
at `5d16dc5b6b251cbad8e35439a4df7492c3cea270` for lanes 3602 → 4290
on `binational_practice` source `f786ff72879b2acc134aae3755ae703cfd0e4f34`.
It checks the collision and patch hashes, then samples their triangles directly.

At game X/Z (1082.097808, 2078.161055), the taper and west receiver
(`bi-sr905-west-0`) both reach Y 5.378152 m. The directed ramp
(`bi-i5-905-ramp-0`) reaches 5.315226 m. The fitted taper takes the
full 62.926 mm mismatch here. Any single surface at that point must miss
at least one existing height by 31.463 mm. Across the emitted strip the
largest absolute longitudinal edge slope was 16.64% uphill, and the
largest absolute crossfall was 18.67%.

Reproduce from the validation branch root with Node 24:

```sh
git fetch origin 5d16dc5b6b251cbad8e35439a4df7492c3cea270 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-support-fit-witness.test.mjs
```

One offline regression passed. Road Integration owns the transition between
the receiver and ramp. Independent Validation can repeat the three-surface
measurement on its replacement. Effective room geometry, vehicle contacts
and the separate Coronado 4600 → 4602 native replay remain open.
