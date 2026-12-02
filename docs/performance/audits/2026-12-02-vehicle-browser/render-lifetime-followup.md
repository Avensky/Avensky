# Rendering and asset lifetime follow-up

## Scope and result

This independent source audit follows the vehicle loading and visual pilots.
It reviewed the current selector, shared renderer, reflection scheduling,
resource ownership, and cache behavior. The inspected source hashes are in
[render-lifetime-source-hashes.json](render-lifetime-source-hashes.json).
No additional browser timing, heap snapshot, GPU-memory measurement, or physical
device measurement was executed for this report. Existing executed evidence is
linked from [the overall audit](README.md).

**No new source-level merge blocker was found.** The candidate removes much of
the unnecessary work on selection while preserving the shared garage. It does
not eliminate the cost of drawing that garage or preparing the first detailed
customization. The items below identify what a continued performance audit
should measure next; they are not measured regressions introduced by this PR.

## What the spinning platform actually costs

`PreviewTurntable.tsx:57–67` advances a group angle and damps its rotation. It
does not regenerate vehicle or platform geometry on each frame. The platform
is created by a memoized factory in `GarageEnvironment.tsx:114–131`; its owned
geometry, materials, and instance allocation have explicit disposal. Reducing
that transform arithmetic alone is unlikely to explain the reported opening
delay. That conclusion follows from the code path, not a new timing sample.

The rotation keeps changing the visible scene. The continuing work includes
the vehicle, animated actor, authored room, lighting, and any enabled extra
render passes:

| Work | Current source behavior | Implication for the next audit |
| --- | --- | --- |
| Main preview | `FullCanvas` supplies contents to `LiveGarage`; its preview branch returns a DOM slot, not a second Canvas. `LiveGarage.tsx:240–247` owns the renderer. | No duplicate selector Canvas was found. Measure the shared render rather than attributing a second renderer to Vehicle. |
| Planar floor reflection | `GarageFloorReflection.tsx:87–120` uses a 256 × 256 target and nominal 15 Hz capture interval at widths up to 960 CSS pixels; otherwise 512 × 512 and 24 Hz. | Each capture is an additional scene render. The normal camera continues rendering between captures. |
| Multiple mirrors | `garageFloorEffects.ts:24–69` prevents recursive capture and arbitrates one planar capture per timed scene frame, with a waiting-mirror priority. | The target capture rate is a ceiling under this scheduler, not guaranteed attained throughput. |
| Bloom | `GarageGlow.tsx:22–40` disables the composer on compact viewports. When enabled on desktop it constructs render, bloom, and output passes; `GarageGlow.tsx:61` uses the composer instead of an extra ordinary render. | Compare a warmed desktop scene with bloom on/off; do not assume all cost is the turntable. |
| Environment probe | `LiveGarage.tsx:114–127` captures after garage lighting preferences change and disposes the previous probe. | This is change-triggered work, not a capture on every rotation tick. |

The compact policy also disables shadows and limits requested DPR to 1 in
`FullCanvas.tsx:77`. Its `PreviewFrameClock` requests frames approximately every
33.3 ms. **That clock is not a hard 30 FPS renderer cap.** Other components can
invalidate the demand renderer: camera and drag transitions, active emotes,
and ponytail motion (`GarageDriver.tsx:195–197`) are examples. A cadence audit
must count actual completed renders for the selected actor and interaction,
rather than treating the scheduling constant as an observed frame rate.

## Ownership and switching review

The new exterior preview allocates its owned material clones through
`useCommittedResource` (`FleetVehiclePreview.tsx:43–44`). That hook allocates
after commit and uses a revision plus deferred cleanup to avoid disposing a
resource reacquired by synchronous effect replay. Abandoned renders do not
allocate that resource. `prepareGarageFleetVehicle.ts:10–45` shares source
geometry and textures, clones each distinct material once, and releases only
the clone set. It does not dispose shared fleet buffers when a card changes.
The existing focused tests separately cover source-material isolation,
disposal, and source geometry retention; this report does not claim an
additional runtime leak test.

The prepared layout caches source bounds in a `WeakMap`, so ordinary paint
changes do not revisit the full vertex set (`fleetVehicleLayout.ts:8–24`). The
preview also avoids part, cockpit, and door rig setup until the detailed stage.

Exterior readiness uses an ownership token in `vehicleBrowsePreviewStore.ts`.
An older cleanup cannot clear a newer publication, even if both use the same
model ID. The staged component is keyed through the selected vehicle's asset
boundary, and the request tests cover an old full-model response completing
after another selection. No path was found in this audit that lets a stale
completion replace the newly selected exterior.

The detail path still prepares its main visual in `useMemo` and releases it
through an effect (`VehiclePreviewModel.tsx:111–130,237`). That existing pattern
differs from the new committed exterior resource. A future Strict Mode or
interrupted-render lifetime audit should inspect it before extending that
pattern; this inspection did not prove a leak or a new regression.

## Remaining sources of latency and memory pressure

### 1. First Customize still prepares the full model

`StagedVehiclePreviewModel.tsx:40–47` explicitly waits for the full GLB when
Customize or vehicle emotes need it. `VehiclePreviewModel` then performs its
detailed material, mechanical, dashboard, bounds, and rig preparation. The
candidate moves this work out of ordinary browsing. It does not make the full
asset smaller or move that preparation off the main thread. The existing
two-model quality pilot reports local decode/preparation diagnostics, not
whole-menu latency or physical-device performance.

**Next measurement:** split one cold Customize operation into network,
decode, preparation, shader/texture upload, and first presented frame. Compare
with a warmed repeat, retaining the same actor, paint, camera, and effect
settings. Optimize the largest measured stage first.

### 2. Already-started exterior requests continue after a rapid switch

`fleetAssets.ts:20–43` coalesces requests and permits two active loads. Releasing
a consumer decrements its user count (`fleetAssets.ts:46–53`), so no-consumer
queued work is excluded from the next scheduling pass. It does not abort an
already-started `loadAsync`. If both slots are occupied by obsolete choices,
the latest choice can wait until one completes. The stale result may populate
the shared cache, but it cannot select itself in the UI.

**Next measurement:** throttle the connection and sweep several choices
rapidly; record latest-choice queue delay, obsolete decoded bytes, and the
time until the selected exterior appears. Consider consumer-aware abort or
priority only after measuring, preserving reuse for world and garage consumers.

### 3. Decoded fleet art stays cached for the session

The `entries` and `bases` maps in `fleetAssets.ts` have no removal or eviction
path. Completed art survives a zero-user count. This makes repeat selections
cheap, but browsing more models/tiers can increase retained CPU and GPU
resources. The catalog is finite; this is a retained-cache policy, not evidence
of an unbounded leak. Full assets also use the shared Drei GLTF cache through
`useAssetGLTF`; no selector-specific eviction policy is introduced here.

**Next measurement:** collect renderer geometry/texture counts and heap
snapshots after the initial vehicle, a roster sweep, a repeat sweep, and exit
back to Main. Test whether counts stabilize, and separate shared cached
resources from owned preview allocations before proposing an LRU budget.

### 4. The first fleet snapshot still decodes a seed that browsing rejects

`FleetVehiclePreview` asks `fleetArt(model, "near")` and admits only medium or
near art. When neither has loaded, the shared getter falls through to
`baseArt`, which decodes and caches the small embedded seed. The chooser then
rejects it because the visual pilot found damaged surfaces at this camera.
This does not trigger a full-model request, but it is avoidable small CPU/cache
work on a first encounter with each model.

**Next change candidate:** a non-allocating shared-cache peek for clients that
do not accept seeds. Preserve the existing traffic/parked-client seed contract.
Measure before treating this as a leading cause; the seed inventory is much
smaller than the full editable asset budget removed by this patch.

## Performance claims this audit does not support

- It does not establish a desktop or phone FPS improvement.
- It does not establish full-roster visual approval; the actual-asset pilot
  remains BRZ and AE86.
- The two-animation-frame UI readiness helper is not a GPU fence or a measured
  asset-to-screen latency probe.
- It does not establish a memory leak or cache size in megabytes; file sizes
  cannot substitute for decoded buffers, textures, or browser heap accounting.
- Reflection interval, render target size, and the compact scheduling clock
  are source settings. Actual cadence and thermal behavior require runtime
  and physical-device measurements.

## Follow-up: Main's existing road-collider import

The emitted-bundle comparison against main
`0e920883adbffb87553ac01c5e2322ae747af810` reports
`assets/roadCatalog-C_soGAqZ.js` in the static closure through Main both before
and after the candidate: **384,030 raw bytes / 71,019 gzip bytes**. It is not in
the initial entry closure. The audit script's guard covers road and commercial
collider modules, but this observed chunk is the road catalog; this inspection
did not find a static GameUI path to `modelCatalog.ts` and does not attribute
commercial-building geometry to this chunk.

The concrete value-import chains are:

1. `GameUI.tsx` → `TacticalWheel.tsx` → `Minimap.tsx` → `drivingLanes.ts` →
   `roadCatalog.ts` → `avenlab-server/src/assets/roads/road-colliders.json`.
2. `GameUI.tsx` → `CockpitPanel.tsx` → `Minimap.tsx` → the same navigation and
   road-catalog chain.

`GameUI.tsx` imports these UI modules statically even though TacticalWheel and
CockpitPanel are only rendered in sandbox overlays. TacticalLifecycle is also
exported from the TacticalWheel module and is mounted continuously, so merely
wrapping the visible wheel in `React.lazy` while retaining that module's
lifecycle import would not remove its dependency on Minimap. The roadmap
metadata used by `drivingLanes` is bundled with the detailed collider arrays
in one JSON catalog.

The narrow next candidate is a lazy Minimap boundary at the Tactical map page
and Cockpit navigation page, with a bounded loading/failure UI. Another option
is to separate TacticalLifecycle and the lightweight launchers from a lazy
world-overlay module, and make CockpitPanel lazy too. Both incoming paths must
be addressed. Preserve the existing foreground input owner, session guards,
caption/ping expiry, and originating-focus return when adding the boundary.
Opening the overlay must not defer session validation until after it loads.

Main's physical garage is not a reason to eagerly load this world catalog.
`garageParkingPhysics.ts` synchronously uses the room's finite wall/door
segments and the prop footprints in `garageServiceLayout.ts`. Those local
collision checks must remain ready for driving, angled doorway clearance, and
moving garage furnishings. The read-only static graph found no road/model
catalog path from MainMenu or RosterGaragePreview. `worldEntryLoading.ts`
already dynamically loads `driveIntoOpenWorld` for departure, which can retain
its real world collision and admission dependencies behind that action.

[Source chains, hashes, method, and copied bundle totals](main-collider-source-audit.json)
record this finding. The TypeScript AST traversal excludes type-only and
dynamic imports; it is source evidence, not a substitute for a final emitted
bundle comparison after a future fix. This follow-up made no production
changes and did not run another build.

Separately, the candidate's newly measured fleet-import regression was given
its own fix: `StagedVehiclePreviewModel` now imports FleetVehiclePreview lazily
inside a local asset/Suspense boundary, retaining the reference fallback. The
updated source was inspected and its hash refreshed here. That correction is
separate from the pre-existing road-collider issue; the root audit owns its
final emitted-bundle validation.
