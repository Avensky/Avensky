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

#[tokio::test]
async fn regional_staging_normal_entry_installs_and_reloads_clean_strand() {
    check_strand_room(4).await;
}

#[tokio::test]
#[ignore = "requires private integration v21 snapshot and source windows"]
async fn regional_strand_offroad_normal_entry() {
    use sha2::{Digest, Sha256};
    let dir = std::path::PathBuf::from(std::env::var_os("STRAND_TRIAL_DIR").unwrap());
    let bytes = std::fs::read(dir.join("snapshot.json")).unwrap();
    assert_eq!(format!("{:x}", Sha256::digest(&bytes)),
        "bca747d67abd761830e0d7cf4ed0b3487f1fda65a6615ead7abb437b77239737");
    crate::server::STRAND_TRIAL.scope(Arc::from(bytes), check_strand_room(25)).await;
    // A fresh ordinary join outside that task-local scope must get the pilot.
    check_strand_room(4).await;
}

async fn check_strand_room(grids: usize) {
    let mut s = server(3, 8);
    s.private_staging = true;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (a, _, _) = client(&s, "Strand arrival A").await;
    let (b, _, _) = client(&s, "Strand arrival B").await;
    // The owner asked for a replacement, so an old saved document cannot
    // override the designated staging room. It is not mutated or deleted.
    let legacy = document();
    s.data.lock().await.authored.documents.insert(entry, legacy.clone());
    for player in [&a, &b] {
        let joined = s.handle(player, json!({"action":"world_join","world_id":entry})).await.unwrap();
        assert_eq!(joined["world_id"], entry);
        assert_eq!(joined["map"], "binational_practice");
        s.spawn(player, "binational_practice", "brz").await.unwrap();
    }
    let shared = s.runtime(&a).await.unwrap();
    assert!(Arc::ptr_eq(&shared, &s.runtime(&b).await.unwrap()));
    let revision = {
        let mut room = shared.lock().await;
        assert_eq!(room.game.room_id, entry);
        assert!(!room.physics.combat_allowed());
        let file = room.physics.active_map_definition().unwrap();
        assert_eq!(file.map_id, "binational_practice");
        assert!(file.visuals.is_empty() && file.roads.is_empty() && file.buildings.is_empty());
        let layout = file.authored_layout.as_ref().unwrap();
        assert!(layout.replaces_base() && !layout.ground && !layout.repeat);
        assert_eq!(layout.objects.iter().filter(|o| o.terrain.is_some()).count(), grids);
        assert_eq!(layout.objects.len(), grids + 4);
        let markers = layout.spawns.clone().unwrap();
        if grids == 25 {
            replace_trial_meshes(&mut room.physics);
        }
        for _ in 0..120 {
            room.physics.step(crate::physics::SIMULATION_DT);
        }
        for player in [&a,&b] {
            let vehicle = &room.physics.vehicles[player];
            let marker = markers.iter().find(|p| p.team == vehicle.team).unwrap();
            let p = room.physics.bodies[vehicle.body].translation();
            assert!((p.x-marker.position[0]).abs() < 4.0 && (p.z-marker.position[2]).abs() < 4.0);
            assert!(p.y > marker.position[1] && p.y < marker.position[1]+2.0, "unsupported shared arrival: {p:?}");
        }
        room.physics.map_revision().unwrap().to_owned()
    };
    for player in [&a,&b] {
        s.handle(player,json!({"action":"world_leave"})).await.unwrap();
    }
    assert!(!s.runtimes.lock().await.contains_key(&entry));
    s.handle(&a,json!({"action":"world_join","world_id":entry})).await.unwrap();
    s.spawn(&a,"binational_practice","brz").await.unwrap();
    let reopened = s.runtime(&a).await.unwrap();
    assert!(!Arc::ptr_eq(&shared,&reopened));
    assert_eq!(reopened.lock().await.physics.map_revision(),Some(revision.as_str()));
    {
        let data = s.data.lock().await;
        assert_eq!(data.regional_entry(),Some(entry));
        assert_eq!(data.authored.documents[&entry],legacy);
    }
    cleanup(s).await;
}

// Test-only ownership handoff before stepping. No tick or vehicle contact
// occurs with doubled ground. The four original perimeter walls stay put.
fn replace_trial_meshes(world: &mut crate::physics::PhysicsWorld) {
    use crate::world::strand_residency::*;
    use sha2::{Digest, Sha256};
    let dir = std::path::PathBuf::from(std::env::var_os("STRAND_TRIAL_DIR").unwrap());
    let index = std::fs::read(dir.join("index.json")).unwrap();
    let rev: Revision = Sha256::digest(&index).into();
    assert_eq!(format!("{:x}", Sha256::digest(&index)),
        "1a04ce99b69b8fb08adc40faa272e647876382ec427558370838d9f03cc5d510");
    let data: Value = serde_json::from_slice(&index).unwrap();
    let mut s = scene(world);
    let old: Vec<_> = s.set.iter().filter(|(_,c)|
        c.shape().as_trimesh().is_some_and(|m| m.num_triangles()==800)
        && c.parent().is_some_and(|h| s.bodies[h].is_fixed()))
        .map(|(h,c)| (h,c.collision_groups(),c.user_data)).collect();
    assert_eq!(old.len(),25);
    let mut need = std::collections::BTreeSet::new();
    let mut incoming = std::collections::BTreeMap::new();
    for row in data["windows"].as_array().unwrap() {
        let (x,y) = (row[0].as_i64().unwrap() as i32, row[1].as_i64().unwrap() as i32);
        if (x-487260).abs()>20 || (y-3609330).abs()>20 { continue; }
        let bytes = std::fs::read(dir.join(format!("pack/E{x}-N{y}.f32"))).unwrap();
        assert_eq!(format!("{:x}",Sha256::digest(&bytes)),row[2].as_str().unwrap());
        let key = (x,y);
        let ground = land_window(key,&bytes,old[0].1,old[0].2).unwrap();
        need.insert(key);
        incoming.insert(key,Bundle { key,revision:rev,ground,verified:true,expects_road:false,road:None });
    }
    assert_eq!(need.len(),25);
    let mut ring = Ring::new(rev);
    for (handle,groups,tag) in old {
        let c=s.set.remove(handle,s.islands,s.bodies,true).unwrap();
        assert_eq!((c.collision_groups(),c.user_data),(groups,tag));
    }
    let epoch=ring.begin();
    assert_eq!(ring.swap(&mut s,rev,epoch,true,&need,incoming,4),Ok(20004));
    assert_eq!(ring.size(),25);
    assert!(need.iter().all(|k|ring.handle(*k).is_some()));
    let beyond=sweep([487265.25,3609324.75],[487294.25,3609324.75],3.).unwrap();
    assert!(!beyond.is_subset(&need));
    let epoch=ring.begin();
    assert!(ring.swap(&mut s,rev,epoch,true,&beyond,Default::default(),4).is_err());
    assert_eq!(ring.size(),25);
}
