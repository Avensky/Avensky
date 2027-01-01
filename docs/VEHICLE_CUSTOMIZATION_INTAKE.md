# Vehicle customization intake

Each vehicle needs a revision-specific review. Keep the original assembly available and expose only the features supported by that asset. An unsupported option must never block the rest of the vehicle. Keep licensed files, file hashes tied to private paths and measurement records in the private asset register.

## Register the model

1. Record the stable vehicle ID, source revision, rights, private digest, class, units, orientation and detail levels. Record each capability separately as shipped, visually checked, concept, blocked or inapplicable, with the reason and evidence.
2. For a reviewed road illustration add the career ID to ROAD_STUDIES in wheelStudio.ts. Add other showroom models to specialShowroom in frontend/tests/fixtures/customization-intake.json. Record primary models outside the showroom under otherAssets. Record trial wheel counts under groundTrials or the motion class under otherTrials. Never register unknown assets as compatible.
3. Document protected glass, lenses, rubber and trim. Map paint, pearl, independent zone colors and both sides of wraps. Check UVs or projected masks across seams, moving panels and every detail tier.
4. Map each axle, side, paired tire, hub center, spin axis, steering pivot and mounting offset. Measure rim and tire width independently. Record actual supported ranges separately from illustration percentages. Isolate the fixed caliper from spinning parts.
5. Review the wheel face, lip, hardware, tire and tread separately. Restrict donor approvals to explicit host, axle, rim, tire, dimensions and revision. Test steering lock in each direction, brake clearance, body clearance, contact, compression, droop and loaded turns. Never infer grip from artwork.
6. List approved slots, caps, exclusions and mounts. Verify payload, bed movement, tow clearance and accessories for work vehicles. Keep tracks, rail, motorcycles, aircraft and marine hardware on their own profiles.
7. Verify the original appearance, reset, account switch, reconnect, network views, controls, touch, low-detail fallbacks and garage return. Review preview geometry for duplicated wheels. Recheck after any model revision.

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
