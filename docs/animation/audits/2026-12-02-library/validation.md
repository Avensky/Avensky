# Validation record

This file records executed source, interaction and rendered checks for the
animation library change. It does not certify physical-phone performance or
the quality of every animation/appearance combination.

## Initial catalog verification

- Source baseline incorporated: 543382d8d6a0ad8156c5732021e0757a59ca705f.
- Node 24 source import and catalog validation: passed with 367 unique records,
  449 authored variants, 2,646 authored keys and zero reported issues.
- Catalog semantic tests: 7 passed, 0 skipped.
- Targeted catalog/script/test ESLint: passed.

## Source and interaction checks

Executed from `frontend/` unless a command gives a repository-relative path:

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `node --test --test-concurrency=1 tests/animation-catalog.test.mjs tests/animation-thumbnails.test.mjs` | 11 passed |
| `node --test tests/wardrobe-motion-navigation.test.mjs` | 4 passed, including the final cockpit/filter Back regression |
| `node --test --test-concurrency=1 tests/fitting-stage.test.mjs tests/wardrobe-full-body-framing.test.mjs tests/wardrobe-preview.test.mjs` | 12 passed |
| Selected Character station, Wardrobe toolbar/footer/station and device-character cases in `character-page.test.mjs` | All six selected cases passed in one final invocation |
| `npm run check:animation-thumbnails` | Passed; 333 current static SVG files |
| Scoped ESLint for changed production components, catalog, generator, fixture and audit runner | Passed |
| `VITE_DEPLOY_ENV=staging VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ npm run build -- --mode staging` | Passed, including TypeScript build; existing large-bundle warnings remain |
| `git diff --check` | Passed |

The selected character-page command is:

```sh
node --test --test-name-pattern='Character station|Wardrobe cycles|Wardrobe gives|spatial garage|device character|equipping a device' tests/character-page.test.mjs
```

The broader initial run also exercised `character-workshop`, `pose-pack-import`,
`menu-routing` and `game-boundary`; those suites passed. Its only failure was a
new navigation assertion that expected the Accessories root while a retained
item detail was open. The corrected test checks the retained draft/detail and
explicit Equip boundary. The final motion-navigation run passed all four
cases. Older selected character-page tests were updated to the current section
IDs and pinned Back order; the final toolbar rerun uses the visible camera rail,
not the intentionally hidden original outfit inspector. A final independent
review also fixed Filters remaining open behind seated emote choices; the
regression proves that the first Back exits the cockpit while staying in
Emotes, without saving appearance changes. This is not a claim
that every historical test in the entire character-page file was executed.

The regressions cover draft clothing, pending hair and handheld props,
animation-fit saves, unsaved emote steps, pose-sequence choices, one-layer Back,
focus/scroll restoration, camera/zoom/turn restoration and keyboard/controller
event routing. The fitting tests use synthetic body bounds and the documented
eye heights of both starter rigs to check full-body framing, face/eye focus,
parent-transform cancellation and local prop placement.
They do not certify physical-controller ergonomics or every clothed animation.

## Rendered checks and corrections

The runner uses the actual Wardrobe controls, LiveGarage and hero renderer with
in-memory device state. Chromium 158.0.8127.0 runs with software graphics in this
environment. Each viewport is a separate process. It checks Emotes and Poses,
one canvas and hero, no horizontal overflow, usable inspector space, visible
drawings, unclipped card contents and at least 44px visible control hit areas.
The scene probe itself performs diagnostic traversal, so these runs are **not**
frame-rate or production renderer benchmarks.

| Viewport | Hero | Rendered result |
| --- | --- | --- |
| 390 × 844 | Vesper | Emotes and Poses passed; one hero/canvas, visible drawings, no horizontal overflow, clipped card contents or undersized visible controls |
| 844 × 390 | Vesper | Emotes and Poses passed, including three-line pose names after intrinsic row sizing |
| 1366 × 768 | Rook | Emotes and Poses passed; bounded right inspector and the front-facing live hero |

All three reports have no page errors or failed requests. Screenshots were
inspected for the hero framing and card content. Portrait was checked after
the card-height correction; the subsequent landscape and desktop checks also
include intrinsic row sizing for longer names and the cockpit filter fix.

Visual review caught three issues before publication:

1. Portrait flex content collapsed the lower inspector. The motion layout now
   reserves a bounded lower portion of the page for cards.
2. The fixed actor and camera disagreed about their front direction. The actor
   now shares the existing safe camera heading and keeps its floor offset.
3. The general 44px control minimum overrode the intended 134px pose-card
   minimum, cropping drawings and labels. The specific card rule now wins and
   drawings retain their height; rows grow when names wrap to more lines. The
   runner rejects those regressions and checks
   custom elements with `role="button"` as well as native buttons.

The committed `ui-*.json` reports identify the exact viewport, hero, source base
and measured DOM results. They record the tested working tree; the PR commit
and CI checks identify the committed implementation. Model screenshots remain
outside this public repository. The schematic SVGs use the public code-authored
joint fixture and contain no licensed character meshes or textures.

## Evidence limits and publication

These checks do not exercise account/server persistence, world admission,
two-player sharing, physical phones, hardware controllers, enlarged menu text
or every outfit and animation combination. The audit has not measured a
device FPS improvement or attributed vehicle-screen loading time to this UI.
Scrubbing, playback-rate controls and a queue of complete motions remain
proposals. Rig/contact and artistic review continue separately.

The focused PR carries the exact final head, its checks, merge SHA and verified
staging publication receipt. A green superseded deployment job alone is not
treated as publication. No production deployment is part of this change.
