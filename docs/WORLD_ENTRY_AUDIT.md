# First-person world entry audit

This follow-up investigates a world view opening over the Harbor canal, an
incorrect driver camera, and reported crashes after the physical cockpit work.
It builds on the merged cockpit change `f3136a7` and terrain/weather change
`9af6900`. The publication branch also preserves the concurrent wardrobe
and World Builder merges through `76b658d`. No spawn coordinates, player saves,
career IDs, or physics state are reset by these fixes.

## Confirmed failures

### Camera selection on entry and recovery

`driveIntoOpenWorld` previously selected first person only for a cinematic
departure with reduced motion disabled. Manual driving and either reduced-motion
preference therefore entered the chase view. Verified open-world admission now
selects first person independently of the departure animation.

Fresh authenticated recovery previously revealed `sandbox` without changing
the initial `GALLERY` camera. That mode does not follow a vehicle in gameplay.
The camera remained at `[0, 7, 12]`; the installed Harbor map has canal water,
not a dry arrival pad, beneath those horizontal coordinates. The actual local
vehicle can already exist at a valid non-origin position in the same snapshot.

Fresh open-world recovery now initializes first person before revealing the
world. Fresh match/editor recovery retains its established default view. An
ordinary same-tab reconnect preserves the player's deliberately selected view.

### Revealing a mounted world before its camera and character are ready

The production-world browser audit reproduced three uncovered frames at the
canal camera position even after correcting the selected mode. The follower
then applied an authored fallback eye, and the measured seated eye arrived
later. The local car and character load behind independent boundaries.

Two previous timers were not readiness checks: `FirstFrameReady` cleared loading
300 ms after any frame, and `ModeLoadingScreen` cleared it 900 ms after global
asset counters became idle. Fresh recovery ordinarily had no cover at all.

Both garage departure and covered recovery now use the same readiness predicate:

- The authenticated account, career, room, map, player and vehicle still match.
- The intended local detailed model is visible.
- The active camera controller has applied a local pose in this render frame.
- An occupied starter driver view using source-eye calibration has consumed the
  currently registered seated eye.
- A completed frame is followed by a display tick and a fresh readiness check
  before the loading cover or held garage frame is released.

Walking uses the actual visible local hero and walking camera. An empty seat in
a walkable room waits for the authoritative actor update before choosing its
presentation. Inspection, editor and scope cameras report their own applied
poses. They do not require an unused seated-eye calibration.

The 45-second deadline remains outside world Suspense. Failed assets or a changed
session return to the existing retry surface while retaining the confirmed
server session and career. Unmount cancels pending reveal callbacks and timers.
Global asset completion cannot override gameplay readiness.

World code also had only a Suspense boundary. A rejected `WorldContents` import
or an unguarded initial mount error could tear down the application and its
loading deadline. A scoped entry boundary now returns those failures through
the existing retry path. Recognized JavaScript-chunk failures offer the existing
explicit **Reload game** action; they do not trigger an automatic reload loop.
Each world mount creates a fresh lazy component, so a previous rejected React
loader cannot poison a later retry. Errors after entry completes continue to
reach the application's normal error handling instead of being silently hidden.

### The seated eye changed with world elevation

The real `HubCharacter` path exposed a defect hidden by an origin-centered
cockpit fixture. Before the fix, moving the actor's parent up by `0.43211 m`
lowered its measured eye in vehicle coordinates by exactly `0.43211 m`. This
placed the Harbor camera inside the driver's body instead of at the intended
head height.

The shared cockpit fitter measures skinned head/hair geometry to keep the crown
under the roof. `updateWorldMatrix` refreshed bone transforms but did not refresh
`SkinnedMesh.bindMatrixInverse` after attachment to the moving parent. The first
crown measurement therefore included the vehicle's world transform. Calling
`updateMatrixWorld(true)` after updating the parent refreshes that skin inverse
before measuring the crown. The authored seat, camera profile and steering
targets are unchanged.

The regression uses a real skinned head surface, not bones alone. It compares eye,
head, hips, hands, feet, crown and steering pose across female/male starter rigs,
BRZ/AE86 seats, Harbor placement, raised/lowered slopes, and a translated,
rotated, uniformly scaled ancestor. It failed before the production fix.

## Spawn audit

The installed primary Harbor arrivals are `[-57.2, 0.08, -270]`,
`[-53.425, 0.08, -270]`, and `[-49.65, 0.08, -270]`. They lie on the supported
west-bank Quayside avenue. Seven additional supported positions provide ten
physical arrival pads shared by both teams.

`SpawnManager`'s legacy zero-position placeholder does not determine the
authoritative vehicle position. `PhysicsWorld::spawn_vehicle_for_player` selects
authored pads and validates chassis clearance plus all four wheel supports.
Snapshots omit invalid/unspawned body handles. Reconnection transfers the
existing body and pose instead of creating a replacement at the origin.

This establishes a concrete detached-camera explanation for the canal view. It
does not establish the position of a particular user's retained live body.
An actual vehicle already driven into water is a separate condition; this patch
does not teleport it or reset its save.

## Reproducible browser audit

`frontend/scripts/audit-world-entry.mjs` mounts production `GameUI`, `FullCanvas`,
`WorldContents`, the actual roster/local-hero lease, cameras, weather and installed
Harbor authored layout. Its local transport feeds the actual retained-session
handler. The full private BRZ and Vesper models are supplied explicitly, hashed,
and served locally. No authenticated staging account or server is contacted.

```sh
node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" \
  --chromium "$CHROME_BIN" --output /tmp/world-entry-audit --build-only

node frontend/scripts/audit-world-entry.mjs \
  --brz "$BRZ_GLB" --hero "$VESPER_GLB" \
  --chromium "$CHROME_BIN" --output /tmp/world-entry-audit \
  --reuse-build --asset-delay 1800 --dpr .5 --sync-gpu
```

The two processes avoid retaining the build graph while running Chromium.
`--sync-gpu` drains the software GPU queue after each real frame; `--dpr` controls
the existing rendering-resolution setting. Neither option substitutes camera,
hero, map or weather code. This audit is not a physical-device performance test.
The build records source hashes; `--reuse-build` rejects changed source inputs.

The report retains initial frames, actual first-visible frames, camera/body/eye
coordinates, local model ownership, windshield count, native cockpit state,
renderer counters, browser errors, context-loss events and captured cases.
The earlier isolated cockpit fixture also now has only the windshield owned by
`Cameras`; it no longer mounts a duplicate presenter.

The local manifest deliberately includes only supplied complete source assets.
Other private scenery uses its normal local fallback. R3F reports errors caught
by a local `AssetBoundary` through `window.reportError`, so those expected
omissions are recorded separately and must correlate with actual caught-error
records. A top-level fallback, other browser error or lost graphics context is
still a failure. Source-only LFS pointer text is never evidence that a deployed
asset release is broken.

## Executed validation

The focused final regression command passed **73 tests**, with no failures,
skips or cancellations, after integrating main through `76b658d`:

```sh
cd frontend
node --test --test-concurrency=1 \
  tests/game-boundary.test.mjs tests/menu-routing.test.mjs \
  tests/pose-pack-import.test.mjs tests/garage-drive-admission.test.mjs \
  tests/session-recovery.test.mjs tests/garage-world-reveal.test.mjs \
  tests/world-entry-readiness.test.mjs tests/world-entry-recovery.test.mjs \
  tests/local-hero-seat.test.mjs tests/garage-entry.test.mjs \
  tests/harbor-tech-yard-map.test.mjs tests/harbor-first-delivery-map.test.mjs
```

The production staging build (`tsc -b` followed by Vite) passed with the complete
camera/recovery patch on `9af6900`. The final integrated frontend lint passed
with zero errors and the existing `CharacterCreator` dependency warning.
The nine-case real-world browser run used a
separately compiled, source-hash-checked bundle from that same base and patch:

1. Blocked world JavaScript chunk: returned to the existing **Reload game**
   action with the admitted body unchanged.
2. Initial delayed-asset frames: the fallback camera remained covered.
3. Ready entry: the first visible frame contained the detailed cockpit and
   registered seated eye at the dry-pad vehicle.
4. Driving and turning at another non-origin position.
5. Actual heavy rain with world rain and windshield-water values both at 1.
6. Deliberate chase-camera selection.
7. Return to first person at an 844 × 390 phone-sized viewport.
8. Same-tab retained-session recovery.
9. Fresh world remount from the initial gallery camera.

Both initial reveals were verified: frame 51 of the initial scene and frame 142
after remount. The initial car was at `[-57.2, 0.43, -270]`; its camera was
`[-56.8400, 1.4307, -270.1054]`, using seated eye
`[0.3600, 0.9881, -0.1054]` in source coordinates. The run recorded 145 rendered
frames through its final state capture, no unexpected browser errors, no
application fallback, and no graphics-context loss. The intentionally blocked
chunk and 14 omitted private scenery paths were recorded separately.

The software-renderer run used DPR 0.5 and synchronous GPU draining; its
screenshots include scenery fallback wireframes and are diagnostic captures,
not a visual acceptance of the complete staging asset release. Its build-source
receipt SHA-256 is
`5db45bc29fad46ea44ebb01a89397e2fd63f28dd0fae93edf534fe9e86cd6cdc`.
The later main merges changed wardrobe presentation/dye and World Builder tools,
with no overlapping camera, recovery or seat-calibration files. CI validates
the final integrated publication tree separately.

## Limits

This fixture controls transport and physics. It does not sign into staging, run
the authoritative server, mount the persistent menu garage, or establish phone
GPU/memory performance. The first incomplete-asset attempt ended with process
status 137 and no recorded browser crash event; a later software-GPU screenshot
exceeded its capture deadline. Neither event establishes the user's crash mechanism. The confirmed
camera, loading and skin-transform defects above are independently reproducible.

The user's browser/device and the distinction between a tab reload, a graphics
reset and an in-app error remain important for any remaining crash report.
