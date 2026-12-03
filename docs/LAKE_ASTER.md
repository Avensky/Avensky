# Lake Aster and the landscape pipeline

Open a draft in **World Editor → Landscape → Lake Aster**. Choose a seed, hill height and pine density. The plan uses the actual alignment. Gold marks the covered pass and green marks the start. **Create Lake Aster** saves the current draft and opens a new local project backed by Coastal District. Return via Tools → World Projects. Reusing a seed creates an independent project. Try **17**, then compare **42**. Use **Tools → Collision View**, **Export World**, or the existing **Test & Save** workflow.

This is a circuit template for authoring. Harbor, installed race lists, quests, vehicle handling and weather remain unchanged. A local circuit does not grant race rewards or start a public session.

## From one route to an editable world

1. Sample a closed, graded centerline. Reuse the two-way excavation slabs, surface overlap, lane recovery and independent lake-side rail modules. The seed fixes the route. Separate random streams keep edits to planting density from moving the pavement.
2. Offset sections along near-road normals, then extend them radially out to the ridges and down through the waterline. Six contiguous sectors share seam vertices. Grass and rock colors follow slope. The normalized grid owns rendering and Rapier triangles, including the same diagonal per quad. A flat support floor would seal the lake, so this finite map disables it.
3. Fill the closed bank with short horizontal runs and matching seabed tiles. Each run uses existing coastal water, wave and contact conventions. The visible shore is the intersection with the sloped bank. The rectangular regions extend a few metres under land. The existing canal tool still handles separately authored channels.
4. Sweep an open-bottom arch through the ridge. Two annular end faces join the lining to its outer shell, leaving both mouths open. The deck is continuous through the pass. Thin roof pieces between the lining and the ridge let shared weather, pavement and audio checks recognize the tunnel. Inspect the lining from both approaches and above in collision view.
5. Scatter non-solid pines and outcrops on triangles outside the shoulders. Each family uses one instanced batch. The first pass uses procedural geometry. Keep the five source pine FBXs private. Register rights-cleared runtime derivatives and measure them against these silhouettes before buying more art.
6. Save the realized objects in four geographic groups. The project template records seed and options. Detailed manual changes persist independently. A later transform of one object does not regrade its neighbors. Regenerate in a new project to preserve a hand-edited version.

## Acceptance and next steps

| Stage | Verification before proceeding |
| --- | --- |
| Current authoring pilot | Run the Lake Aster tests, typecheck and native grid test below. Both directed laps must close. Export and reopen a project. A live draft must fit 2 MiB and 2,048 pieces. Check both tunnel approaches with an FR-S, inspect shore gaps at wave peaks and drive every grade in both directions. |
| Reusable landscape tools | Expose control points, terrain cross sections and open river splines. Resolve cut, elevated crossing or bore by height. Pin hand edits and regenerate only intersecting sectors. Show affected roads, water, plots, collision and navigation before one undoable apply. Keep existing box excavation separate until triangle cuts pass the same clearance tests. |
| Playable circuit | Derive start grid, recovery poses, gates and directed race paths from the same revision. Validate full vehicle clearance in Rapier, lane closures, wrong-way recovery and two-player entry before registering any race. |
| City districts | Attach side streets at valid junctions, keep bridges and tunnels at separate levels, reserve pedestrian and quest access, and use existing frontage placement only on supported dry parcels. Reject unreachable lots and preserve protected buildings. |
| Whole-map generation | Select lake, river, ridge and city anchors from a versioned regional seed. Generate and score several connected road networks. Reject flooded roads, tight bends, disconnected lanes and unsupported spawns. Publish geometry, collision, water regions, navigation, map and objectives as one checked revision. Keep a rollback revision. |

Before increasing density, compare sparse and dense seed 17 from the same shoreline, entry portal and overhead views. Capture phone portrait and landscape editor response, desktop and phone frame times, draw counts, memory, save latency and server tick times. Check moving and resizing a sector, reopening both projects and losing a rail. Triangle surfaces currently do not participate in the box-only lane obstruction analysis, so moved terrain needs a physical clearance check. Physical device, multiplayer and visual sign-off remain open.

```sh
node --test frontend/tests/lake-aster.test.mjs frontend/tests/harbor-loop.test.mjs frontend/tests/excavation.test.mjs
npm --prefix frontend run typecheck
cargo test --locked --manifest-path avenlab-server/Cargo.toml terrain_grid_matches_rendered_grade
```
