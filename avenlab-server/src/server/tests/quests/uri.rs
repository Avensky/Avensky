//! Native authority/SQLite tests, with simulated feet only where explicitly set.
use super::*;

mod yard;

async fn uri_view(s: &Server, player: &str) -> Value {
    s.handle(player, json!({"action":"uri_get"})).await.unwrap()["uri"].clone()
}

async fn uri_command(s: &Server, player: &str, action: &str) -> Result<Value, String> {
    s.handle(player, request(action, &uri_view(s, player).await)).await.map(|result|result["uri"].clone())
}

async fn uri_approach(s: &Server, player: &str) -> [f32; 3] {
    let view = uri_view(s, player).await;
    let mut feet: [f32; 3] = serde_json::from_value(view["npc"]["position"].clone()).unwrap();
    feet[0] += 2.0;
    feet
}

async fn borrow(s: &Server, player: &str) -> Value {
    stand(s, player, uri_approach(s, player).await, true).await;
    uri_command(s, player, "uri_talk").await.unwrap();
    uri_command(s, player, "uri_accept").await.unwrap()
}

#[tokio::test]
async fn two_drivers_contest_one_uri_and_borrow_their_actual_cars_without_money_or_titles() {
    let (s, world, a, a_id, b, b_id) = fixture_with_cars("sierra", "brz").await;
    let original = saved(&s);
    for player in [&a, &b] { stand(&s, player, uri_approach(&s, player).await, true).await; }
    let a_req = request("uri_talk", &uri_view(&s, &a).await);
    let b_req = request("uri_talk", &uri_view(&s, &b).await);
    let (one, two) = tokio::join!(s.handle(&a, a_req), s.handle(&b, b_req));
    assert_ne!(one.is_ok(), two.is_ok(), "one physical Uri has one conversation turn");
    let (winner, winner_id, model, other, other_id, other_model) = if one.is_ok() {
        (&a, &a_id, "sierra", &b, &b_id, "brz")
    } else { (&b, &b_id, "brz", &a, &a_id, "sierra") };
    let turn = uri_view(&s, winner).await;
    assert_eq!(uri_command(&s, winner, "uri_talk").await.unwrap()["npc"]["available_at"], turn["npc"]["available_at"]);
    let mut forged = request("uri_accept", &turn);
    forged["vehicle_id"] = json!("tank");
    forged["profile_id"] = other_id["profile_id"].clone();
    forged["amount"] = json!(1000000);
    let loan = s.handle(winner, forged).await.unwrap()["uri"].clone();
    assert_eq!(loan["stage"], "loaned");
    assert_eq!(loan["loan"]["vehicle_id"], model);
    assert_eq!(loan["loan"]["provenance"], "shop_demonstrator");
    assert_eq!(loan["loan"]["active"], true);
    assert_eq!(loan["npc"]["busy"], true, "the two-second handoff still occupies Uri");
    let public = uri_view(&s, other).await;
    assert_eq!(public["handoff"], loan["handoff"]);
    assert_eq!(public["handoff"]["player_id"], winner.as_str());
    assert!(public["loan"].is_null());
    assert!(!public.to_string().contains(winner_id["profile_id"].as_str().unwrap()));
    assert!(uri_command(&s, other, "uri_talk").await.unwrap_err().contains("handing over"));
    assert!(uri_command(&s, other, "uri_accept").await.is_err());
    assert_eq!(uri_view(&s, other).await["handoff"], loan["handoff"], "another career cannot overwrite an active key throw");
    assert_eq!(uri_command(&s, winner, "uri_accept").await.unwrap()["loan"], loan["loan"]);
    s.advance_quests(loan["handoff"]["expires_at"].as_u64().unwrap()).await;
    assert!(uri_view(&s, other).await["handoff"].is_null());
    assert_eq!(uri_view(&s, other).await["npc"]["busy"], false);
    let second = borrow(&s, other).await;
    assert_eq!(second["loan"]["vehicle_id"], other_model);
    assert_ne!(second["loan"]["id"], loan["loan"]["id"]);
    let stored = saved(&s);
    assert!(stored.uri_encounters[&world].handoff.is_none(), "animation is transient, provenance is durable");
    for identity in [&a_id, &b_id] {
        let key = identity["profile_id"].as_str().unwrap();
        let previous = &original.profiles[key].progression;
        let after = &stored.profiles[key].progression;
        assert_eq!(after.cash, previous.cash);
        assert_eq!(after.credits, previous.credits);
        assert_eq!(after.owned, previous.owned);
        assert_eq!(after.default_hero, previous.default_hero);
        assert_eq!(after.uri_loan.as_ref().unwrap().key, crate::uri::LOAN_KEY);
        assert!(after.harbor_delivery.attempt.is_none());
    }
    cleanup(s).await;
}

#[tokio::test]
async fn uri_authority_checks_reach_actual_car_and_bounded_shared_turns() {
    let (s, world, a, _, b, _) = fixture_with_cars("sierra", "brz").await;
    let view = uri_view(&s, &a).await;
    let feet = uri_approach(&s, &a).await;
    for (position, grounded) in [([feet[0]+10.0, feet[1], feet[2]], true),
        ([feet[0],feet[1]+4.0,feet[2]], true), (feet, false)] {
        stand(&s, &a, position, grounded).await;
        let mut spoofed = request("uri_talk", &view);
        spoofed["position"] = json!(feet); spoofed["grounded"] = json!(true);
        assert!(s.handle(&a, spoofed).await.is_err());
    }
    stand(&s, &a, feet, true).await;
    let mut stale = request("uri_talk", &view); stale["world_id"] = json!(world+1);
    assert!(s.handle(&a, stale).await.is_err());
    let mut stale = request("uri_talk", &view); stale["revision"] = json!("old-map");
    assert!(s.handle(&a, stale).await.is_err());
    assert!(uri_command(&s, &a, "uri_accept").await.is_err());
    let turn = uri_command(&s, &a, "uri_talk").await.unwrap();
    let runtime = s.runtime(&a).await.unwrap();
    {
        let mut room = runtime.lock().await;
        let handle = room.physics.vehicles[&a].body;
        room.physics.bodies[handle].set_linvel(vector![2.0,0.0,0.0], true);
    }
    assert!(uri_command(&s, &a, "uri_accept").await.unwrap_err().contains("Park"));
    assert!(uri_view(&s, &a).await["loan"].is_null());
    uri_command(&s, &b, "uri_cancel").await.unwrap();
    assert_eq!(uri_view(&s, &a).await["npc"]["owned"], true);
    uri_command(&s, &a, "uri_cancel").await.unwrap();
    assert!(uri_command(&s, &a, "uri_talk").await.is_err());
    stand(&s, &b, uri_approach(&s, &b).await, true).await;
    uri_command(&s, &b, "uri_talk").await.unwrap();
    s.handle(&b, json!({"action":"world_leave"})).await.unwrap();
    assert_eq!(uri_view(&s, &a).await["npc"]["busy"], false);
    s.advance_quests(turn["npc"]["available_at"].as_u64().unwrap()+4).await;
    let next = uri_command(&s, &a, "uri_talk").await.unwrap();
    s.advance_quests(next["npc"]["available_at"].as_u64().unwrap()).await;
    assert_eq!(uri_view(&s, &a).await["npc"]["busy"], false);
    s.advance_quests(timestamp()+60).await;
    uri_command(&s, &a, "uri_talk").await.unwrap();
    s.disconnect(&a).await;
    assert!(s.data.lock().await.uri_encounters[&world].turn.is_none());
    cleanup(s).await;
}

#[tokio::test]
async fn uri_failed_commit_reverts_loan_and_event_then_restart_retains_only_provenance() {
    let (s, world, a, identity, b, _) = fixture_with_cars("sierra", "brz").await;
    let profile = identity["profile_id"].as_str().unwrap();
    stand(&s, &a, uri_approach(&s, &a).await, true).await;
    uri_command(&s, &a, "uri_talk").await.unwrap();
    let db = rusqlite::Connection::open(s.path.with_extension("sqlite3")).unwrap();
    db.execute_batch("CREATE TRIGGER fail_uri BEFORE UPDATE ON player_profiles BEGIN SELECT RAISE(ABORT,'injected loan failure'); END;").unwrap();
    assert!(uri_command(&s, &a, "uri_accept").await.unwrap_err().contains("commit"));
    let rolled_back = uri_view(&s, &a).await;
    assert!(rolled_back["loan"].is_null() && rolled_back["handoff"].is_null());
    assert_eq!(rolled_back["npc"]["owned"], true);
    assert!(saved(&s).profiles[profile].progression.uri_loan.is_none());
    db.execute_batch("DROP TRIGGER fail_uri;").unwrap();
    let accepted = uri_command(&s, &a, "uri_accept").await.unwrap();
    s.disconnect(&a).await;
    s.disconnect(&b).await;
    for lease in s.alpha.lock().await.reservations.values_mut() { lease.expires = timestamp()-1; }
    s.maintain_alpha().await;
    let mut restarted = server(3, 8);
    restarted.accounts = Some(AccountAccess::default());
    restarted.path = s.path.clone();
    *restarted.data.lock().await = saved(&s);
    let (replacement, _, _) = test_socket(&restarted).await;
    restarted.handle(&replacement, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    join_car(&restarted, &replacement, world, "sierra").await;
    let restored = uri_view(&restarted, &replacement).await;
    assert_eq!(restored["loan"], accepted["loan"]);
    assert!(restored["handoff"].is_null());
    assert_eq!(restored["npc"]["busy"], false);
    assert_eq!(uri_command(&restarted, &replacement, "uri_accept").await.unwrap()["loan"], accepted["loan"]);
    assert!(uri_view(&restarted, &replacement).await["handoff"].is_null(), "a lost acknowledgement cannot replay the key toss");
    assert_eq!(saved(&restarted).profiles[profile].progression.cash, 0);
    drop(db);
    cleanup(restarted).await;
}

#[tokio::test]
async fn new_jobs_require_the_recorded_car_legacy_jobs_continue_and_completion_finishes_loan() {
    let (s, world, a, identity, b, b_id) = fixture_with_cars("sierra", "brz").await;
    stand(&s, &a, anchor(&s, &a, true).await, true).await;
    command(&s, &a, "quest_talk").await.unwrap();
    assert!(command(&s, &a, "quest_accept").await.unwrap_err().contains("Meet Uri"));
    command(&s, &a, "quest_cancel").await.unwrap();
    let borrowed = borrow(&s, &a).await;
    s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
    join_car(&s, &a, world, "brz").await;
    stand(&s, &a, anchor(&s, &a, true).await, true).await;
    s.advance_quests(timestamp()+4).await;
    command(&s, &a, "quest_talk").await.unwrap();
    assert!(command(&s, &a, "quest_accept").await.unwrap_err().contains("borrowed SIERRA"));
    s.handle(&a, json!({"action":"world_leave"})).await.unwrap();
    join_car(&s, &a, world, "sierra").await;
    s.advance_quests(timestamp()+4).await;
    accept(&s, &a).await;
    collect(&s, &a).await;
    let before = uri_view(&s, &a).await;
    assert_eq!(deliver(&s, &a).await["cash"], 500);
    let finished = uri_view(&s, &a).await;
    assert_eq!(finished["stage"], "finished");
    assert_eq!(finished["loan"]["active"], false);
    assert_eq!(finished["loan"]["id"], borrowed["loan"]["id"]);
    assert!(finished["sequence"].as_u64().unwrap() > before["sequence"].as_u64().unwrap());
    assert_eq!(uri_command(&s, &a, "uri_accept").await.unwrap()["stage"], "finished");
    assert_eq!(saved(&s).profiles[identity["profile_id"].as_str().unwrap()].progression.cash, 500);

    // A real pre-Uri save may already have accepted Inez. Restore that state,
    // keeping its existing Credits, and do not inject a new required prologue.
    {
        let mut data = s.data.lock().await;
        let progression = &mut data.profiles.get_mut(b_id["profile_id"].as_str().unwrap()).unwrap().progression;
        progression.harbor_delivery.attempt = Some("pre-uri-attempt".into());
        progression.credits = 75;
    }
    s.save().await.unwrap();
    assert_eq!(uri_view(&s, &b).await["stage"], "legacy");
    assert!(uri_command(&s, &b, "uri_accept").await.unwrap()["loan"].is_null());
    assert_eq!(command(&s, &b, "quest_accept").await.unwrap()["stage"], "collect");
    let due = current(&s, &b).await["shipment"]["available_at"].as_u64().unwrap();
    s.advance_quests(due).await;
    collect(&s, &b).await;
    assert_eq!(deliver(&s, &b).await["cash"], 500);
    let legacy = saved(&s);
    let progression = &legacy.profiles[b_id["profile_id"].as_str().unwrap()].progression;
    assert_eq!(progression.credits, 75);
    assert!(progression.uri_loan.is_none());
    assert_eq!(uri_view(&s, &b).await["stage"], "legacy");
    cleanup(s).await;
}

#[tokio::test]
async fn saved_harbor_without_uri_keeps_inez_available_for_fresh_careers() {
    let (s, world, a, _, b, _) = fixture().await;
    let mut previous_bundle = s.runtime(&a).await.unwrap().lock().await.physics.active_map_definition().unwrap().clone();
    previous_bundle.authored_layout.as_mut().unwrap().objects.retain(|object|object.id != crate::uri::ANCHOR);
    for player in [&a, &b] { s.handle(player, json!({"action":"world_leave"})).await.unwrap(); }
    s.data.lock().await.authored.documents.insert(world, serde_json::to_value(previous_bundle).unwrap());
    s.save().await.unwrap();
    join(&s, &a, world).await;
    assert!(uri_view(&s, &a).await.is_null());
    accept(&s, &a).await;
    collect(&s, &a).await;
    assert_eq!(deliver(&s, &a).await["cash"], 500);
    cleanup(s).await;
}

#[tokio::test]
async fn explicit_leave_releases_old_model_and_selected_car_rejoins_without_false_acknowledgement() {
    let (s, world, a, _, _, _) = fixture().await;
    assert!(s.spawn(&a, HARBOR_GATE, "sierra").await.unwrap_err().contains("active vehicle"));
    assert_eq!(s.runtime(&a).await.unwrap().lock().await.game.entities[&a].vehicle_id.as_deref(), Some("brz"));
    s.handle(&a, json!({"action":"mode_cancel"})).await.unwrap();
    assert!(s.connections.lock().await[&a].world_id.is_none());
    join_car(&s, &a, world, "sierra").await;
    let runtime = s.runtime(&a).await.unwrap();
    let room = runtime.lock().await;
    assert!(room.round.is_none(), "the official shared Harbor is not a CTF round");
    assert_eq!(room.game.entities[&a].vehicle_id.as_deref(), Some("sierra"));
    assert_eq!(room.physics.vehicles[&a].config.chassis_half_extents,
        crate::vehicle_setup::config_for_vehicle("sierra").unwrap().chassis_half_extents);
    drop(room);
    cleanup(s).await;
}
