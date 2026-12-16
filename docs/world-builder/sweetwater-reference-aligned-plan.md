# Sweetwater reference-aligned geometry (review only)

**HOLD: do not merge or activate prior ramp alignments.** The previous layout was rejected by the project owner. This independent executable candidate replaces the design intent, not the installed runtime module yet.

## Plan
- Local axes: +X inland, +Z south. Common straight I-5 datum; four through lanes per direction. The central flyovers use an eased-curvature quarter turn and its near reflection with small smooth shifts. The upper SR-54 W to I-5 S connector has a longer approach and a different vertical profile. The inside curves are analogous but the south one bows farther inland for the E Street feeder.
- Two 3.65 m lanes per main ramp, 3 m nominal emergency shoulders except at gores; two one-lane feeders join into two full lanes. Lane-center seams are explicit. SR-54's adjacent lane groups join at its receiver.
- Elevations use quintic transition functions; long crossing decks have no supporting mid-river fill. Direct curves have a short rail opening between broad rounded mounds. Earthwork strips use cosine toe-to-crest profiles and reserve the low trail and rail corridors. Render preview masks the rail, channel, bike benches and bridge openings in the terrain raster; native terrain needs the same clipping.
- Review bridge station lengths: approx. 374 m upper, 261 m lower, 28 and 35 m direct rail crossings. Two low 3.7 m bike trails modeled at 1.1 m. Minimum modeled soffit clearance over trails 3.25 m. All dimensions are authored game-scale values, not survey measurements.
- Six node tests cover straight datum, central reflection, curvature and grades, lane joins, travel ribbon crossing separation, bridge segmentation, clearance and rigid world transform. Tiny paved shoulder seams remain near a few joins; validate them in native mesh generation.

## Required before activation
1. Replace rejected old runtime geometry with these sampled centerlines after review. Resolve outer port tie-ins to the existing regional projection without distorting lane widths. Confirm SR-54/I-805 continuation and both E Street exit links (including the downstream shared E Street exit outside this reference crop).
2. Derive world terrain, roadway, rail, riprap, supports, bike paths, navigation, road markings, guardrails and runtime/native colliders from the same fitted plan. No fill across bridges or paths. Budget static shapes.
3. Drive all routes in native staging, verify joins and full-width vehicle/bike clearance, shoreline continuity, and inspect the final game camera. Existing stage remains unchanged until validated.
