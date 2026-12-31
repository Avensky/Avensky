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

#[test]
fn physical_axles_keep_one_grip_budget_per_output_on_split_surfaces() {
    use super::axle_forces::{distribute, driveline};
    use crate::aven_tire::{ContactPatch, Impulse, WheelId, state::TireState};
    let patch = |z, load, long, lat| ContactPatch {
        wheel: WheelId::RL,
        grounded: load > 0.,
        drive: true,
        hit_point: [-1., 0., z],
        apply_point: [-1., 0., z],
        forward: [0., 0., 1.],
        side: [1., 0., 0.],
        v_long: 10.,
        v_lat: 0.,
        normal_force: load,
        mu_long: long,
        mu_lat: lat,
        compression_ratio: 0.5,
        vel_world: [0., 0., 10.],
        brake_dir: [0., 0., -1.],
        speed_planar: 10.,
        roll_factor: 1.,
        brake: 0.,
        steer_angle: 0.,
        yaw_rate: 0.,
        relative_com: [0., 0., z],
        tire_state: TireState::Grip,
    };
    let mut tires = [
        patch(1., 4000., 1., 0.5),
        patch(-1., 0., 1., 1.),
        patch(-2., 8000., 0.25, 0.5),
        patch(-3., 2000., 1., 1.),
    ];
    let mut drive = Vec::new();
    driveline(&tires, &mut drive);
    assert_eq!(drive.len(), 1);
    let shaft = drive[0];
    assert_eq!(shaft.normal_force, 14000.);
    assert!((shaft.mu_long * shaft.normal_force - 8000.).abs() < 0.01);
    assert!((shaft.mu_lat * shaft.normal_force - 8000.).abs() < 0.01);
    // 10 ms at a combined 60% lateral and 80% longitudinal demand.
    for sign in [-1., 1.] {
        let mut forces = vec![Impulse {
            impulse: [48., 0., sign * 64.],
            at_point: Some(shaft.hit_point),
        }];
        distribute(&drive, &mut forces, &mut tires);
        assert_eq!(forces.len(), 3);
        let mut total = Vector::zeros();
        for (j, tire) in forces.iter().zip(tires.iter().filter(|t| t.grounded)) {
            assert_eq!(j.at_point, Some(tire.hit_point));
            let x = j.impulse[0] / (0.01 * tire.normal_force * tire.mu_lat);
            let z = j.impulse[2] / (0.01 * tire.normal_force * tire.mu_long);
            assert!((x.hypot(z) - 1.).abs() < 1e-5);
            total += Vector::from(j.impulse);
        }
        assert!((total - vector![48., 0., sign * 64.]).norm() < 1e-4);
    }
}
