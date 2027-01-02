# Street furniture

Use the same 1:1 world and approved models for streets, previews and distance views. Keep commercial meshes and textures in private storage.

## Imperial Beach intake

| Prop | Candidate | Placement review |
| --- | --- | --- |
| Newspaper vending box | Existing Harbor Street Props NewsBox, 0.438 × 1.020 × 0.359 m | Near storefronts or pedestrian destinations. Face the access door toward the walk. |
| Public mail collection box | Freestanding Mailbox in the exterior collection, about 1.42 m tall | Check the collection opening, access side and pickup space. Keep the post-mounted residential variant separate. |
| Electrical cabinet | Exterior collection Powerbox, about 1.15 m tall | Use a level utility pad with door clearance. Review the larger 2.19 m unit separately. |

These are source candidates. Confirm the staged model, orientation, units, base pivot, materials and texture quality before placement. Keep location estimates distinct from surveyed sites. Use the sidewalk and terrain mesh to check the entire footprint on slopes. Keep curb ramps, driveways, crossings, bike lanes, sightlines, passenger doors and boarding areas clear.

## Checks before accepting a placement

1. Share one model load and reuse geometry and materials. Group compatible instances per cell and LOD. Give each placement a stable ID and one owner at a cell boundary. A repeated prop should increase instance count without adding a draw call per copy.
2. Derive the visual transform and native collision shape from the same placement. Use a cylinder for a pole, a fitted box for a cabinet and a small compound shape for open furniture. Match the actual solid parts and preserve walkable gaps. Keep interaction sensors separate.
3. Test a vehicle and a walking character at the front, side and clear path. Check that a player can reach doors, controls and seats. Verify contact at the base on a slope and check that nearby pavement stays drivable.
4. Cross a streaming boundary in both directions, change camera distance and return after unloading. Check for duplicate models, lingering colliders, lost contact or invisible obstacles. A missing approved model needs a matching placement fix before release.
5. Record the model version, placements, instance and draw counts, collision results and staging revision. Check the rendered street in daylight and at night.

## Silver Strand and Coronado

The Point Loma room announces `strand_furniture: 1` only after installing solid hardware. The camera reads the inventory for that installation. Earlier rooms retain their previous renderer. The bus stop and seven roadside lamps stay under the single owner in `rainbowFixtures.json`.

Run `node frontend/build-strand-furniture.mjs /path/to/normal/collision.bin` against the pinned regional pack to check the committed placements. Use `--write` to regenerate after an approved road or hardware change. Then run the same command with `--verify-seams` in place of `--write`. It shifts the grid by 80 m, reverses the neighbouring pages and checks that every placement stays identical, including roots in cells without tile origins. The builder reads neighbouring road cuts for grade and clearance, keeps one foot per half-open 160 m cell assignment, and omits unsupported surfaces. These positions are fitted to the game roads. They are estimates of real street furniture locations. Keep the input pack private.

Run `node --test frontend/tests/unified-strand-furniture.test.mjs` for duplicate and missing sectors, direction reversal, signal phases and GPU disposal. Run `cargo test --locked --manifest-path avenlab-server/Cargo.toml regional_strand_furniture` for native vehicle and pedestrian shape probes. Check the signed room separately for daylight, night, crossing and boarding clearance.
