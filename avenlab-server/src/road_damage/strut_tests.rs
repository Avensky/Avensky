//! Real low side impacts, including the body-to-wheel coordinate transform.
use super::*;
use crate::{physics::SIMULATION_DT, support::tests::blank_world};

fn settled_brz() -> (PhysicsWorld, RigidBodyHandle) {
    let mut world = blank_world();
    let h = test_driver(&mut world, "brz");
    world
        .vehicles
        .get_mut("driver")
        .unwrap()
        .powertrain
        .engine_requested = false;
    for _ in 0..40 {
        world.step(SIMULATION_DT);
    }
    assert!(world.wheels[&h].iter().all(|wheel| wheel.grounded));
    (world, h)
}

fn side_strike(index: usize, door: bool, protected: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let (mut world, h) = settled_brz();
    world
        .vehicle_health
        .get_mut("driver")
        .unwrap()
        .spawn_protection_s = if protected { 2. } else { 0. };
    let c = world.vehicles["driver"].config;
    let (x, z) = c.support_mounts().nth(index).unwrap();
    let pose = *world.bodies[h].position();
    // Reach 40 mm above the lower edge of the BRZ's nearly vertical
    // side panel. A shorter post could hit the sloping undertray.
    let post_z = if door { 0. } else { z };
    let point = pose * point![x.signum() * 1.85, c.nominal_wheel_center_y(), post_z];
    let post = world.colliders.insert(
        ColliderBuilder::cuboid(0.06, 0.255, 0.10)
            .translation(point.coords)
            .build(),
    );
    world.bodies[h].set_linvel(pose.rotation * vector![18. * x.signum(), 0., 0.], true);
    let mut lateral_contact = false;
    for _ in 0..24 {
        world.step(SIMULATION_DT * 0.5);
        lateral_contact |= world
            .narrow_phase
            .contact_pairs_with(post)
            .filter(|pair| pair.has_any_active_contact || pair.total_impulse_magnitude() > 0.)
            .flat_map(|pair| &pair.manifolds)
            .any(|m| {
                pose.rotation
                    .inverse_transform_vector(&m.data.normal)
                    .x
                    .abs()
                    > 0.9
            });
    }
    assert!(
        lateral_contact,
        "missing side contact: mount={index} door={door} protected={protected}"
    );
    (world, h)
}

// Start from identical wheel loads and velocities in an empty world. Only the
// struts carry over, so the collision's residual yaw cannot cause this pull.
fn free_roll(wear: &Wear) -> f32 {
    let (mut world, h) = settled_brz();
    world
        .vehicle_health
        .get_mut("driver")
        .unwrap()
        .road_wear
        .suspension = wear.suspension;
    let pose = *world.bodies[h].position();
    world.bodies[h].set_linvel(pose.rotation * Vector::z() * 16., true);
    for _ in 0..30 {
        world.step(SIMULATION_DT);
    }
    let travel =
        pose.inverse_transform_vector(&(world.bodies[h].translation() - pose.translation.vector));
    assert!(travel.z > 5., "car failed to coast: {travel:?}");
    travel.x
}

#[test]
fn mirrored_front_post_strikes_change_only_that_wheel_until_full_service() {
    for i in [0, 1] {
        let (mut world, h) = side_strike(i, false, false);
        let health = world.vehicle_health.get_mut("driver").unwrap();
        let severity = health.road_wear.suspension[i].severity();
        assert_eq!(health.road_wear.suspension_flags(4), suspension::FRONT);
        let toe = health.road_wear.suspension[i].toe();
        let wheels = &world.wheels[&h];
        assert!(
            severity > 0. && severity <= 1.,
            "mount={i} severity={severity}"
        );
        assert_eq!(world.vehicles["driver"].steer, 0.);
        assert!(toe * wheels[i].offset.x > 0., "mount={i} toe={toe}");
        for (j, wheel) in wheels.iter().enumerate() {
            let expected = if i == j { toe } else { 0. };
            assert!(
                (wheel.steer_angle - expected).abs() < 1e-5,
                "hit={i} mount={j} actual={} expected={expected}",
                wheel.steer_angle
            );
            if i != j {
                assert_eq!(health.road_wear.suspension[j].severity(), 0.);
            }
        }

        // CCD can resolve a local strike without removing hull HP. Supply a
        // known shortfall to exercise both partial and complete service.
        health.hp = health.max_hp * 0.5;
        health.repair(1.);
        assert_eq!(health.road_wear.suspension[i].severity(), severity);
        assert_eq!(health.road_wear.suspension[i].toe(), toe);
        let damaged = free_roll(&health.road_wear);
        health.repair(health.max_hp);
        assert_eq!(health.road_wear.suspension[i].severity(), 0.);
        assert_eq!(health.road_wear.suspension[i].toe(), 0.);
        assert_eq!(health.road_wear.suspension_flags(4), 0);
        let serviced = free_roll(&health.road_wear);
        assert!(
            (damaged - serviced) * toe.signum() > 0.001,
            "mount={i} toe={toe} damaged={damaged} serviced={serviced}"
        );
        world.refresh_vehicle_wheel_snapshots();
        assert!(world.wheels[&h].iter().all(|w| w.steer_angle.abs() < 1e-5));
    }
}

#[test]
fn rear_post_weakens_one_damper_without_turning_the_front_wheels() {
    let (world, h) = side_strike(3, false, false);
    let wear = &world.vehicle_health["driver"].road_wear;
    assert_eq!(wear.suspension_flags(4), suspension::REAR);
    assert!(wear.suspension[3].damping(true) < 1.);
    assert_eq!(wear.suspension[2].damping(true), 1.);
    assert!(world.wheels[&h].iter().all(|w| w.steer_angle.abs() < 1e-5));
}

#[test]
fn central_door_and_spawn_protected_impacts_leave_alignment_intact() {
    for (door, protected) in [(true, false), (false, true)] {
        let (world, h) = side_strike(1, door, protected);
        let wear = &world.vehicle_health["driver"].road_wear;
        assert!(wear.suspension.iter().all(|s| s.severity() == 0.));
        assert!(world.wheels[&h].iter().all(|w| w.steer_angle.abs() < 1e-5));
    }
}
