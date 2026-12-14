# Vehicle opening and selection performance

This follow-up to [the portrait and lighting audit](../2026-12-02-vehicle-workshop/README.md)
targets opening Vehicle from the main garage and changing selected vehicles.
The user reported both operations lagging on desktop and mobile. The baseline
is `d100b14766aba158be28242ca180b72c40b6a677`, after the first fixes merged in
[PR #233](https://github.com/Avensky/Avensky/pull/233).

## What caused avoidable work

The chooser normally requested each selected vehicle's full editable GLB. Its
previous lightweight route depended on an optional generated showroom mapping;
the audited baseline did not supply one. That made ordinary browsing pay for
full asset transfer, decoding, detailed material preparation, bounds, and
interaction rigs. The main garage already had a smaller exterior cache, but
the chooser did not use it.

The workshop also statically imported the Character/Wardrobe editor to obtain
its tab metadata. Opening Vehicle therefore included UI code and styles for an
editor the player had not opened. Splitting the metadata from the editor makes
that import optional without replacing the shared garage canvas.

The earlier audit separately found avoidable live portrait work on paint edits
and excessive per-material lighting work. Editing a vehicle changes appearance
data and materials; it does not rewrite or enlarge the GLB. A rotating platform
does not rebuild its geometry every frame. Rendering the car, room, actor,
lighting, and reflections is a separate continuing cost.

## Implemented loading flow

1. Show the selected vehicle's cached reference image while loading, or reuse a
   coherent medium/near exterior already in the shared fleet cache.
2. Request only that selected vehicle's installed near exterior. Promote it
   after preparation and a painted-frame readiness check. Browsing does not
   add the full model's dashboard, cockpit, or part rigs.
3. Load the full model on explicit Customize or vehicle Emotes entry. Keep the
   current exterior or reference image visible while it is prepared.
4. Retain the detailed object on Back to that vehicle's chooser. Selecting a
   different vehicle cannot be overwritten by an old request completing late.

The supported fleet policy covers 15 models. The two boats without fleet
exteriors stay on reference portraits until full detail is explicitly needed.
A missing or failed optional exterior also stays on its reference; it never
silently escalates into a large full-model request. The checked local staging
release manifest, `9f798b216ff70471fd7b72054d2c271d546a4719da23355bb21c7264d14a3bd5`,
lists all 15 near paths with a combined size of 5,602,340 bytes. This is a
manifest check, not proof of a live storage readback.

Detailed capabilities and visible exterior readiness have separate state.
Lightweight previews cannot expose another car's doors, cockpit, wipers, or
vehicle emotes. The reference image has no misleading 3D zoom controls, and
an empty stage does not spin the driver around an absent vehicle.

Character controls load at their own entry. Pending and failed imports remain
inside a local UI boundary with Back available; Retry creates a fresh lazy
attempt. Profile ownership, saved vehicle appearances, the explicit Set main
hold, and the shared canvas remain unchanged.

The fleet preview module is also optional. Its scoped loading/error boundaries
keep the reference available, and its pending or rejected import cannot block
full Customize. The failure review additionally fixed a failed detailed request
disabling rotation and bounds-aware framing for an exterior that was still
visible. Stage readiness now recognizes that painted exterior separately from
the failed request state.

## Measured asset budget

The reproducible sequence is BRZ → Mini → AE86 → Supra → Sierra → Camaro,
waiting for each selected asset before moving on.

| Measure | Baseline | Updated |
| --- | ---: | ---: |
| Full-model requests while browsing | 6 | 0 |
| Near-exterior requests while browsing | 0 | 6 |
| Vehicle file-byte budget | 64,686,092 B | 2,656,036 B |
| Extra full BRZ request on Customize | 0; already loaded | 1; deferred until needed |
| Extra requests on Back | 0 | 0 |

This is a **95.9% reduction in the tested vehicle file-byte budget**, not a
95.9% latency or FPS improvement. The normal Main → Vehicle path can reuse the
medium exterior Main has already requested; that common request is outside the
cold six-choice comparison. [Full method, source hashes, failures, and inventory](vehicle-browser-audit.md)
accompany the [baseline](vehicle-browser-before.json) and [updated](vehicle-browser-after.json) traces.

## Final emitted JavaScript and CSS

The [final bundle report](vehicle-menu-bundle-final.json) compares the complete
patch against `0e920883adbffb87553ac01c5e2322ae747af810`, which already includes
the intervening voice/localization changes. Both builds use the same installed
dependencies, asset environment, Vite configuration, and staging settings. The
baseline transform restores changed CSS as well as JavaScript, TypeScript, and
JSON. All figures below are sums of separately gzip-compressed emitted files.

| Code budget | Baseline | Updated |
| --- | ---: | ---: |
| Initial static JavaScript | 722,162 B | 722,315 B |
| Static JavaScript through Main | 1,224,889 B | 1,231,219 B |
| Additional Vehicle JavaScript after Main's parked-car path | 71,732 B | 36,467 B |
| Modeled cumulative JavaScript through that Vehicle path | 1,444,266 B | 1,416,231 B |
| Additional workshop CSS after Main | 13,591 B | 7,590 B |

The Vehicle-route union includes its optional fleet preview module and
deduplicates code already used by Main's parked car. Its additional JavaScript
budget falls **49.2%**. This is a modeled import/file union, not a recorded
browser transfer, startup duration, or frame-rate result. Other dynamic
descendants and runtime assets are outside it. The Main static closure grows
by 6,330 gzip bytes, rather than claiming every startup budget decreased.

An intermediate full candidate incorrectly brought the fleet loader and seed
payload into Main's static closure, adding 151,505 gzip bytes there. The audit
caught this before publication. Deferring `FleetVehiclePreview` removed that
large eager dependency while preserving the existing dynamic parked-car path.
Main already used the fleet module dynamically; the rejected static-closure
growth alone was not proof of an equal increase in actual session downloads.

Both final Vite compilations succeeded. The broader bundle script still exits
1 after writing its report because the same pre-existing road collider chunk
appears in Main on both sides. This separate startup gate is documented below;
it is not presented as a passing audit gate. The historical early UI-only
snapshot is retained for provenance and superseded by this final comparison.

## Quality decision

The first implementation displayed embedded fleet seeds while waiting for near
art. Actual BRZ/AE86 renders exposed missing and chopped body surfaces at the
showroom camera. Those seeds were rejected before publication. The final
chooser accepts medium/near art only; far art is also excluded because this
pilot did not visually approve it.

Actual BRZ and AE86 medium/near models preserve their inspected silhouette,
orientation, and framing, with deliberately simpler lamps, interiors, wheels,
glass, and material response. Full detail remains available in Customize.
The [quality report](fleet-preview-quality-audit.md) records all tiers, including
the rejected seeds, exact asset hashes, local preparation diagnostics, and
limits. This is a two-model visual pilot, not certification of every roster
asset or pixel parity with the full model.

## Validation and remaining limits

The final focused 19-file regression command passed **71/71 tests**, with zero
failures or skips. The supported staging production build passed, including its
TypeScript build check. The UI browser audit passed **21 views**. See the
[executed-command receipt](validation.json), [UI evidence and reproduction](vehicle-reference-ui-audit.md),
and [independent review](independent-review.md). Both final bundle compilations
completed; the separate inherited collider gate remains an explicit failure,
as described above. Exact-commit CI and staging publisher evidence are recorded
with the publication PR rather than inferred from a local build.

One earlier aggregate run reported a station-navigation test-worker failure
without an assertion result. Its isolated two-case run passed, with a background
Vite dependency scan racing server closure. The SSR-only controller fixture now
disables that unrelated scan; its assertions are unchanged, and the final
71-test aggregate passes. The earlier 69-test aggregate and affected 21-test
module-boundary run also passed, but are not added to the final test count.

The broader historical `character-page.test.mjs` file is not wholly green.
Separate baseline checks reproduce three older failures: a primary-focus
assertion and two retired Details-view assumptions. Its older monolithic
Heroes case also assumes a zoom control before any model is ready; the new
focused UI test explicitly covers the intended readiness transition. Attempts
to complete the old baseline case ended with worker failures, so that whole
case is not claimed as passing. The current growth-station and spatial station
round trips, emote batch test, and equipped-outfit return test passed separately.

The request fixtures use production routing, readiness stores, full-model
preparation, and controlled GLTF responses. They verify request order and
failure behavior, not network timing or GPU speed. Separate real-asset renders
use Chromium with SwiftShader. Reference UI checks use browser viewport
emulation; physical desktop and phone performance still requires device testing.

The first full customization still incurs its original asset and preparation
cost. `VehiclePreviewModel` remains a static JavaScript import; this change
defers its runtime model work, not all module evaluation. The room, driver,
reflections, and other continuing rendering costs remain. The startup bundle
audit also identifies an existing world-collider chunk in Main's static
closure; that broader startup issue is outside this Vehicle patch.

## Continued audits

The [follow-up correctness review](followup-correctness-review.md) records the
reproduced failure-to-Back defect and the optional-module pending/failure tests.
The [rendering and lifetime audit](render-lifetime-followup.md) and
[portrait/texture/cache audit](portrait-texture-cache-followup.md) distinguish
source findings and calculated budgets from measured runtime behavior.

The next useful measurements are first-Customize network/decode/preparation/
first-frame timing, latest-choice delay behind already-active exterior loads,
resource residency after repeated roster sweeps, and actual renderer/reflection
cadence. The compact frame clock is not a hard 30 FPS cap. Completed model caches
have no menu residency budget, but this inspection did not establish a leak.
The explicit portrait baker also merits an exclusive ImageBitmap lifetime test.

The existing Main collider import is now traced to Tactical/Cockpit map paths:
both statically reach Minimap, driving lanes, and road collider data. The same
chunk is 384,030 raw / 71,019 gzip bytes in both builds. Main garage collision
uses separate finite footprints. A later world-overlay boundary can preserve
those garage checks and the always-mounted Tactical lifecycle; the
[source trace](main-collider-source-audit.json) records this separation.

No private model binaries or newly rendered model screenshots are included in
the change. Visual and runtime results remain scoped to the fixtures and devices
actually recorded.
