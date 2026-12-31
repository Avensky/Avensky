use super::*;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::vehicle_setup::{LIGHTBODY_85, staging_fleet_config, workshop_truck_config};

const CASES: [(&str, f32); 8] = [
    ("stage-city-bus", 450.), // six online rider slots
    ("stage-garbage-truck", 2500.),
    ("stage-heavy-truck-01", 3500.),
    ("stage-heavy-truck-02", 2700.),
    ("stage-heavy-truck-03", 1200.),
    ("stage-medium-truck", 1600.),
    ("stage-van", 600.),
    (LIGHTBODY_85, crate::harbor_delivery::PALLET_KG),
];

fn platform(id: &str, bump: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let mut w = crate::support::tests::blank_world();
    let c = staging_fleet_config(id)
        .or_else(|| workshop_truck_config(id))
        .unwrap();
    let h = w
        .spawn_vehicle_with_config("driver".into(), id, "red", c)
        .unwrap();
    let surface = |x: f32, y: f32, z: f32, width: f32, length: f32| {
        ColliderBuilder::cuboid(width, 0.25, length)
            .translation(vector![x, 29.75 + y, z])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build()
    };
    w.colliders.insert(surface(0., 0., 0., 60., 90.));
    if bump {
        w.colliders
            .insert(surface(c.front_track_width * 0.5, 0.065, 10., 0.65, 0.9));
    }
    w.bodies[h].set_position(
        Isometry::translation(0., c.nominal_chassis_y(30.), 0.),
        true,
    );
    let v = w.vehicles.get_mut("driver").unwrap();
    v.powertrain.engine_requested = true;
    v.brake = 1.;
    (w, h)
}

fn settle(w: &mut PhysicsWorld, h: RigidBodyHandle, id: &str, kg: f32) -> f32 {
    let c = w.vehicles["driver"].config;
    let p = &PROFILES[id];
    let mass = c.work_load_mass(kg);
    w.bodies[h].set_additional_mass_properties(mass, true);
    w.bodies[h].recompute_mass_properties_from_colliders(&w.colliders);
    for _ in 0..180 {
        w.step(SIMULATION_DT);
    }
    let wheels = &w.wheels[&h];
    assert!((w.bodies[h].mass() - (c.mass + kg)).abs() < 0.02, "{id}");
    assert!(
        wheels
            .iter()
            .all(|x| x.grounded && x.compression < c.suspension_max_length - 0.02),
        "{id} {kg}"
    );
    let front = wheels[..2].iter().map(|x| x.normal_force).sum::<f32>();
    let total = wheels.iter().map(|x| x.normal_force).sum::<f32>();
    let split = (p.front * c.mass + kg * p.load_front) / (c.mass + kg);
    assert!(
        (front / total - split).abs() < 0.025,
        "{id} {kg}: {} vs {split}",
        front / total
    );
    let (damping, bias) = c.work_response(c.mass + kg);
    assert!((bias - split - 0.10).abs() < 1e-5);
    if kg == 0. {
        assert_eq!(damping, [1., 1.]);
        assert!(
            wheels
                .iter()
                .all(|x| (x.compression - c.suspension_sag).abs() < 0.008),
            "{id}"
        );
    } else {
        assert!(damping[0] > 1. && damping[1] > 1.);
    }
    0.5 * (wheels[2].compression + wheels[3].compression)
}

fn stop(w: &mut PhysicsWorld, h: RigidBodyHandle, speed: f32) -> f32 {
    w.simulation_time_s = 12.;
    let start = w.bodies[h].translation().z;
    w.bodies[h].set_linvel(Vector::z() * speed, true);
    for _ in 0..420 {
        w.step(SIMULATION_DT);
        if w.bodies[h].linvel().z < 0.3 {
            break;
        }
    }
    assert!(w.bodies[h].linvel().z.abs() < 0.4);
    w.bodies[h].translation().z - start
}

#[test]
fn regional_work_fleet_axle_rates_and_ballast() {
    assert_eq!(CASES.len(), PROFILES.len());
    let mut rates = std::collections::BTreeSet::new();
    let mut damping = std::collections::BTreeSet::new();
    for (id, kg) in CASES {
        let (mut w, h) = platform(id, false);
        let c = w.vehicles["driver"].config;
        assert_eq!(c.pickup.unwrap().empty_front, PROFILES[id].front);
        let wheels = &w.wheels[&h];
        assert!(rates.insert([wheels[0].stiffness.to_bits(), wheels[2].stiffness.to_bits()]));
        assert!(damping.insert([wheels[0].damping.to_bits(), wheels[2].damping.to_bits()]));
        let pallet = c.work_load_mass(crate::harbor_delivery::PALLET_KG);
        assert_eq!(c.delivery_mass(true).local_com, pallet.local_com);
        assert_eq!(
            c.delivery_mass(false).local_com,
            c.mass_properties().local_com
        );
        let empty = settle(&mut w, h, id, 0.);
        let full = settle(&mut w, h, id, kg);
        let restored = settle(&mut w, h, id, 0.);
        assert!(
            full > empty + 0.002 && (restored - empty).abs() < 0.002,
            "{id} rear sag {empty} {full} {restored}"
        );
        let speed = if id == LIGHTBODY_85 { 60. / 3.6 } else { 14. };
        let unloaded = stop(&mut w, h, speed);
        let (mut w, h) = platform(id, false);
        settle(&mut w, h, id, kg);
        let laden = stop(&mut w, h, speed);
        println!(
            "Work ride {id} kg={kg} start_m_s={speed:.2} rear_mm={:.1}/{:.1} stop_m={unloaded:.2}/{laden:.2}",
            empty * 1000.,
            full * 1000.
        );
        assert!(
            unloaded > 5. && laden > unloaded && laden < 45.,
            "{id}: {unloaded}/{laden}"
        );
    }
}

#[test]
fn regional_work_fleet_loaded_split_bump_recovery() {
    for (id, kg) in CASES {
        let (mut w, h) = platform(id, true);
        settle(&mut w, h, id, kg);
        w.vehicles.get_mut("driver").unwrap().brake = 0.;
        w.simulation_time_s = 12.;
        w.bodies[h].set_linvel(Vector::z() * 12., true);
        let mut roll = 0_f32;
        let mut crossed = [false; 2];
        for _ in 0..190 {
            w.step(SIMULATION_DT);
            let rot = w.bodies[h].rotation();
            let up = (rot * Vector::y()).y;
            assert!(up > 0.90, "{id}");
            roll = roll.max((rot * Vector::x()).y.atan2(up).to_degrees().abs());
            for wheel in &w.wheels[&h] {
                let p = wheel.world_center;
                if wheel.grounded && p[0] > 0. && (p[2] - 10.).abs() < 0.9 {
                    crossed[usize::from(!wheel.steer)] = true;
                }
            }
        }
        println!("Work bump {id} peak_roll={roll:.2}");
        assert_eq!(crossed, [true; 2], "{id}");
        assert!(
            roll > 0.01 && roll < 15. && w.wheels[&h].iter().all(|x| x.grounded),
            "{id} roll={roll}"
        );
    }
}

#[test]
fn regional_work_fleet_lightbody_turns_in_both_directions_under_load() {
    let c = workshop_truck_config(LIGHTBODY_85).unwrap();
    assert_eq!((c.mass, c.max_speed, c.engine_force), (1720., 40., 6020.));
    assert!((c.brake_force - 14448.).abs() < 0.01);
    assert_eq!((c.max_steer_angle, c.ackermann), (0.55, 0.8));
    assert!((c.wheel_y + 0.48060).abs() < 1e-5);
    assert_eq!(c.pickup.unwrap().droop_limit, Some(0.125));
    assert_eq!((c.arb_front, c.arb_rear), (15800., 9200.));
    for kg in [0., crate::harbor_delivery::PALLET_KG] {
        let turn = |side: f32| {
            let (mut w, h) = platform(LIGHTBODY_85, false);
            settle(&mut w, h, LIGHTBODY_85, kg);
            w.simulation_time_s = 12.;
            w.vehicles.get_mut("driver").unwrap().brake = 0.;
            w.bodies[h].set_linvel(Vector::z() * 7., true);
            let start = w.bodies[h].translation().x;
            let mut peak = 0_f32;
            for tick in 0..120 {
                let steer = if tick < 60 { side * 0.25 } else { 0. };
                w.vehicles.get_mut("driver").unwrap().steer = steer;
                w.step(SIMULATION_DT);
                assert!((w.bodies[h].rotation() * Vector::y()).y > 0.95);
                for wheel in &w.wheels[&h] {
                    assert!(wheel.compression <= c.suspension_max_length + 1e-4);
                    if wheel.steer {
                        peak = peak.max(wheel.steer_angle.abs());
                    } else {
                        assert_eq!(wheel.steer_angle, 0.);
                    }
                }
            }
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
            assert!((0.04..0.66).contains(&peak));
            w.bodies[h].translation().x - start
        };
        let (left, right) = (turn(1.), turn(-1.));
        println!("Lightbody kg={kg} mirrored lateral offsets {left:.3}/{right:.3}");
        assert!(left * right < -0.01, "no mirrored turn at {kg} kg");
    }
}
