//! Exercise the normal social control path, map admission, persistence and
//! Rapier queries with aligned stalls on two floors and an unsupported marker.
use super::*;
use crate::physics::SIMULATION_DT;
use rapier3d::prelude::*;

fn garage() -> Value {
    let mut map: Value = serde_json::from_str(include_str!(
        "../../assets/blocks/road_precision_colliders.json"
    ))
    .unwrap();
    let marker = |id: &str, y: f32| {
        json!({
            "id":id,"name":id,"piece":"parking-bay","position":[12.,y+0.003,0.],
            "size":[2.7432,0.02,5.4864],"yaw":90,"color":"#eee7d4","locked":false,
            "solid":false,"parts":[{"shape":"box","position":[0,0.5,0.435],"size":[0.63,1,0.022],"solid":false}]
        })
    };
    map["authored_layout"] = json!({
        "format":"avenlab-world-layout","version":1,"map_id":"road_precision","title":"Parking",
        "base":"replace","ground":true,"repeat":false,"objects":[
            marker("lower",0.), marker("upper",4.), marker("missing",8.),
            {"id":"slab","name":"Upper deck","piece":"garage-apron","position":[12,3.74,0],
             "size":[6,0.26,12],"yaw":0,"color":"#646966","locked":false,"solid":true,
             "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]}
        ]
    });
    map
}

async fn join(s: &Server, p: &str, world: usize) {
    s.handle(p, json!({"action":"world_join","world_id":world}))
        .await
        .unwrap();
    s.spawn(p, "road_precision", "brz").await.unwrap();
}

async fn park(s: &Server, p: &str, x: f32, y: f32) {
    park_at(s, p, [x, y, 0.], 90.).await;
}

async fn park_at(s: &Server, p: &str, [x, y, z]: [f32; 3], yaw: f32) {
    let runtime = s.runtime(p).await.unwrap();
    let mut room = runtime.lock().await;
    let height = room.physics.vehicles[p].config.spawn_height(y);
    room.physics.relocate_vehicle(
        p,
        Isometry::new(vector![x, height, z], Vector::y() * yaw.to_radians()),
    );
    for _ in 0..20 {
        room.physics.step(SIMULATION_DT);
    }
}

async fn fixture() -> (Server, String, Value, usize, Value) {
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    let (a, identity, _) = client(&s, "Driver A").await;
    let id = world(&s, &a, "Promenade", "", true).await;
    s.data.lock().await.authored.documents.insert(id, garage());
    join(&s, &a, id).await;
    let view = s
        .handle(&a, json!({"action":"parking_get","world_id":id}))
        .await
        .unwrap();
    assert_eq!(view["parking"]["available"], true);
    assert!(view["parking"]["bay"].is_null());
    let revision = view["parking"]["revision"].clone();
    (s, a, identity, id, revision)
}

#[tokio::test]
async fn parking_is_exclusive_per_world_and_survives_rejoin_and_sqlite_restart() {
    let (s, a, identity, id, revision) = fixture().await;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    park(&s, &a, 12., 4.).await;
    let mut forged = command("parking_reserve");
    forged["id"] = json!("lower");
    forged["position"] = json!([0, 0, 0]);
    let saved = s.handle(&a, forged).await.unwrap();
    assert_eq!(saved["parking"]["bay"]["id"], "upper");
    assert_eq!(saved["parking"]["bay"]["yaw"], 90.);
    let (b, _, _) = client(&s, "Driver B").await;
    join(&s, &b, id).await;
    assert!(s.handle(&b, command("parking_get")).await.unwrap()["parking"]["bay"].is_null());
    assert!(s.handle(&b, command("parking_return")).await.is_err());
    park(&s, &a, -12., 0.).await;
    park(&s, &b, 12., 4.).await;
    assert!(s
        .handle(&b, command("parking_reserve"))
        .await
        .unwrap_err()
        .contains("reserved"));
    assert!(s
        .handle(&a, command("parking_return"))
        .await
        .unwrap_err()
        .contains("blocked"));
    let runtime = s.runtime(&a).await.unwrap();
    {
        let r = runtime.lock().await;
        assert!(
            r.physics.bodies[r.physics.vehicles[&a].body]
                .translation()
                .x
                < -11.
        );
    }
    s.disconnect(&a).await;
    s.disconnect(&b).await;

    let mut restarted = server(3, 8);
    restarted.accounts = Some(AccountAccess::default());
    restarted.path = s.path.clone();
    *restarted.data.lock().await =
        database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let (p, _, _) = test_socket(&restarted).await;
    restarted
        .handle(&p, json!({"action":"identify","token":identity["token"]}))
        .await
        .unwrap();
    join(&restarted, &p, id).await;
    assert_eq!(
        restarted.handle(&p, command("parking_get")).await.unwrap(),
        saved
    );
    park(&restarted, &p, 0., 0.).await;
    let runtime = restarted.runtime(&p).await.unwrap();
    {
        let mut room = runtime.lock().await;
        room.physics
            .vehicles
            .get_mut(&p)
            .unwrap()
            .powertrain
            .fuel_liters = 5.;
    }
    restarted
        .handle(&p, command("parking_return"))
        .await
        .unwrap();
    {
        let room = runtime.lock().await;
        let car = &room.physics.vehicles[&p];
        let body = &room.physics.bodies[car.body];
        assert!((body.translation().x - 12.).abs() < 0.01 && body.translation().y > 4.);
        assert!((body.rotation() * Vector::z()).x > 0.99);
        assert_eq!(body.linvel().norm(), 0.);
        assert_eq!(car.powertrain.fuel_liters, 5.);
    }
    park(&restarted, &p, 12., 0.).await;
    assert_eq!(
        restarted
            .handle(&p, command("parking_reserve"))
            .await
            .unwrap()["parking"]["bay"]["id"],
        "lower"
    );
    assert!(restarted
        .handle(&p, command("parking_release"))
        .await
        .unwrap()["parking"]["bay"]
        .is_null());
    assert!(
        database::load_or_import(&s.path.with_extension("sqlite3"), &s.path)
            .unwrap()
            .parking
            .is_empty()
    );
    cleanup(restarted).await;
}

#[tokio::test]
async fn parking_rejects_cross_world_stale_moving_unsupported_and_walking_requests() {
    let (s, a, identity, id, revision) = fixture().await;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    park(&s, &a, 0., 0.).await;
    assert!(s
        .handle(&a, command("parking_reserve"))
        .await
        .unwrap_err()
        .contains("inside"));
    park(&s, &a, 12., 0.).await;
    assert!(s
        .handle(
            &a,
            json!({"action":"parking_reserve","world_id":id+1,"revision":revision})
        )
        .await
        .is_err());
    assert!(s
        .handle(
            &a,
            json!({"action":"parking_reserve","world_id":id,"revision":"old"})
        )
        .await
        .is_err());
    assert!(s.data.lock().await.parking.is_empty());
    s.handle(&a, command("parking_reserve")).await.unwrap();
    let runtime = s.runtime(&a).await.unwrap();
    let h = runtime.lock().await.physics.vehicles[&a].body;
    runtime.lock().await.physics.bodies[h].set_linvel(vector![0., 0., 2.], true);
    assert!(s
        .handle(&a, command("parking_return"))
        .await
        .unwrap_err()
        .contains("Stop"));
    park(&s, &a, 0., 0.).await;
    // The saved ID resolves to a real marker but the deck below it is gone.
    s.data.lock().await.parking.get_mut(&id).unwrap().insert(
        identity["profile_id"].as_str().unwrap().into(),
        "missing".into(),
    );
    assert!(s
        .handle(&a, command("parking_return"))
        .await
        .unwrap_err()
        .contains("surface"));
    {
        let mut r = runtime.lock().await;
        assert!(r.physics.bodies[h].translation().x.abs() < 0.1);
        r.enable_hub();
        r.place_test_walker(&a, [12., 0., 0.], true);
    }
    assert!(s
        .handle(&a, command("parking_return"))
        .await
        .unwrap_err()
        .contains("Get in"));
    s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
    assert!(s.handle(&a, command("parking_get")).await.is_err());
    s.handle(&a, json!({"action":"world_delete","world_id":id}))
        .await
        .unwrap();
    assert!(s.data.lock().await.parking.is_empty());
    cleanup(s).await;
}

#[tokio::test]
async fn parking_requires_the_whole_rotated_chassis_inside_the_lines() {
    let (s, a, _, id, revision) = fixture().await;
    let reserve = json!({"action":"parking_reserve","world_id":id,"revision":revision});
    // The marker is rotated 90 degrees. All three centers are inside the bay,
    // but these cars cross a side stripe, an end line or a corner respectively.
    for (position, yaw) in [
        ([12., 0., 1.25], 90.),
        ([13.6, 0., 0.], -90.),
        ([12., 0., 0.25], 110.),
    ] {
        park_at(&s, &a, position, yaw).await;
        let result = s.handle(&a, reserve.clone()).await.unwrap_err();
        assert!(result.contains("inside"), "{position:?} {yaw}: {result}");
    }
    assert!(s.data.lock().await.parking.is_empty());
    park_at(&s, &a, [12., 0., 0.1], -90.).await;
    assert_eq!(
        s.handle(&a, reserve).await.unwrap()["parking"]["bay"]["id"],
        "lower"
    );
    cleanup(s).await;
}

#[tokio::test]
async fn parking_old_runtime_cannot_reclaim_a_removed_marker() {
    let (s, a, _, id, revision) = fixture().await;
    park(&s, &a, 12., 0.).await;
    // Model a cached reconnect room whose old layout still has the marker.
    let mut edit = garage();
    edit["authored_layout"]["objects"][0]["piece"] = json!("floor-paint");
    s.data.lock().await.authored.documents.insert(id, edit);
    let reserve = json!({"action":"parking_reserve","world_id":id,"revision":revision});
    assert!(s.handle(&a, reserve).await.unwrap_err().contains("removed"));
    assert!(s.data.lock().await.parking.is_empty());
    cleanup(s).await;
}

#[tokio::test]
async fn parking_saved_edit_prunes_only_deleted_bays_in_the_target_world() {
    let s = alpha_server();
    let (editor, a, _) = client(&s, "Editor").await;
    let (_, b, _) = client(&s, "Driver").await;
    mode(&s, &editor, "editor", "brz").await;
    let target = world(&s, &editor, "Drive", "", true).await;
    let other = world(&s, &editor, "Elsewhere", "", true).await;
    let owner = a["profile_id"].as_str().unwrap();
    let guest = b["profile_id"].as_str().unwrap();
    {
        let mut data = s.data.lock().await;
        for id in [target, other] {
            data.authored.documents.insert(id, garage());
            data.parking.insert(
                id,
                [
                    (owner.into(), "lower".into()),
                    (guest.into(), "upper".into()),
                ]
                .into(),
            );
        }
    }
    let mut edit = garage();
    edit["authored_layout"]["objects"]
        .as_array_mut()
        .unwrap()
        .remove(0);
    s.handle(&editor, json!({"action":"editor_apply","document":edit}))
        .await
        .unwrap();
    assert_eq!(
        s.data.lock().await.parking[&target].len(),
        2,
        "a preview keeps both claims"
    );
    let save = |doc: Value| json!({"action":"editor_apply","world_id":target,"document":doc});
    s.handle(&editor, save(edit)).await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    assert_eq!(saved.parking[&target].len(), 1);
    assert_eq!(saved.parking[&target][guest], "upper");
    assert_eq!(saved.parking[&other].len(), 2);
    s.handle(&editor, save(garage())).await.unwrap();
    assert!(
        !s.data.lock().await.parking[&target].contains_key(owner),
        "recreating an ID must not restore an old claim"
    );
    let mut no_bays = garage();
    no_bays["authored_layout"]["objects"]
        .as_array_mut()
        .unwrap()
        .retain(|o| o["piece"] != "parking-bay");
    s.handle(&editor, save(no_bays)).await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    assert!(!saved.parking.contains_key(&target));
    assert_eq!(saved.parking[&other].len(), 2);
    cleanup(s).await;
}

// Run with `cargo test --locked -- parking --include-ignored` after frontend setup.
// Generate the real document instead of checking in a second copy of its geometry.
#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
async fn parking_generated_summit_crossing_supports_all_64_brz_returns() {
    let export = std::process::Command::new("node")
        .current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../frontend"))
        .args([
            "--input-type=module",
            "-e",
            r#"
            import {mountainPass} from './src/worldBuilder/generation/mountainPass.ts';
            import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
            import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
            const layout = mountainPass({seed:41,biome:'forest',levels:2,flicker:false});
            process.stdout.write(mapExport({...lakeMap(layout), authored_layout:layout}));
        "#,
        ])
        .output()
        .unwrap();
    assert!(
        export.status.success(),
        "{}",
        String::from_utf8_lossy(&export.stderr)
    );
    let map: Value = serde_json::from_slice(&export.stdout).unwrap();
    let bays: Vec<_> = map["authored_layout"]["objects"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|o| o["piece"] == "parking-bay")
        .cloned()
        .collect();
    assert_eq!(bays.len(), 64);
    let s = server(2, 4);
    let (p, identity, _) = client(&s, "Climb").await;
    let id = s
        .handle(
            &p,
            json!({"action":"world_create","name":"Summit","map":map["map_id"],"listed":true}),
        )
        .await
        .unwrap()["world_id"]
        .as_u64()
        .unwrap() as usize;
    s.data.lock().await.authored.documents.insert(id, map);
    s.handle(&p, json!({"action":"world_join","world_id":id}))
        .await
        .unwrap();
    s.spawn(&p, "coastal_district", "brz").await.unwrap();
    let runtime = s.runtime(&p).await.unwrap();
    let revision = runtime
        .lock()
        .await
        .physics
        .map_revision()
        .unwrap()
        .to_owned();
    let request = json!({"action":"parking_return","world_id":id,"revision":revision});
    let owner = identity["profile_id"].as_str().unwrap();
    {
        let mut r = runtime.lock().await;
        for _ in 0..24 {
            r.physics.step(SIMULATION_DT);
        }
    }
    for bay in bays {
        let key = bay["id"].as_str().unwrap();
        s.data
            .lock()
            .await
            .parking
            .entry(id)
            .or_default()
            .insert(owner.to_owned(), key.to_owned());
        let reply = s
            .handle(&p, request.clone())
            .await
            .unwrap_or_else(|e| panic!("{key}: {e}"));
        assert_eq!(reply["parking"]["bay"]["id"], key);
        let mut r = runtime.lock().await;
        for _ in 0..4 {
            r.physics.step(SIMULATION_DT);
        }
        let h = r.physics.vehicles[&p].body;
        assert!(r.physics.wheels[&h].iter().all(|w| w.grounded), "{key}");
        let center = r.physics.bodies[h].translation();
        let [x, y, z]: [f32; 3] = serde_json::from_value(bay["position"].clone()).unwrap();
        assert!(
            (center.x - x).abs() < 0.05
                && (center.z - z).abs() < 0.05
                && (center.y - y).abs() < 1.0,
            "{key}: {center:?}"
        );
    }
    cleanup(s).await;
}
