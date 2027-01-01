//! Dry BRZ comparisons with real contact, cable, yaw and tire forces.
use crate::physics::{PhysicsWorld, SIMULATION_DT, vehicle_collision_groups};
use rapier3d::prelude::*;

fn pad() -> (PhysicsWorld, RigidBodyHandle) {
    let mut w = PhysicsWorld::new();
    w.select_map("road_precision").unwrap();
    w.simulation_time_s = 0.;
    w.set_tire_thermals(true);
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
        .unwrap();
    w.colliders.insert(
        ColliderBuilder::cuboid(150., 0.5, 150.)
            .translation(vector![0., 24.5, 0.])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    w.step(SIMULATION_DT);
    let car = w.vehicles.get_mut("driver").unwrap();
    car.powertrain.engine_requested = true;
    car.cockpit.enabled = true;
    let y = 25. + car.config.nominal_chassis_y(0.);
    w.bodies[h].set_position(Isometry::translation(0., y, -25.), true);
    for _ in 0..100 {
        w.step(SIMULATION_DT);
    }
    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
    w.bodies[h].set_linvel(Vector::z() * 19., true);
    (w, h)
}

#[test]
fn loaded_rear_lock_wears_tread_while_parked_cooling_and_service_are_distinct() {
    let (mut coast, _) = pad();
    let (mut w, h) = pad();
    w.vehicles.get_mut("driver").unwrap().handbrake = 1.;
    let mut skidding = [0; 4];
    for _ in 0..60 {
        coast.step(SIMULATION_DT);
        w.step(SIMULATION_DT);
        for (i, wheel) in w.wheels[&h].iter().enumerate() {
            if wheel.grounded && wheel.skid_intensity > 0.1 {
                skidding[i] += 1;
            }
        }
    }
    let first = w.vehicle_health["driver"].road_wear.tires;
    for _ in 0..60 {
        coast.step(SIMULATION_DT);
        w.step(SIMULATION_DT);
    }
    let rolling = coast.vehicle_health["driver"].road_wear.tires;
    let hot = w.vehicle_health["driver"].road_wear.tires;
    for i in 2..4 {
        assert!(skidding[i] > 0 && skidding[i - 2] == 0, "{skidding:?}");
        assert!(first[i].wear() > 0. && hot[i].wear() > first[i].wear());
        for other in [hot[i - 2], rolling[i]] {
            assert!(hot[i].temperature() > other.temperature());
            assert!(hot[i].wear() > other.wear());
        }
    }
    assert!(w.service_vehicle_for_player("driver").is_err());
    assert_eq!(
        w.vehicle_health["driver"].road_wear.tires[2].wear(),
        hot[2].wear()
    );

    // Stop under the car's own brakes and keep the cable held.
    let car = w.vehicles.get_mut("driver").unwrap();
    car.powertrain.engine_requested = false;
    car.brake = 1.;
    for _ in 0..300 {
        w.step(SIMULATION_DT);
    }
    assert!(w.bodies[h].linvel().norm() < 0.5);
    let parked = w.vehicle_health["driver"].road_wear.tires;
    for _ in 0..240 {
        w.step(SIMULATION_DT);
    }
    let cooled = w.vehicle_health["driver"].road_wear.tires;
    for i in 2..4 {
        assert!(cooled[i].temperature() < parked[i].temperature());
        assert!((cooled[i].wear() - parked[i].wear()).abs() < 1e-6);
        assert!(cooled[i].wear() >= hot[i].wear());
    }
    w.service_vehicle_for_player("driver").unwrap();
    for t in &w.vehicle_health["driver"].road_wear.tires[..4] {
        assert_eq!(t.wear(), 0.);
        assert!(t.temperature() < cooled[2].temperature());
    }
}

#[test]
fn a_four_frame_drift_tap_heats_and_wears_the_rears_more_than_the_same_turn() {
    let turn = |tap: bool, rear_temp, wear| {
        let (mut w, h) = pad();
        for rear in &mut w.vehicle_health.get_mut("driver").unwrap().road_wear.tires[2..4] {
            rear.set_for_test(rear_temp, wear);
        }
        let mut peak = 0_f32;
        for tick in 0..100 {
            let car = w.vehicles.get_mut("driver").unwrap();
            car.throttle = 0.32;
            car.steer = if (10..44).contains(&tick) { 0.34 } else { 0. };
            car.handbrake = if tap && (15..19).contains(&tick) {
                1.
            } else {
                0.
            };
            w.step(SIMULATION_DT);
            let body = &w.bodies[h];
            let local = body.rotation().inverse_transform_vector(body.linvel());
            peak = peak.max(local.x.abs().atan2(local.z).to_degrees());
        }
        assert_eq!(w.vehicles["driver"].cockpit.drift.pressure, 0.);
        let rear = &w.vehicle_health["driver"].road_wear.tires[2..4];
        (
            peak,
            rear[0].temperature() + rear[1].temperature(),
            rear[0].wear() + rear[1].wear(),
        )
    };
    let corner = turn(false, 25., 0.);
    let tap = turn(true, 25., 0.);
    let hot = turn(true, 135., 0.);
    let worn = turn(true, 25., 0.95);
    println!(
        "BRZ peak sideslip (degrees) turn={} tap={} hot rear={} worn rear={}",
        corner.0, tap.0, hot.0, worn.0
    );
    assert!(
        hot.0 > tap.0 && worn.0 > tap.0,
        "reduced rear grip should increase rotation at the same input"
    );
    assert!(
        tap.0 > corner.0 + 1. && tap.1 > corner.1 && tap.2 > corner.2,
        "peak angle, rear temperatures and wear: corner={corner:?} tap={tap:?}"
    );
}

#[test]
fn heat_and_wear_each_reduce_actual_lateral_grip() {
    // Identical initial sideslip at every contact. Measure loss of sideways
    // velocity in the original world frame, independent of subsequent yaw.
    let recovery = |temperature, wear| {
        let (mut w, h) = pad();
        for tire in &mut w.vehicle_health.get_mut("driver").unwrap().road_wear.tires[..4] {
            tire.set_for_test(temperature, wear);
        }
        w.bodies[h].set_linvel(vector![9., 0., 15.], true);
        for _ in 0..6 {
            w.step(SIMULATION_DT);
        }
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        9. - w.bodies[h].linvel().x
    };
    let warm = recovery(65., 0.);
    assert!(warm > 0.2);
    for reduced in [recovery(135., 0.), recovery(65., 0.95)] {
        assert!(
            reduced > 0. && reduced < warm * 0.96,
            "warm={warm} reduced={reduced}"
        );
    }
}
