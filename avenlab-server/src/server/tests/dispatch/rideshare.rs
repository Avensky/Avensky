//! Real shifts, observed wheel contacts, and a durable career payment.
use super::*;

// Run the same authoritative physics-tick handoff against an actually parked
// server vehicle without wall-clock sleeping. Scene animation cannot advance
// these seats: only Shift::track applies the server-owned transition.
async fn service_npc(s: &Server, player: &str, ticks: usize, safely_stopped: bool) {
    let runtime=s.runtime(player).await.unwrap();
    let mut room=runtime.lock().await;
    let physics=&mut room.physics;
    let vehicle=&physics.vehicles[player];
    let body_handle=vehicle.body;
    let offset=vehicle.config.nominal_chassis_y(0.);
    let body=&physics.bodies[body_handle];
    for _ in 0..ticks {
        if let Some(shift)=physics.vehicles.get_mut(player).and_then(|v| v.rideshare.as_mut()) {
            shift.track(body,true,0.1,safely_stopped,offset);
        }
    }
}

#[tokio::test]
async fn rideshare_drives_a_real_fare_and_settles_once_after_a_failed_save() {
    let (s, p, owner, world) = fixture().await;
    let (peer, _, _) = client(&s, "Another driver").await;
    s.spawn(&peer, "harbor_loop", "brz").await.unwrap();
    park(&s, &p, [-330., 0., -270.], std::f32::consts::FRAC_PI_2).await;
    let shift = s.handle(&p, cmd(world, "rideshare_start", "")).await.unwrap();
    let shift = &shift["rideshare"];
    assert_eq!(shift["on_shift"], true);
    assert_eq!(shift["capacity"], 4);
    let offer = shift["offers"]
        .as_array()
        .unwrap()
        .iter()
        .find(|o| o["party_size"] == 1 && o["live"] == false)
        .unwrap();
    let offer_id = offer["id"].as_str().unwrap();
    let fare = offer["fare"].as_u64().unwrap();
    let started = s.handle(&p, cmd(world, "rideshare_accept", offer_id)).await.unwrap();
    let ticket = started["rideshare"]["active"]["id"].as_str().unwrap();
    assert_ne!(offer_id, ticket);
    assert_eq!(
        s.handle(&p, cmd(world, "rideshare_accept", offer_id)).await.unwrap()["rideshare"]["active"]["id"],
        ticket
    );
    for command in ["rideshare_pickup", "rideshare_dropoff", "rideshare_cancel"] {
        assert!(s.handle(&peer, cmd(world, command, ticket)).await.is_err());
    }
    let picked = s.handle(&p, cmd(world, "rideshare_pickup", ticket)).await.unwrap();
    assert_eq!(picked["rideshare"]["active"]["seats"], json!([]));
    assert_eq!(picked["rideshare"]["active"]["npc"]["phase"], "approaching");
    assert_eq!(picked["rideshare"]["active"]["can_dropoff"], false);
    let observed = s.handle(&peer, cmd(world, "status", "")).await.unwrap();
    assert_eq!(observed["rideshare_cars"], json!([]));
    assert_eq!(observed["npc_parties"].as_array().unwrap().len(),1);
    assert!(observed["rideshare"]["active"].is_null() && !observed.to_string().contains(ticket),
        "nearby players can see anonymous NPCs but not the private dispatch ticket");
    service_npc(&s,&p,55,true).await;
    let boarded = s.handle(&p, cmd(world, "status", "")).await.unwrap();
    assert_eq!(boarded["rideshare"]["active"]["seats"], json!(["rear_right"]));
    assert_eq!(boarded["rideshare"]["active"]["npc"]["phase"], "onboard");
    let peer_board = s.handle(&peer, cmd(world, "status", "")).await.unwrap();
    assert_eq!(peer_board["rideshare_cars"], json!([{"player":p,"seats":["rear_right"]}]));
    let mut deliver = cmd(world, "rideshare_dropoff", ticket);
    deliver["fare"] = json!(900_000);
    deliver["position"] = offer["dropoff"]["position"].clone();
    assert!(s.handle(&p, deliver.clone()).await.is_err());
    travel(&s, &p, Vector::x() * 35., 437.).await;
    let board = s.handle(&p, cmd(world, "status", "")).await.unwrap();
    assert_eq!(board["rideshare"]["active"]["can_dropoff"], true, "{board}");
    let path = s.path.with_extension("sqlite3");
    let db = rusqlite::Connection::open(&path).unwrap();
    db.execute_batch(
        "CREATE TRIGGER reject_ride BEFORE UPDATE ON player_profiles
        BEGIN SELECT RAISE(ABORT,'injected fare save failure'); END;",
    )
    .unwrap();
    assert!(s.handle(&p, deliver.clone()).await.is_err());
    assert_eq!(s.data.lock().await.profiles[&owner].progression.cash, 0);
    let retry = s.handle(&p, cmd(world, "status", "")).await.unwrap();
    assert_eq!(retry["rideshare"]["active"]["seats"], json!(["rear_right"]));
    assert!(retry["rideshare"]["receipt"].is_null());
    db.execute_batch("DROP TRIGGER reject_ride;").unwrap();
    drop(db);
    for _ in 0..2 {
        let completed = s.handle(&p, deliver.clone()).await.unwrap();
        assert_eq!(completed["rideshare"]["active"]["phase"], "exiting");
        assert_eq!(completed["rideshare"]["active"]["npc"]["phase"], "exiting");
        assert_eq!(completed["rideshare"]["on_shift"], true);
        assert_eq!(completed["rideshare_cars"], json!([]));
        assert_eq!(completed["rideshare"]["receipt"], json!({"id":ticket,"fare":fare}));
        assert!(!completed["rideshare"]["offers"].as_array().unwrap().iter().any(|r| r["id"] == offer_id));
    }
    service_npc(&s,&p,30,false).await;
    let exited=s.handle(&p, cmd(world, "status", "")).await.unwrap();
    assert!(exited["rideshare"]["active"].is_null());
    assert!(exited["npc_parties"].as_array().unwrap().is_empty());
    let saved = database::load_or_import(&path, &s.path).unwrap();
    let progress = &saved.profiles[&owner].progression;
    assert_eq!(progress.cash, fare);
    assert_eq!(progress.rideshare_receipt.as_ref().unwrap().id, ticket);
    let end = s.handle(&p, cmd(world, "rideshare_end", shift["shift_id"].as_str().unwrap())).await.unwrap();
    assert_eq!(end["rideshare"]["on_shift"], false);
    cleanup(s).await;
}

#[tokio::test]
async fn rideshare_capacity_wrong_world_and_stale_ticket_checks_use_the_driver_chassis() {
    let (s, p, _, world) = fixture().await;
    let (suv, identity, _) = client(&s, "SUV driver").await;
    s.spawn(&suv, "harbor_loop", "fortuner").await.unwrap();
    let (two_seater, _, _) = client(&s, "Coupe driver").await;
    s.spawn(&two_seater, "harbor_loop", "supra").await.unwrap();
    park(&s, &suv, [108., 0., -270.], 0.).await;
    for (driver, cap) in [(&suv, 6), (&two_seater, 1)] {
        assert!(s.handle(driver, cmd(world + 1, "rideshare_start", "")).await.is_err());
        let board = s.handle(driver, cmd(world, "rideshare_start", "")).await.unwrap();
        assert_eq!(board["rideshare"]["capacity"], cap);
        let offers = board["rideshare"]["offers"].as_array().unwrap();
        assert!(offers.iter().all(|o| o["party_size"].as_u64().unwrap() <= cap));
    }
    let big = s.handle(&suv, cmd(world, "status", "")).await.unwrap();
    let party = big["rideshare"]["offers"].as_array().unwrap().iter().find(|o| o["party_size"] == 6).unwrap();
    let party = party["id"].as_str().unwrap();
    assert!(s.handle(&two_seater, cmd(world, "rideshare_accept", party)).await.is_err());
    let accepted = s.handle(&suv, cmd(world, "rideshare_accept", party)).await.unwrap();
    let ticket = accepted["rideshare"]["active"]["id"].as_str().unwrap();
    let boarding = s.handle(&suv, cmd(world, "rideshare_pickup", ticket)).await.unwrap();
    assert_eq!(boarding["rideshare"]["active"]["npc"]["phase"], "approaching");
    assert_eq!(boarding["rideshare"]["active"]["seats"],json!([]));
    service_npc(&s,&suv,95,true).await;
    let boarded = s.handle(&suv, cmd(world, "status", "")).await.unwrap();
    assert_eq!(
        boarded["rideshare"]["active"]["seats"],
        json!([
            "rear_right",
            "rear_left",
            "rear_center",
            "third_row_right",
            "third_row_left",
            "front_passenger"
        ])
    );
    s.disconnect(&suv).await;
    let (returned, _, _) = test_socket(&s).await;
    s.handle(&returned, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    let resumed = s.handle(&returned, cmd(world, "status", "")).await.unwrap();
    assert_eq!(resumed["rideshare"]["active"]["id"], ticket);
    assert_eq!(resumed["rideshare"]["active"]["seats"], boarded["rideshare"]["active"]["seats"]);
    let canceled = s.handle(&returned, cmd(world, "rideshare_cancel", ticket)).await.unwrap();
    assert!(canceled["rideshare"]["receipt"].is_null() && canceled["rideshare_cars"] == json!([]));
    let shift = s.handle(&p, cmd(world, "rideshare_start", "")).await.unwrap();
    let mine = shift["rideshare"]["offers"].as_array().unwrap()[0]["id"].as_str().unwrap();
    let selected = s.handle(&p, cmd(world, "rideshare_accept", mine)).await.unwrap();
    let active = selected["rideshare"]["active"]["id"].as_str().unwrap();
    assert!(
        s.handle(&p, cmd(world, "rideshare_end", shift["rideshare"]["shift_id"].as_str().unwrap()))
            .await
            .is_err()
    );
    assert!(s.handle(&p, cmd(world, "freight_accept", "pumps")).await.is_err());
    s.handle(&p, cmd(world, "rideshare_cancel", active)).await.unwrap();
    assert!(s.handle(&p, cmd(world, "rideshare_accept", mine)).await.is_err());
    assert!(s.handle(&p, cmd(world, "rideshare_dropoff", active)).await.is_err());
    let resumed = s.handle(&p, cmd(world, "status", "")).await.unwrap();
    let next = resumed["rideshare"]["offers"].as_array().unwrap()[0]["id"].as_str().unwrap();
    s.handle(&p, cmd(world, "rideshare_accept", next)).await.unwrap();
    park(&s, &p, crate::tow_yard::PICKUP, 0.).await;
    let reset = s.handle(&p, cmd(world, "status", "")).await.unwrap();
    assert_eq!(reset["rideshare"]["on_shift"], false, "relocation cannot preserve a payable trip");
    assert!(reset["rideshare"]["receipt"].is_null());
    cleanup(s).await;
}
