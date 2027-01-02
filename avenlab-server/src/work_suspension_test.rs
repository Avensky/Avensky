use super::*;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::vehicle_setup::{LIGHTBODY_85, S730, SHVAN, TACTICAL_44, VALLEY_32, VITO, staging_fleet_config, workshop_truck_config};

const CASES: [(&str, f32); 13] = [
    ("stage-city-bus", 450.), // six online rider slots
    ("stage-garbage-truck", 2500.),
    ("stage-heavy-truck-01", 3500.),
    ("stage-heavy-truck-02", 2700.),
    ("stage-heavy-truck-03", 1200.),
    ("stage-medium-truck", 1600.),
    ("stage-van", 600.),
    (LIGHTBODY_85, crate::harbor_delivery::PALLET_KG),
    (VALLEY_32, 400.), // occupants and service gear
    (TACTICAL_44, 1000.), // crew and equipment
    (VITO, 450.), // simulated occupants, patient and equipment
    (SHVAN, 500.),
    (S730, 2400.), // vertical ballast at the fifth wheel, no trailer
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
    w.align_semi(h, *w.bodies[h].position());
    let v = w.vehicles.get_mut("driver").unwrap();
    v.powertrain.engine_requested = true;
    v.brake = 1.;
    (w, h)
}

fn settle(w: &mut PhysicsWorld, h: RigidBodyHandle, id: &str, kg: f32) -> f32 {
    let c = w.vehicles["driver"].config;
    let p = &PROFILES[id];
    if !w.set_semi_load(h, c, kg) {
        w.bodies[h].set_additional_mass_properties(c.work_load_mass(kg), true);
        w.bodies[h].recompute_mass_properties_from_colliders(&w.colliders);
    }
    for _ in 0..180 {
        w.step(SIMULATION_DT);
    }
    let wheels = &w.wheels[&h];
    let trailer = w.semis.get(&h).map_or(0., |&d| w.bodies[d].mass());
    assert!((w.bodies[h].mass() + trailer - (c.mass + kg)).abs() < 0.02, "{id}");
    // The Shvan has only 20 mm of compression at curb height. Require
    // a third of that stroke to remain with the simulated kit on board.
    let reserve = if id == SHVAN { 0.007 } else { 0.020 };
    assert!(
        wheels
            .iter()
            .all(|x| x.grounded && x.compression < c.suspension_max_length - reserve),
        "{id} {kg} reserve {reserve} strokes {:?}", wheels.iter().map(|x| x.compression).collect::<Vec<_>>()
    );
    let front = wheels[..2].iter().map(|x| x.normal_force).sum::<f32>();
    let total = wheels.iter().map(|x| x.normal_force).sum::<f32>();
    let steer_share = if w.semis.contains_key(&h) { 0. } else { p.load_front };
    let split = (p.front * c.mass + kg * steer_share) / (c.mass + kg);
    assert!(
        (front / total - split).abs() < 0.025,
        "{id} {kg}: {} vs {split}",
        front / total
    );
    let (damping, bias) = c.work_response(c.mass + kg);
    assert!((bias - (split + 0.10).clamp(0.42, 0.69)).abs() < 1e-5);
    if kg == 0. {
        assert_eq!(damping, [1., 1.]);
        assert!(
            wheels
                .iter()
                .all(|x| (x.compression - c.suspension_sag).abs() < 0.008),
            "{id} sag {} strokes {:?}", c.suspension_sag, wheels.iter().map(|x| x.compression).collect::<Vec<_>>()
        );
    } else {
        if w.semis.contains_key(&h) {
            assert_eq!(damping[0], 1.);
        } else {
            assert!(damping[0] > 1.);
        }
        assert!(damping[1] > 1.);
    }
    0.5 * (wheels[2].compression + wheels[3].compression)
}

fn stop(w: &mut PhysicsWorld, h: RigidBodyHandle, speed: f32) -> f32 {
    w.simulation_time_s = 12.;
    let start = w.bodies[h].translation().z;
    w.bodies[h].set_linvel(Vector::z() * speed, true);
    if let Some(&d) = w.semis.get(&h) { w.bodies[d].set_linvel(Vector::z() * speed, true); }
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
        let speed = if matches!(id, LIGHTBODY_85 | VALLEY_32 | TACTICAL_44 | S730 | VITO | SHVAN) { 60. / 3.6 } else { 14. };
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
        if let Some(&d) = w.semis.get(&h) { w.bodies[d].set_linvel(Vector::z() * 12., true); }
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
        assert_eq!(crossed, [true; 2], "{id} position {:?}", w.bodies[h].translation());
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

#[test]
fn regional_work_fleet_semi_drive_axle_stays_loaded_under_service_braking() {
    for id in ["stage-heavy-truck-01", "stage-semi-truck-white-trailer"] {
        let (mut w, h) = platform(id, false);
        let deck = w.semis[&h];
        for _ in 0..120 { w.step(SIMULATION_DT); }
        w.vehicles.get_mut("driver").unwrap().brake = 0.6;
        w.simulation_time_s = 12.;
        for body in [h, deck] { w.bodies[body].set_linvel(Vector::z() * 14., true); }
        let start = w.bodies[h].translation().z;
        let mut min_load = f32::INFINITY;
        for _ in 0..420 {
            w.step(SIMULATION_DT);
            let drive = &w.wheels[&h][2..4];
            for wheel in drive {
                min_load = min_load.min(wheel.normal_force);
                assert!(wheel.grounded && wheel.normal_force > 100., "{id} drive load {min_load}");
            }
            if [h, deck].iter().all(|&b| w.bodies[b].linvel().norm() < 0.3) { break; }
        }
        let distance = w.bodies[h].translation().z - start;
        println!("Semi stop {id} min_drive_n={min_load:.1} stop_m={distance:.2}");
        assert!((5.0..45.0).contains(&distance), "{id} {distance}");
        assert!([h, deck].iter().all(|&b| w.bodies[b].linvel().norm() < 0.3), "{id}");
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded), "{id}");
    }
}

#[test]
fn regional_work_fleet_articulated_semi_corners_backs_and_recovers() {
    for id in ["stage-heavy-truck-01", "stage-semi-truck-white-trailer"] {
        for speed in [6., -4.] {
            let (mut w, h) = platform(id, false);
            let c = w.vehicles["driver"].config;
            let pin = c.kingpin().unwrap();
            let deck = w.semis[&h];
            let count = (w.bodies.len(), w.colliders.len(), w.joints.len());
            for _ in 0..120 { w.step(SIMULATION_DT); }
            assert!((w.bodies[h].mass() + w.bodies[deck].mass() - c.mass).abs() < 0.02);
            let start = *w.bodies[h].position();
            let driver = w.vehicles.get_mut("driver").unwrap();
            driver.brake = 0.;
            driver.steer = 0.52;
            for body in [h, deck] { w.bodies[body].set_linvel(Vector::z() * speed, true); }
            let mut peak = 0_f32;
            let mut gap = 0_f32;
            for _ in 0..75 {
                w.step(SIMULATION_DT);
                let cab = w.bodies[h].position();
                let van = w.bodies[deck].position();
                gap = gap.max((cab * pin - van * pin).norm());
                let relative = cab.rotation.inverse() * van.rotation * Vector::z();
                peak = peak.max(relative.x.atan2(relative.z).abs().to_degrees());
                for (i, wheel) in w.wheels[&h].iter().enumerate().skip(4) {
                    assert!(!wheel.drive, "{id} passive wheel {i}");
                    let p = van.inverse_transform_point(&Point::from(wheel.world_center));
                    assert!((p.x - wheel.offset.x).abs() < 0.005 && (p.z - wheel.offset.z).abs() < 0.005,
                        "{id} hub {i} detached");
                }
            }
            println!("Semi {id} start_mps={speed} yaw_deg={peak:.2} pin_gap_m={gap:.5}");
            assert!(peak > 1. && peak < 67., "{id} {speed} articulation {peak}");
            assert!(gap < 0.04, "{id} pin gap {gap}");
            assert!((w.bodies[h].translation().z - start.translation.z)*speed.signum() > 0.5);
            w.relocate_vehicle("driver", start);
            assert_eq!(w.bodies[h].position(), w.bodies[deck].position());
            assert_eq!(w.bodies[deck].linvel().norm(), 0.);
            w.configure_vehicle_for_player("driver", crate::vehicle_setup::BRZ).unwrap();
            assert!(!w.bodies.contains(deck) && !w.semis.contains_key(&h));
            assert_eq!(w.joints.len() + 1, count.2);
            w.configure_vehicle_for_player("driver", c).unwrap();
            assert_eq!((w.bodies.len(), w.colliders.len(), w.joints.len()), count);
            let second = w.semis[&h];
            w.despawn_vehicle_for_player("driver");
            assert!(!w.bodies.contains(second) && !w.semis.contains_key(&h));
            assert_eq!(w.joints.len() + 1, count.2);
        }
    }
}

#[test]
fn regional_work_fleet_valley_32_drives_both_axles_and_brakes_under_load() {
    let (w, h) = platform(VALLEY_32, false);
    let c = w.vehicles["driver"].config;
    assert_eq!((c.mass, c.max_speed, c.engine_force), (2180., 48., 9265.));
    assert_eq!(c.wheels, 4);
    assert!(c.pickup.unwrap().independent_rear);
    // Independent wheel motion must not install the Tacoma's larger collider.
    let hull = crate::road_hulls::shape(&c);
    assert_eq!(hull.as_cuboid().unwrap().half_extents, Vector::from(c.chassis_half_extents));
    assert!((c.nominal_chassis_y(0.) + hull.compute_local_aabb().mins.y - 0.220).abs() < 1e-5);
    assert!((c.wheelbase() - 2.860072).abs() < 1e-5);
    assert!((c.nominal_chassis_y(0.) - 0.983433).abs() < 1e-5);
    assert!(c.kingpin().is_none());
    check_loaded_awd(w, h, VALLEY_32, 400.);
}

#[test]
fn regional_work_fleet_tactical_44_drives_both_axles_and_brakes_under_load() {
    let (w, h) = platform(TACTICAL_44, false);
    let c = w.vehicles["driver"].config;
    assert_eq!((c.mass, c.max_speed, c.engine_force, c.brake_force), (6800., 34., 22100., 54400.));
    assert_eq!(c.wheels, 4);
    assert!(!c.pickup.unwrap().independent_rear);
    assert!(c.kingpin().is_none());
    assert!((c.wheelbase() - 4.28475).abs() < 1e-5);
    assert!((c.nominal_chassis_y(0.) - 1.644555).abs() < 1e-5);
    check_loaded_awd(w, h, TACTICAL_44, 1000.);
}

fn check_loaded_awd(mut w: PhysicsWorld, h: RigidBodyHandle, id: &str, kg: f32) {
    let c = w.vehicles["driver"].config;
    let empty = settle(&mut w, h, id, 0.);
    let loaded = settle(&mut w, h, id, kg);
    let front = (w.wheels[&h][0].compression + w.wheels[&h][1].compression) * 0.5;
    assert!(loaded > front && front > empty);
    let (damping, bias) = c.work_response(c.mass + kg);
    assert!(damping[1] > damping[0] && bias < c.work_response(c.mass).1);

    // Exercise the transfer case through a real throttle launch. Unlike the
    // fixed-speed comparison above, no initial velocity is injected.
    w.simulation_time_s = 12.;
    let start = w.bodies[h].translation().z;
    let mut awd = false;
    for _ in 0..180 {
        let driver = w.vehicles.get_mut("driver").unwrap();
        driver.brake = 0.;
        driver.throttle = 1.;
        w.step(SIMULATION_DT);
        awd |= w.wheels[&h].iter().all(|wheel| wheel.drive && wheel.grounded);
        if w.bodies[h].linvel().z > 10. { break; }
    }
    assert!(awd);
    let at_brake = w.bodies[h].translation().z;
    let speed = w.bodies[h].linvel().z;
    assert!(at_brake > start + 1. && speed > 4.);
    let driver = w.vehicles.get_mut("driver").unwrap();
    driver.throttle = 0.;
    driver.brake = 1.;
    for _ in 0..240 {
        w.step(SIMULATION_DT);
        if w.bodies[h].linvel().z.abs() < 0.3 { break; }
    }
    let distance = w.bodies[h].translation().z - at_brake;
    println!("{id} loaded launch {speed:.2} m/s, braking {distance:.2} m");
    assert!(w.bodies[h].linvel().z.abs() < 0.4);
    assert!(distance > 0. && distance < speed * speed / 8. + 1.);
    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
}

#[test]
fn regional_work_fleet_s730_uses_its_drive_axle_and_fitted_travel() {
    let id = S730;
    let (mut w, h) = platform(id, false);
    let c = w.vehicles["driver"].config;
    assert_eq!((c.wheels, c.mass, c.max_speed), (4, 8300., 28.));
    assert!(c.kingpin().is_none() && !w.semis.contains_key(&h));
    assert!(!c.all_terrain_tires && !c.pickup.unwrap().independent_rear);
    assert!((c.wheelbase() - 3.690522).abs() < 1e-5);
    // A simulated vertical load at the measured plate, not a tow rating.
    let ballast = 2400.;
    let pin = c.work_payload(ballast).unwrap().local_com;
    assert!((pin.z + 1.736783).abs() < 1e-5 && (pin.y + c.nominal_chassis_y(0.) - 1.2).abs() < 1e-5);
    let empty = settle(&mut w, h, id, 0.);
    let rear = settle(&mut w, h, id, ballast);
    let front = w.wheels[&h][0].compression;
    assert!(rear > front && front > empty);
    assert!(c.work_response(c.mass + ballast).1 < c.work_response(c.mass).1);

    w.simulation_time_s = 12.;
    let start = w.bodies[h].translation().z;
    let mut min_drive = f32::INFINITY;
    for tick in 0..540 {
        let v = w.vehicles.get_mut("driver").unwrap();
        v.brake = if tick < 240 { 0. } else { 1. };
        v.throttle = 1. - v.brake;
        w.step(SIMULATION_DT);
        for (i, wheel) in w.wheels[&h].iter().enumerate() {
            assert_eq!(wheel.steer, i < 2);
            assert_eq!(wheel.drive, i >= 2);
            assert!(wheel.grounded && (0.0..=0.1451).contains(&wheel.compression));
            if i >= 2 { min_drive = min_drive.min(wheel.normal_force); }
        }
        if tick == 239 {
            println!("S730 loaded launch {:.2} m/s", w.bodies[h].linvel().z);
            assert!(w.bodies[h].linvel().z > 5.);
        }
        if tick > 240 && w.bodies[h].linvel().z.abs() < 0.3 { break; }
    }
    assert!(w.bodies[h].translation().z > start + 5.);
    assert!(min_drive > 100. && w.bodies[h].linvel().norm() < 0.4);
    println!("S730 minimum driven wheel load {min_drive:.1} N");
}

#[test]
fn regional_work_fleet_s730_mirrors_full_lock_inside_swept_arch() {
    let turn = |side: f32| {
        let (mut w, h) = platform(S730, false);
        settle(&mut w, h, S730, 0.);
        w.vehicles.get_mut("driver").unwrap().steer = side;
        w.simulation_time_s = 12.;
        for _ in 0..90 { w.step(SIMULATION_DT); }
        let mut peak = 0_f32;
        w.vehicles.get_mut("driver").unwrap().brake = 0.;
        w.bodies[h].set_linvel(Vector::z() * 5., true);
        for _ in 0..90 {
            w.step(SIMULATION_DT);
            for wheel in &w.wheels[&h] {
                if wheel.steer { peak = peak.max(wheel.steer_angle.abs().to_degrees()); }
                else { assert_eq!(wheel.steer_angle, 0.); }
            }
        }
        println!("S730 side={side} peak steer={peak:.3} deg");
        assert!((20.0..=30.0).contains(&peak));
        w.bodies[h].translation().x
    };
    assert!(turn(-1.) * turn(1.) < -0.01);
}

#[test]
fn regional_work_fleet_ambulance_springs_keep_both_stops_for_every_detent() {
    for (id, bump, lower_step) in [(VITO, 0.040, 0.010), (SHVAN, 0.020, 0.005)] {
        let base = workshop_truck_config(id).unwrap();
        for height in -2..=2 {
            for spring in -2..=2 {
                let r = serde_json::json!({"height":height,"spring":spring});
                let c = crate::vehicle_tuning::regional_ride(base, Some(&r)).unwrap();
                let lift = c.nominal_chassis_y(0.) - base.nominal_chassis_y(0.);
                let available = c.suspension_max_length - c.suspension_sag;
                let expected = height as f32 * if height < 0 { lower_step } else { 0.01 };
                assert!((lift - expected).abs() < 1e-6, "{id} {r}");
                assert!(available >= 0.00999 && (available - lift - bump).abs() < 1e-6, "{id} {r}");
                assert!(c.suspension_sag + lift <= 0.09501, "{id} {r}");
            }
        }
    }
}

#[test]
fn regional_work_fleet_loaded_ambulances_steer_and_brake_within_their_arch_limits() {
    for (id, kg, lock, bump) in [(VITO, 450., 30., 0.040), (SHVAN, 500., 25., 0.020)] {
        let turn = |side: f32| {
            let (mut w, h) = platform(id, false);
            let c = w.vehicles["driver"].config;
            assert_eq!(c.pickup.unwrap().independent_rear, id == VITO);
            assert!(c.kingpin().is_none() && !c.all_terrain_tires);
            let loaded = settle(&mut w, h, id, kg);
            assert!(loaded < c.suspension_max_length);
            w.simulation_time_s = 12.;
            w.vehicles.get_mut("driver").unwrap().steer = side;
            for _ in 0..90 { w.step(SIMULATION_DT); }
            let mut peak = 0_f32;
            let mut rise = [0_f32; 2];
            let mut speed = 0_f32;
            for tick in 0..300 {
                let v = w.vehicles.get_mut("driver").unwrap();
                v.brake = if tick < 165 { 0. } else { 1. };
                v.throttle = 1. - v.brake;
                if tick == 100 { v.steer = 0.; }
                w.step(SIMULATION_DT);
                speed = speed.max(w.bodies[h].linvel().norm());
                for (i, wheel) in w.wheels[&h].iter().enumerate() {
                    assert_eq!(wheel.drive, i >= 2);
                    assert_eq!(wheel.steer, i < 2);
                    peak = peak.max(wheel.steer_angle.abs().to_degrees());
                    let dy = wheel.compression - c.suspension_sag;
                    rise[i / 2] = rise[i / 2].max(dy);
                    assert!(wheel.grounded && (-0.0951..=bump + 0.0001).contains(&dy), "{id} {i} {dy}");
                }
            }
            println!("{id} load={kg} side={side} steer={peak:.3} speed={speed:.2} front/rear={rise:?}");
            assert!((lock * 0.85..=lock).contains(&peak), "{id}: {peak}");
            assert!(speed > 3. && w.bodies[h].linvel().norm() < 0.4, "{id}");
            w.bodies[h].translation().x
        };
        assert!(turn(-1.) * turn(1.) < -0.01, "{id}");
    }
}

#[test]
fn regional_work_fleet_commercial_empty_and_loaded_braking() {
    // Native replay uses the current articulated rig and actual payload mass
    // distribution rather than the old single rigid-body pallet approximation.
    // The packed white semi has no cargo contract; test it empty only.
    // Select the reviewed commercial profiles positively. New shared CASES
    // (e.g. Tactical Transport) own independent replays, not this calibration.
    let loaded = [
        "stage-city-bus",
        "stage-garbage-truck",
        "stage-heavy-truck-01",
        "stage-heavy-truck-02",
        "stage-heavy-truck-03",
        "stage-medium-truck",
        "stage-van",
    ].into_iter().map(|id| {
        let mut rows = CASES.into_iter().filter(|(case_id, _)| *case_id == id);
        let row = rows.next().expect("reviewed commercial payload missing");
        assert!(rows.next().is_none(), "duplicate commercial payload {id}");
        row
    });
    for (id, kg) in loaded.chain([("stage-semi-truck-white-trailer", 0.)]) {
        for load in [0., kg] {
            let (mut w, h) = platform(id, false);
            let c = w.vehicles["driver"].config;
            if c.pickup.unwrap().work.is_some() {
                settle(&mut w, h, id, load);
            } else {
                for _ in 0..180 { w.step(SIMULATION_DT); }
            }
            let deck = w.semis.get(&h).copied();
            let mass = w.bodies[h].mass() + deck.map_or(0., |d| w.bodies[d].mass());
            assert!((mass - c.mass - load).abs() < 0.02, "{id}");
            w.simulation_time_s = 12.;
            w.vehicles.get_mut("driver").unwrap().brake = 1.;
            let speed = 10.;
            w.bodies[h].set_linvel(Vector::z() * speed, true);
            if let Some(d) = deck { w.bodies[d].set_linvel(Vector::z() * speed, true); }
            let start = w.bodies[h].translation().z;
            let mut min_up = 1.0_f32;
            for _ in 0..420 {
                w.step(SIMULATION_DT);
                min_up = min_up.min((w.bodies[h].rotation() * Vector::y()).y);
                if let Some(d) = deck { min_up = min_up.min((w.bodies[d].rotation() * Vector::y()).y); }
                if w.bodies[h].linvel().norm() < 0.25 &&
                    deck.is_none_or(|d| w.bodies[d].linvel().norm() < 0.25) { break; }
            }
            let distance = w.bodies[h].translation().z - start;
            println!("Commercial stop {id} load={load:.0} mass={mass:.0} start={speed:.1} stop={distance:.2} up={min_up:.3}");
            assert!(w.bodies[h].linvel().norm() < 0.3 && min_up > 0.90, "{id}");
            assert!(deck.is_none_or(|d| w.bodies[d].linvel().norm() < 0.3), "{id}");
            assert!((0.0..28.0).contains(&distance), "{id} {distance}");
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded), "{id}");
        }
    }
}
