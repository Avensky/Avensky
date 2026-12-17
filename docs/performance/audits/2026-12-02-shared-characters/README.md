# Shared character work audit — December 2, 2026

## Result and scope

This pass reduces repeated skinning, face preparation and animation work for
the two existing base rigs. It preserves each player's bones, animation phase,
morph influences, dyed materials, appearance and career identity. See the
[resource ownership guide](../../../CHARACTER_RENDERING.md) for implementation
boundaries and the next bounded audits.

Baseline: `4420679c4ee72c2f77bfbb6265344931f63d3ad7`. The branch subsequently
incorporated `198363ac2205c393bf7cd8b4542847b88874fd25`, whose only change from
that baseline was the unrelated private tennis-review workflow. No tested
frontend baseline inputs changed in that fast-forward.

## Actual renderer and resource counts

The browser fixture loads the same existing Vesper portrait and Rook GLBs once,
then prepares eight independent actors of each base. Their stock hair choices,
face morph influences and clothing dyes vary. Every actor gets its own motion
controller. This is a controlled software-WebGL fixture, not a Harbor session
or a phone frame-rate measurement.

| Eight-actor cohort | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Vesper skeleton updates per rendered frame | 118 | 8 | 93.2% |
| Rook skeleton updates per rendered frame | 144 | 8 | 94.4% |
| Vesper allocated Skeleton objects | 120 | 8 | 93.3% |
| Rook allocated Skeleton objects | 144 | 8 | 94.4% |
| Vesper bone-texture data | 755,200 B | 51,200 B | 93.2% |
| Rook bone-texture data | 921,600 B | 51,200 B | 94.4% |
| Vesper distinct geometry attribute/index/morph arrays | 30,613,354 B | 18,052,092 B | 41.0% |
| Rook distinct geometry attribute/index/morph arrays | 8,695,376 B | 2,733,476 B | 68.6% |

The Vesper cohort has 120 skeleton objects before consolidation but 118 visible
palette updates: two stock hair meshes are hidden by the chosen cropped style.
After consolidation each actor has one compatible palette. An outfit with an
incompatible hair joint order or inverse bind can correctly retain more than
one palette; the code never merges on bone names alone.

Draw counts stay **128 for Vesper** and **152 for Rook**. Submitted triangles
stay **309,818** and **317,440**, respectively. Both sides retain 704 distinct
Bone objects per cohort. Material/texture counts, geometry and morph-buffer
digests, and the surviving peer's geometry after another actor is disposed
match. These changes reduce duplicate work without reducing model detail.

The warm preparation observations have medians of **29.45 → 7.45 ms** for
Vesper and **13.85 → 8.80 ms** for Rook, with eight observations per side.
These exclude loading, image decoding, motion compilation and rendering.
They are descriptive observations on a shared host with variable timings,
not a statistical speedup or a desktop/mobile latency guarantee. Count and
ownership evidence is the primary result.

Evidence: [baseline](characters-before.json), [candidate](characters-after.json)
and [checked comparison](comparison.json). Both reports record matching asset
sizes/digests. The baseline records 105 runtime modules; the candidate records
107. Exactly the three selected production modules changed, 102 shared modules
match, and the two ownership helpers are new. Transitive hashes describe Vite
transform input, while selected entry hashes describe the recorded raw source.

## Animation calculations

The [motion-work comparison](hub-motion-work.json) runs 1,920 frames per hero,
covering walk, brisk pace, run, reverse run, air, landing, talk, toss, catch,
gesture interruption, settled idle, restart and reset. It instruments actual
Three interpolant evaluations. Both sides share the same prepared rig and
animation recipes; only the motion-controller source is substituted.

| Measurement, per hero | Before | After |
| --- | ---: | ---: |
| Track interpolation evaluations across the full sequence | 348,175 | 96,094 |
| Evaluations over the last 60 settled-idle frames | 15,660 | 2,940 |

The full sequence performs **72.4% fewer interpolation evaluations**. At
settled idle, old gait/gesture tracks reach exact zero and only idle evaluates.
Later motion and gesture changes can activate them again.

Across every compared root/bone and frame, the largest position difference was
**0.002446 mm for Vesper** and **0.000629 mm for Rook**. Maximum rotation
differences were **0.000004204 rad** and **0.000001833 rad**. The audit's limits
were 0.05 mm and 0.0001 rad. This small numerical difference comes from ending
zero-target fades below `1e-6`; it is not a gait redesign. The controller also
reuses its target-weight record and calculates rig-dependent stride distances
once. No elapsed CPU or FPS benefit is inferred from interpolation counts.

## Remaining measured work

Pointing the fixture camera away still submits **126 Vesper draws** and
**152 Rook draws**. Source skinned meshes deliberately disable frustum culling
because the imported bounds describe a rest pose. Correct animated bounds and
shadow-camera handling are the next draw-reduction pilot. Do not obtain a lower
counter by hiding offscreen actors that should still cast visible shadows.

Hub motion compilation also remains per actor. Sharing immutable compiled
templates requires rebinding UUID tracks and accounting for rest transforms,
garment fit and hand clearance. The existing wardrobe already masks covered
body indices; indiscriminate additional hiding would risk visible holes.
Separately installed hair/garment combinations, live multiplayer, real phones
and controllers are outside this fixture's validation.

## Reproduction

Use Node 24, installed frontend dependencies, Playwright/Chromium, and the two
existing materialized GLBs listed in the reports. Keep licensed images outside
the repository. Set `PLAYWRIGHT_MODULE_PATH`, `CHROMIUM_EXECUTABLE_PATH` and
`CHROMIUM_ARGS_JSON` for a nonstandard browser installation. From `frontend/`:

```sh
node scripts/audit-shared-characters.mjs --baseline 4420679 --output /tmp/characters-before.json
node scripts/audit-shared-characters.mjs --output /tmp/characters-after.json
node scripts/audit-hub-motion-work.mjs --baseline 4420679 --output /tmp/hub-motion-work.json
node --test --test-concurrency=1 tests/character-skeletons.test.mjs tests/shared-face-geometry.test.mjs tests/hub-motion-work.test.mjs
```

Optional visual capture uses `--capture-only --screenshots /tmp/private-review`
with or without `--baseline 4420679`. Captures use two independently posed
actors to keep the software renderer bounded. The eight-actor count reports
remain separate. The initial eight-actor screenshot attempt timed out; it is
not visual evidence. A baseline-selector path issue discovered during harness
development was corrected before these retained reports; the retained run
asserted all three selected module hashes and passed the independent source
comparison.

See [executed validation](validation.md) for tests, build, visual evidence and
release status. The PR records the merge and actual staging publication receipt.
