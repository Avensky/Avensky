# Lake Aster and park ponds

Choose **Free Drive → Lake Aster**, then open **GPS → Places** and select **Lake Aster Overlook** in the Parks category. Follow the lakeshore to the marked gravel pull-off. A path behind the parking bay leads to the duck pond. Cross the stone footbridge and look back across the lake toward the far ridges.

In **World Editor → Generate → Park Ponds**, choose **Duck Pond** for an 18 m garden with a 9 m bridge or **Park Pond** for a 40 m garden with a 17 m bridge. These dimensions describe the garden footprint and the bridge span. Both include a shaped basin, water, two walkable banks and a dry access road. Choose **Add to this map**, preview the placement, then confirm. One undo removes the addition. **Create separate … project** opens the chosen pond as its own editable world.

In **World Editor → Generate → Lake Aster**, choose a seed, hill height and pine density. The plan shows the actual alignment. Gold marks the covered pass, green marks the start and blue marks the turnoff to the overlook. Choose **Add to this map** to extend a draft, or **Create Lake Aster** to open a separate project. The installed Free Drive world uses seed 17 with high peaks and dense forest.

## From one route to an editable world

1. Sample a closed, graded centerline. Reuse the two-way excavation slabs, surface overlap, lane recovery and independent lake-side rail modules. The seed fixes the route. Separate random streams keep edits to planting density from moving the pavement.
2. Offset sections along near-road normals, then extend them radially out to the ridges and down through the waterline. The sectors share seam vertices. A cut in the outer bank makes room for the pond garden. Grass and rock colors follow slope. The normalized grid owns rendering and Rapier triangles, including the same diagonal per quad. A flat support floor would seal the lake, so this finite map disables it.
3. Fill the closed bank with short horizontal runs and matching seabed tiles. The lake and ponds use the inland water surface with a fixed contact height and fine ripples. The visible shore is the intersection with the sloped bank. The rectangular regions extend a few metres under land. The existing canal tool still handles separately authored channels.
4. Sweep an open-bottom arch through the ridge. Two annular end faces join the lining to its outer shell, leaving both mouths open. The deck is continuous through the pass. Thin roof pieces between the lining and the ridge let shared weather, pavement and audio checks recognize the tunnel. Inspect the lining from both approaches and above in collision view.
5. Scatter non-solid pines and outcrops on triangles outside the shoulders. Repeated trees share instanced batches. The lake uses the tree catalog and the renderer can fall back to procedural crowns while assets load.
6. Save the realized objects in named geographic groups. The project template records seed and options. Detailed manual changes persist independently. A later transform of one object does not regrade its neighbors. Regenerate in a new project to preserve a hand-edited version.

## Acceptance and next steps

| Stage | Verification before proceeding |
| --- | --- |
| Installed lake and editor recipes | Run the Lake Aster tests, typecheck and native grid test below. Both directed laps must close. Export and reopen a project. A live editor save must fit the 1 MiB request limit and 2,048 pieces. Check both tunnel approaches with an FR-S, inspect shore edges at grazing angles and drive every grade in both directions. |
| Reusable landscape tools | Expose control points, terrain cross sections and open river splines. Resolve cut, elevated crossing or bore by height. Pin hand edits and regenerate only intersecting sectors. Show affected roads, water, plots, collision and navigation before one undoable apply. Keep existing box excavation separate until triangle cuts pass the same clearance tests. |
| Playable circuit | Derive start grid, recovery poses, gates and directed race paths from the same revision. Validate full vehicle clearance in Rapier, lane closures, wrong-way recovery and two-player entry before registering any race. |
| City districts | Attach side streets at valid junctions, keep bridges and tunnels at separate levels, reserve pedestrian and quest access, and use existing frontage placement only on supported dry parcels. Reject unreachable lots and preserve protected buildings. |
| Whole-map generation | Select lake, river, ridge and city anchors from a versioned regional seed. Generate and score several connected road networks. Reject flooded roads, tight bends, disconnected lanes and unsupported spawns. Publish geometry, collision, water regions, navigation, map and objectives as one checked revision. Keep a rollback revision. |

Before increasing density, compare sparse and dense seed 17 from the same shoreline, entry portal and overhead views. Capture phone portrait and landscape editor response, desktop and phone frame times, draw counts, memory, save latency and server tick times. Check moving and resizing a sector, reopening both projects and losing a rail. Triangle surfaces currently do not participate in the box-only lane obstruction analysis, so moved terrain needs a physical clearance check. Record physical-device frame times separately from local multiplayer checks.

```sh
node --test frontend/tests/lake-aster.test.mjs frontend/tests/harbor-loop.test.mjs frontend/tests/excavation.test.mjs
npm --prefix frontend run typecheck
cargo test --locked --manifest-path avenlab-server/Cargo.toml terrain_grid_matches_rendered_grade
```

## Reference shots for the next art pass

Use three fixed views for seed 17. At bridge height, check the stone feet, wet edge, shallow bed and path junctions. At driver height, follow the outside bend toward the pull-off and check the lane paint, shoulder, guardrail posts and gaps in the trees. From the parked car, check the outline of the foothills against the far ridge. Use the same route in motion to spot vegetation popping and abrupt changes in shadows or water. Record the phone model, render resolution and frame times with each comparison.
