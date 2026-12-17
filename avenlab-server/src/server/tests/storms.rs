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

#[tokio::test]
async fn barrio_refuge_uses_real_ground_contact_and_commits_one_private_result() {
    use crate::weather::episode::{BAYS, Outcome};
    use rapier3d::prelude::*;
    let server = server(2, 8);
    let world = {
        let mut data = server.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (driver, identity, _) = client(&server, "Parked driver").await;
    let (late, _, _) = client(&server, "Road driver").await;
    for player in [&driver, &late] {
        server.handle(player, json!({"action":"world_join","world_id":world})).await.unwrap();
    }
    let runtime = server.runtime(&driver).await.unwrap();
    let event = {
        let mut room = runtime.lock().await;
        room.game.storm_clock.as_mut().unwrap().offset_s = 625.;
        for player in [&driver, &late] { room.spawn(player, "brz").unwrap(); }
        room.game.storm_event(&room.physics).unwrap()
    };
    let refuge = event.refuge.as_ref().expect("admitted MTS turn and both bays");
    assert_eq!(refuge.bays, BAYS);
    assert!(refuge.secure_by > 663. && refuge.secure_by < 664.);
    let request = |action: &str| json!({"action":action,"event_id":event.event_id,"world_id":world,
        "map_revision":event.map_revision,"held_ms":9999,"result":"survived"});
    let status = request("storm_status");
    for player in [&driver, &late] {
        let accepted = server.handle(player, request("storm_join")).await.unwrap();
        assert_eq!(accepted["held_ms"], 0);
        assert!(accepted["result"].is_null());
    }
    {
        let mut room = runtime.lock().await;
        let h = room.physics.vehicles[&driver].body;
        let [x, y, z] = BAYS[0];
        let car = &mut room.physics.bodies[h];
        car.set_position(Isometry::translation(x, y + 0.9, z), true);
        car.set_linvel(Vector::zeros(), true);
        car.set_angvel(Vector::zeros(), true);
        for _ in 0..240 {
            room.physics.vehicles.get_mut(&driver).unwrap().brake = 1.;
            room.tick(0.);
        }
        assert!(room.physics.wheels[&h].iter().all(|w| w.grounded), "parked at {:?}", room.physics.bodies[h].translation());
    }
    let secured = server.handle(&driver, status.clone()).await.unwrap();
    assert_eq!(secured["held_ms"], 2000);
    assert_eq!(server.handle(&late, status.clone()).await.unwrap()["held_ms"], 0);
    {
        let mut room = runtime.lock().await;
        for seconds in [641., 656., 671., 695.] {
            room.game.tick = ((seconds - 625.) * crate::physics::SIMULATION_HZ) as u64;
            room.tick(0.);
        }
        assert_eq!(room.game.storm_event(&room.physics).unwrap().phase, "receding");
    }
    server.maintain_storms().await;
    assert!(server.handle(&driver, status.clone()).await.unwrap()["result"].is_null());
    assert_eq!(server.handle(&late, status.clone()).await.unwrap()["result"], "missed");
    {
        let mut room = runtime.lock().await;
        room.game.tick = (77. * crate::physics::SIMULATION_HZ) as u64;
        room.tick(0.);
        assert_eq!(room.game.storm_event(&room.physics).unwrap().phase, "all_clear");
    }
    std::fs::create_dir(server.path.with_extension("tmp")).unwrap();
    server.maintain_storms().await;
    assert_eq!(server.handle(&driver, status.clone()).await.unwrap()["confirming"], true);
    std::fs::remove_dir(server.path.with_extension("tmp")).unwrap();
    server.maintain_storms().await;
    server.maintain_storms().await;
    assert_eq!(server.handle(&driver, status).await.unwrap()["result"], "survived");
    assert_eq!(server.handle(&driver, request("storm_leave")).await.unwrap()["result"], "survived");
    let data = SocialData::load(&server.path).unwrap();
    let results = &data.regional_storm.as_ref().unwrap().results;
    assert_eq!(results.len(), 2);
    let career = data.profile(identity["profile_id"].as_str().unwrap()).unwrap().career_id();
    assert_eq!(results[career], Outcome::Survived);
    {
        let mut room = runtime.lock().await;
        let physics = &mut room.physics;
        physics.colliders.insert(ColliderBuilder::cuboid(1., 1., 1.)
            .translation(vector![244.65592, 5.9, 251.36015]).build());
        physics.query_pipeline.update(&physics.colliders);
        assert!(!crate::server::storms::refuge_supported(physics), "a blocked driveway disallows admission");
    }
    cleanup(server).await;
}

#[tokio::test]
async fn barrio_refuge_last_driver_cannot_pause_the_wall_or_lose_a_pending_result() {
    use crate::weather::episode::Outcome;
    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (driver, identity, _) = client(&s, "Solo driver").await;
    s.handle(&driver, json!({"action":"world_join","world_id":world})).await.unwrap();
    let runtime = s.runtime(&driver).await.unwrap();
    let event = {
        let mut room = runtime.lock().await;
        room.spawn(&driver, "brz").unwrap();
        room.game.storm_clock.as_mut().unwrap().offset_s = 625.;
        room.game.storm_event(&room.physics).unwrap()
    };
    let request = |action: &str| json!({"action":action, "event_id":event.event_id,
        "world_id":world, "map_revision":event.map_revision});
    s.handle(&driver, request("storm_join")).await.unwrap();
    s.disconnect(&driver).await;
    {
        let mut room = runtime.lock().await;
        assert!(room.game.clients.is_empty() && room.storm_trial.idle_since.is_some());
        room.storm_trial.idle_since = Some(std::time::Instant::now() - std::time::Duration::from_secs(16));
        assert_eq!(room.tick(0.), 0);
    }
    let (new, _, _) = test_socket(&s).await;
    s.handle(&new, json!({"action":"identify","name":"Solo driver","token":identity["token"]})).await.unwrap();
    {
        let room = runtime.lock().await;
        assert_eq!(room.game.tick, 0, "no idle driving steps");
        let current = room.game.storm_event(&room.physics).unwrap();
        assert_eq!(current.event_id, event.event_id);
        assert_eq!(current.phase, "first_wall");
    }
    let status = s.handle(&new, request("storm_status")).await.unwrap();
    assert_eq!(status["registered"], true);
    assert_eq!(status["held_ms"], 0);
    std::fs::create_dir(s.path.with_extension("tmp")).unwrap();
    s.handle(&new, json!({"action":"world_leave"})).await.unwrap();
    assert!(s.runtimes.lock().await.contains_key(&world));
    s.maintain_alpha().await;
    assert!(s.runtimes.lock().await.contains_key(&world));
    std::fs::remove_dir(s.path.with_extension("tmp")).unwrap();
    s.maintain_alpha().await;
    assert!(!s.runtimes.lock().await.contains_key(&world));
    let saved = SocialData::load(&s.path).unwrap();
    let career = saved.profile(identity["profile_id"].as_str().unwrap()).unwrap().career_id();
    assert_eq!(saved.regional_storm.as_ref().unwrap().results[career], Outcome::Left);
    cleanup(s).await;
}

#[tokio::test]
async fn university_tornado_two_drivers_take_opposite_exits_and_only_one_stays_clear() {
    use crate::weather::{escape::{CENTER, point}, tornado_drive::candidate};
    use crate::physics::SIMULATION_HZ;
    use rapier3d::prelude::*;
    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let world = data.regional_entry().unwrap();
        data.authored.documents.insert(world, serde_json::to_value(candidate()).unwrap());
        world
    };
    let (east, _, _) = client(&s, "East exit").await;
    let (west, _, _) = client(&s, "West exit").await;
    for driver in [&east, &west] {
        s.handle(driver, json!({"action":"world_join","world_id":world})).await.unwrap();
    }
    let runtime = s.runtime(&east).await.unwrap();
    let drivers = [(&east, 1_f32), (&west, -1_f32)];
    let event = {
        let mut room = runtime.lock().await;
        room.game.storm_clock.as_mut().unwrap().offset_s = 982.;
        for (id, _) in drivers { room.spawn(id, "brz").unwrap(); }
        room.game.storm_event(&room.physics).expect("admitted trial")
    };
    assert_eq!(event.kind, "tornado");
    let request = |action: &str| json!({"action":action,"world_id":world,"event_id":event.event_id,
        "map_revision":event.map_revision,"escaped":true,"result":"survived"});
    assert!(s.handle(&east, request("storm_join")).await.is_err(), "far from strip");
    {
        let mut room = runtime.lock().await;
        for (id, sign) in drivers {
            let h = room.physics.vehicles[id].body;
            let [x, z] = point(29. * sign, 15.8 + sign * 2.);
            let yaw = sign * std::f32::consts::FRAC_PI_2 + 1.288214_f32.to_radians();
            let car = &mut room.physics.bodies[h];
            car.set_position(Isometry::new(vector![x, CENTER[1]+0.95+sign*0.19, z], vector![0.,yaw,0.]), true);
            car.set_linvel(Vector::zeros(), true);
            car.set_angvel(Vector::zeros(), true);
        }
        for _ in 0..120 {
            for (id, _) in drivers { room.physics.vehicles.get_mut(id).unwrap().brake = 1.; }
            room.tick(0.);
        }
    }
    for (id, _) in drivers {
        let ack = s.handle(id, request("storm_join")).await.unwrap();
        assert_eq!(ack["escaped"], false);
        assert!(ack["result"].is_null());
    }
    let status = request("storm_status");
    {
        let mut room = runtime.lock().await;
        room.game.tick = (14. * SIMULATION_HZ) as u64;
        for (id, sign) in drivers {
            let h = room.physics.vehicles[id].body;
            room.physics.vehicles.get_mut(id).unwrap().brake = 0.;
            room.physics.bodies[h].set_linvel(vector![sign*9.,0.,-sign*0.2024], true);
        }
        for _ in 0..95 { room.tick(0.); }
        assert_eq!(room.game.storm_event(&room.physics).unwrap().phase, "crossing");
    }
    for (id, _) in drivers {
        let ack = s.handle(id, status.clone()).await.unwrap();
        assert_eq!(ack["escaped"], true, "real outward crossing");
        assert!(ack["result"].is_null());
    }
    {
        let mut room = runtime.lock().await;
        let h = room.physics.vehicles[&west].body;
        let [x,y,z] = CENTER;
        room.physics.bodies[h].set_position(Isometry::translation(x,y+0.9,z), true);
        room.physics.bodies[h].set_linvel(Vector::zeros(), true);
        room.tick(0.);
        room.game.tick = (52. * SIMULATION_HZ) as u64;
        room.tick(0.);
    }
    s.maintain_storms().await;
    assert_eq!(s.handle(&west, status.clone()).await.unwrap()["result"], "missed");
    assert!(s.handle(&east, status.clone()).await.unwrap()["result"].is_null());
    {
        let mut room = runtime.lock().await;
        room.game.tick = (60. * SIMULATION_HZ) as u64;
        room.tick(0.);
    }
    s.maintain_storms().await;
    s.maintain_storms().await;
    assert_eq!(s.handle(&east, status).await.unwrap()["result"], "survived");
    assert_eq!(SocialData::load(&s.path).unwrap().regional_storm.unwrap().results.len(), 2);
    cleanup(s).await;
}

#[tokio::test]
async fn logan_court_storm_damage_is_shared_without_signups_and_retries_a_failed_save() {
    let s=server(2,8);
    let world={
        let mut data=s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (a,_,_)=client(&s,"Court resident").await;
    let (b,_,_)=client(&s,"Court visitor").await;
    let (full,rx)=watch::channel(None);
    let (compact,dx)=watch::channel(None);
    {
        let mut clients=s.connections.lock().await;
        clients.get_mut(&a).unwrap().frame=full.into();
        let other=clients.get_mut(&b).unwrap();
        other.frame=compact.into();
        other.frame.format.store(crate::snapshot_wire::VERSION,std::sync::atomic::Ordering::Relaxed);
    }
    for player in [&a,&b] { s.handle(player,json!({"action":"world_join","world_id":world})).await.unwrap(); }
    let runtime=s.runtime(&a).await.unwrap();
    {
        let mut room=runtime.lock().await;
        room.spawn(&a,"brz").unwrap();
        room.spawn(&b,"frs").unwrap();
        room.game.storm_clock.as_mut().unwrap().offset_s=650.;
        // Full frames are published at 60 Hz. A compact subscriber receives
        // 30 Hz deltas between immutable keyframes. Compare both on their
        // actual publication tick, including the second airborne keyframe.
        let mut baselines=0;
        let mut deltas=0;
        for _ in 0..75 {
            room.tick(0.);
            if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
            let driver=rx.borrow().clone().unwrap();
            let visitor=dx.borrow().clone().unwrap();
            assert_eq!(driver.tick,visitor.tick);
            assert_eq!(driver.tick,room.game.tick);
            let full:Value=serde_json::from_str(&driver.snapshot).unwrap();
            let compact:Value=serde_json::from_str(&visitor.snapshot).unwrap();
            let site=&full["data"]["storm_debris"];
            assert_eq!(site["world_id"],world);
            assert_eq!(site["pieces"].as_array().unwrap().len(),6);
            for p in site["pieces"].as_array().unwrap() {
                assert_eq!(full["data"]["asset_health"][p["id"].as_str().unwrap()].as_f64(),Some(0.));
            }
            assert_eq!(compact["base_id"],visitor.keyframe.as_ref().unwrap().id);
            if compact["type"]=="snapshot_delta" {
                assert!(compact["patch"].is_array());
                deltas+=1;
            } else {
                assert_eq!(compact["type"],"snapshot_compact");
                assert_eq!(site,&compact["data"][6]["storm_debris"]);
                assert_eq!(full["data"]["asset_health"],compact["data"][5]);
                baselines+=1;
            }
        }
        assert!(baselines>=2 && deltas>0);
    }
    std::fs::create_dir(s.path.with_extension("tmp")).unwrap();
    s.maintain_storms().await;
    assert!(runtime.lock().await.physics.yard.as_ref().unwrap().dirty);
    std::fs::remove_dir(s.path.with_extension("tmp")).unwrap();
    s.maintain_storms().await;
    let data=SocialData::load(&s.path).unwrap();
    let record=data.regional_storm.as_ref().unwrap();
    assert!(record.careers.is_empty());
    assert_eq!(record.debris.len(),6);
    cleanup(s).await;
}

// Decode each publication against its own immutable base. A reconnect can miss
// every intervening delta, including the one that first showed a landing.
fn apply_court_patch(target: &mut Value, patch: &Value) {
    match patch[0].as_u64().unwrap() {
        0 => *target = patch[1].clone(),
        1 => {
            let mask = patch[1].as_u64().unwrap() | (patch[2].as_u64().unwrap() << 32);
            let mut changes = patch.as_array().unwrap()[3..].iter();
            for (i, slot) in target.as_array_mut().unwrap().iter_mut().enumerate() {
                if mask & (1_u64 << i) != 0 {
                    apply_court_patch(slot, changes.next().unwrap());
                }
            }
            assert!(changes.next().is_none());
        }
        2 => {
            for (key, change) in patch[1].as_object().unwrap() {
                apply_court_patch(target.get_mut(key.as_str()).unwrap(), change);
            }
        }
        tag => panic!("unexpected compact patch tag {tag}"),
    }
}

fn decode_court_frame(wire: &Value, base: &crate::snapshot_delta::Keyframe) -> Value {
    assert_eq!(wire["base_id"], base.id);
    if wire["type"] == "snapshot_delta" {
        let mut key: Value = serde_json::from_str(&base.packet).unwrap();
        assert_eq!(key["base_id"], base.id);
        apply_court_patch(&mut key["data"], &wire["patch"]);
        key["data"].take()
    } else {
        assert_eq!(wire["type"], "snapshot_compact");
        wire["data"].clone()
    }
}

fn assert_read_only_recovery_plan(site: &Value) {
    let plan = &site["recovery_plan"];
    assert_eq!(plan["mode"], "read_only");
    assert_eq!(plan["state"], "not_started");
    assert_eq!(plan["first_phase"], "clearance");
    assert_eq!(plan["clearance_seconds"], 32);
    assert_eq!(plan["patch_seconds"], 45);
    assert_eq!(plan["inspection_seconds"], 13);
    assert_eq!(plan["total_seconds"], 90);
    let reopen = &site["reopen_agreement"];
    assert_eq!(reopen["mode"], "read_only");
    assert_eq!(reopen["plan_gate"], "not_complete");
    assert_eq!(reopen["fixture_gate"], "damaged");
    assert_eq!(reopen["graph_gate"], "unchanged");
    assert_eq!(reopen["crew_gate"], "absent");
    assert_eq!(reopen["decision"], "defer_plan_not_complete");
}

#[tokio::test]
async fn logan_court_storm_gate_matches_full_and_reconnected_compact_observers() {
    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let enter = json!({"action":"world_join", "world_id":world});
    let (seed, _, _) = client(&s, "Court gate seed").await;
    s.handle(&seed, enter.clone()).await.unwrap();
    let runtime = s.runtime(&seed).await.unwrap();
    {
        let mut room = runtime.lock().await;
        room.spawn(&seed, "brz").unwrap();
        room.game.storm_clock.as_mut().unwrap().offset_s = 650.;
        room.tick(0.);
    }
    s.maintain_storms().await;
    let saved = SocialData::load(&s.path).unwrap();
    assert_eq!(saved.regional_storm.as_ref().unwrap().debris.len(), 6);
    drop(runtime);
    cleanup(s).await;

    // A cold room reconstructs damage from the journal, but its ephemeral gate
    // stays unknown until the authoritative hurricane clock is sampled.
    let restarted = server(2, 8);
    *restarted.data.lock().await = saved;
    let (resident, _, _) = client(&restarted, "Court gate resident").await;
    let (full, full_rx) = watch::channel(None);
    restarted.connections.lock().await.get_mut(&resident).unwrap().frame = full.into();
    restarted.handle(&resident, enter.clone()).await.unwrap();
    let shared = restarted.runtime(&resident).await.unwrap();
    {
        let mut room = shared.lock().await;
        room.spawn(&resident, "brz").unwrap();
        assert_eq!(room.physics.yard.as_ref().unwrap().records.len(), 6);
        let WorldRuntime { game, physics, .. } = &mut *room;
        game.publish_physics_frame(physics);
        let packet = full_rx.borrow().clone().unwrap();
        let frame: Value = serde_json::from_str(&packet.snapshot).unwrap();
        let site = &frame["data"]["storm_debris"]["recovery_site"];
        assert_read_only_recovery_plan(site);
        assert_eq!(site["storm_gate"], "unknown");
        assert_eq!(site["debris_gate"], "unknown");
        assert_eq!(site["authority_gate"], "unknown");
        assert_eq!(site["readiness_gate"], "unknown");
        assert_eq!(site["clearance_ticks"], 0);
        assert_eq!(site["closure_admission"], "defer_storm_unknown");
    }

    let (first_id, clear_time) = {
        let mut room = shared.lock().await;
        room.game.storm_clock.as_mut().unwrap().offset_s = 625.;
        let event = room.game.storm_event(&room.physics).unwrap();
        (event.event_id, event.ends_at - 1.)
    };
    let phases = [
        (625., Some("warning"), "defer_storm_active", false),
        (656., Some("eye"), "defer_storm_active", false),
        (clear_time, Some("all_clear"), "defer_debris_unsettled", false),
        (1856., None, "defer_storm_active", true),
    ];
    let (old_observer, observer_identity, _) =
        client(&restarted, "Court gate observer").await;
    restarted.disconnect(&old_observer).await;
    let mut labels = Vec::new();
    let mut reconnects = 0;
    for (time, expected_phase, admission, repeated) in phases {
        let (phase, event_id) = {
            let mut room = shared.lock().await;
            room.game.storm_clock.as_mut().unwrap().offset_s = time;
            room.tick(0.);
            let event = room.game.storm_event(&room.physics).unwrap();
            if let Some(expected) = expected_phase {
                assert_eq!(event.phase, expected);
            }
            (event.phase.to_owned(), event.event_id)
        };
        assert_eq!(event_id != first_id, repeated);
        labels.push(phase.clone());

        // Keep the full observer in the room and reconnect a fresh compact
        // observer at each decision boundary. The first packet must carry the
        // same gate and admission as the resident's full snapshot.
        let (observer, _, _) = test_socket(&restarted).await;
        let (compact, compact_rx) = watch::channel(None);
        {
            let mut clients = restarted.connections.lock().await;
            let connection = clients.get_mut(&observer).unwrap();
            connection.frame = compact.into();
            connection.frame.format.store(
                crate::snapshot_wire::VERSION,
                std::sync::atomic::Ordering::Relaxed,
            );
        }
        let ack = restarted.handle(&observer, json!({
            "action":"identify",
            "name":"Court gate observer",
            "token":observer_identity["token"],
        })).await.unwrap();
        assert_eq!(ack["profile_id"], observer_identity["profile_id"]);
        if restarted.runtime(&observer).await.is_err() {
            restarted.handle(&observer, enter.clone()).await.unwrap();
        }
        assert!(Arc::ptr_eq(&shared, &restarted.runtime(&observer).await.unwrap()));
        {
            let mut room = shared.lock().await;
            room.spawn(&observer, "frs").unwrap();
            room.tick(0.);
            assert_eq!(
                room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR,
                0,
            );

            let resident = full_rx.borrow().clone().unwrap();
            let observer = compact_rx.borrow().clone().unwrap();
            assert_eq!(resident.tick, room.game.tick);
            assert_eq!(observer.tick, resident.tick);
            let full: Value = serde_json::from_str(&resident.snapshot).unwrap();
            let wire: Value = serde_json::from_str(&observer.snapshot).unwrap();
            let compact = decode_court_frame(&wire, observer.keyframe.as_ref().unwrap());
            assert_eq!(wire["world_id"], world);
            assert_eq!(compact[6]["storm_event"], full["data"]["storm_event"]);
            assert_eq!(compact[6]["storm_debris"], full["data"]["storm_debris"]);
            assert_eq!(full["data"]["storm_event"]["event_id"], event_id);
            assert_eq!(full["data"]["storm_event"]["phase"], phase);
            let site = &full["data"]["storm_debris"]["recovery_site"];
            assert_read_only_recovery_plan(site);
            assert_eq!(site["storm_gate"], phase);
            assert_eq!(site["debris_gate"], "unsettled");
            assert_eq!(site["authority_gate"], "consistent");
            if phase == "all_clear" {
                assert_eq!(site["readiness_gate"], "waiting_deadline");
            } else {
                assert_eq!(site["readiness_gate"], "blocked");
            }
            assert_eq!(site["clearance_ticks"], 0);
            assert_eq!(site["closure_admission"], admission);
            assert_eq!(
                full["data"]["storm_debris"]["pieces"].as_array().unwrap().len(),
                6,
            );
        }
        reconnects += 1;
        restarted.disconnect(&observer).await;
    }

    assert_eq!(reconnects, 4);

    // All-clear still defers while any authoritative piece is airborne. Once
    // the same six bodies settle, the passive candidate is ephemeral. Emptying
    // the room drops the runtime; rejoining must reset every observational gate.
    let candidate_site = {
        let mut room = shared.lock().await;
        // Let the restored first-wall bodies settle during the eye without
        // launching the second wall, then sample the all-clear boundary itself.
        let observed_time = room.game.simulation_seconds();
        room.game.storm_clock.as_mut().unwrap().offset_s += 656. - observed_time;
        for _ in 0..480 {
            room.tick(0.);
        }
        // Storm time is offset plus the room tick clock, so assign a delta
        // rather than treating offset_s as an absolute rewind.
        let observed_time = room.game.simulation_seconds();
        room.game.storm_clock.as_mut().unwrap().offset_s += clear_time - observed_time;
        room.tick(0.);
        while room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 {
            room.tick(0.);
        }
        let packet = full_rx.borrow().clone().unwrap();
        assert_eq!(packet.tick, room.game.tick);
        let frame: Value = serde_json::from_str(&packet.snapshot).unwrap();
        assert_eq!(frame["data"]["storm_event"]["phase"], "all_clear");
        let site = &frame["data"]["storm_debris"]["recovery_site"];
        assert_read_only_recovery_plan(site);
        assert_eq!(site["storm_gate"], "all_clear");
        assert_eq!(site["debris_gate"], "stable");
        assert_eq!(site["authority_gate"], "consistent");
        assert_eq!(site["readiness_gate"], "waiting_deadline");
        assert_eq!(site["clearance_ticks"], 0);
        assert_eq!(site["closure_admission"], "candidate_only");
        assert!(site.get("closure").is_none());
        site.clone()
    };

    // A disconnected compact observer remains resumable by design. Reattach
    // that identity and leave normally so the resident can truly empty the room.
    let (retiring_observer, _, _) = test_socket(&restarted).await;
    let ack = restarted.handle(&retiring_observer, json!({
        "action":"identify",
        "name":"Court gate observer",
        "token":observer_identity["token"],
    })).await.unwrap();
    assert_eq!(ack["profile_id"], observer_identity["profile_id"]);
    if restarted.runtime(&retiring_observer).await.is_err() {
        restarted.handle(&retiring_observer, enter.clone()).await.unwrap();
    }
    restarted.handle(
        &retiring_observer,
        json!({"action":"world_leave"}),
    ).await.unwrap();
    restarted.disconnect(&retiring_observer).await;

    restarted.handle(&resident, json!({"action":"world_leave"})).await.unwrap();
    assert!(!restarted.runtimes.lock().await.contains_key(&world));
    restarted.maintain_storms().await;
    let journal = SocialData::load(&restarted.path).unwrap();
    assert_eq!(journal.regional_storm.as_ref().unwrap().debris.len(), 6);

    restarted.handle(&resident, enter.clone()).await.unwrap();
    let resumed = restarted.runtime(&resident).await.unwrap();
    assert!(!Arc::ptr_eq(&shared, &resumed));
    let (observer, _, _) = test_socket(&restarted).await;
    let (compact, compact_rx) = watch::channel(None);
    {
        let mut clients = restarted.connections.lock().await;
        let connection = clients.get_mut(&observer).unwrap();
        connection.frame = compact.into();
        connection.frame.format.store(
            crate::snapshot_wire::VERSION,
            std::sync::atomic::Ordering::Relaxed,
        );
    }
    let ack = restarted.handle(&observer, json!({
        "action":"identify",
        "name":"Court gate observer",
        "token":observer_identity["token"],
    })).await.unwrap();
    assert_eq!(ack["profile_id"], observer_identity["profile_id"]);
    if restarted.runtime(&observer).await.is_err() {
        restarted.handle(&observer, enter.clone()).await.unwrap();
    }
    assert!(Arc::ptr_eq(&resumed, &restarted.runtime(&observer).await.unwrap()));

    let (revision, mut replacement_file) = {
        let mut room = resumed.lock().await;
        room.spawn(&resident, "brz").unwrap();
        room.spawn(&observer, "frs").unwrap();
        assert_eq!(room.physics.yard.as_ref().unwrap().records.len(), 6);
        let revision = room.physics.map_revision().unwrap().to_owned();
        let replacement = room.physics.active_map_definition().unwrap().clone();
        let WorldRuntime { game, physics, .. } = &mut *room;
        game.publish_physics_frame(physics);

        let resident = full_rx.borrow().clone().unwrap();
        let observer = compact_rx.borrow().clone().unwrap();
        assert_eq!(resident.tick, game.tick);
        assert_eq!(observer.tick, resident.tick);
        let full: Value = serde_json::from_str(&resident.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&observer.snapshot).unwrap();
        let compact = decode_court_frame(&wire, observer.keyframe.as_ref().unwrap());
        assert_eq!(compact[6]["storm_debris"], full["data"]["storm_debris"]);
        let site = &full["data"]["storm_debris"]["recovery_site"];
        assert_read_only_recovery_plan(site);
        assert_eq!(site["recovery_plan"], candidate_site["recovery_plan"]);
        assert_eq!(site["storm_gate"], "unknown");
        assert_eq!(site["debris_gate"], "unknown");
        assert_eq!(site["authority_gate"], "unknown");
        assert_eq!(site["readiness_gate"], "unknown");
        assert_eq!(site["clearance_ticks"], 0);
        assert_eq!(site["closure_admission"], "defer_storm_unknown");
        assert!(site.get("closure").is_none());
        for key in [
            "navigation_version",
            "lane_road_id",
            "affected_lane_indices",
            "bypass_lane_indices",
            "bypass_length_m",
            "bypass_eligible",
        ] {
            assert_eq!(site[key], candidate_site[key], "changed lane metadata {key}");
        }
        (revision, replacement)
    };
    restarted.disconnect(&observer).await;

    // A replacement revision receives no old debris from the server's existing
    // revision guard. Construct it locally to prove no passive site or closure
    // record is synthesized, without installing or mutating navigation.
    replacement_file.authored_layout.as_mut().unwrap().objects.iter_mut()
        .find(|object| object.id == "logan-court-mail-1").unwrap()
        .name.push_str(" (gate replacement)");
    let mut replacement =
        crate::physics::PhysicsWorld::from_world_document(replacement_file, true).unwrap();
    assert_ne!(replacement.map_revision(), Some(revision.as_str()));
    replacement.arm_yard(&[]);
    assert!(replacement.debris_view(world).is_none());

    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(
            std::io::stdout().lock(),
            "LOGAN_GATE_RECONNECT cold_start=unknown phases={} compact_reconnects={reconnects} repeated_event=true pieces=6 all_clear_unsettled=defer stable_candidate=true authority_unknown=true authority_consistent=true readiness_unknown=true readiness_waiting=true readiness_blocked=true clearance_ticks=0 recovery_plan=read_only:not_started phases_s=32,45,13 total_s=90 plan_restart=true plan_second_storm=true plan_occupancy=true plan_support_loss=true plan_truck=clearance plan_empty_room=clearance reopen=defer_plan_not_complete reopen_plan=not_complete reopen_fixtures=damaged reopen_graph=unchanged reopen_crew=absent lane_mutations=0 empty_room_unknown=true lane_metadata_same=true replacement_invalidated=true closure_records=0",
            labels.join(","),
        ).unwrap();
    }
    cleanup(restarted).await;
}

#[tokio::test]
async fn logan_court_restart_and_compact_reconnect_keep_both_walls_in_one_room() {
    check_court_reconnect(false).await;
}

#[tokio::test]
async fn logan_court_airborne_unload_restarts_from_the_live_pose_for_both_observers() {
    check_court_reconnect(true).await;
}

async fn check_court_reconnect(unload_in_flight: bool) {
    use crate::physics::storm_debris::{Pose, Stage};
    use std::collections::{BTreeMap, BTreeSet};

    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let enter = json!({"action":"world_join", "world_id":world});
    let (driver, identity, _) = client(&s, "Court witness").await;
    s.handle(&driver, enter.clone()).await.unwrap();
    let runtime = s.runtime(&driver).await.unwrap();
    {
        let mut room = runtime.lock().await;
        room.spawn(&driver, "brz").unwrap();
        room.game.storm_clock.as_mut().unwrap().offset_s = 650.;
        room.tick(0.);
    }
    s.maintain_storms().await;
    let first = SocialData::load(&s.path).unwrap().regional_storm.unwrap().debris;
    assert_eq!(first.len(), 6);

    // Checkpoint on the second wall. The first six must survive a failed
    // replacement, and retry must save both groups exactly once.
    let event = {
        let mut room = runtime.lock().await;
        room.game.storm_clock.as_mut().unwrap().offset_s = 681.;
        room.tick(0.);
        room.game.storm_event(&room.physics).unwrap()
    };
    // Keep the ordinary launch-checkpoint replay as a control. In the
    // streaming case capture the solver poses before removing the tile.
    let mut airborne = BTreeMap::new();
    if unload_in_flight {
        let mut room = runtime.lock().await;
        for _ in 0..14 { room.tick(0.); }
        let site = json!(room.physics.debris_view(world).unwrap());
        for piece in site["pieces"].as_array().unwrap() {
            let pose: Pose = serde_json::from_value(piece.clone()).unwrap();
            if pose.cargo_id.is_none() { continue; }
            assert_eq!(pose.stage, Stage::Airborne);
            let launch = room.physics.yard.as_ref().unwrap().records.iter()
                .find(|r| r.pose.id == pose.id).unwrap();
            assert!(pose.center[1] > launch.pose.center[1] + 1.);
            assert_ne!(pose.rotation, launch.pose.rotation);
            assert!(airborne.insert(pose.id.clone(), pose).is_none());
        }
        assert_eq!(airborne.len(), 3);
        room.physics.unload_block(0, 0);
        assert!(room.physics.debris_view(world).is_none());
    }
    s.data.lock().await.regional_storm.as_mut().unwrap().started_ms -=
        if unload_in_flight { 681_250 } else { 681_000 };
    std::fs::create_dir(s.path.with_extension("tmp")).unwrap();
    s.maintain_storms().await;
    assert_eq!(SocialData::load(&s.path).unwrap().regional_storm.unwrap().debris, first);
    assert!(runtime.lock().await.physics.yard.as_ref().unwrap().dirty);
    std::fs::remove_dir(s.path.with_extension("tmp")).unwrap();
    s.maintain_storms().await;
    assert!(!runtime.lock().await.physics.yard.as_ref().unwrap().dirty);
    let saved = SocialData::load(&s.path).unwrap();
    let ledger = saved.regional_storm.as_ref().unwrap();
    assert_eq!(ledger.debris.len(), 12);
    for (id, live) in &airborne {
        let saved = ledger.debris.iter().find(|r| &r.pose.id == id).unwrap();
        assert_eq!(&saved.pose, live, "retry saved a stale launch pose for {id}");
    }
    let expected: BTreeMap<_, _> = ledger.debris.iter()
        .map(|r| (r.pose.id.clone(), r.pose.cargo_id.clone())).collect();
    assert_eq!(expected.len(), 12);
    for bay in 1..=3 {
        let id = format!("logan-court-mail-{bay}");
        assert_eq!(expected[&id], Some(format!("{}/{id}/mail", event.event_id)));
    }
    drop(runtime);
    cleanup(s).await;

    let restarted = server(2, 8);
    *restarted.data.lock().await = saved;
    let (observer, _, _) = client(&restarted, "Court neighbor").await;
    let (full, rx) = watch::channel(None);
    restarted.connections.lock().await.get_mut(&observer).unwrap().frame = full.into();
    restarted.handle(&observer, enter.clone()).await.unwrap();
    let shared = restarted.runtime(&observer).await.unwrap();
    {
        let mut room = shared.lock().await;
        room.spawn(&observer, "frs").unwrap();
        let yard = room.physics.yard.as_ref().unwrap();
        assert_eq!(yard.records.len(), 12, "restored before the first physics step");
    }

    let mut previous_base = None;
    let mut comparisons = 0;
    let mut deltas = 0;
    let mut landed = BTreeSet::new();
    let mut drop_mm = Vec::new();
    let mut previous_y = BTreeMap::new();
    for steps in [12, 180] {
        let (returning, _, _) = test_socket(&restarted).await;
        let (compact, dx) = watch::channel(None);
        {
            let mut clients = restarted.connections.lock().await;
            let connection = clients.get_mut(&returning).unwrap();
            connection.frame = compact.into();
            connection.frame.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
        }
        let ack = restarted.handle(&returning, json!({
            "action":"identify", "name":"Court witness", "token":identity["token"]
        })).await.unwrap();
        assert_eq!(ack["profile_id"], identity["profile_id"]);
        if restarted.runtime(&returning).await.is_err() {
            restarted.handle(&returning, enter.clone()).await.unwrap();
        }
        assert!(Arc::ptr_eq(&shared, &restarted.runtime(&returning).await.unwrap()));
        let mut room = shared.lock().await;
        room.spawn(&returning, "brz").unwrap();
        let mut first_frame = true;
        // Publish tick zero once, before either observer sees a solver step.
        let pre_tick = unload_in_flight && previous_base.is_none();
        for step in 0..=steps {
            if step == 0 {
                if !pre_tick { continue; }
                let WorldRuntime { game, physics, .. } = &mut *room;
                game.publish_physics_frame(physics);
            } else {
                room.tick(0.);
            }
            if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
            let full = rx.borrow().clone().unwrap();
            let compact = dx.borrow().clone().unwrap();
            assert_eq!(full.tick, room.game.tick);
            assert_eq!(compact.tick, full.tick);
            let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
            let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
            let base = compact.keyframe.as_ref().unwrap();
            assert_eq!(wire["world_id"], world);
            if first_frame {
                assert_ne!(previous_base, Some(base.id), "old socket baseline");
                first_frame = false;
            }
            previous_base = Some(base.id);
            let data = decode_court_frame(&wire, base);
            if wire["type"] == "snapshot_delta" { deltas += 1; }
            let full = &frame["data"];
            assert_eq!(data[1], full["simulation_time_s"]);
            assert_eq!(data[5], full["asset_health"]);
            assert_eq!(data[6]["storm_event"], full["storm_event"]);
            assert_eq!(full["storm_event"]["event_id"], event.event_id);
            let site = &full["storm_debris"];
            assert_eq!(&data[6]["storm_debris"], site);
            assert_eq!(site["world_id"], world);
            assert_eq!(site["map_revision"], event.map_revision);
            let pieces = site["pieces"].as_array().unwrap();
            assert_eq!(pieces.len(), 12);
            let observed: BTreeMap<_, _> = pieces.iter().map(|p| {
                let id = p["id"].as_str().unwrap();
                assert_eq!(full["asset_health"][id].as_f64(), Some(0.));
                (id.to_owned(), p["cargo_id"].as_str().map(str::to_owned))
            }).collect();
            assert_eq!(observed, expected);
            for (id, live) in &airborne {
                let piece = pieces.iter().find(|p| p["id"] == id.as_str()).unwrap();
                let pose: Pose = serde_json::from_value(piece.clone()).unwrap();
                if room.game.tick == 0 {
                    assert_eq!(pose.center, live.center);
                    // The restored quaternion is normalized by Rapier.
                    let dot: f32 = pose.rotation.iter().zip(live.rotation).map(|(a,b)| a*b).sum();
                    assert!((dot.abs() - 1.).abs() < 1e-5);
                }
                if room.game.tick <= 12 {
                    assert_eq!(pose.stage, Stage::Airborne);
                    for axis in [0, 2] {
                        assert!((pose.center[axis] - live.center[axis]).abs() < 0.0001);
                    }
                    if let Some(y) = previous_y.insert(id, pose.center[1]) {
                        assert!(pose.center[1] < y, "second launch for {id}");
                    }
                    let drop = live.center[1] - pose.center[1];
                    if room.game.tick == 2 {
                        assert!((0.001..0.015).contains(&drop), "unexpected first drop {drop}");
                    }
                    if room.game.tick == 12 {
                        assert!((0.15..0.25).contains(&drop));
                        drop_mm.push((drop * 1000.).round() as i32);
                    }
                }
                match pose.stage {
                    Stage::Airborne => assert!(!landed.contains(id), "relaunched {id}"),
                    Stage::Resting => { landed.insert(id.clone()); }
                    Stage::Claimed => panic!("premature repair of {id}"),
                }
            }
            comparisons += 1;
        }
        assert!(!first_frame);
        drop(room);
        restarted.disconnect(&returning).await;
    }
    assert_eq!(comparisons, if unload_in_flight { 97 } else { 96 });
    assert_eq!(landed.len(), airborne.len());
    assert_eq!(drop_mm.len(), airborne.len());
    assert!(deltas > 0);
    restarted.maintain_storms().await;
    let final_save = SocialData::load(&restarted.path).unwrap().regional_storm.unwrap();
    assert!(final_save.careers.is_empty() && final_save.results.is_empty());
    assert_eq!(final_save.debris.len(), 12);
    for record in final_save.debris {
        assert_eq!(json!(record.pose.stage), "resting");
        assert_eq!(record.pose.cargo_id, expected[&record.pose.id]);
    }
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_RECONNECT unloaded={unload_in_flight} comparisons={comparisons} deltas={deltas} resting=12 mail=3 drop_mm_at_12={drop_mm:?}").unwrap();
    }
    cleanup(restarted).await;
}

#[tokio::test]
async fn logan_court_occupied_repair_restarts_clearance_for_both_observers() {
    check_court_repair_restart(RepairCheckpoint::Claimed).await;
}

#[tokio::test]
async fn logan_court_absent_tile_save_retries_before_both_observers_restart() {
    check_court_repair_restart(RepairCheckpoint::Unloaded).await;
}

#[tokio::test]
async fn logan_court_partial_repair_retries_and_restarts_with_only_the_occupied_mailbox() {
    check_court_repair_restart(RepairCheckpoint::Partial).await;
}

#[tokio::test]
async fn logan_court_next_hurricane_keeps_unrepaired_mail_grounded_with_its_original_cargo() {
    check_court_repair_restart(RepairCheckpoint::NextWall).await;
}

#[tokio::test]
async fn logan_court_two_occupied_bays_repair_independently_after_restart() {
    check_court_repair_restart(RepairCheckpoint::TwoBays).await;
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum RepairCheckpoint { Claimed, Unloaded, Partial, NextWall, TwoBays }

async fn check_court_repair_restart(checkpoint: RepairCheckpoint) {
    const MAIL: &str = "logan-court-mail-1";
    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let enter = json!({"action":"world_join", "world_id":world});
    let (driver, _, _) = client(&s, "Court driver").await;
    s.handle(&driver, enter.clone()).await.unwrap();
    let runtime = s.runtime(&driver).await.unwrap();
    {
        let mut room = runtime.lock().await;
        room.spawn(&driver, "brz").unwrap();
        room.game.storm_clock.as_mut().unwrap().offset_s = 681.;
        for _ in 0..480 { room.tick(0.); }
        // Skip to after the deadlines, then save partway through clearance.
        room.game.storm_clock.as_mut().unwrap().offset_s = 845.;
        for _ in 0..150 { room.tick(0.); }
    }
    s.data.lock().await.regional_storm.as_mut().unwrap().started_ms -= 855_500;
    s.maintain_storms().await;
    let saved = SocialData::load(&s.path).unwrap();
    let ledger = saved.regional_storm.as_ref().unwrap();
    assert_eq!(ledger.debris.len(), 6);
    assert!(ledger.debris.iter().all(|r| json!(r.pose.stage) == "claimed"));
    let mail = ledger.debris.iter().find(|r| r.pose.id == MAIL).unwrap();
    let cargo = mail.pose.cargo_id.clone().unwrap();
    let revision = ledger.map_revision.clone();
    let epoch = ledger.epoch.clone();
    let old_mail: Vec<_> = ledger.debris.iter().filter_map(|r| r.pose.cargo_id.clone()).collect();
    let partial = matches!(checkpoint, RepairCheckpoint::Partial | RepairCheckpoint::NextWall);
    let completed: Vec<_> = ledger.debris.iter()
        .filter(|r| partial && r.pose.id != MAIL)
        .map(|r| r.pose.id.clone()).collect();
    let saved = if partial || checkpoint == RepairCheckpoint::Unloaded {
        // Both retries start with six claims on disk. Either lose the tile
        // or finish five repairs while a walker blocks the remaining cell.
        {
            let mut room = runtime.lock().await;
            if partial {
                room.enable_hub();
                let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
                let [x, y, z] = layout.objects.iter().find(|o| o.id == MAIL).unwrap().position;
                for _ in 0..60 {
                    room.place_test_walker(&driver, [x + 1.65, y, z], true);
                    room.tick(0.);
                }
                let yard = room.physics.yard.as_ref().unwrap();
                assert_eq!(yard.records.len(), 1);
                assert_eq!(yard.records[0].pose.id, MAIL);
                assert_eq!(completed.len(), 5);
            } else {
                room.physics.unload_block(0, 0);
                assert!(room.physics.debris_view(world).is_none());
            }
            assert!(room.physics.yard.as_ref().unwrap().dirty);
        }
        let tmp = s.path.with_extension("tmp");
        std::fs::create_dir(&tmp).unwrap();
        s.maintain_storms().await;
        assert_eq!(SocialData::load(&s.path).unwrap().regional_storm.unwrap().debris, ledger.debris);
        assert!(runtime.lock().await.physics.yard.as_ref().unwrap().dirty);
        std::fs::remove_dir(tmp).unwrap();
        s.maintain_storms().await;
        {
            let room = runtime.lock().await;
            assert_eq!(room.physics.debris_view(world).is_some(), partial);
            assert!(!room.physics.yard.as_ref().unwrap().dirty);
        }
        let retried = SocialData::load(&s.path).unwrap();
        let after = retried.regional_storm.as_ref().unwrap();
        assert_eq!(after.map_revision, revision);
        assert_eq!(after.world_id, world);
        assert_eq!(after.epoch, ledger.epoch);
        assert_eq!(after.debris.len(), ledger.debris.len() - completed.len());
        for old in ledger.debris.iter().filter(|r| !completed.contains(&r.pose.id)) {
            let new = after.debris.iter().find(|r| r.pose.id == old.pose.id).unwrap();
            let mut expected = old.clone();
            expected.pose.stage = crate::physics::storm_debris::Stage::Resting;
            assert_eq!(new, &expected, "only the interrupted claim may change");
        }
        retried
    } else {
        saved
    };
    let expected = saved.regional_storm.as_ref().unwrap().debris.clone();
    drop(runtime);
    cleanup(s).await;
    if checkpoint == RepairCheckpoint::NextWall {
        assert_eq!(expected.len(), 1);
        assert_eq!(expected[0].pose.id, MAIL);
        assert_eq!(expected[0].pose.cargo_id.as_ref(), Some(&cargo));
        return check_court_cycle_restart(saved, &completed, &old_mail).await;
    }

    let restarted = server(2, 8);
    *restarted.data.lock().await = saved;
    let (a, _, _) = client(&restarted, "Court observer").await;
    let (b, _, _) = client(&restarted, "Court walker").await;
    let (full, rx) = watch::channel(None);
    let (compact, dx) = watch::channel(None);
    {
        let mut clients = restarted.connections.lock().await;
        clients.get_mut(&a).unwrap().frame = full.into();
        let guest = clients.get_mut(&b).unwrap();
        guest.frame = compact.into();
        guest.frame.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    }
    for id in [&a, &b] { restarted.handle(id, enter.clone()).await.unwrap(); }
    let shared = restarted.runtime(&a).await.unwrap();
    assert!(Arc::ptr_eq(&shared, &restarted.runtime(&b).await.unwrap()));
    let mut room = shared.lock().await;
    room.spawn(&a, "brz").unwrap();
    room.spawn(&b, "frs").unwrap();
    // The local server fixture has no staging hub. Enable its in-memory
    // walking simulation so occupancy goes through the normal room tick.
    room.enable_hub();
    if checkpoint == RepairCheckpoint::TwoBays {
        drop(room);
        check_two_court_bays(&restarted, &shared, [&a, &b], &rx, &dx).await;
        cleanup(restarted).await;
        return;
    }
    let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let index = layout.objects.iter().position(|o| o.id == MAIL).unwrap();
    let [x, y, z] = layout.objects[index].position;
    let source = room.physics.bodies.iter().find(|(_, body)|
        body.is_fixed() && body.user_data == (index + 1) as u128).unwrap().0;
    // Resolve handles in the new world. The five finished mounts must
    // remain enabled throughout the last mailbox's interrupted repair.
    let restored: Vec<_> = completed.iter().map(|id| {
        let i = layout.objects.iter().position(|o| &o.id == id).unwrap();
        room.physics.bodies.iter().find(|(_, body)|
            body.is_fixed() && body.user_data == (i + 1) as u128).unwrap().0
    }).collect();
    let initial = expected.len();
    let mail_count = if partial { 1 } else { 3 };
    let mut comparisons = 0;
    let mut check = |room: &WorldRuntime, stage: Option<&str>, count: usize| {
        for &handle in &restored {
            let body = &room.physics.bodies[handle];
            assert!(body.is_enabled() && !body.colliders().is_empty());
            assert!(body.colliders().iter().all(|h| room.physics.colliders[*h].is_enabled()));
        }
        let mount = &room.physics.bodies[source];
        assert!(!mount.colliders().is_empty());
        assert!(mount.colliders().iter().all(|h|
            room.physics.colliders[*h].is_enabled() == stage.is_none()));
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { return; }
        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, room.game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
        let full = &frame["data"];
        assert_eq!(data[5], full["asset_health"]);
        for id in &completed {
            assert!(full["asset_health"].get(id.as_str()).is_none());
        }
        let site = &full["storm_debris"];
        assert_eq!(&data[6]["storm_debris"], site);
        if let Some(stage) = stage {
            assert_eq!(site["map_revision"], revision);
            assert_eq!(site["world_id"], world);
            let pieces = site["pieces"].as_array().unwrap();
            assert_eq!(pieces.len(), count);
            if room.game.tick == 0 {
                let mut mail = std::collections::HashSet::new();
                assert_eq!(pieces.len(), expected.len());
                for record in &expected {
                    let id = record.pose.id.as_str();
                    let p = pieces.iter().find(|p| p["id"] == id).unwrap();
                    assert_eq!(p["stage"], "resting");
                    assert_eq!(serde_json::from_value::<[f32; 3]>(p["center"].clone()).unwrap(), record.pose.center);
                    assert_eq!(p["cargo_id"], json!(record.pose.cargo_id));
                    assert_eq!(full["asset_health"][id].as_f64(), Some(0.));
                    if let Some(cargo) = p["cargo_id"].as_str() {
                        assert!(mail.insert(cargo));
                    }
                }
                assert_eq!(mail.len(), mail_count);
            }
            let piece = pieces.iter().find(|p| p["id"] == MAIL).unwrap();
            assert_eq!(piece["cargo_id"], cargo);
            assert_eq!(piece["stage"], stage);
            assert_eq!(full["asset_health"][MAIL].as_f64(), Some(0.));
        } else {
            assert!(site.is_null() && full["asset_health"].get(MAIL).is_none());
        }
        comparisons += 1;
    };
    // Even an immediate publication before the solver runs must drop old claims.
    {
        let WorldRuntime { game, physics, .. } = &mut *room;
        game.publish_physics_frame(physics);
    }
    check(&room, Some("resting"), initial);
    assert_eq!(room.physics.yard.as_ref().unwrap().dirty, checkpoint == RepairCheckpoint::Claimed);
    let occupied = [x + 1.65, y, z];
    let clear = [x, y, z + 5.];
    // Hold this cell while any other repairs finish. Then interrupt a second
    // attempt after 2.5 s and require the entire interval from scratch.
    for tick in 1..=352 {
        let blocked = tick <= 200 || tick >= 351;
        room.place_test_walker(&b, if blocked { occupied } else { clear }, true);
        room.tick(0.);
        check(&room, Some(if blocked { "resting" } else { "claimed" }), if tick < 181 { initial } else { 1 });
    }

    let mut walker_only = 0;
    let mut both = 0;
    let mut vehicle_only = 0;
    // Only the partially repaired save has a single remaining mailbox.
    // Sample the BRZ's pose and velocity before each occupancy check. This
    // tests the 1.5 s approach sweep independently of braking and steering.
    let car = room.physics.vehicles[&a].body;
    let sample_car = |room: &mut WorldRuntime, distance: f32, speed: f32| {
        use rapier3d::prelude::*;
        let body = &mut room.physics.bodies[car];
        body.set_position(Isometry::translation(x, y + 0.9, z - distance), true);
        body.set_linvel(vector![0., 0., speed], true);
        body.set_angvel(Vector::zeros(), true);
    };
    if partial {
        use crate::physics::storm_debris::Stage;
        // The stationary car leaves the cell clear. Interrupt tick 180,
        // first with feet alone, then both occupants, then the car alone.
        for _ in 0..179 {
            sample_car(&mut room, 12., 0.);
            room.place_test_walker(&b, clear, true);
            room.tick(0.);
            check(&room, Some("claimed"), 1);
        }
        let records = &room.physics.yard.as_ref().unwrap().records;
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].pose.stage, Stage::Claimed);
        for tick in 0..45 {
            let walking = tick < 30;
            let inbound = tick >= 15;
            match (walking, inbound) {
                (true, false) => walker_only += 1,
                (true, true) => both += 1,
                (false, true) => vehicle_only += 1,
                (false, false) => panic!("unexpected gap in occupancy"),
            }
            let travel = if inbound { (tick - 15) as f32 * 10. / 60. } else { 0. };
            sample_car(&mut room, 12. - travel, if inbound { 10. } else { 0. });
            room.place_test_walker(&b, if walking { occupied } else { clear }, true);
            room.tick(0.);
            let records = &room.physics.yard.as_ref().unwrap().records;
            assert_eq!(records, &expected, "occupancy changed the saved mailbox at tick {tick}");
            check(&room, Some("resting"), 1);
        }
        assert_eq!((walker_only, both, vehicle_only), (15, 15, 15));
    }
    // At 7 m the same vehicle is outside the cell once its approach stops.
    for tick in 1..=180 {
        if partial { sample_car(&mut room, 7., 0.); }
        room.place_test_walker(&b, clear, true);
        room.tick(0.);
        check(&room, (tick < 180).then_some("claimed"), 1);
    }
    assert_eq!(room.physics.vehicles[&a].body, car);
    assert_eq!(comparisons, if partial { 379 } else { 267 });
    drop(room);
    if partial {
        // Fail the empty journal write. The durable mailbox must survive
        // rollback, but the completed repair must stay live and retryable.
        let tmp = restarted.path.with_extension("tmp");
        assert_eq!(SocialData::load(&restarted.path).unwrap().regional_storm.unwrap().debris, expected);
        std::fs::create_dir(&tmp).unwrap();
        assert!(restarted.save_storm_results(&shared).await.is_err());
        std::fs::remove_dir(tmp).unwrap();
        assert_eq!(SocialData::load(&restarted.path).unwrap().regional_storm.unwrap().debris, expected);
        assert_eq!(restarted.data.lock().await.regional_storm.as_ref().unwrap().debris, expected);
        let room = shared.lock().await;
        let yard = room.physics.yard.as_ref().unwrap();
        assert!(yard.dirty && yard.records.is_empty());
        assert!(room.physics.debris_view(world).is_none());
        assert!(room.physics.bodies[source].colliders().iter().all(|h|
            room.physics.colliders[*h].is_enabled()));
    }
    restarted.maintain_storms().await;
    assert!(!shared.lock().await.physics.yard.as_ref().unwrap().dirty);
    let durable = SocialData::load(&restarted.path).unwrap();
    let final_save = durable.regional_storm.as_ref().unwrap();
    assert_eq!(final_save.world_id, world);
    assert_eq!(final_save.epoch, epoch);
    assert_eq!(final_save.map_revision, revision);
    assert!(final_save.debris.is_empty());
    assert!(final_save.careers.is_empty() && final_save.results.is_empty());
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_REPAIR checkpoint={checkpoint:?} initial_resting={initial} mail={mail_count} comparisons={comparisons} blocked_ticks=200 interrupted_at=150 fresh_ticks=180 pending=0").unwrap();
        if partial {
            writeln!(std::io::stdout().lock(),
                "LOGAN_OVERLAP interrupted_at=179 walker_only={walker_only} both={both} vehicle_only={vehicle_only} fresh_ticks=180 comparisons={comparisons} pending=0").unwrap();
        }
    }
    drop(shared);
    cleanup(restarted).await;
    if partial {
        let mut fixtures = completed;
        fixtures.push(MAIL.to_owned());
        check_court_cycle_restart(durable, &fixtures, &old_mail).await;
    }
}


type CourtFrames = watch::Receiver<Option<Arc<crate::state::PhysicsFrame>>>;

// Compare the compact publication to the full observer and live journal.
// Return whether this publication was reconstructed from a delta.
fn check_court_recovery_frame(
    room: &WorldRuntime,
    rx: &CourtFrames,
    dx: &CourtFrames,
    ledger: &crate::weather::episode::Ledger,
) -> bool {
    let records = &room.physics.yard.as_ref().unwrap().records;
    let full = rx.borrow().clone().unwrap();
    let compact = dx.borrow().clone().unwrap();
    assert_eq!(full.tick, room.game.tick);
    assert_eq!(compact.tick, full.tick);
    let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
    let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
    let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
    let view = &frame["data"];
    assert_eq!(wire["world_id"], ledger.world_id);
    assert_eq!(data[1], view["simulation_time_s"]);
    assert_eq!(data[5], view["asset_health"]);
    assert_eq!(data[6].get("storm_event"), view.get("storm_event"));
    assert_eq!(data[6].get("storm_debris"), view.get("storm_debris"));
    for old in &ledger.debris {
        if !records.iter().any(|r| r.pose.id == old.pose.id) {
            assert!(data[5].get(old.pose.id.as_str()).is_none());
        }
    }
    if records.is_empty() {
        assert!(view.get("storm_debris").is_none());
    } else {
        let site = &view["storm_debris"];
        assert_eq!(site["world_id"], ledger.world_id);
        assert_eq!(site["map_revision"], ledger.map_revision);
        let pieces = site["pieces"].as_array().unwrap();
        assert_eq!(pieces.len(), records.len());
        for r in records {
            let piece = pieces.iter().find(|p| p["id"] == r.pose.id).unwrap();
            assert_eq!(piece["cargo_id"], json!(r.pose.cargo_id));
            assert_eq!(piece["stage"], json!(r.pose.stage));
            assert_eq!(data[5][r.pose.id.as_str()].as_f64(), Some(0.));
        }
    }
    wire["type"] == "snapshot_delta"
}

async fn check_two_court_bays(
    server: &Server,
    shared: &crate::server::Runtime,
    walkers: [&str; 2],
    rx: &CourtFrames,
    dx: &CourtFrames,
) {
    use crate::physics::storm_debris::Stage;
    let ledger = server.data.lock().await.regional_storm.clone().unwrap();
    let mut room = shared.lock().await;
    let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    // Both observers start on the same tick. Bay 2 empties 90 ticks later,
    // so its repair should be halfway through when bay 1 is restored.
    let bays = [("logan-court-mail-1", 200), ("logan-court-mail-2", 290)].map(|(id, leave)| {
        let index = layout.objects.iter().position(|o| o.id == id).unwrap();
        let source = room.physics.bodies.iter().find(|(_, body)|
            body.is_fixed() && body.user_data == (index + 1) as u128).unwrap().0;
        let original = ledger.debris.iter().find(|r| r.pose.id == id).unwrap();
        assert!(original.pose.cargo_id.is_some());
        (original, layout.objects[index].position, source, leave)
    });
    assert_ne!(bays[0].0.pose.cargo_id, bays[1].0.pose.cargo_id);
    let mut repaired = [0; 2];
    let mut comparisons = 0;
    let mut deltas = 0;
    let mut pending = Vec::new();
    let mut halfway = None;
    for tick in 1..=470 {
        for (walker, &(_, [x, y, z], _, leave)) in walkers.iter().zip(&bays) {
            let feet = if tick <= leave { [x + 1.65, y, z] } else { [x, y, z + 5.] };
            room.place_test_walker(walker, feet, true);
        }
        room.tick(0.);
        let records = &room.physics.yard.as_ref().unwrap().records;
        for (i, &(original, _, source, leave)) in bays.iter().enumerate() {
            let body = &room.physics.bodies[source];
            assert!(body.is_enabled() && !body.colliders().is_empty());
            let done = tick >= leave + 180;
            assert!(body.colliders().iter().all(|h| room.physics.colliders[*h].is_enabled() == done));
            let record = records.iter().find(|r| r.pose.id == original.pose.id);
            if done {
                assert!(record.is_none());
                if repaired[i] == 0 { repaired[i] = tick; }
            } else {
                let mut expected = (*original).clone();
                expected.pose.stage = if tick <= leave { Stage::Resting } else { Stage::Claimed };
                assert_eq!(record, Some(&expected), "bay {} at tick {tick}", i + 1);
            }
        }
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
        if check_court_recovery_frame(&room, rx, dx, &ledger) { deltas += 1; }
        comparisons += 1;
        if matches!(tick, 200 | 380 | 470) {
            let live = records.clone();
            drop(room);
            server.maintain_storms().await;
            let disk = SocialData::load(&server.path).unwrap();
            let saved = disk.regional_storm.as_ref().unwrap();
            assert_eq!(saved.world_id, ledger.world_id);
            assert_eq!(saved.map_revision, ledger.map_revision);
            assert_eq!(saved.epoch, ledger.epoch);
            assert_eq!(saved.debris, live);
            pending.push(saved.debris.len());
            if tick == 380 { halfway = Some(disk); }
            room = shared.lock().await;
            assert!(!room.physics.yard.as_ref().unwrap().dirty);
        }
    }
    drop(room);
    assert_eq!(repaired, [380, 470]);
    assert_eq!(pending, [2, 1, 0]);
    assert_eq!(comparisons, 235);
    assert!(deltas > 0);
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_TWO_BAYS repaired={repaired:?} pending={pending:?} comparisons={comparisons} deltas={deltas}").unwrap();
    }
    // Replay the actual intermediate save separately from the uninterrupted control.
    check_halfway_restart(halfway.unwrap(), &ledger).await;
}

async fn join_court_observers(s: &Server, world: usize) -> (crate::server::Runtime, CourtFrames, CourtFrames) {
    let (a, _, _) = client(s, "Court return").await;
    let (b, _, _) = client(s, "Court neighbor").await;
    let (full, rx) = watch::channel(None);
    let (compact, dx) = watch::channel(None);
    {
        let mut clients = s.connections.lock().await;
        clients.get_mut(&a).unwrap().frame = full.into();
        let guest = clients.get_mut(&b).unwrap();
        guest.frame = compact.into();
        guest.frame.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    }
    for id in [&a, &b] {
        s.handle(id, json!({"action":"world_join", "world_id":world})).await.unwrap();
    }
    let shared = s.runtime(&a).await.unwrap();
    assert!(Arc::ptr_eq(&shared, &s.runtime(&b).await.unwrap()));
    let mut room = shared.lock().await;
    room.spawn(&a, "brz").unwrap();
    room.spawn(&b, "frs").unwrap();
    drop(room);
    (shared, rx, dx)
}

async fn join_late_court_observer(s: &Server, shared: &crate::server::Runtime, world: usize) -> CourtFrames {
    let (id, _, _) = client(s, "Court late observer").await;
    let (compact, receiver) = watch::channel(None);
    {
        let mut clients = s.connections.lock().await;
        let guest = clients.get_mut(&id).unwrap();
        guest.frame = compact.into();
        guest.frame.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    }
    s.handle(&id, json!({"action":"world_join", "world_id":world})).await.unwrap();
    assert!(Arc::ptr_eq(shared, &s.runtime(&id).await.unwrap()));
    assert!(receiver.borrow().is_none());
    receiver
}

async fn check_halfway_restart(saved: SocialData, original: &crate::weather::episode::Ledger) {
    use crate::physics::storm_debris::Stage;
    let ledger = saved.regional_storm.as_ref().unwrap();
    assert_eq!(ledger.debris.len(), 1);
    let mut remaining = ledger.debris[0].clone();
    assert_eq!(remaining.pose.id, "logan-court-mail-2");
    assert_eq!(remaining.pose.stage, Stage::Claimed);
    assert!(remaining.pose.cargo_id.is_some());

    let s = server(2, 8);
    *s.data.lock().await = saved;
    let (shared, rx, dx) = join_court_observers(&s, original.world_id).await;
    let mut room = shared.lock().await;
    assert_eq!(room.physics.map_revision(), Some(original.map_revision.as_str()));
    assert_eq!(room.game.storm_clock.as_ref().unwrap().epoch, original.epoch);
    let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let mounts: Vec<_> = original.debris.iter().map(|r| {
        let index = layout.objects.iter().position(|o| o.id == r.pose.id).unwrap();
        let handle = room.physics.bodies.iter().find(|(_, body)|
            body.is_fixed() && body.user_data == (index + 1) as u128).unwrap().0;
        (handle, r.pose.id == remaining.pose.id)
    }).collect();
    assert_eq!(mounts.len(), 6);
    assert_eq!(mounts.iter().filter(|(_, pending)| *pending).count(), 1);

    // Publish before stepping. The first maintenance sample establishes
    // continuity, then 180 consecutive intervals must pass before restoration.
    let mut comparisons = 0;
    let mut deltas = 0;
    let mut restored_at = None;
    let mut late: Option<CourtFrames> = None;
    let mut late_frames = 0;
    let mut late_deltas = 0;
    let mut late_base = None;
    let mut bases = 0;
    for tick in 0..=182 {
        if tick == 0 {
            let WorldRuntime { game, physics, .. } = &mut *room;
            game.publish_physics_frame(physics);
        } else {
            room.tick(0.);
        }
        let yard = room.physics.yard.as_ref().unwrap();
        if yard.records.is_empty() { restored_at.get_or_insert(tick); }
        if tick <= 180 {
            remaining.pose.stage = if tick <= 1 { Stage::Resting } else { Stage::Claimed };
            assert_eq!(yard.records.as_slice(), std::slice::from_ref(&remaining), "tick {tick}");
        } else {
            assert!(yard.records.is_empty());
        }
        for &(handle, pending) in &mounts {
            let body = &room.physics.bodies[handle];
            assert!(body.is_enabled() && !body.colliders().is_empty());
            assert!(body.colliders().iter().all(|h|
                room.physics.colliders[*h].is_enabled() == (!pending || tick >= 181)));
        }
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR == 0 {
            if check_court_recovery_frame(&room, &rx, &dx, original) { deltas += 1; }
            comparisons += 1;
            if let Some(receiver) = &late {
                let incoming = receiver.borrow().clone().unwrap();
                let base = incoming.keyframe.as_ref().unwrap();
                // A new connection has no cached baseline. Validate each
                // supplied keyframe before applying any dependent delta.
                if late_base != Some(base.id) {
                    let key: Value = serde_json::from_str(&base.packet).unwrap();
                    assert_eq!(key["type"], "snapshot_compact");
                    assert_eq!(key["base_id"], base.id);
                    assert_eq!(key["world_id"], original.world_id);
                    if late_frames == 0 {
                        assert_eq!(tick, 92);
                        let pieces = key["data"][6]["storm_debris"]["pieces"].as_array().unwrap();
                        assert_eq!(pieces.len(), 1);
                        assert_eq!(pieces[0]["id"], remaining.pose.id);
                        assert_eq!(pieces[0]["cargo_id"], json!(remaining.pose.cargo_id));
                        assert_eq!(pieces[0]["stage"], "claimed");
                    }
                    late_base = Some(base.id);
                    bases += 1;
                }
                if check_court_recovery_frame(&room, &rx, receiver, original) { late_deltas += 1; }
                late_frames += 1;
            }
        }
        if matches!(tick, 0 | 91 | 181) {
            // Persist the reset, the point where reusing 90 ticks would
            // prematurely finish repair, and the actual completion.
            assert!(yard.dirty);
            let live = yard.records.clone();
            drop(room);
            s.maintain_storms().await;
            let disk = SocialData::load(&s.path).unwrap().regional_storm.unwrap();
            assert_eq!(disk.world_id, original.world_id);
            assert_eq!(disk.map_revision, original.map_revision);
            assert_eq!(disk.epoch, original.epoch);
            assert_eq!(disk.debris, live);
            if tick == 91 {
                // Join after 90 clear intervals without spawning another
                // vehicle or publishing an artificial catch-up frame.
                late = Some(join_late_court_observer(&s, &shared, original.world_id).await);
            }
            room = shared.lock().await;
            assert_eq!(room.game.tick, tick);
            assert_eq!(room.game.storm_clock.as_ref().unwrap().epoch, original.epoch);
            assert_eq!(room.physics.yard.as_ref().unwrap().records, live);
            assert!(!room.physics.yard.as_ref().unwrap().dirty);
        }
    }
    assert_eq!(restored_at, Some(181));
    assert_eq!(comparisons, 92);
    assert_eq!(late_frames, 46);
    assert!(late_deltas > 0 && bases >= 2);
    assert!(deltas > 0);
    drop(room);
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_HALFWAY prior_ticks=90 fresh_ticks={} retained_mounts={} comparisons={comparisons} deltas={deltas} pending=0",
            restored_at.unwrap() - 1, mounts.len() - 1).unwrap();
        writeln!(std::io::stdout().lock(),
            "LOGAN_LATE clear_at_join=90 first_tick=92 frames={late_frames} deltas={late_deltas} bases={bases} restored_at={}",
            restored_at.unwrap()).unwrap();
    }
    cleanup(s).await;
}

async fn check_court_cycle_restart(saved: SocialData, fixtures: &[String], old_mail: &[String]) {
    let ledger = saved.regional_storm.as_ref().unwrap();
    let carried = ledger.debris.first().cloned();
    assert!(ledger.debris.len() <= 1);
    let world = ledger.world_id;
    let revision = ledger.map_revision.clone();
    let epoch = ledger.epoch.clone();
    let s = server(2, 8);
    *s.data.lock().await = saved;
    let (shared, rx, dx) = join_court_observers(&s, world).await;
    let mut room = shared.lock().await;
    assert_eq!(room.physics.map_revision(), Some(revision.as_str()));
    assert_eq!(room.game.storm_clock.as_ref().unwrap().epoch, epoch);
    let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let mounts: Vec<_> = fixtures.iter().map(|id| {
        let i = layout.objects.iter().position(|o| &o.id == id).unwrap();
        room.physics.bodies.iter().find(|(_, body)|
            body.is_fixed() && body.user_data == (i + 1) as u128).unwrap().0
    }).collect();
    assert_eq!(mounts.len() + usize::from(carried.is_some()), 6);

    // Inspect the first view before any repair time accrues. With no
    // outstanding work also check the next compact keyframe.
    let mut comparisons = 0;
    let mut deltas = 0;
    let steps = if carried.is_some() { 0 } else { 64 };
    for tick in 0..=steps {
        if tick == 0 {
            let WorldRuntime { game, physics, .. } = &mut *room;
            game.publish_physics_frame(physics);
        } else {
            room.tick(0.);
        }
        let yard = room.physics.yard.as_ref().unwrap();
        assert_eq!(yard.records.as_slice(), carried.as_slice());
        assert!(!yard.dirty);
        for &handle in &mounts {
            let body = &room.physics.bodies[handle];
            assert!(body.is_enabled() && !body.colliders().is_empty());
            assert!(body.colliders().iter().all(|h| room.physics.colliders[*h].is_enabled()));
        }
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, room.game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
        if wire["type"] == "snapshot_delta" { deltas += 1; }
        assert_eq!(wire["world_id"], world);
        assert_eq!(data[1], frame["data"]["simulation_time_s"]);
        assert_eq!(data[5], frame["data"]["asset_health"]);
        assert_eq!(frame["data"].get("storm_debris"), data[6].get("storm_debris"));
        if let Some(old) = &carried {
            let pieces = data[6]["storm_debris"]["pieces"].as_array().unwrap();
            assert_eq!(pieces.len(), 1);
            assert_eq!(pieces[0]["id"], old.pose.id);
            assert_eq!(pieces[0]["cargo_id"], json!(old.pose.cargo_id));
            assert_eq!(pieces[0]["stage"], "resting");
        } else {
            assert!(data[6].get("storm_debris").is_none());
        }
        for id in fixtures { assert!(data[5].get(id.as_str()).is_none()); }
        comparisons += 1;
    }
    assert_eq!(comparisons, if carried.is_some() { 1 } else { 33 });
    assert!(carried.is_some() || deltas > 0);
    if carried.is_none() && std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_FINAL_RETRY retained=1 pending=0 mounts={} comparisons={comparisons} deltas={deltas}",
            mounts.len()).unwrap();
    }
    // Jump over the idle interval without granting unattended repair time.
    let skip = 1847. - room.game.simulation_seconds();
    assert!(skip > 0.);
    room.game.storm_clock.as_mut().unwrap().offset_s += skip;
    let next = room.game.storm_event(&room.physics).unwrap();
    assert_eq!(next.world_id, world);
    assert_eq!(next.map_revision, revision);
    assert_eq!(next.kind, "hurricane");
    drop(room);
    s.data.lock().await.regional_storm.as_mut().unwrap().started_ms -=
        ((skip + 14.5) * 1000.).round() as u64;
    check_next_court_hurricane(&s, &shared, &rx, &dx, &next, old_mail, carried.as_ref()).await;
    let landed = shared.lock().await.physics.yard.as_ref().unwrap().records.clone();
    // Advance the test journal for the remaining time after the eye save.
    s.data.lock().await.regional_storm.as_mut().unwrap().started_ms -= 27_500;
    s.maintain_storms().await;
    let saved = SocialData::load(&s.path).unwrap().regional_storm.unwrap();
    assert_eq!(saved.world_id, world);
    assert_eq!(saved.map_revision, revision);
    assert_eq!(saved.epoch, epoch);
    assert_eq!(saved.debris, landed);
    assert!(saved.careers.is_empty() && saved.results.is_empty());
    if let Some(old) = carried {
        check_mixed_court_recovery(&s, &shared, &rx, &dx, &next, &saved, &old).await;
    }
    cleanup(s).await;
}

async fn check_mixed_court_recovery(
    server: &Server,
    shared: &crate::server::Runtime,
    rx: &CourtFrames,
    dx: &CourtFrames,
    event: &crate::weather::episode::Event,
    ledger: &crate::weather::episode::Ledger,
    old: &crate::physics::storm_debris::Record,
) {
    use crate::physics::storm_debris::Stage;

    // Read the deadlines actually persisted by the two hurricanes. Only
    // the earlier mailbox is overdue when the second all-clear expires.
    let mut room = shared.lock().await;
    let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let mut timers: Vec<_> = ledger.debris.iter().map(|r| {
        let deadline = json!(r)["repair_after"].as_f64().unwrap();
        assert_eq!(deadline < event.ends_at, r.pose.id == old.pose.id);
        let index = layout.objects.iter().position(|o| o.id == r.pose.id).unwrap();
        let source = room.physics.bodies.iter().find(|(_, body)|
            body.is_fixed() && body.user_data == (index + 1) as u128).unwrap().0;
        (r, source, deadline, 0usize)
    }).collect();
    assert_eq!(timers.len(), 12);
    let newer: Vec<_> = ledger.debris.iter().filter(|r| r.pose.id != old.pose.id).cloned().collect();
    assert_eq!(newer.len(), 11);
    assert_eq!(newer.iter().filter_map(|r| r.pose.cargo_id.as_ref())
        .collect::<std::collections::BTreeSet<_>>().len(), 2);
    let first_due = timers.iter().map(|t| t.2).filter(|&d| d > event.ends_at)
        .reduce(f64::min).unwrap();
    let mut comparisons = 0;
    let mut deltas = 0;
    let mut all_clear = 0;
    let mut restored = Vec::new();
    let mut last_save = room.game.simulation_seconds();

    for phase in 0..2 {
        if phase == 1 {
            // Skip only the quiet wait, before any newer deadline. Sample
            // both sides of every deadline at the normal 60 Hz cadence.
            let skip = first_due - 0.245 - room.game.simulation_seconds();
            assert!(skip > 0.);
            room.game.storm_clock.as_mut().unwrap().offset_s += skip;
        }
        let mut finished = false;
        for _ in 0..1800 {
            let now = room.game.simulation_seconds();
            if now < event.ends_at {
                let active = room.game.storm_event(&room.physics).unwrap();
                assert_eq!(active.event_id, event.event_id);
                if active.phase == "all_clear" { all_clear += 1; }
            }
            room.tick(0.);
            let records = &room.physics.yard.as_ref().unwrap().records;
            for (original, handle, deadline, ticks) in &mut timers {
                if now >= event.ends_at && now >= *deadline && *ticks < 180 {
                    *ticks += 1;
                    if *ticks == 180 { restored.push(original.pose.id.clone()); }
                }
                let body = &room.physics.bodies[*handle];
                assert!(body.is_enabled() && !body.colliders().is_empty());
                assert!(body.colliders().iter().all(|h|
                    room.physics.colliders[*h].is_enabled() == (*ticks == 180)));
                let record = records.iter().find(|r| r.pose.id == original.pose.id);
                if *ticks == 180 {
                    assert!(record.is_none());
                } else {
                    let mut expected = (**original).clone();
                    if *ticks > 0 { expected.pose.stage = Stage::Claimed; }
                    assert_eq!(record, Some(&expected), "unexpected repair at {now}");
                }
            }
            assert_eq!(records.len() + restored.len(), 12);
            if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
            if check_court_recovery_frame(&room, rx, dx, ledger) { deltas += 1; }
            comparisons += 1;
            if (phase == 0 && restored.len() == 1) || records.is_empty() {
                finished = true;
                break;
            }
        }
        assert!(finished);
        assert_eq!(restored[0], old.pose.id);
        let now = room.game.simulation_seconds();
        drop(room);
        server.data.lock().await.regional_storm.as_mut().unwrap().started_ms -=
            ((now - last_save) * 1000.).round() as u64;
        last_save = now;
        server.maintain_storms().await;
        let disk = SocialData::load(&server.path).unwrap().regional_storm.unwrap();
        assert_eq!(disk.world_id, ledger.world_id);
        assert_eq!(disk.map_revision, ledger.map_revision);
        assert_eq!(disk.epoch, ledger.epoch);
        if phase == 0 { assert_eq!(disk.debris, newer); }
        else { assert!(disk.debris.is_empty()); }
        room = shared.lock().await;
        assert!(!room.physics.yard.as_ref().unwrap().dirty);
    }
    assert!(all_clear > 0 && deltas > 0);
    assert_eq!(restored.len(), 12);
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_MIXED all_clear_ticks={all_clear} fresh_ticks=180 deferred={} mail=2 restored={} pending=0 comparisons={comparisons} deltas={deltas}",
            newer.len(), restored.len()).unwrap();
    }
}

// Compare a cold start one second into downtime with the uninterrupted replay.
// Use the persisted epoch and the real admission path, including the first frame.
async fn check_eye_restart(
    saved: SocialData,
    eye: &crate::weather::episode::Event,
    released: &std::collections::BTreeMap<String, f64>,
    fresh_mail: &std::collections::BTreeSet<String>,
) {
    use crate::physics::storm_debris::Stage;
    use std::collections::BTreeSet;

    let ledger = saved.regional_storm.as_ref().unwrap().clone();
    let s = server(2, 8);
    *s.data.lock().await = saved;
    let (shared, rx, dx) = crate::server::storms::ADMISSION_MS
        .scope(ledger.started_ms + 1_862_500, join_court_observers(&s, ledger.world_id)).await;
    let mut room = shared.lock().await;
    assert_eq!(room.game.simulation_seconds(), 1862.5);
    assert_eq!(room.game.storm_clock.as_ref().unwrap().epoch, ledger.epoch);
    assert_eq!(json!(room.game.storm_event(&room.physics).unwrap()), json!(eye));
    let mut launched = BTreeSet::new();
    let mut landed = BTreeSet::new();
    let mut mail = BTreeSet::new();
    let mut frames = 0;
    let mut deltas = 0;
    // Publish before the first physics step, then continue to 1889 s.
    for step in 0..=1590 {
        let now = room.game.simulation_seconds();
        if step == 0 {
            let WorldRuntime { game, physics, .. } = &mut *room;
            game.publish_physics_frame(physics);
        } else {
            room.tick(0.);
        }
        let records = &room.physics.yard.as_ref().unwrap().records;
        for old in &ledger.debris {
            assert!(records.contains(old), "replayed or displaced {}", old.pose.id);
        }
        let mut ids = BTreeSet::new();
        for r in records {
            let id = &r.pose.id;
            assert!(ids.insert(id));
            if ledger.debris.contains(r) { continue; }
            assert!(id.starts_with("logan-court-mail-") || id.starts_with("logan-court-rail-"));
            if launched.insert(id.clone()) {
                assert_eq!(r.pose.stage, Stage::Airborne);
                assert!((now - released[id]).abs() < 1e-6, "release shifted for {id}");
            }
            match r.pose.stage {
                Stage::Airborne => assert!(!landed.contains(id), "relaunched {id}"),
                Stage::Resting => { landed.insert(id.clone()); }
                Stage::Claimed => panic!("repair before all-clear"),
            }
            if id.starts_with("logan-court-mail-") {
                let cargo = r.pose.cargo_id.as_ref().unwrap();
                assert_eq!(cargo, &format!("{}/{id}/mail", eye.event_id));
                mail.insert(cargo.clone());
            } else {
                assert!(r.pose.cargo_id.is_none());
            }
        }
        assert_eq!(records.len(), ledger.debris.len() + launched.len());
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
        if check_court_recovery_frame(&room, &rx, &dx, &ledger) { deltas += 1; }
        let full: Value = serde_json::from_str(&rx.borrow().as_ref().unwrap().snapshot).unwrap();
        assert_eq!(full["data"]["storm_event"]["event_id"], eye.event_id);
        if step == 0 {
            assert_eq!(full["data"]["storm_event"]["phase"], "eye");
            assert!(launched.is_empty());
        }
        frames += 1;
    }
    assert_eq!(frames, 796);
    assert!(deltas > 0);
    assert_eq!(landed, launched);
    assert_eq!(launched.len() + ledger.debris.len(), 12);
    assert_eq!(&mail, fresh_mail);
    let final_records = room.physics.yard.as_ref().unwrap().records.clone();
    drop(room);
    s.maintain_storms().await;
    let disk = SocialData::load(&s.path).unwrap().regional_storm.unwrap();
    assert_eq!(disk.epoch, ledger.epoch);
    assert_eq!(disk.debris, final_records);
    assert!(disk.careers.is_empty() && disk.results.is_empty());
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_EYE_RESTART saved={} released={} fresh_mail={} frames={frames} deltas={deltas} final={}",
            ledger.debris.len(), launched.len(), mail.len(), disk.debris.len()).unwrap();
    }
    cleanup(s).await;
}

async fn check_next_court_hurricane(
    server: &Server,
    shared: &crate::server::Runtime,
    rx: &CourtFrames,
    dx: &CourtFrames,
    event: &crate::weather::episode::Event,
    old_mail: &[String],
    carried: Option<&crate::physics::storm_debris::Record>,
) {
    use crate::physics::storm_debris::Stage;
    use std::collections::{BTreeMap, BTreeSet};

    let mut room = shared.lock().await;
    assert_eq!(old_mail.len(), 3);
    let retained = usize::from(carried.is_some());
    let source = carried.map(|old| {
        assert_eq!(old.pose.stage, Stage::Resting);
        assert!(old_mail.contains(old.pose.cargo_id.as_ref().unwrap()));
        let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
        let i = layout.objects.iter().position(|o| o.id == old.pose.id).unwrap();
        room.physics.bodies.iter().find(|(_, body)|
            body.is_fixed() && body.user_data == (i + 1) as u128).unwrap().0
    });
    let mut released = BTreeMap::new();
    let mut settled = BTreeSet::new();
    let mut new_mail = BTreeSet::new();
    let mut comparisons = 0;
    let mut deltas = 0;
    // Replay 1847–1889 s without skipping the eye or either moving wall.
    let mut late = None;
    let mut checkpoint = None;
    let mut eye_landings: Vec<crate::physics::storm_debris::Record> = Vec::new();
    let mut late_frames = 0;
    let mut late_deltas = 0;
    for step in 0..2520 {
        let now = room.game.simulation_seconds();
        if step == 870 {
            // The road and the inland bays see the eye at different times.
            // At 1861.5 s verify both before admitting a third observer.
            assert!((now - 1861.5).abs() < 0.01);
            assert_eq!(room.game.storm_event(&room.physics).unwrap().phase, "eye");
            let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
            for bay in 1..=3 {
                let id = format!("logan-court-mail-{bay}");
                let [x, _, z] = layout.objects.iter().find(|o| o.id == id).unwrap().position;
                assert_eq!(crate::weather::at(now, x, z).rain, 0.);
                assert!((crate::weather::wind(now, x, z).norm() - 0.8).abs() < 0.001);
            }
            let records = &room.physics.yard.as_ref().unwrap().records;
            assert_eq!(records.len(), 6 + retained);
            assert!(new_mail.is_empty());
            eye_landings = records.iter().filter(|r| r.pose.cargo_id.is_none()).cloned().collect();
            assert_eq!(eye_landings.len(), 6);
            assert!(eye_landings.iter().all(|r| r.pose.stage == Stage::Resting));
            let eye = room.game.storm_event(&room.physics).unwrap();
            let expected = records.clone();
            let tick = room.game.tick;
            drop(room);

            // Fail the eye checkpoint itself. The previously durable journal
            // must survive in memory and on disk, while the live yard remains
            // dirty so the same six landings can be retried before restart.
            let previous = SocialData::load(&server.path).unwrap();
            let durable = previous.regional_storm.as_ref().unwrap();
            let prior = durable.debris.clone();
            let epoch = durable.epoch.clone();
            let tmp = server.path.with_extension("tmp");
            std::fs::create_dir(&tmp).unwrap();
            assert!(server.save_storm_results(shared).await.is_err());
            std::fs::remove_dir(tmp).unwrap();
            let failed = SocialData::load(&server.path).unwrap();
            let failed = failed.regional_storm.as_ref().unwrap();
            assert_eq!(failed.epoch, epoch);
            assert_eq!(failed.debris, prior);
            assert_eq!(server.data.lock().await.regional_storm.as_ref().unwrap().debris, prior);
            assert!(shared.lock().await.physics.yard.as_ref().unwrap().dirty);

            server.save_storm_results(shared).await.unwrap();
            let saved = SocialData::load(&server.path).unwrap();
            assert_eq!(saved.regional_storm.as_ref().unwrap().debris, expected);
            assert!(!shared.lock().await.physics.yard.as_ref().unwrap().dirty);
            if std::env::var_os("CI").is_some() {
                use std::io::Write;
                writeln!(std::io::stdout().lock(),
                    "LOGAN_EYE_SAVE_RETRY prior={} attempted={} retry={} dirty_after=0",
                    prior.len(), expected.len(), saved.regional_storm.as_ref().unwrap().debris.len()).unwrap();
            }
            checkpoint = Some((saved, eye));
            late = Some(join_late_court_observer(server, shared, event.world_id).await);
            room = shared.lock().await;
            assert_eq!(room.game.tick, tick);
            assert_eq!(room.game.simulation_seconds(), now);
        }
        room.tick(0.);
        let records = &room.physics.yard.as_ref().unwrap().records;
        if let Some(handle) = source {
            let mount = &room.physics.bodies[handle];
            assert!(!mount.colliders().is_empty());
            assert!(mount.colliders().iter().all(|h| !room.physics.colliders[*h].is_enabled()));
        }
        for landing in &eye_landings {
            assert!(records.contains(landing), "first-wall landing changed: {}", landing.pose.id);
        }
        let mut seen = BTreeSet::new();
        for r in records {
            let id = &r.pose.id;
            assert!(seen.insert(id), "duplicate {id}");
            if let Some(old) = carried.filter(|old| &old.pose.id == id) {
                assert_eq!(r, old, "carried mailbox changed during the next hurricane");
                continue;
            }
            if !released.contains_key(id) {
                assert_eq!(r.pose.stage, Stage::Airborne);
                released.insert(id.clone(), now);
            }
            match r.pose.stage {
                Stage::Airborne => assert!(!settled.contains(id), "relaunched {id}"),
                Stage::Resting => { settled.insert(id.clone()); }
                Stage::Claimed => panic!("repair during hurricane"),
            }
            if id.starts_with("logan-court-mail-") {
                let cargo = r.pose.cargo_id.as_ref().unwrap();
                assert_eq!(cargo, &format!("{}/{id}/mail", event.event_id));
                assert!(!old_mail.contains(cargo));
                new_mail.insert(cargo.clone());
            } else {
                assert!(r.pose.cargo_id.is_none());
            }
        }
        assert_eq!(seen.len(), released.len() + retained, "lost a release before all-clear");
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, room.game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
        if wire["type"] == "snapshot_delta" { deltas += 1; }
        let view = &frame["data"];
        assert_eq!(data[1], view["simulation_time_s"]);
        assert_eq!(data[5], view["asset_health"]);
        assert_eq!(data[6]["storm_event"], view["storm_event"]);
        assert_eq!(view["storm_event"]["event_id"], event.event_id);
        assert_eq!(data[6].get("storm_debris"), view.get("storm_debris"));
        if let Some(receiver) = &late {
            let update = receiver.borrow().clone().unwrap();
            assert_eq!(update.tick, full.tick);
            let packet: Value = serde_json::from_str(&update.snapshot).unwrap();
            assert_eq!(packet["world_id"], event.world_id);
            let decoded = decode_court_frame(&packet, update.keyframe.as_ref().unwrap());
            assert_eq!(decoded[1], view["simulation_time_s"]);
            assert_eq!(decoded[5], view["asset_health"]);
            assert_eq!(decoded[6]["storm_event"], view["storm_event"]);
            assert_eq!(decoded[6]["storm_debris"], view["storm_debris"]);
            if late_frames == 0 {
                assert_eq!(decoded[6]["storm_event"]["phase"], "eye");
                assert_eq!(records.len(), 6 + retained);
                assert!(new_mail.is_empty());
            }
            late_frames += 1;
            if packet["type"] == "snapshot_delta" { late_deltas += 1; }
        }
        comparisons += 1;
        if records.is_empty() {
            assert!(view.get("storm_debris").is_none());
            continue;
        }
        let site = &view["storm_debris"];
        assert_eq!(site["world_id"], event.world_id);
        assert_eq!(site["map_revision"], event.map_revision);
        let pieces = site["pieces"].as_array().unwrap();
        assert_eq!(pieces.len(), records.len());
        for r in records {
            let id = r.pose.id.as_str();
            let p = pieces.iter().find(|p| p["id"] == id).unwrap();
            assert_eq!(p["cargo_id"], json!(r.pose.cargo_id));
            assert_eq!(p["stage"], json!(r.pose.stage));
            if carried.is_some_and(|old| old.pose.id == r.pose.id) {
                let center: [f32; 3] = serde_json::from_value(p["center"].clone()).unwrap();
                assert_eq!(center, r.pose.center, "carried mailbox moved in the live view");
            }
            assert_eq!(view["asset_health"][id].as_f64(), Some(0.));
        }
    }
    for kind in ["bin", "bag", "mail", "rail"] {
        let times: Vec<_> = (1..=3).map(|bay| format!("logan-court-{kind}-{bay}"))
            .filter(|id| !carried.is_some_and(|old| &old.pose.id == id))
            .map(|id| released[&id]).collect();
        assert!(times.windows(2).all(|pair| pair[0] < pair[1]));
        let window = if matches!(kind, "bin" | "bag") { 1847.1..1851. } else { 1876.1..1880. };
        assert!(times.iter().all(|t| window.contains(t)), "{kind} {times:?}");
    }
    assert_eq!((released.len(), settled.len(), new_mail.len()), (12 - retained, 12 - retained, 3 - retained));
    drop(room);
    let (saved, eye) = checkpoint.unwrap();
    check_eye_restart(saved, &eye, &released, &new_mail).await;
    assert_eq!(late_frames, 825);
    assert!(late_deltas > 0);
    assert_eq!(comparisons, 1260);
    assert!(deltas > 0);
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_EYE landed={} retained={retained} late_frames={late_frames} late_deltas={late_deltas} fresh_mail={}",
            eye_landings.len(), new_mail.len()).unwrap();
        writeln!(std::io::stdout().lock(),
            "LOGAN_NEXT released={} settled={} fresh_mail={} retained={retained} reused=0 comparisons={comparisons} deltas={deltas}",
            released.len(), settled.len(), new_mail.len()).unwrap();
    }
}

#[tokio::test]
async fn logan_court_connected_observers_clear_and_restore_debris_across_keyframes() {
    use crate::physics::storm_debris::{Pose, Stage};
    use std::collections::{BTreeMap, BTreeSet};

    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (a, _, _) = client(&s, "Court resident").await;
    let (b, _, _) = client(&s, "Court visitor").await;
    let (full, rx) = watch::channel(None);
    let (compact, dx) = watch::channel(None);
    let format = {
        let mut clients = s.connections.lock().await;
        clients.get_mut(&a).unwrap().frame = full.into();
        let guest = clients.get_mut(&b).unwrap();
        guest.frame = compact.into();
        guest.frame.format.clone()
    };
    for id in [&a, &b] {
        s.handle(id, json!({"action":"world_join", "world_id":world})).await.unwrap();
    }
    let shared = s.runtime(&a).await.unwrap();
    assert!(Arc::ptr_eq(&shared, &s.runtime(&b).await.unwrap()));
    let mut room = shared.lock().await;
    room.spawn(&a, "brz").unwrap();
    room.spawn(&b, "frs").unwrap();
    room.game.storm_clock.as_mut().unwrap().offset_s = 650.;
    room.tick(0.);
    room.game.storm_clock.as_mut().unwrap().offset_s = 681.;
    for _ in 0..479 { room.tick(0.); }

    let revision = room.physics.map_revision().unwrap().to_owned();
    let landed = room.physics.yard.as_ref().unwrap().records.clone();
    let expected: BTreeMap<_, _> = landed.iter().map(|r| {
        assert_eq!(r.pose.stage, Stage::Resting);
        (r.pose.id.clone(), (r.pose.center, r.pose.cargo_id.clone()))
    }).collect();
    assert_eq!(landed.len(), 12);
    assert_eq!(expected.len(), 12);
    let mail: BTreeSet<_> = landed.iter().filter_map(|r| r.pose.cargo_id.as_ref()).collect();
    assert_eq!(mail.len(), 3);
    let counts = (room.physics.bodies.len(), room.physics.colliders.len());

    // Negotiate once with the court visible. Exercise the actual publisher
    // between solver steps: ticking the occupied room would reload its tile.
    // The first outage is shorter than a keyframe. The second crosses one.
    format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    let start = room.game.tick;
    let mut bases = Vec::new();
    let mut deltas = 0;
    let mut absent = 0;
    for elapsed in (0..=64).step_by(crate::snapshot_wire::SNAPSHOT_DIVISOR as usize) {
        match elapsed {
            2 | 58 => room.physics.unload_block(0, 0),
            4 | 64 => room.physics.load_block(0, 0).unwrap(),
            _ => {}
        }
        let visible = !matches!(elapsed, 2 | 58 | 60 | 62);
        let WorldRuntime { game, physics, .. } = &mut *room;
        game.tick = start + elapsed;
        game.publish_physics_frame(physics);
        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let base = compact.keyframe.as_ref().unwrap();
        if wire["type"] == "snapshot_delta" {
            assert_eq!(bases.last(), Some(&base.id));
            deltas += 1;
        } else {
            assert!(matches!(elapsed, 0 | 60));
            assert!(!bases.contains(&base.id));
            bases.push(base.id);
        }
        let data = decode_court_frame(&wire, base);
        let view = &frame["data"];
        assert_eq!(wire["world_id"], world);
        assert_eq!(data[0], game.tick);
        assert_eq!(data[1], view["simulation_time_s"]);
        assert_eq!(data[5], view["asset_health"]);
        assert_eq!(data[6].get("storm_debris"), view.get("storm_debris"));
        assert_eq!(physics.yard.as_ref().unwrap().records, landed);
        for id in expected.keys() {
            assert_eq!(view["asset_health"][id.as_str()].as_f64(), Some(0.));
        }
        if !visible {
            assert!(data[6].get("storm_debris").is_none());
            absent += 1;
            continue;
        }
        assert_eq!((physics.bodies.len(), physics.colliders.len()), counts);
        let site = &view["storm_debris"];
        assert_eq!(site["world_id"], world);
        assert_eq!(site["map_revision"], revision);
        let pieces: Vec<Pose> = serde_json::from_value(site["pieces"].clone()).unwrap();
        assert_eq!(pieces.len(), expected.len());
        let observed: BTreeMap<_, _> = pieces.into_iter().map(|p| {
            assert_eq!(p.stage, Stage::Resting);
            (p.id, (p.center, p.cargo_id))
        }).collect();
        assert_eq!(observed, expected);
    }
    assert_eq!((bases.len(), deltas, absent), (2, 31, 4));
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_STREAM keyframes={} deltas={deltas} absent={absent} pieces={} mail={} colliders={}",
            bases.len(), expected.len(), mail.len(), counts.1).unwrap();
    }
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
async fn logan_court_occupied_mailbox_skips_the_passing_wall_without_a_late_launch() {
    check_court_mailbox_clearance(false).await;
}

#[tokio::test]
async fn logan_court_mailbox_releases_once_when_the_pedestrian_leaves_during_the_wall() {
    check_court_mailbox_clearance(true).await;
}

async fn check_court_mailbox_clearance(leave_during_wall: bool) {
    use crate::physics::storm_debris::{Pose, Stage};
    use std::collections::BTreeSet;

    const MAIL: &str = "logan-court-mail-2";
    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (a, _, _) = client(&s, "Court resident").await;
    let (b, _, _) = client(&s, "Court visitor").await;
    let (full, rx) = watch::channel(None);
    let (compact, dx) = watch::channel(None);
    let format = {
        let mut clients = s.connections.lock().await;
        clients.get_mut(&a).unwrap().frame = full.into();
        let guest = clients.get_mut(&b).unwrap();
        guest.frame = compact.into();
        guest.frame.format.clone()
    };
    for id in [&a, &b] {
        s.handle(id, json!({"action":"world_join", "world_id":world})).await.unwrap();
    }
    let shared = s.runtime(&a).await.unwrap();
    assert!(Arc::ptr_eq(&shared, &s.runtime(&b).await.unwrap()));
    let mut room = shared.lock().await;
    room.spawn(&a, "brz").unwrap();
    room.spawn(&b, "frs").unwrap();
    format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    room.enable_hub();
    room.game.storm_clock.as_mut().unwrap().offset_s = 676.;
    let event = room.game.storm_event(&room.physics).unwrap();
    let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let index = layout.objects.iter().position(|o| o.id == MAIL).unwrap();
    let [x, y, z] = layout.objects[index].position;
    let source = room.physics.bodies.iter().find(|(_, body)|
        body.is_fixed() && body.user_data == (index + 1) as u128).unwrap().0;
    let mut expected = BTreeSet::from([
        "logan-court-mail-1", "logan-court-mail-3",
        "logan-court-rail-1", "logan-court-rail-2", "logan-court-rail-3",
    ]);
    if leave_during_wall { expected.insert(MAIL); }
    let mail_count = if leave_during_wall { 3 } else { 2 };
    let cargo_id = format!("{}/{MAIL}/mail", event.event_id);
    let mut released_at = None;
    let mut settled_at = None;
    let mut flying = BTreeSet::new();
    let mut landed = BTreeSet::new();
    let mut comparisons = 0;
    let mut exposed = 0;
    let mut deltas = 0;

    // Same passage, two departures. At 680 s wind can still release the
    // mailbox. At 685 s the event is active but the local wall has passed.
    let occupied_ticks = if leave_during_wall { 240 } else { 540 };
    for tick in 1..=720 {
        let now = room.game.simulation_seconds();
        let occupied = tick <= occupied_ticks;
        let released = leave_during_wall && !occupied;
        let wall = crate::weather::approaching_eyewall(now, x, z);
        let strong = wall == Some(false) && crate::weather::wind(now, x, z).norm() >= 16.;
        if occupied && strong { exposed += 1; }
        if tick == occupied_ticks + 1 { assert_eq!(strong, leave_during_wall); }
        if !occupied && !leave_during_wall { assert_eq!(wall, None); }
        room.place_test_walker(&b, if occupied { [x + 1., y, z] } else { [x, y, z + 5.] }, true);
        room.tick(0.);

        let mount = &room.physics.bodies[source];
        assert!(mount.is_enabled() && !mount.colliders().is_empty());
        assert!(mount.colliders().iter().all(|h|
            room.physics.colliders[*h].is_enabled() == !released));
        let records = &room.physics.yard.as_ref().unwrap().records;
        let mut mailbox = records.iter().filter(|r| r.pose.id == MAIL);
        if released {
            let record = mailbox.next().expect("release on the first clear tick");
            assert_eq!(record.pose.cargo_id.as_ref(), Some(&cargo_id));
            match record.pose.stage {
                Stage::Airborne => {
                    assert!(settled_at.is_none(), "mailbox relaunched after landing");
                    released_at.get_or_insert(tick);
                }
                Stage::Resting => {
                    assert!(released_at.is_some());
                    settled_at.get_or_insert(tick);
                }
                Stage::Claimed => panic!("premature mailbox repair"),
            }
        }
        assert!(mailbox.next().is_none(), "unexpected mailbox record");
        if tick >= 540 { assert_eq!(records.len(), expected.len()); }
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }

        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, room.game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
        if wire["type"] == "snapshot_delta" { deltas += 1; }
        let view = &frame["data"];
        assert_eq!(data[1], view["simulation_time_s"]);
        assert_eq!(data[5], view["asset_health"]);
        assert_eq!(view["asset_health"].get(MAIL).is_some(), released);
        assert_eq!(data[6]["storm_event"], view["storm_event"]);
        assert_eq!(view["storm_event"]["event_id"], event.event_id);
        assert_eq!(data[6].get("storm_debris"), view.get("storm_debris"));
        comparisons += 1;
        let Some(site) = view.get("storm_debris") else {
            assert!(records.is_empty() && flying.is_empty());
            continue;
        };
        assert_eq!(site["world_id"], world);
        assert_eq!(site["map_revision"], event.map_revision);
        let pieces: Vec<Pose> = serde_json::from_value(site["pieces"].clone()).unwrap();
        let mut seen = BTreeSet::new();
        assert_eq!(pieces.len(), records.len());
        for p in pieces {
            let id = p.id.as_str();
            assert!(expected.contains(id) && seen.insert(p.id.clone()));
            assert_eq!(view["asset_health"][id].as_f64(), Some(0.));
            let cargo = id.starts_with("logan-court-mail-")
                .then(|| format!("{}/{id}/mail", event.event_id));
            assert_eq!(p.cargo_id, cargo);
            match p.stage {
                Stage::Airborne => {
                    assert!(!landed.contains(id), "relaunched {id}");
                    flying.insert(p.id);
                }
                Stage::Resting => { landed.insert(p.id); }
                Stage::Claimed => panic!("repair during the wall"),
            }
        }
        assert_eq!(seen.contains(MAIL), released);
        assert_eq!(seen, flying, "released pieces must remain visible");
    }
    assert_eq!(released_at, leave_during_wall.then_some(occupied_ticks + 1));
    assert_eq!(settled_at.is_some(), leave_during_wall);
    assert!(exposed > 0 && deltas > 0);
    assert_eq!(comparisons, 360);
    assert_eq!(landed, flying);
    assert_eq!(landed.iter().map(String::as_str).collect::<BTreeSet<_>>(), expected);
    let final_records = room.physics.yard.as_ref().unwrap().records.clone();
    drop(room);
    s.maintain_storms().await;
    let saved = SocialData::load(&s.path).unwrap().regional_storm.unwrap();
    assert_eq!(saved.world_id, world);
    assert_eq!(saved.map_revision, event.map_revision);
    assert_eq!(saved.debris, final_records);
    assert_eq!(saved.debris.iter().map(|r| r.pose.id.as_str()).collect::<BTreeSet<_>>(), expected);
    assert!(saved.debris.iter().all(|r| r.pose.stage == Stage::Resting));
    assert_eq!(saved.debris.iter().filter_map(|r| r.pose.cargo_id.as_ref())
        .collect::<BTreeSet<_>>().len(), mail_count);
    assert!(saved.careers.is_empty() && saved.results.is_empty());
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_OCCUPIED occupied_ticks={occupied_ticks} exposed_ticks={exposed} release={released_at:?} settled={settled_at:?} comparisons={comparisons} deltas={deltas} landed={} mail={mail_count}",
            landed.len()).unwrap();
    }
    cleanup(s).await;
}

#[tokio::test]
async fn logan_court_stale_revision_cannot_restore_damage_or_overwrite_current_mail() {
    check_court_journal(CourtJournalCase::NewRevision).await;
}

#[tokio::test]
async fn logan_court_failed_revision_save_waits_for_fresh_room_admission() {
    check_court_journal(CourtJournalCase::RetryRevision).await;
}

#[tokio::test]
async fn logan_court_clock_rollback_rejects_future_damage_and_late_same_map_saves() {
    check_court_journal(CourtJournalCase::ClockRollback).await;
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum CourtJournalCase { NewRevision, RetryRevision, ClockRollback }

async fn assert_court_write_rejected(s: &Server, stale: &crate::server::Runtime) {
    let bytes = std::fs::read(&s.path).unwrap();
    let before = json!(s.data.lock().await.regional_storm.as_ref().unwrap());
    assert!(stale.lock().await.physics.yard.as_ref().unwrap().dirty);
    s.save_storm_results(stale).await.unwrap();
    assert!(stale.lock().await.physics.yard.as_ref().unwrap().dirty);
    assert_eq!(std::fs::read(&s.path).unwrap(), bytes);
    assert_eq!(json!(s.data.lock().await.regional_storm.as_ref().unwrap()), before);
}

async fn check_court_journal(case: CourtJournalCase) {
    use crate::physics::{PhysicsWorld, SIMULATION_DT};
    use crate::world::block_colliders::BlockColliderFile;
    use std::collections::BTreeSet;

    let s = server(2, 8);
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let clock_rollback = case == CourtJournalCase::ClockRollback;
    let block_first_write = case == CourtJournalCase::RetryRevision;
    let mut old = if clock_rollback {
        WorldRuntime::new(world, "binational_practice").unwrap()
    } else {
        // Only the label differs between revisions. Keep IDs and geometry intact.
        let mut file: BlockColliderFile = serde_json::from_slice(
            include_bytes!("../../assets/blocks/binational_practice_colliders.json")).unwrap();
        file.authored_layout.as_mut().unwrap().objects.iter_mut()
            .find(|o| o.id == "logan-court-mail-1").unwrap().name.push_str(" (previous)");
        let mut game = crate::state::SharedGameState::new();
        game.room_id = world;
        WorldRuntime::from_parts(game, PhysicsWorld::from_world_document(file, true).unwrap())
    };
    // Match regional Free Drive admission before binding the outgoing room.
    old.physics.set_combat_allowed(false);
    s.bind_storm(&mut old).await;
    old.game.storm_clock.as_mut().expect("outgoing regional storm clock").offset_s = 681.;
    let event = old.game.storm_event(&old.physics).unwrap();
    old.physics.simulation_time_s = 681.;
    old.physics.drive_yard(Some(&event), &[], SIMULATION_DT);
    let stale = Arc::new(Mutex::new(old));
    if clock_rollback {
        // Model a one-hour clock correction without touching the host clock.
        s.data.lock().await.regional_storm.as_mut().unwrap().started_ms += 3_600_000;
    }
    s.save_storm_results(&stale).await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    let previous = saved.regional_storm.clone().unwrap();
    if clock_rollback { *s.data.lock().await = saved; }
    assert_eq!(previous.world_id, world);
    assert_eq!(previous.map_revision, event.map_revision);
    assert_eq!(previous.debris.len(), 6);
    let prior_mail: BTreeSet<_> = previous.debris.iter()
        .filter_map(|r| r.pose.cargo_id.clone()).collect();
    assert_eq!(prior_mail.len(), 3);
    // Unloading in flight queues one more save from the retired runtime.
    {
        let mut old = stale.lock().await;
        old.physics.unload_block(0, 0);
        assert!(old.physics.yard.as_ref().unwrap().dirty);
    }

    let (a, _, _) = client(&s, "Court local").await;
    let (b, _, _) = client(&s, "Court guest").await;
    let (full, rx) = watch::channel(None);
    let (compact, dx) = watch::channel(None);
    {
        let mut clients = s.connections.lock().await;
        clients.get_mut(&a).unwrap().frame = full.into();
        let guest = clients.get_mut(&b).unwrap();
        guest.frame = compact.into();
        guest.frame.format.store(crate::snapshot_wire::VERSION, std::sync::atomic::Ordering::Relaxed);
    }
    let mount_handles = |physics: &PhysicsWorld| {
        let layout = physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
        previous.debris.iter().map(|r| {
            let index = layout.objects.iter().position(|o| o.id == r.pose.id).unwrap();
            physics.bodies.iter().find(|(_, body)|
                body.is_fixed() && body.user_data == (index + 1) as u128).unwrap().0
        }).collect::<Vec<_>>()
    };
    let check_mount = |physics: &PhysicsWorld, handle: rapier3d::prelude::RigidBodyHandle| {
        let body = &physics.bodies[handle];
        assert!(body.is_enabled() && !body.colliders().is_empty());
        assert!(body.colliders().iter().all(|c| physics.colliders[*c].is_enabled()));
    };

    let enter = json!({"action":"world_join", "world_id":world});
    let failed_revision = if block_first_write {
        // Block the atomic replacement in this test server only. Once the
        // first join returns, a late observer joins with storage writable.
        let disk = std::fs::read(&s.path).unwrap();
        let journal = json!(s.data.lock().await.regional_storm.as_ref().unwrap());
        let tmp = s.path.with_extension("tmp");
        std::fs::create_dir(&tmp).unwrap();
        s.handle(&a, enter.clone()).await.unwrap();
        std::fs::remove_dir(tmp).unwrap();
        let failed = s.runtime(&a).await.unwrap();
        assert!(failed.lock().await.game.storm_clock.is_none());
        s.handle(&b, enter.clone()).await.unwrap();
        assert!(Arc::ptr_eq(&failed, &s.runtime(&b).await.unwrap()));
        let mut room = failed.lock().await;
        let revision = room.physics.map_revision().unwrap().to_owned();
        assert_ne!(revision, previous.map_revision);
        room.spawn(&a, "brz").unwrap();
        room.spawn(&b, "frs").unwrap();
        for _ in 0..crate::snapshot_wire::SNAPSHOT_DIVISOR {
            room.tick(0.);
        }
        assert!(room.game.storm_clock.is_none());
        assert!(room.game.storm_event(&room.physics).is_none());
        assert!(room.physics.yard.is_none());
        for h in mount_handles(&room.physics) { check_mount(&room.physics, h); }
        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, room.game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
        assert_eq!(wire["world_id"], world);
        assert_eq!(data[5], frame["data"]["asset_health"]);
        for key in ["storm_event", "storm_debris"] {
            assert!(frame["data"][key].is_null() && data[6][key].is_null());
        }
        for record in &previous.debris {
            assert!(data[5].get(record.pose.id.as_str()).is_none());
        }
        drop(room);
        s.maintain_storms().await;
        assert_eq!(std::fs::read(&s.path).unwrap(), disk);
        assert_eq!(json!(s.data.lock().await.regional_storm.as_ref().unwrap()), journal);

        // A retry happens on fresh admission, never midway through a drive.
        s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
        assert!(Arc::ptr_eq(&failed, &s.runtime(&b).await.unwrap()));
        s.handle(&b, json!({"action":"world_leave"})).await.unwrap();
        assert!(!s.runtimes.lock().await.contains_key(&world));
        assert_eq!(json!(SocialData::load(&s.path).unwrap().regional_storm.unwrap()), json!(previous));
        Some(revision)
    } else {
        None
    };
    for id in [&a, &b] {
        s.handle(id, enter.clone()).await.unwrap();
    }
    let shared = s.runtime(&a).await.unwrap();
    assert!(Arc::ptr_eq(&shared, &s.runtime(&b).await.unwrap()));
    let mut room = shared.lock().await;
    room.spawn(&a, "brz").unwrap();
    room.spawn(&b, "frs").unwrap();
    let revision = room.physics.map_revision().unwrap().to_owned();
    if let Some(failed) = failed_revision { assert_eq!(revision, failed); }
    let epoch = room.game.storm_clock.as_ref().unwrap().epoch.clone();
    assert_eq!(revision == previous.map_revision, clock_rollback);
    assert_ne!(epoch, previous.epoch);
    let clean = SocialData::load(&s.path).unwrap().regional_storm.unwrap();
    assert_eq!(clean.world_id, world);
    assert_eq!(clean.map_revision, revision);
    assert_eq!(clean.epoch, epoch);
    assert!(clean.debris.is_empty());
    if clock_rollback {
        assert!(clean.started_ms < previous.started_ms);
        let retired = stale.lock().await;
        assert_eq!(retired.game.room_id, clean.world_id);
        assert_eq!(retired.physics.map_revision(), Some(clean.map_revision.as_str()));
        assert_eq!(retired.game.storm_clock.as_ref().unwrap().epoch, previous.epoch);
        drop(retired);
        // Only the epoch can reject this save, even before new damage exists.
        assert_court_write_rejected(&s, &stale).await;
    }
    let mounts = mount_handles(&room.physics);
    let mut comparisons = 0;
    let mut deltas = 0;
    for tick in 0..=64 {
        if tick == 0 {
            let WorldRuntime { game, physics, .. } = &mut *room;
            game.publish_physics_frame(physics);
        } else {
            room.tick(0.);
        }
        assert!(room.physics.yard.as_ref().unwrap().records.is_empty());
        for &h in &mounts { check_mount(&room.physics, h); }
        if room.game.tick % crate::snapshot_wire::SNAPSHOT_DIVISOR != 0 { continue; }
        let full = rx.borrow().clone().unwrap();
        let compact = dx.borrow().clone().unwrap();
        assert_eq!(full.tick, room.game.tick);
        assert_eq!(compact.tick, full.tick);
        let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
        let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
        let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
        if wire["type"] == "snapshot_delta" { deltas += 1; }
        assert_eq!(wire["world_id"], world);
        assert_eq!(data[1], frame["data"]["simulation_time_s"]);
        assert!(frame["data"].get("storm_debris").is_none());
        assert!(data[6].get("storm_debris").is_none());
        assert_eq!(data[5], frame["data"]["asset_health"]);
        for r in &previous.debris { assert!(data[5].get(r.pose.id.as_str()).is_none()); }
        comparisons += 1;
    }
    assert_eq!(comparisons, 33);
    assert!(deltas > 0);

    // Positive control: the same six mounts may release for the new event.
    room.game.storm_clock.as_mut().unwrap().offset_s = 680.;
    let active = room.game.storm_event(&room.physics).unwrap();
    assert_ne!(active.event_id, event.event_id);
    room.tick(0.);
    drop(room);
    s.maintain_storms().await;
    let current = SocialData::load(&s.path).unwrap().regional_storm.unwrap();
    assert_eq!(current.world_id, world);
    assert_eq!(current.map_revision, revision);
    assert_eq!(current.epoch, epoch);
    assert_eq!(current.debris.len(), 6);
    assert_eq!(current.debris.iter().map(|r| &r.pose.id).collect::<BTreeSet<_>>(),
        previous.debris.iter().map(|r| &r.pose.id).collect::<BTreeSet<_>>());
    let mail: BTreeSet<_> = current.debris.iter().filter_map(|r| r.pose.cargo_id.clone()).collect();
    assert_eq!(mail.len(), 3);
    assert!(mail.is_disjoint(&prior_mail));
    for bay in 1..=3 {
        assert!(mail.contains(&format!("{}/logan-court-mail-{bay}/mail", active.event_id)));
    }
    assert_court_write_rejected(&s, &stale).await;
    if !clock_rollback {
        // Also isolate the revision guard by matching the epoch on a different map.
        stale.lock().await.game.storm_clock.as_mut().unwrap().epoch = epoch.clone();
        assert_court_write_rejected(&s, &stale).await;
    }
    // Check the first compact publication after the late write against the
    // new disk journal, so a cached frame cannot silently return old cargo.
    let mut room = shared.lock().await;
    room.tick(0.);
    let full = rx.borrow().clone().unwrap();
    let compact = dx.borrow().clone().unwrap();
    assert_eq!(full.tick, room.game.tick);
    assert_eq!(compact.tick, full.tick);
    let frame: Value = serde_json::from_str(&full.snapshot).unwrap();
    let wire: Value = serde_json::from_str(&compact.snapshot).unwrap();
    let data = decode_court_frame(&wire, compact.keyframe.as_ref().unwrap());
    assert_eq!(data[6]["storm_event"], frame["data"]["storm_event"]);
    assert_eq!(data[6]["storm_event"]["event_id"], active.event_id);
    let site = &data[6]["storm_debris"];
    assert_eq!(site, &frame["data"]["storm_debris"]);
    let pieces = site["pieces"].as_array().unwrap();
    assert_eq!(pieces.len(), current.debris.len());
    let visible: BTreeSet<_> = pieces.iter()
        .filter_map(|p| p["cargo_id"].as_str().map(str::to_owned)).collect();
    assert_eq!(visible, mail);
    drop(room);
    if std::env::var_os("CI").is_some() {
        use std::io::Write;
        writeln!(std::io::stdout().lock(),
            "LOGAN_REVISION clock_rollback={clock_rollback} blocked_first_write={block_first_write} mounts={} rejected_mail={} comparisons={comparisons} deltas={deltas} fresh_mail={} visible_mail={} stale_writes_blocked=2",
            mounts.len(), prior_mail.len(), mail.len(), visible.len()).unwrap();
    }
    cleanup(s).await;
}
