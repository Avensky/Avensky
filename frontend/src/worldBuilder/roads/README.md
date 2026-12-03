# Measured road pieces

roadCatalog.ts owns approved source revisions/role masks. roadGeometry.ts transforms measured triangles. layoutSnapping.ts prioritizes corners then edges with snap locks. roadPair.ts creates carriageway pairs. RoadInspector.tsx exposes sidewalk/physics options; RoadMeshes.tsx chooses visual LOD.

## How to edit

Change sidewalk variants via visible/collision roles, then verify both GLB faces and exact collision triangles. Paint/drains are decorative. Never replace measured road geometry with its bounds. Rebuild with scripts/build-road-colliders.mjs after source changes; geometry and Rust catalogs must agree.

## Continuous authored roads

`parametricRoad.ts` adds a separate continuous surface for editable generated roads. `roadRibbonFromCurve` accepts an analytic centerline and tangent (the Harbor bridge is a circular arc with a smooth vertical profile); `roadRibbonFromPoints` fits a cubic Hermite centerline with shared tangents between control points. The default sampling target is 1 cm at the center and both edges, with no more than 2 m between stations and a 1° tangent change. Banking rotates the road's cross-section about its tangent. Adaptive sampling has explicit recursion, section and object-size limits; it rejects folded road strips instead of filling them with a rectangle.

The optional version-1 `LayoutObject.roadSurface` stores paired left/right top vertices and deck thickness in normalized object space. Render geometry, plan footprint, 3D driving lanes and Rapier collision all use those saved stations. The front end and `world/road_surface.rs` construct the same indexed top, underside and side faces. Adjacent stations share vertices and adjacent objects share their endpoint cross-sections. There are no overlapping slab tops along a new route. A road can still be selected, colored, moved, resized, copied, deleted, saved and reopened through the normal object flow. The old box/deck layouts and imported measured road modules remain supported without migration.

Both layout validators enforce a separate global **16,384 road-station limit**, including roads with collision disabled. Each station contributes four vertices and fewer than eight triangles, bounding all continuous road geometry below 131,072 triangles and at 65,536 vertices. The current Harbor foundation uses 4,306 stations, leaving about 3.8 times that total capacity. The existing piece, primitive-shape and imported-kit limits are unchanged. Copying or importing more road meshes cannot bypass this budget by counting each mesh as one box. Normal object resizing preserves station count; its existing positive size bounds and the road's nonfolding validation remain mandatory.

New road/tunnel/underpass edits in the route tool request a continuous surface. Their rock cut follows the sampled centerline; only the removed rock envelope is conservatively quantized to keep graded excavation within the existing terrain shape budget. Asphalt and tunnel lining retain their sampled elevations. Canal and trolley behavior remains the existing route format. Existing generator calls must opt in explicitly so shipped legacy maps do not change as a side effect.

Validation: `node --test frontend/tests/parametric-road.test.mjs frontend/tests/excavation.test.mjs` checks the 2 km Harbor curve against independent dense analytic points, mesh support across banked seams, empty bend interiors, transform/export/lane parity and legacy layouts. `cargo test --locked --manifest-path avenlab-server/Cargo.toml world::road_surface::tests` checks native triangle heights/normals and collision at shared stations. These geometry checks are separate from suspension force/steering regressions and from physical-phone performance measurements.
