# I-5/SR-905 receiving-seam fit · independent source fixture

Independent Validation checkpoint on `pipeline/world-road-regressions`, parent
`a3e9ab3bf8c91f3fc6870f29ce54eeddb91fab0d`. Road Integration candidate
`9753ebfdd6f88821f88f8941001a13e50097f0e0`, candidate ID
`south-bay-i5-sr905-receiver-fit-v1`. Installed source remains main
`f786ff72879b2acc134aae3755ae703cfd0e4f34`, with collision SHA-256
`afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9`.

The standalone test materializes the pinned Road Integration generator in a
temporary directory, checks its two-object replacement digest
`09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa`,
and substitutes only the named ramp and east receiver in memory. It then uses
Rapier JS/WASM to cast independent vertical rays against the ramp, west
receiver and east receiver at the same 9,900 stations used by the control
checkpoint.

The test intentionally retains every surrounding installed object outside the
isolated three-surface measurement. It does not write an installed map, infer
wheel suspension contact or claim a native drive.

Run from the validation branch with frontend dependencies installed and both
pinned commits fetched:

```sh
git fetch origin main refs/pull/542/head
node --test scripts/validation/i5-sr905-receiver-fit-regression.test.mjs
```

The candidate must leave no uncovered station, remove the old receiver
overlap, keep both receivers participating in the handoff and hold the selected
receiver/ramp height difference below the candidate's recorded 16 mm source
tolerance. Exact measured counts and the peak witness are emitted as a test
diagnostic.

Node 24.24.0 with Rapier JS/WASM 0.12.0 passed the fixture. The unchanged
control reproduced 5,575 west-only, 600 east-only and 3,725 overlapping hits,
with no uncovered sample. The candidate produced 9,300 west-only and 600
east-only hits, with zero overlaps and zero uncovered samples. Its largest
selected-receiver/ramp difference on these stations was 0.984 mm at
X 1113.526962, Z 2061.822975. This is lower than the tool's 16 mm whole-overlap
bound because this independent sample is restricted to the final 0.5% of the
ramp.

Contract review used merged #520 only through current main. Draft #547 still
carries its older stacked installed-map and navigation edits, so none of its
geometry was used. Draft #542 head `9753ebfdd6f88821f88f8941001a13e50097f0e0`
supplied only the disposable two-object fixture described above.

This is offline source/collider fixture evidence. Native stock-BRZ wheel IDs,
minimum chassis clearance, uninterrupted forward progress, reset count,
multiplayer recovery, staged driving and physical-device evidence remain open.
Road Integration owns any candidate adjustment; Independent Validation owns a
repeat on a new named revision. The separate Coronado 4600→4602 original-input
native repeat still awaits its trace and authorized runner.
