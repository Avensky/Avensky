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

The first three cars are the AE86, BRZ / FR-S and Camaro. Each has a fitted lower body and cabin on a single rigid body. The underside, suspension and mass properties retain their driving setup. Outboard mirror sweeps can register a post without lifting the car. Doors, hood and bumper covers use the actual body contacts. Light hits flex, heavier hits loosen and hard strikes or repeated separate hits can remove the part. An attached mirror goes with its door.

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

The server sends two bits per part for seven independent states in a sparse snapshot field. Only the full-detail cars render detached parts. The visual pieces use a level landing plane at release, expire after 3.8 seconds and share an eight-piece limit per scene. They cannot obstruct other players. First damage splits the necessary meshes on demand. Measure first-impact frame time on a phone and verify remote low-detail cars, slopes and shared sessions before expanding coverage.

### Reproduce

Use Node 24, the installed frontend dependencies and the full road models from Git LFS. From the repository root run

```sh
node frontend/scripts/check-pilot-hulls.mjs
(cd frontend && REQUIRE_GARAGE_GLB=1 node --test --test-concurrency=1 tests/{pilot-road-parts,road-parts,road-breakaway-audit,utility-collision-fits,notice-queue,compact-snapshot}.test.mjs)
cargo test --locked --manifest-path avenlab-server/Cargo.toml -- road_hulls:: road_damage:: roadside:: road_part road_hull_recovery authored_bays_service sandbox_service rapier_wall_impact
```

### Next vehicles

The [road-car fit audit](road-breakaway-fits.md) covers six more cars, starting with the 1998 Supra. The [utility and patrol audit](utility-collision-fits.md) covers six more models. These remain offline candidates. Verify shared paint, lamp, camera and hinge ownership before enabling any. Review trunk lids, spoilers, side skirts and mufflers as separate follow-ups. Keep garage swaps, paint and saved loadouts independent of damage.
