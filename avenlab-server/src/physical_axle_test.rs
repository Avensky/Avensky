//! Isolate a single strut before body integration can couple loads by pitch or roll.
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::vehicle_setup::staging_fleet_config;
use rapier3d::prelude::*;

const RIGS: [(&str, usize); 5] = [
    ("stage-garbage-truck", 6),
    ("stage-heavy-truck-01", 10),
    ("stage-heavy-truck-03", 6),
    ("stage-tatra-815", 6),
    ("stage-semi-truck-white-trailer", 10),
];
const FLOOR: f32 = 30.;
const IDS: [&str; 10] = [
    "fr", "fl", "rr", "rl", "rr2", "rl2", "rr3", "rl3", "rr4", "rl4",
];

fn rig(id: &str, count: usize) -> (PhysicsWorld, RigidBodyHandle, Vec<ColliderHandle>) {
    let mut w = crate::support::tests::blank_world();
    let c = staging_fleet_config(id).unwrap();
    let h = w
        .spawn_vehicle_with_config("driver".into(), id, "red", c)
        .unwrap();
    w.bodies[h].set_position(
        Isometry::translation(0., c.nominal_chassis_y(FLOOR), 0.),
        true,
    );
    w.align_semi(h, *w.bodies[h].position());
    w.bodies
        .propagate_modified_body_positions_to_colliders(&mut w.colliders);
    assert_eq!(w.wheels[&h].len(), count, "{id}");
    let mut pads = Vec::new();
    for wheel in &w.wheels[&h] {
        let p = wheel.offset;
        let pad = ColliderBuilder::cuboid(0.24, 0.25, 0.24)
            .translation(vector![p.x, FLOOR - 0.25, p.z])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build();
        pads.push(w.colliders.insert(pad));
    }
    (w, h, pads)
}

fn sample(
    w: &mut PhysicsWorld,
    h: RigidBodyHandle,
    pads: &[ColliderHandle],
    target: usize,
    rise: f32,
) -> Vec<f32> {
    for (i, &pad) in pads.iter().enumerate() {
        let mut p = *w.colliders[pad].translation();
        p.y = FLOOR - 0.25 + if i == target { rise } else { 0. };
        w.colliders[pad].set_translation(p);
    }
    w.bodies[h].set_linvel(Vector::zeros(), true);
    w.bodies[h].set_angvel(Vector::zeros(), true);
    w.align_semi(h, *w.bodies[h].position());
    w.query_pipeline.update(&w.colliders);
    w.apply_vehicle_forces(SIMULATION_DT / 2.);
    // Capture the loads before the snapshot pass can zero an airborne wheel.
    let loads = w.wheels[&h]
        .iter()
        .map(|wheel| wheel.normal_force)
        .collect();
    w.refresh_vehicle_wheel_snapshots();
    let snapshots = w.wheel_snapshots_for_body(h, 0.);
    assert_eq!(snapshots.len(), pads.len());
    let sag = w.vehicles["driver"].config.suspension_sag;
    for (i, (wheel, snapshot)) in w.wheels[&h].iter().zip(snapshots).enumerate() {
        let delta = if i == target { rise } else { 0. };
        let grounded = delta > -sag;
        assert_eq!(snapshot.id, IDS[i]);
        assert_eq!(snapshot.grounded, grounded, "target {target}, wheel {i}");
        assert_eq!(wheel.grounded, grounded);
        assert!((wheel.compression - (sag + delta).max(0.)).abs() < 1e-4);
        assert!((snapshot.position[0] - wheel.offset.x).abs() < 1e-4);
        assert!((snapshot.position[2] - wheel.offset.z).abs() < 1e-4);
        let hub_y = FLOOR + wheel.radius + delta.max(-sag);
        assert!((snapshot.position[1] - hub_y).abs() < 1e-4);
    }
    loads
}

#[test]
fn physical_axles_isolate_every_single_wheel_bump() {
    for (id, count) in RIGS {
        let (mut w, h, pads) = rig(id, count);
        let flat = sample(&mut w, h, &pads, 0, 0.);
        assert!(flat.iter().all(|load| *load > 100.), "{id}");
        for target in 0..count {
            let raised = sample(&mut w, h, &pads, target, 0.035);
            assert!(raised[target] > flat[target] + 100., "{id} wheel {target}");
            for i in 0..count {
                // A bar can move load across its own axle only.
                if i / 2 != target / 2 {
                    assert!(
                        (raised[i] - flat[i]).abs() < 1.,
                        "{id} target {target}, wheel {i}"
                    );
                }
            }
        }
    }
}

#[test]
fn physical_axles_keep_neighboring_rear_contacts_over_a_gap() {
    for (id, count) in RIGS {
        let (mut w, h, pads) = rig(id, count);
        for target in 2..count {
            let loads = sample(&mut w, h, &pads, target, -3.);
            assert_eq!(loads[target], 0., "{id} bridged wheel {target}");
            for (i, load) in loads.iter().enumerate() {
                if i != target {
                    assert!(*load > 100., "{id} gap {target}, wheel {i}");
                }
            }
        }
    }
}

// Hold the chassis pose fixed on the pads and prescribe the mount velocities.
// Rebound can remove tire load without moving a single ray off the pavement.
fn rebound_step(w: &mut PhysicsWorld, h: RigidBodyHandle, up: f32, roll: f32) -> f32 {
    w.bodies[h].set_linvel(vector![0., up, 10.], true);
    w.bodies[h].set_angvel(Vector::z() * roll, true);
    w.apply_vehicle_forces(SIMULATION_DT / 2.);
    w.refresh_vehicle_wheel_snapshots();
    w.bodies[h].linvel().z
}

#[test]
fn physical_axles_preserve_braked_wheel_speed_on_the_rebounding_side() {
    for (id, count) in [("review-tacoma-baja", 4), ("stage-garbage-truck", 6)] {
        for roll in [-4., 4.] {
            let (mut w, h, _) = rig(id, count);
            w.query_pipeline.update(&w.colliders);
            w.vehicles.get_mut("driver").unwrap().brake = 1.;
            rebound_step(&mut w, h, 0., roll);
            let mut free = 0;
            for (i, wheel) in w.wheels[&h].iter().enumerate() {
                let rising = wheel.offset.x * roll > 0.;
                assert!(wheel.grounded && wheel.compression > 0., "{id} mount {i}");
                assert_eq!(wheel.normal_force < 50., rising, "{id} mount {i}");
                assert_eq!(w.vehicles["driver"].landing[i].spin.airborne(), rising);
                if rising {
                    free += 1;
                    // A snapshot hit must not overwrite the slowed tread with chassis speed.
                    assert!((0.0..9.99).contains(&(wheel.wheel_speed * wheel.radius)));
                }
            }
            assert_eq!(free, count / 2);
            rebound_step(&mut w, h, 0., 0.);
            for (i, wheel) in w.wheels[&h].iter().enumerate() {
                assert!(wheel.normal_force >= 50.);
                assert!(!w.vehicles["driver"].landing[i].spin.airborne());
            }
        }
    }
}

#[test]
fn physical_axles_unloaded_tires_do_not_drive_the_body_or_rearm_sport() {
    for (id, count) in [("review-tacoma-baja", 4), ("stage-garbage-truck", 6)] {
        let (mut w, h, _) = rig(id, count);
        w.query_pipeline.update(&w.colliders);
        let car = w.vehicles.get_mut("driver").unwrap();
        car.powertrain.engine_requested = true;
        car.brake = 0.;
        car.cockpit.enabled = true;
        car.cockpit.automatic = false;
        car.cockpit.gear = 2;
        for _ in 0..240 {
            rebound_step(&mut w, h, 0., 0.);
        }
        assert!(w.vehicles["driver"].powertrain.running);
        let coast = rebound_step(&mut w, h, 6., 0.);
        w.vehicles.get_mut("driver").unwrap().throttle = 0.7;
        for _ in 0..20 {
            let powered = rebound_step(&mut w, h, 6., 0.);
            assert!((powered - coast).abs() < 1e-5);
            assert!(!w.vehicles["driver"].cockpit.traction_active);
            assert!(
                w.wheels[&h]
                    .iter()
                    .all(|p| p.grounded && p.normal_force < 50.)
            );
        }
        let car = w.vehicles.get_mut("driver").unwrap();
        assert!(car.powertrain.drive_throttle > 0.1);
        assert!(w.wheels[&h].iter().any(|p| p.drive));
        for wheel in w.wheels[&h].iter().filter(|p| p.drive) {
            assert!(wheel.wheel_speed * wheel.radius > 10.1, "{id} drive wheel");
        }

        // Sport, manual second, one-launch TRAC off. Seed the initial slip,
        // then leave only the actual tire solve to report restored grip.
        car.throttle = 0.;
        car.cockpit
            .receive(Some((1 << 24) | (2 << 7) | (1 << 4)), 10., false);
        car.cockpit
            .observe_traction(SIMULATION_DT / 2., true, true, true);
        assert!(car.cockpit.launch_off());
        for _ in 0..20 {
            rebound_step(&mut w, h, 6., 0.);
        }
        assert!(w.vehicles["driver"].cockpit.launch_off());
        for _ in 0..20 {
            rebound_step(&mut w, h, 0., 0.);
        }
        assert!(w.wheels[&h].iter().all(|p| p.normal_force >= 50.));
        let cockpit = &w.vehicles["driver"].cockpit;
        assert_eq!(cockpit.assist, 1);
        assert!(cockpit.tcs_enabled(false) && !cockpit.launch_off());
    }
}

#[test]
fn physical_axles_water_lift_requires_load_during_a_fast_puddle_crossing() {
    let (mut w, h, pads) = rig("review-tacoma-baja", 4);
    // Move the rear contact to the pavement depression at the world origin.
    // Keep the other wheels on untagged pads.
    let offset = w.wheels[&h][2].offset;
    let shift = vector![-offset.x, 0., -offset.z];
    let origin = *w.bodies[h].translation() + shift;
    w.bodies[h].set_translation(origin, true);
    w.bodies
        .propagate_modified_body_positions_to_colliders(&mut w.colliders);
    for (i, &pad) in pads.iter().enumerate() {
        let p = *w.colliders[pad].translation() + shift;
        w.colliders[pad].set_translation(p);
        if i != 2 {
            w.colliders[pad].user_data = 0;
        }
    }
    w.simulation_time_s = 140.;
    let dt = SIMULATION_DT / 2.;
    let mut previous = 0.;
    for (drop, up, hit) in [
        (0., 0., true),
        (0., 6., true),
        (3., 0., false),
        (0., 0., true),
    ] {
        let mut p = *w.colliders[pads[2]].translation();
        p.y = FLOOR - 0.25 - drop;
        w.colliders[pads[2]].set_translation(p);
        w.query_pipeline.update(&w.colliders);
        w.bodies[h].set_linvel(vector![0., up, 40.], true);
        w.bodies[h].set_angvel(Vector::zeros(), true);
        w.apply_vehicle_forces(dt);
        let wheel = &w.wheels[&h][2];
        assert_eq!(wheel.grounded, hit);
        let loaded = hit && up == 0.;
        assert_eq!(wheel.normal_force >= 50., loaded);
        let film = w.vehicles["driver"].water_lift;
        if loaded {
            assert!(film[2] > previous);
        } else {
            let expected = crate::weather::pavement::lift(previous, 0., 0., 1., dt);
            assert!(film[2] > 0. && (film[2] - expected).abs() < 1e-6);
        }
        assert_eq!([film[0], film[1], film[3]], [0.; 3]);
        previous = film[2];
    }
}

#[test]
fn physical_axles_auto_4wd_bridges_a_single_firm_sample_on_a_loaded_mount() {
    use crate::loose_surface::Surface::{Dirt, Firm};
    use crate::trail_drive::{Lock, Range, TrailDrive};

    let (mut w, h, pads) = rig("review-tacoma-baja", 4);
    w.query_pipeline.update(&w.colliders);
    let driven = |w: &mut PhysicsWorld, surface, up| {
        w.colliders[pads[3]].user_data = surface as u128;
        rebound_step(w, h, up, 0.);
        w.wheels[&h].iter().filter(|wheel| wheel.drive).count()
    };
    assert_eq!(driven(&mut w, Firm, 0.), 2);
    for _ in 0..12 {
        assert_eq!(driven(&mut w, Dirt, 0.), 4);
        assert_eq!(driven(&mut w, Firm, 0.), 4);
    }
    assert_eq!(driven(&mut w, Firm, 0.), 2);
    assert_eq!(driven(&mut w, Dirt, 0.), 4);
    assert_eq!(driven(&mut w, Dirt, 6.), 2);
    assert_eq!(driven(&mut w, Firm, 0.), 2);

    // Explicit ranges override the previous Auto sample in either direction.
    assert_eq!(driven(&mut w, Dirt, 0.), 4);
    for (range, expected) in [(Range::Rear, 2), (Range::High, 4), (Range::Low, 4)] {
        w.bodies[h].set_linvel(Vector::zeros(), true);
        w.trail_drive(
            "driver",
            Some(TrailDrive {
                range,
                lock: Lock::Off,
            }),
        )
        .unwrap();
        assert_eq!(driven(&mut w, Firm, 0.), expected);
        assert_eq!(driven(&mut w, Dirt, 0.), expected);
    }
    w.bodies[h].set_linvel(Vector::zeros(), true);
    w.trail_drive("driver", Some(TrailDrive::default()))
        .unwrap();
    assert_eq!(driven(&mut w, Firm, 0.), 2);
}

mod drive {
    use super::super::axle_forces;
    use crate::aven_tire::{
        ContactPatch, ControlInput, SolveContext, WheelId, differential::Differential,
        rotation::Rotor, state::TireState, v_dot,
    };
    use crate::trail_drive::Lock;
    use crate::vehicle_setup::{physical_axles::MAX_WHEELS, staging_fleet_config};

    const CTX: SolveContext = SolveContext {
        dt: 0.01,
        mass: 10000.,
        engine_force: 10000.,
        brake_force: 20000.,
        abs_enabled: true,
        tcs_enabled: false,
        abs_limit: 0.9,
        tcs_limit: 0.85,
        driven_wheels: 2.,
        base_front_bias: 0.48,
        bias_gain: 0.25,
        wheelbase: 7.,
        mu_base: 1.,
    };

    fn tire(i: usize) -> ContactPatch {
        let point = [
            if i % 2 == 0 { -1. } else { 1. },
            0.,
            5. - (i / 2) as f32 * 1.5,
        ];
        ContactPatch {
            wheel: match i {
                0 => WheelId::FL,
                1 => WheelId::FR,
                _ if i % 2 == 0 => WheelId::RL,
                _ => WheelId::RR,
            },
            grounded: true,
            drive: i >= 2,
            hit_point: point,
            apply_point: point,
            forward: [0., 0., 1.],
            side: [1., 0., 0.],
            v_long: 10.,
            v_lat: 0.,
            normal_force: 10000.,
            mu_long: 1.,
            mu_lat: 1.,
            compression_ratio: 0.5,
            vel_world: [0., 0., 10.],
            brake_dir: [0., 0., -1.],
            speed_planar: 10.,
            roll_factor: 1.,
            brake: 0.,
            steer_angle: 0.,
            yaw_rate: 0.,
            relative_com: point,
            tire_state: TireState::Grip,
        }
    }

    #[test]
    fn physical_axles_follow_split_grip_load_and_ray_misses_in_both_directions() {
        let config = staging_fleet_config("stage-garbage-truck").unwrap();
        for sign in [1., -1.] {
            let input = ControlInput {
                throttle: sign,
                ..Default::default()
            };
            let mut tires: [ContactPatch; 6] = std::array::from_fn(tire);
            for p in &mut tires[2..4] {
                p.normal_force = 5000.;
                p.mu_long = 0.5;
            }
            let mut rotors = [Rotor::default(); MAX_WHEELS];
            let mut run = |patches: &mut [ContactPatch], mounts: &[usize]| {
                axle_forces::solve(
                    &config,
                    &CTX,
                    &input,
                    0.,
                    patches,
                    mounts.iter().copied(),
                    [0.5; 4],
                    &mut rotors,
                    Differential::Open,
                    Lock::Off,
                    0.,
                )
                .impulses
                .into_iter()
                .map(|j| j.impulse[2] * sign)
                .collect::<Vec<_>>()
            };
            let split = run(&mut tires, &[0, 1, 2, 3, 4, 5]);
            for (actual, expected) in split.iter().zip([0., 0., 10., 10., 40., 40.]) {
                assert!((actual - expected).abs() < 1e-4);
            }
            // Missing both rays on the first rear row must not shift either
            // of the remaining tires into that axle's rotor or brake slots.
            let rear = run(&mut tires[4..], &[4, 5]);
            assert!(rear.iter().all(|j| (*j - 50.).abs() < 1e-4));
            for p in &mut tires {
                p.mu_long = 0.;
            }
            let ice = run(&mut tires, &[0, 1, 2, 3, 4, 5]);
            assert!(ice.iter().all(|j| j.abs() < 1e-5));
        }
    }

    #[test]
    fn physical_axles_retain_distinct_spin_and_opposing_lateral_slip() {
        let config = staging_fleet_config("stage-garbage-truck").unwrap();
        let input = ControlInput {
            throttle: 1.,
            ..Default::default()
        };
        let mut tires: [ContactPatch; 6] = std::array::from_fn(tire);
        tires[2].mu_long = 0.02;
        let mut state = [Rotor::default(); MAX_WHEELS];
        axle_forces::solve(
            &config,
            &CTX,
            &input,
            0.,
            &mut tires,
            0..6,
            [0.5; 4],
            &mut state,
            Differential::Open,
            Lock::Off,
            0.,
        );
        assert!(state[2].slip_speed(0.5) > 0.5);
        assert_eq!(state[4].slip_speed(0.5), 0.);
        tires[2].v_lat = 3.;
        tires[4].v_lat = -3.;
        let stop = axle_forces::solve(
            &config,
            &CTX,
            &ControlInput::default(),
            0.,
            &mut tires,
            0..6,
            [0.5; 4],
            &mut state,
            Differential::Open,
            Lock::Off,
            0.,
        );
        assert!(stop.impulses[2].impulse[0] < 0.);
        assert!(stop.impulses[4].impulse[0] > 0.);
        assert!(stop.impulses[4].impulse[2].abs() < 1e-6);
        axle_forces::solve(
            &config,
            &CTX,
            &input,
            0.,
            &mut tires[4..],
            4..6,
            [0.5; 4],
            &mut state,
            Differential::Open,
            Lock::Off,
            0.,
        );
        assert_eq!(state[2].slip_speed(0.5), 0.);
    }

    #[test]
    fn physical_axles_trailer_tracks_and_brakes_without_thrust_on_all_support_masks() {
        for id in ["stage-heavy-truck-01", "stage-semi-truck-white-trailer"] {
            let config = staging_fleet_config(id).unwrap();
            for mask in 0..1024 {
                let mounts: Vec<_> = (0..10).filter(|i| mask & (1 << i) != 0).collect();
                for (throttle, brake, handbrake, corner) in [
                    (1., 0., 0., false),
                    (-1., 0., 0., false),
                    (0., 1., 0., false),
                    (0., 0., 1., false),
                    (0., 1., 0., true),
                ] {
                    let mut patches: Vec<_> = mounts
                        .iter()
                        .map(|&i| {
                            let mut p = tire(i);
                            p.drive = true; // Even an AWD request cannot power a trailer.
                            if corner && i >= 4 {
                                p.v_lat = 0.15;
                                p.forward = [0.6, 0., 0.8];
                                p.side = [0.8, 0., -0.6];
                            }
                            if i % 3 == 0 {
                                p.mu_long = 0.15;
                            }
                            p
                        })
                        .collect();
                    let input = ControlInput {
                        throttle,
                        brake,
                        handbrake,
                        steer: 0.,
                    };
                    let result = axle_forces::solve(
                        &config,
                        &CTX,
                        &input,
                        brake,
                        &mut patches,
                        mounts.iter().copied(),
                        [0.5; 4],
                        &mut Default::default(),
                        config.differential,
                        Lock::Both,
                        0.,
                    );
                    assert_eq!(result.impulses.len(), mounts.len());
                    let mut total = 0.;
                    for ((p, &i), j) in patches.iter().zip(&mounts).zip(&result.impulses) {
                        let x = v_dot(j.impulse, p.forward);
                        let y = v_dot(j.impulse, p.side);
                        assert_eq!(j.at_point, Some(p.hit_point));
                        assert!(
                            (x / p.mu_long).hypot(y / p.mu_lat) <= p.normal_force * CTX.dt + 1e-4
                        );
                        if i >= 4 {
                            assert!(!p.drive);
                            if throttle != 0. {
                                assert_eq!(x, 0.);
                            }
                            if brake > 0. {
                                assert!(x < 0.);
                            }
                            if corner {
                                assert!(y < 0.);
                            }
                        }
                        total += x.abs();
                    }
                    let budget = if throttle != 0. {
                        CTX.engine_force
                    } else {
                        CTX.brake_force
                    };
                    assert!(total <= budget * CTX.dt + 1e-3, "{id} mask {mask}: {total}");
                }
            }
        }
    }
}
