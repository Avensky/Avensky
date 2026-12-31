# South Bay shared-ramp surface during reader separation

Independent Validation checkpoint on draft #631, parent
`a4db768c0b416e0fe33878f199aea26426654621`. Source-only regression for
World Core #626 at `c82136f48320b50b6294ab7e607b382406ec117b`. The test
checks identical collision and navigation bytes against installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34` and checks all five object IDs
against their source indices. The effective room revision is unverified.

For each of the two triangles of ramp 214, the test samples 171 interior
locations on a barycentric lattice. At each point it independently computes
the highest intersecting triangle in the joined, west-only and east-only
sets from the core fixture. Both directional sets include the ramp.

| Selection after separation | Samples with lower top surface than joined | Largest sampled decrease |
| --- | ---: | ---: |
| West only (192, 193, 214) | 342 / 342 | 0.119171 m |
| East only (208, 209, 214) | 0 / 342 | 0 m |

At X 1059.096317, Z 2089.357150, the joined surface is
`bi-sr905-west-0` (208) at Y 4.772671 m. The west-only surface is
`bi-i5-905-ramp-0` (214) at Y 4.653500 m. Every sample retained a direct ramp
intersection in both sets. The maximum is over sampled positions only.

Reproduce from the validation checkout with Node 24:

```sh
git fetch origin c82136f48320b50b6294ab7e607b382406ec117b f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/iw1-south-bay-reader-support.test.mjs
```

One focused regression passed. This is offline triangle geometry on the five
named colliders. World Core's next test is to hold an actor supported by 208
at the witness while the east reader leaves, then verify native contact and
forward progression before allowing eviction. Actual wheel unloading, driving
recovery, staging and device behavior remain unmeasured. The original-input
Coronado repeat remains a separate gate.
