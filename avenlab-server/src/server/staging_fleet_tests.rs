use crate::physics::PhysicsWorld;
use crate::state::{InputPacket, SharedGameState};
use crate::vehicle_setup::staging_fleet_config;
use crate::vehicle_state::MotionClass;
use crate::world_sessions::WorldRuntime;
use serde_json::{Value, json};
use tokio::sync::watch;

fn marina() -> (WorldRuntime, watch::Sender<Option<InputPacket>>) {
    let map = serde_json::from_value(super::marina_document(true).unwrap()).unwrap();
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
    let body = room.physics.launch_staging_craft("pilot", id, "red", config, None).unwrap();
    room.game.attach_body("pilot", body);
    room.game.set_vehicle_id("pilot", id);
    body
}

#[test]
fn marina_work_equipment_checks_driver_park_support_and_input_age() {
    check_parked_equipment("stage-medium-truck");
    check_parked_equipment(crate::world_sessions::work_equipment::CENTENNIAL);
}

fn check_parked_equipment(id: &str) {
    // Reuse the level test pad with the real Free Drive chassis. Workshop
    // pickups have no editor/marina admission through staging_fleet_config.
    let (mut room, sender) = marina();
    let config = crate::world::regional_mixed_room::palm_vehicle_config(id).unwrap();
    let body = room.physics.launch_staging_craft("pilot", id, "red", config, None).unwrap();
    room.attach_spawned_vehicle("pilot", id, body);
    let pose = |room: &WorldRuntime| room.game.entities["pilot"].work.as_ref().unwrap().pose();
    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0, "steer":0,
        "brake":1, "handbrake":0, "vehicleMask":1, "playerMask":64, "cockpit_mask":193
    })).unwrap();
    let pickup = id == crate::world_sessions::work_equipment::CENTENNIAL;
    if pickup {
        assert!(staging_fleet_config(id).is_none());
        packet.playerMask |= 1 << 15;
    }
    // Sit under the service brake without a parking latch.
    for _ in 0..90 {
        packet.seq += 1;
        sender.send_replace(Some(packet.clone()));
        room.tick(0.);
    }
    assert_eq!(pose(&room), 0);
    assert_eq!(room.physics.vehicles["pilot"].player_flags, packet.playerMask);
    packet.parking_brake = Some(1.);
    packet.seq += 1;
    sender.send_replace(Some(packet.clone()));
    room.physics.wheels.get_mut(&body).unwrap()[0].grounded = false;
    room.tick(0.);
    assert_eq!(pose(&room), 0);
    for _ in 0..30 { room.tick(0.); }
    let held = pose(&room);
    assert!((1..158).contains(&held));
    for _ in 0..40 { room.tick(0.); }
    assert_eq!(pose(&room), held, "stale deploy must freeze");
    packet.parking_brake = Some(0.);
    packet.throttle = 1.;
    packet.brake = 0.;
    packet.seq += 1;
    sender.send_replace(Some(packet));
    room.tick(0.);
    let car = &room.physics.vehicles["pilot"];
    assert_eq!((car.throttle, car.brake), (0., 1.));
    for _ in 0..40 { room.tick(0.); }
    assert_eq!(pose(&room), 0);
    assert_eq!(room.physics.vehicles["pilot"].throttle, 0.);
}

#[test]
fn marina_work_equipment_centennial_carries_one_pallet_and_recovers_empty_sag() {
    use crate::world_sessions::work_equipment::CENTENNIAL;
    let (mut room, sender) = marina();
    let config = crate::world::regional_mixed_room::palm_vehicle_config(CENTENNIAL).unwrap();
    let h = room.physics.launch_staging_craft("pilot", CENTENNIAL, "red", config, None).unwrap();
    room.attach_spawned_vehicle("pilot", CENTENNIAL, h);
    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0, "steer":0,
        "brake":1, "handbrake":0, "vehicleMask":1, "playerMask":0, "cockpit_mask":193
    })).unwrap();
    let mut run = |room: &mut WorldRuntime, mask: u16, ticks: usize, park: bool, throttle: f32| {
        packet.parking_brake = Some(if park { 1. } else { 0. });
        packet.playerMask = mask;
        packet.throttle = throttle;
        packet.brake = if throttle == 0. { 1. } else { 0. };
        for _ in 0..ticks {
            packet.seq += 1;
            sender.send_replace(Some(packet.clone()));
            room.tick(0.);
        }
    };
    let sample = |room: &WorldRuntime| {
        let wheels = &room.physics.wheels[&h];
        assert!(wheels.iter().all(|w| w.grounded && w.compression < config.suspension_max_length - 0.01));
        let axle = &wheels[2..];
        let rear = axle.iter().map(|w| w.normal_force).sum::<f32>();
        let compression = axle.iter().map(|w| w.compression).sum::<f32>() / 2.;
        let body = &room.physics.bodies[h];
        (body.mass(), rear, compression, body.mass_properties().local_mprops.local_com.z)
    };
    let pose = |room: &WorldRuntime| room.game.entities["pilot"].work.as_ref().unwrap().pose();
    let load = |room: &WorldRuntime| room.physics.vehicles["pilot"].bed_load.reading();
    const GRIP: u16 = 1 << 12;
    run(&mut room, 0, 150, true, 0.);
    let empty = sample(&room);
    run(&mut room, GRIP, 100, true, 0.);
    assert_eq!(load(&room), 0, "closed gate");
    run(&mut room, 64, 146, true, 0.);
    assert_eq!(pose(&room), 255);
    run(&mut room, GRIP, 36, true, 0.);
    assert!((1..255).contains(&load(&room)));
    run(&mut room, 128, 6, true, 0.);
    assert_eq!(pose(&room), 255, "never close across a moving pallet");
    run(&mut room, 0, 50, true, 0.);
    assert_eq!(load(&room), 0);
    assert_eq!(room.physics.bodies[h].mass(), empty.0);
    run(&mut room, GRIP, 260, true, 0.);
    assert_eq!(load(&room), 255);
    assert!(room.physics.vehicles["pilot"].freight.is_none());
    assert!(!room.physics.vehicles["pilot"].delivery_pallet);
    let full = sample(&room);
    println!("Centennial (kg, rear N, rear compression m, COM z) empty {empty:?} secured {full:?}");
    assert!((full.0 - empty.0 - 320.).abs() < 0.02);
    assert!(full.1 > empty.1 + 2000. && full.2 > empty.2 + 0.003 && full.3 < empty.3 - 0.1);
    run(&mut room, 0, 1, true, 0.);
    run(&mut room, GRIP, 22, true, 0.);
    run(&mut room, 0, 160, false, 1.);
    assert_eq!((load(&room), pose(&room)), (255, 0));
    assert_eq!(room.physics.vehicles["pilot"].throttle, 0.);
    run(&mut room, 0, 10, false, 0.);
    run(&mut room, 64, 155, true, 0.);
    run(&mut room, GRIP, 100, true, 0.);
    run(&mut room, 0, 150, true, 0.);
    assert_eq!(load(&room), 0);
    let restored = sample(&room);
    assert!((restored.0 - empty.0).abs() < 0.02 && (restored.2 - empty.2).abs() < 0.005);
    assert_eq!(room.physics.vehicles["pilot"].config.suspension_sag, config.suspension_sag);
    run(&mut room, GRIP, 100, true, 0.);
    assert_eq!(load(&room), 255);
    let new_body = launch(&mut room, "stage-medium-truck");
    assert_eq!(new_body, h);
    assert_eq!(load(&room), 0, "replacement must forget its predecessor's cargo");
}

#[test]
fn marina_work_equipment_two_drivers_transfer_one_pump_on_the_flat_apron() {
    use crate::physics::construction::FORKLIFT;
    use crate::world_sessions::{fork_transfer::{Hint, view}, work_equipment::CENTENNIAL};
    use rapier3d::prelude::*;
    const OFFER: u16 = 1 << 12;
    const ACCEPT: u16 = 1 << 9;
    // Real bodies and player mailboxes on a level test surface. Do not install
    // the yard's crane, crates or construction input handler in Free Drive.
    let (mut room, truck) = marina();
    let (tx, _events) = crate::outbox::channel();
    let (frame, _frames) = watch::channel(None);
    let (operator, mailbox) = watch::channel(None);
    room.join("lift", tx, frame, mailbox, Some(crate::spawn::Team::Red), 2);
    let mut spawn = |id: &str, model: &str, x: f32, z: f32| {
        let config = crate::world::regional_mixed_room::palm_vehicle_config(model).unwrap();
        let h = room.physics.launch_staging_craft(id, model, "red", config, None).unwrap();
        room.attach_spawned_vehicle(id, model, h);
        let pose = Isometry::new(vector![x, config.nominal_chassis_y(0.12), z],
            vector![0., std::f32::consts::FRAC_PI_2, 0.]);
        room.physics.bodies[h].set_position(pose, true);
        h
    };
    let bed = spawn("pilot", CENTENNIAL, -409.99, -294.);
    let lift = spawn("lift", FORKLIFT, -415., -294.10);
    room.physics.vehicles.get_mut("lift").unwrap().forks = Some(Default::default());
    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0, "steer":0, "brake":1,
        "handbrake":0, "vehicleMask":1, "playerMask":0, "cockpit_mask":193
    })).unwrap();
    packet.parking_brake = Some(1.);
    let mut run = |room: &mut WorldRuntime, cab: u16, hands: Option<u16>, ticks: usize| {
        for _ in 0..ticks {
            packet.seq += 1;
            packet.playerMask = cab;
            truck.send_replace(Some(packet.clone()));
            if let Some(bits) = hands {
                packet.playerMask = bits;
                operator.send_replace(Some(packet.clone()));
            }
            room.tick(0.);
        }
    };
    let load = |room: &WorldRuntime| room.physics.vehicles["pilot"].bed_load.reading();
    let mass = |room: &WorldRuntime| (room.physics.bodies[bed].mass(), room.physics.bodies[lift].mass());
    let status = |room: &WorldRuntime| view(&room.physics, &room.physics.vehicles["lift"], false).unwrap();
    run(&mut room, 0, Some(0), 150);
    let empty = mass(&room);
    run(&mut room, 64, Some(64), 150);
    run(&mut room, 0, Some(0), 4);
    assert_eq!(status(&room), (255, false, Hint::Empty), "bed {:?} lift {:?}",
        room.physics.bodies[bed].position(), room.physics.bodies[lift].position());
    run(&mut room, OFFER, Some(0), 90);
    run(&mut room, 0, Some(0), 60);
    assert_eq!(status(&room).2, Hint::ToForks);
    let full = mass(&room);
    assert!((full.0 - empty.0 - 320.).abs() < 0.02);
    run(&mut room, 0, Some(OFFER), 100);
    assert_eq!(load(&room), 255, "one driver's hold alone cannot transfer");
    run(&mut room, ACCEPT, Some(OFFER), 30);
    assert_eq!(status(&room).2, Hint::Moving);
    assert_eq!(view(&room.physics, &room.physics.vehicles["pilot"], true), Some(status(&room)));
    assert!((1..255).contains(&load(&room)));
    assert_eq!(mass(&room), full);
    run(&mut room, ACCEPT, None, 45);
    assert_eq!(load(&room), 255, "missing operator sample cancels");
    run(&mut room, ACCEPT, Some(OFFER), 95);
    assert_eq!(load(&room), 255, "both must release before resuming");
    run(&mut room, 0, Some(0), 3);
    run(&mut room, ACCEPT, Some(OFFER), 110);
    let carried = mass(&room);
    assert_eq!(load(&room), 0);
    assert!(status(&room).1);
    assert!((carried.0 - empty.0).abs() < 0.02 && (carried.1 - empty.1 - 320.).abs() < 0.02);
    let high = room.physics.bodies[lift].mass_properties().local_mprops.local_com.y;
    run(&mut room, OFFER, Some(128), 105);
    assert_eq!(load(&room), 0, "no duplicate practice pallet");
    assert!(room.physics.bodies[lift].mass_properties().local_mprops.local_com.y < high - 0.01);
    run(&mut room, 0, Some(64), 95);
    run(&mut room, 0, Some(0), 10);
    assert_eq!(status(&room).2, Hint::ToBed);
    run(&mut room, ACCEPT, Some(OFFER), 40);
    run(&mut room, 0, Some(OFFER), 1);
    assert_eq!(load(&room), 0);
    assert!(status(&room).1);
    run(&mut room, 0, Some(0), 3);
    run(&mut room, ACCEPT, Some(OFFER), 90);
    assert_eq!(load(&room), 255);
    assert!(!status(&room).1);
    assert_eq!(mass(&room), full);
}

#[test]
fn marina_accepts_ground_fleet_and_preserves_the_active_body() {
    let (mut room, _input) = marina();
    let body = launch(&mut room, "hornet-quadcopter");
    let ground: Vec<Value> =
        serde_json::from_str(include_str!("../assets/staging-test-vehicles.json")).unwrap();
    let normalized: Vec<Value> =
        serde_json::from_str(include_str!("../assets/normalized-road.json")).unwrap();
    let ground: Vec<_> = ground.iter().chain(normalized.iter()).filter(|row| row["fleetGroup"].is_string()).collect();
    assert_eq!(ground.len(), 52);
    assert!(ground.iter().any(|row| row["id"] == "stage-silverado-ambulance"));
    for id in ["stage-coast-86-v1", "stage-coast-86-v2"] {
        assert!(staging_fleet_config(id).is_none(), "{id} must not be a standalone vehicle");
    }
    for vehicle in ground {
        let id = vehicle["id"].as_str().unwrap();
        assert_eq!(launch(&mut room, id), body, "{id}");
        let rig = &room.physics.vehicles["pilot"];
        assert_eq!(rig.config.motion, MotionClass::Ground, "{id}");
        assert_eq!(room.physics.wheels[&body].len(), rig.config.wheels, "{id}");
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

fn work_sample(room: &mut WorldRuntime, mask: u16, ticks: usize) {
    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0, "steer":0,
        "brake":1, "handbrake":0, "vehicleMask":1, "playerMask":mask
    })).unwrap();
    for _ in 0..ticks {
        room.physics.apply_player_input_packet("pilot", &packet);
        room.physics.step(crate::physics::SIMULATION_DT);
        packet.seq += 1;
    }
}

fn construction(room: &WorldRuntime) -> Value {
    serde_json::to_value(room.physics.construction_view()).unwrap()
}

fn loaded_forklift(room: &mut WorldRuntime) -> (rapier3d::prelude::RigidBodyHandle, Value) {
    room.physics.install_construction_yard();
    let body = launch(room, "stage-forklift");
    work_sample(room, 0, 90);
    let original = construction(room);
    let x = original["cargo"][0]["position"][0].as_f64().unwrap() as f32;
    assert!((room.physics.bodies[body].translation().x + 415.).abs() < 0.2);

    let mut position = *room.physics.bodies[body].translation();
    // Start with the tines centered under the first marked pallet.
    position.x = x - 1.47;
    room.physics.bodies[body].set_translation(position, true);
    work_sample(room, 1 << 12, 1);
    assert_eq!(construction(room)["equipment"]["loaded"], true);
    (body, original)
}

#[test]
fn marina_forklift_blocks_righting_until_the_driver_releases_the_pallet() {
    use rapier3d::prelude::{Isometry, Vector};

    let (mut room, _input) = marina();
    let (body, _) = loaded_forklift(&mut room);
    let parked = *room.physics.bodies[body].position();
    let overturned = parked * Isometry::new(Vector::zeros(), Vector::z() * std::f32::consts::PI);
    let tip = |room: &mut WorldRuntime| {
        let rig = &mut room.physics.bodies[body];
        rig.set_position(overturned, true);
        rig.set_linvel(Vector::zeros(), true);
        rig.set_angvel(Vector::zeros(), true);
    };
    tip(&mut room);
    let status = room.roadside("pilot", "status").unwrap();
    assert_eq!(status["overturned"], true);
    assert_eq!(status["can_call"], false);
    assert!(room.roadside("pilot", "call").is_err());
    assert_eq!(construction(&room)["equipment"]["loaded"], true);

    room.physics.bodies[body].set_position(parked, true);
    work_sample(&mut room, 0, 1);
    work_sample(&mut room, 1 << 12, 1);
    assert_eq!(construction(&room)["equipment"]["loaded"], false);
    tip(&mut room);
    assert_eq!(room.roadside("pilot", "call").unwrap()["phase"], "waiting");
}

#[test]
fn marina_forklift_lifts_moves_releases_and_keeps_pallets_after_switching() {
    let (mut room, _input) = marina();
    let (body, original) = loaded_forklift(&mut room);
    let x = original["cargo"][0]["position"][0].as_f64().unwrap();
    work_sample(&mut room, 1 << 6, 70);
    let raised = construction(&room);
    let y = raised["cargo"][0]["position"][1].as_f64().unwrap();
    assert!(y > original["cargo"][0]["position"][1].as_f64().unwrap() + 0.7, "{raised}");
    assert!(raised["equipment"]["lift"].as_f64().unwrap() > 0.85, "{raised}");

    let mut drive: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0.55, "steer":0,
        "brake":0, "handbrake":0, "vehicleMask":1, "playerMask":0
    })).unwrap();
    for _ in 0..100 {
        drive.seq += 1;
        room.physics.apply_player_input_packet("pilot",&drive);
        room.physics.step(crate::physics::SIMULATION_DT);
    }
    work_sample(&mut room, 0, 75);
    let moved = construction(&room);
    assert!(moved["cargo"][0]["position"][0].as_f64().unwrap() > x + 1.0, "{moved}");
    work_sample(&mut room, 1 << 7, 60);
    work_sample(&mut room, 1 << 12, 30);
    let released = construction(&room);
    assert_eq!(released["equipment"]["loaded"], false);
    assert!(released["cargo"][0]["position"][1].as_f64().unwrap() < y - 0.5, "{released}");
    let rest = released["cargo"][0]["position"].clone();
    assert_eq!(launch(&mut room, "stage-zbl-excavator"), body);
    assert_eq!(construction(&room)["cargo"][0]["position"], rest);
}

#[test]
fn marina_excavator_controls_separate_joints_and_stops_when_input_expires() {
    let (mut room, _input) = marina();
    room.physics.install_construction_yard();
    let body = launch(&mut room, "stage-zbl-excavator");
    work_sample(&mut room, 1 << 6, 75);
    let raised = construction(&room);
    assert!(raised["equipment"]["boom"].as_f64().unwrap() > 0.5, "{raised}");
    assert_eq!(raised["equipment"]["stick"], 0.);
    assert_eq!(raised["equipment"]["bucket"], 0.);
    work_sample(&mut room, 1 << 8, 30);
    work_sample(&mut room, 1 << 10, 30);
    let curled = construction(&room);
    assert!(curled["equipment"]["stick"].as_f64().unwrap() > 0.25, "{curled}");
    assert!(curled["equipment"]["bucket"].as_f64().unwrap() > 0.35, "{curled}");
    for _ in 0..60 { room.physics.step(crate::physics::SIMULATION_DT); }
    assert_eq!(construction(&room)["equipment"], curled["equipment"]);
    work_sample(&mut room, 1 << 11, 20);
    assert!(construction(&room)["equipment"]["bucket"].as_f64().unwrap() < curled["equipment"]["bucket"].as_f64().unwrap());
    room.physics.recover_vehicle_for_player("pilot").unwrap();
    assert_eq!(construction(&room)["equipment"]["boom"], 0.);
    assert_eq!(room.physics.vehicles["pilot"].body, body);
}

fn fill_truck(room: &mut WorldRuntime) -> f64 {
    let body = launch(room, "stage-zbl-excavator");
    work_sample(room, 0, 90);
    let initial = construction(room);
    assert_eq!(initial["earthworks"]["truckLoad"], 0.);

    work_sample(room, 1 << 11, 58); // Open the bucket.
    work_sample(room, 1 << 7, 8); // Lower the teeth into the loose pile.
    work_sample(room, 1 << 10, 54); // Curl through the pile.
    let scooped = construction(room);
    let load = scooped["equipment"]["bucketSoil"].as_f64().unwrap();
    assert!(load > 0.1 && load <= 0.551, "body={:?}, {scooped}", room.physics.bodies[body].translation());
    assert_ne!(scooped["earthworks"]["heights"], initial["earthworks"]["heights"]);
    assert_eq!(scooped["earthworks"]["truckLoad"], 0.);

    work_sample(room, 1 << 6, 68); // Raise high enough to clear the rails.
    work_sample(room, 1 << 13, 83); // Swing toward the truck.
    assert_eq!(construction(room)["equipment"]["dumpAligned"], true);
    work_sample(room, 1 << 11, 70); // Tip the load into the bed.
    work_sample(room, 0, 80);
    let dumped = construction(room);
    assert_eq!(dumped["equipment"]["bucketSoil"], 0., "{dumped}");
    assert!((dumped["earthworks"]["truckLoad"].as_f64().unwrap() - load).abs() < 0.0001, "{dumped}");
    assert_eq!(dumped["earthworks"]["spills"], json!([]));
    assert_eq!(dumped["earthworks"]["heights"], scooped["earthworks"]["heights"]);
    load
}

#[test]
fn marina_excavator_digs_and_loads_the_parked_truck() {
    let (mut room, _input) = marina();
    room.physics.install_construction_yard();
    fill_truck(&mut room);
    let dumped = construction(&room);
    launch(&mut room, "stage-forklift");
    assert_eq!(construction(&room)["earthworks"], dumped["earthworks"]);
}

#[test]
fn marina_fill_run_carries_soil_by_road_to_the_aggregate_yard() {
    use rapier3d::prelude::Vector;
    let (mut room, _input) = marina();
    room.physics.install_construction_yard();
    let load = fill_truck(&mut room);
    let loaded_at_apron = construction(&room);
    let body = launch(&mut room, "stage-tatra-815");
    let taken = construction(&room);
    assert_eq!(taken["earthworks"]["haul"]["driving"], true);
    assert_eq!(taken["earthworks"]["truckLoad"], loaded_at_apron["earthworks"]["truckLoad"]);
    assert_eq!(taken["earthworks"]["haul"]["delivered"], 0.);
    work_sample(&mut room, 0, 90);
    let start = *room.physics.bodies[body].translation();
    assert!((start.x + 364.35).abs() < 0.3 && (start.z + 289.6).abs() < 0.3, "{start:?}");

    let mut packet: InputPacket = serde_json::from_value(json!({
        "type":"input", "seq":1, "dt":0.0167, "throttle":0.45, "steer":0,
        "brake":0, "handbrake":0, "vehicleMask":1, "playerMask":0
    })).unwrap();
    // Steer and brake along the road without injecting vehicle poses.
    for [x, z] in [[-351.,-288.],[-344.,-282.],[-341.,-275.],[-334.,-269.],
                   [-317.,-266.],[-309.,-258.],[-300.,-249.],[-285.,-244.]] {
        let mut reached = false;
        for _ in 0..480 {
            let rig = &room.physics.bodies[body];
            let p = rig.translation();
            let desired = Vector::new(x - p.x, 0., z - p.z);
            assert!(p.y > 0.90 && (rig.rotation() * Vector::y()).y > 0.80, "lost road contact at {p:?}");
            if desired.norm() < 2.5 {
                reached = true;
                break;
            }
            let forward = rig.rotation() * Vector::z();
            let error = forward.cross(&desired).y.atan2(forward.dot(&desired));
            let speed = rig.linvel().norm();
            packet.throttle = if speed < 4.7 { 0.43 } else { 0. };
            packet.brake = if speed > 5.2 { 0.3 } else { 0. };
            packet.steer = (-error * 2.0).clamp(-1., 1.);
            packet.seq += 1;
            room.physics.apply_player_input_packet("pilot", &packet);
            room.physics.step(crate::physics::SIMULATION_DT);
        }
        assert!(reached, "missed road point {x},{z} from {:?}", room.physics.bodies[body].translation());
    }
    work_sample(&mut room, 0, 90);
    let parked = construction(&room);
    assert_eq!(parked["earthworks"]["haul"]["inBay"], true, "pose={:?}, {parked}", room.physics.bodies[body].translation());
    assert_eq!(parked["earthworks"]["truckLoad"], taken["earthworks"]["truckLoad"]);
    work_sample(&mut room, 1 << 6, 110);
    work_sample(&mut room, 0, 65);
    let unloaded = construction(&room);
    let delivered = unloaded["earthworks"]["haul"]["delivered"].as_f64().unwrap();
    assert!((delivered - load).abs() < 0.0001, "{unloaded}");
    assert_eq!(unloaded["earthworks"]["truckLoad"], 0., "{unloaded}");
    assert_eq!(unloaded["earthworks"]["spills"].as_array().unwrap().len(), 1);
    assert!(unloaded["earthworks"]["haul"]["bedAngle"].as_f64().unwrap() > 0.7);
    work_sample(&mut room, 1 << 7, 110);
    assert_eq!(construction(&room)["earthworks"]["haul"]["bedAngle"], 0.);
    assert_eq!(launch(&mut room, "stage-zbl-excavator"), body);
    let back = construction(&room);
    assert_eq!(back["earthworks"]["haul"]["delivered"], delivered);
    assert_ne!(back["earthworks"]["heights"], loaded_at_apron["earthworks"]["heights"]);
}

#[test]
fn marina_supra_bottle_changes_do_not_refill_a_retained_vehicle() {
    let (mut room, _input) = marina();
    let id = "stage-supra-1998";
    let mut config = staging_fleet_config(id).unwrap();
    let capacity = super::trial_bottle_capacity(id, &json!({"nitrous_bottle":true})).unwrap();
    config.resources.nos_seconds = capacity;
    let body = room.physics.launch_staging_craft("pilot", id, "red", config, None).unwrap();
    let car = room.physics.vehicles.get_mut("pilot").unwrap();
    assert!(capacity > 0.0);
    assert_eq!(car.powertrain.nos_remaining_s, capacity);
    crate::vehicle_tuning::apply_bottle_fill(car, &json!({"nitrous_bottle":true,"nitrous_fill":50}));
    assert_eq!(car.powertrain.nos_remaining_s, capacity / 2.0);
    crate::vehicle_tuning::apply_bottle_fill(car, &json!({"nitrous_bottle":true,"nitrous_fill":100}));
    car.powertrain.boost_requested = true;
    car.powertrain.boost_active = true;
    let fuel = car.powertrain.fuel_liters;
    assert!(!super::change_trial_bottle(car, capacity));
    assert_eq!(car.powertrain.nos_remaining_s, capacity / 2.0);
    assert!(super::change_trial_bottle(car, 0.0));
    assert_eq!(car.config.resources.nos_seconds, 0.0);
    assert_eq!(car.powertrain.nos_remaining_s, 0.0);
    assert!(!car.powertrain.boost_requested && !car.powertrain.boost_active);
    assert!(super::change_trial_bottle(car, capacity));
    assert_eq!(car.powertrain.nos_remaining_s, 0.0);
    assert_eq!(car.powertrain.fuel_liters, fuel);
    assert_eq!(car.body, body);
}
