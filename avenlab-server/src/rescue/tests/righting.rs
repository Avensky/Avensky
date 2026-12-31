use super::*;

const ROAD: Real = 50.;

fn synchronize(room: &mut WorldRuntime) {
    let w = &mut room.physics;
    w.bodies
        .propagate_modified_body_positions_to_colliders(&mut w.colliders);
    w.query_pipeline.update(&w.colliders);
}

fn rollover() -> (WorldRuntime, RigidBodyHandle, RigidBodyHandle) {
    let (mut room, car, helper) = course();
    let w = &mut room.physics;
    w.land_tornado = false;
    w.vehicles.get_mut("target").unwrap().tires.depth = 0.;
    // A flat test deck well above the regular patrol routes and structures.
    w.colliders.insert(
        ColliderBuilder::cuboid(16., 0.25, 16.)
            .friction(1.2)
            .translation(vector![0., ROAD - 0.25, 0.])
            .build(),
    );
    let (half, center) = w.vehicles["target"].config.clearance_box();
    w.bodies[car].set_position(
        Isometry::new(
            vector![0., ROAD + half[1] + center[1], 0.],
            Vector::z() * std::f32::consts::PI,
        ),
        true,
    );
    w.bodies[helper].set_position(Isometry::translation(5., ROAD + 1., 0.), true);
    synchronize(&mut room);
    (room, car, helper)
}

fn call(room: &mut WorldRuntime) -> String {
    let status = room.roadside("target", "call").unwrap();
    assert_eq!(status["overturned"], true);
    assert_eq!(status["phase"], "waiting");
    room.roadside("helper", "status").unwrap()["righting"]["ticket"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn assert_recovered(room: &WorldRuntime, car: RigidBodyHandle) {
    let v = &room.physics.vehicles["target"];
    assert_eq!(v.body, car);
    assert!(v.tires.request.is_none());
    let body = &room.physics.bodies[car];
    assert!((body.rotation() * Vector::y()).y > 0.99);
    assert!((body.rotation() * Vector::z()).z > 0.99);
    assert_eq!((body.translation().x, body.translation().z), (0., 0.));
    assert!(body.translation().y + v.config.chassis_floor_y() >= ROAD + 0.049);
    assert!(
        room.physics
            .vehicle_recovery_support(v.config, *body.position(), ROAD)
    );
    assert_eq!(body.linvel().norm(), 0.);
    assert_eq!(body.angvel().norm(), 0.);
    if let Some(&deck) = room.physics.semis.get(&car) {
        assert_eq!(room.physics.bodies[deck].position(), body.position());
        assert_eq!(room.physics.bodies[deck].linvel().norm(), 0.);
    }
    assert!(room.physics.soil.completed_rescues.is_empty());
}

#[test]
fn road_and_trial_fleet_accept_a_bystander_on_the_roof_and_a_tow_on_the_side() {
    use crate::vehicle_setup::{config_for_vehicle, road_test_fleet, staging_fleet_config};
    use std::f32::consts::{FRAC_PI_2, PI};

    let (mut room, car, _) = rollover();
    for id in road_test_fleet() {
        let config = config_for_vehicle(id)
            .or_else(|| staging_fleet_config(id))
            .unwrap();
        room.game.set_vehicle_id("target", id);
        // Change the chassis in open space before resting its actual roof or
        // side on the road. A tall truck must still find the same deck.
        room.physics.bodies[car].set_position(Isometry::translation(0., ROAD + 3., 0.), true);
        room.physics
            .configure_vehicle_for_player("target", config)
            .unwrap();
        for angle in [PI, FRAC_PI_2] {
            let w = &mut room.physics;
            let chassis = &w.colliders[w.bodies[car].colliders()[0]];
            let mut pose = Isometry::new(Vector::zeros(), Vector::z() * angle);
            let shape_pose = pose * *chassis.position_wrt_parent().unwrap();
            pose.translation.y = ROAD - chassis.shape().compute_aabb(&shape_pose).mins.y;
            w.bodies[car].set_position(pose, true);
            w.align_semi(car, pose);
            synchronize(&mut room);
            assert!(room.overturned("target"), "{id}");
            let ticket = call(&mut room);
            if angle == PI {
                room.right_vehicle("helper", &ticket)
                    .unwrap_or_else(|e| panic!("{id}: {e}"));
            } else {
                room.physics.simulation_time_s += CALL_WAIT;
                room.service_roadside();
            }
            assert!(!room.overturned("target"), "{id}");
            assert_recovered(&room, car);
        }
    }
}

#[test]
fn a_delivery_or_an_attached_flatbed_blocks_righting_even_without_a_dispatch_job() {
    let (mut room, car, truck) = rollover();
    let w = &mut room.physics;
    let parked = Isometry::translation(0., w.vehicles["helper"].config.nominal_chassis_y(ROAD), 0.);
    let overturned = Isometry::new(
        parked.translation.vector,
        Vector::z() * std::f32::consts::PI,
    );
    w.bodies[truck].set_position(overturned, true);
    w.bodies[car].set_position(
        Isometry::translation(
            4.,
            w.vehicles["target"].config.nominal_chassis_y(ROAD),
            -7.4,
        ),
        true,
    );
    synchronize(&mut room);
    assert!(room.ready_to_right("helper"));
    room.physics.set_delivery_pallet("helper", true);
    assert!(room.roadside("helper", "call").is_err());
    room.physics.set_delivery_pallet("helper", false);

    room.physics.bodies[truck].set_position(parked, true);
    room.physics.attach_trailer(truck).unwrap();
    room.physics.bodies[truck].set_position(overturned, true);
    assert!(room.roadside("helper", "call").is_err());
    room.physics.detach_trailer(truck);

    room.physics.bodies[truck].set_position(parked, true);
    room.physics.attach_friend_vehicle(truck, car, &[]).unwrap();
    for (id, handle) in [("helper", truck), ("target", car)] {
        room.physics.bodies[handle].set_rotation(overturned.rotation, true);
        assert!(room.overturned(id));
        assert!(room.roadside(id, "call").is_err());
    }
    assert_eq!(room.physics.friend_cargo(truck), Some(car));
}

#[test]
fn driver_needs_a_live_call_and_preserves_damage_fuel_and_location() {
    let (mut room, car, _) = rollover();
    assert!(room.righting_offer("helper", None).is_none());
    assert!(room.right_vehicle("helper", "made-up").is_err());
    let first = call(&mut room);
    assert!(room.right_vehicle("target", &first).is_err());
    room.roadside("target", "cancel").unwrap();
    let ticket = call(&mut room);
    assert!(room.right_vehicle("helper", &first).is_err());
    let train = &mut room.physics.vehicles.get_mut("target").unwrap().powertrain;
    train.condition = 0.53;
    train.fuel_liters = 8.;
    let health = room.physics.vehicle_health.get_mut("target").unwrap();
    health.hp = 19.;
    health.road_parts = 0x2333;
    health.road_wear.hood = crate::road_damage::Hood::Tied;
    room.right_vehicle("helper", &ticket).unwrap();
    assert_recovered(&room, car);
    let train = &room.physics.vehicles["target"].powertrain;
    assert_eq!((train.condition, train.fuel_liters), (0.53, 8.));
    let health = &room.physics.vehicle_health["target"];
    assert_eq!((health.hp, health.road_parts), (19., 0x2333));
    assert_eq!(health.road_wear.hood.wire(), Some(81));
    assert!(room.right_vehicle("helper", &ticket).is_err());
}

#[test]
fn rechecks_motion_distance_and_winch_reservations() {
    let (mut room, car, rig) = rollover();
    room.physics.bodies[car].set_angvel(Vector::y(), true);
    assert!(room.roadside("target", "call").is_err());
    room.physics.bodies[car].set_angvel(Vector::zeros(), true);
    let ticket = call(&mut room);
    room.physics.bodies[car].set_linvel(Vector::x(), true);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.physics.bodies[car].set_linvel(Vector::zeros(), true);
    room.physics.bodies[rig].set_linvel(Vector::z(), true);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.physics.bodies[rig].set_linvel(Vector::zeros(), true);
    room.physics.bodies[rig].set_translation(vector![10., ROAD + 1., 0.], true);
    synchronize(&mut room);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.roadside("helper", "assist").unwrap();
    room.physics.bodies[rig].set_translation(vector![5., ROAD + 1., 0.], true);
    synchronize(&mut room);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.physics.simulation_time_s += HOOKUP;
    room.service_roadside();
    assert_recovered(&room, car);
}

#[test]
fn supported_walker_needs_clear_space_and_attempts_are_rate_limited() {
    let (mut room, car, _) = rollover();
    let ticket = call(&mut room);
    room.enable_hub();
    room.place_test_walker("helper", [2., ROAD, 0.], false);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.place_test_walker("helper", [2., ROAD, 0.], true);
    assert!(room.righting_offer("helper", Some("other")).is_none());
    assert_eq!(
        room.righting_offer("helper", Some("target")).unwrap()["ticket"],
        ticket
    );
    // Parking a box at the opposite fender leaves line of sight open.
    let block = room.physics.colliders.insert(
        ColliderBuilder::cuboid(0.3, 0.6, 0.3)
            .translation(vector![-0.7, ROAD + 0.7, 0.])
            .build(),
    );
    synchronize(&mut room);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.physics.colliders[block].set_translation(vector![-5., ROAD + 0.7, 0.]);
    synchronize(&mut room);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.physics.simulation_time_s += 1.;
    assert_eq!(
        room.right_vehicle("helper", &ticket).unwrap()["righted"],
        true
    );
    assert_recovered(&room, car);
}

#[test]
fn free_roam_tow_resolves_in_place_when_safe() {
    let (mut room, car, _) = rollover();
    let ticket = call(&mut room);
    room.physics.simulation_time_s += CALL_WAIT;
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.service_roadside();
    assert_recovered(&room, car);
}

#[test]
fn blocked_sight_missing_axle_support_and_walkers_prevent_righting() {
    let (mut room, car, rig) = rollover();
    let ticket = call(&mut room);
    let wall = room.physics.colliders.insert(
        ColliderBuilder::cuboid(0.1, 1.5, 2.)
            .translation(vector![2.5, ROAD + 1., 0.])
            .build(),
    );
    synchronize(&mut room);
    assert!(room.righting_offer("helper", None).is_none());
    assert!(room.right_vehicle("helper", &ticket).is_err());
    room.physics.colliders[wall].set_translation(vector![10., ROAD + 1., 0.]);
    let pose = *room.physics.bodies[car].translation();
    let helper_pose = *room.physics.bodies[rig].translation();
    // The center still sees the deck, but the front axle is over its edge.
    let edge = vector![0., 0., 15.7];
    room.physics.bodies[car].set_translation(pose + edge, true);
    room.physics.bodies[rig].set_translation(helper_pose + edge, true);
    synchronize(&mut room);
    assert!(room.righting_offer("helper", None).is_some());
    assert!(room.right_vehicle("helper", &ticket).is_err());
    assert_eq!(*room.physics.bodies[car].translation(), pose + edge);
    room.physics.bodies[car].set_translation(pose, true);
    room.physics.bodies[rig].set_translation(helper_pose, true);
    synchronize(&mut room);
    room.physics.simulation_time_s += 1.;
    room.enable_hub();
    let (tx, _) = crate::outbox::channel();
    let (frame, _) = tokio::sync::watch::channel(None);
    let (_, inputs) = tokio::sync::watch::channel(None);
    room.join("observer", tx, frame, inputs, None, 10);
    room.place_test_walker("observer", [1.05, ROAD, 0.], true);
    assert!(room.right_vehicle("helper", &ticket).is_err());
    assert!(room.overturned("target"));
    room.place_test_walker("observer", [3., ROAD, 0.], true);
    room.physics.simulation_time_s += 1.;
    room.right_vehicle("helper", &ticket).unwrap();
    assert_recovered(&room, car);
}

#[test]
fn slide_to_a_stop_call_for_help_and_drive_away_with_damage() {
    let (mut room, car, _) = rollover();
    let w = &mut room.physics;
    w.vehicle_health
        .get_mut("target")
        .unwrap()
        .spawn_protection_s = 0.;
    let mut start = *w.bodies[car].translation();
    start.z = -6.;
    w.bodies[car].set_translation(start, true);
    w.bodies[car].set_linvel(Vector::z() * 8., true);
    synchronize(&mut room);
    assert!(room.roadside("target", "call").is_err());
    for _ in 0..180 {
        room.physics.step(crate::physics::SIMULATION_DT);
    }
    let stopped = *room.physics.bodies[car].translation();
    let health = &room.physics.vehicle_health["target"];
    let hp = health.hp;
    assert!(stopped.z > start.z + 2. && hp < health.max_hp);
    let ticket = call(&mut room);
    room.right_vehicle("helper", &ticket).unwrap();
    let b = &room.physics.bodies[car];
    assert_eq!(
        (b.translation().x, b.translation().z),
        (stopped.x, stopped.z)
    );
    assert_eq!(room.physics.vehicle_health["target"].hp, hp);
    assert!((b.rotation() * Vector::y()).y > 0.99);
    let v = room.physics.vehicles.get_mut("target").unwrap();
    v.brake = 0.;
    v.throttle = 0.65;
    for _ in 0..100 {
        room.physics.step(crate::physics::SIMULATION_DT);
    }
    assert!(room.physics.bodies[car].translation().z > stopped.z + 1.);
    assert_eq!(room.physics.vehicle_health["target"].hp, hp);
}
