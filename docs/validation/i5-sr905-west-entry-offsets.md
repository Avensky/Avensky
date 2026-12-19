# Retained west lane at the I-5 entry cut

Validation parent `362e89cf932bd6d682020a856e1f6e185f80e3c9`.
Road study `c3d22305e5613f57208495914580a8ce4db21899` emits a proposed
I-5 ownership footprint around the west entry vertex. On its pinned
`binational_practice` source `f786ff72879b2acc134aae3755ae703cfd0e4f34`,
the footprint includes considerably more of one side of west lane 4155.

The standalone test projects three parallel lines along the directed GPS
chord for `bi-sr905-west-0`. With signed offsets of −1, 0 and +1 game metres
along the X/Z normal (−dz, dx), respectively **5, 249 and 494** centimetre
midpoints fall inside the union of the road owner's polygons. A separate
even/odd containment calculation counts each midpoint once. The centre
estimate of 2.49 m agrees with the road study's 2.494 m clipping result.
The +1 m line intersects roughly 4.94 m. The offsets are synthetic probes.
They establish neither surveyed lane width nor physical wheel contact.

Road Integration owns the revised fit. Preserve west pavement support on
both sides of 4155 through the directed 3602 → 4290 entry. Independent
Validation can compare the same three probes against the replacement cut.
The Coronado 4600 → 4602 BRZ trace and native repeat remain separate.

From the validation branch root with Git, tar and Node 24:

```sh
git fetch origin c3d22305e5613f57208495914580a8ce4db21899 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-west-entry-offsets.test.mjs
```

One offline fixture passed on Node 24.24.0, with zero skipped. Changes are
limited to this checkpoint and its named test.
