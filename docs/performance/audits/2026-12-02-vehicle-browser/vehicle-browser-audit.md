# Vehicle browser request and asset audit

## Finding

The default Vehicle chooser was requesting the full editable GLB for every
selected vehicle. The existing staged component only avoided that path when a
build supplied a generated showroom mapping. The audited baseline has no such
mapping. Browsing six road vehicles therefore requested six full assets with a
combined file size of **64,686,092 bytes**.

The new default path displays a cached coherent fleet exterior or the existing
reference portrait and requests only the selected vehicle's optional near LOD. The same six choices request
**2,656,036 bytes** of near assets and **zero full models**: a **95.9% reduction
in this file-byte budget**. This percentage is not a measured loading-time or
frame-rate improvement.

Full editable geometry remains available through an explicit Customize or
vehicle Emotes action. The completed full model remains mounted when returning
to the roster for that vehicle. Vehicles without a fleet exterior use the UI's
reference portrait until detail is requested.

## Reproducible evidence

- [vehicle-browser-before.json](vehicle-browser-before.json) restores
  `frontend/src` from `d100b14766aba158be28242ca180b72c40b6a677`.
- [vehicle-browser-after.json](vehicle-browser-after.json) records the working
  tree source hashes for the changed implementation.
- Both reports record the audit script and shared fixture hashes. The fixture
  uses the real `VehiclePreview`, staged component, fleet cache and quality
  policy, selection stores, readiness callbacks, and detailed model preparation.
- GLTF loading is intercepted at its two entry points. Controlled responses
  return simple geometry so success, failure, pending, and obsolete response
  behavior can be reproduced without fetching licensed assets.
- Public asset sizes come either from a verified installed file or its Git LFS
  pointer's declared object size. Each inventory row identifies the evidence
  and records the asset hash.

Run from `frontend`:

```sh
node scripts/audit-vehicle-browser-assets.mjs --baseline d100b14 --output ../docs/performance/audits/2026-12-02-vehicle-browser/vehicle-browser-before.json
node scripts/audit-vehicle-browser-assets.mjs --output ../docs/performance/audits/2026-12-02-vehicle-browser/vehicle-browser-after.json
node --test tests/vehicle-browser-loading.test.mjs
```

The final request-order regression suite passed **13 tests**. Its controlled R3F
renderer has no physical GPU; its execution duration is not gameplay latency.

## Request budget

The cold sequence is BRZ → Mini → AE86 → Supra → Sierra → Camaro. Each
requested model completes before the next choice, preventing cancellation from
artificially reducing the comparison.

| Choice | Full model bytes | Near LOD bytes |
| --- | ---: | ---: |
| BRZ | 18,193,436 | 586,208 |
| Mini | 15,968,192 | 466,788 |
| AE86 | 2,622,332 | 573,172 |
| Supra | 9,667,316 | 344,660 |
| Sierra | 17,336,676 | 561,592 |
| Camaro | 898,140 | 123,616 |
| **Six choices** | **64,686,092** | **2,656,036** |

| Interaction | Baseline | Updated |
| --- | ---: | ---: |
| Six choices: full loader requests | 6 | 0 |
| Six choices: near loader requests | 0 | 6 |
| Explicit BRZ Customize: additional full request | 0, already loaded while browsing | 1 |
| Back from Customize: additional requests | 0 | 0 |
| Back from Customize: retains the detailed scene object | Yes | Yes |
| Owner and saved main vehicle preserved | Yes | Yes |

All 17 full roster assets total **165,338,256 bytes**. The 15 supported fleet
near assets total **5,602,340 bytes**. The two boats have no near tier or embedded
seed; their full models total **42,746,968 bytes** and are no longer automatic
chooser downloads. These totals describe visiting every model from cold caches;
the game does not request the entire roster at once.

## Main-menu cache reuse

Main's `GarageParkedVehicle` already requests the selected car's medium LOD.
The new chooser reads the same fleet cache, so a loaded medium model can remain
visible immediately while the near LOD loads. A separate regression mounts the
real parked vehicle and then the real Vehicle preview in one persistent R3F
canvas. It verifies:

- The medium request occurs once.
- The chooser initially displays the cached medium scene.
- The subsequent request is the near LOD, with no full GLB request.
- The canvas scene and saved main vehicle remain unchanged.

The six-choice byte comparison starts at a cold Vehicle scene boundary. It
excludes the common Main-menu medium request and unrelated garage/character
assets. MainMenu → HeroWorkshop click handling, draft changes, save flushing,
and ownership are covered separately by `audit-vehicle-workshop.mjs`.

## Geometry and payload evidence

The installed BRZ and AE86 files expose these authored GLB metadata counts:

| Asset | Triangles | Mesh primitives | Embedded images |
| --- | ---: | ---: | ---: |
| BRZ full | 204,815 | 259 | 24 |
| BRZ near | 111,698 | 3 | 0 |
| AE86 full | 706,225 | 37 | 1 |
| AE86 near | 193,910 | 3 | 0 |

These are authored geometry counts, not runtime draw calls. The full-model
renderer performs batching and prepares additional editable structures, so its
runtime workload cannot be inferred by treating every source primitive as a
separate draw call.

The smaller embedded seeds were rejected for this close inspection view after
the separate real-browser visual audit found missing/chopped body sections on
the BRZ and AE86. Their nonempty geometry and very small triangle counts do not
establish visual quality. The chooser accepts coherent medium or near art;
seed/far art remains hidden behind the existing factory or cached portrait.
See [fleet-preview-quality-audit.md](fleet-preview-quality-audit.md) for the
asset-level visual findings.

The existing fleet seed file covers 15 models and contains **284,893 raw JSON
bytes**, **144,248 gzip bytes**, or **120,840 Brotli bytes** when compressed alone.
Its encoded geometry expands to **211,164 binary bytes**, before Three.js object
and typed-array allocation. It already serves the parked car and shared fleet;
these figures are not a newly added download or an incremental bundle-size
claim.

## Failure, selection, and interaction coverage

The request regressions verify the following behavior:

- The lightweight policy exactly matches the 15 embedded seed IDs.
- Every tested road vehicle settles its reference stage before any GLB response,
  with no damaged seed/far model and no detailed part capabilities. Coherent
  exterior visibility is published only after the near result is ready.
- Both unsupported boats finish the chooser's loading state without any GLB
  request.
- A pending or failed optional fleet-preview module keeps the reference without
  blocking explicit full-detail loading. A late module import cannot replace
  completed detail or request an obsolete selected car. See the
  [follow-up review](followup-correctness-review.md) for the module-boundary tests.
- Explicit customization preserves the exterior while full detail loads, then
  enables capabilities for the correct vehicle.
- Full-detail failure preserves the exterior. Returning to the roster clears
  the error surface without requesting another vehicle, retains the exterior's
  turntable readiness, and stops the failed detail-loading message. The same
  stage-readiness condition also retains bounds-aware camera framing.
- A late full response cannot replace a newer selection.
- Fleet loading stays within its existing two-request concurrency limit. A
  queued selection that the user has left is dropped before a slot opens, and
  late near responses cannot replace the active model.
- A failed near asset keeps the reference and does not fall back to a full model.
- A compact 390 × 844 viewport with an incomplete staging asset release keeps
  the reference and avoids a missing optional URL. Explicit Customize still requests
  the full asset.

## Scope and remaining costs

This change removes full-model transfer, decoding, and editable preparation
from ordinary vehicle browsing. `VehiclePreviewModel` remains statically
imported; this audit makes no claim that its JavaScript module evaluation was
removed. Character UI loading is an independent change.

The first explicit full customization can still require a large asset and
significant CPU preparation. The BRZ full model is 18.19 MB, and the AE86 full
model contains 706,225 authored triangles. Keeping the lightweight exterior
visible makes that transition coherent; it does not eliminate the detailed
asset's cost.

No browser transfer timing, Draco decode duration, real device interaction
latency, physical GPU timing, or FPS was measured by this harness. Installed
GLB metadata is used only where present; no geometry counts are invented for
remaining LFS pointers. The reported reduction applies to the tested vehicle
asset byte budget, not to the whole application's payload or all causes of lag.
