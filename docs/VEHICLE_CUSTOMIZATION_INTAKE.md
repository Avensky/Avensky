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

The BRZ, Camaro, AE86, Mini, Charger, CX-30, Sierra, Fortuner and Land Cruiser support cosmetic wheel sets. Preview is temporary. Equip saves a front and rear pair, and Remove restores the earlier rim choice. Full-detail geometry follows the existing hubs. Incomplete assemblies keep the source wheels. Designs are procedural interpretations of the sketches. Widths and treads do not modify collision, handling or grip. Other hosts remain sketch-only. Stripe projections remain temporary.

For a model revision, verify both sides of both axles in the garage and driving. Check steering lock, suspension travel and fender clearance, especially with the widest tire setting. Phone performance and extreme clearance remain open checks.

### Wheel buffer and visibility checks

Run `node scripts/benchmark-fitted-wheels.mjs` from frontend. For the baseline use the same script on da08f95 with the same dependencies. It builds all 19 styles with black and white sidewalls. On Node 24.24.0 the combined attribute and index storage for those 38 samples fell from 11,074,560 to 4,715,744 bytes. Median construction and disposal for eight warmed batches went from 105.65 to 64.22 ms in one local comparison. Timings vary by host. The expanded position, normal, UV and group digest matched on both revisions, with 115,360 triangles and 209 groups. This measures geometry buffers and CPU preparation only. It excludes canvas textures, GPU overhead and frame time.

Run `REQUIRE_GARAGE_GLB=1 node --test tests/garage-wheel-axes.test.mjs tests/remote-road-detail.test.mjs` with installed land models and the Camaro near LOD. The four newly fitted rigs use 24 synthetic poses per corner with steering up to 0.58 radians, vertical movement of ±90 mm and a complete roll. The checks cover centering, axis, material restoration and spare isolation. Collision envelopes and real loaded cornering require separate validation.

A remote full rig can display its saved wheel pair. The instanced distance tiers keep their authored wheels. The two-Camaro test checks distinct finishes through the detail handoff. Adjusted cabin mirrors release their secondary view when outside the camera frustum. Run `node --test tests/side-mirrors.test.mjs` to check the view count during a look away and back.

Run `node scripts/audit-wheel-clearance.mjs` from frontend with the installed SUV and pickup models. The sweep compares intersected body material names per corner against the factory tire at the authored height and ±50 mm, with straight and ±0.60 radian front steering (±0.66 for Sierra). At 125% the Sierra rear tires introduced intersections with the plastic trim. The allowed rear tire maximum is 120%, including linked edits. Rim width and front tire width retain 125%. At the sampled widths the revised sets introduced no new corner/material pairs. The stock CX-30 rear, Land Cruiser trim and Sierra front chassis already intersect in some poses. This comparison does not rule out deeper contact or cover every suspension, steering or tire combination.
