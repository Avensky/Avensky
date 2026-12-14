# Independent review: vehicle browser previews

## Result

No unresolved correctness or resource-ownership blocker was found in the
reviewed phase-two implementation. Two substantive issues found during review
were fixed before approval: damaged seed geometry at showroom distance, and
character-module failure escaping the local controls area. A follow-up touch
hit-area issue in the new Retry control was also fixed.

This is a source and focused regression review. It does not replace the root
task's typecheck, production build, UI/browser checks, or exact-head CI gates.

A later [follow-up review](followup-correctness-review.md) found and fixed a
detail-failure/Back readiness defect, then repeated the 11-test loading suite
and refreshed both request traces. After the complete bundle comparison exposed
a static fleet-module dependency, that follow-up also added the optional module
boundary and pending/failure coverage: the final affected run passes 21 tests
(8 Heroes routing and 13 browser-loading). It records the separate historical
character-suite limitations.

## Issues found and resolved

### Damaged embedded exteriors

The first implementation rendered embedded fleet seeds immediately. The visual
pilot found missing/chopped surfaces on both inspected BRZ and AE86 seeds. The
independent reviewer also inspected the BRZ seed and near screenshots and
confirmed that the seed was unsuitable for the close garage camera.

The final `FleetVehiclePreview` snapshot accepts only `medium` and `near` art.
It rejects `seed` and `far`, uses `VehicleReferencePreview` while no accepted
tier is ready, and never requests a full asset as an automatic failure fallback.
The UI displays an existing cached/factory portrait until a coherent exterior
or detailed model is available. The request tests were changed to reject seed
display rather than treating nonempty geometry as visual approval.

The real-asset pilot approves only the inspected BRZ/AE86 medium and near tiers.
It is not a visual certification of every roster vehicle.

### Rejected lazy character module

The initial CharacterPage split used only Suspense. A rejected import could
escape HeroWorkshop and reach the staging-wide boundary in `main.tsx`, replacing
the entire application with its Reload screen. Previously, the eager character
dependency was included in `loadGarageWorkshop`, whose failure MainMenu catches
while retaining the station UI.

The final HeroWorkshop wraps character controls in a local `AssetBoundary`.
Its failure fallback retains the surrounding header and Back action. Retry
creates a fresh lazy component and increments the boundary reset key. The
selected owner and character slot are included in that reset identity. The UI
regression fixture now covers rejection, Back, retry, and a late completion
after leaving the page.

The initial retry CSS targeted `button`, while `GameButton` renders a
`div[role=button]`. It also inherited `pointer-events: none` from the workshop
body. The final pending panel enables pointer events and sizes the actual
`[data-retry-character]` control to at least 44 × 44 CSS pixels. The customization
reference caption was also made neutral so an unavailable detailed asset is
not described as endlessly preparing.

## Runtime and API checks

| Area | Reviewed evidence and conclusion |
| --- | --- |
| Full-model requests | Staged mounts `WaitForDetailedVehicle` only when browsing ends. The full model does not mount until that request succeeds. Unsupported vehicles use a reference stage. No automatic full fallback remains in normal browsing. |
| Detailed lifetime | The staged component's completed-detail state persists on Back for the same selected vehicle. Its parent boundary is keyed to the displayed vehicle, isolating late responses from a later choice. |
| Capability state | Lightweight mounting clears prior detailed part, cockpit, wiper, door, passenger, engine, lean, and mirror readiness. Editable capabilities still use the existing vehicle identity checks. The reference or fleet exterior cannot advertise another model's doors. |
| Visible exterior state | Publication requires committed preparation, completed preview-paint readiness, an active model, and completed optional materialization. Each publication has an ownership token, so an old cleanup cannot clear a newer model or a remount of the same model. |
| Shared assets | `prepareGarageFleetVehicle` clones the scene graph and materials while retaining shared geometry/textures. Its cleanup disposes only owned materials. The existing parked-vehicle logic was extracted without changing its paint rules. |
| Committed allocation | Fleet material preparation uses the existing `useCommittedResource` hook. It allocates after commit and uses revision-guarded deferred disposal to tolerate effect replay and real replacement. |
| Lighting composition | Owned fleet materials retain `garagePaintedFinish`, then receive the existing bounded point-light shader hook. Cached source materials are not modified. |
| Layout | Fleet source geometry already contains baked source transforms and floor offset. Layout reuses source bounds, the established preview scale, and tank hull centering. It supplies only a standing driver fit, without cockpit or interaction rigs. |
| Main cache reuse | The chooser uses the same fleet cache as the parked Main-menu car. A loaded medium model is usable before the optional near result arrives. The request regression verifies this within one R3F canvas scene. |
| Character API | Tab constants moved to `characterTabs.ts` with unchanged contents. CharacterPage re-exports the prior constants and type, preserving existing import compatibility. The only runtime CharacterPage import is now dynamic in HeroWorkshop. |
| Reference UI | The chooser and VehicleStudio show a cached portrait when neither a coherent exterior nor detail is available. They suppress inappropriate 3D zoom controls while the reference is shown. The viewport container and shared garage remain in place. |

## Independently executed verification

After the final reference-only policy was integrated:

```sh
node --test tests/vehicle-browser-loading.test.mjs
```

Result: **11 tests passed, zero failed**, exit status 0. The run covers six cold
road choices, both unsupported boats, explicit detail promotion, Back/reopen
reuse, failed detail, late detail, bounded near requests, discarded obsolete
queued work, failed/missing near art, a compact viewport, and Main medium-cache
reuse. Ownership and the saved main vehicle are unchanged.

The same audit/fixture pair also executes the baseline and updated byte traces.
The baseline is archived source at
`d100b14766aba158be28242ca180b72c40b6a677`. Both JSON files record the harness
hashes and source hashes; their successful run invariants include preserved
owner/default vehicle, retained detailed object on Back, and no new Back request.

## Measurement boundaries

- The request fixture controls GLTF responses and uses a no-op renderer. It
  proves loader/caching/lifetime behavior, not browser-network timings, model
  fidelity, GPU cost, or device FPS.
- The six-choice comparison is **64,686,092 → 2,656,036 vehicle asset bytes**
  from file sizes, a **95.9% byte-budget reduction**. The shared Main-menu
  medium request and unrelated application assets are outside that comparison.
- Installed GLB metadata supplies the reported BRZ/AE86 triangle, primitive,
  and image counts. Primitive counts are not runtime draw calls because the
  full renderer also batches and prepares editable structures.
- The full `VehiclePreviewModel` JavaScript module remains statically imported.
  The improvement removes its full-asset transfer/decode/preparation from
  browsing, not all of its module evaluation.
- Character controls are deferred separately. The initial full customization
  still incurs the chosen detailed asset's cost.
- The visual pilot's single local fetch/decode and preparation observations are
  labeled diagnostics. Cache order, warm-up, and different preparation subsets
  prevent treating them as cold-device speedup measurements.

No production files were modified by this independent reviewer. Findings were
reported to the responsible implementation agents, then the changed source was
read again to confirm each resolution.
