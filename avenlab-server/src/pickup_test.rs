use super::*;
use crate::physics::{SIMULATION_DT, vehicle_collision_groups};
use crate::vehicle_setup::config_for_vehicle;

fn course(id: &str, grade: f32, ballast: f32, helpers: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let mut w = PhysicsWorld::new();
    w.select_map("road_precision").unwrap();
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], id, "red")
        .unwrap();
    let rot = Rotation::from_axis_angle(&Vector::x_axis(), -grade.atan());
    let up = rot * Vector::y();
    let origin = vector![0., 25., -30.];
    w.colliders.insert(
        ColliderBuilder::cuboid(55., 0.5, 90.)
            .position(Isometry::from_parts((origin - up * 0.5).into(), rot))
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    w.step(SIMULATION_DT);
    let v = w.vehicles.get_mut("driver").unwrap();
    v.powertrain.engine_requested = true;
    v.brake = 1.;
    if !helpers {
        v.config.pickup.as_mut().unwrap().helper_rate = 0.;
    }
    let c = v.config;
    w.bodies[h].set_position(
        Isometry::from_parts((origin + up * c.nominal_chassis_y(0.)).into(), rot),
        true,
    );
    if ballast > 0. {
        // Test-only mass located in the bed. Do not retune unloaded springs.
        let load = MassProperties::new(
            point![0., 0.28, -1.45],
            ballast,
            Vector::repeat(ballast * 0.12),
        );
        w.bodies[h].set_additional_mass_properties(c.mass_properties() + load, true);
        w.bodies[h].recompute_mass_properties_from_colliders(&w.colliders);
    }
    for _ in 0..150 {
        w.step(SIMULATION_DT);
    }
    (w, h)
}

#[test]
fn pickup_axle_balance_and_progressive_bed_support() {
    let sample = |kg, helpers| {
        let (w, h) = course("sierra", 0., kg, helpers);
        let wheels = &w.wheels[&h];
        let front = wheels[..2].iter().map(|x| x.normal_force).sum::<f32>();
        let rear = wheels[2..].iter().map(|x| x.normal_force).sum::<f32>();
        let sag = wheels[2].compression;
        let split = front / (front + rear);
        let c = w.vehicles["driver"].config;
        println!(
            "pickup kg={kg} helpers={helpers} front={split:.3} front_sag={:.4} rear_sag={sag:.4} normal={:.0}",
            wheels[0].compression,
            front + rear
        );
        assert!((front + rear - w.bodies[h].mass() * 9.81).abs() < 250.);
        assert!(
            wheels
                .iter()
                .all(|x| x.grounded && x.compression < c.suspension_max_length)
        );
        if kg == 0. {
            assert!((split - 0.54).abs() < 0.01);
            assert!((wheels[0].compression - sag).abs() < 0.001);
            assert!(
                wheels
                    .iter()
                    .all(|x| (x.compression - c.suspension_sag).abs() < 0.008)
            );
            assert_eq!(crate::vehicle_setup::garage_specs()["sierra"]["front"], 54);
        }
        (sag, split)
    };
    let empty = sample(0., true);
    let loaded = sample(600., true);
    let linear = sample(600., false);
    assert!(loaded.0 > empty.0 && loaded.0 + 0.002 < linear.0 && loaded.1 < empty.1);
}

#[test]
fn pickup_turns_climbs_and_settles_after_a_one_side_bump() {
    for id in ["sierra", "landcruiser", "frs"] {
        let (mut w, h) = course(id, 0., 0., true);
        let c = config_for_vehicle(id).unwrap();
        let start = *w.bodies[h].translation();
        w.colliders.insert(
            ColliderBuilder::cuboid(0.55, 0.03, 0.75)
                .translation(vector![c.front_track_width * 0.5, 25.03, start.z + 6.])
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        w.vehicles.get_mut("driver").unwrap().brake = 0.;
        w.bodies[h].set_linvel(Vector::z() * 8., true);
        let mut roll = 0_f32;
        let mut peak = 0_f32;
        for _ in 0..150 {
            w.step(SIMULATION_DT);
            roll = roll.max(
                (w.bodies[h].rotation() * Vector::x())
                    .y
                    .abs()
                    .asin()
                    .to_degrees(),
            );
            peak = peak.max(w.wheels[&h][3].compression);
        }
        let settled = (w.bodies[h].translation().y - 25. - c.nominal_chassis_y(0.)).abs();
        assert!(peak > c.suspension_sag + 0.015 && roll < 8. && settled < 0.025);
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        let (mut w, h) = course(id, 0.12, 0., true);
        let z = w.bodies[h].translation().z;
        let car = w.vehicles.get_mut("driver").unwrap();
        car.brake = 0.;
        car.throttle = 1.;
        for _ in 0..150 {
            w.step(SIMULATION_DT);
        }
        let driven = w.wheels[&h].iter().filter(|wheel| wheel.drive).count();
        assert_eq!(driven, if id == "sierra" { 4 } else { 2 });
        let climb = w.bodies[h].translation().z - z;
        w.vehicles.get_mut("driver").unwrap().steer = 0.35;
        for _ in 0..60 {
            w.step(SIMULATION_DT);
        }
        let turn = w.bodies[h].translation().x.abs();
        println!(
            "truck course {id} roll={roll:.2} rear_peak={peak:.3} settled={settled:.4} climb={climb:.2} turn={turn:.2}"
        );
        assert!(climb > 2. && turn > 0.2 && w.wheels[&h].iter().all(|wheel| wheel.grounded));
    }
}

#[test]
fn pickup_transfer_case_holds_between_thresholds_and_releases_on_flat() {
    for (grade, previously_engaged, expected) in [
        (0.06, false, 2),
        (0.06, true, 4),
        (0., true, 2),
        (-0.12, true, 2),
    ] {
        let (mut w, h) = course("sierra", grade, 0., true);
        for wheel in w.wheels.get_mut(&h).unwrap() {
            wheel.drive = !wheel.steer || previously_engaged;
        }
        w.step(SIMULATION_DT);
        assert_eq!(w.wheels[&h].iter().filter(|x| x.drive).count(), expected);
    }
}

#[test]
fn pickup_parking_lock_tapers_at_speed() {
    let lock = |speed| {
        let (mut w, h) = course("sierra", 0., 0., true);
        let car = w.vehicles.get_mut("driver").unwrap();
        car.brake = 0.;
        car.steer = 1.;
        w.bodies[h].set_linvel(Vector::z() * speed, true);
        w.step(SIMULATION_DT);
        w.vehicles["driver"].steer_angle.abs()
    };
    let parking = lock(2.);
    let highway = lock(25.);
    assert!(parking > 0. && (highway / parking - 0.7).abs() < 0.01);
}
