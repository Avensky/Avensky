//! Drive the registered truck with native tire forces and collision geometry.
use super::*;

// Compare the registered Baja with and without landing damping on a
// single support slab. No map, imported model or saved setup is required.
#[test]
fn bottomed_road_fleet_tacoma_baja_lands_with_stroke_in_reserve() {
    let id = "review-tacoma-baja";
    let registered = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    assert!(registered.pickup.unwrap().landing_damper);
    assert_eq!(registered.suspension_max_length, 0.280);
    assert_eq!(registered.suspension_sag, 0.125);
    assert_eq!(registered.wheel_radius, 0.470);
    assert_eq!((registered.front_track_width, registered.rear_track_width), (1.980, 1.980));
    assert_eq!((registered.front_axle_z, registered.rear_axle_z), (1.63444, -1.63444));
    assert!(registered.pickup.unwrap().independent_rear);
    assert!((registered.nominal_chassis_y(0.) - 1.2383).abs() < 1e-5);
    for other in [
        crate::vehicle_setup::SIERRA,
        crate::vehicle_setup::staging_fleet_config("review-tacoma-trd-pro-2024").unwrap(),
    ] {
        assert!(!other.pickup.unwrap().landing_damper);
    }
    drop_sweep(id, registered, false);
}

#[test]
fn bottomed_road_fleet_baja_lifted_lands_on_level_and_angled_approaches() {
    let id = "review-tacoma-baja";
    let base = crate::world::regional_mixed_room::palm_vehicle_config(id).unwrap();
    let ride = serde_json::json!({
        "height":2, "spring":0, "compression":1, "rebound":1, "front":-1, "rear":-1,
        "tire_setup":{"compound":"all-terrain"}
    });
    let fitted = crate::vehicle_tuning::regional_ride(base, Some(&ride)).unwrap();
    assert!((fitted.suspension_sag - 0.135).abs() < 1e-6);
    assert!((fitted.suspension_max_length - 0.310).abs() < 1e-6);
    assert_eq!(fitted.tire_setup, crate::vehicle_tuning::TireSetup::ALL_TERRAIN);
    drop_sweep(id, fitted, true);
}

fn drop_sweep(id: &str, registered: crate::vehicle_state::VehicleConfig, fitted: bool) {
    let shape = crate::road_hulls::shape(&registered);
    let ground = 30.;
    let rest = registered.nominal_chassis_y(ground);
    let mut failed = Vec::new();
    // Existing trace consumers expect only the stock truck.
    let record = !fitted && std::env::var_os("AVENSKY_BAJA_TRACE").is_some();
    for (label, mph, height, pitch, roll, steer) in [
        ("level", 0., 0.45, 0., 0., 0.),
        ("running", 45., 0.75, 0., 0., 0.),
        ("nose", 35., 0.60, 5., 0., 0.),
        ("tail", 35., 0.60, -5., 0., 0.),
        ("left", 30., 0.55, 0., 6., 0.),
        ("right", 30., 0.55, 0., -6., 0.),
        ("bank-l", 0., 0.55, 0., 10., 0.),
        ("bank-r", 0., 0.55, 0., -10., 0.),
        ("diag-l", 0., 0.75, 8., 8., 0.),
        ("diag-r", 0., 0.75, 8., -8., 0.),
        ("back-l", 0., 0.75, -8., 8., 0.),
        ("back-r", 0., 0.75, -8., -8., 0.),
        ("turn-l", 30., 0.50, 3., 4., 0.25),
        ("turn-r", 30., 0.50, 3., -4., -0.25),
        ("fast-l", 45., 0.50, 3., 4., 0.15),
        ("fast-r", 45., 0.50, 3., -4., -0.15),
    ].into_iter().chain([
        ("launch", registered.max_speed * MPH, 0.20, 0., 0., 0.),
        ("launch-l", registered.max_speed * MPH, 0.33, 3., 4., 0.),
        ("launch-r", registered.max_speed * MPH, 0.33, 3., -4., 0.),
    ].into_iter().filter(|_| fitted)) {
        let launch = label.starts_with("launch");
        if !fitted && matches!(label, "fast-l" | "fast-r") {
            continue;
        }
        // Compare at the usual 60 Hz, then sample every 120 Hz
        // step as well so an intervening hard stop cannot disappear.
        // The 480 Hz bank sweep catches a brief gap at full droop
        // between the normal 120 Hz suspension samples.
        for (valve, rate) in [(false, 1), (true, 1), (true, 2), (true, 8)] {
            if rate == 8 && !matches!(label, "bank-l" | "bank-r") {
                continue;
            }
            // Reproduce the original hard-stop control on the unmodified truck.
            if !valve && (fitted || !matches!(label, "running" | "diag-l" | "diag-r")) {
                continue;
            }
            let mut c = registered;
            c.pickup.as_mut().unwrap().landing_damper = valve;
            let mut w = PhysicsWorld::new();
            w.colliders.insert(
                ColliderBuilder::cuboid(60., 0.25, if launch { 300. } else { 180. })
                    .translation(vector![0., ground - 0.25, 0.])
                    .user_data(crate::weather::pavement::PAVEMENT_TAG)
                    .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                    .build(),
            );
            let h =
                w.spawn_vehicle_at_site("p".into(), id, "red", c, None, Some([0., ground, 0., 0.])).unwrap();
            w.vehicle_health.get_mut("p").unwrap().spawn_protection_s = 0.;
            let pose = Isometry::translation(0., rest + height, 0.)
                * Rotation::from_euler_angles(f32::to_radians(pitch), 0., f32::to_radians(roll));
            w.bodies[h].set_position(pose, true);
            // At the speed limiter launch clear of the tire rays with the
            // takeoff impulse already applied. No correction after launch.
            let takeoff = if launch { 2.3 } else { 0. };
            w.bodies[h].set_linvel(vector![0., takeoff, mph / MPH], true);
            w.bodies[h].set_angvel(Vector::zeros(), true);
            let mut gap = f32::INFINITY;
            let mut first = None;
            let mut last_loss = 0;
            let mut peak = 0_f32;
            let mut load = 0_f32;
            let mut accel = 0_f32;
            let mut up = 1_f32;
            let dt = DT / rate as f32;
            let mut loaded = 0;
            for tick in 0..240 * rate {
                w.vehicles.get_mut("p").unwrap().steer = if tick < 36 * rate { steer } else { 0. };
                let vy = w.bodies[h].linvel().y;
                w.step(dt);
                check_hubs(id, &w, h);
                let body = &w.bodies[h];
                let wheels = &w.wheels[&h];
                if record && valve && rate == 2 && tick < 135 {
                    let q = body.rotation();
                    let row = json!({"case":label, "step":tick+1, "oy":body.translation().y-ground,
                        "q":[q.i,q.j,q.k,q.w], "w":wheels.iter().map(|t| json!({"touch":t.grounded,
                        "mm":(t.compression-c.suspension_sag)*1000., "steer":t.steer_angle,
                        "r":t.world_rotation})).collect::<Vec<_>>()});
                    println!("REPLAY {row}");
                }
                let contacts = wheels.iter().filter(|wheel| wheel.grounded).count();
                if contacts > 0 {
                    first.get_or_insert(tick);
                }
                if contacts < 4 {
                    last_loss = tick;
                }
                loaded =
                    if wheels.iter().all(|w| w.grounded && w.normal_force > 100.) { loaded + 1 } else { 0 };
                up = up.min((body.rotation() * Vector::y()).y);
                let [x, y, z] = c.chassis_com_offset;
                let hull = body.position() * Isometry::translation(x, y, z);
                gap = gap.min(shape.compute_aabb(&hull).mins.y - ground);
                accel = accel.max((body.linvel().y - vy) / (dt * 9.81));
                for wheel in wheels {
                    if valve && wheel.grounded {
                        // On the flat slab a contacting tire sits a radius
                        // above the plane, independent of pitch and roll.
                        let [x, _, z, _] = wheel.world_rotation;
                        assert!(
                            (wheel.world_center[1] - ground - wheel.radius).abs() <= 0.0021,
                            "{label}: hub outside contact tolerance at tick {tick}"
                        );
                        assert!(x.abs() + z.abs() < 0.001, "{label}: wheel inherited body tilt");
                    }
                    assert!((0.0..=c.suspension_max_length).contains(&wheel.compression));
                    assert!(wheel.normal_force.is_finite() && wheel.normal_force >= 0.);
                    peak = peak.max(wheel.compression);
                    load = load.max(wheel.normal_force);
                }
                assert!(body.linvel().iter().chain(body.angvel().iter()).all(|v| v.is_finite()));
            }
            let body = &w.bodies[h];
            let reserve = c.suspension_max_length - peak;
            println!(
                "BAJA {label} {mph} MPH valve={valve} hz={} first={first:?} last_loss={last_loss} gap_mm={:.2} reserve_mm={:.2} wheel_lb={:.0} up_g={accel:.2} upright={up:.4} fitted={fitted}",
                rate * 60,
                gap * 1000.,
                reserve * 1000.,
                load / 4.44822
            );
            assert_eq!(w.vehicle_health["p"].road_wear.suspension_flags(4), 0,
                "{label}: a clean touchdown bent a mount");
            if !valve {
                assert!(reserve < 0.005, "{label}: control did not reproduce a hard landing");
                continue;
            }
            assert!(loaded >= 60 * rate, "{label}: unstable tire support");
            assert!(first.is_some_and(|n| (2 * rate..=90 * rate).contains(&n)), "{label}: touchdown");
            assert!(last_loss < 180 * rate && up > 0.94, "{label}: unstable");
            assert!(body.translation().y + c.chassis_floor_y() - ground > 0.15);
            assert!(
                (body.translation().y - rest).abs() < 0.035 && body.linvel().y.abs() < 0.1,
                "{label}: settle"
            );
            if mph > 0. {
                assert!(body.translation().z > 15., "{label}: stalled");
            }
            if gap < 0.05
                || reserve < 0.005
                || peak <= c.suspension_sag
                || load > 8500. * 4.44822
                || accel > 5.5
            {
                failed.push((label, rate, gap, reserve, load, accel));
            }
        }
    }
    assert!(failed.is_empty(), "Baja landing failures {failed:?}");
}

// Fixed, non-playable suspension bench. Only set speed once, so a loss of
// momentum, missed pad or unsettled axle cannot pass by teleporting the truck.
#[test]
fn bottomed_road_fleet_baja_repeated_crests_and_crossed_axles() {
    const N: usize = 5;
    const FLOOR: f32 = 30.;
    const FIRST: f32 = 6.;
    let id = "review-tacoma-baja";
    let c = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    let shape = crate::road_hulls::shape(&c);
    let dt = DT / 2.;
    let rest = c.nominal_chassis_y(FLOOR);
    let [x, y, z] = c.chassis_com_offset;
    let offset = Isometry::translation(x, y, z);

    // Opposite pads one wheelbase apart twist the two axles simultaneously.
    // The wide rows separate front and rear impacts by half a cycle.
    for (mph, lead) in [(14., -1_f32), (14., 1.), (30., 0.), (45., 0.)] {
        let crossed = lead != 0.;
        let pitch = c.wheelbase() * if crossed { 1. } else { 2. };
        let rise = if crossed { 0.052 } else { 0.066 };
        let side = |i: usize| if i % 2 == 0 { lead } else { -lead };
        let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
        let mut w = PhysicsWorld::new();
        w.colliders.insert(
            ColliderBuilder::cuboid(16., 0.25, 160.)
                .translation(vector![0., FLOOR - 0.25, 0.])
                .user_data(crate::weather::pavement::PAVEMENT_TAG)
                .collision_groups(groups)
                .build(),
        );
        for i in 0..N {
            let mut vertices = Vec::new();
            let width = if crossed { 0.85 } else { 3. };
            for x in [-width, width] {
                for s in [-1., 1.] {
                    vertices.push(point![x, 0., s * 1.35]);
                    vertices.push(point![x, rise, s * 0.50]);
                }
            }
            w.colliders.insert(
                ColliderBuilder::convex_hull(&vertices)
                    .unwrap()
                    .translation(vector![side(i) * 1.13, FLOOR, FIRST + pitch * i as f32])
                    .user_data(crate::weather::pavement::PAVEMENT_TAG)
                    .collision_groups(groups)
                    .build(),
            );
        }
        let h = w.spawn_vehicle_at_site("p".into(), id, "red", c, None, Some([0., FLOOR, 0., 0.])).unwrap();
        w.bodies[h].set_position(Isometry::translation(0., rest, 0.), true);
        for _ in 0..120 {
            w.step(dt);
        }
        w.simulation_time_s = 12.;
        w.bodies[h].set_linvel(Vector::z() * (mph / MPH), true);

        let mut touched = [0_u8; N];
        let mut split = [0_f32; 2];
        let (mut gap, mut reserve) = (f32::INFINITY, f32::INFINITY);
        let (mut peak, mut accel) = (0_f32, 0_f32);
        let (mut light, mut longest, mut settled) = (0, 0, 0);
        // Report geometric contact separately from the normal load. On
        // rebound a wheel can touch pavement while its damper unloads it.
        let mut off_surface = [0_u32; 4];
        let mut light_contact = [0_u32; 4];
        let finish = FIRST + pitch * (N - 1) as f32 + 1.35 - c.rear_axle_z;
        for _ in 0..840 {
            let vy = w.bodies[h].linvel().y;
            w.step(dt);
            check_hubs(id, &w, h);
            let body = &w.bodies[h];
            let wheels = &w.wheels[&h];
            assert!(body.linvel().iter().chain(body.angvel().iter()).all(|v| v.is_finite()));
            // Conservative even on the approaches. Every pad lies below this plane.
            gap = gap.min(shape.compute_aabb(&(body.position() * offset)).mins.y - FLOOR - rise);
            accel = accel.max((body.linvel().y - vy) / (dt * 9.81));
            for (j, wheel) in wheels.iter().enumerate() {
                assert!((0.0..=c.suspension_max_length).contains(&wheel.compression));
                assert!(wheel.normal_force.is_finite() && wheel.normal_force >= 0.);
                peak = peak.max(wheel.normal_force);
                reserve = reserve.min(c.suspension_max_length - wheel.compression);
                if !wheel.grounded {
                    off_surface[j] += 1;
                } else if wheel.normal_force <= 100. {
                    light_contact[j] += 1;
                }
                let [wx, wy, wz] = wheel.world_center;
                for (i, mask) in touched.iter_mut().enumerate() {
                    if (wz - FIRST - pitch * i as f32).abs() < 0.40
                        && (!crossed || (wx - side(i) * 1.13).abs() < 0.85)
                        && (wy - wheel.radius - FLOOR - rise).abs() < 0.005
                        && wheel.grounded
                        && wheel.normal_force > 100.
                    {
                        *mask |= 1 << j;
                    }
                }
            }
            let loaded = wheels.iter().all(|q| q.grounded && q.normal_force > 100.);
            light = if loaded { 0 } else { light + 1 };
            longest = longest.max(light);
            if loaded && crossed {
                let front = wheels[0].compression - wheels[1].compression;
                let rear = wheels[2].compression - wheels[3].compression;
                split[0] = split[0].max(front.min(-rear));
                split[1] = split[1].max(rear.min(-front));
            }
            settled = if body.translation().z > finish
                && loaded
                && (body.translation().y - rest).abs() < 0.025
                && body.linvel().y.abs() < 0.1
            {
                settled + 1
            } else {
                0
            };
            if settled >= 60 {
                break;
            }
        }
        println!(
            "BAJA rolling {mph} MPH lead={lead} masks={touched:?} split_mm={:?} gap_mm={:.2} reserve_mm={:.2} wheel_lb={:.0} up_g={accel:.2} longest_light_ticks={longest} off_ticks={off_surface:?} low_load_ticks={light_contact:?} settled={settled}",
            split.map(|d| d * 1000.),
            gap * 1000.,
            reserve * 1000.,
            peak / 4.44822
        );
        for (i, mask) in touched.iter().enumerate() {
            let expected = if !crossed {
                15
            } else if side(i) < 0. {
                5
            } else {
                10
            };
            assert_eq!(*mask, expected, "{mph} MPH lead={lead} pad {i}");
        }
        assert!(!crossed || split.iter().all(|d| *d >= 0.020), "{split:?}");
        assert!(gap >= 0.05 && reserve >= 0.005 && peak <= 8500. * 4.44822 && accel <= 5.5);
        assert_eq!(off_surface, [0; 4], "{mph} MPH lead={lead} lost tire contact");
        assert!(!crossed || longest == 0, "unloaded tire under articulation");
        assert!(longest <= 24 && settled >= 60, "support loss or incomplete run");
    }
}

// Two rutted strips lead out onto firm ground. Use throttle after touchdown
// so a rig that merely settles into its own tracks cannot pass.
#[test]
fn bottomed_road_fleet_baja_powers_out_of_a_soft_landing() {
    use crate::loose_surface::Surface;
    let id = "review-tacoma-baja";
    let c = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    let shape = crate::road_hulls::shape(&c);
    let road = 30.;
    let rest = c.nominal_chassis_y(road);
    for surface in [Surface::Sand, Surface::Mud] {
        for side in [-1., 1.] {
            let mut w = PhysicsWorld::new();
            w.colliders.insert(
                ColliderBuilder::cuboid(15., 0.25, 20.)
                    .translation(vector![0., road - 0.25, -12.])
                    .user_data(surface as u128)
                    .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                    .build(),
            );
            w.colliders.insert(
                ColliderBuilder::cuboid(15., 0.25, 50.)
                    .translation(vector![0., road - 0.25, 58.])
                    .user_data(crate::weather::pavement::PAVEMENT_TAG)
                    .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
                    .build(),
            );
            let h =
                w.spawn_vehicle_at_site("p".into(), id, "red", c, None, Some([0., road, 0., 0.])).unwrap();
            w.simulation_time_s = 12.;
            for i in -4..=3 {
                for j in -6..16 {
                    let depth = if (i as f32 + 0.5) * side > 0. { 0.45 } else { 0.15 };
                    w.soil.cut([0.5 * i as f32, road, 0.5 * j as f32], surface, w.simulation_time_s, depth);
                }
            }
            w.bodies[h].set_position(
                Isometry::translation(0., rest + 0.55, 0.)
                    * Rotation::from_euler_angles(0., 0., side * 6_f32.to_radians()),
                true,
            );
            w.bodies[h].set_linvel(Vector::z() * (12. / MPH), true);
            let (mut gap, mut reserve) = (f32::INFINITY, f32::INFINITY);
            let (mut sink, mut load, mut up_g) = (0_f32, 0_f32, 0_f32);
            let dt = DT / 2.;
            for tick in 0..480 {
                let car = w.vehicles.get_mut("p").unwrap();
                car.powertrain.engine_requested = true;
                car.throttle = if tick > 60 { 0.65 } else { 0. };
                let vy = w.bodies[h].linvel().y;
                w.step(dt);
                let b = &w.bodies[h];
                gap = gap.min(shape.compute_aabb(b.position()).mins.y - road);
                up_g = up_g.max((b.linvel().y - vy) / (dt * 9.81));
                assert!((b.rotation() * Vector::y()).y > 0.94);
                for wheel in &w.wheels[&h] {
                    reserve = reserve.min(c.suspension_max_length - wheel.compression);
                    load = load.max(wheel.normal_force);
                }
                for depth in w.vehicles["p"].tires.sink {
                    sink = sink.max(depth);
                }
            }
            let b = &w.bodies[h];
            println!(
                "BAJA surface={} side={side} reserve_mm={:.1} gap_mm={:.1} sink_mm={:.1} peak_lb={:.0} up_g={up_g:.2} z={:.2} exit_mph={:.1}",
                surface as u128,
                reserve * 1000.,
                gap * 1000.,
                sink * 1000.,
                load / 4.44822,
                b.translation().z,
                b.linvel().z * MPH
            );
            assert!(sink > 0.01 && w.vehicles["p"].tires.sink.iter().all(|&d| d == 0.));
            assert!(b.translation().z > 12. && b.linvel().z * MPH > 12.);
            assert!(w.wheels[&h].iter().all(|w| w.grounded && w.normal_force > 100.));
            assert!((b.translation().y - rest).abs() < 0.035 && b.linvel().y.abs() < 0.1);
            assert!(gap >= 0.05 && reserve >= 0.005 && load <= 8500. * 4.44822 && up_g <= 5.5);
        }
    }
}
