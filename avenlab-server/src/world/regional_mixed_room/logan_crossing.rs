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
