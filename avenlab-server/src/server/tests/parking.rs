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
    s.data.lock().await.authored.main_world = Some(id);
    park(&s, &a, 12., 4.).await;
    let mut forged = command("parking_reserve");
    forged["id"] = json!("lower");
    forged["position"] = json!([0, 0, 0]);
    let saved = s.handle(&a, forged).await.unwrap();
    assert_eq!(saved["parking"]["bay"]["id"], "upper");
    assert_eq!(saved["parking"]["bay"]["yaw"], 90.);
    let checkpoints = || async {
        let data = s.data.lock().await;
        data.profiles.values().flat_map(|p| p.world_resumes.values().cloned()).collect::<Vec<_>>()
    };
    let saved_positions = checkpoints().await;
    assert_eq!(saved_positions.len(), 1);
    assert_eq!(saved_positions[0].world_id, id);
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
    assert_eq!(checkpoints().await, saved_positions, "denied claims cannot advance a checkpoint");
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
        for (actor, y) in [(owner, 0.), (guest, 4.)] {
            let profile = data.profiles.get_mut(actor).unwrap();
            let career = profile.career_id().to_owned();
            profile.world_resumes.insert(career, crate::social::world_resume::WorldResume {
                trip: None,
                world_id: target, world_map: "road_precision".into(),
                district_id: "world".into(), position: [12., y, 0.],
                yaw: 0., garage_id: None, kind: crate::social::world_resume::ResumeKind::Parking,
                revision: 1,
            });
        }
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
    assert_eq!(s.data.lock().await.profiles[owner].world_resumes.len(), 1);
    let save = |doc: Value| json!({"action":"editor_apply","world_id":target,"document":doc});
    s.handle(&editor, save(edit)).await.unwrap();
    {
        let live = s.data.lock().await;
        assert!(live.profiles[owner].world_resumes.is_empty());
        assert_eq!(live.profiles[guest].world_resumes.len(), 1);
    }
    let saved = SocialData::load(&s.path).unwrap();
    assert_eq!(saved.parking[&target].len(), 1);
    assert_eq!(saved.parking[&target][guest], "upper");
    assert_eq!(saved.parking[&other].len(), 2);
    s.handle(&editor, save(garage())).await.unwrap();
    assert!(
        !s.data.lock().await.parking[&target].contains_key(owner),
        "recreating an ID must not restore an old claim"
    );
    // Moving an existing ID keeps its claim, but only the saved edit
    // invalidates the private checkpoint at the previous destination.
    let mut moved = garage();
    moved["authored_layout"]["objects"][1]["position"][2] = json!(1.);
    s.handle(&editor, json!({"action":"editor_apply","document":moved})).await.unwrap();
    assert_eq!(s.data.lock().await.profiles[guest].world_resumes.len(), 1);
    s.handle(&editor, save(moved)).await.unwrap();
    let persisted = SocialData::load(&s.path).unwrap();
    assert_eq!(persisted.parking[&target][guest], "upper");
    assert_eq!(persisted.parking[&other].len(), 2);
    assert!(persisted.profiles[guest].world_resumes.is_empty());
    let mut no_bays = garage();
    no_bays["authored_layout"]["objects"]
        .as_array_mut()
        .unwrap()
        .retain(|o| o["piece"] != "parking-bay");
    s.handle(&editor, save(no_bays)).await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    assert!(!saved.parking.contains_key(&target));
    assert!(s.data.lock().await.profiles[guest].world_resumes.is_empty());
    assert_eq!(saved.parking[&other].len(), 2);
    cleanup(s).await;
}

// Run with `cargo test --locked -- parking --include-ignored` after frontend setup.
// Generate the real document instead of checking in a second copy of its geometry.
pub(super) fn frontend_fixture(script: &str) -> Value {
    let export = std::process::Command::new("node")
        .current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../frontend"))
        .args(["--input-type=module", "-e", script])
        .output()
        .unwrap();
    assert!(
        export.status.success(),
        "{}",
        String::from_utf8_lossy(&export.stderr)
    );
    serde_json::from_slice(&export.stdout).unwrap()
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
async fn parking_generated_summit_crossing_supports_all_64_brz_returns() {
    let map = frontend_fixture(
        r#"
        import {mountainPass} from './src/worldBuilder/generation/mountainPass.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        const layout = mountainPass({seed:41,biome:'forest',levels:2,flicker:false});
        process.stdout.write(mapExport({...lakeMap(layout), authored_layout:layout}));
    "#,
    );
    check_all_brz_bays(map, 64).await;
}

pub(super) fn alpine_fixture(reverse: bool) -> Value {
    frontend_fixture(
        &r#"
        import {roadSocket} from './src/worldBuilder/generation/transport.ts';
        import {alpineCircuit} from './src/worldBuilder/generation/alpineCircuit.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        import {buildDrivingMap} from './src/navigation/lanes/drivingLanes.ts';
        import {lanePath, routePoints} from './src/navigation/lanes/laneRoute.ts';
        import {bindCircuit, layoutCircuit} from './src/navigation/lanes/quayCircuit.ts';
        const seed = Number(process.env.ALPINE_TEST_SEED ?? 41);
        const outerRidges = process.env.ALPINE_OUTER_RIDGES === "1";
        const hairpin = process.env.ALPINE_TEST_HAIRPIN === "1";
        const reverse = REVERSE_LAP;
        const switchbacks = reverse || process.env.ALPINE_SWITCHBACKS === "1";
        let layout = alpineCircuit({seed,switchbacks,biome:'forest',levels:2,flicker:true,outerRidges,openForest:hairpin});
        if (hairpin) {
            const {scenicPath,carveScenicRoad} = await import('./src/worldBuilder/generation/scenicRoad.ts');
            const points = scenicPath("hairpin",180,180,[45,3,10],0,4);
            const cut = carveScenicRoad(layout,{points,kind:"road",width:9,shoulder:1.5,
                height:7,depth:4,resolution:2,rails:true,waterfall:false});
            if (!cut.changed || cut.obstructions.length) throw Error("Hairpin cannot be applied");
            layout = cut.doc;
        }
        if (switchbacks && !layout.objects.some(o=>o.name.startsWith("Switchback")))
            throw Error("Missing mountain switchbacks");
        const map = JSON.parse(mapExport(lakeMap(layout)));
        const doc = map.authored_layout;
        const graph = buildDrivingMap(doc.objects), {lanes} = graph;
        const lap = bindCircuit(graph,doc.objects,layoutCircuit(doc));
        if (!lap) throw Error("No directed Alpine lap after export");
        // Follow legal turns from the circuit to the upper deck and back.
        const junction = lap.lanes.find(i=>lanes[i].road==="alpine-junction");
        const roof = lanes.flatMap((l,i)=>l.road==="garage-1-aisle"?[i]:[]);
        function viaRamp(options) {
            for (const [a,b] of options) {
                const path = lanePath(graph,{lane:a,t:0},{lane:b,t:1});
                if (path?.some(i=>lanes[i].road==="garage-ramp"))
                    return routePoints(graph,path,lanes[a].start,lanes[b].end);
            }
            throw Error("Missing garage route");
        }
        const routes = [lap.points,viaRamp(roof.map(i=>[junction,i])),viaRamp(roof.map(i=>[i,lap.lanes[0]]))];
        if (reverse) {
            const course = layoutCircuit(doc);
            const objects = doc.objects.map(o=>o.id===course.start ? {...o,yaw:o.yaw+180} : o);
            const back = bindCircuit(graph,objects,{...course,roads:course.roads.toReversed()});
            if (!back) throw Error("No directed reverse Alpine lap after export");
            routes[0] = back.points;
        }
        const exit = roadSocket(doc.objects.find(o=>o.id==="ascent"),false).point[2];
        process.stdout.write(JSON.stringify({map,exit,routes:routes.map(path=>path.map(({x,y,z})=>[x,y,z]))}));
    "#.replace("REVERSE_LAP", if reverse { "true" } else { "false" }),
    )
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
async fn parking_generated_alpine_circuit_has_clearance_support_and_64_brz_returns() {
    let mut fixture = alpine_fixture(false);
    let routes: [Vec<[f32; 3]>; 3] = serde_json::from_value(fixture["routes"].take()).unwrap();
    let points = &routes[0];
    assert!(points.len() > 100);
    assert_eq!(points.first(), points.last());
    let map = fixture["map"].take();
    // Exercise editor admission and use the colliders actually installed in the room.
    let s = alpha_server();
    let (editor, _, _) = client(&s, "Editor").await;
    mode(&s, &editor, "editor", "brz").await;
    s.handle(&editor, json!({"action":"editor_apply","document":map}))
        .await
        .unwrap();
    {
        let runtime = s.runtime(&editor).await.unwrap();
        let mut room = runtime.lock().await;
        for _ in 0..24 {
            room.physics.step(SIMULATION_DT);
        }
        check_routes(&room.physics, &routes);
    }
    cleanup(s).await;
    check_all_brz_bays(map, 64).await;
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
async fn parking_spiral_checks_both_directions_and_every_reserved_deck() {
    let mut fixture = frontend_fixture(
        r#"
        import { parkingStructure } from './src/worldBuilder/generation/parkingStructure.ts';
        import { lakeMap } from './src/worldBuilder/generation/lakeAster.ts';
        import { mapExport } from './src/worldBuilder/document/mapDocument.ts';
        import { liveDrivingMap } from './src/navigation/lanes/liveDrivingMap.ts';
        import { drivingDirections } from './src/navigation/lanes/drivingDirections.ts';
        const layout = parkingStructure({above:5,below:2});
        const map = JSON.parse(mapExport(lakeMap(layout)));
        const graph = liveDrivingMap(map,"",0,0);
        const entry = {x:-1.8,y:0,z:-90}, exit = {x:1.8,y:0,z:-90};
        const routes = [];
        for (const level of [-2,-1,1,2,3,4]) {
            const bay=layout.objects.find(o=>o.piece==="parking-bay" && Math.abs(o.position[1]-4*level)<.01 && o.id.endsWith("-W-8"));
            const [x,y,z]=bay.position, dest={x,y:y-.003,z,parkingBayId:bay.id};
            routes.push(drivingDirections(graph,entry,0,dest),drivingDirections(graph,dest,bay.yaw,exit));
        }
        process.stdout.write(JSON.stringify({map,routes:routes.map(path=>path.map(({x,y,z})=>[x,y,z]))}));
    "#,
    );
    let routes: Vec<Vec<[f32; 3]>> = serde_json::from_value(fixture["routes"].take()).unwrap();
    assert_eq!(routes.len(), 12);
    assert!(routes.iter().all(|r| r.len() > 30));
    check_spiral_export(fixture["map"].take(), &routes, 224).await;
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24"]
async fn parking_spiral_airfield_circuit_supports_both_laps_and_rooftop_access() {
    let mut fixture = frontend_fixture(
        r#"
        import {airfieldCircuit} from './src/worldBuilder/generation/airfieldCircuit.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        import {bindCircuit,layoutCircuit} from './src/navigation/lanes/quayCircuit.ts';
        import {liveDrivingMap,liveCircuit} from './src/navigation/lanes/liveDrivingMap.ts';
        import {drivingDirections} from './src/navigation/lanes/drivingDirections.ts';
        const map = JSON.parse(mapExport(lakeMap(airfieldCircuit())));
        const doc=map.authored_layout, graph=liveDrivingMap(map,"",0,0);
        const lap=liveCircuit(graph).track, course=layoutCircuit(doc);
        const reversed=doc.objects.map(o=>o.id===course.start?{...o,yaw:o.yaw+180}:o);
        const back=bindCircuit(graph,reversed,{...course,roads:course.roads.toReversed()});
        const bay=doc.objects.find(o=>o.id==="park-p5-W-8");
        const [x,y,z]=bay.position, space={x,y:y-.003,z,parkingBayId:bay.id};
        const approach={x:-40,y:0,z:-119.84};
        const routes=[lap.points,back.points,drivingDirections(graph,approach,Math.PI/2,space)];
        for(const {position:[x,y,z]} of doc.spawns)
            routes.push(drivingDirections(graph,{x,y,z},0,lap.points[0]));
        process.stdout.write(JSON.stringify({map,routes:routes.map(path=>path.map(({x,y,z})=>[x,y,z]))}));
    "#,
    );
    let routes: Vec<Vec<[f32; 3]>> = serde_json::from_value(fixture["routes"].take()).unwrap();
    assert_eq!(routes.len(), 5);
    for lap in &routes[..2] {
        assert!(lap.len() > 100);
        assert_eq!(lap.first(), lap.last());
        assert!(lap.iter().any(|p| p[1] > 8.9));
    }
    for route in &routes[2..] {
        assert_eq!((route[0][1] - route.last().unwrap()[1]).abs(), 16.);
    }
    check_spiral_export(fixture["map"].take(), &routes, 160).await;
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24"]
async fn parking_spiral_downtown_checks_tunnel_surface_detour_and_basement() {
    let mut fixture = frontend_fixture(
        r#"
        import {downtownCircuit} from './src/worldBuilder/generation/downtownCircuit.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        import {bindCircuit,layoutCircuit} from './src/navigation/lanes/quayCircuit.ts';
        import {liveDrivingMap,liveCircuit} from './src/navigation/lanes/liveDrivingMap.ts';
        import {drivingDirections} from './src/navigation/lanes/drivingDirections.ts';
        const map = JSON.parse(mapExport(lakeMap(downtownCircuit())));
        const doc=map.authored_layout, graph=liveDrivingMap(map,"",0,0);
        const lap=liveCircuit(graph).track, course=layoutCircuit(doc);
        const reversed=doc.objects.map(o=>o.id===course.start?{...o,yaw:o.yaw+180}:o);
        const back=bindCircuit(graph,reversed,{...course,roads:course.roads.toReversed()});
        const bay=doc.objects.find(o=>o.id==="park-b2-W-8");
        const [x,y,z]=bay.position, space={x,y:y-.003,z,parkingBayId:bay.id};
        const approach={x:-40,y:0,z:-119.84};
        const routes=[lap.points,back.points,drivingDirections(graph,approach,Math.PI/2,space)];
        for(const {position:[x,y,z]} of doc.spawns)
            routes.push(drivingDirections(graph,{x,y,z},0,lap.points[0]));
        // Exercise both surface crossings and the GPS bypass while the
        // race itinerary stays closed. Never snap from the roof to the bore.
        const closedId=doc.objects.find(o=>o.id.startsWith("downtown-road-") &&
            o.position[1]<-6 && o.position[2]>70).id;
        const closed=liveDrivingMap(map,closedId,0,0);
        if (liveCircuit(closed).track) throw Error("Closed tunnel still accepts a lap");
        routes.push(drivingDirections(closed,{x:173,y:0,z:64.16},Math.PI/2,{x:173,y:0,z:107.84}));
        routes.push(drivingDirections(closed,{x:130,y:0,z:-119.84},Math.PI/2,{x:130,y:0,z:291.84}));
        process.stdout.write(JSON.stringify({map,routes:routes.map(path=>path.map(({x,y,z})=>[x,y,z]))}));
    "#,
    );
    let routes: Vec<Vec<[f32; 3]>> = serde_json::from_value(fixture["routes"].take()).unwrap();
    assert_eq!(routes.len(), 7);
    for lap in &routes[..2] {
        assert!(lap.len() > 100);
        assert_eq!(lap.first(), lap.last());
        assert!(lap.iter().any(|p| p[1] < -7.5));
    }
    for route in &routes[2..5] {
        assert_eq!((route[0][1] - route.last().unwrap()[1]).abs(), 8.);
    }
    for route in &routes[5..] {
        assert!(route.len() > 50 && route.iter().all(|p| p[1].abs() < 0.01));
    }
    check_spiral_export(fixture["map"].take(), &routes, 96).await;
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24"]
async fn parking_spiral_regional_tour_sweeps_three_links_and_three_districts() {
    let mut fixture = frontend_fixture(
        r#"
        import {regionalDrive,regionalMap} from './src/worldBuilder/generation/regionalDrive.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        import {liveDrivingMap,liveCircuit} from './src/navigation/lanes/liveDrivingMap.ts';
        import {bindCircuit,layoutCircuit} from './src/navigation/lanes/quayCircuit.ts';
        const map=JSON.parse(mapExport(regionalMap(regionalDrive())));
        const doc=map.authored_layout, graph=liveDrivingMap(map,"",0,0);
        const course=layoutCircuit(doc);
        const reverse=doc.objects.map(o=>o.id===course.start?{...o,yaw:o.yaw+180}:o);
        const laps=[liveCircuit(graph).track,bindCircuit(graph,reverse,{...course,roads:course.roads.toReversed()})];
        const routes=laps.map(lap=>lap.points.map(({x,y,z})=>[x,y,z]));
        process.stdout.write(JSON.stringify({map,routes}));
    "#,
    );
    let routes: Vec<Vec<[f32; 3]>> = serde_json::from_value(fixture["routes"].take()).unwrap();
    assert_eq!(routes.len(), 2);
    for route in &routes {
        assert_eq!(route.first(), route.last());
        assert!(route.iter().any(|p| p[2] < -850.));
        assert!(route.iter().any(|p| p[0] < -850. && p[1] > 25.));
        assert!(route.iter().any(|p| p[0] > 200. && p[1] < -7.));
    }
    check_spiral_export(fixture["map"].take(), &routes, 192).await;
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24"]
async fn parking_spiral_regional_trail_wheels_hit_dirt_and_sand() {
    use crate::loose_surface::Surface;
    let mut fixture = frontend_fixture(
        r#"
        import {regionalDrive,regionalMap} from './src/worldBuilder/generation/regionalDrive.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        import {liveDrivingMap} from './src/navigation/lanes/liveDrivingMap.ts';
        const map=JSON.parse(mapExport(regionalMap(regionalDrive())));
        const {lanes}=liveDrivingMap(map,"",0,0);
        const tracks={};
        for(const {road,start,end} of lanes) if(road.startsWith("trail-"))
            (tracks[road]??=[]).push([start,end].map(({x,y,z})=>[x,y,z]));
        process.stdout.write(JSON.stringify({map,tracks}));
    "#,
    );
    let s = alpha_server();
    let (editor, _, _) = client(&s, "Editor").await;
    mode(&s, &editor, "editor", "brz").await;
    s.handle(&editor, json!({"action":"editor_apply","document":fixture["map"].take()}))
        .await
        .unwrap();
    {
        let runtime = s.runtime(&editor).await.unwrap();
        let mut room = runtime.lock().await;
        let physics = &mut room.physics;
        for _ in 0..24 {
            physics.step(SIMULATION_DT);
        }
        let filter = QueryFilter::only_fixed().exclude_sensors();
        for (id, surface, segments) in [
            ("trail-bluff", Surface::Dirt, 30),
            ("trail-dunes", Surface::Sand, 30),
            ("trail-shore", Surface::Sand, 24),
        ] {
            let tracks: Vec<[[f32; 3]; 2]> = serde_json::from_value(fixture["tracks"][id].take()).unwrap();
            assert_eq!(tracks.len(), 2 * segments, "both directions of {id}");
            for [start, end] in tracks {
                let p = Point::from(start);
                let delta = Point::from(end) - p;
                let length = delta.x.hypot(delta.z);
                let steps = (length / 0.5).ceil().max(1.) as usize;
                for i in 0..=steps {
                    let q = p + delta * (i as f32 / steps as f32);
                    for side in [-0.78, 0.78] {
                        let x = q.x + side * delta.z / length;
                        // Both GPS entrances extend to the middle of Exchange Avenue.
                        // The actual dirt and sand begin at the edge of the asphalt.
                        if x <= 6.01 {
                            continue;
                        }
                        let origin = point![x, q.y + 0.7, q.z - side * delta.x / length];
                        let (handle, hit) = physics.query_pipeline.cast_ray_and_get_normal(
                            &physics.bodies,
                            &physics.colliders,
                            &Ray::new(origin, -Vector::y()),
                            1.15,
                            false,
                            filter,
                        ).unwrap_or_else(|| panic!("unsupported wheel on {id} at {origin:?}"));
                        assert_eq!(physics.colliders[handle].user_data, surface as u128, "{id} at {origin:?}");
                        assert!(hit.normal.y > 0.75 && (hit.time_of_impact - 0.7).abs() < 0.25,
                            "{id} at {origin:?}: {hit:?}");
                    }
                }
            }
        }
    }
    cleanup(s).await;
}

#[tokio::test]
#[ignore = "cross-stack fixture requires Node 24"]
async fn parking_spiral_exchange_parcels_sweep_streets_and_basement_access() {
    let script = r#"
        import {cityParcels,parcelDefault} from './src/worldBuilder/generation/cityParcels.ts';
        import {lakeMap} from './src/worldBuilder/generation/lakeAster.ts';
        import {mapExport} from './src/worldBuilder/document/mapDocument.ts';
        import {liveDrivingMap,parkingBays} from './src/navigation/lanes/liveDrivingMap.ts';
        import {drivingDirections} from './src/navigation/lanes/drivingDirections.ts';
        const map=JSON.parse(mapExport(lakeMap(cityParcels({...parcelDefault,shops:4,below:2,diagonal:DIAGONAL}))));
        const graph=liveDrivingMap(map,"",0,0);
        const routes=graph.lanes.filter(l=>l.road.startsWith("parcel-road-")).map(l=>[l.start,l.end]);
        if(DIAGONAL){
          // Drive straight through the angled intersection on both wheel tracks.
          for(const sign of [-1,1]){
            const a=17*Math.PI/180,point=t=>({x:-121-t*Math.sin(a)+sign*2.5*Math.cos(a),y:0,
              z:-330+t*Math.cos(a)+sign*2.5*Math.sin(a)});
            routes.push([point(-84*sign),point(84*sign)]);
          }
        }
        const bay=parkingBays(graph).find(b=>b.id==="park-b2-W-8");
        const [x,y,z]=bay.position,place={x,y:y-.003,z,parkingBayId:bay.id},street={x:2.5,y:0,z:-278};
        routes.push(drivingDirections(graph,street,Math.PI,place),drivingDirections(graph,place,undefined,street));
        process.stdout.write(JSON.stringify({map,routes:routes.map(path=>path.map(({x,y,z})=>[x,y,z]))}));
    "#;
    for diagonal in [false, true] {
        let mut fixture = frontend_fixture(&script.replace("DIAGONAL", &diagonal.to_string()));
        let routes: Vec<Vec<[f32; 3]>> = serde_json::from_value(fixture["routes"].take()).unwrap();
        assert_eq!(routes.len(), if diagonal { 48 } else { 46 });
        for route in &routes[routes.len() - 2..] {
            assert_eq!((route[0][1] - route.last().unwrap()[1]).abs(), 8.);
        }
        check_spiral_export(fixture["map"].take(), &routes, 96).await;
    }
}

async fn check_spiral_export(map: Value, routes: &[Vec<[f32; 3]>], bays: usize) {
    let s = alpha_server();
    let (editor, _, _) = client(&s, "Editor").await;
    mode(&s, &editor, "editor", "brz").await;
    s.handle(&editor, json!({"action":"editor_apply","document":map}))
        .await
        .unwrap();
    {
        let runtime = s.runtime(&editor).await.unwrap();
        let mut room = runtime.lock().await;
        for _ in 0..24 {
            room.physics.step(SIMULATION_DT);
        }
        check_routes(&room.physics, routes);
    }
    cleanup(s).await;
    check_all_brz_bays(map, bays).await;
}

fn check_routes(physics: &crate::physics::PhysicsWorld, routes: &[Vec<[f32; 3]>]) {
    use rapier3d::parry::query::ShapeCastOptions;
    let map = physics.active_map_definition().unwrap();
    let layout = map.authored_layout.as_ref().unwrap();
    assert!(!layout.ground && !layout.repeat && layout.replaces_base());
    let bodies = &physics.bodies;
    let colliders = &physics.colliders;
    let queries = &physics.query_pipeline;
    let filter = QueryFilter::only_fixed().exclude_sensors();
    // The valley floor sits close enough to hide a missing slab from a simple ray test.
    let terrain = |handle: ColliderHandle| {
        colliders[handle]
            .parent()
            .and_then(|h| bodies[h].user_data.checked_sub(1))
            .and_then(|i| layout.objects.get(i as usize))
            .is_some_and(|o| o.terrain.is_some())
    };
    assert!(colliders.iter().any(|(h, _)| terrain(h)));
    // Same car envelope as Quayside, swept along each lane and connector.
    let car = Cuboid::new(vector![0.87, 0.58, 1.98]);
    let check = |p: Point<f32>, yaw: f32, delta: Vector<f32>| {
        // Follow the measured entrance grade so the bumper clears the slope.
        let pitch = -delta.y.atan2(delta.x.hypot(delta.z));
        let pose = Isometry::from_parts(
            Translation::new(p.x, p.y + 0.92, p.z),
            Rotation::from_euler_angles(pitch, yaw, 0.0),
        );
        let blocked = if delta.norm_squared() == 0.0 {
            queries.intersection_with_shape(bodies, colliders, &pose, &car, filter)
        } else {
            queries
                .cast_shape(
                    bodies,
                    colliders,
                    &pose,
                    &delta,
                    &car,
                    ShapeCastOptions::with_max_time_of_impact(1.0),
                    filter,
                )
                .map(|(handle, _)| handle)
        };
        if let Some(handle) = blocked {
            panic!(
                "car blocked from {p:?} along {delta:?} by collider at {:?}",
                colliders[handle].translation()
            );
        }
        let steps = (delta.norm() / 0.5).ceil().max(1.) as usize;
        for i in 0..steps {
            let q = p + delta * (i as f32 / steps as f32);
            for side in [-0.78, 0.78] {
                let origin = point![q.x + side * yaw.cos(), q.y + 0.7, q.z - side * yaw.sin()];
                let hit = queries.cast_ray_and_get_normal(
                    bodies,
                    colliders,
                    &Ray::new(origin, -Vector::y()),
                    1.15,
                    false,
                    filter,
                );
                assert!(
                    hit.is_some_and(|(handle, h)| !terrain(handle)
                        && h.normal.y > 0.75
                        && h.time_of_impact > 0.34),
                    "unsupported wheel at {origin:?}: {hit:?}"
                );
            }
        }
    };
    for team in [&map.team_spawns.red, &map.team_spawns.blue] {
        assert!(!team.is_empty());
        for spawn in team {
            let [x, z] = spawn.world_xz(map.cell);
            let y = spawn.surface_y.unwrap_or(map.surface.road_y);
            check(point![x, y, z], spawn.yaw, Vector::zeros());
        }
    }
    for pair in routes.iter().flat_map(|points| points.windows(2)) {
        let p = Point::from(pair[0]);
        let delta = Point::from(pair[1]) - p;
        check(p, delta.x.atan2(delta.z), delta);
    }
}

#[tokio::test]
async fn regional_curb_parking_returns_a_grounded_brz_to_every_space() {
    let map = serde_json::from_str(include_str!(
        "../../assets/blocks/binational_practice_colliders.json"
    )).unwrap();
    check_all_brz_bays(map, 20).await;
}

async fn check_all_brz_bays(map: Value, expected: usize) {
    let bays: Vec<_> = map["authored_layout"]["objects"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|o| o["piece"] == "parking-bay")
        .cloned()
        .collect();
    assert_eq!(bays.len(), expected);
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
    let map_id = map["map_id"].as_str().unwrap().to_owned();
    s.data.lock().await.authored.documents.insert(id, map);
    s.handle(&p, json!({"action":"world_join","world_id":id}))
        .await
        .unwrap();
    s.spawn(&p, &map_id, "brz").await.unwrap();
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

#[tokio::test]
async fn regional_saved_owner_and_guest_reopen_the_same_installed_world() {
    let mut first = server(3, 8);
    first.accounts = Some(AccountAccess::default());
    first.data.lock().await.ensure_regional_entry().unwrap();
    let fallback = first.data.lock().await.regional_entry().unwrap();
    let (owner, identity, _) = client(&first, "Regional owner").await;
    let (_, visitor, _) = client(&first, "Regional guest").await;
    let map = "binational_practice";
    let id = first.handle(&owner, json!({"action":"world_create","name":"Saved coast",
        "map":map,"listed":true})).await.unwrap()["world_id"].as_u64().unwrap() as usize;
    assert_ne!(id, fallback);
    first.data.lock().await.authored.main_world = Some(id);
    let enter = json!({"action":"world_join","world_id":id});
    first.handle(&owner, enter.clone()).await.unwrap();
    first.spawn(&owner, map, "brz").await.unwrap();
    let room = first.runtime(&owner).await.unwrap();
    let (revision, bays) = {
        let r = room.lock().await;
        let layout = r.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
        let marker = |prefix: &str| {
            let m = layout.objects.iter().find(|o| o.piece == "parking-bay" && o.id.starts_with(prefix)).unwrap();
            (m.position, m.yaw, m.id.clone())
        };
        (r.physics.map_revision().unwrap().to_owned(),
            [marker("curb-park-bin-mid-city-"), marker("curb-park-bin-ib-palm-")])
    };
    drop(room);
    let mut owner = owner;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let mut first_return = None;
    // A failed replacement must reopen at Mid City even though the car
    // reached Imperial Beach before the save. Then retry the same claim.
    for (target, expected, fail_save) in [(0,0,false), (1,0,true), (1,1,false)] {
        let (at, yaw, _) = &bays[target];
        park_at(&first, &owner, *at, *yaw).await;
        let path = first.path.clone();
        if fail_save {
            first.path = path.with_extension("sqlite3").join("unwritable.json");
            let failed = first.handle(&owner, command("parking_reserve")).await;
            first.path = path.clone();
            assert_eq!(failed.unwrap_err(), "Could not commit the player database.");
        } else {
            let saved = first.handle(&owner, command("parking_reserve")).await.unwrap();
            assert_eq!(saved["parking"]["bay"]["id"], bays[target].2);
        }
        let (position, _, bay) = &bays[expected];
        drop(first);

        let mut reopened = server(3, 8);
        reopened.accounts = Some(AccountAccess::default());
        reopened.path = path;
        let mut data = database::load_or_import(&reopened.path.with_extension("sqlite3"), &reopened.path).unwrap();
        data.ensure_regional_entry().unwrap();
        assert_eq!(data.regional_entry(), Some(id));
        assert!(data.worlds[&fallback].is_regional_hub());
        let account = identity["profile_id"].as_str().unwrap();
        assert_eq!(data.worlds[&id].owner_id.as_deref(), Some(account));
        let profile = &data.profiles[account];
        assert!(profile.world_resumes[profile.career_id()].for_world(id, map));
        let persisted = json!(profile.world_resumes[profile.career_id()]);
        assert_eq!(persisted["revision"], expected + 1);
        assert_eq!(data.parking[&id].len(), 1);
        assert_eq!(&data.parking[&id][account], bay);
        *reopened.data.lock().await = data;

        // Admit the guest first to rule out reservation by socket or spawn order.
        let mut guest = None;
        for (identity, owns) in [(&visitor, false), (&identity, true)] {
            let (player, view, mut packets) = test_socket(&reopened).await;
            reopened.handle(&player, json!({"action":"identify","token":identity["token"]})).await.unwrap();
            reopened.handle(&player, enter.clone()).await.unwrap();
            reopened.spawn(&player, map, "brz").await.unwrap();
            let info = reopened.handle(&player, command("parking_get")).await.unwrap();
            assert_eq!(info["parking"]["revision"], revision);
            // The client sees only its own server-confirmed location after restart.
            // Require an explicit null for the guest, not a missing field.
            reopened.publish_for(Some(&player)).await;
            let state: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
            let public = &state["data"];
            assert_eq!(public["current_world_id"], id);
            assert_eq!(public["main_world_id"], id);
            let checkpoint = public.get("world_resume").expect("personalized resume field");
            if owns {
                assert_eq!(checkpoint, &persisted);
            } else {
                assert!(checkpoint.is_null());
            }
            let runtime = reopened.runtime(&player).await.unwrap();
            // Opt in at the spawn, then return without advancing the streaming timer.
            while packets.try_recv().is_ok() {}
            runtime.lock().await.enable_retained_land(&player);
            let initial: Value = serde_json::from_str(&packets.try_recv().unwrap()).unwrap();
            assert_eq!(initial["regional_land"]["sequence"], 0);
            if !owns {
                assert!(info["parking"]["bay"].is_null());
                assert!(reopened.handle(&player, command("parking_return")).await.is_err());
                guest = Some(packets);
                continue;
            }
            owner = player.clone();
            assert_eq!(info["parking"]["bay"]["id"], bay.as_str());
            let mut room = runtime.lock().await;
            for _ in 0..24 { room.physics.step(SIMULATION_DT); }
            drop(room);
            reopened.handle(&player, command("parking_return")).await.unwrap();
            let packet = packets.try_recv().expect("bay window must be queued before parking_return completes");
            let delta: Value = serde_json::from_str(&packet).unwrap();
            assert_eq!(delta["type"], "regional_land");
            assert_eq!(delta["world_id"], id);
            assert_eq!(delta["map_revision"], revision);
            assert_eq!(delta["sequence"], 1);
            assert!(!delta["added"].as_array().unwrap().is_empty());
            let receipt = (persisted.clone(), delta["order"].clone());
            if fail_save {
                assert_eq!(Some(&receipt), first_return.as_ref(), "failed replacement changed the restored checkpoint or tile order");
            } else if expected == 0 {
                first_return = Some(receipt);
            }
            // Opt-in offline replay. Emit only fixture data, never the social
            // envelope, profile identifiers, credentials or database contents.
            if !fail_save && std::env::var_os("AVENSKY_SECTOR_RESUME_TRACE").is_some() {
                use sha2::{Digest, Sha256};
                let bytes = include_bytes!("../../assets/blocks/binational_practice_colliders.json");
                println!("SECTOR_RESUME {}", json!({
                    "checkpoint": checkpoint, "bay": bay, "worldId": id, "fallback": fallback,
                    "mapId": map, "sourceSha256": format!("{:x}", Sha256::digest(bytes)),
                    "order": delta["order"]
                }));
            }
            // The guest stays subscribed to its original window across both requests.
            let mut guest = guest.take().unwrap();
            while let Ok(text) = guest.try_recv() {
                let message: Value = serde_json::from_str(&text).unwrap();
                assert!(!matches!(message["type"].as_str(), Some("regional_land" | "map_snapshot")));
            }
            let mut room = runtime.lock().await;
            for _ in 0..4 { room.physics.step(SIMULATION_DT); }
            let h = room.physics.vehicles[&player].body;
            let center = room.physics.bodies[h].translation();
            assert!((center.x-position[0]).hypot(center.z-position[2]) < 0.1);
            assert_eq!(room.physics.wheels[&h].iter().filter(|w| w.grounded).count(), 4);
        }
        first = reopened;
    }

    // A reservation belongs to the account, but an unrelated career's
    // garage checkpoint must survive release and another cold restart.
    let account = identity["profile_id"].as_str().unwrap();
    let (independent, previous) = {
        let mut data = first.data.lock().await;
        let profile = data.profiles.get_mut(account).unwrap();
        let previous = profile.world_resumes[profile.career_id()].clone();
        let mut garage = previous.clone();
        garage.kind = crate::social::world_resume::ResumeKind::Garage;
        garage.garage_id = Some("home".into());
        profile.characters.insert("other".into(), serde_json::from_value(json!({
            "name":"Other driver", "style":"street"
        })).unwrap());
        profile.world_resumes.insert("other".into(), garage.clone());
        (garage, previous)
    };
    let mut stale = command("parking_release");
    stale["revision"] = json!("stale");
    assert!(first.handle(&owner, stale).await.is_err());
    assert_eq!(first.data.lock().await.profiles[account].world_resumes.len(), 2);
    let released = first.handle(&owner, command("parking_release")).await.unwrap();
    assert!(released["parking"]["bay"].is_null());
    assert!(first.handle(&owner, command("parking_return")).await.is_err());
    assert_eq!(first.data.lock().await.profiles[account].world_resumes.len(), 1);
    let path = first.path.clone();
    drop(first);

    let mut cold = server(3, 8);
    cold.accounts = Some(AccountAccess::default());
    cold.path = path;
    let mut data = database::load_or_import(&cold.path.with_extension("sqlite3"), &cold.path).unwrap();
    data.ensure_regional_entry().unwrap();
    assert_eq!(data.regional_entry(), Some(id));
    assert!(data.worlds[&fallback].is_regional_hub());
    assert!(!data.parking.contains_key(&id));
    assert_eq!(data.profiles[account].world_resumes["other"], independent);
    *cold.data.lock().await = data;
    let (player, view, _packets) = test_socket(&cold).await;
    cold.handle(&player, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    cold.handle(&player, enter).await.unwrap();
    cold.spawn(&player, map, "brz").await.unwrap();
    assert!(cold.handle(&player, command("parking_return")).await.is_err());
    cold.publish_for(Some(&player)).await;
    let state: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(state["data"]["current_world_id"], id);
    assert_eq!(state["data"].get("world_resume"), Some(&Value::Null));
    assert_eq!(cold.data.lock().await.profiles[account].world_resumes.len(), 1);
    // Emulate a pre-fix database containing a released location. Recovery
    // must work on load without requiring another parking action.
    let mut legacy = cold.data.lock().await.clone();
    let profile = legacy.profiles.get_mut(account).unwrap();
    let career = profile.career_id().to_owned();
    profile.world_resumes.insert(career.clone(), previous);
    let db = cold.path.with_extension("sqlite3");
    database::save(&db, &legacy).unwrap();
    let restored = database::load_or_import(&db, &cold.path).unwrap();
    assert!(!restored.profiles[account].world_resumes.contains_key(&career));
    assert_eq!(restored.profiles[account].world_resumes["other"], independent);
    cleanup(cold).await;
}

async fn switched_driver() -> (Server, String, Value, usize, Value, String) {
    let (s, player, identity, id, revision) = fixture().await;
    let account = identity["profile_id"].as_str().unwrap();
    let create = |name: &str| json!({"action":"character_create","name":name,"style":"street","body":"female"});
    let reserve = json!({"action":"parking_reserve","world_id":id,"revision":revision});
    s.handle(&player, json!({"action":"world_leave"})).await.unwrap();
    s.handle(&player, create("First driver")).await.unwrap();
    let registered = s.handle(&player, json!({"action":"account_register","login":"parking_careers",
        "password":"a local test parking passphrase","name":"Parking account"})).await.unwrap();
    assert_eq!(registered["profile_id"], account);
    s.data.lock().await.authored.main_world = Some(id);
    join(&s, &player, id).await;
    park(&s, &player, 12., 4.).await;
    assert_eq!(s.handle(&player, reserve).await.unwrap()["parking"]["bay"]["id"], "upper");
    assert!(s.data.lock().await.profiles[account].world_resumes.contains_key(account));
    s.handle(&player, json!({"action":"world_leave"})).await.unwrap();
    let second = s.handle(&player, create("Second driver")).await.unwrap();
    let career = second["profile"]["active_character_id"].as_str().unwrap();
    assert_ne!(career, account);
    join(&s, &player, id).await;
    (s, player, registered, id, revision, career.to_owned())
}

#[tokio::test]
async fn physical_garage_logout_survives_sqlite_and_stays_with_the_selected_career() {
    use crate::social::world_resume::{ResumeKind, Trip, WorldResume};
    let (s, player, identity, _, _, career) = switched_driver().await;
    s.handle(&player, json!({"action":"world_leave"})).await.unwrap();
    let account = identity["profile_id"].as_str().unwrap();
    let (world, first) = {
        let mut data = s.data.lock().await;
        let first = data.profiles[account].world_resumes[account].clone();
        data.ensure_regional_entry().unwrap();
        let world = data.regional_entry().unwrap();
        data.authored.main_world = Some(world);
        (world, first)
    };
    let mut point = WorldResume {
        world_id: world, world_map: "binational_practice".into(), district_id: "world".into(),
        position: [5., 1., 250.], yaw: 0.8, garage_id: None, kind: ResumeKind::Street, revision: 0,
        trip: Some(Trip { vehicle: "brz".into(), copy: 1, parked: Some([4., 1., 275., -1.]) }),
    };
    s.save_location(account, point.clone()).await.unwrap();
    s.save_location(account, point.clone()).await.unwrap();
    let mut stale = point.clone();
    stale.world_map = "another_map".into();
    s.save_location(account, stale).await.unwrap();
    point.revision = 1;
    let cold = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let profile = &cold.profiles[account];
    assert_eq!(profile.world_resumes[account], first);
    assert_eq!(profile.world_resumes[&career], point);
    assert_eq!(cold.world_resume_for(profile), Some(&point));
    let select = |slot: &str| json!({"action":"character_select","character_id":slot});
    assert_eq!(s.handle(&player, select(&career)).await.unwrap()["world_resume"], json!(point));
    assert!(s.handle(&player, select(account)).await.unwrap()["world_resume"].is_null());
    assert_eq!(s.handle(&player, select(&career)).await.unwrap()["world_resume"], json!(point));
    cleanup(s).await;
}

#[tokio::test]
async fn parking_replacement_after_character_switch_retires_only_the_old_bay() {
    let (s, player, identity, id, revision, career) = switched_driver().await;
    let account = identity["profile_id"].as_str().unwrap();
    let reserve = json!({"action":"parking_reserve","world_id":id,"revision":revision});
    park(&s, &player, 12., 0.).await;
    assert_eq!(s.handle(&player, reserve).await.unwrap()["parking"]["bay"]["id"], "lower");
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let positions = &saved.profiles[account].world_resumes;
    assert_eq!(saved.parking[&id][account], "lower");
    assert!(positions[&career].position[1] < 2.);
    assert!(!positions.contains_key(account), "old career still points upstairs");
    cleanup(s).await;
}

#[tokio::test]
async fn parking_shared_career_claim_survives_reconfirmation_and_a_denied_swap() {
    let (s, player, identity, id, revision, career) = switched_driver().await;
    let account = identity["profile_id"].as_str().unwrap();
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let first = s.data.lock().await.profiles[account].world_resumes[account].clone();
    assert_eq!(first.revision, 1);
    park(&s, &player, 12., 4.).await;
    for revision in 1..=2 {
        let reply = s.handle(&player, command("parking_reserve")).await.unwrap();
        assert_eq!(reply["parking"]["bay"]["id"], "upper");
        let data = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
        assert_eq!(data.parking[&id].len(), 1);
        let points = &data.profiles[account].world_resumes;
        assert_eq!(points.len(), 2);
        assert_eq!(points[account], first);
        assert_eq!(points[&career].revision, revision);
        assert!(points[&career].position[1] > 4.);
    }

    // Move the other driver off the marker. The reservation alone must
    // prevent replacement even with a valid, unobstructed parking pose.
    let (other, guest, _) = client(&s, "Lower deck driver").await;
    let guest_id = guest["profile_id"].as_str().unwrap();
    join(&s, &other, id).await;
    park(&s, &other, 12., 0.).await;
    let reply = s.handle(&other, command("parking_reserve")).await.unwrap();
    assert_eq!(reply["parking"]["bay"]["id"], "lower");
    park(&s, &other, -12., 0.).await;
    park(&s, &player, 12., 0.).await;
    let load = || database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let before = load();
    let error = s.handle(&player, command("parking_reserve")).await.unwrap_err();
    assert!(error.contains("reserved"), "{error}");
    let check = |data: &SocialData| {
        assert_eq!(data.parking, before.parking);
        assert_eq!(data.parking[&id][account], "upper");
        assert_eq!(data.parking[&id][guest_id], "lower");
        for owner in [account, guest_id] {
            assert_eq!(data.profiles[owner].world_resumes, before.profiles[owner].world_resumes);
        }
    };
    check(&*s.data.lock().await);
    s.disconnect(&player).await;
    s.disconnect(&other).await;
    let restored = load();
    check(&restored);
    let mut cold = server(3, 8);
    cold.accounts = Some(AccountAccess::default());
    cold.path = s.path.clone();
    *cold.data.lock().await = restored;
    drop(s);

    // Use fresh connections, admitting the lower deck owner first.
    for (login, owner, slot, bay) in [
        (&guest, guest_id, guest_id, "lower"),
        (&identity, account, career.as_str(), "upper"),
    ] {
        let (socket, view, _packets) = test_socket(&cold).await;
        cold.handle(&socket, json!({"action":"identify","token":login["token"]})).await.unwrap();
        join(&cold, &socket, id).await;
        let reply = cold.handle(&socket, command("parking_get")).await.unwrap();
        assert_eq!(reply["parking"]["bay"]["id"], bay);
        cold.publish_for(Some(&socket)).await;
        let state: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
        assert_eq!(state["data"]["current_world_id"], id);
        assert_eq!(state["data"]["world_resume"], json!(before.profiles[owner].world_resumes[slot]));
        if owner == account {
            cold.handle(&socket, json!({"action":"world_leave"})).await.unwrap();
            cold.handle(&socket, json!({"action":"character_select","character_id":account})).await.unwrap();
            join(&cold, &socket, id).await;
            cold.publish_for(Some(&socket)).await;
            let state: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
            assert_eq!(state["data"]["world_resume"], json!(first));
        }
    }
    cleanup(cold).await;
}

#[tokio::test]
async fn parking_old_runtime_refuses_moved_marker_but_allows_release() {
    let (s, driver, identity, id, revision) = fixture().await;
    let account = identity["profile_id"].as_str().unwrap();
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let mut edit = garage();
    edit["authored_layout"]["objects"][0]["name"] = json!("Renamed");
    {
        let mut data = s.data.lock().await;
        data.authored.main_world = Some(id);
        data.authored.documents.insert(id, edit.clone());
    }
    park(&s, &driver, 12., 0.).await;
    s.handle(&driver, command("parking_reserve")).await.unwrap();
    // A legacy shared document is authoritative only until this room has
    // its own save. Rejoining must use the same precedence as admission.
    {
        let mut data = s.data.lock().await;
        data.authored.documents.remove(&id);
        let mut legacy = garage();
        legacy["authored_layout"]["objects"][0]["position"][0] = json!(32.);
        data.saved_maps.insert("road_precision".into(), legacy);
    }
    assert!(s.handle(&driver, command("parking_reserve")).await.unwrap_err().contains("Rejoin"));
    s.data.lock().await.authored.documents.insert(id, edit.clone());
    s.handle(&driver, command("parking_reserve")).await.unwrap();
    let before = s.data.lock().await.profiles[account].world_resumes.clone();
    // Same stable bay, different saved placement. A reconnect lease still
    // references the old room and supplies its otherwise valid revision.
    for (path, replacement) in [
        ("/authored_layout/objects/0/yaw", json!(0.)),
        ("/authored_layout/objects/0/size/0", json!(2.5)),
        ("/layout/origin/0", json!(1)),
        ("/authored_layout/objects/0/position/0", json!(22.)),
    ] {
        let mut changed = edit.clone();
        *changed.pointer_mut(path).unwrap() = replacement;
        s.data.lock().await.authored.documents.insert(id, changed);
        let denied = s.handle(&driver, command("parking_reserve")).await.unwrap_err();
        assert!(denied.contains("Rejoin"), "{path}: {denied}");
        assert_eq!(s.data.lock().await.profiles[account].world_resumes, before);
    }
    park(&s, &driver, -12., 0.).await;
    assert!(s.handle(&driver, command("parking_return")).await.unwrap_err().contains("Rejoin"));
    let runtime = s.runtime(&driver).await.unwrap();
    {
        let room = runtime.lock().await;
        assert!(room.physics.bodies[room.physics.vehicles[&driver].body].translation().x < -11.);
    }
    s.handle(&driver, command("parking_release")).await.unwrap();
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    assert!(!saved.parking.contains_key(&id));
    assert!(saved.profiles[account].world_resumes.is_empty());
    cleanup(s).await;
}

#[tokio::test]
async fn parking_saved_edit_over_shared_map_keeps_other_world_and_legacy_source() {
    let s = alpha_server();
    let (editor, identity, _) = client(&s, "Editor").await;
    mode(&s, &editor, "editor", "brz").await;
    let target = world(&s, &editor, "Drive", "", true).await;
    let other = world(&s, &editor, "Legacy", "", true).await;
    let owner = identity["profile_id"].as_str().unwrap();
    let original = garage();
    {
        let mut data = s.data.lock().await;
        data.saved_maps.insert("road_precision".into(), original.clone());
        for id in [target, other] {
            assert_eq!(data.world_document(id, "road_precision"), Some(&original));
            data.parking.entry(id).or_default().insert(owner.into(), "lower".into());
        }
        let profile = data.profiles.get_mut(owner).unwrap();
        profile.world_resumes.insert(profile.career_id().to_owned(), crate::social::world_resume::WorldResume {
            trip: None,
            world_id: target, world_map: "road_precision".into(), district_id: "world".into(),
            position: [12., 0.8, 0.], yaw: std::f32::consts::FRAC_PI_2, garage_id: None,
            kind: crate::social::world_resume::ResumeKind::Parking, revision: 1,
        });
    }
    let mut moved = original.clone();
    moved["authored_layout"]["objects"][0]["position"][0] = json!(22.);
    s.handle(&editor, json!({"action":"editor_apply","world_id":target,"document":moved})).await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    assert_eq!(saved.world_document(other, "road_precision"), Some(&original));
    assert_eq!(saved.world_document(target, "road_precision"), Some(&moved));
    assert_eq!(saved.parking[&target][owner], "lower");
    assert_eq!(saved.parking[&other][owner], "lower");
    assert!(saved.profiles[owner].world_resumes.is_empty(), "old shared-map pose survived");
    cleanup(s).await;
}

#[tokio::test]
async fn parking_saved_edit_over_stock_retires_changed_deck_but_preserves_renamed_bay() {
    use crate::social::world_resume::{ResumeKind, WorldResume};
    let s = alpha_server();
    let (editor, identity, _) = client(&s, "Editor").await;
    let (_, visitor, _) = client(&s, "Visitor").await;
    mode(&s, &editor, "editor", "brz").await;
    let map = "binational_practice";
    let id = s.handle(&editor, json!({"action":"world_create","name":"Stock",
        "map":map,"listed":true})).await.unwrap()["world_id"].as_u64().unwrap() as usize;
    let owner = identity["profile_id"].as_str().unwrap();
    let guest = visitor["profile_id"].as_str().unwrap();
    let mut doc: Value = serde_json::from_str(include_str!(
        "../../assets/blocks/binational_practice_colliders.json")).unwrap();
    // Retain the installed pavement under the first two bays. A third
    // marker on another road survives unchanged, without its road.
    let (_, third, _) = client(&s, "Third").await;
    let third = third["profile_id"].as_str().unwrap();
    let markers = doc["authored_layout"]["objects"].as_array_mut().unwrap();
    let road = markers.iter().find(|m| m["id"] == "bin-mid-city-0").unwrap().clone();
    let unsupported = markers.iter().find(|m| m["piece"] == "parking-bay"
        && !m["id"].as_str().unwrap().starts_with("curb-park-bin-mid-city-0-")).unwrap().clone();
    markers.retain(|m| m["piece"] == "parking-bay");
    markers.truncate(2);
    markers.push(unsupported);
    let mut expected = Vec::new();
    {
        let mut data = s.data.lock().await;
        assert!(data.world_document(id, map).is_none());
        for (actor, marker) in [owner, guest, third].into_iter().zip(markers.iter()) {
            let bay = marker["id"].as_str().unwrap().to_owned();
            data.parking.entry(id).or_default().insert(actor.into(), bay.clone());
            let profile = data.profiles.get_mut(actor).unwrap();
            let mut position: [f32; 3] = serde_json::from_value(marker["position"].clone()).unwrap();
            position[1] += 0.8;
            let checkpoint = WorldResume {
                trip: None,
                world_id: id, world_map: map.into(), district_id: "world".into(), position,
                yaw: (marker["yaw"].as_f64().unwrap() as f32).to_radians(),
                garage_id: None, kind: ResumeKind::Parking, revision: 1,
            };
            expected.push((bay, checkpoint.clone()));
            profile.world_resumes.insert(profile.career_id().to_owned(), checkpoint);
        }
    }
    markers[0]["position"][1] = json!(markers[0]["position"][1].as_f64().unwrap() + 4.);
    markers[1]["name"] = json!("Visitor bay");
    markers.push(road);
    s.handle(&editor, json!({"action":"editor_apply","world_id":id,"document":doc})).await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    assert_eq!(saved.world_document(id, map), Some(&doc));
    assert_eq!(saved.parking[&id][owner], expected[0].0);
    assert_eq!(saved.parking[&id][guest], expected[1].0);
    let visitor = &saved.profiles[guest];
    assert_eq!(visitor.world_resumes[visitor.career_id()], expected[1].1);
    assert!(saved.profiles[owner].world_resumes.is_empty(), "old stock deck survived");
    assert_eq!(saved.parking[&id][third], expected[2].0);
    assert!(saved.profiles[third].world_resumes.is_empty(), "unsupported stock bay retained coordinates");
    cleanup(s).await;
}

async fn retained_upper_driver() -> (Server, String, Value, usize, Value) {
    let mut s = alpha_server();
    s.accounts = Some(AccountAccess::default());
    let (editor, editor_id, _) = client(&s, "Editor").await;
    s.handle(&editor, json!({"action":"account_register","login":"deck_editor",
        "password":"test parking editor passphrase","name":"Editor"})).await.unwrap();
    s.staff.worlds.insert(editor_id["profile_id"].as_str().unwrap().into());
    let (driver, identity, _) = client(&s, "Driver").await;
    mode(&s, &editor, "editor", "brz").await;
    let id = world(&s, &editor, "Deck", "", true).await;
    let actor = identity["profile_id"].as_str().unwrap();
    let doc = garage();
    {
        let mut data = s.data.lock().await;
        data.authored.documents.insert(id, doc.clone());
        data.authored.main_world = Some(id);
    }
    join(&s, &driver, id).await;
    park(&s, &driver, 12., 4.).await;
    let revision = s.handle(&driver, json!({"action":"parking_get","world_id":id})).await
        .unwrap()["parking"]["revision"].clone();
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    s.handle(&driver, command("parking_reserve")).await.unwrap();
    assert!(!s.data.lock().await.profiles[actor].world_resumes.is_empty());
    s.disconnect(&driver).await;
    (s, editor, identity, id, revision)
}

#[tokio::test]
async fn parking_retained_driver_cannot_restore_removed_support_after_saved_edit() {
    let (mut s, editor, identity, id, revision) = retained_upper_driver().await;
    let actor = identity["profile_id"].as_str().unwrap();
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let mut doc = garage();
    doc["authored_layout"]["objects"].as_array_mut().unwrap().retain(|o| o["id"] != "slab");
    s.handle(&editor, json!({"action":"editor_apply","world_id":id,"document":doc})).await.unwrap();
    let (back, _, _rx) = test_socket(&s).await;
    s.handle(&back, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    let view = s.handle(&back, command("parking_get")).await.unwrap();
    assert_eq!(view["parking"]["revision"], revision);
    assert_eq!(view["parking"]["bay"]["id"], "upper");
    // Settle on the old physical deck, which is still present in this lease.
    park(&s, &back, 12., 4.).await;
    let result = s.handle(&back, command("parking_reserve")).await;
    assert!(result.unwrap_err().contains("no parking surface"));
    park(&s, &back, -12., 0.).await;
    assert!(s.handle(&back, command("parking_return")).await.unwrap_err().contains("no parking surface"));
    let runtime = s.runtime(&back).await.unwrap();
    {
        let room = runtime.lock().await;
        assert!(room.physics.bodies[room.physics.vehicles[&back].body].translation().x < -11.);
    }
    let path = s.path.clone();
    let load = || database::load_or_import(&path.with_extension("sqlite3"), &path).unwrap();
    let saved = load();
    assert_eq!(saved.parking[&id][actor], "upper");
    assert!(saved.profiles[actor].world_resumes.is_empty());
    s.handle(&back, command("parking_release")).await.unwrap();
    assert!(!load().parking.contains_key(&id));
    park(&s, &back, 12., 0.).await;
    let lower = s.handle(&back, command("parking_reserve")).await.unwrap();
    assert_eq!(lower["parking"]["bay"]["id"], "lower");
    let saved = load();
    assert_eq!(saved.parking[&id][actor], "lower");
    assert_eq!(saved.profiles[actor].world_resumes.len(), 1);
    // Repairing the slab in a preview or a failed save must not change the
    // retained room. Keep the original SQLite file available for readback.
    let repair = garage();
    let save_repair = || json!({"action":"editor_apply","world_id":id,"document":repair});
    s.handle(&editor, json!({"action":"editor_apply","document":repair})).await.unwrap();
    park(&s, &back, 12., 4.).await;
    assert!(s.handle(&back, command("parking_reserve")).await.unwrap_err().contains("no parking surface"));
    assert_eq!(s.handle(&editor, save_repair()).await.unwrap_err(), "Save when the target world is empty.");
    s.disconnect(&back).await;
    // A database file cannot be the parent directory of another SQLite file.
    s.path = path.with_extension("sqlite3").join("unwritable.json");
    let failed = s.handle(&editor, save_repair()).await;
    s.path = path.clone();
    assert_eq!(failed.unwrap_err(), "Could not commit the player database.");
    let (back, _, _rx) = test_socket(&s).await;
    s.handle(&back, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    park(&s, &back, 12., 4.).await;
    assert_eq!(s.data.lock().await.authored.documents[&id], saved.authored.documents[&id]);
    assert!(s.handle(&back, command("parking_reserve")).await.unwrap_err().contains("no parking surface"));
    assert_eq!(load().profiles[actor].world_resumes, saved.profiles[actor].world_resumes);

    s.disconnect(&back).await;
    s.handle(&editor, save_repair()).await.unwrap();
    let (back, _, _rx) = test_socket(&s).await;
    s.handle(&back, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    park(&s, &back, 12., 4.).await;

    assert_eq!(load().parking[&id][actor], "lower");
    let upper = s.handle(&back, command("parking_reserve")).await.unwrap();
    assert_eq!(upper["parking"]["bay"]["id"], "upper");
    park(&s, &back, -12., 0.).await;
    let returned = s.handle(&back, command("parking_return")).await.unwrap();
    assert_eq!(returned["parking"]["bay"]["id"], "upper");
    let restored = load();
    assert_eq!(restored.parking[&id][actor], "upper");
    let checkpoint = restored.profiles[actor].world_resumes.values().next().unwrap();
    let room = runtime.lock().await;
    let pos = room.physics.bodies[room.physics.vehicles[&back].body].translation();
    assert!((pos.x - 12.).abs() < 0.05 && pos.y > 4.);
    assert!((pos.y - checkpoint.position[1]).abs() < 0.05);
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
async fn parking_retained_driver_requires_wheel_support_on_the_saved_deck() {
    let (s, editor, identity, id, revision) = retained_upper_driver().await;
    let mut doc = garage();
    let slab = doc["authored_layout"]["objects"].as_array_mut().unwrap().iter_mut()
        .find(|o| o["id"] == "slab").unwrap();
    // A narrow beam keeps the marker center at the same elevation. The
    // BRZ wheels straddle it. The old retained room still has the full deck.
    slab["size"][2] = json!(0.45);
    s.handle(&editor, json!({"action":"editor_apply","world_id":id,"document":doc})).await.unwrap();
    let (back, _, _rx) = test_socket(&s).await;
    s.handle(&back, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    park(&s, &back, -12., 0.).await;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    assert_eq!(s.handle(&back, command("parking_get")).await.unwrap()["parking"]["bay"]["id"], "upper");
    assert!(s.handle(&back, command("parking_return")).await.is_err(), "retained BRZ returned to a beam narrower than its track");
    let runtime = s.runtime(&back).await.unwrap();
    {
        let room = runtime.lock().await;
        assert!(room.physics.bodies[room.physics.vehicles[&back].body].translation().x < -11.);
    }
    park(&s, &back, 12., 4.).await;
    assert!(s.handle(&back, command("parking_reserve")).await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn parking_retained_driver_checks_saved_overhead_obstructions() {
    let (s, editor, identity, id, revision) = retained_upper_driver().await;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let actor = identity["profile_id"].as_str().unwrap();
    let load = || database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    // The last two edits keep the beam's centre outside the bay. Turn
    // its long axis across the parked car, then parallel to the bay end.
    for (x, height, width, depth, yaw, blocked) in [
        (12., 5., 4., 4., 0., true),
        (12., 8., 4., 4., 0., false),
        (15.8, 5., 0.18, 6., 90., true),
        (15.8, 5., 0.18, 6., 0., false),
    ] {
        let mut doc = garage();
        doc["authored_layout"]["objects"].as_array_mut().unwrap().push(json!({
            "id":"overhead","name":"Overhead beam","piece":"garage-apron","position":[x,height,0],
            "size":[width,0.15,depth],"yaw":yaw,"color":"#646966","locked":false,"solid":true,
            "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]
        }));
        s.handle(&editor, json!({"action":"editor_apply","world_id":id,"document":doc})).await.unwrap();
        let (back, _, _rx) = test_socket(&s).await;
        s.handle(&back, json!({"action":"identify","token":identity["token"]})).await.unwrap();
        park(&s, &back, -12., 0.).await;
        assert_eq!(s.handle(&back, command("parking_get")).await.unwrap()["parking"]["bay"]["id"], "upper");
        let before = load();
        let result = s.handle(&back, command("parking_return")).await;
        if blocked {
            assert!(result.unwrap_err().contains("blocked"));
            let runtime = s.runtime(&back).await.unwrap();
            let room = runtime.lock().await;
            assert!(room.physics.bodies[room.physics.vehicles[&back].body].translation().x < -11.);
            drop(room);
            park(&s, &back, 12., 4.).await;
            assert!(s.handle(&back, command("parking_reserve")).await.unwrap_err().contains("blocked"));
            let after = load();
            assert_eq!(after.parking[&id][actor], "upper");
            assert_eq!(after.profiles[actor].world_resumes, before.profiles[actor].world_resumes);
        } else {
            assert_eq!(result.unwrap()["parking"]["bay"]["id"], "upper");
        }
        s.disconnect(&back).await;
    }
    cleanup(s).await;
}

#[tokio::test]
async fn parking_retained_drivers_release_blocked_bay_before_new_owner_claims_it() {
    let (s, editor, first, id, revision) = retained_upper_driver().await;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let first_actor = first["profile_id"].as_str().unwrap();
    let mut blocked = garage();
    blocked["authored_layout"]["objects"].as_array_mut().unwrap().push(json!({
        "id":"overhead","name":"Overhead beam","piece":"garage-apron","position":[12.,5.,0],
        "size":[4.,0.15,4.],"yaw":0,"color":"#646966","locked":false,"solid":true,
        "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]
    }));
    s.handle(&editor, json!({"action":"editor_apply","world_id":id,"document":blocked})).await.unwrap();
    let (owner, _, _rx) = test_socket(&s).await;
    s.handle(&owner, json!({"action":"identify","token":first["token"]})).await.unwrap();
    park(&s, &owner, -12., 0.).await;
    assert_eq!(s.handle(&owner, command("parking_get")).await.unwrap()["parking"]["bay"]["id"], "upper");
    assert!(s.handle(&owner, command("parking_return")).await.unwrap_err().contains("blocked"));
    s.handle(&owner, command("parking_release")).await.unwrap();
    s.handle(&owner, json!({"action":"world_leave"})).await.unwrap();

    // The local alpha Free Drive room has one seat. Hand it over normally.
    let (guest, second, _guest_rx) = client(&s, "Guest").await;
    let second_actor = second["profile_id"].as_str().unwrap();
    join(&s, &guest, id).await;
    park(&s, &guest, 12., 4.).await;
    let parking = s.handle(&guest, json!({"action":"parking_get","world_id":id})).await.unwrap();
    assert!(parking["parking"]["bay"].is_null());
    let blocked_claim = json!({"action":"parking_reserve","world_id":id,"revision":parking["parking"]["revision"]});
    assert!(s.handle(&guest, blocked_claim).await.unwrap_err().contains("blocked"));
    let load = || database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let released = load();
    assert!(!released.parking.contains_key(&id));
    assert!(released.profiles[first_actor].world_resumes.is_empty());
    assert!(released.profiles[second_actor].world_resumes.is_empty());
    s.disconnect(&guest).await;
    s.disconnect(&owner).await;

    s.handle(&editor, json!({"action":"editor_apply","world_id":id,"document":garage()})).await.unwrap();
    // Reopen the saved world on the same local two-driver server used by
    // the regional return test. Both accounts must explicitly join it.
    let path = s.path.clone();
    drop(s);
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    s.path = path;
    let load = || database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    *s.data.lock().await = load();
    let (new_owner, _, _packets) = test_socket(&s).await;
    s.handle(&new_owner, json!({"action":"identify","token":second["token"]})).await.unwrap();
    join(&s, &new_owner, id).await;
    let parking = s.handle(&new_owner, json!({"action":"parking_get","world_id":id})).await.unwrap();
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":parking["parking"]["revision"]});
    park(&s, &new_owner, 12., 4.).await;
    assert_eq!(s.handle(&new_owner, command("parking_reserve")).await.unwrap()["parking"]["bay"]["id"], "upper");
    park(&s, &new_owner, -12., 0.).await;
    let claimed = load();
    assert_eq!(claimed.parking[&id].len(), 1);
    assert_eq!(claimed.parking[&id][second_actor], "upper");
    let resume = &claimed.profiles[second_actor].world_resumes;
    assert_eq!(resume[claimed.profiles[second_actor].career_id()].world_id, id);

    let (former, _, _former_rx) = test_socket(&s).await;
    s.handle(&former, json!({"action":"identify","token":first["token"]})).await.unwrap();
    join(&s, &former, id).await;
    assert!(s.handle(&former, command("parking_return")).await.is_err());
    park(&s, &former, 12., 4.).await;
    assert!(s.handle(&former, command("parking_reserve")).await.unwrap_err().contains("reserved"));
    park(&s, &former, -22., 0.).await;
    assert_eq!(s.handle(&new_owner, command("parking_return")).await.unwrap()["parking"]["bay"]["id"], "upper");
    let restored = load();
    assert_eq!(restored.parking[&id], claimed.parking[&id]);
    assert!(restored.profiles[first_actor].world_resumes.is_empty());
    cleanup(s).await;
}

#[tokio::test]
async fn parking_release_rollback_and_overlapping_guest_claim_preserve_one_owner() {
    use crate::social::world_resume::ResumeKind;
    let (mut s, owner, first, id, revision) = fixture().await;
    let command = |action: &str| json!({"action":action,"world_id":id,"revision":revision});
    let first_id = first["profile_id"].as_str().unwrap();
    s.data.lock().await.authored.main_world = Some(id);
    park(&s, &owner, 12., 4.).await;
    s.handle(&owner, command("parking_reserve")).await.unwrap();
    park(&s, &owner, -12., 0.).await;
    let (guest, second, _rx) = client(&s, "Second driver").await;
    let second_id = second["profile_id"].as_str().unwrap();
    join(&s, &guest, id).await;
    park(&s, &guest, 12., 4.).await;

    let path = s.path.clone();
    let load = || database::load_or_import(&path.with_extension("sqlite3"), &path).unwrap();
    let before = load();
    let original = &before.profiles[first_id].world_resumes;
    assert_eq!(original[before.profiles[first_id].career_id()].kind, ResumeKind::Parking);
    s.path = path.with_extension("sqlite3").join("unwritable.json");
    let failed = s.handle(&owner, command("parking_release")).await;
    s.path = path.clone();
    assert_eq!(failed.unwrap_err(), "Could not commit the player database.");
    assert!(s.handle(&guest, command("parking_reserve")).await.unwrap_err().contains("reserved"));
    let check_original = |data: &SocialData| {
        assert_eq!(data.parking[&id], before.parking[&id]);
        assert_eq!(&data.profiles[first_id].world_resumes, original);
        assert!(data.profiles[second_id].world_resumes.is_empty());
    };
    check_original(&*s.data.lock().await);
    check_original(&load());

    // The ordinary request lock serializes these. A claim reaching it first
    // must be denied, then succeeds on retry once the release has committed.
    let (claim, release) = tokio::join!(
        s.handle(&guest, command("parking_reserve")),
        s.handle(&owner, command("parking_release")),
    );
    assert!(release.unwrap()["parking"]["bay"].is_null());
    let claimed = match claim {
        Ok(response) => response,
        Err(error) => {
            assert!(error.contains("reserved"), "{error}");
            s.handle(&guest, command("parking_reserve")).await.unwrap()
        }
    };
    assert_eq!(claimed["parking"]["bay"]["id"], "upper");
    let check_new = |data: &SocialData| {
        assert_eq!(data.parking[&id].len(), 1);
        assert_eq!(data.parking[&id][second_id], "upper");
        assert!(data.profiles[first_id].world_resumes.is_empty());
        let new = &data.profiles[second_id];
        let checkpoint = &new.world_resumes[new.career_id()];
        assert_eq!(checkpoint.world_id, id);
        assert_eq!(checkpoint.kind, ResumeKind::Parking);
        assert!(checkpoint.position[1] > 4.);
    };
    check_new(&*s.data.lock().await);
    check_new(&load());
    cleanup(s).await;
}

#[tokio::test]
async fn regional_mid_city_seam_drive_parks_and_restores_after_reconnect() {
    const MAP: &str = "binational_practice";
    const BAY: &str = "curb-park-bin-mid-city-0-2-4";
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    s.data.lock().await.ensure_regional_entry().unwrap();
    let world = s.data.lock().await.regional_entry().unwrap();
    s.data.lock().await.authored.main_world = Some(world);
    let (p, _, mut messages) = test_socket(&s).await;
    let identity = s.handle(&p, json!({"action":"identify","name":"District driver"})).await.unwrap();
    let account = identity["profile_id"].as_str().unwrap();
    let paint = "#186a8c";
    {
        let mut data = s.data.lock().await;
        let profile = data.profiles.get_mut(account).unwrap();
        profile.progression.hero_loadouts.entry("brz".into()).or_default().body = paint.into();
    }
    let joined = s.handle(&p,json!({"action":"world_join","world_id":world,"garage_departure":"mid-city"})).await.unwrap();
    assert_eq!(joined["garage_departure"],"mid-city");
    s.spawn_for_departure(&p,MAP,"brz",Some("mid-city")).await.unwrap();
    s.handle(&p,json!({"action":"garage_departure_finish","world_id":world,"garage_departure":"mid-city","entered":true})).await.unwrap();
    let runtime = s.runtime(&p).await.unwrap();
    let (revision, bay, yaw) = {
        let r = runtime.lock().await;
        let m = r.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap()
            .objects.iter().find(|o| o.id == BAY).unwrap();
        assert_eq!(r.game.entities[&p].appearance.body,paint);
        (r.physics.map_revision().unwrap().to_owned(),m.position,m.yaw)
    };
    // This regression starts the driving leg on an installed road, east
    // of the 512 m boundary. No pose corrections after this setup point.
    park_at(&s,&p,[516.,30.65,bay[2]],yaw).await;
    let mut r = runtime.lock().await;
    while messages.try_recv().is_ok() {}
    r.enable_retained_land(&p);
    let setup: Value = serde_json::from_str(&messages.try_recv().unwrap()).unwrap();
    assert_eq!(setup["regional_land"]["sequence"],0);
    let h = r.physics.vehicles[&p].body;
    r.physics.vehicles.get_mut(&p).unwrap().powertrain.engine_requested = true;
    let mut destination_order = None;
    let mut stop = 0;
    for tick in 1..=2400 {
        let body = &r.physics.bodies[h];
        let pos = *body.translation();
        let forward = body.rotation() * Vector::z();
        let speed = body.linvel().dot(&forward);
        let ahead = pos.x - bay[0];
        if ahead.abs() < 0.95 && body.linvel().norm() < 0.35 {
            stop = tick;
            break;
        }
        let desired = (ahead.max(0.) * 0.85).min(6.);
        let v = r.physics.vehicles.get_mut(&p).unwrap();
        v.throttle = if desired > 0.3 { (0.12 + 0.34 * (desired - speed)).clamp(0., 0.75) } else { 0. };
        v.brake = ((speed - desired) * 0.7).clamp(0., 1.);
        v.steer = (0.18 * (pos.z - bay[2]) + 0.9 * forward.z).clamp(-0.35, 0.35);
        r.physics.step(SIMULATION_DT);
        r.update_regional_land(Some(&p));
        if destination_order.is_none() && r.physics.bodies[h].translation().x<512. {
            let delta: Value = serde_json::from_str(&messages.try_recv().unwrap()).unwrap();
            assert_eq!(delta["type"],"regional_land");
            assert_eq!(delta["world_id"],world);
            assert_eq!(delta["map_revision"],revision);
            assert_eq!(delta["sequence"],1);
            // This westbound delta can evict tiles without adding any.
            // Compare the ordered destination against the complete installed map.
            let layout = r.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
            let window = |cx: i32| -> Vec<&str> {
                layout.objects.iter().filter(|o| o.piece == "terrain-grid" && o.id.starts_with("binational-land-")
                    && [(0,cx),(2,-1)].iter().all(|&(axis,center)| {
                        let half = o.size[axis] / 2.;
                        ((o.position[axis]-half)/512.).floor() as i32 <= center + 9 &&
                        ((o.position[axis]+half)/512.).floor() as i32 >= center - 9
                    })).map(|o|o.id.as_str()).collect()
            };
            let before = window(1);
            let after = window(0);
            assert_ne!(before,after);
            assert_eq!(delta["order"],json!(after));
            let additions: Vec<_>=delta["added"].as_array().unwrap().iter().map(|o|o["id"].as_str().unwrap()).collect();
            assert_eq!(additions,after.iter().copied().filter(|id|!before.contains(id)).collect::<Vec<_>>());
            println!("DISTRICT_SEAM tick={tick} tiles_before={} tiles_after={} added={}",before.len(),after.len(),additions.len());
            destination_order = Some(delta["order"].clone());
        }
    }
    let destination_order = destination_order.expect("driver must cross the sector seam");
    assert!(stop>0,"failed to reach bay: {:?}",r.physics.bodies[h].translation());
    assert!(r.physics.wheels[&h].iter().all(|w| w.grounded));
    let parked_pose = *r.physics.bodies[h].position();
    drop(r);
    let command = |action:&str| json!({"action":action,"world_id":world,"revision":revision});
    assert_eq!(s.handle(&p,command("parking_reserve")).await.unwrap()["parking"]["bay"]["id"],BAY);
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let profile = &saved.profiles[account];
    let checkpoint = &profile.world_resumes[profile.career_id()];
    assert!(checkpoint.for_world(world, MAP));
    assert_eq!(checkpoint.kind, crate::social::world_resume::ResumeKind::Parking);
    assert_eq!(saved.parking[&world][account], BAY);
    assert!((checkpoint.position[0] - bay[0]).hypot(checkpoint.position[2] - bay[2]) < 0.1);
    // Simulate a held input at the exact disconnect. No physics step may
    // carry that last request into either replacement connection.
    {
        let mut r = runtime.lock().await;
        let packet: crate::state::InputPacket = serde_json::from_value(json!({
            "type":"input","seq":77,"dt":SIMULATION_DT,"throttle":0.8,"steer":0.3,
            "brake":0.2,"handbrake":1.0,"vehicleMask":0,"playerMask":0
        })).unwrap();
        r.physics.apply_player_input_packet(&p, &packet);
        r.game.entities.get_mut(&p).unwrap().last_packet = Some(packet);
        assert!(r.physics.vehicles[&p].throttle > 0.);
    }
    // A socket loss preserves the parked car. Negotiate streaming before
    // identify so the replacement receives its destination window before spawn_ready.
    s.disconnect(&p).await;
    let (retained, _, mut packets) = test_socket(&s).await;
    s.connections.lock().await[&retained].frame.regional_land.store(true, std::sync::atomic::Ordering::Relaxed);
    let login = s.handle(&retained,json!({"action":"identify","token":identity["token"]})).await.unwrap();
    assert_eq!(login["profile_id"],account);
    let mut window_ready = false;
    let mut car_ready = false;
    let mut preserved = false;
    while let Ok(packet) = packets.try_recv() {
        let packet: Value = serde_json::from_str(&packet).unwrap();
        match packet["type"].as_str() {
            Some("regional_land") => {
                assert_eq!(packet["world_id"],world);
                assert_eq!(packet["map_revision"],revision);
                assert_eq!(packet["sequence"],1);
                assert_eq!(packet["order"],destination_order);
                window_ready = true;
            }
            Some("spawn_ready") => {
                assert!(window_ready, "the parked sector must arrive before the retained car");
                assert_eq!(packet["player_id"],retained);
                assert_eq!(packet["newly_spawned"],false);
                assert_eq!(packet["vehicle"],"brz");
                car_ready = true;
            }
            Some("session_restored") => preserved = packet["preserved"] == true,
            _ => {}
        }
    }
    assert!(car_ready && preserved);
    {
        let r = runtime.lock().await;
        assert!(!r.physics.vehicles.contains_key(&p));
        assert_eq!(r.physics.vehicles[&retained].body,h);
        let car = &r.physics.vehicles[&retained];
        assert_eq!([car.throttle, car.steer, car.brake, car.handbrake], [0.; 4]);
        assert!(r.game.entities[&retained].last_packet.is_none());
        assert_eq!(*r.physics.bodies[h].position(),parked_pose);
        assert_eq!(r.game.entities[&retained].appearance.body,paint);
    }
    assert_eq!(s.handle(&retained,command("parking_get")).await.unwrap()["parking"]["bay"]["id"],BAY);
    println!("PARKED_RECONNECT bay={BAY} retained_tiles={} same_body=true",destination_order.as_array().unwrap().len());
    // Explicit quit releases the lease; keep the separate saved-bay restore below.
    s.handle(&retained,json!({"action":"world_leave"})).await.unwrap();
    s.disconnect(&retained).await;
    let (next,_,_) = test_socket(&s).await;
    assert_ne!(next,p);
    let identified = s.handle(&next,json!({"action":"identify","token":identity["token"]})).await.unwrap();
    assert_eq!(identified["profile_id"],account);
    s.handle(&next,json!({"action":"world_join","world_id":world})).await.unwrap();
    s.spawn(&next,MAP,"brz").await.unwrap();
    assert_eq!(s.handle(&next,command("parking_get")).await.unwrap()["parking"]["bay"]["id"],BAY);
    // A fresh spawn has not had a simulation tick yet. Exercise the actual
    // stopped-and-grounded gate before asking to return to the saved bay.
    {
        let room = s.runtime(&next).await.unwrap();
        let mut room = room.lock().await;
        for _ in 0..24 { room.physics.step(SIMULATION_DT); }
        let spawn_body = room.physics.vehicles[&next].body;
        assert!(room.physics.wheels[&spawn_body].iter().all(|wheel| wheel.grounded));
    }
    s.handle(&next,command("parking_return")).await.unwrap();
    let room = s.runtime(&next).await.unwrap();
    let mut r = room.lock().await;
    assert_eq!(r.game.room_id,world);
    assert_eq!(r.game.entities[&next].vehicle_id.as_deref(),Some("brz"));
    assert_eq!(r.game.entities[&next].appearance.body,paint);
    let car = &r.physics.vehicles[&next];
    assert_eq!([car.throttle, car.steer, car.brake, car.handbrake], [0.; 4]);
    assert!(r.game.entities[&next].last_packet.is_none());
    for _ in 0..20 { r.physics.step(SIMULATION_DT); }
    let h = r.physics.vehicles[&next].body;
    let pos = r.physics.bodies[h].translation();
    assert!((pos.x-bay[0]).hypot(pos.z-bay[2])<0.1);
    assert!(r.physics.wheels[&h].iter().all(|w| w.grounded));
    println!("DISTRICT_TRIP map={MAP} bay={BAY} seam_x=512 stop_tick={stop} restored=({:.3},{:.3})",pos.x,pos.z);
    drop(r);
    cleanup(s).await;
}

#[tokio::test]
async fn regional_garage_departure_drives_from_installed_spawn_to_next_window() {
    let s = server(3, 8);
    s.data.lock().await.ensure_regional_entry().unwrap();
    let world = s.data.lock().await.regional_entry().unwrap();
    let (driver, _, mut packets) = test_socket(&s).await;
    s.handle(&driver, json!({"action":"identify","name":"Deck driver"})).await.unwrap();
    let token = "first-district-trip";
    s.handle(&driver, json!({"action":"world_join","world_id":world,"garage_departure":token})).await.unwrap();
    s.spawn_for_departure(&driver, "binational_practice", "brz", Some(token)).await.unwrap();
    s.handle(&driver, json!({"action":"garage_departure_finish","world_id":world,
        "garage_departure":token,"entered":true})).await.unwrap();

    let runtime = s.runtime(&driver).await.unwrap();
    let mut room = runtime.lock().await;
    let map = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
    let deck = map.objects.iter().find(|o| o.id == "bi-internacional-deck-0").unwrap();
    assert_eq!(deck.yaw, 0.);
    let route: Vec<_> = deck.terrain.as_ref().unwrap().points.chunks_exact(2).map(|row| {
        let point = |axis: usize| deck.position[axis] + 0.5*(row[0][axis]+row[1][axis])*deck.size[axis];
        (point(0), point(2))
    }).collect();
    assert!(route.windows(2).all(|w| w[1].0 > w[0].0));
    let handle = room.physics.vehicles[&driver].body;
    let start = *room.physics.bodies[handle].translation();
    let spawn = map.spawns.as_ref().unwrap().iter().find(|p| p.id == "spawn-internacional-deck").unwrap();
    assert!((start.x-spawn.position[0]).hypot(start.z-spawn.position[2]) < 0.1);
    let seam = ((start.x / 512.).floor()+1.)*512.;
    assert!(route.last().unwrap().0 > seam + 3.);
    while packets.try_recv().is_ok() {}
    room.enable_retained_land(&driver);
    let setup: Value = serde_json::from_str(&packets.try_recv().unwrap()).unwrap();
    assert_eq!(setup["regional_land"]["sequence"],0);
    let revision = room.physics.map_revision().unwrap().to_owned();
    room.physics.vehicles.get_mut(&driver).unwrap().powertrain.engine_requested = true;
    let mut reached = false;
    for tick in 1..=2600 {
        let body = &room.physics.bodies[handle];
        let pos = body.translation();
        let forward = body.rotation()*Vector::z();
        let target_x = (pos.x+9.).min(route.last().unwrap().0);
        let window = route.windows(2).find(|w| w[1].0 >= target_x).unwrap();
        let [(ax,az),(bx,bz)] = [window[0],window[1]];
        let target_z = az+(bz-az)*(target_x-ax)/(bx-ax);
        let error = forward.x.atan2(forward.z) - (target_x-pos.x).atan2(target_z-pos.z);
        let speed = body.linvel().dot(&forward);
        let v = room.physics.vehicles.get_mut(&driver).unwrap();
        v.steer = (1.7*error.sin().atan2(error.cos())).clamp(-1.,1.);
        v.throttle = (0.18+0.3*(13.-speed)).clamp(0.,0.85);
        v.brake = (0.5*(speed-13.)).clamp(0.,1.);
        room.physics.step(SIMULATION_DT);
        room.update_regional_land(Some(&driver));
        let p = room.physics.bodies[handle].translation();
        if p.x >= seam {
            assert!(room.physics.wheels[&handle].iter().all(|wheel| wheel.grounded));
            let delta: Value = serde_json::from_str(&packets.try_recv().unwrap()).unwrap();
            assert_eq!(delta["type"],"regional_land");
            assert_eq!(delta["world_id"],world);
            assert_eq!(delta["map_revision"],revision);
            assert_eq!(delta["sequence"],1);
            assert!(!delta["order"].as_array().unwrap().is_empty());
            println!("DEPARTURE_SEAM start=({:.3},{:.3}) end=({:.3},{:.3}) tick={tick} added={}",
                start.x,start.z,p.x,p.z,delta["added"].as_array().unwrap().len());
            reached = true;
            break;
        }
    }
    assert!(reached,"departure stopped before seam at {:?}",room.physics.bodies[handle].translation());
    drop(room);
    cleanup(s).await;
}

mod residences;
