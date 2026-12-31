//! Real server connections, the paged native road fixture and stock bodies.
//! Only the test launch points replace private map content.
use super::*;
use rapier3d::prelude::{ColliderBuilder, Vector};

const BUS: &str = "stage-city-bus";

fn input(sender: &Connection, seq: u32, throttle: f32, brake: f32, reset: bool) {
    sender.input_tx.send_replace(Some(
        serde_json::from_value(json!({
            "type":"input", "seq":seq, "dt":0.016, "throttle":throttle, "steer":0,
            "brake":brake, "handbrake":0, "vehicleMask":1, "playerMask":if reset { 32 } else { 0 }
        }))
        .unwrap(),
    ));
}

#[tokio::test]
async fn regional_bus_riders_change_pose_in_motion_and_return_to_parked_car() {
    let mut s = server(3, 8);
    s.private_staging = true;
    let (driver, _, _) = client(&s, "Bus driver").await;
    let (guest, _, _) = client(&s, "Bus passenger").await;
    let (second, _, _) = client(&s, "Second passenger").await;
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    let mut game = crate::state::SharedGameState::new();
    game.room_id = world;
    let (physics, live) = crate::world::regional_mixed_room::shoulder_room();
    let mut runtime = WorldRuntime::from_parts(game, physics);
    runtime.mixed_live = Some(live);
    let room = Arc::new(Mutex::new(runtime));
    s.runtimes.lock().await.insert(world, room.clone());
    let (compact, compact_rx) = watch::channel(None);
    let (legacy, legacy_rx) = watch::channel(None);
    {
        let mut peers = s.connections.lock().await;
        let pilot = peers.get_mut(&driver).unwrap();
        pilot.frame = compact.into();
        pilot.staging_session = Some("driver".into());
        peers.get_mut(&guest).unwrap().frame = legacy.into();
        peers.get_mut(&second).unwrap().staging_session = Some("second".into());
    }
    for id in [&driver, &guest, &second] {
        s.handle(id, json!({"action":"world_join","world_id":world}))
            .await
            .unwrap();
    }
    let request = |pose: &str| {
        json!({"type":"social_request","action":"staging_bus_ride",
        "world_id":world,"driver":driver,"pose":pose,"request_id":"ride"})
    };
    assert!(
        s.handle(&guest, request("seated")).await.is_err(),
        "unsigned passenger"
    );
    let (pilot, rider, other) = {
        let mut peers = s.connections.lock().await;
        peers.get_mut(&guest).unwrap().staging_session = Some("guest".into());
        (
            peers[&driver].clone(),
            peers[&guest].clone(),
            peers[&second].clone(),
        )
    };
    let mut sim = room.lock().await;
    let mut spawn = |id: &str, model, x, z| {
        let team = sim.game.entities[id].team;
        let config = crate::vehicle_setup::config_for_vehicle(model)
            .or_else(|| crate::vehicle_setup::staging_fleet_config(model))
            .unwrap();
        let handle = sim
            .physics
            .spawn_vehicle_at_site(
                id.into(),
                model,
                team.as_str(),
                config,
                None,
                Some([x, 1., z, 0.]),
            )
            .unwrap_or_else(|e| panic!("{model} spawn at ({x}, {z}): {e}"));
        sim.game.attach_body(id, handle);
        sim.game.set_vehicle_id(id, model);
        handle
    };
    let bus = spawn(&driver, BUS, 0., 3.);
    let car = spawn(&guest, "brz", 4., 3.);
    // The initial tile ends at x = -4.365. Park in tandem on its supported
    // side so both passengers have a clear, independent path to the bus.
    spawn(&second, "brz", 4., -2.6);
    input(&pilot, 0, 0., 1., false);
    input(&rider, 0, 0., 1., false);
    input(&other, 0, 0., 1., false);
    for _ in 0..90 {
        sim.tick(0.);
    }
    let parked = *sim.physics.bodies[car].translation();
    let origin = *sim.physics.bodies[bus].translation();
    let curb = sim.physics.vehicles[&driver].config.mass;
    let check_mass = |sim: &WorldRuntime, kg: f32| {
        let actual = sim.physics.bodies[bus].mass();
        assert!(
            (actual - curb - kg).abs() < 0.01,
            "bus {actual} kg, expected {curb} + {kg}"
        );
    };
    check_mass(&sim, 0.);
    drop(sim);

    assert!(
        s.handle(&driver, request("seated")).await.is_err(),
        "no self-boarding"
    );
    assert!(s.handle(&guest, request("jump")).await.is_err());
    assert!(s.handle(&guest, request("leave")).await.is_err());
    for (key, value) in [
        ("guest", json!(driver)),
        ("slot", json!(1)),
        ("world_id", json!(world + 1)),
        ("driver", json!("unconnected")),
        ("position", json!([0, 1, 0])),
        ("mass", json!(900)),
    ] {
        let mut invalid = request("seated");
        invalid[key] = value;
        assert!(s.handle(&guest, invalid).await.is_err(), "{key}");
    }
    for handle in [bus, car] {
        room.lock().await.physics.bodies[handle].set_linvel(Vector::x() * 0.5, true);
        assert!(
            s.handle(&guest, request("seated"))
                .await
                .unwrap_err()
                .contains("stop")
        );
        room.lock().await.physics.bodies[handle].set_linvel(Vector::zeros(), true);
    }
    let mut sim = room.lock().await;
    let wall = sim.physics.colliders.insert(
        ColliderBuilder::cuboid(0.05, 1., 1.)
            .translation((parked + origin) * 0.5)
            .build(),
    );
    let physics = &mut sim.physics;
    physics.query_pipeline.update(&physics.colliders);
    drop(sim);
    assert!(
        s.handle(&guest, request("seated"))
            .await
            .unwrap_err()
            .contains("clear path")
    );
    let mut sim = room.lock().await;
    let physics = &mut sim.physics;
    physics
        .colliders
        .remove(wall, &mut physics.island_manager, &mut physics.bodies, true);
    physics.query_pipeline.update(&physics.colliders);
    check_mass(&sim, 0.);
    drop(sim);
    for _ in 0..2 {
        assert_eq!(s.handle(&guest, request("seated")).await.unwrap()["slot"], 0);
        check_mass(&*room.lock().await, 75.);
    }
    assert_eq!(
        s.handle(&second, request("standing")).await.unwrap()["slot"],
        1
    );
    check_mass(&*room.lock().await, 150.);
    s.disconnect(&second).await;
    check_mass(&*room.lock().await, 75.);
    assert!(
        s.handle(
            &guest,
            json!({"action":"roadside","world":world,"command":"air_down"})
        )
        .await
        .is_err()
    );
    pilot.frame.format.store(
        crate::snapshot_wire::VERSION,
        std::sync::atomic::Ordering::Relaxed,
    );
    input(&pilot, 1, 0.85, 0., false);
    input(&rider, 1, 1., 0., true);
    let mut sim = room.lock().await;
    for _ in 0..120 {
        sim.tick(0.);
    }
    assert!(sim.physics.bodies[bus].linvel().norm() > 1.);
    let key = compact_rx.borrow().clone().unwrap();
    let compact: Value = serde_json::from_str(&key.keyframe.as_ref().unwrap().packet).unwrap();
    let entry = &compact["data"][6]["bus_riders"][0];
    assert_eq!(compact["data"][3][entry[0].as_u64().unwrap() as usize][0], driver);
    assert_eq!(entry, &json!([entry[0], guest, 0, false]));
    drop(sim);
    assert!(
        s.handle(&guest, request("leave"))
            .await
            .unwrap_err()
            .contains("stops")
    );
    for pose in ["standing", "seated", "standing"] {
        assert_eq!(s.handle(&guest, request(pose)).await.unwrap()["slot"], 0);
        let mut sim = room.lock().await;
        sim.tick(0.);
        assert!(sim.physics.bodies[bus].linvel().norm() > 1.);
        assert_eq!(sim.game.bus_rides[&guest].standing, pose == "standing");
        check_mass(&sim, 75.);
    }
    let mut sim = room.lock().await;
    for _ in 0..1100 {
        sim.tick(0.);
        if sim.physics.bodies[bus].translation().z > origin.z + 115. {
            break;
        }
    }
    input(&pilot, 2, 0., 1., false);
    for _ in 0..300 {
        sim.tick(0.);
        if sim.physics.bodies[bus].linvel().norm() < 0.15 {
            break;
        }
    }
    let end = *sim.physics.bodies[bus].translation();
    assert!(
        end.z > origin.z + 100.,
        "expected a road trip, got {origin:?} to {end:?}"
    );
    assert!((sim.physics.bodies[car].translation() - parked).norm() < 0.2);
    assert_eq!(sim.physics.vehicles[&guest].throttle, 0.);
    assert!(!sim.physics.ctf_reset_players.contains(&guest));
    let frame: Value = serde_json::from_str(&legacy_rx.borrow().as_ref().unwrap().snapshot).unwrap();
    let entities = frame["data"]["entities"].as_array().unwrap();
    // A disconnected passenger can retain a parked body for reconnect.
    // The snapshot must contain the room's exact roster, while only the
    // still-boarded rider contributes to the bus manifest and mass.
    let mut actual: Vec<_> = entities.iter().map(|e| e["id"].as_str().unwrap()).collect();
    let mut expected: Vec<_> = sim.game.entities.keys().map(String::as_str).collect();
    actual.sort_unstable();
    expected.sort_unstable();
    assert_eq!(actual, expected);
    assert!(entities.iter().all(|e| e["id"] == driver || e.get("bus_riders").is_none()));
    check_mass(&sim, 75.);
    let host = entities.iter().find(|e| e["id"] == driver).unwrap();
    assert_eq!(host["bus_riders"], json!([[guest, 0, true]]));
    assert_eq!(host["position"][2].as_f64().unwrap() as f32, end.z);
    assert!(
        entities
            .iter()
            .any(|e| e["id"] == guest && e.get("bus_riders").is_none())
    );
    drop(sim);
    s.handle(&guest, request("leave")).await.unwrap();
    assert!(
        s.handle(&guest, request("seated"))
            .await
            .unwrap_err()
            .contains("beside")
    );
    let mut sim = room.lock().await;
    assert!(sim.game.bus_rides.is_empty());
    check_mass(&sim, 0.);
    input(&rider, 2, 1., 0., true);
    sim.tick(0.);
    assert_eq!(sim.physics.vehicles[&guest].throttle, 0.);
    input(&rider, 3, 0., 1., false);
    sim.tick(0.);
    input(&rider, 4, 0.6, 0., false);
    sim.tick(0.);
    assert_eq!(sim.physics.vehicles[&guest].throttle, 0.6);

    // Return the bus using the existing server-owned recovery, then exercise
    // the in-game reset input and a real disconnect while the guest is aboard.
    input(&rider, 5, 0., 1., false);
    sim.physics.recover_vehicle_for_player(&driver).unwrap();
    for _ in 0..90 {
        sim.tick(0.);
    }
    drop(sim);
    s.handle(&guest, request("standing")).await.unwrap();
    let mut sim = room.lock().await;
    check_mass(&sim, 75.);
    input(&pilot, 3, 0., 1., true);
    sim.tick(0.);
    assert!(
        sim.game.bus_rides.is_empty(),
        "driver reset releases the passenger"
    );
    check_mass(&sim, 0.);
    input(&pilot, 4, 0., 1., false);
    for _ in 0..90 {
        sim.tick(0.);
    }
    drop(sim);
    s.handle(&guest, request("seated")).await.unwrap();
    s.disconnect(&driver).await;
    let sim = room.lock().await;
    assert!(sim.game.bus_rides.is_empty());
    assert!(sim.game.entities[&guest].awaiting_control_release);
    drop(sim);
    cleanup(s).await;
}
