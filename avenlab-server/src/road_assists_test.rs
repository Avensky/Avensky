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

#[test]
fn starter_blips_without_creep_or_rubber_in_park_and_neutral() {
    let mut world = PhysicsWorld::new();
    world.select_map("road_precision").unwrap();
    let h = world
        .spawn_vehicle_for_player("rev".into(), [0.; 3], "frs", "red")
        .unwrap();
    let car = world.vehicles.get_mut("rev").unwrap();
    car.powertrain.engine_requested = true;
    car.cockpit.enabled = true;
    car.cockpit.gear = 8;
    for _ in 0..120 {
        world.step(SIMULATION_DT);
    }
    let origin = *world.bodies[h].translation();
    for gear in [8, 0] {
        world.vehicles.get_mut("rev").unwrap().cockpit.gear = gear;
        for pedal in [0.65, 0., 0.9, 0.] {
            world.vehicles.get_mut("rev").unwrap().throttle = pedal;
            for _ in 0..24 {
                world.step(SIMULATION_DT);
                let power = &world.vehicles["rev"].powertrain;
                assert_eq!(power.gear, 0);
                assert_eq!(power.drive_throttle, 0.);
                assert!(world.wheels[&h].iter().all(|w| w.tire_contact.is_none()));
            }
            let rpm = world.vehicles["rev"].powertrain.rpm;
            println!("blip {gear} {pedal} {rpm:.0}");
            assert!(if pedal > 0. { rpm > 4500. } else { rpm < 1250. });
        }
    }
    assert!((world.bodies[h].translation() - origin).norm() < 0.1);
}

#[test]
fn steady_road_turns_do_not_leave_rubber() {
    for id in ["frs", "camaro", "supra"] {
        for steer in [0., 0.12, 0.25] {
            let mut world = PhysicsWorld::new();
            world.select_map("road_precision").unwrap();
            let h = world
                .spawn_vehicle_for_player("driver".into(), [0.; 3], id, "red")
                .unwrap();
            let car = world.vehicles.get_mut("driver").unwrap();
            car.powertrain.engine_requested = true;
            car.cockpit.enabled = true;
            car.vehicle_flags.insert(VehicleStateFlags::TCS);
            world.colliders.insert(
                ColliderBuilder::cuboid(300., 0.5, 300.)
                    .translation(vector![0., 24.5, 0.])
                    .collision_groups(vehicle_collision_groups(false))
                    .build(),
            );
            world.bodies[h].set_position(Isometry::translation(0., 25.9, 0.), true);
            for _ in 0..120 {
                world.step(SIMULATION_DT);
            }
            let mut marked = 0;
            let mut peak = 0_f32;
            for tick in 0..300 {
                let car = world.vehicles.get_mut("driver").unwrap();
                car.throttle = if tick < 180 { 1. } else { 0.20 };
                car.steer = if tick > 90 { steer } else { 0. };
                world.step(SIMULATION_DT);
                let wheels = &world.wheels[&h];
                if wheels.iter().any(|w| w.tire_contact.is_some()) {
                    marked += 1;
                }
                for w in wheels {
                    peak = peak.max(w.skid_intensity);
                }
            }
            println!(
                "survey {id} steer {steer} marked {marked} peak {peak} speed {}",
                world.bodies[h].linvel().norm()
            );
            assert_eq!(marked, 0);
        }
    }
}

#[test]
fn tornado_lifts_a_light_car_then_releases_it_but_roofs_and_mass_protect() {
    let run = |id: &str, roof: bool| {
        let mut world = PhysicsWorld::new();
        world.select_map("harbor_loop").unwrap();
        let h = world
            .spawn_vehicle_for_player("trail".into(), [0.; 3], id, "red")
            .unwrap();
        let z = -248.6077;
        world.bodies[h].set_position(Isometry::translation(-242., 1.1, z), true);
        if roof {
            world.colliders.insert(
                ColliderBuilder::cuboid(10., 0.2, 9.)
                    .translation(vector![-242., 8., z])
                    .build(),
            );
        }
        for _ in 0..90 {
            world.step(SIMULATION_DT);
        }
        world.simulation_time_s = 1013.;
        let y = world.bodies[h].translation().y;
        let mut peak = 0_f32;
        for _ in 0..240 {
            world.step(SIMULATION_DT);
            peak = peak.max(world.bodies[h].translation().y - y);
        }
        println!("vortex {id} roof={roof} rise={peak}");
        assert!(world.wheels[&h].iter().all(|w| w.grounded));
        peak
    };
    assert!((0.45..3.5).contains(&run("frs", false)));
    assert!(run("frs", true) < 0.1);
    assert!(run("landcruiser", false) < 0.25);
}

#[test]
fn drift_brake_frs_turn_in() {
    let run = |steer: f32, tap: bool, speed: f32| {
        let mut w = PhysicsWorld::new();
        w.select_map("road_precision").unwrap();
        let h = w
            .spawn_vehicle_for_player("driver".into(), [0.; 3], "frs", "red")
            .unwrap();
        w.colliders.insert(
            ColliderBuilder::cuboid(65., 0.5, 80.)
                .translation(vector![0., 24.5, 0.])
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        w.step(SIMULATION_DT);
        let v = w.vehicles.get_mut("driver").unwrap();
        v.powertrain.engine_requested = true;
        v.cockpit.enabled = true;
        v.vehicle_flags.insert(VehicleStateFlags::TCS);
        w.bodies[h].set_position(
            Isometry::translation(0., 25. + v.config.nominal_chassis_y(0.), -25.),
            true,
        );
        for _ in 0..100 {
            w.step(SIMULATION_DT);
        }
        w.bodies[h].set_linvel(Vector::z() * speed, true);
        let (mut slip, mut yaw, mut pitch, mut marks) = (0.0_f32, 0.0_f32, 0.0_f32, 0);
        for i in 0..145 {
            let v = w.vehicles.get_mut("driver").unwrap();
            v.throttle = 0.32;
            v.steer = if (10..44).contains(&i) { steer } else { 0. };
            v.handbrake = if tap && (15..21).contains(&i) { 1. } else { 0. };
            w.step(SIMULATION_DT);
            let v = &w.vehicles["driver"];
            let body = &w.bodies[h];
            let velocity = body.rotation().inverse() * body.linvel();
            slip = slip.max(velocity.x.abs().atan2(velocity.z).to_degrees());
            yaw = yaw.max(body.angvel().y.abs());
            pitch = pitch.max(v.cockpit.drift.pitch);
            if w.wheels[&h].iter().any(|wheel| wheel.skid_intensity > 0.34) {
                marks += 1;
            }
        }
        let v = &w.vehicles["driver"];
        assert_eq!(v.cockpit.drift.pressure, 0.);
        assert_eq!(v.cockpit.parking_force(), 0.);
        let end = w.bodies[h].rotation().inverse() * w.bodies[h].linvel();
        let end_slip = end.x.abs().atan2(end.z).to_degrees();
        println!(
            "speed={speed} end={end_slip} drift steer={steer} tap={tap} sideslip={slip} yaw={yaw} pitch={pitch} marks={marks} exit={}",
            w.bodies[h].linvel().norm()
        );
        (slip, yaw, pitch, marks, end_slip)
    };
    let normal = run(0.34, false, 19.);
    let entry = run(0.34, true, 19.);
    let straight = run(0., true, 19.);
    let fast = run(-0.34, true, 29.);
    let digital = run(1., true, 19.);
    assert!(entry.0 > normal.0 + 3. && entry.1 > normal.1 && entry.2 > 0. && entry.3 > 0);
    assert!(entry.0 < 20. && entry.4 < entry.0);
    assert!(fast.0 < 20. && digital.0 < 20.);
    assert!(straight.0 < 1. && straight.2 == 0. && straight.3 == 0);
}
