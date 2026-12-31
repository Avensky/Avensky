# Illustrated motion tiles — recovery validation

## Why the update was missing

The accepted Emotes/Poses implementation was preserved in local commit
`baf5a5d40fc89a990a1fba472ee48b49b04c8b4c` on
`chore/animation-library-foundation`. When recovery began, that branch and
commit were not published on GitHub, and no associated PR or staging receipt
was found. The live game therefore still had the earlier selectors.

Recovery reused that implementation and its 333 static drawings. It did not
redraw the accepted artwork or replace the animation IDs. The recovered local
commit is `83e795b303abb2002b960fbdde54135fcae98ad5`, based on main
`cf0b9aa`. The one textual cherry-pick conflict was in `EmoteCreator.tsx`:
the resolution retains main's extracted `useScreenNotice` hook import and the
recovered draft-state types. Other current-main module extractions were kept.
This focused recovery contains no Harbor Loop changes; PR #257 remains held.

## Checks repeated on the recovered source

Environment: Node **24.22.3**, existing installed dependencies. Commands ran
from `frontend/` unless stated otherwise.

| Check | Result |
| --- | --- |
| Ten focused test files listed below | **45 passed, 0 failed, 0 skipped** |
| Six selected Character/Wardrobe station and navigation cases | **6 passed, 0 failed, 0 skipped** |
| `npm run check:animation-thumbnails` | **333 current static SVGs verified** |
| Supported staging production build below | **Passed**, including TypeScript; Vite build **31.74 s** |
| Emitted preview inventory and SHA-256 comparison | All **333** source SVGs present and byte-identical in `dist-staging/previews/animations/` |
| Scoped ESLint on 18 changed production, script and preview files | **Passed** |
| `git diff --check`; final working-tree check | **Passed; clean** before this note was added |

The **51 passing tests** cover catalog integrity, deterministic pictures,
pending clothes/hair/prop boundaries, nested Back and focus restoration,
emote drafts, pose sequencing on both starter rigs, camera framing, station
round trips and existing menu/game boundaries. No source or model changes
were needed during these checks. Existing npm proxy and bundle-size warnings
remain nonfatal.

```sh
node --test --test-concurrency=1 \
  tests/animation-catalog.test.mjs tests/animation-thumbnails.test.mjs \
  tests/wardrobe-motion-navigation.test.mjs tests/fitting-stage.test.mjs \
  tests/wardrobe-full-body-framing.test.mjs tests/wardrobe-preview.test.mjs \
  tests/character-workshop.test.mjs tests/pose-pack-import.test.mjs \
  tests/menu-routing.test.mjs tests/game-boundary.test.mjs

node --test \
  --test-name-pattern='Character station|Wardrobe cycles|Wardrobe gives|spatial garage|device character|equipping a device' \
  tests/character-page.test.mjs

npm run check:animation-thumbnails
VITE_DEPLOY_ENV=staging \
  VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ \
  npm run build -- --mode staging
```

Scoped lint used `node node_modules/eslint/bin/eslint.js` on changed
`frontend/` `.ts`, `.tsx` and `.mjs` files from `origin/main...HEAD`, excluding
`frontend/tests/`. Art delivery was checked by enumerating source SVGs,
requiring each matching output file and comparing their complete SHA-256s.

## Visual evidence and publication boundary

The [original validation record](validation.md) and committed `ui-*.json`
reports document the earlier portrait, landscape and desktop renders. They
are evidence for the original implementation, not new checks of the recovered
commit.

New local, software-rendered Chromium audits on **83e795b** passed at
**844 × 390** landscape and **390 × 844** portrait with Vesper in Emotes and
Poses: **8** featured motions, **124** poses, **one hero and one canvas**, and
**six visible drawings** in each view. Both reports found no horizontal
overflow, clipped card contents, undersized visible controls, page errors or
failed requests. Screenshots from both orientations were inspected. These
current-source checks do not exercise a signed-in account or physical phone;
the earlier desktop report remains separate evidence for the original source.

A successful local build does not publish the update. The focused PR must
record its published head, passing checks, merge and actual staging receipt.
Do not mark this recovery live on the strength of this note or a superseded
green deployment job. Physical-phone performance, hardware-controller use
and live-account persistence remain separate verification limits. No
production deployment is part of this recovery.
