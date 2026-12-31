//! These tests use real connections, the control-plane handler, SQLite and the
//! installed Harbor colliders. The fixture places simulated walkers at anchors;
//! it does not claim to exercise a browser, controller or physical phone.
use super::*;
use crate::harbor_delivery::{self as delivery, Definition};
use rapier3d::prelude::*;
mod uri;
mod armament;
mod nearby_speech;

async fn fixture() -> (Server, usize, String, Value, String, Value) {
    fixture_with_cars("brz", "brz").await
}

async fn fixture_with_cars(a_car: &str, b_car: &str) -> (Server, usize, String, Value, String, Value) {
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    s.data.lock().await.ensure_garage_hub().unwrap();
    let world = s.data.lock().await.worlds.values().find(|w| w.is_garage_hub()).unwrap().id;
    let (a, a_id, _) = client(&s, "Delivery A").await;
    let (b, b_id, _) = client(&s, "Delivery B").await;
    join_car(&s, &a, world, a_car).await;
    join_car(&s, &b, world, b_car).await;
    (s, world, a, a_id, b, b_id)
}

async fn join(s: &Server, player: &str, world: usize) {
    join_car(s, player, world, "brz").await;
}

async fn join_car(s: &Server, player: &str, world: usize, car: &str) {
    s.handle(player, json!({"action":"world_join","world_id":world})).await.unwrap();
    s.spawn(player, HARBOR_GATE, car).await.unwrap();
    let runtime = s.runtime(player).await.unwrap();
    let mut room = runtime.lock().await;
    // Enabling the staging-only walking capability directly keeps tests from
    // mutating the process environment while other Rust tests run in parallel.
    if room.quest_definition().is_none() { room.enable_hub(); }
    room.physics.step(crate::physics::SIMULATION_DT);
    let definition = room.quest_definition().expect("installed Harbor must contain both editable anchors");
    let uri = room.uri_definition();
    drop(room);
    s.bind_quest_world(world, &definition).await.unwrap();
    if let Some(uri) = uri { s.bind_uri_world(world, &uri).await.unwrap(); }
}

async fn current(s: &Server, player: &str) -> Value {
    s.handle(player, json!({"action":"quest_get"})).await.unwrap()["quest"].clone()
}

fn request(action: &str, q: &Value) -> Value {
    json!({"action":action,"world_id":q["world_id"],"revision":q["revision"],
        "generation":q["shipment"]["generation"]})
}

async fn command(s: &Server, player: &str, action: &str) -> Result<Value, String> {
    s.handle(player, request(action, &current(s, player).await)).await.map(|value| value["quest"].clone())
}

async fn stand(s: &Server, player: &str, position: [f32; 3], grounded: bool) {
    s.runtime(player).await.unwrap().lock().await.place_test_walker(player, position, grounded);
}

async fn anchor(s: &Server, player: &str, npc: bool) -> [f32; 3] {
    let room = s.runtime(player).await.unwrap();
    let definition = room.lock().await.quest_definition().unwrap();
    if npc { definition.npc } else { definition.shipment }
}

async fn accept(s: &Server, player: &str) {
    let uri = s.handle(player, json!({"action":"uri_get"})).await.unwrap()["uri"].clone();
    if uri["stage"] == "meet" {
        let feet: [f32; 3] = serde_json::from_value(uri["npc"]["position"].clone()).unwrap();
        stand(s, player, feet, true).await;
        s.handle(player, request("uri_talk", &uri)).await.unwrap();
        s.handle(player, request("uri_accept", &uri)).await.unwrap();
        s.advance_quests(timestamp() + 4).await;
    }
    stand(s, player, anchor(s, player, true).await, true).await;
    command(s, player, "quest_talk").await.unwrap();
    assert_eq!(command(s, player, "quest_accept").await.unwrap()["stage"], "collect");
}

async fn collect(s: &Server, player: &str) -> Value {
    stand(s, player, anchor(s, player, false).await, true).await;
    command(s, player, "quest_collect").await.unwrap()
}

async fn deliver(s: &Server, player: &str) -> Value {
    s.advance_quests(timestamp() + delivery::TURN_COOLDOWN + 1).await;
    stand(s, player, anchor(s, player, true).await, true).await;
    command(s, player, "quest_talk").await.unwrap();
    command(s, player, "quest_deliver").await.unwrap()
}

fn saved(s: &Server) -> SocialData {
    database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap()
}

#[tokio::test]
async fn shared_job_arbitrates_two_careers_then_respawns_without_duplicate_rewards() {
    let (s, world, a, a_id, b, b_id) = fixture().await;
    accept(&s, &a).await;
    accept(&s, &b).await;
    stand(&s, &a, anchor(&s, &a, false).await, true).await;
    stand(&s, &b, anchor(&s, &b, false).await, true).await;
    let a_request = request("quest_collect", &current(&s, &a).await);
    let b_request = request("quest_collect", &current(&s, &b).await);
    let before = timestamp();
    let (one, two) = tokio::join!(s.handle(&a, a_request), s.handle(&b, b_request));
    assert_ne!(one.is_ok(), two.is_ok(), "exactly one career consumes this public generation");
    let (winner, winner_id, loser, loser_id) = if one.is_ok() { (&a, &a_id, &b, &b_id) } else { (&b, &b_id, &a, &a_id) };
    assert_eq!(current(&s, winner).await["stage"], "deliver");
    assert_eq!(current(&s, loser).await["stage"], "collect");
    let due = current(&s, loser).await["shipment"]["available_at"].as_u64().unwrap();
    assert!((before + 60..=timestamp() + 60).contains(&due));
    let snapshot = saved(&s);
    assert_eq!(snapshot.harbor_shipments[&world].generation, 1);
    assert!(snapshot.profiles[winner_id["profile_id"].as_str().unwrap()].progression.harbor_delivery.cargo.is_some());
    assert!(snapshot.profiles[loser_id["profile_id"].as_str().unwrap()].progression.harbor_delivery.cargo.is_none());
    let public = current(&s, loser).await.to_string();
    assert!(!public.contains(winner_id["profile_id"].as_str().unwrap()), "no other career history or ownership ID in quest views");

    // Winner retries its collection without consuming another public spawn.
    assert_eq!(command(&s, winner, "quest_collect").await.unwrap()["stage"], "deliver");
    let result = deliver(&s, winner).await;
    assert_eq!(result["cash"], 500);
    let mut forged = request("quest_deliver", &result);
    forged["amount"] = json!(1000000);
    forged["profile_id"] = loser_id["profile_id"].clone();
    forged["complete"] = json!(true);
    for _ in 0..3 { assert_eq!(s.handle(winner, forged.clone()).await.unwrap()["quest"]["cash"], 500); }
    assert_eq!(current(&s, loser).await["cash"], 0);
    s.advance_quests(due - 1).await;
    assert_eq!(current(&s, loser).await["shipment"]["available"], false);
    s.advance_quests(due).await;
    let next = current(&s, loser).await;
    assert_eq!(next["shipment"]["available"], true);
    assert_eq!(next["shipment"]["generation"], 2);
    let mut stale = request("quest_collect", &next);
    stale["generation"] = json!(1);
    assert!(s.handle(loser, stale).await.unwrap_err().contains("no longer available"));
    collect(&s, loser).await;
    assert_eq!(deliver(&s, loser).await["cash"], 500);
    let snapshot = saved(&s);
    for identity in [&a_id, &b_id] {
        let p = &snapshot.profiles[identity["profile_id"].as_str().unwrap()].progression;
        assert_eq!(p.credits, 0);
        assert_eq!(p.cash, 500);
        assert_eq!(p.harbor_delivery.receipt.as_ref().unwrap().key, delivery::REWARD_KEY);
    }
    cleanup(s).await;
}

async fn check_pallet(s: &Server, player: &str, kg: f32) {
    let runtime = s.runtime(player).await.unwrap();
    let room = runtime.lock().await;
    let car = &room.physics.vehicles[player];
    assert!(car.config.pickup.is_some());
    assert!((room.physics.bodies[car.body].mass() - car.config.mass - kg).abs() < 0.1);
}

#[tokio::test]
async fn cargo_and_shared_deadline_survive_empty_room_restart_and_lost_acknowledgement() {
    let (s, world, a, identity, b, _) = fixture_with_cars("sierra", "brz").await;
    accept(&s, &a).await;
    let loaded = collect(&s, &a).await;
    assert_eq!(loaded["pallet_kg"].as_f64(), Some(600.));
    command(&s, &a, "quest_collect").await.unwrap();
    check_pallet(&s, &a, 600.).await;
    s.disconnect(&a).await;
    s.disconnect(&b).await;
    for lease in s.alpha.lock().await.reservations.values_mut() { lease.expires = timestamp() - 1; }
    s.maintain_alpha().await;
    assert!(!s.runtimes.lock().await.contains_key(&world));
    let mut restarted = server(3, 8);
    restarted.accounts = Some(AccountAccess::default());
    restarted.path = s.path.clone();
    *restarted.data.lock().await = saved(&s);
    let (replacement, _, _) = test_socket(&restarted).await;
    restarted.handle(&replacement, json!({"action":"identify","token":identity["token"],"name":"Ignored"})).await.unwrap();
    join_car(&restarted, &replacement, world, "sierra").await;
    check_pallet(&restarted, &replacement, 600.).await;
    let restored = current(&restarted, &replacement).await;
    assert_eq!(restored["stage"], "deliver");
    assert_eq!(restored["shipment"], loaded["shipment"]);
    assert_eq!(restored["career_id"], identity["profile_id"]);
    let complete = deliver(&restarted, &replacement).await;
    check_pallet(&restarted, &replacement, 0.).await;
    assert!(complete["pallet_kg"].is_null());
    // Treat this response as lost, then reload the same durable save before
    // retrying the original action. There is no client reward acknowledgement.
    *restarted.data.lock().await = saved(&restarted);
    assert_eq!(restarted.handle(&replacement, request("quest_deliver", &complete)).await.unwrap()["quest"]["cash"], 500);
    let receipt = saved(&restarted).profiles[identity["profile_id"].as_str().unwrap()].progression.harbor_delivery.receipt.clone().unwrap();
    assert_eq!(receipt.amount, 500);
    cleanup(restarted).await;
}

#[tokio::test]
async fn sqlite_failure_rolls_back_resource_cargo_reward_and_published_respawn() {
    let (s, world, a, identity, _, _) = fixture_with_cars("sierra", "brz").await;
    let profile = identity["profile_id"].as_str().unwrap();
    accept(&s, &a).await;
    stand(&s, &a, anchor(&s, &a, false).await, true).await;
    let db = rusqlite::Connection::open(s.path.with_extension("sqlite3")).unwrap();
    db.execute_batch("CREATE TRIGGER fail_profile BEFORE UPDATE ON player_profiles BEGIN SELECT RAISE(ABORT,'injected profile failure'); END;").unwrap();
    assert!(command(&s, &a, "quest_collect").await.unwrap_err().contains("commit"));
    check_pallet(&s, &a, 0.).await;
    assert_eq!(current(&s, &a).await["stage"], "collect");
    assert_eq!(current(&s, &a).await["shipment"]["available"], true);
    assert_eq!(saved(&s).harbor_shipments[&world].available_at, 0, "SQLite rolled back public state written before the failed profile update");
    assert!(saved(&s).profiles[profile].progression.harbor_delivery.cargo.is_none());
    db.execute_batch("DROP TRIGGER fail_profile;").unwrap();
    collect(&s, &a).await;
    s.advance_quests(timestamp() + 4).await;
    stand(&s, &a, anchor(&s, &a, true).await, true).await;
    command(&s, &a, "quest_talk").await.unwrap();
    db.execute_batch("CREATE TRIGGER fail_profile BEFORE UPDATE ON player_profiles BEGIN SELECT RAISE(ABORT,'injected reward failure'); END;").unwrap();
    assert!(command(&s, &a, "quest_deliver").await.is_err());
    check_pallet(&s, &a, 600.).await;
    assert_eq!(current(&s, &a).await["cash"], 0);
    assert_eq!(current(&s, &a).await["stage"], "deliver");
    assert!(saved(&s).profiles[profile].progression.harbor_delivery.receipt.is_none());
    db.execute_batch("DROP TRIGGER fail_profile;").unwrap();
    assert_eq!(command(&s, &a, "quest_deliver").await.unwrap()["cash"], 500);

    // Make the persisted deadline elapsed, then fail the maintenance commit.
    s.data.lock().await.harbor_shipments.get_mut(&world).unwrap().available_at = timestamp() - 1;
    s.save().await.unwrap();
    db.execute_batch("CREATE TRIGGER fail_world BEFORE UPDATE ON social_state BEGIN SELECT RAISE(ABORT,'injected respawn failure'); END;").unwrap();
    s.advance_quests(timestamp()).await;
    let blocked = current(&s, &a).await;
    assert_eq!(blocked["shipment"]["available"], false, "reads must never manufacture an uncommitted spawn");
    assert_eq!(blocked["shipment"]["generation"], 1);
    assert_eq!(saved(&s).harbor_shipments[&world].generation, 1);
    db.execute_batch("DROP TRIGGER fail_world;").unwrap();
    s.advance_quests(timestamp()).await;
    assert_eq!(current(&s, &a).await["shipment"]["generation"], 2);
    assert_eq!(saved(&s).profiles[profile].progression.cash, 500);
    drop(db);
    cleanup(s).await;
}

#[tokio::test]
async fn interaction_checks_live_presence_layer_ground_obstruction_and_map_revision() {
    let (s, world, a, _, _, _) = fixture().await;
    let npc = anchor(&s, &a, true).await;
    let q = current(&s, &a).await;
    let mut stale = request("quest_talk", &q);
    stale["world_id"] = json!(world + 99);
    assert!(s.handle(&a, stale).await.is_err());
    let mut stale = request("quest_talk", &q);
    stale["revision"] = json!("retired-map");
    assert!(s.handle(&a, stale).await.is_err());
    for (position, grounded) in [([npc[0] + 10.0, npc[1], npc[2]], true),
        ([npc[0], npc[1] + 4.0, npc[2]], true), (npc, false)] {
        stand(&s, &a, position, grounded).await;
        let mut spoofed = request("quest_talk", &q);
        spoofed["position"] = json!(npc);
        spoofed["grounded"] = json!(true);
        assert!(s.handle(&a, spoofed).await.is_err(), "client coordinates cannot replace simulated feet");
    }
    // A normal customer must be able to talk over the authored counter.
    let customer = [npc[0], npc[1], npc[2] + 2.4];
    stand(&s, &a, customer, true).await;
    command(&s, &a, "quest_talk").await.unwrap();
    command(&s, &a, "quest_cancel").await.unwrap();
    s.advance_quests(timestamp() + 4).await;
    let runtime = s.runtime(&a).await.unwrap();
    {
        let mut room = runtime.lock().await;
        let wall = ColliderBuilder::cuboid(1.5, 2.0, 0.12).translation(vector![npc[0], npc[1] + 2.0, npc[2] + 1.0]).build();
        room.physics.colliders.insert(wall);
        let physics = &mut room.physics;
        physics.query_pipeline.update(&physics.colliders);
    }
    assert!(command(&s, &a, "quest_talk").await.unwrap_err().contains("obstructed"));
    runtime.lock().await.game.unregister_client(&a);
    assert!(command(&s, &a, "quest_talk").await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn npc_turns_are_shared_bounded_and_released_by_cancel_departure_and_disconnect() {
    let (s, world, a, _, b, _) = fixture().await;
    for player in [&a, &b] { stand(&s, player, anchor(&s, player, true).await, true).await; }
    let first = command(&s, &a, "quest_talk").await.unwrap();
    assert!(command(&s, &b, "quest_talk").await.unwrap_err().contains("another driver"));
    assert_eq!(command(&s, &a, "quest_talk").await.unwrap()["npc"]["available_at"], first["npc"]["available_at"], "clicking never renews a turn");
    command(&s, &b, "quest_cancel").await.unwrap();
    assert_eq!(current(&s, &a).await["npc"]["owned"], true);
    command(&s, &a, "quest_cancel").await.unwrap();
    assert!(command(&s, &a, "quest_talk").await.is_err(), "cancelling cannot monopolize immediate reacquisition");
    let second = command(&s, &b, "quest_talk").await.unwrap();
    s.advance_quests(second["npc"]["available_at"].as_u64().unwrap()).await;
    assert_eq!(current(&s, &a).await["npc"]["busy"], false);
    command(&s, &a, "quest_talk").await.unwrap();
    s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
    assert_eq!(current(&s, &b).await["npc"]["busy"], false);
    // Clear the test's advanced-time cooldown using the same maintenance path.
    s.advance_quests(timestamp() + 60).await;
    command(&s, &b, "quest_talk").await.unwrap();
    s.disconnect(&b).await;
    assert!(s.data.lock().await.harbor_shipments[&world].turn.is_none());
    assert!(saved(&s).harbor_shipments[&world].turn.is_none());
    cleanup(s).await;
}

#[tokio::test]
async fn defaulted_legacy_progression_and_character_slots_preserve_separate_cash_and_receipts() {
    let legacy: crate::alpha::progression::Progression = serde_json::from_value(json!({"credits":75,"level":20})).unwrap();
    assert_eq!(legacy.credits, 75);
    assert_eq!(legacy.cash, 0);
    assert!(legacy.harbor_delivery.receipt.is_none());
    assert!(legacy.uri_loan.is_none());
    let (s, world, a, identity, _, _) = fixture().await;
    let root = identity["profile_id"].as_str().unwrap();
    accept(&s, &a).await;
    collect(&s, &a).await;
    deliver(&s, &a).await;
    s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
    s.handle(&a, json!({"action":"character_create","name":"Harbor Driver","style":"street","body":"female"})).await.unwrap();
    s.handle(&a, json!({"action":"account_register","login":"delivery_careers","password":"a sufficiently long test password","name":"Delivery Account"})).await.unwrap();
    let second = s.handle(&a, json!({"action":"character_create","name":"Second Driver","style":"street","body":"male"})).await.unwrap();
    let second_id = second["profile"]["active_character_id"].as_str().unwrap();
    assert_ne!(second_id, root);
    assert_eq!(second["profile"]["progression"]["cash"], 0);
    join(&s, &a, world).await;
    assert_eq!(current(&s, &a).await["stage"], "available");
    assert_eq!(current(&s, &a).await["career_id"], second_id);
    assert!(s.data.lock().await.profiles[root].progression.uri_loan.is_none());
    s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
    let first = s.handle(&a, json!({"action":"character_select","character_id":root})).await.unwrap();
    assert_eq!(first["profile"]["progression"]["cash"], 500);
    join(&s, &a, world).await;
    assert_eq!(current(&s, &a).await["stage"], "complete");
    let snapshot = saved(&s);
    assert_eq!(snapshot.profiles[root].characters[second_id].inactive.as_ref().unwrap().cash, 0);
    assert_eq!(snapshot.profiles[root].progression.cash, 500);
    assert!(snapshot.profiles[root].progression.uri_loan.is_some());
    assert!(snapshot.profiles[root].characters[second_id].inactive.as_ref().unwrap().uri_loan.is_none());
    cleanup(s).await;
}

#[test]
fn installed_delivery_anchors_have_native_ground_support_and_clear_character_capsules() {
    let mut physics = crate::physics::PhysicsWorld::new();
    physics.select_map(HARBOR_GATE).unwrap();
    physics.query_pipeline.update(&physics.colliders);
    let definition = Definition::resolve(&physics).unwrap();
    assert_eq!(definition.revision.len(), 64);
    assert_eq!(physics.map_snapshot().unwrap().map_revision.as_deref(), Some(definition.revision.as_str()));
    for target in [definition.npc, definition.shipment, [definition.npc[0], definition.npc[1], definition.npc[2] + 2.4]] {
        let ray = Ray::new(point![target[0], target[1] + 0.5, target[2]], -Vector::y());
        let (_, support) = physics.query_pipeline.cast_ray_and_get_normal(&physics.bodies, &physics.colliders, &ray, 1.0, false, QueryFilter::default()).unwrap();
        assert!(support.normal.y > 0.68 && (support.time_of_impact - 0.5).abs() < 0.1, "authored feet match the Rapier support plane");
        let shape = Capsule::new_y(0.52, 0.29);
        let center = Isometry::translation(target[0], target[1] + 0.83, target[2]);
        assert!(physics.query_pipeline.intersection_with_shape(&physics.bodies, &physics.colliders, &center, &shape, QueryFilter::default()).is_none(), "the avatar capsule must fit at the interaction approach: {target:?}");
    }
}

#[tokio::test]
async fn republished_map_binds_snapshots_and_resumes_old_cargo_at_collection() {
    let (s, world, a, identity, b, _) = fixture().await;
    accept(&s, &a).await;
    let old = collect(&s, &a).await;
    let runtime = s.runtime(&a).await.unwrap();
    let mut changed = runtime.lock().await.physics.active_map_definition().unwrap().clone();
    changed.authored_layout.as_mut().unwrap().objects.iter_mut()
        .find(|object| object.id == delivery::NPC_ANCHOR).unwrap().position[0] += 0.5;
    for player in [&a, &b] { s.handle(player, json!({"action":"world_leave"})).await.unwrap(); }
    // Model a validated publication while the public room is empty, using the
    // same saved authored document admission already loads in production.
    s.data.lock().await.authored.documents.insert(world, serde_json::to_value(changed).unwrap());
    s.save().await.unwrap();
    join(&s, &a, world).await;
    let revised = current(&s, &a).await;
    assert_ne!(old["revision"], revised["revision"]);
    assert_eq!(revised["stage"], "collect");
    assert_eq!(revised["route_changed"], true);
    assert!(revised["sequence"].as_u64().unwrap() > old["sequence"].as_u64().unwrap());
    let snapshot = s.runtime(&a).await.unwrap().lock().await.physics.map_snapshot().unwrap();
    assert_eq!(snapshot.map_revision.as_deref(), revised["revision"].as_str());
    assert!(s.handle(&a, request("quest_deliver", &old)).await.unwrap_err().contains("changed"));
    let due = revised["shipment"]["available_at"].as_u64().unwrap();
    s.advance_quests(due).await;
    stand(&s, &a, anchor(&s, &a, true).await, true).await;
    command(&s, &a, "quest_talk").await.unwrap();
    assert!(command(&s, &a, "quest_deliver").await.unwrap_err().contains("Collect"));
    command(&s, &a, "quest_cancel").await.unwrap();
    let cargo = collect(&s, &a).await;
    assert_eq!(cargo["route_changed"], false);
    assert_eq!(deliver(&s, &a).await["cash"], 500);
    let profile = &saved(&s).profiles[identity["profile_id"].as_str().unwrap()].progression;
    assert_eq!(profile.harbor_delivery.receipt.as_ref().unwrap().revision, revised["revision"].as_str().unwrap());
    assert_eq!(profile.cash, 500);
    cleanup(s).await;
}

#[tokio::test]
async fn transfer_case_is_bound_to_the_current_loan_and_confirmed_by_the_server() {
    let (s, _, a, _, b, _) = fixture_with_cars("sierra", "brz").await;
    let read = json!({"action":"trail_drive", "vehicle":"sierra"});
    let mut write = read.clone();
    write["setting"] = json!({"range":"4L", "lock":"Both"});
    assert!(s.handle(&b, write.clone()).await.is_err());
    assert_eq!(s.handle(&a, read.clone()).await.unwrap()["setting"]["range"], "Auto");
    {
        let runtime = s.runtime(&a).await.unwrap();
        let mut room = runtime.lock().await;
        let handle = room.physics.vehicles[&a].body;
        room.physics.bodies[handle].set_linvel(Vector::zeros(), true);
    }
    assert_eq!(s.handle(&a, write.clone()).await.unwrap()["setting"], write["setting"]);
    write["setting"]["range"] = json!("2H");
    assert!(s.handle(&a, write.clone()).await.is_err());
    assert_eq!(s.handle(&a, read).await.unwrap()["setting"]["range"], "4L");
    write["setting"]["lock"] = json!("Off");
    assert_eq!(s.handle(&a, write).await.unwrap()["setting"]["range"], "2H");
    cleanup(s).await;
}
