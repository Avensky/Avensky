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
        room.game.storm_clock.as_mut().unwrap().offset_s=640.;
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
