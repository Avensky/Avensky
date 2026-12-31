use super::*;

fn firing_packet() -> crate::state::InputPacket {
    serde_json::from_value(json!({"type":"input","seq":1,"dt":1.0/60.0,
        "throttle":0,"steer":0,"brake":0,"handbrake":0,"vehicleMask":0,"playerMask":0,
        "combat_allowed":true,"combat":{"enabled":true,"fire":true,"ram":true,"weapon":"cannon",
        "role":"assault","yaw":0,"pitch":0,"x":0,"y":1,"z":0}})).unwrap()
}

#[tokio::test]
async fn starter_harbor_denies_forged_fire_ram_and_abilities_without_spending_or_granting() {
    let (s, world, a, _, b, _) = fixture_with_cars("brz", "sierra").await;
    let before = saved(&s);
    let runtime = s.runtime(&a).await.unwrap();
    {
        let mut room = runtime.lock().await;
        assert!(!room.physics.combat_allowed());
        let setup: Value = serde_json::from_str(&room.physics.map_snapshot_packet(world)).unwrap();
        assert_eq!(setup["world_id"], world);
        assert_eq!(setup["data"]["combat_allowed"], false);
        let health = room.physics.vehicle_health[&b].hp;
        for player in [&a, &b] {
            room.physics.vehicles.get_mut(player).unwrap().powertrain.ultimate_fraction = 1.0;
            room.game.entities.get_mut(player).unwrap().last_packet = Some(firing_packet());
        }
        for _ in 0..20 { room.tick(0.0); }
        assert!(room.physics.combat_poses.is_empty(), "untrusted held input cannot create a firing pose");
        assert!(room.physics.barrages.is_empty());
        assert_eq!(room.physics.vehicle_health[&b].hp, health);
        for player in [&a, &b] {
            let vehicle = &room.physics.vehicles[player];
            assert!(!vehicle.ram.requested && !vehicle.ram.active());
            assert_eq!(vehicle.powertrain.ultimate_fraction, 1.0);
        }
    }
    for (player, action) in [(&a, "barrage"), (&a, "tank_barrage"), (&a, "dps_guard_boost"), (&b, "dive_shield")] {
        let error = s.handle(player, json!({"action":action,"combat_allowed":true,
            "weapon_entitlement":true,"quest_complete":true,"ultimate_fraction":1})).await.unwrap_err();
        assert!(error.contains("unarmed free-drive"), "{action}: {error}");
    }
    {
        let mut room = runtime.lock().await;
        assert!(room.physics.start_tank_barrier(&a).unwrap_err().contains("unarmed free-drive"));
        assert!(room.physics.launch_health_pack(&a, &[a.clone(),b.clone()].into()).unwrap_err().contains("unarmed free-drive"));
        assert!(room.physics.barrages.is_empty());
        assert!(room.physics.guard_boosts.values().all(|state| state.remaining == 0.0 && state.shield_hp == 0.0));
        assert_eq!(room.physics.vehicles[&a].powertrain.ultimate_fraction, 1.0);
    }
    let after = saved(&s);
    for (id, profile) in &before.profiles {
        assert_eq!(serde_json::to_value(&after.profiles[id].progression).unwrap(), serde_json::to_value(&profile.progression).unwrap());
    }
    cleanup(s).await;
}

#[tokio::test]
async fn public_and_player_created_free_drive_start_unarmed_without_changing_saved_loadouts() {
    let s = server(3, 8);
    let (driver, identity, _) = client(&s, "Free Drive owner").await;
    let profile = identity["profile_id"].as_str().unwrap();
    // Direct free drive creates a public mode=None room, independently of Harbor.
    s.spawn(&driver, "road_precision", "brz").await.unwrap();
    let public = s.connections.lock().await[&driver].world_id.unwrap();
    let owned = world(&s, &driver, "Shared Free Drive", "", true).await;
    {
        let mut data = s.data.lock().await;
        data.profiles.get_mut(profile).unwrap().progression.hero_loadouts.insert("brz".into(),
            crate::alpha::appearance::HeroAppearance { body:"#224466".into(), finish:"matte".into(),
                seats:"red".into(), ..Default::default() });
    }
    let mut before = serde_json::to_value(&s.data.lock().await.profiles[profile].progression).unwrap();
    for room_id in [public, owned] {
        s.handle(&driver, json!({"action":"world_join","world_id":room_id})).await.unwrap();
        s.spawn(&driver, "road_precision", "brz").await.unwrap();
        assert!(s.data.lock().await.worlds[&room_id].mode.is_none());
        assert!(!s.data.lock().await.worlds[&room_id].is_garage_hub());
        let runtime = s.runtime(&driver).await.unwrap();
        let mut room = runtime.lock().await;
        assert!(!room.physics.combat_allowed(), "Free Drive does not imply a roof weapon installation");
        let setup: Value = serde_json::from_str(&room.physics.map_snapshot_packet(room_id)).unwrap();
        assert_eq!(setup["data"]["combat_allowed"], false);
        room.physics.combat_tick(&driver, 1, firing_packet().combat.as_ref());
        assert!(room.physics.combat_poses.is_empty(), "a remembered client mount cannot create a turret");
    }
    let mut after = serde_json::to_value(&s.data.lock().await.profiles[profile].progression).unwrap();
    // Leaving a world legitimately records its driving session and play time.
    // Keep that receipt while checking all loadout, economy and progression fields.
    let previous_career = before.as_object_mut().unwrap().remove("career").unwrap();
    let current_career = after.as_object_mut().unwrap().remove("career").unwrap();
    assert!(current_career["summary"]["sessions"].as_u64().unwrap()
        > previous_career["summary"]["sessions"].as_u64().unwrap());
    assert_eq!(after, before);
    cleanup(s).await;
}

#[tokio::test]
async fn three_v_three_admission_keeps_armed_loadouts_even_on_the_harbor_geometry() {
    let s = server(3, 8);
    let (a, _, _) = client(&s, "Match driver").await;
    let world = 61;
    s.data.lock().await.worlds.insert(world, World { id:world, name:"3v3 capability test".into(), map:HARBOR_GATE.into(),
        mode:Some(crate::alpha::Mode::Quickplay), max_players:6, owner_id:None, listed:true, password_hash:None,
        invite_code:id(), tire_thermals:false });
    approve_fixture_match(&s, world).await;
    s.handle(&a, json!({"action":"world_join","world_id":world})).await.unwrap();
    s.spawn(&a, HARBOR_GATE, "brz").await.unwrap();
    let runtime = s.runtime(&a).await.unwrap();
    {
        let mut room = runtime.lock().await;
        assert_eq!(room.round.as_ref().unwrap().team_size, 3);
        assert!(room.physics.combat_allowed(), "a match owns its loadout regardless of map ID");
        let setup: Value = serde_json::from_str(&room.physics.map_snapshot_packet(world)).unwrap();
        assert_eq!(setup["data"]["combat_allowed"], true);
        room.round.as_mut().unwrap().phase = crate::ctf::CtfPhase::Running;
        room.physics.combat_tick(&a, 1, firing_packet().combat.as_ref());
        assert!(room.physics.combat_poses[&a].shot > 0);
        room.physics.vehicles.get_mut(&a).unwrap().powertrain.ultimate_fraction = 1.0;
    }
    s.handle(&a, json!({"action":"barrage"})).await.unwrap();
    assert!(runtime.lock().await.physics.barrages.contains_key(&a));
    cleanup(s).await;
}

#[test]
fn capability_is_runtime_policy_and_does_not_change_the_authored_revision() {
    let mut physics = crate::physics::PhysicsWorld::new();
    physics.select_map("road_precision").unwrap();
    let revision = physics.map_revision().unwrap().to_owned();
    let armed = physics.map_snapshot_packet(7);
    physics.set_combat_allowed(false);
    let unarmed: Value = serde_json::from_str(&physics.map_snapshot_packet(7)).unwrap();
    assert_eq!(unarmed["data"]["combat_allowed"], false);
    assert_ne!(physics.map_snapshot_packet(7), armed, "the setup cache follows admission policy");
    assert_eq!(physics.map_revision(), Some(revision.as_str()), "no map or career migration is introduced");
    let mut authored = serde_json::to_value(physics.active_map_definition().unwrap()).unwrap();
    authored["combat_allowed"] = json!(true);
    let file = serde_json::from_value(authored).unwrap();
    let mut installed = crate::physics::PhysicsWorld::from_editor_document(file).unwrap();
    installed.set_combat_allowed(false);
    assert!(!installed.combat_allowed(), "an authored document cannot replace the admitted room policy");
}
