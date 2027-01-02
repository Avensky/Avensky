# Vehicle customization intake

Each vehicle needs a revision-specific review. Keep the original assembly available and expose only the features supported by that asset. An unsupported option may remain unavailable during staging tests. Required features must be working before alpha approval. Keep licensed files, file hashes tied to private paths and measurement records in the private asset register.

## Register the model

1. Record the stable vehicle ID, source revision, rights, private digest, class, units, orientation and detail levels. Record each capability separately as shipped, visually checked, concept, blocked or inapplicable, with the reason and evidence.
2. For a reviewed road illustration add the career ID to ROAD_STUDIES in wheelStudio.ts. Add other showroom models to specialShowroom in frontend/tests/fixtures/customization-intake.json. Record primary models outside the showroom under otherAssets. Record trial wheel counts under groundTrials or the motion class under otherTrials. Never register unknown assets as compatible.
3. Document protected glass, lenses, rubber and trim. Map paint, pearl, independent zone colors and both sides of wraps. Check UVs or projected masks across seams, moving panels and every detail tier.
4. Map each axle, side, paired tire, hub center, spin axis, steering pivot and mounting offset. Measure rim and tire width independently. Record actual supported ranges separately from illustration percentages. Isolate the fixed caliper from spinning parts.
5. Review the wheel face, lip, hardware, tire and tread separately. Restrict donor approvals to explicit host, axle, rim, tire, dimensions and revision. Test steering lock in each direction, brake clearance, body clearance, contact, compression, droop and loaded turns. Never infer grip from artwork.
6. List approved slots, caps, exclusions and mounts. Verify payload, bed movement, tow clearance and accessories for work vehicles. Keep tracks, rail, motorcycles, aircraft and marine hardware on their own profiles.
7. Verify the original appearance, reset, account switch, reconnect, network views, controls, touch, low-detail fallbacks and garage return. Review preview geometry for duplicated wheels. Recheck after any model revision.

### Required suspension and retention checks

Assign each drivable ground model a factory suspension before admission. Record its stable chassis ID, axle layout, measured hubs, usable droop and bump, static front load share, spring sag, damping, anti-roll and any load helpers. A shared family is acceptable only through an explicit fit for that model. Recheck its own masses, wheel positions and clearance. Changing curb mass must never silently change the axle family. Run the native `vehicle_setup::suspension_audit` tests on catalog and handling changes. Keep unassigned models out of driving.

For adjustable vehicles, save a non-stock setting on one numbered car. Cross several surfaces, reopen the garage, switch copies, reconnect and check both the fitted parts and actual Drive Out request. Include a tire-only edit, a delayed older profile, a factory reset and the next confirmed edit. The last confirmed suspension belongs to that career and copy until changed. A preview, a weather or surface change, temporary tire pressure, heat, load and wheel travel must leave the saved settings intact.

Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml` and, from `frontend`, `node --test tests/garage-panel-*.test.mjs`. Check the installed car in Free Drive separately and record its build and settings before sign-off.

## Verification

Run the frontend typecheck and the vehicle-wheel-studio, garage-vehicle-paint, game-boundary, menu-routing and pose-pack-import tests. Check both orientations, focus return and the main car selection in the shared garage.

The BRZ, Camaro, AE86, Mini, Charger, CX-30, Sierra, Fortuner, Land Cruiser, Supra (modern), Skyline R34, Timecar, Enforcer and Interceptor support cosmetic wheel sets. Preview is temporary. Equip saves a front and rear pair, and Remove restores the earlier rim choice. Full-detail geometry follows the existing hubs. Incomplete assemblies keep the source wheels. Designs are procedural interpretations of the sketches. Widths and treads do not modify collision, handling or grip. Other hosts remain sketch-only. Stripe projections remain temporary.

For a model revision, verify both sides of both axles in the garage and driving. Check steering lock, suspension travel and fender clearance, especially with the widest tire setting. Phone performance and extreme clearance remain open checks.

### Shared alloy material standard

The shared fleet alloy library keeps factory pigment and authored maps while
calibrating solid alloy faces (roughness .32, metalness .78) and dark alloy
(roughness .30, metalness .58) with the same machined highlight shader. The
BRZ pilot and the topology-specific 1998 Supra and Charger use that standard
without replacing their radial details. Registered slots in the modern Supra,
AE86, Camaro, Mini, CX-30, Sierra, Land Cruiser, Fortuner and Skyline R34
require four matching instances per slot; shared pickup paint is restricted
to the spinning geometry. Existing showroom wheel colors on the Sierra and
Land Cruiser are kept consistent on the road. Legacy dark rim tints use the
same dark finish. The explicit wheel-studio cut/satin/chrome/gloss settings
and tires, brake/caliper, caps, mixed atlases, and unregistered private models
are not changed by the registered-slot rule. Existing untextured neutral
bare-rim repairs can use the dark preset without recoloring them.

Run `REQUIRE_GARAGE_GLB=1 node --test tests/factory-alloy-finish.test.mjs
tests/brz-rim-finish.test.mjs tests/supra98-surfaces.test.mjs` against the
current installed road models. Tests cover source isolation, preview and
detached-carrier material ownership, texture identity, shader composition,
partial-assembly rejection, and restoration; these do not render texture
pixels or establish on-device visual quality. Inspect each registered model
in the garage and in daylight/night driving before marking it visually
approved. Private staged trial models with unresolved wheel slots require
their own revision-specific inspection.

### Wheel buffer and visibility checks

Batch fitted wheels only when their measured fit, geometry, opaque materials, layers and shadow settings match. Keep distinct axle finishes and sizes separate. Mirrored or sheared transforms need independent draws. Verify steering, spin, suspension and visibility at each corner, including detached wheels. On a style change or removal, restore the source meshes, dispose each instance buffer and owned wheel set once, and release shared tire maps through their cache. Run `node --test tests/fitted-wheel-instances.test.mjs tests/tire-surface.test.mjs` from `frontend` and compare wheel draw calls with the same camera and material settings.

Use the same cached tread, shoulder and sidewall maps in the garage, on the road and in baked portraits. Check rubber from the side and across the full contact patch, both duals independently, including the inner edge and any spare. Confirm that alloy, calipers and rotor faces stay outside the rubber mask. Keep a donor's original finish when the tire cannot be separated safely and flag it for fit review. Reject shader errors even if a vehicle still renders. Recheck active leases after a quick vehicle switch, a paint change and a remount. Never retire a saved wheel ID merely because its old renderer is gone.

Run `node scripts/benchmark-fitted-wheels.mjs` from frontend. For the baseline use the same script on da08f95 with the same dependencies. It builds all 19 styles with black and white sidewalls. On Node 24.24.0 the combined attribute and index storage for those 38 samples fell from 11,074,560 to 4,715,744 bytes. Median construction and disposal for eight warmed batches went from 105.65 to 64.22 ms in one local comparison. Timings vary by host. The expanded position, normal, UV and group digest matched on both revisions, with 115,360 triangles and 209 groups. This measures geometry buffers and CPU preparation only. It excludes canvas textures, GPU overhead and frame time.

Run `REQUIRE_GARAGE_GLB=1 node --test tests/garage-wheel-axes.test.mjs tests/remote-road-detail.test.mjs` with installed land models and the Camaro near LOD. The eight socket-based rigs use 24 synthetic poses per corner with steering up to 0.58 radians, vertical movement of ±90 mm and a complete roll. The checks cover centering, axis, material restoration and spare isolation. Collision envelopes and real loaded cornering require separate validation.

A remote full rig can display its saved wheel pair. The instanced distance tiers keep their authored wheels. The two-Camaro test checks distinct finishes through the detail handoff. Adjusted cabin mirrors release their secondary view when outside the camera frustum. Run `node --test tests/side-mirrors.test.mjs` to check the view count during a look away and back.

Run `node scripts/audit-wheel-clearance.mjs` with the nine listed models installed. Compare each corner and body material against the factory spinning assembly at rest and ±50 and ±90 mm, with straight and ±0.60 radian front steering (±0.66 for Sierra). The sweep covers matching rim and tire widths in 5% steps, with rear Sierra tires capped at 120%. The modern Supra, R34, Timecar and Interceptor allow 75–100%, the Enforcer 95–120%. Percentages refer to fitted dimensions. The CX-30 rear baseline is narrower to clear droop without invalidating saved sets. The CX-30 liner, Land Cruiser trim and Sierra chassis have instance-local relief. Their 42 configurations also check half-lock and mixed rim and tire width extremes. They must have zero measured intersections, including the stock wheels. Across 89 configurations, the other six models compare with their own stock contacts. The sweep is static. Continuous loaded turns and phone GPU checks remain open.

Compact cockpit side targets drop from 160×120 to 112×84 after 12 consecutive slow frames over 40 ms and recover after 60 below 31 ms. The center view keeps its existing resolution policy. Verify on physical phones and with two connected drivers before final approval.

## Refresh the truck queue

Run once per fleet pass in a private workspace. Retrieve the latest PC props and OneDrive inventory JSONs from the existing bridge. Use the previous vehicle register from the private operations handoff. Save the following outputs outside the game repository.

```sh
umask 077
python3 scripts/assets/vehicle_intake.py --pc-props ../pc-props.json --onedrive ../onedrive.json --previous ../register.json --output ../next.json
python3 scripts/assets/vehicle_surfaces.py ../candidate.glb > ../surfaces.json
node frontend/scripts/garage-parts.mjs ../candidate.glb > ../parts.json
```

On the first scan omit `--previous`. The register includes candidate filenames from known vehicle directories and recognizable vehicle names elsewhere. The scanner reads catalog metadata only. A new or revised record starts at `inspect`. Equal sizes do not establish identity. A missing source stays on file. Recheck the actual SHA-256 before fitting even if the catalog metadata is unchanged.

When the owner sets a build order, record it as a positive integer in `workshop.queueOrder` on each active `fitting` or `normalizing` row. Rank 1 comes first. Unranked builds follow ranked builds in the same tier. Ties use the source and path. A missing or installed model leaves the active queue. A replacement source starts at `inspect` and needs a new decision.

Reconcile each lead with the published revision and the full garage filters in `stagingFleet.ts`. Check source aliases, customization options, family builds and hidden donors. Record exact duplicates as `alias`, props as `excluded`, retired donors as `retired` and released matches as `installed` with their game ID. Distinct cabs, civilian bodies and work equipment can share a family. Confirm texture and joint compatibility before sharing parts. Keep a repairable build in `normalizing` or `fitting` with its next check. Preserve previous decisions on unchanged sources and save the reviewed register for the next pass. A queue entry never registers or purchases a vehicle.

### Inspect before and after repair

Use Python with NumPy and Pillow on the embedded, uncompressed GLB. Compare bytes, triangle count and primitive instances for the donor, close view and driving version. Record decoded texture cost and compare the same camera path and device before making frame-rate claims. Preserve wheel movement, rigid fittings and working cabin controls during simplification.

The surface report samples triangle interiors through the bound texture coordinate set, transform and sampler. Inspect the actual tread, sidewall, rim, dashboard, steering wheel and seats in close views. An atlas with varied pixels can still be wrong for a subpart. Isolate it and recheck. Flag missing UVs, collapsed or tiny footprints, transparent and flat samples. Distinguish authored textures, new replacement maps and intentional solid materials. Check glazing from the driver seat.

Separate lamp lenses from body paint and remove baked beam cards. Check off, running, headlight, brake, reverse and indicator states against the actual lamp geometry at both detail levels. Check clearance through steering, suspension travel and full wheel rotation, including dual rear wheels and stationary calipers. Test attachments against doors, bed, hood and the driver view. Record unsupported states separately. Repeat the checks after every fit revision.

Before release follow the existing private asset and ownership checks. Verify the exact staging revision, garage fit, stock restoration and home departure in the normal San Diego–Baja world. A static sweep or isolated render does not establish driving readiness.

## Vehicle alpha checklist

**Staging is open for testing.** Run the normal checks and stage authorized changes even while quality findings remain open. Keep existing licensing, private storage, safety, entitlement and publication checks. Intake does not grant access, publish a vehicle, change a saved car or authorize a purchase.

**Alpha is a separate decision for each selectable build.** Every refresh starts on hold. A catalog match, a clean import, lights in a screenshot or a passing staging deployment cannot clear that hold. Review stock, every supported option and both close and driving detail. Repeat after changes. Hidden donors supply parts. Review them on their host. Different builds on the same card or with the same model file need distinct evidence.

The [executable criteria](../scripts/assets/vehicle_standards.py) are copied into the private intake output under `quality.criteria`. Review all of the following areas.

| Area | Acceptance work |
| --- | --- |
| Lighting | Inspect actual housings, lenses, reflectors and emitters. Check every position from front, sides and rear at dusk, night and daylight. Isolate off, running, low, high, tail, stop, center stop, reverse, turn, hazard, marker and plate lighting. Test combined states, aim, road spill, reflections and light leaks. For service equipment verify every roof, grille, side and rear bank with siren on and off. |
| Textures and body | Inspect sampled maps, UV coverage, seams, normals, transparency, fenders, trim and glass. Check calibrated color, metal, roughness, normal and scale conventions against the fleet library. Swap compatible material sets across two hosts and restore them without affecting paint masks, lights, another copy or distant views. Adapt incompatible UVs before accepting a swap. |
| Tires and rims | Require actual tread, sidewall, rubber response, separate rim and hub geometry, lugs and appropriate brake assemblies. Check dual wheels, true rotation, steering lock, travel, loaded contact, clearance, independent rim and tire changes, and restoration. |
| Cabin and removable parts | Inspect seats, dashboard, instruments, doors, visibility and moving controls. Remove, replace and refit the steering wheel and seats. Check column, rails, exposed mounts, hands and pose alignment. Lock occupied mounts. Prevent driving with required controls removed. Verify save, reload and stock reset. |
| Identity | Remove or redesign real branding on garage cards, thumbnails, exterior, cabin, hubs, glass, accessories, donor skins and emblems. Normalize player plates with the shared plate formatter and fitted holders, including the eight-character limit, wide mounts, saved registration and lighting. Remove duplicate or baked plates. |
| Passengers | Use the real playable characters, reachable seating and handholds. Test boarding, seated travel, gripping where standing is supported, full occupancy, simultaneous clients, braking, turns, disconnects and exits. Ambulances also require a usable secured cot with loading clearance, patient position, attendant seat, grab rails, storage and real medical props. Catalog hits and preview props remain leads until fitted and tested. |
| Operation | Verify actual workload, moving props, collision and repair, matched performance budgets, acquisition, separate owned copies, staging departure and return, and remote behavior on desktop and a physical phone. Retain class-specific checks for aircraft, watercraft, motorcycles, tracked machines and equipment. |

### Vehicle cards and preview loading

Review each selectable build and the installed finish. Record the following four results separately. Keep screenshots, traces and measurements private. Incomplete art and visual failures stay testable on staging.

1. **Vehicle cards** (`portrait`). Compare the collection, build picker, saved copies, kit cards and initial reference on the smallest phone, landscape and desktop. Face the front toward the viewer and screen-right. Use the shared 512 × 300 orthographic camera at 48° from the nose and 12° above, with at most 88% width and 84% height. Check horizon, scale, padding, shadows and lighting within each class. Correct each source axis in 3D. Never mirror an image or its lettering. Check the bow, cockpit or business end on watercraft, aircraft and equipment. Recheck saved and fallback images after the cache changes. Keep wheels and attachments in frame. Check each atlas cell for stretch, bleed and blur. Match the actual trim and saved finish. Test cold, cached, changed and failed image loads. Require a coherent rendered vehicle in ordinary use. A temporary loading or error treatment must recover. Reserve illustrations for individual parts where they clearly show the difference.
2. **Preview continuity** (`handoff`). Record selection through the first visible exterior and ready detail. Reuse the card as a temporary reference only when necessary. Start at the best usable cached level. A parked or detailed vehicle must never drop back to a picture. Keep a valid view of the selected build until the next level is drawable. Preserve camera, controls, pose, livery, stance, wheel positions and light state. Look for model pops, doubled surfaces, flashes or an old selection after a slow load. Enable only interactions that are ready.
3. **Asset reuse** (`reuse`). Inventory each request, decode, GPU upload and live owner by resource and revision. No per-card viewer or card-triggered model load. Reuse the current view or its thumbnail when the build and style match. Share immutable geometry and maps where compatible, isolate editable state and avoid constructing discarded traffic meshes. Release owned resources without disposing shared ones. List distinct replacement files separately. A cached image cannot supply geometry. A separate detailed GLB generally needs its own decode. Count only proven reuse.
4. **Loading and recovery** (`preview_cost`). Compare cold, warm, fast A → B → A, settle, Inspect, Customize, Back, reopen, disconnect and retry. Test a slow exterior, late detail and a failed thumbnail separately. Check that abandoned queued work is dropped, old completions cannot replace the selection and a warm inspection reuses resident detail. Repeat until memory stabilizes. Record transferred bytes, decode counts, draw calls, peak GPU and heap estimates, frame-time spikes, time to usable exterior and time to interactive detail. Compare like-for-like with the previous release on the same network, hardware and settings. Explain regressions before sign-off.

For new progressive assets, design a stable exterior with named mounts. Add compatible wheel, light, glass, cabin and interaction modules as needed. Swap incompatible panels only when their replacements are ready. A complete model may be the first usable tier. Avoid forcing extra stages just to demonstrate progress.

Run the card sweep separately from the studio audit. Its `strip.vectorIds` identifies visible outline fallbacks on grouped cards. Inspect each family member separately, including variants hidden by grouping. The DOM fixture does not measure 3D performance. Pair it with the real viewer trace, the model loading fixture and owner review. An empty list of fallbacks alone cannot certify image quality.

```sh
(cd frontend && node scripts/audit-vehicle-browse-ui.mjs --cards-only --release ../../published/asset-release.json --portraits ../../portraits --images ../../private/card-audit)
(cd frontend && node --test --test-concurrency=1 tests/vehicle-browser-loading.test.mjs tests/fleet-vehicle-preview.test.mjs)
```

#### Rebuilding and verifying vehicle portraits

Use the same private release and catalog as the intake below. From the frontend directory install Playwright Core locally without changing the lockfile. Set `CHROMIUM` to the browser executable. Use the private, hash-addressed object directory with filenames equal to the SHA-256 digests. Choose a fresh output directory outside the checkout.

```sh
node scripts/build-vehicle-portraits.mjs ../../published/asset-release.json ../../garage.json ../../objects ../../portraits
node --test tests/vehicle-portrait-camera.test.mjs tests/roster-portraits.test.mjs
```

Inspect the private contact sheet against the fitted vehicles before publishing. Check each selectable ID, parent and alternate trim, including new and changed models. A mathematical projection proves the camera’s direction for a declared axis. It cannot tell a bow from a stern. Check asymmetric details and signage by eye. Correct any bad source axis and rebake. Check the BRZ fuel door in factory and custom paint. Invalidate affected saved captures whenever framing changes.

Only upload the verified individual WebPs to the staging object store. Verify each uploaded size and SHA-256, then update the portrait entries in `staging-road-portraits.json`. Keep raw meshes, images and captures private. Repeat the card sweep using the resulting release and compare every cold card with its release path. A successful bake alone cannot approve the visual check.

### Running the decision

Use the checkout for the published revision. Install the frontend dependencies and use Node 24 and Python 3.12. Unpack the matching `staging-published` receipt in a private directory with `published.json`, `bundle.json` and `asset-release.json`. Use fresh bridge inventories. Keep outputs outside the repository and choose a new filename for each run.

```sh
umask 077
node frontend/scripts/vehicle-quality-catalog.mjs --release ../published/asset-release.json --output ../garage.json
python3 scripts/assets/vehicle_intake.py --pc-props ../pc-props.json --onedrive ../onedrive.json --previous ../register.json --catalog ../garage.json --publication ../published --reviews ../reviews --output ../staging-review.json
python3 scripts/assets/vehicle_intake.py --pc-props ../pc-props.json --onedrive ../onedrive.json --previous ../staging-review.json --catalog ../garage.json --publication ../published --reviews ../reviews --target alpha --vehicle review-vito-ambulance --output ../alpha-review.json
```

The source-only refresh above remains available before a model has a garage ID. It cannot establish alpha readiness. The catalog export uses the actual workshop entries, including preview-only cards. Keep the full register for subsequent scans. Repeat `--vehicle` for a group or omit it for the entire visible catalog. Never extrapolate a selected result to the full garage.

For each build, copy the exact `build` object from its `quality.vehicles` entry to a private `reviews/<vehicle-id>/review.json`. Beside that object add `checks`, keyed by every ID under `remaining`. Each check needs its own review. The following illustrates a single entry inside `checks`.

```json
{
  "optics": {
    "result": "pass",
    "reviewer": "reviewer's name",
    "observation": "Each fitted lens was compared with the off state in the garage and on the road.",
    "file": "lighting-report.json",
    "sha256": "replace with the lowercase SHA-256 of the private report"
  }
}
```

Paths are relative to that vehicle's review folder. Include the actual results, captures, tested configurations and device details in the evidence. A reviewer judges the quality and completeness of the work. The command checks build identity, current criteria, source changes, positive review entries and file digests. It cannot judge photorealism from a digest. There is no blanket approval or per-review waiver. Fix a wrong classification in the catalog or profile and add a regression test.

The staging command writes the outstanding checks and returns success for unfinished quality work. An alpha run writes the same report and exits with status 1 if any selected build remains on hold. Invalid inputs are errors in both modes. Only a successful alpha run for the requested builds with no blockers qualifies them for the vehicle quality pass. Preserve the report with the private release evidence. This command does not deploy or alter production.
