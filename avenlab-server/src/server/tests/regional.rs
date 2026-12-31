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
async fn regional_strand_live_normal_entry() {
    for (lead, other) in [(("gt86", "v1"), ("frs", "v2")), (("frs", "v2"), ("gt86", "v1"))] {
        let mut s = server(3, 8);
        s.private_staging = true;
        let entry = {
            let mut data = s.data.lock().await;
            data.ensure_regional_entry().unwrap();
            data.regional_entry().unwrap()
        };
        let (a, _, _) = client(&s, "Streamed driver A").await;
        let (b, _, _) = client(&s, "Streamed driver B").await;
        let looks = [(&a, lead), (&b, other)];
        for (id, (base, kit)) in looks {
            s.handle(id, json!({"action":"hero_loadout_save","hero":"brz","make_default":false,
                "appearance":{"coast_base":base,"coast_kit":kit}})).await.unwrap();
            s.handle(id,json!({"action":"world_join","world_id":entry})).await.unwrap();
            s.spawn(id,"binational_practice","brz").await.unwrap();
        }
        let shared=s.runtime(&a).await.unwrap();
        assert!(Arc::ptr_eq(&shared,&s.runtime(&b).await.unwrap()));
        let mut room=shared.lock().await;
        assert!(room.hub.is_none());
        let check_looks = |room: &crate::world_sessions::WorldRuntime| {
            for (id, (base, kit)) in looks {
                let car = &room.game.entities[id];
                assert_eq!(car.vehicle_id.as_deref(), Some("brz"));
                assert_eq!(car.appearance.coast_base, base);
                assert_eq!(car.appearance.coast_kit, kit);
            }
        };
        check_looks(&room);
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
        check_looks(&room);
        drop(room);
        drop(shared);
        cleanup(s).await;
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

#[tokio::test]
async fn regional_installation_reports_only_the_callers_admitted_runtime() {
    let mut s = server(3, 8);
    s.private_staging = true;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        data.regional_entry().unwrap()
    };
    let (a, identity_a, _) = client(&s, "Installation A").await;
    let (b, identity_b, _) = client(&s, "Installation B").await;
    let request = json!({"action":"regional_installation_get", "world_id":entry});
    for player in [&a, &b] {
        assert!(s.handle(player, request.clone()).await.is_err());
        s.connections.lock().await.get_mut(player).unwrap().staging_session = Some("fixture".into());
    }
    s.handle(&a, json!({"action":"world_join","world_id":entry})).await.unwrap();
    assert!(s.handle(&b, request.clone()).await.is_err());
    s.handle(&b, json!({"action":"world_join","world_id":entry})).await.unwrap();
    let before = tokio::fs::read(&s.path).await.unwrap();
    let read_a = s.handle(&a, request.clone()).await.unwrap();
    let read_b = s.handle(&b, request.clone()).await.unwrap();
    assert_eq!(read_a["world_id"], entry);
    assert_eq!(read_a["map"], "binational_practice");
    assert_eq!(read_a["native"]["source"], "bundled_strand");
    assert_eq!(read_a["native"]["collision_sha256"], "5d333d74680c6f83a9ecbd014784b0eaf4c790a654104231b30e555f9b8b4403");
    assert_eq!(read_a["native"]["reviewed_cells"], 351);
    assert_eq!(read_a["native"]["halted"], false);
    assert_eq!(read_a["map_revision"], read_b["map_revision"]);
    assert_eq!(read_a["native"], read_b["native"]);
    assert_eq!(read_a["profile_id"], identity_a["profile_id"]);
    assert_eq!(read_b["profile_id"], identity_b["profile_id"]);
    assert_ne!(read_a["profile_id"], read_b["profile_id"]);
    let spoof = json!({"action":"regional_installation_get", "world_id":entry, "profile_id":identity_b["profile_id"]});
    assert_eq!(s.handle(&a, spoof).await.unwrap(), read_a);
    assert!(s.handle(&a, json!({"action":"regional_installation_get","world_id":entry+1})).await.is_err());
    assert_eq!(tokio::fs::read(&s.path).await.unwrap(), before);
    s.private_staging = false;
    assert!(s.handle(&a, request).await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn coast_trail_home_departures_keep_the_selected_gear_and_the_regional_power_limit() {
    let mut s = server(3, 8);
    s.private_staging = true;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    let (a, _, _) = client(&s, "Rally coupe").await;
    let (b, _, _) = client(&s, "Baja coupe").await;
    for (id, base) in [(&a, "frs"), (&b, "gt86")] {
        s.handle(id, json!({"action":"hero_loadout_save","hero":"brz","make_default":false,
            "appearance":{"coast_base":base}})).await.unwrap();
        s.handle(id, json!({"action":"world_join","world_id":entry,"garage_departure":"trail-test"})).await.unwrap();
    }
    let shared = s.runtime(&a).await.unwrap();
    {
        let mut room = shared.lock().await;
        let (physics, mixed) = crate::world::regional_mixed_room::recovery_fixture();
        room.strand_live = None;
        room.mixed_live = Some(mixed);
        room.physics = physics;
    }
    let stock = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    for (id, base, spring, compression) in [(&a, "frs", -2, -1), (&b, "gt86", 0, 1)] {
        let mut request = json!({"type":"spawn_request","map":"binational_practice","vehicle":"brz",
            "mode":"sandbox","garage_start":"home","garage_departure":"trail-test",
            "ride":{"height":2,"spring":spring,"compression":compression,"rebound":1,"front":-1,"rear":-1,
                "tire_setup":{"compound":"all-terrain","front":-2,"rear":-1},
                "stages":{"turbo":3,"tires":3,"suspension":2},"nitrous_bottle":true,"gearbox":"low"}});
        s.spawn_request(id, &request).await.unwrap();
        let body = shared.lock().await.physics.vehicles[id].body;
        // A replayed request cannot refit a running car or refill its bottle.
        request["ride"] = json!({});
        s.spawn_request(id, &request).await.unwrap();
        let room = shared.lock().await;
        let car = &room.physics.vehicles[id];
        let c = car.config;
        assert_eq!(car.body, body);
        assert_eq!(room.game.entities[id].appearance.coast_base, base);
        assert!(c.tire_setup.all_terrain(false));
        assert_eq!((c.tire_setup.tilt(true), c.tire_setup.tilt(false)), (2., 1.));
        assert!((c.mu_base - stock.mu_base * 1.24).abs() < 1e-5);
        assert!((c.suspension_damping_ratio - stock.suspension_damping_ratio * 1.16).abs() < 1e-5);
        assert_eq!(c.damper_scale, [if spring == 0 { 1.1 } else { 0.9 }, 1.1]);
        assert_eq!(c.resources.nos_seconds, 0.);
        assert_eq!(c.resources.reduction, stock.resources.reduction);
        assert_eq!((c.engine_force, c.max_speed, c.resources.model.final_drive),
            (stock.engine_force, stock.max_speed, stock.resources.model.final_drive));
    }
    let mut room = shared.lock().await;
    for _ in 0..120 { room.tick(0.); }
    for id in [&a, &b] {
        assert_trial_contacts_silent(&room.physics, room.physics.vehicles[id].body);
    }
    drop(room);
    cleanup(s).await;
}

fn point_loma_request() -> Value {
    json!({"type":"spawn_request","map":"binational_practice","vehicle":"brz","mode":"sandbox",
        "garage_departure":"grid-test","staging_grid":"point-loma"})
}

#[tokio::test]
async fn point_loma_grid_never_falls_back_to_regular_spawn() {
    let mut s = server(3, 8);
    let (driver, _, _) = client(&s, "Grid test").await;
    let request = point_loma_request();
    assert!(s.spawn_request(&driver, &request).await.is_err());
    for grid in ["palm-avenue-west", "palm-avenue-east", "palm-flyover-left", "palm-flyover-right"] {
        let mut avenue = request.clone();
        avenue["staging_grid"] = json!(grid);
        assert_eq!(s.spawn_request(&driver, &avenue).await.unwrap_err(), "Invalid staging grid request.");
        s.private_staging = true;
        assert_eq!(s.spawn_request(&driver, &avenue).await.unwrap_err(), "Join the staging main world from a signed-in garage first.");
        avenue["position"] = json!([1, 2, 3]);
        assert_eq!(s.spawn_request(&driver, &avenue).await.unwrap_err(), "Invalid staging grid request.");
        s.private_staging = false;
    }
    s.private_staging = true;
    assert!(s.spawn_request(&driver, &request).await.is_err());
    assert!(s.connections.lock().await[&driver].world_id.is_none());
    for (field, invalid) in [
        ("staging_grid", Value::Null), ("staging_grid", json!("other")), ("staging_grid", json!([1,2,3])),
        ("garage_start", json!("home")),
        ("map", json!("road_precision")), ("vehicle", json!("tank")), ("garage_departure", json!("")),
        ("mode", json!("match")), ("mode", Value::Null), ("ride", json!({})), ("position", json!([1,2,3])),
    ] {
        let mut bad = request.clone();
        bad[field] = invalid;
        assert_eq!(s.spawn_request(&driver, &bad).await.unwrap_err(), "Invalid staging grid request.");
    }
    let mut normal = json!({"type":"spawn_request","vehicle":"brz","map":"road_precision"});
    s.spawn_request(&driver, &normal).await.unwrap();
    let room = s.runtime(&driver).await.unwrap();
    let handle = room.lock().await.physics.vehicles[&driver].body;
    normal["staging_grid"] = json!("point-loma");
    assert!(s.spawn_request(&driver, &normal).await.is_err());
    assert_eq!(room.lock().await.physics.vehicles[&driver].body, handle);
    cleanup(s).await;
}

#[tokio::test]
#[ignore = "requires the pinned Point Loma mixed room and matching staging race digest"]
async fn point_loma_grid_fresh_signed_in_stock_spawn_and_reset() {
    let mut s = server(3, 8);
    s.private_staging = true;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    let request = point_loma_request();
    let join = json!({"action":"world_join","world_id":entry,"garage_departure":"grid-test"});
    let (a, _, mut packets) = test_socket(&s).await;
    s.handle(&a, json!({"action":"identify","name":"Grid driver"})).await.unwrap();
    s.handle(&a, join.clone()).await.unwrap();
    let shared = s.runtime(&a).await.unwrap();
    let revision = shared.lock().await.physics.map_revision().unwrap().to_owned();
    assert!(s.spawn_request(&a, &request).await.is_err());
    s.connections.lock().await.get_mut(&a).unwrap().staging_session = Some("fixture".into());
    let mut stale = request.clone();
    stale["garage_departure"] = json!("wrong");
    assert!(s.spawn_request(&a, &stale).await.is_err());
    s.data.lock().await.authored.main_world = None;
    assert!(s.spawn_request(&a, &request).await.is_err());
    s.data.lock().await.authored.main_world = Some(entry);
    assert!(shared.lock().await.physics.vehicles.is_empty());
    s.spawn_request(&a, &request).await.unwrap();
    assert!(std::iter::from_fn(|| packets.try_recv().ok()).any(|p|
        serde_json::from_str::<Value>(&p).is_ok_and(|v| v["type"] == "spawn_ready" && v["newly_spawned"] == true)));
    assert!(s.spawn_request(&a, &request).await.is_err());
    s.handle(&a, json!({"action":"garage_departure_finish","world_id":entry,
        "garage_departure":"grid-test","entered":true})).await.unwrap();
    assert!(s.spawn_request(&a, &request).await.is_err());
    let (b, _, _) = client(&s, "Second driver").await;
    s.connections.lock().await.get_mut(&b).unwrap().staging_session = Some("fixture".into());
    s.handle(&b, join).await.unwrap();
    assert!(s.spawn_request(&b, &request).await.is_err());
    let mut normal = request.clone();
    normal.as_object_mut().unwrap().remove("staging_grid");
    normal["garage_start"] = json!("home");
    normal["position"] = json!([1000., 99., 1000.]);
    s.spawn_request(&b, &normal).await.unwrap();
    let mut room = shared.lock().await;
    let home = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap()
        .objects.iter().find(|o| o.id == "residence-logan-home-bay").unwrap().position;
    let departure = room.physics.bodies[room.physics.vehicles[&b].body].translation();
    assert!((departure.x - home[0]).hypot(departure.z - home[2]) < 0.1);
    let car = &room.physics.vehicles[&a];
    let h = car.body;
    let stock = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    assert_eq!(car.config.max_speed, stock.max_speed);
    assert_eq!(car.config.resources.nos_seconds, 0.);
    let initial = *room.physics.bodies[h].translation();
    let direction = room.physics.bodies[h].rotation() * rapier3d::prelude::Vector::z();
    assert!((direction.x.atan2(direction.z) - 2.4916).abs() < 0.001);
    assert!((initial.x + 6380.159).hypot(initial.z + 2298.464) < 0.01);
    assert!((initial.y - stock.spawn_height(24.56686)).abs() < 0.01);
    let other = room.physics.vehicles[&b].body;
    assert!((room.physics.bodies[other].translation() - initial).norm() > 100.);
    for _ in 0..120 { room.tick(0.); }
    assert_trial_contacts_silent(&room.physics, h);
    assert_trial_contacts_silent(&room.physics, other);
    room.physics.recover_vehicle_for_player(&a).unwrap();
    for _ in 0..120 { room.tick(0.); }
    let end = room.physics.bodies[h].translation();
    assert!((initial.x - end.x).hypot(initial.z - end.z) < 0.5);
    assert_trial_contacts_silent(&room.physics, h);
    assert_eq!(room.physics.map_revision(), Some(revision.as_str()));
    assert_eq!(room.mixed_live.as_ref().unwrap().installation()["halted"], false);
    assert_trial_contacts_silent(&room.physics, other);
    eprintln!("Point Loma stock BRZ grid {initial:?}, after recovery {end:?}");
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
async fn regional_work_fleet_rejects_stale_garage_unsupported_models_and_overrides() {
    let mut s = server(3, 8);
    s.private_staging = true;
    let (driver, _, _) = client(&s, "Fleet driver").await;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    s.handle(&driver, json!({"action":"world_join","world_id":entry,"garage_departure":"work-1"})).await.unwrap();
    let request = |id: &str| json!({"type":"social_request","action":"staging_fleet_select","request_id":"social-1",
        "world_id":entry,"vehicle":id,"garage_departure":"work-1","garage_start":"home"});
    let models = || ["stage-city-bus", "review-tacoma-baja", "stage-supra-1998", "review-wrx-sti-sti"]
        .into_iter().chain(crate::vehicle_setup::workshop_truck_ids());
    let denied = "Choose a stock Free Drive vehicle from your signed-in Garage.";
    for id in models() {
        assert_eq!(s.handle(&driver, request(id)).await.unwrap_err(), denied, "{id}");
    }
    s.connections.lock().await.get_mut(&driver).unwrap().staging_session = Some("fixture".into());
    let original = tokio::fs::read(&s.path).await.unwrap();
    let runtime = s.runtime(&driver).await.unwrap();
    assert_eq!(s.handle(&driver, request(crate::emergency_vehicle::AMBULANCE_ID)).await.unwrap_err(),
        "Choose a signed-in character for the ambulance trial.");
    for id in ["stage-semi-truck-white-trailer", "stage-tatra-815", "review-w09-wrecker", "review-w09-trx-recovery", "review-tacoma-trd-pro-2024"] {
        assert_eq!(s.handle(&driver, request(id)).await.unwrap_err(), denied, "{id}");
    }
    for id in models() {
        let mut legacy = request(id);
        legacy.as_object_mut().unwrap().remove("garage_start");
        let home = "Choose Drive Out from the current Vehicle menu to start at home.";
        assert_eq!(s.handle(&driver, legacy.clone()).await.unwrap_err(), home);
        for invalid in [Value::Null, json!("palm-launch"), json!("home-other"), json!([0., 0., 0.])] {
            legacy["garage_start"] = invalid;
            assert_eq!(s.handle(&driver, legacy.clone()).await.unwrap_err(), home);
        }
        for (field, value) in [
            ("garage_departure", json!("stale")), ("garage_departure", Value::Null),
            ("position", json!([4, 1, 4])), ("nitrous_bottle", json!(true)),
            ("suspension", json!({})), ("runway_id", json!("regional-runway-san")),
            ("suspension", json!({"engine_force":1})), ("suspension", json!({"wheel_radius":0.6})),
            ("suspension", json!({"stages":{"turbo":1}})), ("suspension", json!({"nitrous_bottle":true})),
        ] {
            let mut bad = request(id);
            bad[field] = value;
            assert_eq!(s.handle(&driver, bad).await.unwrap_err(), denied, "{id} {field}");
        }
        if runtime.lock().await.mixed_live.is_none() {
            let mut fitted = request(id);
            fitted["suspension"] = json!({"height":2, "spring":-2, "compression":-1, "rebound":0,
                "front":-1, "rear":-1, "tire_setup":{"compound":"all-terrain","front":0,"rear":0}});
            assert_eq!(s.handle(&driver, fitted).await.unwrap_err(),
                "Enter the current Free Drive installation first.", "{id}");
            assert_eq!(s.handle(&driver, request(id)).await.unwrap_err(),
                "Enter the current Free Drive installation first.", "{id}");
        }
    }
    assert!(runtime.lock().await.physics.vehicles.is_empty());
    assert_eq!(tokio::fs::read(&s.path).await.unwrap(), original);
    cleanup(s).await;
}

#[tokio::test]
async fn regional_work_fleet_ems_trial_preserves_inventory_and_admission() {
    let mut s = server(3, 8);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let registered = s.staging_account(&json!({"action":"register","name":"EMS Pilot",
        "login":"ems-trial-pilot","password":"fixture-only trial passphrase"})).await.unwrap();
    let owner = registered["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, owner);
    let session = "e".repeat(64);
    let expiry = timestamp() + 600;
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)", rusqlite::params![session,expiry]).unwrap();
    let (driver, _, _messages) = test_socket(&s).await;
    s.attach_staging_profile(&driver, owner, crate::net::staging_now_ms(), expiry, Some(&session), false).await.unwrap();
    s.handle(&driver, json!({"action":"character_create","name":"EMS Pilot",
        "style":"street","body":"male"})).await.unwrap();
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    s.handle(&driver, json!({"action":"world_join","world_id":entry,"garage_departure":"ems-trial-1"})).await.unwrap();
    let model = crate::emergency_vehicle::AMBULANCE_ID;
    let req = json!({"type":"social_request","action":"staging_fleet_select","request_id":"ems-test",
        "world_id":entry,"vehicle":model,"garage_departure":"ems-trial-1","garage_start":"home"});
    let before = {
        let data = s.data.lock().await;
        let progress = &data.profile(owner).unwrap().progression;
        (progress.garage_vehicles(), progress.cash, progress.garage_revision)
    };
    let mut stale = req.clone();
    stale["garage_departure"] = json!("wrong-ticket");
    assert!(s.handle(&driver, stale).await.unwrap_err().contains("signed-in Garage"));
    let mut forge = req.clone();
    forge["suspension"] = json!({});
    assert!(s.handle(&driver, forge).await.unwrap_err().contains("signed-in Garage"));
    let runtime = s.runtime(&driver).await.unwrap();
    if runtime.lock().await.mixed_live.is_none() {
        assert_eq!(s.handle(&driver, req).await.unwrap_err(), "Enter the current Free Drive installation first.");
    }
    {
        let data = s.data.lock().await;
        let progress = &data.profile(owner).unwrap().progression;
        assert_eq!((progress.garage_vehicles(), progress.cash, progress.garage_revision), before);
        assert!(!progress.garage_vehicles().contains(model));
    }
    drop(db);
    cleanup(s).await;
}

#[tokio::test]
#[ignore = "requires the pinned private mixed room and matching race digest"]
async fn regional_garage_fleet_baja_drive_out_then_solo_travel() {
    use rapier3d::prelude::Vector;
    let mut s = server(3, 8);
    s.private_staging = true;
    let world = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    let (driver, _, view) = client(&s, "Garage driver").await;
    s.connections.lock().await.get_mut(&driver).unwrap().staging_session = Some("fixture".into());
    s.publish().await;
    let social: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
    let advertised = social["data"]["worlds"].as_array().unwrap().iter()
        .find(|v| v["id"] == world).unwrap();
    assert_eq!(advertised["regional_garage_fleet"], true);
    let join = json!({"action":"world_join","world_id":world,"garage_departure":"fleet-home"});
    s.handle(&driver, join).await.unwrap();
    let (other, _, _) = client(&s, "Observer").await;
    s.handle(&other, json!({"action":"world_join","world_id":world})).await.unwrap();
    let request = json!({"action":"staging_fleet_select","world_id":world,"vehicle":"review-tacoma-baja",
        "garage_start":"home","garage_departure":"fleet-home"});
    let mut old = request.clone();
    old.as_object_mut().unwrap().remove("garage_start");
    assert!(s.handle(&driver, old).await.is_err());
    let reply = s.handle(&driver, request.clone()).await.unwrap();
    assert_eq!(reply["vehicle"], "review-tacoma-baja");
    assert!(matches!(reply["garage_origin"].as_str(), Some("family_garage" | "logan_street")));
    assert_eq!(s.handle(&driver, request).await.unwrap()["garage_origin"], "retained");
    let travel = json!({"action":"regional_teleport","world_id":world,"point":"palm-launch"});
    s.handle(&driver, json!({"action":"garage_departure_finish","world_id":world,
        "garage_departure":"fleet-home","entered":true})).await.unwrap();
    let shared = s.runtime(&driver).await.unwrap();
    let (h, origin, fuel) = {
        let mut room = shared.lock().await;
        for _ in 0..120 { room.tick(0.); }
        let h = room.physics.vehicles[&driver].body;
        room.physics.bodies[h].set_linvel(Vector::zeros(), true);
        room.physics.bodies[h].set_angvel(Vector::zeros(), true);
        (h, *room.physics.bodies[h].position(), room.physics.vehicles[&driver].powertrain.fuel_liters)
    };
    assert!(s.handle(&driver, travel.clone()).await.is_err());
    assert_eq!(*shared.lock().await.physics.bodies[h].position(), origin);
    s.handle(&other, json!({"action":"world_leave"})).await.unwrap();
    let receipt = s.handle(&driver, json!({"action":"regional_installation_get","world_id":world})).await.unwrap();
    assert_eq!(receipt["native"]["palm_fleet_teleport"], 1);
    assert_eq!(s.handle(&driver, travel).await.unwrap()["teleported"], true);
    let room = shared.lock().await;
    let car = &room.physics.vehicles[&driver];
    assert_eq!(car.body, h);
    assert_eq!(car.powertrain.fuel_liters, fuel);
    let pose = room.physics.bodies[h].position();
    let spot = &receipt["native"]["palm_launch"];
    assert_eq!(pose.translation.x, spot["x"].as_f64().unwrap() as f32);
    assert_eq!(pose.translation.z, spot["z"].as_f64().unwrap() as f32);
    assert_eq!(crate::world::regional_mixed_room::paved_wheels(&room.physics, car.config, *pose), 4);
    drop(room);

    // Driving between stops brings the car. Traveling on foot must instead
    // keep that exact parked car until the solo driver calls the longbed.
    assert_eq!(receipt["native"]["palm_foot_teleport"], 1);
    let foot = json!({"action":"regional_teleport","world_id":world,"point":"palm-launch","on_foot":true});
    let tow = json!({"action":"regional_delivery","world_id":world});
    assert!(s.handle(&driver, foot.clone()).await.is_err());
    assert!(s.handle(&driver, tow.clone()).await.is_err());
    s.handle(&driver,json!({"action":"regional_teleport","world_id":world,"point":"palm-east"})).await.unwrap();
    let parked = {
        let mut r = shared.lock().await;
        for _ in 0..90 { r.tick(0.); }
        assert!(r.hub_interact(&driver, world, None).unwrap());
        *r.physics.bodies[h].translation()
    };
    assert!(s.handle(&driver, tow.clone()).await.is_err());
    assert!(s.handle(&driver,json!({"action":"regional_teleport","world_id":world,"point":"palm-launch"})).await.is_err());
    assert_eq!(s.handle(&driver, foot.clone()).await.unwrap()["on_foot"], true);
    {
        let mut r = shared.lock().await;
        for _ in 0..15 { r.tick(0.); }
        let feet = r.hub_feet(&driver).unwrap();
        assert!((feet[0]-6400.).abs()<5.);
        assert!((r.physics.bodies[h].translation()-parked).norm()<0.6);
        assert!(r.hub_interact(&driver,world,Some(&driver)).is_err());
    }
    let mut forged=tow.clone();
    forged["point"]=json!("palm-east");
    assert!(s.handle(&driver,forged).await.is_err());
    assert_eq!(s.handle(&driver,tow.clone()).await.unwrap()["vehicle"], "review-tacoma-baja");
    assert!(s.handle(&driver,tow.clone()).await.is_err());
    assert!(s.handle(&driver,foot.clone()).await.is_err());
    // Walking out into the longbed lane cancels delivery before possession.
    // Once clear the same car can be requested again.
    {
        let mut r = shared.lock().await;
        let safe = r.hub_feet(&driver).unwrap();
        r.place_test_walker(&driver, [6400., safe[1], 14650.86], true);
        r.tick(0.);
        assert!((r.physics.bodies[h].translation() - parked).norm() < 0.6);
        r.place_test_walker(&driver, safe, true);
    }
    assert!(s.handle(&driver,tow.clone()).await.is_ok());
    {
        let mut r=shared.lock().await;
        for _ in 0..595 { r.tick(0.); }
        let frame:Value=serde_json::from_str(r.game.hub_frame.as_ref().unwrap()).unwrap();
        assert_eq!(frame["actors"][0]["delivery"]["duration_ms"],10000);
        assert!((r.physics.bodies[h].translation()-parked).norm()<0.6);
        let fuel = r.physics.vehicles[&driver].powertrain.fuel_liters;
        for _ in 0..60 { r.tick(0.); }
        assert!(r.hub_walking(&driver));
        assert_eq!(r.physics.vehicles.len(),1);
        assert_eq!(r.physics.vehicles[&driver].body,h);
        assert!(r.physics.vehicles[&driver].powertrain.fuel_liters <= fuel);
        assert!((r.physics.bodies[h].translation().x-6400.).abs()<0.5);
        assert!(r.physics.wheels[&h].iter().all(|wheel|wheel.grounded));
    }
    assert!(s.handle(&driver,tow).await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn regional_teleport_rejects_untrusted_fields_and_non_mixed_rooms() {
    let mut s = server(3, 8);
    let (driver, _, _) = client(&s, "Map driver").await;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    let request = json!({"type":"social_request","action":"regional_teleport",
        "world_id":entry,"point":"palm-east","request_id":"social-1"});
    assert!(s.handle(&driver, request.clone()).await.is_err());
    s.private_staging = true;
    s.handle(&driver, json!({"action":"world_join","world_id":entry})).await.unwrap();
    assert!(s.handle(&driver, request.clone()).await.is_err());
    s.connections.lock().await.get_mut(&driver).unwrap().staging_session = Some("fixture".into());
    let original = tokio::fs::read(&s.path).await.unwrap();
    for key in ["position", "x", "z", "yaw", "profile_id", "player_id", "vehicle"] {
        let mut bad = request.clone();
        bad[key] = json!(1);
        assert_eq!(s.handle(&driver, bad).await.unwrap_err(), "Invalid development point request.");
    }
    let mut stale = request.clone();
    stale["world_id"] = json!(entry + 1);
    assert!(s.handle(&driver, stale).await.is_err());
    assert!(s.handle(&driver, request).await.is_err());
    assert!(s.runtime(&driver).await.unwrap().lock().await.physics.vehicles.is_empty());
    assert_eq!(tokio::fs::read(&s.path).await.unwrap(), original);
    cleanup(s).await;
}

#[tokio::test]
#[ignore = "requires the pinned regional mixed room and matching staging race digest"]
async fn regional_teleport_solo_stock_brz_keeps_body_gauges_and_original_reset() {
    use crate::world::regional_mixed_room::paved_wheels;
    use rapier3d::prelude::Vector;
    let mut s = server(3, 8);
    s.private_staging = true;
    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    let (driver, _, _) = client(&s, "Palm driver").await;
    s.connections.lock().await.get_mut(&driver).unwrap().staging_session = Some("fixture".into());
    let jump = |id: &str| json!({"action":"regional_teleport","world_id":entry,"point":id});
    s.handle(&driver, json!({"action":"world_join","world_id":entry,"garage_departure":"grid-test"})).await.unwrap();
    s.spawn_request(&driver, &point_loma_request()).await.unwrap();
    assert!(s.handle(&driver, jump("palm-east")).await.is_err());
    s.handle(&driver, json!({"action":"garage_departure_finish","world_id":entry,
        "garage_departure":"grid-test","entered":true})).await.unwrap();
    let shared = s.runtime(&driver).await.unwrap();
    let (h, start) = {
        let mut room = shared.lock().await;
        for _ in 0..120 { room.tick(0.); }
        let car = room.physics.vehicles.get_mut(&driver).unwrap();
        car.powertrain.fuel_liters = 7.;
        let h = car.body;
        room.physics.bodies[h].set_linvel(Vector::z(), true);
        (h, *room.physics.bodies[h].translation())
    };
    assert!(s.handle(&driver, jump("palm-east")).await.is_err());
    shared.lock().await.physics.bodies[h].set_linvel(Vector::zeros(), true);
    assert!(s.handle(&driver, jump("unknown")).await.is_err());
    let (other, _, _) = client(&s, "Observer").await;
    s.handle(&other, json!({"action":"world_join","world_id":entry})).await.unwrap();
    assert!(s.handle(&driver, jump("palm-east")).await.is_err());
    s.handle(&other, json!({"action":"world_leave"})).await.unwrap();
    let receipt = s.handle(&driver, json!({"action":"regional_installation_get","world_id":entry})).await.unwrap();
    let sites = receipt["native"]["palm_teleports"].as_array().unwrap();
    assert_eq!(sites.len(), 11);
    assert_eq!(sites[8]["id"], "saturn-south");
    assert_eq!(sites[9]["id"], "palm-flyover");
    assert_eq!(sites[10]["id"], "palm-merge");
    let original = tokio::fs::read(&s.path).await.unwrap();
    let inputs = s.connections.lock().await[&driver].input_tx.clone();
    let packet = |seq, throttle| crate::state::InputPacket {
        combat: None, r#type: "input".into(), seq, dt: 1. / 60.,
        throttle, steer: 0., brake: 0., handbrake: 0., cockpit_mask: None,
        parking_brake: None, cabin_mask: None, vehicleMask: 1, playerMask: 0, debug_mask: None,
    };
    let mut seq = 0;
    for site in sites {
        let id = site["id"].as_str().unwrap();
        let fuel = shared.lock().await.physics.vehicles[&driver].powertrain.fuel_liters;
        assert_eq!(s.handle(&driver, jump(id)).await.unwrap(), json!({"teleported":true,"point":id}));
        let mut room = shared.lock().await;
        let car = &room.physics.vehicles[&driver];
        assert_eq!(car.body, h);
        assert_eq!(car.powertrain.fuel_liters, fuel);
        let pose = *room.physics.bodies[h].position();
        assert_eq!(paved_wheels(&room.physics, car.config, pose), 4);
        assert_eq!(pose.translation.x, site["x"].as_f64().unwrap() as f32);
        assert_eq!(pose.translation.z, site["z"].as_f64().unwrap() as f32);
        let forward = pose.rotation * Vector::z();
        match id {
            "palm-east" | "palm-flyover" => assert!(forward.x > 0.99),
            "saturn-south" => assert!(forward.z > 0.93),
            "palm-merge" => assert!(forward.z < -0.98),
            _ => {}
        }
        // Reproduce the ordinary client's released pedals for 25 seconds.
        // Without this input, the one-shot landing brake masks grade rollback.
        for _ in 0..1500 {
            seq += 1;
            inputs.send_replace(Some(packet(seq, 0.)));
            room.tick(0.);
            let delta = *room.physics.bodies[h].translation() - pose.translation.vector;
            assert!(delta.x.hypot(delta.z) < 0.15);
        }
        assert!(!room.mixed_live.as_ref().unwrap().installation()["halted"].as_bool().unwrap());
        assert!(room.physics.wheels[&h].iter().all(|wheel| wheel.grounded));
        assert_eq!(paved_wheels(&room.physics, room.physics.vehicles[&driver].config, *room.physics.bodies[h].position()), 4);
        if id == "palm-east" {
            seq += 1;
            inputs.send_replace(Some(packet(seq, 0.6)));
            room.tick(0.);
            assert!(room.physics.vehicles[&driver].brake < 0.05);
            // The eastbound launch is now followed by more map points.
            // Posting a release alone leaves the last throttle on the car
            // until a simulation step consumes it. Stop as a player would.
            for _ in 0..30 {
                seq += 1;
                let mut release = packet(seq, 0.);
                release.brake = 1.;
                inputs.send_replace(Some(release));
                room.tick(0.);
            }
            assert!(room.physics.vehicles[&driver].throttle.abs() <= 0.05);
            assert!(room.physics.bodies[h].linvel().norm() <= 0.4);
        }
    }
    assert_eq!(tokio::fs::read(&s.path).await.unwrap(), original);
    let mut room = shared.lock().await;
    room.physics.recover_vehicle_for_player(&driver).unwrap();
    for _ in 0..30 { room.tick(0.); }
    assert!((room.physics.bodies[h].translation() - start).norm() < 0.5);
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
#[ignore = "requires the signed installed free drive room"]
async fn regional_a80_garage_wire() {
    let mut s = server(2, 6);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let registered = s.staging_account(&json!({"action":"register","name":"Review Driver",
        "login":"garage-reviewer","password":"a test-only garage passphrase"})).await.unwrap();
    let profile = registered["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, profile);
    db.execute_batch("ALTER TABLE testers ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
        UPDATE testers SET admin=1 WHERE email='tester';").unwrap();
    let session = "b".repeat(64);
    let expiry = timestamp() + 600;
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)", rusqlite::params![session,expiry]).unwrap();
    let (driver, view, _messages) = test_socket(&s).await;
    s.attach_staging_profile(&driver, profile, crate::net::staging_now_ms(), expiry, Some(&session), false).await.unwrap();
    let _saved = s.handle(&driver, json!({"action":"character_create","name":"Test Driver",
        "style":"street","body":"male"})).await.unwrap();
    s.publish_for(Some(&driver)).await;
    let received: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(received["data"]["full_garage"], true);
    assert_eq!(received["data"]["permissions"]["game_master"], false);

    let entry = {
        let mut data = s.data.lock().await;
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.authored.main_world = Some(id);
        id
    };
    s.handle(&driver, json!({"action":"world_join","world_id":entry,"garage_departure":"a80-wire"})).await.unwrap();

    let model = "stage-supra-1998";
    let before = {
        let data = s.data.lock().await;
        let p = &data.profile(profile).unwrap().progression;
        assert!(!p.garage_vehicles().contains(model));
        (p.garage_vehicles(), p.cash, p.garage_revision)
    };
    let mut request = json!({"type":"social_request","action":"staging_fleet_select","request_id":"a80-launch",
        "world_id":entry,"vehicle":model,"garage_departure":"a80-wire","garage_start":"home",
        "suspension":{"height":2,"spring":0,"compression":1,"rebound":-1,"front":-1,"rear":-1,
            "tire_setup":{"compound":"mud","front":0,"rear":0,"width":1,"sidewall":2,"pressure":-1}}});
    let tires = request["suspension"]["tire_setup"].clone();
    let mut stale = request.clone();
    stale["garage_departure"] = json!("expired");
    assert!(s.handle(&driver, stale).await.is_err());
    let mut invalid = request.clone();
    invalid["suspension"]["engine"] = json!(2);
    assert!(s.handle(&driver, invalid).await.is_err());
    let reply = s.handle(&driver, request.clone()).await.unwrap();
    assert_eq!(reply["world_id"],entry);
    assert_eq!(reply["vehicle"],model);
    let origin = reply["garage_origin"].as_str().unwrap();
    assert!(matches!(origin,"family_garage" | "logan_street"));
    let shared = s.runtime(&driver).await.unwrap();
    let handle = shared.lock().await.physics.vehicles[&driver].body;
    request["request_id"] = json!("a80-repeat");
    assert_eq!(s.handle(&driver, request).await.unwrap()["garage_origin"],"retained");
    s.handle(&driver, json!({"action":"garage_departure_finish","world_id":entry,
        "garage_departure":"a80-wire","entered":true})).await.unwrap();
    {
        let mut room = shared.lock().await;
        assert!(room.mixed_live.is_some());
        for _ in 0..120 { room.tick(0.); }
        let car = &room.physics.vehicles[&driver];
        assert_eq!(car.body,handle);
        let base = crate::world::regional_mixed_room::palm_vehicle_config(model).unwrap();
        assert_eq!(car.config.damper_scale,[1.1,0.9]);
        assert_eq!(car.config.tire_setup, serde_json::from_value(tires).unwrap());
        assert!((car.config.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) - 0.02).abs() < 1e-5);
        assert_eq!(car.config.engine_force,base.engine_force);
        assert_eq!(car.config.resources.nos_seconds,0.);
        assert_eq!(room.physics.wheels[&handle].len(),4);
        assert!(room.physics.wheels[&handle].iter().all(|wheel|wheel.grounded));
    }
    {
        let data = s.data.lock().await;
        let p = &data.profile(profile).unwrap().progression;
        assert_eq!((p.garage_vehicles(),p.cash,p.garage_revision),before);
    }
    eprintln!("A80 trial {} accepted, duplicate retained, four grounded, inventory unchanged",origin);
    drop(db);
    cleanup(s).await;
}
