//! Drive the actual grab, hydraulic lift and dump commands on a level test pad.
use super::*;
use crate::physics::SIMULATION_DT;
use crate::vehicle_setup::staging_fleet_config;

fn pad(id: &str) -> (PhysicsWorld, RigidBodyHandle) {
    let mut w = crate::support::tests::blank_world();
    let c = staging_fleet_config(id).unwrap();
    let h = w
        .spawn_vehicle_with_config("driver".into(), id, "red", c)
        .unwrap();
    w.colliders.insert(
        ColliderBuilder::cuboid(60., 0.25, 90.)
            .translation(vector![0., 29.75, 0.])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build(),
    );
    w.bodies[h].set_position(
        Isometry::translation(0., c.nominal_chassis_y(30.), 0.),
        true,
    );
    let driver = w.vehicles.get_mut("driver").unwrap();
    driver.powertrain.engine_requested = true;
    driver.brake = 1.;
    for _ in 0..180 {
        w.step(SIMULATION_DT);
    }
    w.install_construction_yard();
    (w, h)
}

fn command(w: &mut PhysicsWorld, h: RigidBodyHandle, mask: u16, steps: usize) {
    for _ in 0..steps {
        w.construction_input(h, mask);
        w.advance_construction(SIMULATION_DT);
    }
}

fn grab(w: &mut PhysicsWorld, h: RigidBodyHandle) {
    let pallet = w.construction.as_ref().unwrap().cargo[0].body;
    let pose = *w.bodies[h].position() * Isometry::translation(-0.10, FORK_Y + PAYLOAD[1], 1.47);
    w.bodies[pallet].set_position(pose, true);
    w.bodies[pallet].set_linvel(Vector::zeros(), true);
    w.synchronize_queries();
    command(w, h, GRIP, 1);
    assert!(w.holding_construction_pallet(h));
}

// Pass material through the parked truck's normal drop and capacity checks.
fn load_truck(w: &mut PhysicsWorld, h: RigidBodyHandle, volume: f32) {
    let soil = &mut w.construction.as_mut().unwrap().earthworks;
    let (x, z) = earthworks::truck_spawn();
    let mut bucket = volume;
    soil.dump(point![x - 1.32, 4., z], &mut bucket);
    assert_eq!(bucket, 0.);
    for _ in 0..120 {
        soil.step(SIMULATION_DT);
    }
    assert!(soil.soil_mass() > 0.);
    w.select_construction_machine(TATRA, h);
}

fn check_mass(w: &PhysicsWorld, h: RigidBodyHandle, extra: f32) {
    let actual = w.bodies[h].mass();
    let expected = w.vehicles["driver"].config.mass + extra;
    assert!(
        (actual - expected).abs() < 0.02,
        "mass {actual}, expected {expected}"
    );
}

#[test]
fn regional_work_fleet_forklift_grab_lift_release_and_reset() {
    let (mut w, h) = pad(FORKLIFT);
    w.select_construction_machine(FORKLIFT, h);
    let empty = w.bodies[h].mass_properties().local_mprops.local_com;
    grab(&mut w, h);
    check_mass(&w, h, 180.);
    let low = w.bodies[h].mass_properties().local_mprops.local_com;
    assert!(low.x < empty.x && low.z > empty.z);
    command(&mut w, h, RAISE, 130);
    let high = w.bodies[h].mass_properties().local_mprops.local_com;
    check_mass(&w, h, 180.);
    assert!((high.y - low.y - LIFT_MAX * 180. / w.bodies[h].mass()).abs() < 0.001);
    command(&mut w, h, LOWER, 130);
    command(&mut w, h, GRIP, 1);
    assert!(!w.holding_construction_pallet(h));
    check_mass(&w, h, 0.);
    assert_eq!(w.bodies[h].mass_properties().local_mprops.local_com, empty);
    command(&mut w, h, 0, 1);
    grab(&mut w, h);
    w.reset_construction_machine(h);
    check_mass(&w, h, 0.);
    assert!(!w.holding_construction_pallet(h));
}

#[test]
fn regional_work_fleet_blocked_lift_keeps_the_last_supported_load() {
    let (mut w, h) = pad(FORKLIFT);
    w.select_construction_machine(FORKLIFT, h);
    grab(&mut w, h);
    let pallet = w.construction.as_ref().unwrap().cargo[0].body;
    let ceiling = *w.bodies[pallet].translation() + Vector::y() * (PAYLOAD[1] + 0.25);
    w.colliders.insert(
        ColliderBuilder::cuboid(1., 0.05, 1.)
            .translation(ceiling)
            .build(),
    );
    w.synchronize_queries();
    command(&mut w, h, RAISE, 50);
    let lift = w
        .construction
        .as_ref()
        .unwrap()
        .equipment
        .as_ref()
        .unwrap()
        .lift;
    assert!(lift > 0. && lift < 0.25);
    let stopped = w.bodies[h].mass_properties().local_mprops.local_com;
    let cargo = *w.bodies[pallet].position();
    command(&mut w, h, RAISE, 30);
    assert_eq!(*w.bodies[pallet].position(), cargo);
    assert_eq!(
        w.bodies[h].mass_properties().local_mprops.local_com,
        stopped
    );
    check_mass(&w, h, 180.);
}

#[test]
fn regional_work_fleet_tatra_reseats_soil_and_unloads_once() {
    let (mut w, h) = pad(TATRA);
    let empty = w.bodies[h].mass_properties().local_mprops.local_com;
    let rear = w.wheels[&h][4].compression;
    load_truck(&mut w, h, 4.);
    check_mass(&w, h, 4800.);
    for _ in 0..180 {
        w.step(SIMULATION_DT);
    }
    assert!(w.wheels[&h][4].compression > rear + 0.015);
    w.release_construction_machine(h);
    check_mass(&w, h, 0.);
    w.select_construction_machine(TATRA, h);
    w.reset_construction_machine(h);
    check_mass(&w, h, 4800.);
    let flat = w.bodies[h].mass_properties().local_mprops.local_com;
    command(&mut w, h, RAISE, 45);
    let tilted = w.bodies[h].mass_properties().local_mprops.local_com;
    assert!(tilted.z < flat.z && tilted.y > flat.y);
    check_mass(&w, h, 4800.);
    command(&mut w, h, RAISE, 40);
    check_mass(&w, h, 0.);
    assert_eq!(w.bodies[h].mass_properties().local_mprops.local_com, empty);
    command(&mut w, h, LOWER, 100);
    for _ in 0..180 {
        w.step(SIMULATION_DT);
    }
    check_mass(&w, h, 0.);
    assert!((w.wheels[&h][4].compression - rear).abs() < 0.003);
}

#[test]
fn regional_work_fleet_industrial_stops_retain_every_contact() {
    for id in [FORKLIFT, TATRA] {
        let truck = id == TATRA;
        for sign in [-1., 1.] {
            let mut empty_distance = 0.;
            for level in 0..=2 {
                let (mut w, h) = pad(id);
                let c = w.vehicles["driver"].config;
                assert_eq!(c.all_terrain_tires, truck);
                assert_eq!(c.brake_force, c.mass * 8.4);
                if level > 0 {
                    if truck {
                        load_truck(&mut w, h, if level == 1 { 4. } else { 10. });
                        assert!(
                            w.bodies[h].mass() > c.mass + if level == 1 { 4700. } else { 11000. }
                        );
                    } else {
                        w.select_construction_machine(id, h);
                        grab(&mut w, h);
                        command(&mut w, h, RAISE, if level == 1 { 20 } else { 130 });
                        check_mass(&w, h, 180.);
                    }
                }
                for _ in 0..180 {
                    w.step(SIMULATION_DT);
                }
                let speed = sign * if truck && sign > 0. { 14. } else { 5.5 };
                let start = w.bodies[h].translation().z;
                let kg = w.bodies[h].mass();
                w.simulation_time_s = 12.;
                w.bodies[h].set_linvel(Vector::z() * speed, true);
                let mut min_load = f32::MAX;
                let mut reserve = f32::MAX;
                for tick in 0..360 {
                    w.step(SIMULATION_DT);
                    assert_eq!(w.wheels[&h].len(), if truck { 6 } else { 4 });
                    for (i, wheel) in w.wheels[&h].iter().enumerate() {
                        assert!(
                            wheel.grounded && wheel.normal_force >= 50.,
                            "{id} {kg} kg {speed} m/s tick {tick} wheel {i} load {}",
                            wheel.normal_force
                        );
                        min_load = min_load.min(wheel.normal_force);
                        reserve = reserve.min(c.suspension_max_length - wheel.compression);
                    }
                }
                let distance = sign * (w.bodies[h].translation().z - start);
                println!(
                    "Industrial {id} kg={kg:.1} speed={speed} stop={distance:.3} min_N={min_load:.0} reserve_mm={:.1}",
                    reserve * 1000.
                );
                assert!(reserve > 0.005 && w.bodies[h].linvel().norm() < 0.25);
                assert!(distance > 0.2 && distance < if truck { 32. } else { 4.5 });
                if level == 0 {
                    empty_distance = distance;
                } else if truck {
                    assert!(distance > empty_distance + 0.5);
                }
            }
        }
    }
}
