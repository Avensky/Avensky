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

This first pass has a local wheel sketch, temporary body projections and rim colors on complete material maps. Verify stripe orientation and seams for every body, check that moving panels and glass stay clean and compare reset with a fresh load. Only the base paint presets use the existing save path. No replacement geometry, private graphics, physical tuning or wheel saves are installed here.
