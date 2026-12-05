use super::*;

#[tokio::test]
async fn only_verified_room_rescues_pay_and_sqlite_failures_retry_once() {
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    let (a, identity, _) = client(&s, "Rescue operator").await;
    let (b, target, _) = client(&s, "Stuck driver").await;
    let owner = identity["profile_id"].as_str().unwrap();
    let rescued = target["profile_id"].as_str().unwrap();
    let id = world(&s, &a, "Rescue course", "", true).await;
    for (player, model) in [(&a, "sierra"), (&b, "brz")] {
        s.handle(player, json!({"action":"world_join","world_id":id})).await.unwrap();
        s.spawn(player, "road_precision", model).await.unwrap();
    }
    let room = s.runtime(&a).await.unwrap();
    let event = (a.clone(), b.clone());
    assert!(s.handle(&a, json!({"action":"rescue_reward","target":b,"cash":999})).await.is_err());
    room.lock().await.physics.soil.completed_rescues.push(event.clone());
    s.maintain_rescue_rewards().await;
    assert_eq!(s.data.lock().await.profiles[owner].progression.cash, 0, "guest pair");
    {
        let mut clients = s.connections.lock().await;
        for driver in [&a, &b] {
            clients.get_mut(driver).unwrap().staging_session = Some("verified".into());
        }
        clients.get_mut(&b).unwrap().world_id = None;
    }
    room.lock().await.physics.soil.completed_rescues.push(event.clone());
    s.maintain_rescue_rewards().await;
    assert_eq!(s.data.lock().await.profiles[owner].progression.cash, 0, "stale connection");
    s.connections.lock().await.get_mut(&b).unwrap().world_id = Some(id);
    let db_path = s.path.with_extension("sqlite3");
    let db = rusqlite::Connection::open(&db_path).unwrap();
    db.execute_batch("CREATE TRIGGER fail_reward BEFORE UPDATE ON player_profiles
        BEGIN SELECT RAISE(ABORT,'injected rescue save failure'); END;").unwrap();
    room.lock().await.physics.soil.completed_rescues.extend([event.clone(), event.clone()]);
    s.maintain_rescue_rewards().await;
    {
        let data = s.data.lock().await;
        assert_eq!(data.profiles[owner].progression.cash, 0);
        assert!(data.profiles[owner].rescue_day.is_none());
    }
    db.execute_batch("DROP TRIGGER fail_reward;").unwrap();
    drop(db);
    s.maintain_rescue_rewards().await;
    room.lock().await.physics.soil.completed_rescues.push(event);
    s.maintain_rescue_rewards().await;
    let saved = database::load_or_import(&db_path, &s.path).unwrap();
    assert_eq!(saved.profiles[owner].progression.cash, 50);
    assert_eq!(saved.profiles[rescued].progression.cash, 0);
    assert!(saved.profiles[owner].rescue_day.as_ref().unwrap().assisted.contains(rescued));
    cleanup(s).await;
}
