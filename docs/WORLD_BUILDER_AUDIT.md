# World Builder review — landscape placement and road rails

## What was blocking the edit

| Finding | Change | Check |
| --- | --- | --- |
| Lake Aster always created another project. River Valley could only revise its own recipe. | Both generators offer **Add to this map** with a directional preview and explicit confirmation. Keep the standalone project options. | Open Harbor Loop, review on each side, cancel, add, undo, redo, save and reopen the same project. |
| A district could be hard to find among hundreds of pieces. | Enter the inserted district and retain separate blocks for the road, terrain, planting and structures. | Use the breadcrumbs to move between the new area and the existing workshop. |
| A layout exported by the editor could exceed the picker's 2 MiB cutoff. | Match the layout reader's 8 MiB file limit. Report live test constraints separately. | Round-trip the combined layout through the JSON reader. |
| The road rail category was absent from Routes. | **Routes → Road Rails** offers nine placements, a local installer and removal. | Check a straight, bend and terminal on level and sloped ground. Compare collision view before and after installation. |
| Small diagrams and outer frames competed with the names. | Themed headings and names, illustrated scenery, a larger leading sample on desktop and mesh-based installed rail portraits. | Check both phone orientations, keyboard focus and controller Back. |

## Using the private kit

Select the original road-fence-kit.zip in **Install Road Fence Kit** once per browser and site. The importer streams the OBJ and the nested PBR archive, uses the eleven base colors and fits nine assemblies with eighteen supports. The two corner caps share the available rounded attachment color. It caches the OBJ and one 1536 × 1536 atlas locally. No commercial files belong in this repository, exported maps or multiplayer messages. The low detail option and devices without the pack use portable shapes. Collision view always uses the authored shapes. The installed render groups matching pieces into instanced batches and keeps existing panel IDs for selection.

## Limits and follow-up

- Placement uses the bounds of authored objects, planned areas and spawns. Ambient Harbor ocean tiles are excluded. Preview the site carefully on overlay maps, where underlying reference geometry is outside the authored selection.
- The added district starts alongside existing land with 12 m clearance. Add a connector or bridge where needed. Inserting a district does not connect its lanes to the old roads or replace existing spawns.
- Added river blocks are ordinary editable objects. The native river project's bend controls still belong to that original river. A repeating replacement layout becomes finite on confirmation.
- The preview reports omitted incoming trees and rocks when capacity is tight. It never removes existing scenery. Local draft limits and live server limits differ. Live estimates use compact JSON and 2,048 objects. Admission still depends on server checks.
- Installed straight assemblies have 1,760 triangles per panel. Instancing reduces draw submissions but leaves the triangle cost. Measure frame time and memory on physical phones before making this an automatic download. The installer does not distribute the kit to other players.

## Reproducible checks

From the frontend directory run `node --test --test-concurrency=1 tests/world-fence-placement.test.mjs tests/world-workspace.test.mjs tests/lake-aster.test.mjs tests/river-valley.test.mjs` and `npm run typecheck`. Public tests use generated triangles and synthetic ZIPs. Private archive import, visual fit, browser persistence and real-device performance require a separate check with the owner's archive.
