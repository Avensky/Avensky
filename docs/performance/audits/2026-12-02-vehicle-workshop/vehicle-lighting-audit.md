# Vehicle preview lighting investigation

Baseline repository revision: `1212bc1c1cf588c7563450c7d26ae4777d6f2bcf`.
The accompanying change applies an existing garage shader optimization to
vehicle and platform materials. It does not remove lights, simplify models,
change paint, reduce texture resolution, or remove the rotating platform.

## Confirmed source of unnecessary rendering work

The shared [room preparation](../../../../frontend/src/game/preview/prepareGarageDisplay.ts)
and character preview already use
[`prepareGaragePointLights`](../../../../frontend/src/game/preview/garagePointLights.ts).
With at least eight unshadowed point lights, it checks each light's finite range
before evaluating its material lighting equation. A light outside that range
contributes zero in the standard Three.js lighting path too. Shadowed point
lights retain the existing standard path.

The workshop car, parked main-menu car, and display platform were missing that
hook. Their Standard/Physical materials evaluated the default unrolled material
lighting code for every point light, including the distant fixtures that cannot
illuminate the current pixel. The installed garage GLB produced **48 point lights
and three spot lights** in this audit. The vehicle adds one dashboard point
light.

The change applies the same room-mode hook after the vehicle's existing material
preparation. It composes with the dashboard and parked-car paint hooks. It does
not use the character-only environment brightness multiplier. Materials remain
owned by their preview instance; cached GLB materials, geometry, source textures
and authored lamp positions remain unchanged.

Changed runtime entry points:

- [VehiclePreviewModel](../../../../frontend/src/game/preview/VehiclePreviewModel.tsx)
- [GarageParkedVehicle](../../../../frontend/src/game/preview/GarageParkedVehicle.tsx)
- [VehiclePlatform](../../../../frontend/src/game/preview/GarageEnvironment.tsx)

## Reproducible before/after results

The [browser fixture](../../../../frontend/tests/fixtures/vehicle-lighting-audit.html)
switches only the material light hook between its baseline and bounded variants.
It reads back the render target to force completion. Warmed samples alternate
variant order. All times include readback overhead and use Chromium 158 with
ANGLE/SwiftShader software rendering, Node 24.22.3 and Three r181 at 320×180,
DPR 1. These are **not physical-device FPS or whole-menu timings**.

| Fixture | Baseline median render + readback | Bounded median render + readback | Samples per variant | Pixel difference |
| --- | ---: | ---: | ---: | --- |
| Synthetic Standard/Physical materials, 32 point lights + dashboard | 6.4 ms | 4.5 ms | 12 | Zero in all six comparisons |
| Actual BRZ + authored garage lights and room | 383.6 ms | 325.8 ms | 12 | Zero in all six comparisons |

The actual-asset pilot measured approximately **15.1% lower median isolated
render-plus-readback cost**. This is evidence that avoiding zero-contribution
light calculations is useful on this software renderer. It is not a prediction
of a phone's speedup. Hardware shader compilers, fill rate, screen size, thermal
state, and the rest of the application can change the result.

Raw results:

- [Synthetic material results](vehicle-lighting-synthetic.json)
- [Actual BRZ and garage results](vehicle-lighting-real.json)

The actual BRZ contains 259 imported meshes and 204,815 triangles in the fixture.
The timed scene produces 349 draw calls and 609,727 triangles including the
authored room. This pilot uses static imported geometry; production hinges,
static batching, the character, platform, bloom, and planar reflection are
excluded. It isolates the lighting change rather than reproducing the entire
workshop.

For parity, the fixture hides the room while retaining its lights and
environment. The vehicle occupies 14,091 nontransparent pixels. Dark gloss,
pale satin, and red matte each compare with the dashboard both off and on.
All six comparisons have **zero differing RGBA channels**, with 10,238–13,993
illuminated pixels. The synthetic fixture also verifies composition with the
parked vehicle's paint hook. The runner requires a substantial subject mask,
nonzero illumination, expected draw/triangle counts, and no Three/WebGL shader
errors; matching empty frames cannot satisfy the checks.

The actual BRZ before/after PNGs were visually inspected: the full car is in
frame, its paint and glass remain visible, and the two renders are unchanged.
These local comparison images are not included in the public report.

Both JSON files include a `sequentialFirstDrawMs` field for diagnostics. **Do not
interpret it as a cold-start speedup.** The second draw benefits from shared
texture uploads and warmed room programs. Similarly, the two material-cloning
and bounds measurements execute unchanged code; their different times reflect
warming and are not an optimization result. The measured local asset loading
and decoding time is not a staging-network download measurement.

## Does the rotating surface explain the lag?

The [turntable](../../../../frontend/src/game/preview/PreviewTurntable.tsx)
changes one group angle. It does not regenerate geometry or paint every frame.
Its rotation does keep the moving preview rendering, so it participates in the
continuous scene cost.

The platform itself contains six base-pass draw ranges and 7,008 triangles:
288 for the cylinder, four 1,536-triangle rings, and one instanced draw containing
48 twelve-triangle marker lights. These counts come from the actual Three.js
geometry constructors used by
[GarageEnvironment](../../../../frontend/src/game/preview/GarageEnvironment.tsx).
They are geometry counts, not GPU timing. Surface area, material complexity and
reflections also matter.

Its 72-triangle [reflection overlay](../../../../frontend/src/game/preview/GarageFloorReflection.tsx)
can request a second scene render. The existing capture target is 15 Hz on
compact previews and 24 Hz on desktop, shared with the fitting mirror through
the one-capture-per-moving-frame gate. This extra pass costs more than updating
the spin angle. Desktop bloom adds postprocessing; compact previews already
disable bloom and shadows and cap their scheduling to 30 Hz and DPR 1.

Those facts do not prove that deleting the platform is the right fix. The
measured lighting correction keeps its appearance and also reduces lighting
work in the vehicle's main and reflection passes.

## Do paint edits make the vehicle heavier to load?

In [VehiclePreviewModel](../../../../frontend/src/game/preview/VehiclePreviewModel.tsx),
the GLB request is keyed by the model/showroom URL. Preparing the cloned model
depends on the source scene, model ID and showroom path. Saved paint changes
update the instance's material colors, finish and metallic properties; they
do not append geometry, enlarge the GLB, or change its URL. Repeated editing
therefore does not intrinsically make the vehicle model file grow.

Material changes can require rendering or compiling a changed shader variant.
A custom portrait is a separate rendering/cache workload, covered by the
portrait investigation in this audit. The model-loading, portrait and ongoing
rendering costs should be measured separately.

## Reproduction and validation

Install Node 24 frontend dependencies and provide Playwright plus a Chromium
binary. Set `PLAYWRIGHT_MODULE_PATH` to the Playwright package's `package.json`
and `CHROMIUM_EXECUTABLE_PATH` to the installed browser. The optional
`CHROMIUM_ARGS_JSON` supplies that browser's normal launch arguments.

```sh
node frontend/scripts/audit-vehicle-lighting.mjs \
  --output docs/performance/audits/2026-12-02-vehicle-workshop/vehicle-lighting-synthetic.json

node frontend/scripts/audit-vehicle-lighting.mjs --real-brz \
  --images /tmp/avensky-vehicle-lighting \
  --output docs/performance/audits/2026-12-02-vehicle-workshop/vehicle-lighting-real.json
```

The real mode requires materialized `brz/model.glb` and `garage_special.glb`.
The result records their byte lengths and SHA-256 hashes. No source models or
textures are added to this change.

Focused code checks passed: **11 tests, zero failures**.

```sh
cd frontend
node --test tests/garage-parked-vehicle.test.mjs \
  tests/garage-vehicle-lighting.test.mjs tests/garage-model-suspension.test.mjs \
  tests/garage-lighting.test.mjs tests/garage-selection-lighting.test.mjs
```

These verify actual preview/parked component hook installation, material/source
ownership, composition with paint and dashboard programs, hidden-car reuse,
palette handling and the unchanged reflection gate. They do not replace a
physical phone/controller workshop round trip or a full staging-session trace.
