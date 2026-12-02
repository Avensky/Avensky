# Vehicle selection and customization latency

This investigation follows **Main → Vehicle → Customize**, using source baseline
`1212bc1c1cf588c7563450c7d26ae4777d6f2bcf`. It addresses repeated portrait work,
vehicle lighting, and the blank stage during a model change. It preserves the
single `LiveGarage` canvas, source models, paint values, authored lighting,
controller navigation, profile saves, and separate Set main confirmation.

The previous [general audit](../2026-12-02/README.md) remains a separate baseline.
Its large World Editor dependency is not the Vehicle station: that station loads
`HeroWorkshop`, while `GarageEditor` edits the personal room.

## What caused avoidable work

### A small editor portrait started a second full-model render

The chooser already uses factory or cached images. Its sixteen bundled vehicle
WebPs total **167,914 bytes**; there is also separate SVG art. Merely opening the
grid does not create a renderer for every card.

The customization header previously enabled cold styled-portrait generation.
After a new paint/finish value survived its 120 ms delay, the baker used a separate
GLTF loader, decoded the full car, created another WebGL context, generated a
PMREM environment, prepared materials, rendered, and encoded a 320 × 216 image.
This could compete with the already-visible live car. An HTTP cache hit did not
mean that the second loader and renderer reused the live car's decoded/GPU work.

The header now reads completed images or factory art. **Appearance → Portrait**
owns explicit image generation and updates the shared cache. Changing or leaving
a portrait releases that request; unused queued jobs never start, and obsolete
in-flight loads dispose their resources before creating a renderer. A second
consumer of the same image keeps its shared request alive. Cancellation is
cooperative: it does not abort an already-running GLTF network/decode operation.

An explicitly supplied portrait appearance also no longer subscribes to the
same draft that its parent publishes after the edit. Implicit local-player
portraits still follow the draft, and unknown-peer portraits retain factory art.

| Controlled menu sequence | Before | After |
| --- | ---: | ---: |
| Extra portrait bakes during 12 distinct paint edits | 12 | 0 |
| React commits during those edits | 36 | 12 |
| Extra portrait bakes during 12 repeated finish changes | 2 | 0 |
| React commits during those finish changes | 26 | 12 |
| Portrait bakes across the complete route, including explicit Portrait visits | 15 | 2 |

The two remaining bakes are intentional inspections of the edited car and its
bronze window tint. Reopening a finished portrait uses the cache. These are
production-component **work counts in JSDOM**, not GPU durations or device FPS.
The [route report](vehicle-route-audit.md) records the complete scenarios,
source hashes, save parity, and reproduction commands.

### Vehicles missed the garage's existing bounded-light shader

The room and character already use a lighting loop that skips point lights
outside their authored range. Vehicle and platform materials still used Three's
default unrolled direct-light work for every point light, including fixtures
that cannot illuminate that pixel.

Owned showroom-car, parked-car, and platform materials now use the existing
**room-mode** optimization. The change composes with the paint/dashboard hooks;
it does not apply the character-only brightness multiplier. The light count,
positions, materials, geometry, and reflection/bloom settings remain the same.

The [lighting report](vehicle-lighting-audit.md) compares the original and
bounded paths in real WebGL using synthetic materials and the actual BRZ and
garage GLBs. It checks visible subject coverage, illuminated pixels, draw counts,
shader errors, and six paint/dashboard combinations. Timings are isolated
software-rendering diagnostics, with their scope and limitations stated there.

### Selection discarded the previous car before its replacement was ready

Changing the selected model previously replaced a keyed Suspense boundary and
blanked the car while its next asset loaded. The boundary is now stable and its
model value is deferred. Selection and loading feedback respond immediately;
the last painted car remains until the current replacement can mount. A late
response for an abandoned choice cannot replace the latest selection.

The retained car does not grant interactions to the requested model. Cockpit fits
and the workshop's parts already check model identity; Character → Emotes now
does the same for hood/trunk availability. Camera/driver continuity, reduced
motion, failed detailed upgrades, and the detailed-model return path remain
covered by the real React/R3F tests.

## Does editing make vehicles harder to load?

Paint, finish, and metallic edits save appearance values. They do **not** enlarge
or rewrite the source GLB. They previously changed the portrait cache key and
started expensive image generation. The live preview retains its prepared model
and updates its owned materials; appearance is not a model-preparation dependency.

There is still a real asset-size jump between the main room and the detailed
editor. The BRZ's main-room medium exterior is **143,452 bytes**, while its full
model is **18,193,436 bytes**. Those source bytes are verified locally for this
audit. A generated compressed showroom tier is optional and is used only when
installed in the build's asset manifest; a sparse staging build falls back to the
full model. Opening detailed editing eventually needs the original model for its
interactive parts. The fixes here do not eliminate first-time transfer, decode,
texture upload, or detailed rig preparation.

File size alone also does not predict drawing cost. The current geometry audit
counts 204,815 BRZ triangles and 706,225 AE86 triangles despite the AE86's smaller
2,622,332-byte GLB. The existing protected-part batching pilot reduces BRZ base
draw ranges from 261 to 166 without changing triangles. That batching behavior
predates this change; its result is diagnostic context, not a new improvement.
See [asset metadata](vehicle-assets.json) and [geometry evidence](vehicle-mesh-work.json).

## Is the spinning surface expensive?

Rotating the parent group is a small transform update. The display platform has
six base-pass draw ranges and 7,008 triangles, including the instanced marker
lights. Its reflective overlay and scene capture are additional work.

The ongoing cost is drawing the car, room, actor, lights, and effects while they
move. Floor reflections render another view of the scene; the existing capture
gate shares one pass per frame and throttles updates. Compact previews already
limit their frame clock to 30 Hz, cap pixel ratio at one, and omit desktop bloom.
Desktop bloom remains enabled according to the saved quality settings. The
platform's geometry is therefore not evidence that spinning alone causes all
the reported lag. The new lighting loop also applies to its owned materials.

## Reproduction

From `frontend`, with Node 24 and `npm ci`:

```sh
node scripts/audit-vehicle-workshop.mjs --baseline 1212bc1 --output /tmp/vehicle-route-before.json
node scripts/audit-vehicle-workshop.mjs --output /tmp/vehicle-route-after.json
node scripts/audit-vehicle-batches.mjs brz ae86
```

The first two commands need no real GLBs. The geometry command requires the
matching materialized assets and mocks image uploads. Lighting commands and the
separate browser installation are documented in the lighting report. No asset
binaries or rendered commercial-model images are included in this audit.

## Validation boundaries

The final focused regression run passed **53/53 tests**:

```sh
cd frontend
node --test --test-concurrency=1 tests/game-boundary.test.mjs tests/menu-routing.test.mjs \
  tests/garage-selection.test.mjs tests/garage-model-suspension.test.mjs \
  tests/heroes-vehicle-loading.test.mjs tests/garage-vehicle-lighting.test.mjs \
  tests/garage-vehicle-paint.test.mjs tests/garage-parked-vehicle.test.mjs \
  tests/garage-station-navigation.test.mjs tests/hero-roster.test.mjs \
  tests/portrait-bake-policy.test.mjs tests/hud-performance.test.mjs \
  tests/hero-hold-ui.test.mjs tests/pose-pack-import.test.mjs \
  tests/garage-session-navigation.test.mjs tests/character-vehicle-readiness.test.mjs
```

From the repository root, these also passed:

```sh
npm --prefix frontend run typecheck
VITE_DEPLOY_ENV=staging VITE_RUST_WS_URL=wss://api-staging.avensky.com/ws/ \
  VITE_PLAYER_ONBOARDING=1 npm --prefix frontend run build -- --mode staging
git diff --check
```

The build retains the existing large-chunk warning. This focused runtime change
does not claim to fix the earlier world-catalog bundle issue. Actual publication
and staging verification are recorded in the pull request.

The route audit verifies one coalesced appearance save, unchanged main-vehicle
ownership, exact appearance restoration, current header/portrait images, and
window-tint cache separation. Regression tests cover queue cancellation and
multiple consumers, camera/driver continuity, latest-model selection, part
readiness, source material ownership, paint/dashboard hook composition, and the
single garage canvas. The supported staging build and TypeScript check are
recorded with the publication checks.

An extra run of `vehicle-editor.test.mjs` encountered a preexisting World Editor
fixture failure: `loadStandaloneBuilder()` leaves `builder.doc` null before its
first `map_id` assertion. The same test and all frontend source restored from
`1212bc1` reproduce it. That unrelated editor test is not counted as passing.

The former garage paint test also expected raw glass opacity after the shared
loader had already repaired it. Its corrected assertion compares opacity before
and after garage paint calibration and separately verifies the untouched source.
The loading fixture now waits the production hook's two painted-frame callbacks
before asserting painted-model lifetime. The camera test now expects the retained
car while waiting. No production appearance was changed to satisfy those tests.

This work does not establish physical-phone performance, signed-in staging
playthrough timing, cold Internet delivery, or whole-game frame rate. First-time
model preparation and the full scene's reflections/actor/effects remain the next
measurements if lag persists after these changes. Preserve these distinctions
when comparing a user's device capture with the isolated audits.
