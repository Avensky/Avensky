use super::*;

#[tokio::test]
async fn hub_characters_use_saved_equipment_and_publish_only_after_a_successful_commit() {
    let mut s = server(2, 8);
    let (player, identity, _) = client(&s, "Walking hero").await;
    let original = json!({"id":"mara-vega","outfit":"dockwear","identity":"nonbinary",
        "appearance":{"hair":"natural","hair_color":"original","skin":"mahogany",
            "headwear":"none","color":"#123456","personality":"friendly"}});
    let equip = |character| json!({"action":"character_equip","character":character});
    s.handle(&player, equip(original.clone())).await.unwrap();
    let room_id = world(&s, &player, "Walking cosmetics", "", true).await;
    s.handle(&player, json!({"action":"world_join","world_id":room_id})).await.unwrap();
    s.spawn(&player, "road_precision", "brz").await.unwrap();
    let runtime = s.runtime(&player).await.unwrap();
    let initial = {
        let mut room = runtime.lock().await;
        room.enable_hub();
        room.place_test_walker(&player, [2.0, 0.025, 0.0], true);
        room.tick(0.0);
        room.game.hub_characters_frame.clone().unwrap()
    };
    let public: Value = serde_json::from_str(&initial).unwrap();
    assert_eq!(public["characters"][0]["id"], player);
    assert_eq!(public["characters"][0]["character"]["outfit"], "dockwear");
    assert!(public["characters"][0]["character"].get("identity").is_none());
    assert!(public["characters"][0]["character"]["appearance"].get("personality").is_none());
    assert!(!initial.contains(identity["profile_id"].as_str().unwrap()));
    let mut changed = original.clone();
    changed["outfit"] = json!("shop-crew");
    let mut invalid = changed.clone();
    invalid["outfit"] = json!("unknown-outfit");
    assert!(s.handle(&player, equip(invalid)).await.is_err());

    // Exercise the real rollback path without changing storage permissions.
    let saved_path = s.path.clone();
    let blocked_parent = saved_path.with_file_name("blocked-parent");
    std::fs::write(&blocked_parent, "not a directory").unwrap();
    s.path = blocked_parent.join("social.json");
    assert!(s.handle(&player, equip(changed.clone())).await.is_err());
    s.path = saved_path;
    {
        let mut room = runtime.lock().await;
        room.tick(0.0);
        assert!(Arc::ptr_eq(&initial, room.game.hub_characters_frame.as_ref().unwrap()),
            "rejected or uncommitted cosmetics never reach peers");
    }
    assert_eq!(s.data.lock().await.profiles[identity["profile_id"].as_str().unwrap()].progression.character.as_ref().unwrap().outfit, "dockwear");
    s.handle(&player, equip(changed.clone())).await.unwrap();
    let committed = {
        let mut room = runtime.lock().await;
        room.tick(0.0);
        room.game.hub_characters_frame.clone().unwrap()
    };
    assert!(!Arc::ptr_eq(&initial, &committed));
    let confirmed: Value = serde_json::from_str(&committed).unwrap();
    assert_eq!(confirmed["characters"][0]["character"]["outfit"], "shop-crew");
    s.handle(&player, equip(changed)).await.unwrap();
    {
        let mut room = runtime.lock().await;
        room.tick(0.0);
        assert!(Arc::ptr_eq(&committed, room.game.hub_characters_frame.as_ref().unwrap()),
            "repeating the confirmed equip does not publish another outfit");
    }
    s.handle(&player, json!({"action":"world_leave"})).await.unwrap();
    assert!(!runtime.lock().await.game.entities.contains_key(&player));
    cleanup(s).await;
}
