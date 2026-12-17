# Executed validation

## Local checks

Node **24.22.3**, installed project dependencies, and the two existing real hero
GLBs were used. Heavy jobs ran sequentially. The local source changes passed:

| Check | Result |
| --- | --- |
| Focused regression suite, 18 files | **73 passed, 0 failed, 0 skipped** |
| `npm run typecheck` in `frontend/` | Passed |
| ESLint on all six changed runtime TypeScript files | Passed, no lint warnings/errors |
| `npm run build -- --mode staging` in `frontend/` | Passed; Vite build 35.56 s |
| Real-asset browser baseline/candidate | Passed source, geometry, independent-actor and resource comparisons |
| Motion baseline/candidate | Passed both rigs, 1,920 frames each and every root/bone transform |
| Two-actor visual baseline/candidate | Both hero PNGs byte-identical and visually inspected |
| `git diff --check` | Passed |

The build retains the existing large-chunk warning. This pass does not claim a
startup-bundle reduction. The host also emits an npm proxy-configuration
warning; it did not fail any command.

The first typecheck found an ambiguous union type for an attribute's backing
storage. An explicit `BufferAttribute` type assertion corrected it without
changing emitted runtime behavior. The final typecheck, lint and build passed.
The [raw source hashes](source-hashes.json) identify final files. The browser
count reports retain the pre-assertion input hash for that helper; the added
assertion does not change the cache calculation or JavaScript output.

The tests and local build used the feature changes on base `198363a`. Before
publication, the branch fast-forwarded to concurrent `c63156b` (garage/Harbor
ambience); none of this pass's modified runtime modules changed. The focused
PR's CI validates that combined source tree before merge. Do not attribute the
concurrent ambience implementation to this character-resource pass.

## Regression command

Executed from `frontend/`:

```sh
node --test --test-concurrency=1 \
  tests/character-skeletons.test.mjs \
  tests/shared-face-geometry.test.mjs \
  tests/hub-motion-work.test.mjs \
  tests/hub-character-motion.test.mjs \
  tests/hub-motion-presentation.test.mjs \
  tests/hub-gait.test.mjs \
  tests/prepared-hero-lease.test.mjs \
  tests/prepared-hero-react.test.mjs \
  tests/local-hero-seat.test.mjs \
  tests/local-hero-presentation.test.mjs \
  tests/hub-character-renderer.test.mjs \
  tests/hub-character-identity.test.mjs \
  tests/wardrobe-preview.test.mjs \
  tests/character-workshop.test.mjs \
  tests/garage-walk-motion.test.mjs \
  tests/game-boundary.test.mjs \
  tests/menu-routing.test.mjs \
  tests/pose-pack-import.test.mjs
```

This covers exact skinning with different per-mesh bind matrices, independent
players and palette updates, invalid source revisions, last-owner disposal,
face/morph/dye isolation, faded-action reactivation, actor identity, preserved
garage/world ownership, actual seated heroes, authored motion rigs, wardrobe
replacement, menu input and the existing pose import boundary. It is a focused
suite, not a claim that every repository test ran.

The three new resource/motion test files also run in the existing Cloud asset
streaming workflow before its staging pointer build. They require source-safe
fixtures and do not depend on private GLBs in CI.

## Browser and visual evidence

The renderer audit used Chromium **158.0.8127.0** with software WebGL at a
960 × 600 canvas and a 960 × 640 page. Exact browser version is also recorded in
the count reports. Both existing asset sizes and SHA-256 values match across
runs. The reports count actual renderer submissions and `Skeleton.update`
calls, and sum distinct geometry array/palette data. They do not measure total
process memory, full GPU allocation, frame time or a live networked world.

Visual capture ran the same baseline and candidate with two actors per rig,
one idle and one in a brisk-walk pose, under matching light and camera settings.
Vesper's stock long/cropped hair choices, face choice and clothing dyes differed
between the two actors. Rook retained independent poses and clothing dyes.
The [visual receipt](visual-parity.json) records hashes and byte equality.
The private images were inspected locally and remain outside public Git.

The initial eight-actor screenshot timed out in software rendering. Its images
were not used. The retained count audits completed independently, and bounded
two-actor capture subsequently succeeded for both baseline and candidate.

Physical desktop/mobile hardware, a live two-player session, controller
interaction and separately installed garment/hair combinations were not
measured in this pass. The existing materialization and outfit tests are not
substitutes for that device evidence.

## Release evidence

This file records local validation. The focused PR records its final head,
required CI checks, merge SHA and actual staging publication receipt. A green
workflow that skips a superseded release is not proof of publication. Production
promotion is outside this task.
