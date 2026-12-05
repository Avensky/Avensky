use super::*;
use crate::physics::{SIMULATION_DT, vehicle_collision_groups};

#[test]
fn road_assists_hold_then_release_and_slow_a_descent() {
    let run = |grade: f32, neutral: bool, launch: bool| {
        let mut world = PhysicsWorld::new();
        world.select_map("road_precision").unwrap();
        let handle = world
            .spawn_vehicle_for_player("driver".into(), [0.; 3], "frs", "red")
            .unwrap();
        // The ramp and chassis share a frame. Compare speed along the road,
        // not horizontal speed, which falls even at constant climbing speed.
        let rot = Rotation::from_axis_angle(&Vector::x_axis(), -grade.atan());
        let origin = vector![0., 25., -20.];
        let up = rot * Vector::y();
        let forward = rot * Vector::z();
        world.colliders.insert(
            ColliderBuilder::cuboid(12., 0.5, 90.)
                .position(Isometry::from_parts((origin - up * 0.5).into(), rot))
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        world.step(SIMULATION_DT);
        let car = world.vehicles.get_mut("driver").unwrap();
        car.powertrain.engine_requested = true;
        car.brake = 1.;
        let y = car.config.nominal_chassis_y(0.);
        world.bodies[handle]
            .set_position(Isometry::from_parts((origin + up * y).into(), rot), true);
        for _ in 0..120 {
            world.step(SIMULATION_DT);
        }
        let car = world.vehicles.get_mut("driver").unwrap();
        car.brake = 0.;
        if neutral {
            car.cockpit.enabled = true;
            car.cockpit.automatic = false;
            car.cockpit.gear = 0;
        }
        if grade < 0. {
            world.bodies[handle].set_linvel(forward * 18., true);
        } else {
            assert!(car.powertrain.hill_hold_s > 1.);
        }
        for _ in 0..45 {
            world.step(SIMULATION_DT);
        }
        if grade > 0. {
            let speed = world.bodies[handle].linvel().dot(&forward);
            assert!(speed.abs() < 0.2, "hold speed {speed}");
            if launch {
                world.vehicles.get_mut("driver").unwrap().throttle = 0.75;
            }
        }
        for _ in 0..70 {
            world.step(SIMULATION_DT);
        }
        assert_eq!(world.vehicles["driver"].powertrain.hill_hold_s, 0.);
        world.bodies[handle].linvel().dot(&forward)
    };
    let drive = run(-0.12, false, false);
    let neutral = run(-0.12, true, false);
    println!("Descent in drive {drive:.2} vs neutral {neutral:.2} m/s");
    assert!(neutral > drive + 0.2);
    assert!(run(0.10, false, true) > 0.5);
    assert!(run(0.10, false, false) < -0.15);
}
