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
fn marina_accepts_ground_fleet_and_preserves_the_active_body() {
    let (mut room, _input) = marina();
    let body = launch(&mut room, "hornet-quadcopter");
    let ground: Vec<Value> =
        serde_json::from_str(include_str!("../assets/staging-test-vehicles.json")).unwrap();
    let ground: Vec<_> = ground.iter().filter(|row| row["fleetGroup"].is_string()).collect();
    assert_eq!(ground.len(), 12);
    for vehicle in ground {
        let id = vehicle["id"].as_str().unwrap();
        assert_eq!(launch(&mut room, id), body, "{id}");
        let rig = &room.physics.vehicles["pilot"];
        assert_eq!(rig.config.motion, MotionClass::Ground, "{id}");
        assert_eq!(room.physics.wheels[&body].len(), 4, "{id}");
    }
    assert!(staging_fleet_config("stage-unknown").is_none());
}

#[test]
fn marina_harbor_rib_uses_the_helm_and_returns_to_its_clear_berth() {
    use rapier3d::prelude::{ColliderBuilder, Vector};

    let (mut room, sender) = marina();
    let truck = "stage-medium-truck";
    let body = launch(&mut room, truck);
    assert_eq!(launch(&mut room, "stage-harbor-rib"), body);
    assert!(room.physics.wheels[&body].is_empty());
    let berth = *room.physics.bodies[body].position();
    let start = berth.translation.vector;
    let bow = berth.rotation * Vector::z();
    let fuel = room.physics.vehicles["pilot"].powertrain.fuel_liters;
    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":0, "dt":0.0167, "throttle":0, "steer":0,
        "brake":0, "handbrake":0, "vehicleMask":1, "playerMask":0
    })).unwrap();
    let mut drive = |room: &mut WorldRuntime, ticks, throttle, steer| {
        packet.throttle = throttle;
        packet.steer = steer;
        for _ in 0..ticks {
            packet.seq += 1;
            sender.send_replace(Some(packet.clone()));
            room.tick(0.0);
        }
    };
    drive(&mut room, 120, 0.0, 0.0);
    let resting = room.physics.bodies[body].translation();
    let wave = room.physics.coast.as_ref().unwrap()
        .sample_water(resting.x, resting.z, room.physics.simulation_time_s).unwrap();
    assert!((resting.y - wave.height).abs() < 0.3, "hull {resting:?}, wave {}", wave.height);

    drive(&mut room, 360, 1.0, 0.0);
    let underway = *room.physics.bodies[body].translation();
    assert!((underway - start).dot(&bow) > 4.0, "launch {start:?}, underway {underway:?}");
    drive(&mut room, 240, 1.0, 0.55);
    let pose = *room.physics.bodies[body].position();
    let heading = pose.rotation * Vector::z();
    let turn = bow.cross(&heading).y.atan2(bow.dot(&heading));
    assert!(turn.abs() > 0.05, "helm changed heading by {turn} radians");
    assert!((pose.rotation * Vector::y()).y > 0.8);
    assert!(room.physics.vehicles["pilot"].powertrain.fuel_liters < fuel);

    let blocker = room.physics.colliders.insert(ColliderBuilder::ball(0.6).translation(start));
    let error = room.physics.recover_vehicle_for_player("pilot").unwrap_err();
    assert!(error.contains("occupied"), "{error}");
    assert_eq!(*room.physics.bodies[body].position(), pose);
    room.physics.colliders[blocker].set_translation(start + Vector::x() * 30.0);
    room.physics.recover_vehicle_for_player("pilot").unwrap();
    assert_eq!(*room.physics.bodies[body].position(), berth);
    assert_eq!(*room.physics.bodies[body].linvel(), Vector::zeros());
    assert_eq!(room.physics.vehicles["pilot"].powertrain.fuel_liters, fuel);

    drive(&mut room, 300, -1.0, 0.0);
    let astern = *room.physics.bodies[body].translation();
    assert!((astern - start).dot(&bow) < -1.0, "launch {start:?}, astern {astern:?}");
    assert_eq!(launch(&mut room, truck), body);
    assert_eq!(room.physics.wheels[&body].len(), 4);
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
