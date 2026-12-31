# Integration validation — December 2, 2026

Baseline: `1191f88dd01559204cb7ecf13b040d0e3394210c`.
Runtime: Node 24.22.3; controlled browser: Chromium 158.0.8127.0 with software
WebGL. Final changed-source digests are in [source-hashes.json](source-hashes.json).
Heavy test, browser and build work ran sequentially.

## Final results

| Check | Result |
| --- | --- |
| Hero ownership, actual React presenters, renderer, seat fitting, remote drivers, garage boarding and lighting | **35/35 passed** across 10 files. |
| Speech, engine audio, gait, admission, garage driving controls, existing compact console and quest controls | **87/87 passed** across 14 files. |
| Starter camera defaults and production frame conversion | **4/4 passed** after correcting the test's Fiber-module interception. |
| Pitched/rolled vehicle → preparation → authoritative on-foot actor | Final narrow rerun passed; this check is already included in the 35 hero checks above. |
| Real-asset selected-hero browser probe | Passed for Vesper/Rook × BRZ/AE86 × exterior/Chase/Driver, without page errors. One preparation per hero and zero extra preparation/source loads at tested handoffs. |
| Real-asset locomotion before/after | Both browser commands passed without page errors; support/flight diagnostic and actual-rig regressions passed. |
| Changed-file ESLint | **0 errors** across 37 TypeScript files. One pre-existing per-voice-cache `useMemo` dependency warning remains. |
| `npm run build -- --mode staging --manifest` | **Passed**, including `tsc -b`; Vite compilation 28.19 s. Existing large-chunk warnings remain. |
| `git diff --check` | Clean. |

There are **126 distinct targeted checks** in the three numbered groups. The
last two-file regression invocation ran five checks: the four camera checks
plus the updated upright-transition check. Repeated checks are not counted
again in the total. Repository-wide tests were not run.

## Reproduction

Run these commands from `frontend/`:

```sh
node --test --test-concurrency=1 tests/prepared-hero-lease.test.mjs tests/prepared-hero-react.test.mjs tests/local-hero-seat.test.mjs tests/local-hero-presentation.test.mjs tests/retained-hero-hair.test.mjs tests/hub-character-renderer.test.mjs tests/hub-character-identity.test.mjs tests/gameplay-drivers.test.mjs tests/garage-board-driver.test.mjs tests/garage-lighting.test.mjs

node --test --test-concurrency=1 tests/character-speech-entry.test.mjs tests/garage-idle-dialogue.test.mjs tests/uri-prologue-controls.test.mjs tests/hub-motion-presentation.test.mjs tests/garage-walk-motion.test.mjs tests/hub-gait.test.mjs tests/hub-character-motion.test.mjs tests/vehicle-audio.test.mjs tests/garage-audio-continuity.test.mjs tests/garage-parking-drive.test.mjs tests/garage-departure-route.test.mjs tests/garage-drive-admission.test.mjs tests/garage-drive-controls.test.mjs tests/compact-console.test.mjs

node --test --test-concurrency=1 tests/starter-driver-camera.test.mjs tests/local-hero-presentation.test.mjs

npm run build -- --mode staging --manifest
```

The actual combined middle invocation also included the four camera checks.
All 87 non-camera checks passed. Its last camera case initially loaded the real
Fiber hook instead of the intended fixture because Vite externalized the bare
package first. The fixture now rewrites that import to an explicit virtual
module, and all four camera checks passed in the final rerun. No production
camera change was needed to fix that fixture failure.

The first locomotion run exposed an old assertion that required more than
80 mm of root-height motion. That could treat the removed toe-off jump as
desirable bounce. The replacement verifies planted support, simultaneous
ankle/ball clearance, bounded pelvis travel, support compression and recovery
during flight. It passed on both shipped rigs, and the additional actual-GLB
diagnostic is retained in [locomotion-support-flight.json](locomotion-support-flight.json).

The opt-in historical speech replay intentionally failed against `1191f88`:
one NPC source played behind the hidden-world boundary where zero were
expected. The candidate keeps it silent until reveal and starts a valid line
only once. See [speech.md](speech.md).

## Render and bundle audit

The final browser probe calls the production starter-camera preset. It renders
the car and hero in source-GLB coordinates; the actual production camera frame
regression separately checks source-to-body alignment, rotated/translating
displayed poses, aliases, matching alignment reports and unchanged custom
profiles. It does not constitute an authenticated garage-to-Harbor playthrough.

[bundle-snapshot.json](bundle-snapshot.json) reuses the successful build's
manifest. Its initial static JavaScript closure is 726,048 gzip bytes, and the
closure through Main is 1,237,687 gzip bytes. The procedural engine module and
`WorldContents` remain outside Main's static imports. These are current build
bytes, not a matched latency comparison or physical-device performance result.
The previously documented `roadCatalog` world-collider import remains in Main;
this pass does not claim that existing startup-bundle gate is resolved.

The chosen full hero adds local rendering work compared with the generated
driver, while avoiding another compatible rig preparation and keeping remote
occupants lightweight. Exact draw/triangle deltas and the limits of that
comparison are in [local-hero-driving.md](local-hero-driving.md).

## Review and publication scope

Independent source review covered speech arbitration, engine-source ownership,
late decode completion, account/career/room cleanup, hero leases and stale
controller disposal. Three review findings were fixed before publication:
pending-exit driver visibility, late optional hair completion and vehicle
pitch/roll persisting into the first walking frame.

No save/network identifiers, private model/audio bytes, rendered licensed
character images or production deployment settings are changed. Native audio
listening, the final engine mix, physical phone/desktop frame time, every
wardrobe/vehicle combination and live multiplayer transitions remain normal
staging playtest work. The associated pull request records remote CI, merge
and actual staging-publication receipts after these local checks.
