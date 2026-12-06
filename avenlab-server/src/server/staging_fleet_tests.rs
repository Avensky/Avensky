use crate::physics::PhysicsWorld;
use crate::state::{InputPacket, SharedGameState};
use crate::vehicle_setup::staging_fleet_config;
use crate::vehicle_state::MotionClass;
use crate::world_sessions::WorldRuntime;
use serde_json::{Value, json};
use tokio::sync::watch;

fn marina() -> (WorldRuntime, watch::Sender<Option<InputPacket>>) {
    let map = serde_json::from_value(super::marina_document().unwrap()).unwrap();
    let mut physics = PhysicsWorld::from_editor_document(map).unwrap();
    physics.set_combat_allowed(false);
    let mut room = WorldRuntime::from_parts(SharedGameState::new(), physics);
    let (tx, _events) = crate::outbox::channel();
    let (frame, _frames) = watch::channel(None);
    let (input, mailbox) = watch::channel(None);
    room.join("pilot", tx, frame, mailbox, Some(crate::spawn::Team::Red), 1);
    (room, input)
}

fn launch(room: &mut WorldRuntime, id: &str) -> rapier3d::prelude::RigidBodyHandle {
    let config = staging_fleet_config(id).unwrap();
    let body = room.physics.launch_staging_craft("pilot", id, "red", config).unwrap();
    room.game.attach_body("pilot", body);
    room.game.set_vehicle_id("pilot", id);
    body
}

#[test]
fn marina_accepts_the_six_fleet_trucks_and_preserves_the_active_body() {
    let (mut room, _input) = marina();
    let body = launch(&mut room, "hornet-quadcopter");
    let trucks: Vec<Value> =
        serde_json::from_str(include_str!("../assets/staging-test-vehicles.json")).unwrap();
    let trucks: Vec<_> = trucks.iter().filter(|row| row["fleetGroup"] == "truck").collect();
    assert_eq!(trucks.len(), 6);
    for truck in trucks {
        let id = truck["id"].as_str().unwrap();
        assert_eq!(launch(&mut room, id), body, "{id}");
        let rig = &room.physics.vehicles["pilot"];
        assert_eq!(rig.config.motion, MotionClass::Ground, "{id}");
        assert_eq!(room.physics.wheels[&body].len(), 4, "{id}");
    }
    assert!(staging_fleet_config("stage-van").is_none());
}

#[test]
fn marina_drone_holds_after_input_expires_and_accepts_new_commands() {
    let (mut room, sender) = marina();
    let body = launch(&mut room, "hornet-quadcopter");
    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0.6, "steer":0.3,
        "brake":0, "handbrake":1, "vehicleMask":0, "playerMask":0
    })).unwrap();
    let start = *room.physics.bodies[body].translation();
    for _ in 0..20 {
        sender.send_replace(Some(packet.clone()));
        packet.seq += 1;
        for _ in 0..6 { room.tick(0.0); }
    }
    assert!(room.physics.bodies[body].translation().y > start.y + 1.0);
    for _ in 0..180 { room.tick(0.0); }
    let drone = &room.physics.vehicles["pilot"];
    assert!(room.game.entities["pilot"].last_packet.is_none());
    assert_eq!((drone.throttle, drone.handbrake, drone.steer, drone.brake), (0.0, 0.0, 0.0, 0.0));
    let hold = *room.physics.bodies[body].translation();
    for _ in 0..60 { room.tick(0.0); }
    assert!((room.physics.bodies[body].translation() - hold).norm() < 0.5);
    packet.throttle = 0.0;
    packet.handbrake = 0.0;
    packet.steer = 0.0;
    packet.brake = 1.0;
    sender.send_replace(Some(packet));
    for _ in 0..25 { room.tick(0.0); }
    assert!(room.physics.bodies[body].translation().y < hold.y - 0.1);
}
