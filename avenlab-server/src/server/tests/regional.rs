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
    crate::server::STRAND_PILOT.scope(true, check_strand_room(4, false)).await;
}

#[tokio::test]
async fn regional_strand_moving_collision_window() {
    crate::server::STRAND_PILOT.scope(true, check_strand_room(4, true)).await;
}

#[tokio::test]
#[ignore = "requires private integration v21 snapshot and source windows"]
async fn regional_strand_offroad_normal_entry() {
    use sha2::{Digest, Sha256};
    let dir = std::path::PathBuf::from(std::env::var_os("STRAND_TRIAL_DIR").unwrap());
    let bytes = std::fs::read(dir.join("snapshot.json")).unwrap();
    assert_eq!(format!("{:x}", Sha256::digest(&bytes)),
        "bca747d67abd761830e0d7cf4ed0b3487f1fda65a6615ead7abb437b77239737");
    crate::server::STRAND_TRIAL.scope(Arc::from(bytes), check_strand_room(25, false)).await;
    // The explicitly scoped legacy pilot remains isolated from the private source trial.
    crate::server::STRAND_PILOT.scope(true, check_strand_room(4, false)).await;
}

// The default derived gameplay mesh enters the actual normal shared
// room and calls its scheduler, not a test-installed collision exchange.
#[tokio::test]
#[ignore = "requires pinned private authored road pilot"]
async fn regional_strand_authored_road_normal_entry() {
    let dir=std::env::var_os("STRAND_AUTHORED_ROAD_DIR").unwrap();
    crate::server::STRAND_LIVE_DIR.scope(std::path::PathBuf::from(dir), async {
        let mut s = server(3, 8);
        s.private_staging = true;
        let entry = {
            let mut data = s.data.lock().await;
            data.ensure_regional_entry().unwrap();
            data.regional_entry().unwrap()
        };
        let (a, _, _) = client(&s, "Streamed driver A").await;
        let (b, _, _) = client(&s, "Streamed driver B").await;
        for id in [&a,&b] {
            s.handle(id,json!({"action":"world_join","world_id":entry})).await.unwrap();
            s.spawn(id,"binational_practice","brz").await.unwrap();
        }
        let shared=s.runtime(&a).await.unwrap();
        assert!(Arc::ptr_eq(&shared,&s.runtime(&b).await.unwrap()));
        let mut room=shared.lock().await;
        assert!(room.hub.is_none());
        let layout=room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
        assert_eq!(layout.objects.len(),721);
        assert_eq!(layout.objects.iter().filter(|o|o.terrain.is_some() && !o.solid).count(),511);
        for _ in 0..120 { room.tick(0.); }
        let ah=room.physics.vehicles[&a].body;
        let bh=room.physics.vehicles[&b].body;
        assert_trial_contacts(&room.physics,ah);
        assert_trial_contacts(&room.physics,bh);
        let initial=room.strand_live.as_ref().unwrap().stats().0;
        let start=*room.physics.bodies[ah].translation();
        let mut changed=false;
        let mut reached=false;
        let mut stopped=false;
        for tick in 0..1500 {
            let body=&room.physics.bodies[ah];
            let q=body.translation()-start;
            let speed=body.linvel().norm();
            reached |= q.x.hypot(q.z)>=8.;
            let car=room.physics.vehicles.get_mut(&a).unwrap();
            car.powertrain.engine_requested=true;
            car.brake=if tick<150 || reached {1.} else {0.};
            car.handbrake=0.;
            car.throttle=if tick>=150 && !reached && speed<2.5 {0.5} else {0.};
            room.tick(0.);
            let (resident,peak,failed)=room.strand_live.as_ref().unwrap().stats();
            assert!(!failed && peak<=crate::world::strand_residency::LIMIT);
            changed |= resident!=initial;
            assert_trial_contacts_silent(&room.physics,ah);
            assert_trial_contacts_silent(&room.physics,bh);
            if reached && speed<0.2 { stopped=true; break; }
        }
        assert!(changed && reached && stopped,"must cross a real resident-window seam under power and brake");
    }).await;
}

#[tokio::test]
async fn regional_strand_live_normal_entry() {
    {
        let mut s = server(3, 8);
        s.private_staging = true;
        let entry = {
            let mut data = s.data.lock().await;
            data.ensure_regional_entry().unwrap();
            data.regional_entry().unwrap()
        };
        let (a, _, _) = client(&s, "Streamed driver A").await;
        let (b, _, _) = client(&s, "Streamed driver B").await;
        for id in [&a,&b] {
            s.handle(id,json!({"action":"world_join","world_id":entry})).await.unwrap();
            s.spawn(id,"binational_practice","brz").await.unwrap();
        }
        let shared=s.runtime(&a).await.unwrap();
        assert!(Arc::ptr_eq(&shared,&s.runtime(&b).await.unwrap()));
        let mut room=shared.lock().await;
        assert!(room.hub.is_none());
        let layout=room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
        assert_eq!(layout.objects.len(),511);
        assert_eq!(layout.objects.iter().filter(|o|o.terrain.is_some() && !o.solid).count(),351);
        for _ in 0..120 { room.tick(0.); }
        let ah=room.physics.vehicles[&a].body;
        let bh=room.physics.vehicles[&b].body;
        assert_trial_contacts(&room.physics,ah);
        assert_trial_contacts(&room.physics,bh);
        let initial=room.strand_live.as_ref().unwrap().stats().0;
        let start=*room.physics.bodies[ah].translation();
        let mut changed=false;
        let mut reached=false;
        let mut stopped=false;
        for tick in 0..1500 {
            let body=&room.physics.bodies[ah];
            let q=body.translation()-start;
            let speed=body.linvel().norm();
            reached |= q.x.hypot(q.z)>=8.;
            let car=room.physics.vehicles.get_mut(&a).unwrap();
            car.powertrain.engine_requested=true;
            car.brake=if tick<150 || reached {1.} else {0.};
            car.handbrake=0.;
            car.throttle=if tick>=150 && !reached && speed<2.5 {0.5} else {0.};
            room.tick(0.);
            let (resident,peak,failed)=room.strand_live.as_ref().unwrap().stats();
            assert!(!failed && peak<=crate::world::strand_residency::LIMIT);
            changed |= resident!=initial;
            assert_trial_contacts_silent(&room.physics,ah);
            assert_trial_contacts_silent(&room.physics,bh);
            if reached && speed<0.2 { stopped=true; break; }
        }
        assert!(changed && reached && stopped,"must cross a real resident-window seam under power and brake");
    }
    // A failed private pack must refuse ordinary admission, not silently
    // replace it with an old map.
    crate::server::STRAND_LIVE_DIR.scope(std::path::PathBuf::from("/missing-private-strand"), async {
        let mut s=server(3,8);
        s.private_staging=true;
        let entry={
            let mut data=s.data.lock().await;
            data.ensure_regional_entry().unwrap();
            data.regional_entry().unwrap()
        };
        let (a,_,_)=client(&s,"Invalid pack arrival").await;
        assert!(s.handle(&a,json!({"action":"world_join","world_id":entry})).await.is_err());
        assert!(!s.runtimes.lock().await.contains_key(&entry));
    }).await;
}

async fn check_strand_room(grids: usize, moving: bool) {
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
        let mut monitor = if moving {
            exercise_moving_window(&mut room.physics);
            None
        } else if grids == 25 {
            let handles = [room.physics.vehicles[&a].body, room.physics.vehicles[&b].body];
            Some(TrialMonitor::new(&mut room.physics, &handles))
        } else {
            None
        };
        for _ in 0..120 {
            if let Some(trial) = &mut monitor {
                trial.step(&mut room.physics);
            } else {
                room.physics.step(crate::physics::SIMULATION_DT);
            }
        }
        for player in [&a,&b] {
            let vehicle = &room.physics.vehicles[player];
            if grids == 25 {
                assert_trial_contacts(&room.physics, vehicle.body);
            }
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
    if grids == 25 {
        let mut room = reopened.lock().await;
        let handle = room.physics.vehicles[&a].body;
        let mut trial = TrialMonitor::new(&mut room.physics, &[handle]);
        for _ in 0..120 {
            trial.step(&mut room.physics);
        }
        assert_trial_contacts(&room.physics, handle);
        drive_trial_briefly(&mut room.physics, &a, &mut trial);
        // Prescribed inversion checks the reset path, not a crash trajectory.
        room.physics.bodies[handle].set_rotation(
            rapier3d::prelude::Rotation::from_axis_angle(
                &rapier3d::prelude::Vector::z_axis(), std::f32::consts::PI), true);
        room.physics.recover_vehicle_for_player(&a).unwrap();
        for _ in 0..120 {
            trial.step(&mut room.physics);
        }
        assert_trial_contacts(&room.physics, handle);
    }
    {
        let data = s.data.lock().await;
        assert_eq!(data.regional_entry(),Some(entry));
        assert_eq!(data.authored.documents[&entry],legacy);
    }
    cleanup(s).await;
}

// Test-only ownership handoff before stepping. No tick or vehicle contact
// occurs with doubled ground. The four original perimeter walls stay put.
fn replace_trial_meshes(world: &mut crate::physics::PhysicsWorld)
    -> (crate::world::strand_residency::TrialExchange, u64) {
    use crate::world::strand_residency::*;
    use sha2::{Digest, Sha256};
    let dir = std::path::PathBuf::from(std::env::var_os("STRAND_TRIAL_DIR").unwrap());
    let index = std::fs::read(dir.join("index.json")).unwrap();
    let rev: Revision = Sha256::digest(&index).into();
    assert_eq!(format!("{:x}", Sha256::digest(&index)),
        "1a04ce99b69b8fb08adc40faa272e647876382ec427558370838d9f03cc5d510");
    let data: Value = serde_json::from_slice(&index).unwrap();
    let world_count = world.vehicles.len() as u128;
    assert!((1..=2).contains(&world_count));
    let mut s = scene(world);
    let old: Vec<_> = s.set.iter().filter(|(_,c)|
        c.shape().as_trimesh().is_some_and(|m| m.num_triangles()==800)
        && c.parent().is_some_and(|h| s.bodies[h].is_fixed()))
        .map(|(h,c)| (h,c.collision_groups(),c.user_data)).collect();
    assert_eq!(old.len(),25);
    let review = std::fs::read(dir.join("review.bin")).unwrap();
    let proof = LandProof::open(&index, &review, old[0].1, old[0].2).unwrap();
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
    let mut exchange = TrialExchange::new(&proof);
    for (handle,groups,tag) in old {
        let c=s.set.remove(handle,s.islands,s.bodies,true).unwrap();
        assert_eq!((c.collision_groups(),c.user_data),(groups,tag));
    }
    // Simulate ordered renderer receipts here. No socket readiness is implied.
    let views: Views = (1..=world_count).map(|id|
        (id, PeerView { visual: need.clone(), support: need.clone() })).collect();
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
    let (epoch,delta) = exchange.stage(&need,&views,&need,4,deadline).unwrap();
    assert_eq!(delta,need);
    let keys: Vec<_> = need.iter().copied().collect();
    for &id in views.keys() {
        assert!(!exchange.receipt(id,rev,epoch,&keys,true));
        assert!(exchange.receipt(id,rev,epoch,&keys,false));
    }
    assert_eq!(exchange.install(&proof,&mut s,&need,&views,&need,incoming,4),Ok(20004));
    assert!(!exchange.finish(epoch,&views));
    for &id in views.keys() {
        assert!(exchange.receipt(id,rev,epoch,&keys,true));
    }
    assert!(exchange.finish(epoch,&views));
    assert!(!exchange.finish(epoch,&views));
    assert!(need.iter().all(|k|exchange.ring().handle(*k).is_some()));
    let beyond=sweep([487265.25,3609324.75],[487294.25,3609324.75],3.).unwrap();
    assert!(!beyond.is_subset(&need));
    let rejected = need.union(&beyond).copied().collect();
    assert!(exchange.ring().land_delta(&need,&rejected,&need,4).is_err());
    assert_eq!(exchange.ring().size(),25);
    (exchange, epoch)
}

// Use the bundled measured 1 m lattice as an independent CI fixture. No
// private pack in Git, synthetic heights, sub-metre upsampling or grant of
// dry status to other tiles. The full layout stays on the renderer side.
fn exercise_moving_window(world: &mut crate::physics::PhysicsWorld) {
    use crate::world::strand_residency::*;
    use rapier3d::prelude::*;
    use sha2::{Digest, Sha256};
    use std::collections::{BTreeMap, BTreeSet};
    const EAST: f64 = 484724.6151178514;
    const NORTH: f64 = 3619815.1366035114;
    let revision: Revision = Sha256::digest(include_bytes!(
        "../../assets/terrain-tests/silver-strand-1to1-test.json"
    )).into();
    let mut heights = BTreeMap::new();
    let file = world.active_map_definition().unwrap();
    for o in &file.authored_layout.as_ref().unwrap().objects {
        let Some(g) = &o.terrain else { continue };
        assert_eq!((g.points.len(), o.yaw), (2601, 0.));
        for p in &g.points {
            let e = EAST + (o.position[0] + p[0]*o.size[0]) as f64 - 0.25;
            let n = NORTH - (o.position[2] + p[2]*o.size[2]) as f64 + 0.25;
            assert!((e-e.round()).abs()<0.002 && (n-n.round()).abs()<0.002);
            let h = o.position[1] + p[1]*o.size[1];
            let k = (e.round() as i32, n.round() as i32);
            if let Some(prev) = heights.insert(k, h) {
                assert!((h-prev).abs() < 0.00001);
            }
        }
    }
    assert_eq!(heights.len(), 10201);
    let (groups, tag) = {
        let s = scene(world);
        let old: Vec<_> = s.set.iter().filter(|(_, c)|
            c.shape().as_trimesh().is_some_and(|m| m.num_triangles()==5000)
            && c.parent().is_some_and(|h| s.bodies[h].is_fixed()))
            .map(|(h,c)| (h,c.collision_groups(),c.user_data)).collect();
        assert_eq!(old.len(), 4);
        let identity = (old[0].1, old[0].2);
        for (handle, groups, tag) in old {
            assert_eq!((groups, tag), identity);
            s.set.remove(handle, s.islands, s.bodies, true).unwrap();
        }
        identity
    };
    let build = |key: Key| {
        let (e,n) = key;
        let mut points = Vec::new();
        let mut triangles = Vec::new();
        for z in 0..=10 {
            for x in 0..=10 {
                let h = *heights.get(&(e+x,n-z))?;
                points.push(point![x as f32-5., h, z as f32-5.]);
                if x<10 && z<10 {
                    let a = (z*11+x) as u32;
                    triangles.extend([[a,a+11,a+1],[a+1,a+11,a+12]]);
                }
            }
        }
        let ground = ColliderBuilder::new(SharedShape::trimesh_with_flags(
            points, triangles, TriMeshFlags::FIX_INTERNAL_EDGES,
        )).translation(vector![(e as f64+5.25-EAST) as f32,0.,(NORTH-n as f64+5.25) as f32])
          .collision_groups(groups).user_data(tag).friction(1.2).build();
        Some(Bundle { key, revision, ground, verified:true, expects_road:false, road:None })
    };
    let mut ring = Ring::pilot_fixture(revision);
    let catalog: BTreeSet<Key> = heights.keys().copied().filter(|&(e,n)|
        e%10==0 && n%10==0 && heights.contains_key(&(e+10,n-10))).collect();
    assert_eq!(catalog.len(),81); // Only whole aligned 10 m windows fit the offset pilot.
    let sessions = BTreeSet::from([1u128,2]); // simulated transport only

    let mut visited = BTreeSet::new();
    let mut peak = 0;
    // Pin both real BRZ footprints while sweeping a third contact probe
    // east and west. A failed edge request must leave every handle intact.
    for x in (487045..=487125).chain((487045..487125).rev()) {
        let mut need = BTreeSet::new();
        assert_eq!(world.vehicles.len(), 2);
        for v in world.vehicles.values() {
            let p = world.bodies[v.body].translation();
            let at = [EAST+p.x as f64, NORTH-p.z as f64];
            let v = world.bodies[v.body].linvel();
            // Diagnostic delay/deceleration only. Retain the wider static pin.
            need.extend(stopping_windows(at,[v.x as f64,-(v.z as f64)],5.,0.3,6.).unwrap());
        }
        let pins = need.clone();
        let at = [x as f64+0.25, 3610134.75];
        need.extend(sweep(at, at, 3.).unwrap());
        let ordered: Vec<_> = need.iter().copied().collect();
        let mut s = scene(world);
        if visited.is_empty() {
            let mut lost = ring.prepare_trial(&catalog,&need,&pins,&sessions,4).unwrap();
            let epoch = lost.epoch();
            assert!(lost.acknowledge(1,revision,epoch,&ordered));
            assert_eq!(lost.commit(&mut ring,&mut s,&catalog,&need,&pins,&sessions,
                BTreeMap::new(),4),Err("stale or incomplete"));
            assert_eq!(ring.size(),0);
        }
        let mut plan = ring.prepare_trial(&catalog,&need,&pins,&sessions,4).unwrap();
        let epoch = plan.epoch();
        let incoming = plan.delta().iter().map(|&k|
            (k, build(k).expect("outside measured lattice"))).collect();
        assert!(!plan.acknowledge(1,revision,epoch-1,&ordered));
        assert!(!plan.acknowledge(3,revision,epoch,&ordered));
        for &id in &sessions {
            assert!(plan.acknowledge(id,revision,epoch,&ordered));
            assert!(!plan.acknowledge(id,revision,epoch,&ordered));
        }
        peak = peak.max(plan.commit(&mut ring,&mut s,&catalog,&need,&pins,&sessions,incoming,4).unwrap());
        visited.extend(need.iter().copied());
        assert_eq!(ring.size(), need.len());
        if x==487125 {
            let mut beyond = need.clone();
            let gap = (487130,3610140);
            assert!(build(gap).is_none());
            beyond.insert(gap);
            let handles: Vec<_> = need.iter().map(|&k| (k,ring.handle(k).unwrap())).collect();
            assert!(matches!(ring.prepare_trial(&catalog,&beyond,&pins,&sessions,4),Err("outside")));
            let epoch = ring.begin();
            assert_eq!(ring.swap(&mut s,revision,epoch,true,&beyond,BTreeMap::new(),4),Err("missing"));
            for (k,h) in handles {
                assert_eq!(ring.handle(k),Some(h));
                assert!(s.set.get(h).is_some());
            }
        }
        let ray = Ray::new(point![(at[0]-EAST) as f32,10.,(NORTH-at[1]) as f32],vector![0.,-1.,0.]);
        let (hit,t) = s.query.cast_ray(s.bodies,s.set,&ray,15.,true,QueryFilter::only_fixed()).unwrap();
        assert!(need.iter().any(|&k| ring.handle(k)==Some(hit)));
        assert!((10.-t-heights[&(x,3610135)]).abs()<0.002);
        world.step(crate::physics::SIMULATION_DT);
    }
    assert!(visited.len()>ring.size());
    assert!(peak<=LIMIT);
    eprintln!("Strand moving collision: 161 contact rays, {} distinct windows, peak {peak}",visited.len());
}

fn assert_trial_contacts(
    world: &crate::physics::PhysicsWorld,
    handle: rapier3d::prelude::RigidBodyHandle,
) {
    assert_trial_contacts_silent(world, handle);
    for w in &world.wheels[&handle] {
        eprintln!(
            "{} grounded={} normal_N={}",
            w.debug_id, w.grounded, w.normal_force
        );
    }
}

// Single BRZ after reconnect, within the fully resident, walled 50 m snapshot.
// Uses actual powertrain, contacts and brake. No claim about streamed driving.
fn drive_trial_briefly(world: &mut crate::physics::PhysicsWorld, player: &str, trial: &mut TrialMonitor) {
    let car = world.vehicles.get_mut(player).unwrap();
    let handle = car.body;
    car.powertrain.engine_requested = true;
    car.brake = 1.;
    let start = *world.bodies[handle].translation();
    let mut peak = 0.0_f32;
    let mut braking = false;
    for tick in 0..720 {
        let body = &world.bodies[handle];
        let d = body.translation() - start;
        let distance = d.x.hypot(d.z);
        assert!(distance < 11. && d.y.abs() < 1., "trial excursion {d:?}");
        let speed = body.linvel().norm();
        peak = peak.max(speed);
        braking |= distance >= 3.;
        if braking && speed < 0.2 {
            assert!(peak > 1.);
            assert_trial_contacts(world, handle);
            eprintln!("Strand BRZ travel {distance} m, peak {peak} m/s, stopped at {speed} m/s");
            return;
        }
        let car = world.vehicles.get_mut(player).unwrap();
        let launch = tick >= 150 && !braking;
        car.brake = if launch { 0. } else { 1. };
        car.throttle = if launch && speed < 2.5 { 0.5 } else { 0. };
        trial.step(world);
        assert_trial_contacts_silent(world, handle);
    }
    panic!("BRZ did not drive and stop, peak {peak} m/s");
}

fn assert_trial_contacts_silent(
    world: &crate::physics::PhysicsWorld,
    handle: rapier3d::prelude::RigidBodyHandle,
) {
    let wheels = &world.wheels[&handle];
    assert_eq!(wheels.len(), 4);
    assert!(
        wheels
            .iter()
            .all(|w| w.grounded && w.normal_force.is_finite() && w.normal_force > 0.)
    );
}

// Only for the ignored private room regression. Sample the real BRZ before
// and after every physics step, including settling and after a reset.
// Test assumptions are not measured performance limits or live permissions.
struct TrialMonitor {
    exchange: crate::world::strand_residency::TrialExchange,
    epoch: u64,
    peers: Vec<(rapier3d::prelude::RigidBodyHandle, [f32; 2])>,
}

impl TrialMonitor {
    fn new(world: &mut crate::physics::PhysicsWorld, handles: &[rapier3d::prelude::RigidBodyHandle]) -> Self {
        assert_eq!(handles.len(), world.vehicles.len());
        assert!(handles.iter().enumerate().all(|(i,h)| !handles[..i].contains(h)));
        let (exchange, epoch) = replace_trial_meshes(world);
        let peers = handles.iter().map(|&h| {
            let p = world.bodies[h].translation();
            (h, [p.x, p.z])
        }).collect();
        Self { exchange, epoch, peers }
    }

    fn check(&mut self, world: &crate::physics::PhysicsWorld) {
        use crate::world::strand_residency::StopBounds;
        assert_eq!(self.peers.len(), world.vehicles.len());
        let bounds = StopBounds {
            radius: 3.01,
            delay: 0.30 + f64::from(crate::physics::SIMULATION_DT),
            accel: 2.,
            brake: 6.,
        };
        let mut needs = std::collections::BTreeMap::new();
        for (i, (handle, previous)) in self.peers.iter_mut().enumerate() {
            assert!(world.vehicles.values().any(|v| v.body == *handle));
            let body = &world.bodies[*handle];
            let p = body.translation();
            let v = body.linvel();
            let current = [p.x, p.z];
            let keys = bounds.body_support(*previous, current, [v.x, v.z], true)
                .unwrap_or_else(|| panic!("unsafe trial footprint {previous:?} -> {current:?} v={v:?}"));
            needs.insert(i as u128 + 1, keys);
            *previous = current;
        }
        // All 25 windows are pinned throughout this walled test.
        let pins = (487240..=487280).step_by(10)
            .flat_map(|e| (3609310..=3609350).step_by(10).map(move |n| (e,n))).collect();
        assert!(self.exchange.covers_tick(self.epoch, &needs, &pins, &world.colliders));
    }

    fn step(&mut self, world: &mut crate::physics::PhysicsWorld) {
        self.check(world);
        world.step(crate::physics::SIMULATION_DT);
        self.check(world);
    }
}
