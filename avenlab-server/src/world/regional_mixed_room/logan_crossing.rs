//! Installed Free Drive regression across the street at the Logan family garage.
use super::*;

const X: f32 = 2980.31;
const SPEED: f32 = 6.;

#[test]
#[ignore = "requires the pinned private mixed collision pack"]
fn regional_logan_garage_crossing() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let dir = Path::new(&dir);
    let outbound = drive(dir, 1638., 1673., 0.);
    let inbound = drive(dir, 1673., 1638., std::f32::consts::PI);
    println!("\nLogan passes=2 outbound_ticks={outbound} inbound_ticks={inbound}");
}

fn drive(dir: &Path, start: f32, end: f32, yaw: f32) -> usize {
    let (mut w, mut room) = open(dir, POINT_LOMA_MANIFEST).unwrap();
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

    let car = w.vehicles.get_mut("driver").unwrap();
    car.powertrain.engine_requested = true;
    car.brake = 1.;
    car.handbrake = 0.;
    for _ in 0..60 {
        assert!(room.before_step(&mut w));
        w.step(SIMULATION_DT);
        room.after_step(&mut w);
        assert!(!room.halted && w.vehicles["driver"].handbrake == 0.);
    }
    assert!((w.bodies[h].translation().z - start).abs() < 0.25);

    // Give the car one initial velocity. Corrections from here are driver
    // inputs only, so a residency stop or recovery cannot be masked.
    let dir_z = (end - start).signum();
    w.vehicles.get_mut("driver").unwrap().brake = 0.;
    w.bodies[h].set_linvel(vector![0., 0., dir_z * SPEED], true);
    let mut supported_ticks = 0;
    for _ in 0..(12. / SIMULATION_DT) as usize {
        let body = &w.bodies[h];
        let prev = *body.translation();
        let forward = body.rotation() * Vector::z();
        let lateral = (X - prev.x) * forward.z - 5. * dir_z * forward.x;
        let car = w.vehicles.get_mut("driver").unwrap();
        car.steer = (-(2. * config.wheelbase() * lateral).atan2(25. + lateral * lateral)
            / config.max_steer_angle)
            .clamp(-0.3, 0.3);
        car.throttle = (0.35 * (SPEED - dir_z * body.linvel().z)).clamp(0., 0.25);

        assert!(room.before_step(&mut w));
        assert!(dir_z * w.bodies[h].linvel().z > 0.);
        w.step(SIMULATION_DT);
        let driven = *w.bodies[h].position();
        room.after_step(&mut w);
        assert!(!room.halted && w.vehicles["driver"].handbrake == 0.);
        assert_eq!(*w.bodies[h].position(), driven, "unexpected recovery");
        let p = driven.translation.vector;
        assert!((p.x - X).abs() < 0.75);
        assert!((p.z - prev.z) * dir_z > 0. && (p.z - prev.z).abs() < 0.4);
        if (1645.0..=1656.0).contains(&p.z) {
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
