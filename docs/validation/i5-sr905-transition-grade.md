# I-5 exit transition grade at the west receiver

Independent Validation checked the upstream station proposed by Road Integration
at `e0818e0c888633b177e2d4f42ef139a0f1122039`. The test uses that
revision's fitted overlay and published witness position. It reads the collision
and navigation blobs from main `f786ff72879b2acc134aae3755ae703cfd0e4f34`
and independently interpolates the authored triangle heights.

On directed movement 3600 → 4290, project the west receiver's limiting point
back along the feeder direction to the proposed start station, keeping the
same lateral offset. Both endpoints fall on their respective pavements.

| Endpoint | Support | X (m) | Y (m) | Z (m) |
|---|---|---:|---:|---:|
| Proposed starting cross-section | bi-i5-0-1 | 1083.020447 | 4.609653 | 2088.693736 |
| Limiting point | bi-sr905-west-0, original west pavement | 1078.666908 | 5.247025 | 2085.529245 |

The 5.382129 m horizontal run rises 0.637372 m. The absolute endpoint
grade is 11.842377%. The road envelope's 12% uses height above the freeway
at the far endpoint, where the freeway itself is 0.008483 m lower than at
the start. This one straight longitudinal section meets the proposed 12%
endpoint bound. It leaves peak local grade, crossfall, continuous support
and native driving open.

```sh
git fetch origin e0818e0c888633b177e2d4f42ef139a0f1122039 f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-transition-grade.test.mjs
```

Road Integration owns the disposable transition geometry. Independent
Validation can check the actual longitudinal profile and cross-section when
that geometry is pinned. The original Coronado replay still requires its trace.
