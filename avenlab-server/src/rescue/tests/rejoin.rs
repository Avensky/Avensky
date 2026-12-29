use super::*;
use crate::world::regional_mixed_room::{paved_wheels, recovery_fixture};

fn stopped_brz() -> (WorldRuntime, RigidBodyHandle, Isometry<f32>) {
    let (world, live) = recovery_fixture();
    let mut room = WorldRuntime::from_parts(crate::state::SharedGameState::new(), world);
    room.mixed_live = Some(live);
    let (tx, _) = crate::outbox::channel();
    let (frame, _) = tokio::sync::watch::channel(None);
    let (_, input) = tokio::sync::watch::channel(None);
    room.join("car", tx, frame, input, None, 2);
    room.game.set_vehicle_id("car", "brz");
    let w = &mut room.physics;
    let h = w.spawn_vehicle_for_player("car".into(), [0.; 3], "brz", "red").unwrap();
    let live = room.mixed_live.as_mut().unwrap();
    for _ in 0..120 {
        assert!(live.before_step(w));
        w.step(SIMULATION_DT);
        live.after_step(w);
    }
    assert_eq!(paved_wheels(w, w.vehicles["car"].config, *w.bodies[h].position()), 4);
    room.remember_pavement();
    let (mark, _) = room.physics.vehicles["car"].tires.road_return.unwrap();
    assert!(room.roadside("car", "rejoin").is_err(), "already paved");
    let w = &mut room.physics;
    // A higher dirt shoulder is the first contact, even though pavement
    // still exists below it. Keep the road point in the resident window.
    let mut shoulder = mark;
    shoulder.translation.vector += vector![3.5, 0.04, 0.];
    w.colliders.insert(ColliderBuilder::cuboid(1.6, 0.02, 3.)
        .translation(vector![shoulder.translation.x, 1.02, shoulder.translation.z])
        .user_data(crate::loose_surface::Surface::Dirt as u128).build());
    w.relocate_vehicle("car", shoulder);
    assert_eq!(paved_wheels(w, w.vehicles["car"].config, shoulder), 0);
    (room, h, mark)
}

#[test]
fn rejoin_uses_the_driven_spot_and_preserves_fuel_and_damage() {
    let (mut room, h, mark) = stopped_brz();
    room.physics.vehicles.get_mut("car").unwrap().powertrain.fuel_liters = 7.;
    room.physics.vehicle_health.get_mut("car").unwrap().hp = 20.;
    let result = room.roadside("car", "rejoin").unwrap();
    assert_eq!(result["rejoined"], true);
    let w = &room.physics;
    assert_eq!(w.vehicles["car"].body, h);
    assert_eq!(*w.bodies[h].position(), mark);
    assert_eq!(w.bodies[h].linvel().norm(), 0.);
    assert_eq!(w.vehicles["car"].powertrain.fuel_liters, 7.);
    assert_eq!(w.vehicle_health["car"].hp, 20.);
    assert!(w.vehicles["car"].tires.road_return.is_none());
    assert!(w.soil.completed_rescues.is_empty());
    assert!(room.roadside("car", "rejoin").is_err());
}

#[test]
fn no_rejoin_in_motion_across_levels_into_obstacles_or_after_expiry() {
    let (mut room, h, mark) = stopped_brz();
    let shoulder = *room.physics.bodies[h].position();
    room.physics.bodies[h].set_linvel(vector![1., 0., 0.], true);
    assert!(room.roadside("car", "rejoin").is_err());
    room.physics.bodies[h].set_linvel(Vector::zeros(), true);
    let mut below = shoulder;
    below.translation.y -= 5.;
    room.physics.relocate_vehicle("car", below);
    assert!(room.roadside("car", "rejoin").is_err());
    assert_eq!(*room.physics.bodies[h].position(), below);
    room.physics.relocate_vehicle("car", shoulder);
    let w = &mut room.physics;
    w.simulation_time_s += 91.;
    assert!(room.roadside("car", "rejoin").is_err());
    let w = &mut room.physics;
    w.simulation_time_s -= 91.;
    w.colliders.insert(ColliderBuilder::cuboid(1., 1., 1.)
        .translation(mark.translation.vector).build());
    w.query_pipeline.update(&w.colliders);
    assert!(room.roadside("car", "rejoin").is_err());
    assert_eq!(*room.physics.bodies[h].position(), shoulder);
    let (mut harbor, _, _) = course();
    assert!(harbor.roadside("target", "rejoin").is_err());
}
