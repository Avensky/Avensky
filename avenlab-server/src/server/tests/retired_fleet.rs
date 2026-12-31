use super::*;

#[tokio::test]
async fn retired_fleet_preserves_saved_rooms_and_account_on_restart() {
    let s = server(3, 8);
    let (player, identity, _) = client(&s, "Fleet owner").await;
    let private = world(&s, &player, "My shipyard", "", false).await;
    let shared = world(&s, &player, "Classic shared", "", true).await;
    let current = world(&s, &player, "Current shared", "", true).await;
    let fleet = installed_map_id(CLASSIC_FLEET);
    let document = |map: &str, title: &str| {
        let mut doc: Value = serde_json::from_str(include_str!("../../assets/blocks/road_precision_colliders.json")).unwrap();
        doc["map_id"] = json!(map);
        doc["authored_layout"] = json!({
            "format":"avenlab-world-layout", "version":1, "map_id":map, "title":title,
            "base":"overlay", "repeat":false, "objects":[]
        });
        doc["metadata"] = json!({"owner_note":CLASSIC_FLEET,"vehicle":"brz"});
        doc
    };
    let mut previous = s.data.lock().await.clone();
    previous.worlds.get_mut(&private).unwrap().map = CLASSIC_FLEET.into();
    previous.worlds.get_mut(&shared).unwrap().map = CLASSIC_FLEET.into();
    previous.worlds.get_mut(&current).unwrap().map = fleet.into();
    previous.authored.documents.insert(private, document(CLASSIC_FLEET, "Private edit"));
    previous.saved_maps.insert(CLASSIC_FLEET.into(), document(CLASSIC_FLEET, "Old shared edit"));
    previous.saved_maps.insert(fleet.into(), document(fleet, "Independent current fleet edit"));

    let legacy = serde_json::to_vec(&previous).unwrap();
    std::fs::write(&s.path, &legacy).unwrap();
    let database = s.path.with_extension("sqlite3");
    let imported = database::load_or_import(&database, &s.path).unwrap();
    let restored = database::load_or_import(&database, &s.path).unwrap();
    assert_eq!(serde_json::to_value(&restored).unwrap(), serde_json::to_value(imported).unwrap());
    assert_eq!(std::fs::read(&s.path).unwrap(), legacy);
    assert_eq!(serde_json::to_value(&restored.profiles).unwrap(), serde_json::to_value(&previous.profiles).unwrap());
    assert_eq!(restored.worlds[&private].owner_id.as_deref(), identity["profile_id"].as_str());
    assert_eq!(restored.worlds[&private].invite_code, previous.worlds[&private].invite_code);
    assert_eq!(restored.worlds[&private].name, "My shipyard");
    assert!(!restored.worlds[&private].listed);
    for (room, title) in [(private, "Private edit"), (shared, "Old shared edit"), (current, "Independent current fleet edit")] {
        assert_eq!(restored.worlds[&room].map, fleet);
        assert_eq!(restored.world_document(room, fleet).unwrap(), &document(fleet, title));
    }
    assert_eq!(restored.authored.documents.len(), 1, "shared maps are stored once");

    *s.data.lock().await = restored;
    s.handle(&player, json!({"action":"world_join","world_id":private})).await.unwrap();
    s.spawn(&player, CLASSIC_FLEET, "brz").await.unwrap();
    let room = s.runtime(&player).await.unwrap();
    assert_eq!(room.lock().await.game.entities[&player].vehicle_id.as_deref(), Some("brz"));
    {
        let runtime = room.lock().await;
        let car = &runtime.physics.vehicles[&player];
        assert_eq!(car.config.resources.nos_seconds, 0.0);
        assert_eq!(car.powertrain.nos_remaining_s, 0.0);
    }
    cleanup(s).await;
}
