# Fleet exterior quality and preparation pilot

## Finding and resulting display rule

The installed BRZ and AE86 **medium and near exteriors are coherent vehicle
previews** at the tested garage camera. Their embedded seeds are not suitable
at this distance: both expose large gaps and chopped body sections. A nonempty
geometry test alone did not catch that quality failure.

The Vehicle chooser therefore displays only an already cached **medium or
near** exterior, then requests the selected vehicle's installed near asset.
Until a coherent exterior is painted, the UI keeps a cached reference image.
Failed or unavailable optional exteriors also keep that reference. The far tier
has not been visually approved and is excluded. Embedded seeds remain unchanged
for their existing traffic and parked-car uses.

Full geometry is still introduced by Customize or vehicle Emotes. That preserves
the detailed interior, editable parts, and original materials where they are
needed. This is a deliberate preview quality tier, not pixel parity with the
full model.

## Actual asset evidence

The audit loaded actual Git LFS assets rather than substituting simple shapes.
Each report records file sizes and SHA-256 digests:

- [BRZ measured tiers](fleet-preview-brz.json).
- [AE86 measured tiers](fleet-preview-ae86.json).
- [Request and failure regression audit](vehicle-browser-audit.md), which covers
  the React selection route separately from this visual pilot.

| Vehicle | Full asset | Medium asset | Near asset | Near vs. full byte reduction |
| --- | ---: | ---: | ---: | ---: |
| BRZ | 18,193,436 B | 143,452 B | 586,208 B | 96.8% |
| AE86 | 2,622,332 B | 193,364 B | 573,172 B | 78.1% |

These percentages compare source file bytes. They are not measured network
latency, interaction latency, or frame-rate gains. The embedded seeds are
already bundled and do not have an independent GLB download in this path.

| Vehicle and tier | Imported meshes | Triangles | Material instances |
| --- | ---: | ---: | ---: |
| BRZ seed | 3 | 1,357 | 3 |
| BRZ medium | 3 | 28,400 | 3 |
| BRZ near | 3 | 111,698 | 3 |
| BRZ full exterior | 259 | 204,815 | 55 |
| AE86 seed | 3 | 3,657 | 3 |
| AE86 medium | 3 | 56,454 | 3 |
| AE86 near | 3 | 193,910 | 3 |
| AE86 full exterior | 37 | 706,225 | 21 |

The full renderer also batches geometry and prepares additional editable
structures. Imported mesh counts must not be presented as live scene draw calls.

## Visual inspection

All eight tier images were inspected at the same 640 × 360 camera and garage
lighting. The two vehicles retained the expected heading, body proportions,
floor placement, and framing when moving between medium, near, and full tiers.
Both near models' source bounds closely matched the corresponding full body.
All measured tiers used the existing preview scale of 1.3186058376193865.

The lower tiers visibly simplify the material response, glass, wheel surfaces,
and lamps. For example, the BRZ near exterior omits the full model's visible
headlamp and interior detail, and the AE86 fleet wheels are lighter than the
full model's wheel materials. These differences are visible preview tradeoffs,
not validated paint-material equivalence. The owned body-color/finish behavior
is reused from the existing parked vehicle.

The BRZ seed shows large missing body patches and severely simplified wheels.
The AE86 seed also shows chopped surfaces and open body gaps. Their failures
caused the chooser to reject seed geometry, even while a near request is pending
or fails. The raw reports retain those measurements to make the decision
reviewable; their seed rows do not represent the final chooser display policy.

Fleet placement measures already baked primitive bounds. The bake preserves
source X/Z orientation and units, applies source world transforms, and subtracts
the floor Y offset; it does not normalize every car to a new heading. The
preview therefore uses the existing outer rotation and shared placement scale.
Its contact-shadow footprint uses exterior bounds, while the full model uses
wheel/support measurements. The shadow footprint is intentionally not identical.

Screenshots were retained locally as `brz-{seed,medium,near,full}.png` and
`ae86-{seed,medium,near,full}.png` in the audit output directory. They are not
committed as new redistributable model imagery. This visual pilot approves only
the inspected BRZ/AE86 exterior tiers; it is not a 15-model visual certification.

## Local preparation diagnostics

The following single observations help locate work removed from the browser
path. They are sequential local development-server samples, not a benchmark
of cold device latency. Their source order, decoder/cache warming, and
one-sample nature prevent general speedup claims.

| Vehicle and tier | Local fetch/decode or seed access | Preparation |
| --- | ---: | ---: |
| BRZ seed | 2.9 ms | 8.9 ms |
| BRZ medium | 159.5 ms | 0.2 ms |
| BRZ near | 325.4 ms | 0.3 ms |
| BRZ full exterior | 3,003.4 ms | 119.3 ms |
| AE86 seed | 32.7 ms | 3.6 ms |
| AE86 medium | 165.2 ms | 0.3 ms |
| AE86 near | 522.3 ms | 0.2 ms |
| AE86 full exterior | 566.5 ms | 75.3 ms |

The full preparation sample includes visual material preparation and exact
preview bounds, but excludes door/steering rigs, dashboard/cockpit work, and
batching. Fleet preparation clones only owned materials, shares cached
geometry/textures, and uses cached primitive bounds. These timings therefore
describe the tested exterior preparation subsets, not the entire full model
mount. The structural change is that browsing no longer invokes the full
editable pipeline at all.

## Reproduction and validation boundary

Materialize the full, medium, and near GLBs for the chosen model, plus
`frontend/public/models/world/garage_special.glb`. The script checks each file's
GLB magic before starting. Provide Playwright and a working Chromium binary in
the environment; they are audit dependencies, not new game dependencies.

```sh
node frontend/scripts/audit-fleet-vehicle-preview.mjs --model brz --output /tmp/fleet-brz.json --images /tmp/fleet-views
node frontend/scripts/audit-fleet-vehicle-preview.mjs --model ae86 --output /tmp/fleet-ae86.json --images /tmp/fleet-views
```

The runner supports `PLAYWRIGHT_MODULE_PATH`, `CHROMIUM_EXECUTABLE_PATH`, and
`CHROMIUM_ARGS_JSON`. It starts Vite and Playwright in the same Node process.
These recorded runs used Node 24.22.3, Chromium 158.0.8127.0 from
`@sparticuz/chromium` 158.0.0, Three.js r181, and ANGLE Vulkan SwiftShader.
The camera has a 42-degree field of view, position `[2.8, 2.5, 5.8]`, and target
`[0, 1.17, 0]`. It uses the authored garage, its fixture lighting, and a captured
environment probe.

Both real-asset runs completed without page or Three/WebGL errors. Each tier
contained real geometry and passed explicit subject/illuminated-pixel guards
after hiding the garage geometry. Those guards prove a visible rendered
subject, not acceptable surface quality; manual inspection rejected the seeds.

The fixture uses `prepareGarageFleetVehicle` and `fleetVehicleLayout` directly.
It does not execute the React chooser, full LiveGarage render loop, final phone
UI, or reflection/bloom cadence. The request regression covers the route; UI
checks cover the cached reference handoff. No physical desktop GPU, phone GPU,
touch input latency, staging network timing, or steady frame rate was measured
by this pilot.

Recorded base HEAD is `d100b14766aba158be28242ca180b72c40b6a677`; the fixture
and helper changes were in the working tree. Relevant SHA-256 hashes at the
time of the recorded visual runs:

| Source | SHA-256 |
| --- | --- |
| `frontend/scripts/audit-fleet-vehicle-preview.mjs` | `29b7418a9334c73d13f275ffec5a1be70f8a786afdf3805199f8855381aa4f57` |
| `frontend/tests/fixtures/fleet-vehicle-preview-audit.html` | `47a398d6a405f647199b888dcdaaa98ca486b5b919a9dcdeaa4e9e50aa840e61` |
| `frontend/src/game/preview/prepareGarageFleetVehicle.ts` | `a9c266d325daa97a355b6356d79c9ff4183d13e8e1782392d45e5372e1fb13e5` |
| `frontend/src/game/preview/fleetVehicleLayout.ts` | `6623b47de768d808f2cf9edc92ac655701813d0a0cc1dcc18d190a8f2e2c952f` |
| `frontend/src/vehicles/fleetAssets.ts` | `53a8597306c4e09aea387266e527c188d7e89a2ab929df8a9f98e3ec16b5d7de` |
| `frontend/src/vehicles/fleetSeeds.json` | `2b517ef74b81af2605d9062fa405747bdf173548c7010d43bb3e7503a1be252e` |
