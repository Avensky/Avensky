//! Exercise actual editor/save and destination-admission boundaries. A regional
//! contract failure must not replace a live room or mutate a saved world.
use super::*;
use crate::world::regional_manifest::{fixture, reseal};

fn document() -> Value {
    let mut file = fixture();
    file.map_id = "road_precision".into();
    file.authored_layout.as_mut().unwrap().map_id = file.map_id.clone();
    file.regional_manifest.as_mut().unwrap().map_id = file.map_id.clone();
    reseal(&mut file);
    serde_json::to_value(file).unwrap()
}

#[tokio::test]
async fn regional_failed_editor_save_preserves_runtime_document_and_progress() {
    let s = alpha_server();
    let (editor, identity, _) = client(&s, "Regional editor").await;
    mode(&s, &editor, "editor", "brz").await;
    let target = world(&s, &editor, "Regional candidate", "", true).await;
    let valid = document();
    s.handle(&editor, json!({"action":"editor_apply","world_id":target,"document":valid})).await.unwrap();
    let prior = s.runtime(&editor).await.unwrap();
    let (revision, body, position) = {
        let room = prior.lock().await;
        let body = room.physics.vehicles[&editor].body;
        (room.physics.map_revision().unwrap().to_owned(), body, *room.physics.bodies[body].position())
    };
    let profile = identity["profile_id"].as_str().unwrap();
    {
        let mut data = s.data.lock().await;
        data.parking.entry(target).or_default().insert(profile.into(), "existing-owned-bay".into());
    }
    let saved = s.data.lock().await.authored.documents[&target].clone();
    let disk = tokio::fs::read(&s.path).await.unwrap();

    let mut stale = valid.clone();
    stale["regional_manifest"]["artifacts"][0]["input_hash"] = json!("0".repeat(64));
    let error = s.handle(&editor, json!({"action":"editor_apply","world_id":target,"document":stale})).await.unwrap_err();
    assert!(error.contains("artifact input"), "{error}");
    assert!(Arc::ptr_eq(&prior, &s.runtime(&editor).await.unwrap()));
    {
        let room = prior.lock().await;
        assert_eq!(room.physics.map_revision(), Some(revision.as_str()));
        assert_eq!(room.physics.vehicles[&editor].body, body);
        assert_eq!(*room.physics.bodies[body].position(), position);
    }
    {
        let data = s.data.lock().await;
        assert_eq!(data.authored.documents[&target], saved);
        assert_eq!(data.parking[&target][profile], "existing-owned-bay");
    }
    assert_eq!(tokio::fs::read(&s.path).await.unwrap(), disk, "failed save must not write progression or map data");
    cleanup(s).await;
}

#[tokio::test]
async fn regional_failed_destination_admission_keeps_original_room_and_vehicle() {
    let s = server(2, 8);
    let (player, _, _) = client(&s, "Regional driver").await;
    let origin = world(&s, &player, "Verified origin", "", true).await;
    let destination = world(&s, &player, "Regional destination", "", true).await;
    s.handle(&player, json!({"action":"world_join","world_id":origin})).await.unwrap();
    let original = s.runtime(&player).await.unwrap();
    original.lock().await.spawn(&player, "brz").unwrap();
    let body = original.lock().await.physics.vehicles[&player].body;
    let mut invalid = document();
    invalid["regional_manifest"]["anchors"][0]["position"][1] = json!(30.0);
    s.data.lock().await.authored.documents.insert(destination, invalid.clone());

    let error = s.handle(&player, json!({"action":"world_join","world_id":destination})).await.unwrap_err();
    assert!(error.contains("lacks support"), "{error}");
    assert_eq!(s.connections.lock().await[&player].world_id, Some(origin));
    assert!(Arc::ptr_eq(&original, &s.runtime(&player).await.unwrap()));
    assert_eq!(original.lock().await.physics.vehicles[&player].body, body);
    assert!(!s.runtimes.lock().await.contains_key(&destination));
    assert_eq!(s.data.lock().await.authored.documents[&destination], invalid,
        "admission cannot silently repair or replace a failed candidate");
    cleanup(s).await;
}
