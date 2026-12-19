# Independent I-5/SR-905 protected-lane cut checkpoint

Validation parent `4c1173fe9f5be1eff56e943de8e03918bdb43153`.
This standalone fixture reproduces Road Integration candidate
`773db51161d5bdae350a2ef4ca2996744feb7d2b` against installed source
`f786ff72879b2acc134aae3755ae703cfd0e4f34`. It archives the candidate
generator into a temporary directory and independently verifies its output
against the pinned navigation and collision blobs.

The proposed cut respects the modeled half-width of westbound SR-905 lane
4155: parallel lane centers 4154/4155 are 3.650 m apart, the protected edge is
1.825 m from lane 4155, every cut vertex remains outside that edge and the
cut covers 0 m of the retained lane center. The cut is 36.987982 m² and
covers 3.776627 m of I-5 lane 3602. Its geometry/witness SHA-256 is
`dcb595c219c581aa7713e1f4b4f44c40d2e47500496c1b2c5060d1ef455fa26f`.

The independent barycentric source sampler reproduces the blocking seam at
X/Z (1075.612031, 2083.308744): SR-905 west is 5.193165 m and I-5 is
4.595217 m, leaving the retained pavement **0.597948 m above** the freeway.
This is an authored geometry failure, not a wheel-contact or driven result.
Keep `south-bay-i5-sr905-lane-protected-cut-v1` inactive.

Reproduce from the validation branch with Git, tar and Node 24:

```sh
git fetch origin 773db51161d5bdae350a2ef4ca2996744feb7d2b \
  f786ff72879b2acc134aae3755ae703cfd0e4f34
node --test scripts/validation/i5-sr905-lane-protected-cut.test.mjs
```

Road Integration owns a continuous grade- and support-fitted surface outside
the protected lane. Independent Validation should repeat this exact fixture
on the successor before native stock-BRZ or heavy-truck replay. The separate
Coronado 4600 → 4602 original-input native gate still requires the supplied
trace and an authorized runner; this result does not claim native, staging,
multiplayer or physical-device acceptance.
