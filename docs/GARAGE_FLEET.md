# Garage fleet trials

In **Garage → Vehicle**, choose **Road → Toyota Tacoma · Baja** for No. 27. **Customize** opens the available paint and tint controls. **Favorite** saves a shortcut on this device and keeps the main vehicle unchanged. **Drive Out** starts from home. On a standalone review page, select **Open in Garage**, sign in if needed and open **Vehicle** to resume the selection. Review paint stays separate from the signed-in finish.

On private staging, open **Garage → Vehicle → Utility**. Choose an eligible work vehicle and select **Drive Out** for [bus and truck practice](STAGING_OPEN_WORLD.md#palm-avenue-bus-and-truck-practice). **Work pickups** includes the Single Cab, Baja Sprint and Strand Rescue 08. These three require the installed main world. Other trials with a marina launch show **Drive at marina**. Sierra retains its garage and career options under **Road**. **Air** offers both AH-64 variants, the Hornet Quadcopter and the Granad BA1000T. Select an aircraft and use **Fly at marina**. The trial keeps the player’s saved main vehicle.

On a work pickup, open **Customize → Body paint** to change its finish or window tint. Each pickup remembers its own color on this device for the signed-in profile. **Restore factory** returns to the original paint. The Strand Rescue lettering and equipment keep their own colors. Other drivers see the factory finish.

Alternatively, use **Social → Worlds → Harbor Flight & Marina → Enter Marina**. **Pause → Fleet** switches among six work trucks, two drones, two helicopters, three planes, and nine boats and ships. The server checks the requested road spawn, helipad, runway or berth. One player can use the saved test world at a time.

Choose **Boats and ships → Harbor RIB** to take the 8.05 m rigid inflatable boat out from its berth. Its inflatable hull, floor, and outboard come from one of the tenders aboard the Arleigh Burke. World Builder also offers the tender on its own for dockside placement.

## Flying a drone

| Input | Forward | Turn | Lift | Descend |
| --- | --- | --- | --- | --- |
| Default keyboard | W | A / D | B | Space |
| Controller | RT / R2 | Left stick | B / Circle | LT / L2 |
| Touch | Throttle | Steering control | Lift | Descend |

Lift off the pad before moving forward. Release the controls to slow into a level hover. Each drone’s flight model applies rotor thrust along its tilted body and uses the same server collision world as the helipad. Half a second without fresh pilot input releases held flight commands. Fresh input restores control.

The server replays cover takeoff, a turning flight, neutral hover, recovery and landing. A local WebSocket test also exercised input loss and reacquisition. Physical phone, physical controller and shared-client flight checks remain open.

## Road collision milestone

Six chassis profiles have breakaway panels. The AE86, BRZ / FR-S, GT86, Camaro and GR Supra use the regular roster. The 1998 Supra uses the staging fleet’s Cars group and keeps its trial handling. Each has a fitted lower body and cabin on a single rigid body. The floor runs between the axles and slopes up to the overhangs. The suspension and mass properties retain their driving setup. Outboard mirror sweeps can register a post without lifting the car. Doors, hood and bumper covers use the actual body contacts. Light hits flex, heavier hits loosen and hard strikes or repeated separate hits can remove the part. An attached mirror goes with its door.

### Roadside recovery

In free roam, wait for an overturned four-wheel car to stop, then select **Call tow**. This also opens a request for a nearby player. Before a crew takes the call, a stopped driver within 7 m or a bystander on foot within 3.5 m can choose **Right vehicle**. Leave room for the upright car. The server checks the ticket, visibility, support under each wheel, headroom and nearby people. The driver can cancel an open call.

The tow tries to set the car upright on the same road. If the space is unsafe it uses the existing safe spawn fallback. Righting preserves fuel, lost health, condition and broken panels. The free reset remains a separate action.

Roof and side recovery and temporary engine repairs cover the wheeled road fleet, including trial vehicles. Release a held forklift pallet before calling for help. A trailer or a vehicle carried on a flatbed also blocks righting. Tracked vehicles, boats and aircraft retain their separate handling.

At 12% engine condition or below, stop upright with fuel and at least three tires on the ground. Release throttle and boost and hold the handbrake continuously for four seconds. The engine returns to 20% condition. Start it if needed. Drive to a repair shop or service center at about 18 mph under power. Coasting downhill can exceed that speed. Boost stays off. The patch is available once per service cycle and grants no combat health, fuel or panels. Use recovery if the engine fails again.

Stay stopped in a working repair bay. Normal power returns at 75% engine condition and missing panels return at full vehicle health. An ordinary fuel station cannot do either. Full recovery and home service also reset damage.

### Fit evidence

The check samples both sides and the upper outline at 39 longitudinal sections of the aligned full model. It excludes the underside and outermost tips, which have separate checks. Values are mean absolute errors in millimeters. A convex side can still span a narrow door recess, by as much as 78 mm on the BRZ. Its lower nose lip extends 84 mm past the solid.

| Car | Previous box | Fitted body and cabin |
| --- | ---: | ---: |
| AE86 | 103 | 9 |
| BRZ | 130 | 26 |
| GT86 | 148 | 27 |
| Camaro | 176 | 18 |
| 1998 Supra | 79 | 5 |
| GR Supra | 137 | 23 |

The GR’s narrow waist can sit 81 mm inside the convex shell. The A80’s largest measured side excess is 14 mm. The two models have different wheel planes, chassis origins and mirror heights. The GR has a separate 80 mm vertical offset between its chassis and collider.

### Underbody fit

The second check compares the bottom face against the fixed floor of six fitted profiles at 1,023 points. It samples the central metre across the middle two thirds of each wheelbase, excluding wheels and exhaust. Values are in millimetres at stock ride height.

| Car | Old clearance | New clearance | Mean absolute floor error before | After |
| --- | ---: | ---: | ---: | ---: |
| AE86 | 505 | 160 | 343 | 8 |
| BRZ / FR-S | 545 | 120 | 408 | 21 |
| GT86 | 535 | 130 | 388 | 21 |
| Camaro | 505 | 200 | 303 | 8 |
| GR Supra | 480 | 115 | 365 | 9 |
| 1998 Supra | 63 | 63 | 50 | 50 |

At the measured points the largest exposed gap is 18 mm. The simple solid bridges the AE86 tunnel by up to 118 mm and the existing A80 floor already covers its underside. On extreme lowered setups the added depth is limited to leave 50 mm of static clearance. Four added vertices on the original lower convex shape keep one rigid body and two convex children.

The GT86 shares the BRZ model. Its wheel centers put the body 20 mm higher relative to the physics origin. Its own profile uses a 405 mm drop and the GT86 axle positions. The largest sampled floor gap is 16 mm.

The Mini, Charger, Skyline, Timecar, CX-30, Fortuner, Land Cruiser, Sierra, Enforcer and Interceptor retain their stock boxes. All 1,716 additional samples are covered. Some raised floor recesses leave substantial overlap, up to 395 mm on the Timecar. Full exterior fits for these ten are still open.

For the other 12 staging vehicles, including the GT-R patrol car, buses, trucks and construction equipment, coverage is checked against the trial catalog. Those private underbodies still need visual verification. The server casts 187 rays per vehicle ID across the floor between the axles, checks the parking envelope and keeps the forklift tines clear.

### Rollover physics

Upright tire forces continue to own grip. The chassis of an untracked wheeled ground vehicle gets sliding friction only when its side or roof rests on a supporting surface. The solver uses 45% of the surface coefficient, capped at 0.60. Normal pavement gives 0.54. Movable cargo, other vehicles and vertical walls do not receive the extra grip. On flat slab interiors the solver uses the exact road face normal to prevent oblique impulses on flat floor contact.

If a collision bottoms out the suspension, the game checks four floor points against a common supporting plane before lifting the vehicle. A box uses the axle positions and track widths so a long overhang cannot lift the vehicle over a step. A step under one axle stays with the contact solver. Hard descents retain the existing landing correction.

A hard landing uses the existing impact cooldown. Scraping above 1 m/s adds wear based on slip speed, supported weight and friction. The server batches wear into roughly one percent of vehicle health and condition per event. Rest and airtime cause no scraping. The flat test starts upside down at 20 m/s. With the old zero-friction setting a BRZ still traveled at 18.5 m/s after six seconds. With roof friction the BRZ stopped in about 37 m and retained about 87% of its health. The test accounts for each vehicle’s drag, which is much higher at this speed on slow construction equipment. Surface material, slope, tumbling and impacts can change the result.

### Rendering cost and limits

The server sends two bits per part for seven independent states in a sparse snapshot field. The full model splits shared meshes only on first damage. New index buffers reuse the original vertex attributes and finishes. At most eight cosmetic pieces can be moving or resting per scene. Each expires after 3.8 seconds and never obstructs other players. Pieces use the tire contact plane at release or a plane estimated from grounded wheel centers and radii. They fall back to level ground on insufficient data. A curb or crest beyond that initial plane is outside the approximation.

The regular remote fleet can show one nearby damaged car at full detail. It must be visible, in the near tier and within 10 m, with a loose or detached part. The current car gets 2 m preference and can stay until 14 m. The low-detail setting skips this upgrade. The 1998 trial already runs a dedicated model. Returning to view applies existing losses without replaying debris. Other instanced exteriors retain their intact silhouettes.

In the headless two-Camaro test, the original near fleet had three visible meshes and 41,534 triangles. Promoting one car with a missing hood produced 99 visible meshes and 64,775 triangles before GPU culling. This is why the full-detail slot is limited to one neighbor.

For device checks, compare frame time before first damage, during a release, and after cleanup on the same phone. Repeat with two damaged neighbors and low detail on and off. Check the plate bulbs at night, a sloping road, and restoration in a repair bay.

### Reproduce

Use Node 24, the installed frontend dependencies and the full road models from Git LFS. From the repository root run

```sh
node frontend/scripts/check-pilot-hulls.mjs
(cd frontend && REQUIRE_GARAGE_GLB=1 node --test --test-concurrency=1 tests/{pilot-road-parts,supra1998-road-parts,gr-supra-road-parts,remote-road-detail,road-parts,road-breakaway-audit,utility-collision-fits,notice-queue,compact-snapshot}.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- road_hulls:: road_damage:: roadside:: rollover:: rescue::tests::righting bottomed_road_fleet road_trial_floors garage_matches_resolved_chassis marina_forklift impact_guard_still_settles vehicle_changes_keep_owner every_config_spawns a_scraping_chassis road_part road_hull_recovery authored_bays_service sandbox_service rapier_wall_impact --show-output
```

### Next vehicles

The [road-car fit audit](road-breakaway-fits.md) has four remaining candidates, the Skyline R34, 1970 Charger, Mini and Timecar. The [utility and patrol audit](utility-collision-fits.md) covers six more models. These remain offline candidates. Verify shared paint, lamp, camera and hinge ownership before enabling any. Review trunk lids, spoilers, side skirts and mufflers as separate follow-ups. Keep garage swaps, paint and saved loadouts independent of damage.

## Wheel centers and shared parts

Use one steering and suspension carrier per hub and a rotating child for the tire, rim, cap, lug hardware and rotor. The caliper follows the carrier. The vehicle owns the center, signed axle, clearance and mounting side. A replacement supplies its geometry and fitting dimensions. Register the hub before it starts moving so a swap cannot pick up a world-space offset or the wrong side of a turned vehicle.

Keep the original vehicle files intact. Give independently swappable pieces separate identities and mounting points. Reuse existing mesh nodes where possible. When one material spans several wheels, split the triangle indices once and share the unchanged vertex buffers. Only export a standalone donor asset when a second vehicle needs it, after checking dimensions, clearance through suspension travel, materials, collision ownership and restoration. This avoids loading another complete car to get one part.

Use the same approach for a seat on its rails, a steering wheel on its column, a muffler on its pipe, gauges on a dash bracket and a bottle on a trunk mount. A roll cage needs a cabin-specific clearance check. These are fit requirements for future swaps. Wheel alignment alone does not unlock them.

### Verification and rendering cost

Run `node --test --test-concurrency=1 tests/brz-wheel-pivot.test.mjs tests/garage-{rims,wheel-axes,packed-wheels}.test.mjs` in `frontend` with the road GLBs installed. Set `REQUIRE_GARAGE_GLB=1` to require real geometry. For the private checks, point `AVENSKY_TRIAL_VEHICLES` at the folder containing the traffic and truck subfolders, and `AVENSKY_PATROL_GLB` and `AVENSKY_SEMI_GLB` at the respective model files.

The road checks sample both shoulders and the tread at each hub with a 0.5 mm center tolerance. Replacement rims use a 0.001 mm axis tolerance. The GT-R and semi checks compare every triangle with the original and verify that instances share buffers while steering independently. Unknown mesh signatures retain their source geometry.

The GT-R wheel materials go from 4 to 16 visible primitives and the semi from 2 to 22, including the stationary spares. These counts estimate draws for one ordinary render pass before culling. They exclude shadows and additional passes. Partitioning is cached per source geometry and transform. Distant batched traffic stays rigid. Verify frame time on mobile separately.

## Regional and private previews

On private staging, Pause → Fleet in regional free drive offers ten additional ground trials, including the GT-R Patrol and 1998 Supra. The forklift, excavator and Tatra remain in the marina work site. The road launch uses the server's supported and unoccupied road positions. The Enforcer and Interceptor roof bars follow the headlights. Reduced motion uses steady colors.

All vehicles share the selection camera during loading and rotation. The garage scales oversize trials into holograms. Manual inspection, cockpit and part cameras remain separate.

The 37 normalized vehicles appear in Garage → Vehicle → All on staging. Search for “normalized” or “racing gauges”. Each model loads on selection. These entries remain preview-only and cannot be spawned in the shared world. Keep all GLBs private.

[Private fleet transfer run 51194948130](https://github.com/Avensky/Avensky/actions/runs/51194948130) verified all 37 individual objects at 14efac936492eada55369c3a07897200d5c7dfc5 before registration. The historical filename pending-fleet.json stays stable for the importer and publisher. Verify replacements in a separate pending manifest before promoting them.

Garage CI runs the clearance sweep, wheel geometry budget, release coverage, surface restoration and headlight comparison. The headlight fixture alternates the baseline order, checks light output, pixel parity and shader counts, and records timings that include GPU readback. Compare timings on like hardware only.

### Checking wheel and body repairs

Use **Customize → Rims** for a close view. On the A91 CF, Granvia, Fortuner and Model 3 Realistic Graphics, check the center caps with the wheel facing the camera. The Palomar R keeps a red caliper under silver spokes. Mission 500 has plain racing slicks and the Granvia uses dark rubber with its original tread relief. Rotate back to **Exterior** on the WRX Spec C to check the graphite body, then try a different paint color. The light pod, ducts and hinges should stay dark. These repairs affect rendered models. Catalog names still identify the vehicles, and the private source assets are unchanged.
