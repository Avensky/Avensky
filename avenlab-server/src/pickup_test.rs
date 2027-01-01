use super::*;
use crate::aven_tire::anti_roll::apply_arb_load_transfer;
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
        assert_eq!(ballast, crate::harbor_delivery::PALLET_KG);
        w.set_delivery_pallet("driver", true);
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

#[test]
fn pickup_articulation_preserves_load_on_the_low_rear_tire() {
    let diagonal = [Some(0.14), Some(0.08), Some(0.08), Some(0.14)];
    let roll = [Some(0.14), Some(0.08), Some(0.14), Some(0.08)];
    assert_eq!(articulation_scale(roll, 2.), 1.);
    assert_eq!(articulation_scale(diagonal, 10.), 1.);
    assert_eq!(articulation_scale([None, Some(0.08), Some(0.08), Some(0.14)], 2.), 1.);
    let c = config_for_vehicle("sierra").unwrap();
    let transfer = |speed| {
        let mut loads = [7500., 4500., 4500., 7500.];
        apply_arb_load_transfer(
            WheelId::RL, WheelId::RR, &mut loads, &diagonal,
            c.arb_rear * articulation_scale(diagonal, speed), c.mass * 9.81 / 4.,
        );
        assert!((loads[2] + loads[3] - 12000.).abs() < 0.1);
        loads[2]
    };
    assert!(transfer(2.) > transfer(10.) + 400.);
    for kg in [0., 600.] {
        let (mut w, h) = course("sierra", 0., kg, true);
        let start = *w.bodies[h].translation();
        for (x, z) in [(-c.front_track_width / 2., c.front_axle_z), (c.rear_track_width / 2., c.rear_axle_z)] {
            w.colliders.insert(
                ColliderBuilder::cuboid(0.55, 0.025, 0.8)
                    .translation(vector![start.x + x, 25.025, start.z + z])
                    .collision_groups(vehicle_collision_groups(false))
                    .build(),
            );
        }
        for _ in 0..150 { w.step(SIMULATION_DT); }
        let wheels = &w.wheels[&h];
        assert!(wheels.iter().all(|wheel| wheel.grounded && wheel.normal_force > 100.));
        let twist = std::array::from_fn(|i| Some(wheels[i].compression));
        assert!(articulation_scale(twist, 0.) < 0.9, "{twist:?}");
    }
}

#[test]
fn pickup_delivery_affects_climb_and_braking() {
    let run = |kg| {
        let (mut w, h) = course("sierra", 0.12, kg, true);
        let z = w.bodies[h].translation().z;
        let car = w.vehicles.get_mut("driver").unwrap();
        car.brake = 0.;
        car.throttle = 1.;
        for _ in 0..150 { w.step(SIMULATION_DT); }
        let climb = w.bodies[h].translation().z - z;
        let (mut w, h) = course("sierra", 0., kg, true);
        let z = w.bodies[h].translation().z;
        w.bodies[h].set_linvel(Vector::z() * 14., true);
        for _ in 0..360 {
            w.step(SIMULATION_DT);
            if w.bodies[h].linvel().z < 0.3 { break; }
        }
        assert!(w.bodies[h].linvel().z.abs() < 0.4);
        (climb, w.bodies[h].translation().z - z)
    };
    let empty = run(0.);
    let loaded = run(600.);
    assert!(loaded.0 > 2. && loaded.0 < empty.0 && loaded.1 > empty.1,
        "empty={empty:?} loaded={loaded:?}");
}

#[test]
fn freight_weights_change_rear_sag_and_stopping_distance() {
    let measure = |load: Option<crate::server::freight::Offer>| {
        let (mut w, h) = course("sierra", 0., 0., true);
        if let Some(offer) = load {
            w.bodies[h].set_additional_mass_properties(
                w.vehicles["driver"].config.mass_properties() + offer.mass(), true);
            w.bodies[h].recompute_mass_properties_from_colliders(&w.colliders);
        }
        for _ in 0..120 { w.step(SIMULATION_DT); }
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        let sag = w.wheels[&h][2].compression;
        let start = w.bodies[h].translation().z;
        w.bodies[h].set_linvel(Vector::z() * 14., true);
        for _ in 0..360 {
            w.step(SIMULATION_DT);
            if w.bodies[h].linvel().z < 0.3 { break; }
        }
        assert!(w.bodies[h].linvel().z.abs() < 0.4);
        (sag, w.bodies[h].translation().z - start)
    };
    let empty = measure(None);
    let [pumps, cable, ..] = crate::server::freight::OFFERS;
    let [light, heavy] = [pumps, cable].map(|offer| measure(Some(offer)));
    println!("Sierra (rear compression, stop from 14 m/s), metres: empty={empty:?} pumps={light:?} cable={heavy:?}");
    assert!(empty.0 < light.0 && light.0 < heavy.0);
    assert!(empty.1 < light.1 && light.1 < heavy.1);
}

#[test]
fn pickup_tread_rolls_onto_a_step_before_the_mount_crosses_in_both_directions() {
    let (mut w, h) = course("sierra", 0., 0., true);
    let wheel = &w.wheels[&h][0];
    let mount = w.bodies[h].position() * wheel.offset;
    let gap = 0.12;
    let rise = 0.065;
    let expected = rise - (wheel.radius - (wheel.radius.powi(2) - gap * gap).sqrt());
    for sign in [-1., 1.] {
        let rock = w.colliders.insert(
            ColliderBuilder::cuboid(0.25, rise * 0.5, 0.3)
                .translation(vector![mount.x, 25. + rise * 0.5, mount.z + sign * (gap + 0.3)])
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        w.query_pipeline.update(&w.colliders);
        let body = &w.bodies[h];
        let ray = cast_wheel_ground(
            wheel, body, &w.query_pipeline, &w.bodies, &w.colliders, h,
            vehicle_collision_groups(false),
        ).unwrap();
        let probe = pickup_suspension::Footprint {
            shoulder: false,
            body, query: &w.query_pipeline, bodies: &w.bodies, colliders: &w.colliders,
        };
        let (support, hit) = probe.edge(wheel, Some(ray.compression)).expect("rounded contact");
        let lift = hit.compression - ray.compression;
        println!("Sierra step {sign:+}: tread lift {lift:.4} m, central ray {:.4} m", ray.hit_point.y - 25.);
        assert_eq!(support, rock);
        assert!((lift - expected).abs() < 0.005 && hit.ground_normal.z * sign < -0.18);
        let (_, patch) = probe.contact(wheel, &w.vehicles["driver"].steering, 6500., None).unwrap();
        assert!(patch.forward.dot(&patch.ground_normal).abs() < 1e-5);
        assert!(patch.normal_force > 0. && patch.normal_force <= 6500. * 2.2);
        assert!((patch.hit_point - hit.hit_point).norm() < 0.001);
        w.colliders.remove(rock, &mut w.island_manager, &mut w.bodies, false);
    }
}

#[test]
fn pickup_linked_axle_conserves_load_and_tracks_diagonal_mud_ruts() {
    let mut loads = [6000., 5000., 3000., 9000.];
    pickup_suspension::link_loads(&mut loads, 1.);
    assert_eq!(&loads[..2], &[6000., 5000.]);
    assert!((loads[2] - 4530.).abs() < 0.1 && (loads[2] + loads[3] - 12000.).abs() < 0.1);
    for off in [2, 3] {
        let mut lifted = loads;
        lifted[off] = 0.;
        pickup_suspension::link_loads(&mut lifted, 1.);
        assert_eq!(lifted[off], 0.);
    }
    for kg in [0., 600.] {
        let (mut w, h) = course("sierra", 0., kg, true);
        let start = *w.bodies[h].translation();
        // One axle on each side of a low trail seam. Cut two opposite ruts.
        for (axle, surface, rise) in [(0, Surface::Sand, 0.015), (2, Surface::Mud, 0.035)] {
            let rut = &w.wheels[&h][if axle == 0 { 1 } else { 2 }];
            let [x, _, z] = rut.world_center;
            w.colliders.insert(
                ColliderBuilder::cuboid(4., rise * 0.5, 1.2)
                    .translation(vector![start.x, 25. + rise * 0.5, z])
                    .collision_groups(vehicle_collision_groups(false))
                    .user_data(surface as u128)
                    .build(),
            );
            for dx in [-0.5, 0., 0.5] {
                for dz in [-0.5, 0., 0.5] {
                    w.soil.cut([x + dx, 25. + rise, z + dz], surface, w.simulation_time_s, 1.);
                }
            }
        }
        for _ in 0..115 { w.step(SIMULATION_DT); }
        w.refresh_vehicle_wheel_snapshots();
        let wheels = &w.wheels[&h];
        let [_, fr, rl, ..] = w.vehicles["driver"].tires.sink;
        let left = &wheels[2];
        let right = &wheels[3];
        let [i, j, k, r] = left.world_rotation;
        let q = Rotation::from_quaternion(rapier3d::na::Quaternion::new(r, i, j, k));
        let axle = (Vector::from(right.world_center) - Vector::from(left.world_center)).normalize();
        let min_load = wheels.iter().map(|wheel| wheel.normal_force).fold(f32::INFINITY, f32::min);
        println!("Sierra ruts kg={kg} sink={fr:.4}/{rl:.4} tilt={:.2}° min_load={min_load:.0} N", axle.y.asin().to_degrees());
        assert!(fr > 0.035 && rl > 0.035 && min_load > 100.);
        assert!(wheels.iter().all(|wheel| wheel.grounded));
        assert_eq!(left.world_rotation, right.world_rotation);
        assert!(axle.y > 0.015 && (q * Vector::x()).dot(&axle) > 0.99999);
    }
}

#[test]
fn pickup_lift_extends_bump_travel_and_loaded_cross_slope_keeps_contact() {
    let stock = config_for_vehicle("sierra").unwrap();
    let lifted = crate::vehicle_tuning::garage_ride(stock, &serde_json::json!({"height":2})).unwrap();
    let bump = |c: &crate::vehicle_state::VehicleConfig| c.suspension_max_length - c.suspension_sag;
    assert!((bump(&lifted) - bump(&stock) - 0.020).abs() < 1e-6);
    assert!((lifted.suspension_sag - stock.suspension_sag - 0.010).abs() < 1e-6);
    assert!((lifted.spring_compression(lifted.suspension_sag) - stock.suspension_sag).abs() < 1e-6);
    assert_eq!(lifted.suspension_rest_length, stock.suspension_rest_length);
    assert!((lifted.nominal_chassis_y(0.) - stock.nominal_chassis_y(0.) - 0.02).abs() < 1e-6);
    assert!((lifted.center_of_mass_height - stock.center_of_mass_height - 0.02).abs() < 1e-6);
    for kg in [0., 600.] {
        let (mut w, h) = course("sierra", 0., kg, true);
        let bank = 12_f32.to_radians();
        let rot = Rotation::from_axis_angle(&Vector::z_axis(), bank);
        let up = rot * Vector::y();
        let origin = vector![0., 45., -30.];
        w.colliders.insert(
            ColliderBuilder::cuboid(25., 0.5, 30.)
                .position(Isometry::from_parts((origin - up * 0.5).into(), rot))
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        w.bodies[h].set_position(Isometry::from_parts((origin + up * stock.nominal_chassis_y(0.)).into(), rot), true);
        let mut peak = 0_f32;
        let mut lifted_ticks = 0;
        for _ in 0..100 {
            w.step(SIMULATION_DT);
            let body_up = w.bodies[h].rotation() * Vector::y();
            assert!(body_up.y > 0.);
            peak = peak.max((-body_up.x).atan2(body_up.y).to_degrees().abs());
            if w.wheels[&h].iter().any(|wheel| !wheel.grounded || wheel.normal_force < 100.) {
                lifted_ticks += 1;
            }
        }
        println!("Sierra on 12° cross-slope kg={kg}: peak roll {peak:.2}°, wheel lift {lifted_ticks}/100 ticks");
        assert!(peak < 21. && lifted_ticks < 5);
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded && wheel.normal_force > 100.));
    }
}

/// Free release on actual banked pavement. The truck is never pinned to the
/// ramp. Report sliding separately so a skid is not mistaken for a tip limit.
#[test]
#[ignore = "extended bank sweep, four Sierra configurations"]
fn pickup_free_bank_sweep() {
    for (name, kg, lift, tow) in [
        ("empty", 0., false, false),
        ("pallet", 600., false, false),
        ("lifted-pallet", 600., true, false),
        ("flatbed", 0., false, true),
    ] {
        let banks: &[f32] = if tow {
            &[12., 20., 30., 32., 34., 36., 38., 40., 42., 44., 46., 48., 50.]
        } else {
            &[12., 20., 30., 40., 50.]
        };
        for &degrees in banks {
            let (mut w, h) = course("sierra", 0., kg, true);
            if lift {
                let tuned = crate::vehicle_tuning::garage_ride(
                    w.vehicles["driver"].config,
                    &serde_json::json!({"height":2}),
                )
                .unwrap();
                w.configure_vehicle_for_player("driver", tuned).unwrap();
                assert!(w.vehicles["driver"].delivery_pallet);
            }
            if tow {
                w.attach_trailer(h).unwrap();
            }
            w.vehicles.get_mut("driver").unwrap().brake = 1.;
            for _ in 0..60 {
                w.step(SIMULATION_DT);
            }
            let rot = Rotation::from_axis_angle(&Vector::z_axis(), degrees.to_radians());
            let up = rot * Vector::y();
            let origin = vector![0., 80., -30.];
            w.colliders.insert(
                ColliderBuilder::cuboid(45., 0.5, 50.)
                    .position(Isometry::from_parts((origin - up * 0.5).into(), rot))
                    .collision_groups(vehicle_collision_groups(false))
                    .build(),
            );
            let shift =
                Isometry::from_parts(origin.into(), rot) * Isometry::translation(0., -25., 30.);
            let deck = w.trailers.get(&h).map(|t| t.body);
            for handle in [Some(h), deck].into_iter().flatten() {
                let body = &mut w.bodies[handle];
                body.set_position(shift * body.position(), true);
                body.set_linvel(Vector::zeros(), true);
                body.set_angvel(Vector::zeros(), true);
            }
            let mut min_load = f32::INFINITY;
            let mut weightless = 0;
            let mut max_roll = 0_f32;
            let mut tipped = false;
            let mut drift = 0_f32;
            for _ in 0..150 {
                w.step(SIMULATION_DT);
                let truck = &w.bodies[h];
                let normal = truck.rotation() * Vector::y();
                let relative = rot.inverse() * normal;
                max_roll = max_roll.max(relative.x.atan2(relative.y).to_degrees().abs());
                drift = drift.max((rot.inverse() * (truck.translation() - origin)).x.abs());
                let load = w.wheels[&h]
                    .iter()
                    .map(|w| if w.grounded { w.normal_force } else { 0. })
                    .fold(f32::INFINITY, f32::min);
                min_load = min_load.min(load);
                weightless += usize::from(load < 100.);
                if relative.y <= 0. {
                    tipped = true;
                    break;
                }
            }
            println!(
                "BANK {name} {degrees}° slide={drift:.2}m relative_roll={max_roll:.2}° lightest={min_load:.0}N unloaded_ticks={weightless} tipped={tipped}"
            );
            assert!(drift.is_finite() && drift < 40. && min_load.is_finite());
            if degrees <= 12. {
                assert!(!tipped && weightless < 5 && max_roll < 10.);
            }
        }
    }
}

/// Two 8% road grades meet at a sharp crest. Give the truck its approach
/// speed once, then let inertia, suspension, tires and gravity do the rest.
#[test]
#[ignore = "longitudinal crest sweep at two entry speeds"]
fn pickup_crest_recovery() {
    for kg in [0., 600.] {
        for speed in [11., 18.] {
            let (mut w, h) = course("sierra", 0., kg, true);
            let summit = vector![0., 55., 0.];
            let angle = 0.08_f32.atan();
            for side in [-1., 1.] {
                let rot = Rotation::from_axis_angle(&Vector::x_axis(), side * angle);
                let center = summit + rot * vector![0., -0.5, side * 30.];
                w.colliders.insert(
                    ColliderBuilder::cuboid(15., 0.5, 30.)
                        .position(Isometry::from_parts(center.into(), rot))
                        .collision_groups(vehicle_collision_groups(false))
                        .build(),
                );
            }
            let pitch = Rotation::from_axis_angle(&Vector::x_axis(), -angle);
            let truck = &mut w.bodies[h];
            let pose = Isometry::from_parts(summit.into(), pitch)
                * Isometry::translation(0., -25., 20.)
                * truck.position();
            truck.set_position(pose, true);
            truck.set_linvel(pitch * Vector::z() * speed, true);
            truck.set_angvel(Vector::zeros(), true);
            w.vehicles.get_mut("driver").unwrap().brake = 0.;
            let mut unloaded = 0;
            let mut airborne = 0;
            let mut settled = 0;
            let mut crossed = false;
            let mut peak_pitch = 0_f32;
            for _ in 0..220 {
                w.step(SIMULATION_DT);
                let truck = &w.bodies[h];
                let z = truck.translation().z;
                let up = truck.rotation() * Vector::y();
                assert!(up.y > 0.);
                peak_pitch = peak_pitch.max(up.z.atan2(up.y).abs().to_degrees());
                let supported = w.wheels[&h]
                    .iter()
                    .filter(|w| w.grounded && w.normal_force >= 100.)
                    .count();
                unloaded += usize::from(supported < 4);
                airborne += usize::from(supported == 0);
                if z > 3. {
                    crossed = true;
                }
                if crossed && supported == 4 && truck.angvel().x.abs() < 0.1 {
                    settled += 1;
                    if settled == 18 {
                        break;
                    }
                } else {
                    settled = 0;
                }
            }
            let z = w.bodies[h].translation().z;
            println!(
                "CREST kg={kg} entry={speed}m/s unloaded_ticks={unloaded} airborne_ticks={airborne} peak_pitch={peak_pitch:.2}° recovery_z={z:.2}m settled={settled}"
            );
            assert!(crossed && settled == 18 && z < 50. && peak_pitch < 25.);
        }
    }
}

#[path = "brake_haul_tests.rs"]
mod brake_haul_tests;

#[path = "rough_tow_tests.rs"]
mod rough_tow_tests;
