use super::*;

#[tokio::test]
async fn regional_storm_is_shared_but_signup_is_private_and_durable() {
    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (a, identity, _) = client(&s, "First storm driver").await;
    let (b, _, _) = client(&s, "Late storm driver").await;
    let (full, full_rx) = watch::channel(None);
    let (compact, compact_rx) = watch::channel(None);
    {
        let mut clients = s.connections.lock().await;
        clients.get_mut(&a).unwrap().frame = full.into();
        let other = clients.get_mut(&b).unwrap();
        other.frame = compact.into();
        other.frame.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    }
    let enter = json!({"action":"world_join","world_id":world});
    s.handle(&a, enter.clone()).await.unwrap();
    let runtime = s.runtime(&a).await.unwrap();
    // Move both the durable origin and the active room into the warning.
    s.data.lock().await.regional_storm.as_mut().expect("installed road support").started_ms -= 625000;
    let event = {
        let mut room = runtime.lock().await;
        room.spawn(&a, "brz").unwrap();
        room.game.storm_clock.as_mut().unwrap().offset_s = 625.;
        room.game.storm_event(&room.physics).unwrap()
    };
    let request = |action: &str| json!({"action":action,"world_id":world,"event_id":event.event_id,
        "map_revision":event.map_revision,"registered":true,"profile_id":"someone-else"});
    let status = request("storm_status");
    let join = request("storm_join");
    assert_eq!(s.handle(&a, status.clone()).await.unwrap()["registered"], false);
    let mut stale = join.clone();
    stale["map_revision"] = json!("0".repeat(64));
    assert!(s.handle(&a, stale).await.is_err());
    std::fs::create_dir(s.path.with_extension("tmp")).unwrap();
    assert!(s.handle(&a, join.clone()).await.is_err());
    std::fs::remove_dir(s.path.with_extension("tmp")).unwrap();
    assert_eq!(s.handle(&a, status.clone()).await.unwrap()["registered"], false);
    assert_eq!(s.handle(&a, join.clone()).await.unwrap()["registered"], true);

    s.handle(&b, enter.clone()).await.unwrap();
    assert!(Arc::ptr_eq(&runtime, &s.runtime(&b).await.unwrap()));
    assert_eq!(s.handle(&b, status.clone()).await.unwrap()["registered"], false);
    assert!(s.handle(&b, join.clone()).await.is_err(), "unspawned observer");
    {
        let mut room = runtime.lock().await;
        room.spawn(&b, "brz").unwrap();
        let WorldRuntime { game, physics, .. } = &mut *room;
        game.tick = (16. * crate::physics::SIMULATION_HZ) as u64;
        game.publish_physics_frame(physics);
        let full: Value = serde_json::from_str(&full_rx.borrow().as_ref().unwrap().snapshot).unwrap();
        let compact: Value = serde_json::from_str(&compact_rx.borrow().as_ref().unwrap().snapshot).unwrap();
        let shared = &full["data"]["storm_event"];
        assert_eq!(shared["phase"], "first_wall");
        assert_eq!(shared["event_id"], event.event_id);
        assert_eq!(serde_json::from_value::<[f32; 3]>(shared["anchor"].clone()).unwrap(), crate::weather::episode::ANCHOR);
        assert_eq!(shared, &compact["data"][6]["storm_event"]);
        assert_eq!(full["data"]["simulation_time_s"], compact["data"][1]);
        assert!(shared.get("careers").is_none());
    }
    assert!(s.handle(&b, join.clone()).await.is_err(), "registration has closed");
    assert_eq!(s.handle(&a, join.clone()).await.unwrap()["registered"], true, "lost acknowledgement");
    let saved = SocialData::load(&s.path).unwrap();
    assert_eq!(saved.regional_storm.as_ref().unwrap().careers.len(), 1);
    {
        let mut room = runtime.lock().await;
        room.game.tick = (1200. * crate::physics::SIMULATION_HZ) as u64;
        assert_ne!(room.game.storm_event(&room.physics).unwrap().event_id, event.event_id);
    }
    assert!(s.handle(&a, join).await.is_err());
    drop(runtime);
    cleanup(s).await;

    let restarted = server(2, 8);
    *restarted.data.lock().await = saved;
    let (player, _, _) = test_socket(&restarted).await;
    restarted.handle(&player, json!({"action":"identify","token":identity["token"],"name":"First storm driver"})).await.unwrap();
    restarted.handle(&player, enter).await.unwrap();
    assert_eq!(restarted.handle(&player, status.clone()).await.unwrap()["registered"], true);
    assert_eq!(restarted.handle(&player, request("storm_leave")).await.unwrap()["registered"], false);
    let runtime = restarted.runtime(&player).await.unwrap();
    runtime.lock().await.game.storm_clock.as_mut().unwrap().map_revision = "stale".into();
    assert!(restarted.handle(&player, status).await.is_err());
    cleanup(restarted).await;
}
