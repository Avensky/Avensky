//! Installed Free Drive regression across the street at the Logan family garage.
use super::*;

const X: f32 = 2980.31;
const SPEED: f32 = 4.5;

#[test]
#[ignore = "requires the pinned private mixed collision pack"]
fn regional_logan_garage_crossing() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let dir = Path::new(&dir);
    let installed = || open(dir, POINT_LOMA_MANIFEST).unwrap();
    let outbound = drive(installed(), 1621., 1673., 0.);
    let inbound = drive(installed(), 1673., 1621., std::f32::consts::PI);
    drive_donax(installed(), false);
    drive_donax(installed(), true);
    println!("\nLogan passes=2 outbound_ticks={outbound} inbound_ticks={inbound}");
}

// Exercise the same controller on the public grade before the installed
// drive adds the garage slab, existing road and surveyed dirt over it.
#[test]
fn regional_logan_block_drive_both_ways() {
    drive(super::tests::palm_fixture(), 1621., 1673., 0.);
    drive(
        super::tests::palm_fixture(),
        1673.,
        1621.,
        std::f32::consts::PI,
    );
}

fn drive((mut w, mut room): (PhysicsWorld, MixedRoom), start: f32, end: f32, yaw: f32) -> usize {
    assert!(room.race && w.native_mixed_ground);
    w.set_combat_allowed(false);

    // Measure each start independently. Stream only the spawn footprint so
    // the normal before_step must load the rest of the crossing as we move.
    let mut keys = room.pins.clone();
    keys.extend(race_pages(X, start, 0., 0.).unwrap());
    room.swap(&mut w, &keys).unwrap();
    let ray = Ray::new(point![X, LOGAN_STREET[1] + 4., start], -Vector::y());
    let (_, hit) = w
        .query_pipeline
        .cast_ray_and_get_normal(
            &w.bodies,
            &w.colliders,
            &ray,
            8.,
            true,
            QueryFilter::only_fixed().exclude_sensors(),
        )
        .expect("no Logan spawn surface");
    let site = [X, ray.origin.y - hit.time_of_impact, start, yaw];
    let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    let h = w
        .spawn_vehicle_at_site("driver".into(), "brz", "red", config, None, Some(site))
        .unwrap();

    // Start on the flat apron, clear of the 10% break in grade. Use
    // ordinary pedal inputs and let the tires spin up with the body.
    let config = w.vehicles["driver"].config;
    let dir_z = (end - start).signum();
    let mut supported_ticks = 0;
    let settle = (2. / SIMULATION_DT) as usize;
    for tick in 0..(24. / SIMULATION_DT) as usize {
        let body = &w.bodies[h];
        let prev = *body.translation();
        let forward = body.rotation() * Vector::z();
        let lateral = (X - prev.x) * forward.z - 5. * dir_z * forward.x;
        let car = w.vehicles.get_mut("driver").unwrap();
        car.steer = (-(2. * config.wheelbase() * lateral).atan2(25. + lateral * lateral)
            / config.max_steer_angle)
            .clamp(-0.3, 0.3);
        let speed = dir_z * body.linvel().z;
        car.powertrain.engine_requested = true;
        car.handbrake = 0.;
        car.throttle = if tick < settle {
            0.
        } else {
            (0.45 * (SPEED - speed)).clamp(0., 1.)
        };
        car.brake = if tick < settle {
            1.
        } else {
            (0.30 * (speed - SPEED)).clamp(0., 1.)
        };

        assert!(room.before_step(&mut w));
        if tick > settle && speed > 0.5 {
            assert!(dir_z * w.bodies[h].linvel().z > 0.);
        }
        w.step(SIMULATION_DT);
        let driven = *w.bodies[h].position();
        room.after_step(&mut w);
        assert!(!room.halted && w.vehicles["driver"].handbrake == 0.);
        assert_eq!(*w.bodies[h].position(), driven, "unexpected recovery");
        let p = driven.translation.vector;
        assert!((p.x - X).abs() < 0.75);
        if tick < settle {
            assert!((p.z - start).abs() < 0.25);
            continue;
        }
        assert!((p.z - prev.z).abs() < 0.4);
        if (1645.0..=1656.0).contains(&p.z) {
            assert!((p.z - prev.z) * dir_z > 0.);
            assert_eq!(wheel_support(&w, config, driven).nearby, 4);
            supported_ticks += 1;
        }
        if (p.z - end) * dir_z >= 0. {
            assert!(supported_ticks > 0);
            return supported_ticks;
        }
    }
    panic!("BRZ did not complete the Logan crossing");
}

#[test]
fn regional_donax_baja_pickup_over_dirt_and_sand_crests() {
    drive_donax(super::tests::palm_fixture(), false);
    drive_donax(super::tests::palm_fixture(), true);
}

// Opposite legs of the approved Donax ribbon. Exercise the actual tagged
// triangles, streaming, spring forces and recovery logic with ordinary inputs.
fn drive_donax((mut w, mut room): (PhysicsWorld, MixedRoom), sand: bool) {
    use crate::loose_surface::Surface;
    let (x, start, finish, yaw, tag) = if sand {
        (6059.158, 15012., 14968., std::f32::consts::PI, Surface::Sand)
    } else {
        (5932., 14950., 15018., 0., Surface::Dirt)
    };
    w.set_combat_allowed(false);
    let mut keys = room.pins.clone();
    keys.extend(race_pages(x, start, 0., 0.).unwrap());
    room.swap(&mut w, &keys).unwrap();
    let ray = Ray::new(point![x, 12., start], -Vector::y());
    let (ground, distance) = w.query_pipeline.cast_ray(
        &w.bodies, &w.colliders, &ray, 8., true, QueryFilter::only_fixed().exclude_sensors(),
    ).expect("missing Donax start");
    assert_eq!(w.colliders[ground].user_data, tag as u128);
    let id = work_fleet::BAJA;
    let base = palm_vehicle_config(id).unwrap();
    let ride = serde_json::json!({
        "height":2, "spring":0, "compression":1, "rebound":1, "front":-1, "rear":-1,
        "tire_setup":{"compound":"all-terrain","pressure":-2}
    });
    let config = crate::vehicle_tuning::regional_ride(base, Some(&ride)).unwrap();
    let site = [x, 12. - distance, start, yaw];
    let h = w.spawn_vehicle_at_site("driver".into(), id, "red", config, None, Some(site)).unwrap();
    w.vehicles.get_mut("driver").unwrap().tires.aired_down = sand;
    let dir = (finish - start).signum();
    let settle = (2. / SIMULATION_DT) as usize;
    let mut high = site[1];
    let mut supported = 0;
    for tick in 0..(26. / SIMULATION_DT) as usize {
        let body = &w.bodies[h];
        let prev = *body.translation();
        let forward = body.rotation() * Vector::z();
        let lateral = (x - prev.x) * forward.z - 5. * dir * forward.x;
        let speed = dir * body.linvel().z;
        let car = w.vehicles.get_mut("driver").unwrap();
        car.powertrain.engine_requested = true;
        car.handbrake = 0.;
        car.steer = (-(2. * config.wheelbase() * lateral).atan2(25. + lateral * lateral)
            / config.max_steer_angle).clamp(-0.35, 0.35);
        car.throttle = if tick < settle { 0. } else { (0.55 * (6. - speed)).clamp(0., 1.) };
        car.brake = if tick < settle { 1. } else { (0.25 * (speed - 6.)).clamp(0., 1.) };
        assert!(room.before_step(&mut w));
        w.step(SIMULATION_DT);
        let driven = *w.bodies[h].position();
        room.after_step(&mut w);
        assert!(!room.halted);
        assert_eq!(*w.bodies[h].position(), driven, "unexpected Donax recovery");
        let pos = driven.translation.vector;
        assert!((pos.x - x).abs() < 2. && (pos.z - prev.z).abs() < 0.5);
        assert!((driven.rotation * Vector::y()).y > 0.85);
        if tick < settle { continue; }
        high = high.max(pos.y - config.nominal_chassis_y(0.));
        if w.wheels[&h].iter().all(|wheel| wheel.grounded) { supported += 1; }
        if (pos.z - finish) * dir >= 0. {
            assert!(high > site[1] + 1.5, "missed the crest");
            assert!(supported * 2 > tick - settle, "lost wheel contact");
            assert_eq!(w.vehicles["driver"].config.tire_setup.cold_pressure_percent(), 80);
            return;
        }
    }
    panic!("Baja pickup did not clear the Donax crest, sand={sand}");
}
