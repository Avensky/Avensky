//! Exercise the same Dispatch requests as a phone, against the installed Harbor.
use super::*;
use crate::physics::SIMULATION_HZ;
use crate::tow_yard::{BAYS, COUNTER};

const PICKUP_FEET: [f32; 3] = [-328., 0.02, -270.];

async fn taxi_fixture() -> (Server, String, Value, String, usize) {
    let mut s = server(2, 6);
    s.accounts = Some(AccountAccess::default());
    let (owner, _, _) = test_socket(&s).await;
    let identity = s.handle(&owner, json!({
        "action": "account_register", "name": "Harbor rider", "login": "harbor_rider",
        "password": crate::social::model::id()
    })).await.unwrap();
    let (peer, _, _) = client(&s, "Harbor observer").await;
    for (id, vehicle) in [(&owner, "brz"), (&peer, "sierra")] {
        s.spawn(id, "harbor_loop", vehicle).await.unwrap();
    }
    let world = s.connections.lock().await[&owner].world_id.unwrap();
    park(&s, &owner, [-340., 0., -270.], 0.).await;
    park(&s, &peer, [-430., 0., -270.], 0.).await;
    s.runtime(&owner).await.unwrap().lock().await.enable_hub();
    (s, owner, identity, peer, world)
}

async fn stand(s: &Server, player: &str, at: [f32; 3], grounded: bool) {
    s.runtime(player).await.unwrap().lock().await.place_test_walker(player, at, grounded);
}

async fn advance(s: &Server, player: &str, seconds: u64) {
    let rt = s.runtime(player).await.unwrap();
    let mut room = rt.lock().await;
    let hz = SIMULATION_HZ as u64;
    room.game.tick = (room.game.tick + seconds * hz).div_ceil(hz) * hz;
    // Let the live walker controller settle after the deadline tick.
    for _ in 0..10 { room.tick(0.); }
}

async fn board_taxi(s: &Server, player: &str, world: usize, destination: &str) -> Value {
    let call = s.handle(player, cmd(world, "taxi_request", destination)).await.unwrap();
    assert_eq!(call["taxi"]["active"]["stage"], "waiting", "{call}");
    assert_eq!(call["taxi"]["active"]["destination"], destination);
    let seconds = call["taxi"]["active"]["remaining_s"].as_u64().unwrap();
    assert!(seconds > 0);
    advance(s, player, seconds).await;
    let ready = s.handle(player, cmd(world, "status", "")).await.unwrap();
    assert_eq!(ready["taxi"]["active"]["stage"], "ready", "{ready}");
    let id = ready["taxi"]["active"]["id"].as_str().unwrap();
    let riding = s.handle(player, cmd(world, "taxi_board", id)).await.unwrap();
    assert_eq!(riding["taxi"]["active"]["stage"], "riding", "{riding}");
    riding["taxi"]["active"].clone()
}

#[tokio::test]
async fn harbor_taxi_carries_reconnecting_owner_to_release_counter_and_keeps_the_impounded_car() {
    let (s, owner, identity, peer, world) = taxi_fixture().await;
    let rt = s.runtime(&owner).await.unwrap();
    stand(&s, &owner, PICKUP_FEET, true).await;
    let car = {
        let mut r = rt.lock().await;
        r.physics.vehicles.get_mut(&owner).unwrap().powertrain.fuel_liters = 11.;
        r.physics.vehicle_health.get_mut(&owner).unwrap().hp = 64.;
        r.physics.vehicles[&owner].body
    };
    let status = cmd(world, "status", "");
    let impound = s.handle(&owner, cmd(world, "yard_tow", "")).await.unwrap();
    let bay = impound["yard"]["bay"].as_u64().unwrap() as usize - 1;
    assert_eq!(impound["yard"]["can_reclaim"], false);
    let ride = board_taxi(&s, &owner, world, "yard").await;
    assert_eq!(ride["stop"], "yard");
    {
        let mut room = rt.lock().await;
        // The observer receives the cab on the ordinary shared walker lane.
        for _ in 0..5 { room.tick(0.); }
        let encoded = room.game.hub_frame.as_deref().unwrap();
        let frame: Value = serde_json::from_str(encoded).unwrap();
        let actor = frame["actors"].as_array().unwrap().iter().find(|a| a["id"] == owner).unwrap();
        assert!(actor["taxi"].is_object(), "{actor}");
        assert!(!encoded.contains(ride["id"].as_str().unwrap()), "trip controls are private to the rider");
    }
    let peer_board = s.handle(&peer, status.clone()).await.unwrap();
    assert!(peer_board["taxi"]["active"].is_null());
    assert!(s.handle(&peer, cmd(world, "taxi_board", ride["id"].as_str().unwrap())).await.is_err());
    assert!(s.handle(&owner, cmd(world, "yard_reclaim", "")).await.is_err());
    s.disconnect(&owner).await;
    let (returned, _, _) = test_socket(&s).await;
    s.handle(&returned, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    let resumed = s.handle(&returned, status.clone()).await.unwrap();
    assert_eq!(resumed["taxi"]["active"]["stage"], "riding");
    assert_eq!(resumed["yard"]["bay"], bay + 1);
    advance(&s, &returned, ride["remaining_s"].as_u64().unwrap()).await;
    let arrived = s.handle(&returned, status.clone()).await.unwrap();
    assert_eq!(arrived["taxi"]["active"]["stage"], "arrived", "{arrived}");
    assert_eq!(arrived["yard"]["can_reclaim"], true);
    assert_eq!(arrived["yard"]["held"], true);
    {
        let r = rt.lock().await;
        let feet = r.hub_feet(&returned).unwrap();
        assert!((feet[0] - COUNTER[0]).hypot(feet[2] - COUNTER[2]) < 4.);
        assert_eq!(r.physics.vehicles[&returned].body, car);
        let at = r.physics.bodies[car].translation();
        assert!((at.x - BAYS[bay][0]).hypot(at.z - BAYS[bay][2]) < 0.05);
        assert_eq!(r.physics.vehicles[&returned].powertrain.fuel_liters, 11.);
        assert_eq!(r.physics.vehicle_health[&returned].hp, 64.);
    }
    assert!(s.handle(&peer, cmd(world, "yard_reclaim", "")).await.is_err());
    assert_eq!(s.handle(&returned, cmd(world, "yard_reclaim", "")).await.unwrap()["yard"]["held"], false);
    let profile = identity["profile_id"].as_str().unwrap();
    assert_eq!(s.data.lock().await.profiles[profile].progression.cash, 0);
    cleanup(s).await;
}

#[tokio::test]
async fn harbor_taxi_requires_boarding_at_pickup_and_takes_only_the_walker_home() {
    let (s, owner, _, _, world) = taxi_fixture().await;
    let home = cmd(world, "taxi_request", "home");
    assert!(s.handle(&owner, home.clone()).await.is_err(), "driver is seated");
    stand(&s, &owner, PICKUP_FEET, false).await;
    assert!(s.handle(&owner, home.clone()).await.is_err(), "rider is airborne");
    stand(&s, &owner, PICKUP_FEET, true).await;
    assert!(s.handle(&owner, cmd(world + 1, "taxi_request", "home")).await.is_err());
    assert!(s.handle(&owner, cmd(world, "taxi_request", "unknown")).await.is_err());
    let waiting = s.handle(&owner, home.clone()).await.unwrap();
    let first_id = waiting["taxi"]["active"]["id"].as_str().unwrap();
    assert!(s.handle(&owner, cmd(world, "taxi_board", first_id)).await.is_err());
    assert_eq!(waiting["taxi"]["active"]["stage"], "waiting");
    assert!(s.handle(&owner, home.clone()).await.is_err());
    let current = s.handle(&owner, cmd(world, "status", "")).await.unwrap();
    assert_eq!(current["taxi"]["active"]["id"], first_id);
    assert_eq!(current["taxi"]["active"]["remaining_s"], waiting["taxi"]["active"]["remaining_s"]);
    let seconds = waiting["taxi"]["active"]["remaining_s"].as_u64().unwrap();
    advance(&s, &owner, seconds).await;
    let rt = s.runtime(&owner).await.unwrap();
    {
        let mut room = rt.lock().await;
        for _ in 0..100 {
            room.hub_input(&owner, world, serde_json::from_value(json!({"x": 1., "z": 0., "run": true})).unwrap());
            room.tick(0.);
        }
        assert!(room.hub_feet(&owner).unwrap()[0] - PICKUP_FEET[0] > 4.);
    }
    assert!(s.handle(&owner, cmd(world, "taxi_board", first_id)).await.is_err());
    s.handle(&owner, cmd(world, "taxi_cancel", first_id)).await.unwrap();
    assert!(s.handle(&owner, cmd(world, "status", "")).await.unwrap()["taxi"]["active"].is_null());
    let (car, start) = {
        let r = rt.lock().await;
        let car = r.physics.vehicles[&owner].body;
        (car, *r.physics.bodies[car].translation())
    };
    let ride = board_taxi(&s, &owner, world, "home").await;
    assert_ne!(ride["id"], first_id);
    assert!(s.handle(&owner, cmd(world, "taxi_cancel", first_id)).await.is_err());
    advance(&s, &owner, ride["remaining_s"].as_u64().unwrap()).await;
    let board = s.handle(&owner, cmd(world, "status", "")).await.unwrap();
    assert_eq!(board["taxi"]["active"]["stage"], "arrived", "{board}");
    assert_eq!(board["taxi"]["active"]["stop"], "home");
    assert_eq!(board["taxi"]["can_enter_home"], true, "{board}");
    assert_eq!(board["yard"]["held"], false);
    let room = rt.lock().await;
    let feet = room.hub_feet(&owner).unwrap();
    assert!((feet[0] + 380.).hypot(feet[2] + 305.) < 8., "{feet:?}");
    assert_eq!(room.physics.vehicles[&owner].body, car);
    assert!((room.physics.bodies[car].translation() - start).norm() < 0.3);
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
async fn harbor_taxi_drops_an_overflow_owner_beside_their_stored_car() {
    use crate::{server::parking_rules::Reason, tow_yard::OVERFLOW};

    let (s, owner, _, _, world) = taxi_fixture().await;
    let rt = s.runtime(&owner).await.unwrap();
    stand(&s, &owner, PICKUP_FEET, true).await;
    let car = {
        let mut r = rt.lock().await;
        for [x, y, z] in BAYS {
            r.physics.colliders.insert(
                ColliderBuilder::cuboid(1.3, 1.2, 2.7).translation(vector![x, y + 1.3, z]).build()
            );
        }
        r.await_city_bay(&owner, "overflow", "brz".into(), Reason::Traffic);
        r.advance_waiting_bays();
        r.physics.vehicles[&owner].body
    };
    let stored = s.handle(&owner, cmd(world, "status", "")).await.unwrap();
    assert_eq!(stored["parking_tow"]["active"]["overflow"], true, "{stored}");
    let ride = board_taxi(&s, &owner, world, "yard").await;
    assert_eq!(ride["stop"], "overflow");
    advance(&s, &owner, ride["remaining_s"].as_u64().unwrap()).await;
    let arrived = s.handle(&owner, cmd(world, "status", "")).await.unwrap();
    assert_eq!(arrived["taxi"]["active"]["stage"], "arrived", "{arrived}");
    assert_eq!(arrived["taxi"]["active"]["stop"], "overflow");
    assert_eq!(arrived["parking_tow"]["active"]["can_reclaim"], true);
    {
        let r = rt.lock().await;
        let feet = r.hub_feet(&owner).unwrap();
        assert!((feet[0] - OVERFLOW[0]).hypot(feet[2] - OVERFLOW[2]) < 4., "{feet:?}");
        assert_eq!(r.physics.vehicles[&owner].body, car);
    }
    let released = s.handle(&owner, cmd(world, "yard_reclaim", "")).await.unwrap();
    assert!(released["parking_tow"]["active"].is_null());
    assert!(rt.lock().await.physics.bodies[car].is_enabled());
    cleanup(s).await;
}

#[tokio::test]
async fn harbor_taxi_keeps_the_rider_until_the_destination_has_safe_ground() {
    let (s, owner, _, _, world) = taxi_fixture().await;
    stand(&s, &owner, PICKUP_FEET, true).await;
    let ride = board_taxi(&s, &owner, world, "yard").await;
    let rt = s.runtime(&owner).await.unwrap();
    let barrier = {
        let mut r = rt.lock().await;
        let [x, y, z] = COUNTER;
        r.physics.colliders.insert(
            ColliderBuilder::cuboid(4., 2., 4.).translation(vector![x, y + 2., z]).build()
        )
    };
    advance(&s, &owner, ride["remaining_s"].as_u64().unwrap()).await;
    let blocked = s.handle(&owner, cmd(world, "status", "")).await.unwrap();
    assert_eq!(blocked["taxi"]["active"]["stage"], "riding");
    assert_eq!(blocked["taxi"]["active"]["remaining_s"], 0);
    {
        let mut r = rt.lock().await;
        let feet = r.hub_feet(&owner).unwrap();
        assert!((feet[0] - COUNTER[0]).hypot(feet[2] - COUNTER[2]) > 4.);
        let w = &mut r.physics;
        w.colliders.remove(barrier, &mut w.island_manager, &mut w.bodies, true);
    }
    advance(&s, &owner, 1).await;
    let arrived = s.handle(&owner, cmd(world, "status", "")).await.unwrap();
    assert_eq!(arrived["taxi"]["active"]["stage"], "arrived", "{arrived}");
    assert_eq!(arrived["taxi"]["active"]["id"], ride["id"]);
    cleanup(s).await;
}

#[tokio::test]
async fn on_shift_driver_takes_a_consenting_player_to_the_yard_and_gets_paid_once() {
    let (s, rider, _, driver, world) = taxi_fixture().await;
    // Both ends of this route are on the same full-size recovery apron.
    park(&s, &driver, [-326., 0., -296.], std::f32::consts::FRAC_PI_2).await;
    stand(&s, &rider, [-326., 0.025, -293.2], true).await;
    s.handle(&driver, cmd(world,"rideshare_start","")).await.unwrap();
    let call = s.handle(&rider, cmd(world,"taxi_request","yard")).await.unwrap();
    let booking = call["taxi"]["active"]["id"].as_str().unwrap();
    assert_eq!(call["taxi"]["active"]["provider"],"seeking");
    let board = s.handle(&driver, cmd(world,"status","")).await.unwrap();
    let offer = board["rideshare"]["offers"].as_array().unwrap().iter().find(|o|o["live"] == true).unwrap();
    assert_eq!(offer["id"],booking);
    let accepted = s.handle(&driver,cmd(world,"rideshare_accept",booking)).await.unwrap();
    let ticket = accepted["rideshare"]["active"]["id"].as_str().unwrap();
    assert!(s.handle(&driver,cmd(world,"rideshare_pickup",ticket)).await.is_err());
    advance(&s,&rider,0).await;
    let waiting = s.handle(&rider,cmd(world,"status","")).await.unwrap();
    assert_eq!(waiting["taxi"]["active"]["can_board"],true,"{waiting}");
    let seated = s.handle(&rider,cmd(world,"taxi_board",booking)).await.unwrap();
    assert_eq!(seated["taxi"]["active"]["seat"],"rear_right");
    assert_eq!(seated["taxi"]["active"]["provider"],"player");
    assert_eq!(seated["taxi"]["active"]["stage"],"riding");
    let boarded = s.handle(&driver,cmd(world,"status","")).await.unwrap();
    assert_eq!(boarded["rideshare"]["active"]["phase"],"onboard");
    assert!(s.handle(&driver,cmd(world,"rideshare_dropoff",ticket)).await.is_err());
    travel(&s,&driver,Vector::x()*8.,34.).await;
    advance(&s,&rider,0).await;
    let rt = s.runtime(&driver).await.unwrap();
    assert!((rt.lock().await.hub_feet(&rider).unwrap()[0] + 292.).abs() < 4.);
    let done = s.handle(&driver,cmd(world,"rideshare_dropoff",ticket)).await.unwrap();
    assert_eq!(done["rideshare"]["receipt"]["fare"],offer["fare"]);
    assert_eq!(s.handle(&driver,cmd(world,"rideshare_dropoff",ticket)).await.unwrap()["rideshare"]["receipt"],done["rideshare"]["receipt"]);
    let arrived = s.handle(&rider,cmd(world,"status","")).await.unwrap();
    assert_eq!(arrived["taxi"]["active"]["stage"],"arrived");
    let room = rt.lock().await;
    let original = room.physics.bodies[room.physics.vehicles[&rider].body].translation();
    assert!((original.x + 340.).abs() < 0.5,"the rider's car stays parked");
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
async fn ride_share_cancellation_and_driver_disconnect_restore_the_existing_city_booking() {
    let (s, rider, _, driver, world) = taxi_fixture().await;
    stand(&s,&rider,PICKUP_FEET,true).await;
    s.handle(&driver,cmd(world,"rideshare_start","")).await.unwrap();
    let call = s.handle(&rider,cmd(world,"taxi_request","home")).await.unwrap();
    let booking = call["taxi"]["active"]["id"].as_str().unwrap();
    let claim = s.handle(&driver,cmd(world,"rideshare_accept",booking)).await.unwrap();
    let fare = claim["rideshare"]["active"]["id"].as_str().unwrap();
    assert!(s.handle(&rider,cmd(world,"taxi_board",booking)).await.is_err());
    assert!(s.handle(&rider,cmd(world,"taxi_fallback","old")).await.is_err());
    let city = s.handle(&rider,cmd(world,"taxi_fallback",booking)).await.unwrap();
    assert_eq!(city["taxi"]["active"]["provider"],"city");
    assert!(s.handle(&driver,cmd(world,"rideshare_dropoff",fare)).await.is_err());
    s.handle(&rider,cmd(world,"taxi_cancel",booking)).await.unwrap();
    let retry = s.handle(&rider,cmd(world,"taxi_request","home")).await.unwrap();
    let replacement = retry["taxi"]["active"]["id"].as_str().unwrap();
    assert_ne!(replacement,booking);
    s.handle(&driver,cmd(world,"rideshare_accept",replacement)).await.unwrap();
    let rt=s.runtime(&rider).await.unwrap();
    rt.lock().await.detach(&driver);
    advance(&s,&rider,0).await;
    let recovered=s.handle(&rider,cmd(world,"status","")).await.unwrap();
    assert_eq!(recovered["taxi"]["active"]["id"],replacement);
    assert_eq!(recovered["taxi"]["active"]["provider"],"city");
    advance(&s,&rider,6).await;
    assert_eq!(s.handle(&rider,cmd(world,"status","")).await.unwrap()["taxi"]["active"]["stage"],"ready");
    cleanup(s).await;
}

struct Pool {
    s: Server, first: String, second: String, driver: String, world: usize,
    first_id: String, second_id: String, ticket: String, group: Value,
}

async fn waiting_pool() -> Pool {
    let (s, first, _, driver, world) = taxi_fixture().await;
    let (second, _, _) = client(&s,"Second passenger").await;
    s.spawn(&second,"harbor_loop","cx30").await.unwrap();
    park(&s,&second,[-354.,0.,-270.],0.).await;
    park(&s,&driver,[-326.,0.,-296.],std::f32::consts::FRAC_PI_2).await;
    stand(&s,&first,[-326.,0.025,-293.2],true).await;
    stand(&s,&second,[-324.5,0.025,-293.1],true).await;
    s.handle(&driver,cmd(world,"rideshare_start","")).await.unwrap();
    let first_call = s.handle(&first,cmd(world,"taxi_request","yard")).await.unwrap();
    let second_call = s.handle(&second,cmd(world,"taxi_request","yard")).await.unwrap();
    let first_id = first_call["taxi"]["active"]["id"].as_str().unwrap();
    let second_id = second_call["taxi"]["active"]["id"].as_str().unwrap();
    let board = s.handle(&driver,cmd(world,"status","")).await.unwrap();
    let group = board["rideshare"]["offers"].as_array().unwrap().iter()
        .find(|o| o["live"] == true && o["party_size"] == 2).expect("a pooled ride to the same counter");
    let claim = s.handle(&driver,cmd(world,"rideshare_accept",group["id"].as_str().unwrap())).await.unwrap();
    let ticket = claim["rideshare"]["active"]["id"].as_str().unwrap();
    advance(&s,&first,0).await;
    Pool { s, first, second, driver, world, first_id:first_id.into(), second_id:second_id.into(), ticket:ticket.into(), group:group.clone() }
}

#[tokio::test]
async fn pooled_players_choose_to_board_and_leave_in_distinct_seats_at_the_same_stop() {
    let Pool { s,first,second,driver,world,first_id,second_id,ticket,group } = waiting_pool().await;
    let one = s.handle(&second,cmd(world,"taxi_board",&second_id)).await.unwrap();
    assert_eq!(one["taxi"]["active"]["seat"],"rear_right");
    assert_eq!(one["taxi"]["active"]["vehicle"],"sierra");
    let partial = s.handle(&driver,cmd(world,"status","")).await.unwrap();
    assert_eq!(partial["rideshare"]["active"]["boarded"],1);
    assert!(s.handle(&second,cmd(world,"taxi_board",&first_id)).await.is_err());
    let two = s.handle(&first,cmd(world,"taxi_board",&first_id)).await.unwrap();
    assert_eq!(two["taxi"]["active"]["seat"],"rear_left");
    let full = s.handle(&driver,cmd(world,"status","")).await.unwrap();
    assert_eq!(full["rideshare"]["active"]["phase"],"onboard");
    travel(&s,&driver,Vector::x()*8.,34.).await;
    advance(&s,&first,0).await;
    let done = s.handle(&driver,cmd(world,"rideshare_dropoff",&ticket)).await.unwrap();
    assert_eq!(done["rideshare"]["receipt"]["fare"],group["fare"]);
    let rt = s.runtime(&driver).await.unwrap();
    for rider in [&first,&second] {
        assert_eq!(s.handle(rider,cmd(world,"status","")).await.unwrap()["taxi"]["active"]["stage"],"arrived");
    }
    let room=rt.lock().await;
    let a = Vector::from(room.hub_feet(&first).unwrap());
    let b = Vector::from(room.hub_feet(&second).unwrap());
    assert!((a-b).norm() >= 0.85,"each pedestrian gets a clear landing");
    drop(room);
    cleanup(s).await;
}

#[tokio::test]
async fn departing_with_one_rider_releases_the_other_and_pays_only_the_completed_seat() {
    let Pool { s,first,second,driver,world,first_id,second_id,ticket,group } = waiting_pool().await;
    assert!(s.handle(&driver,cmd(world,"rideshare_depart",&ticket)).await.is_err());
    s.handle(&first,cmd(world,"taxi_board",&first_id)).await.unwrap();
    let departed=s.handle(&driver,cmd(world,"rideshare_depart",&ticket)).await.unwrap();
    assert_eq!(departed["rideshare"]["active"]["phase"],"onboard");
    assert_eq!(departed["rideshare"]["active"]["offer"]["party_size"],1);
    let expected = group["fare"].as_u64().unwrap() - 5;
    assert_eq!(departed["rideshare"]["active"]["offer"]["fare"],expected);
    let fallback = s.handle(&second,cmd(world,"status","")).await.unwrap();
    assert_eq!(fallback["taxi"]["active"]["id"],second_id);
    assert_eq!(fallback["taxi"]["active"]["provider"],"city");
    assert_eq!(fallback["taxi"]["active"]["stage"],"waiting");
    assert!(s.handle(&second,cmd(world,"taxi_board",&second_id)).await.is_err());
    travel(&s,&driver,Vector::x()*8.,34.).await;
    advance(&s,&first,6).await;
    assert_eq!(s.handle(&second,cmd(world,"status","")).await.unwrap()["taxi"]["active"]["stage"],"ready");
    for _ in 0..2 {
        let done = s.handle(&driver,cmd(world,"rideshare_dropoff",&ticket)).await.unwrap();
        assert_eq!(done["rideshare"]["receipt"]["fare"],expected);
    }
    cleanup(s).await;
}
