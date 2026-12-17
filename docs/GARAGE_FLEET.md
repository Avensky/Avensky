# Garage fleet trials

On private staging, open **Garage → Vehicle**. **Trucks** shows the Sierra and six work trucks. Choose a work truck and select **Drive at marina** to launch on supported ground. Sierra uses its existing garage and career options. **Air** offers both AH-64 variants, the Hornet Quadcopter and the Granad BA1000T. Select an aircraft and use **Fly at marina**. The trial keeps the player's saved main vehicle.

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

Five cars have breakaway panels. The AE86, BRZ / FR-S, Camaro and GR Supra use the regular roster. The 1998 Supra uses the staging fleet’s Cars group and keeps its trial handling. Each has a fitted lower body and cabin on a single rigid body. The underside, suspension and mass properties retain their driving setup. Outboard mirror sweeps can register a post without lifting the car. Doors, hood and bumper covers use the actual body contacts. Light hits flex, heavier hits loosen and hard strikes or repeated separate hits can remove the part. An attached mirror goes with its door.

### Roadside recovery

At 12% engine condition or below, stop upright with fuel and at least three tires on the ground. Release throttle and boost and hold the handbrake continuously for four seconds. The engine returns to 20% condition. Start it if needed. Drive to a repair shop or service center at about 18 mph under power. Coasting downhill can exceed that speed. Boost stays off. The patch is available once per service cycle and grants no combat health, fuel or panels. Use recovery if the engine fails again.

Stay stopped in a working repair bay. Normal power returns at 75% engine condition and missing panels return at full vehicle health. An ordinary fuel station cannot do either. Full recovery and home service also reset damage.

### Fit evidence

The check samples both sides and the upper outline at 39 longitudinal sections of the aligned full model. It excludes the underside and outermost tips, which have separate checks. Values are mean absolute errors in millimeters. A convex side can still span a narrow door recess, by as much as 78 mm on the BRZ. Its lower nose lip extends 84 mm past the solid.

| Car | Previous box | Fitted body and cabin |
| --- | ---: | ---: |
| AE86 | 103 | 9 |
| BRZ | 130 | 26 |
| Camaro | 176 | 18 |
| 1998 Supra | 79 | 5 |
| GR Supra | 137 | 23 |

The GR’s narrow waist can sit 81 mm inside the convex shell. The A80’s largest measured side excess is 14 mm. The two models have different wheel planes, chassis origins and mirror heights. The GR has a separate 80 mm vertical offset between its chassis and collider.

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
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- road_hulls:: road_damage:: roadside:: road_part road_hull_recovery authored_bays_service sandbox_service rapier_wall_impact
```

### Next vehicles

The [road-car fit audit](road-breakaway-fits.md) has four remaining candidates, the Skyline R34, 1970 Charger, Mini and Timecar. The [utility and patrol audit](utility-collision-fits.md) covers six more models. These remain offline candidates. Verify shared paint, lamp, camera and hinge ownership before enabling any. Review trunk lids, spoilers, side skirts and mufflers as separate follow-ups. Keep garage swaps, paint and saved loadouts independent of damage.
