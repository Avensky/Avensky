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
    fn two_locked_pairs_keep_separate_wheel_demands_and_braking_limits() {
        let ctx = SolveContext { engine_force: 8000., driven_wheels: 4., ..CTX };
        for brake in [0., 0.2] {
            let input = ControlInput { throttle: 1., brake, ..Default::default() };
            let mut patches: [ContactPatch; 4] = std::array::from_fn(tire);
            for (p, load) in patches.iter_mut().zip([1500., 3500., 3200., 1000.]) {
                p.drive = true;
                p.normal_force = load;
            }
            let result = crate::trail_drive::solve_locked(
                Lock::Both, &ctx, &input, &mut patches, [0.5; 4], &mut [Rotor::default(); 4],
                Differential::Independent, 0.,
            );
            let grip = result.traction(&ctx, &patches);
            if brake == 0. {
                assert_eq!(result.demand, [1500., 2500., 3000., 1000.]);
                assert!(!grip.saturated);
            } else {
                // The lock does not reassign propulsion under simultaneous braking.
                assert_eq!(result.demand, [2000.; 4]);
                assert!(grip.saturated);
            }
        }
    }

    #[test]
    fn locked_split_grip_reports_only_unspent_drive_and_keeps_mount_order() {
        let config = staging_fleet_config("stage-garbage-truck").unwrap();
        for tcs in [false, true] {
            for sign in [-1., 1.] {
                for weak in [0, 1] {
                    let ctx = SolveContext { engine_force: 4000., tcs_enabled: tcs, ..CTX };
                    let input = ControlInput { throttle: sign, ..Default::default() };
                    let mut pair = [tire(4), tire(5)];
                    pair[weak].normal_force = 1500.;
                    pair[1 - weak].normal_force = 3500.;
                    for p in &mut pair {
                        p.v_long *= sign;
                        p.vel_world[2] *= sign;
                        p.brake_dir[2] *= sign;
                    }
                    // Only the second rear pair has support. Its local RL/RR
                    // outputs must not be written to the missing first pair.
                    let run = |lock, engine_force| {
                        let mut patches = pair;
                        let mut rotors = [Rotor::default(); MAX_WHEELS];
                        let solved = axle_forces::solve(
                            &config, &SolveContext { engine_force, ..ctx }, &input, 0.,
                            &mut patches, [4, 5].into_iter(), [0.5; 4], &mut rotors,
                            Differential::Open, lock, 0.,
                        );
                        (solved, rotors)
                    };
                    let (open, _) = run(Lock::Off, 4000.);
                    assert!(open.traction.saturated);
                    assert_eq!(open.traction.control_active, tcs);
                    let (locked, rotors) = run(Lock::Rear, 4000.);
                    assert!(locked.traction.grounded);
                    assert!(!locked.traction.saturated && !locked.traction.control_active);
                    assert_eq!(locked.demand[..4], [0.; 4]);
                    let low = if tcs { 1275. } else { 1500. };
                    for (side, force) in [(weak, low), (1 - weak, 4000. - low)] {
                        assert!((locked.demand[4 + side] - sign * force).abs() < 0.01);
                        let applied = locked.impulses[side].impulse[2] / ctx.dt;
                        assert!((applied - sign * force).abs() < 0.01);
                        assert_eq!(rotors[4 + side].slip_speed(0.5), 0.);
                    }
                    let (excess, spinning) = run(Lock::Both, 6500.);
                    if tcs {
                        assert!(excess.traction.control_active);
                    } else {
                        assert!(excess.traction.saturated);
                        assert!(spinning[4 + weak].slip_speed(0.5).abs() > 0.);
                    }
                }
            }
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
