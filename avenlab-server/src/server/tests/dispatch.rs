//! Real admission, installed road contacts, control-plane commands and SQLite.
//! We prescribe speed for repeatable journeys; the simulation owns wheel
//! contacts, distances, docking progress, cargo mass and settlement.
use super::*;
use crate::{physics::SIMULATION_DT, tow_yard::PICKUP};
use rapier3d::prelude::*;

mod flatbed_trip;
mod parking_tow;
mod friend_transport;
mod taxi;
mod rideshare;
mod curbside;

async fn fixture() -> (Server, String, String, usize) {
    let mut s = server(2, 6);
    s.accounts = Some(AccountAccess::default());
    let (p, identity, _) = client(&s, "Hauler").await;
    s.spawn(&p, "harbor_loop", "sierra").await.unwrap();
    let world = s.connections.lock().await[&p].world_id.unwrap();
    (s, p, identity["profile_id"].as_str().unwrap().into(), world)
}

fn cmd(world: usize, command: &str, id: &str) -> Value {
    json!({"action":"dispatch","world":world,"command":command,"id":id})
}

async fn park(s: &Server, p: &str, [x, y, z]: [f32; 3], yaw: f32) {
    let runtime = s.runtime(p).await.unwrap();
    let mut room = runtime.lock().await;
    let w = &mut room.physics;
    let height = w.vehicles[p].config.nominal_chassis_y(y);
    w.relocate_vehicle(p, Isometry::new(vector![x, height, z], Vector::y() * yaw));
    for _ in 0..35 {
        w.step(SIMULATION_DT);
    }
}

async fn check_mass(s: &Server, p: &str, kg: f32) {
    let runtime = s.runtime(p).await.unwrap();
    let room = runtime.lock().await;
    let truck = &room.physics.vehicles[p];
    assert!((room.physics.bodies[truck.body].mass() - truck.config.mass - kg).abs() < 0.1);
}

async fn travel(s: &Server, p: &str, velocity: Vector<f32>, meters: f32) {
    let runtime = s.runtime(p).await.unwrap();
    let mut room = runtime.lock().await;
    let w = &mut room.physics;
    let h = w.vehicles[p].body;
    let start = *w.bodies[h].translation();
    let direction = velocity.normalize();
    for _ in 0..(meters / velocity.norm() / SIMULATION_DT).ceil() as usize + 30 {
        if (w.bodies[h].translation() - start).dot(&direction) >= meters {
            break;
        }
        let mut v = velocity;
        v.y = w.bodies[h].linvel().y;
        w.bodies[h].set_linvel(v, true);
        w.step(SIMULATION_DT);
    }
    assert!((w.bodies[h].translation() - start).dot(&direction) >= meters);
    w.bodies[h].set_linvel(Vector::zeros(), true);
    for _ in 0..25 {
        w.step(SIMULATION_DT);
    }
}

#[tokio::test]
async fn only_the_joined_truck_can_manage_its_load_and_peers_only_see_the_cargo() {
    let (s, p, owner, world) = fixture().await;
    let (b, _, _) = client(&s, "Observer").await;
    let accept = cmd(world, "freight_accept", "cable");
    assert!(s.handle(&b, accept.clone()).await.is_err());
    s.spawn(&b, "harbor_loop", "brz").await.unwrap();
    assert!(s.handle(&b, accept.clone()).await.is_err());
    assert!(
        s.handle(&p, cmd(world + 1, "freight_accept", "cable"))
            .await
            .is_err()
    );
    assert!(
        s.handle(&p, cmd(world, "freight_accept", "invented"))
            .await
            .is_err()
    );
    let board = s.handle(&p, accept.clone()).await.unwrap();
    let ticket = board["freight"]["active"]["id"].as_str().unwrap();
    assert_eq!(
        s.handle(&p, accept).await.unwrap()["freight"]["active"]["id"],
        ticket
    );
    assert!(
        s.handle(&p, cmd(world, "freight_accept", "pumps"))
            .await
            .is_err()
    );
    let mut load = cmd(world, "freight_load", ticket);
    load["position"] = json!(PICKUP);
    load["kg"] = json!(1);
    assert!(s.handle(&p, load.clone()).await.is_err());
    check_mass(&s, &p, 0.).await;
    park(&s, &p, PICKUP, 0.).await;
    for _ in 0..2 {
        assert_eq!(
            s.handle(&p, load.clone()).await.unwrap()["freight"]["active"]["loaded"],
            true
        );
        check_mass(&s, &p, 760.).await;
    }
    let status = cmd(world, "status", "");
    let peer = s.handle(&b, status.clone()).await.unwrap();
    assert_eq!(peer["loads"], json!([{"player":p,"offer":"cable"}]));
    assert!(peer["freight"]["active"].is_null());
    assert!(!peer.to_string().contains(ticket) && !peer.to_string().contains(&owner));

    // Even a genuine reverse into the narrow dock cannot bypass the haul.
    park(&s, &p, [-455., 0.06, 232.], 0.).await;
    travel(&s, &p, -Vector::z() * 2., 7.).await;
    let board = s.handle(&p, status.clone()).await.unwrap();
    let job = &board["freight"]["active"];
    assert!(job["remaining_m"].as_u64().unwrap() > 500, "{job}");
    assert!(job["dock"]["reverse_m"].as_f64().unwrap() >= 5., "{job}");
    assert_eq!(job["can_deliver"], false);
    assert!(
        s.handle(&p, cmd(world, "freight_deliver", ticket))
            .await
            .is_err()
    );
    let cancel = cmd(world, "freight_cancel", ticket);
    assert!(s.handle(&b, cancel.clone()).await.is_err());
    assert!(
        s.handle(&p, cmd(world, "freight_cancel", "stale"))
            .await
            .is_err()
    );
    check_mass(&s, &p, 760.).await;
    assert!(s.handle(&p, cancel).await.unwrap()["freight"]["active"].is_null());
    assert_eq!(s.handle(&b, status).await.unwrap()["loads"], json!([]));
    check_mass(&s, &p, 0.).await;
    assert_eq!(s.data.lock().await.profiles[&owner].progression.cash, 0);
    cleanup(s).await;
}

#[tokio::test]
async fn loaded_distance_then_reverse_and_park_are_required_for_one_durable_payment() {
    let (s, p, owner, world) = fixture().await;
    park(&s, &p, PICKUP, 0.).await;
    let board = s
        .handle(&p, cmd(world, "freight_accept", "pumps"))
        .await
        .unwrap();
    let ticket = board["freight"]["active"]["id"].as_str().unwrap();
    s.handle(&p, cmd(world, "freight_load", ticket))
        .await
        .unwrap();
    check_mass(&s, &p, 320.).await;
    // Run a continuous stretch of South Avenue with all contacts simulated.
    park(&s, &p, [-330., 0., -270.], std::f32::consts::FRAC_PI_2).await;
    travel(&s, &p, Vector::x() * 35., 435.).await;
    park(&s, &p, [108., 0., -289.], 0.).await;
    let status = cmd(world, "status", "");
    let board = s.handle(&p, status.clone()).await.unwrap();
    let job = &board["freight"]["active"];
    assert_eq!(job["remaining_m"], 0, "{job}");
    assert_eq!(job["can_deliver"], false, "arriving without reversing");
    let mut deliver = cmd(world, "freight_deliver", ticket);
    deliver["reverse_m"] = json!(20);
    deliver["can_deliver"] = json!(true);
    deliver["avb"] = json!(999999);
    assert!(s.handle(&p, deliver.clone()).await.is_err());
    park(&s, &p, [108., 0., -282.], 0.).await;
    travel(&s, &p, -Vector::z() * 2., 7.).await;
    let board = s.handle(&p, status.clone()).await.unwrap();
    assert_eq!(board["freight"]["active"]["can_deliver"], true, "{board}");

    let path = s.path.with_extension("sqlite3");
    let db = rusqlite::Connection::open(&path).unwrap();
    db.execute_batch(
        "CREATE TRIGGER reject_freight BEFORE UPDATE ON player_profiles
        BEGIN SELECT RAISE(ABORT,'injected freight save failure'); END;",
    )
    .unwrap();
    assert!(s.handle(&p, deliver.clone()).await.is_err());
    let retry = s.handle(&p, status).await.unwrap();
    assert_eq!(retry["freight"]["active"]["id"], ticket);
    assert!(retry["freight"]["receipt"].is_null());
    assert_eq!(s.data.lock().await.profiles[&owner].progression.cash, 0);
    check_mass(&s, &p, 320.).await;
    db.execute_batch("DROP TRIGGER reject_freight;").unwrap();
    drop(db);
    for _ in 0..2 {
        let paid = s.handle(&p, deliver.clone()).await.unwrap();
        assert!(paid["freight"]["active"].is_null());
        assert_eq!(
            paid["freight"]["receipt"],
            json!({"id":ticket,"offer":"pumps","avb":65})
        );
        check_mass(&s, &p, 0.).await;
    }
    let saved = database::load_or_import(&path, &s.path).unwrap();
    let progress = &saved.profiles[&owner].progression;
    assert_eq!(progress.cash, 65);
    assert_eq!(progress.freight_receipt.as_ref().unwrap().id, ticket);
    cleanup(s).await;
}

#[tokio::test]
async fn flatbed_requires_clear_space_and_a_real_deck_reverse_before_one_payment() {
    let (s, p, owner, world) = fixture().await;
    let runtime = s.runtime(&p).await.unwrap();
    let accept = cmd(world, "freight_accept", "flatbed");
    let status = cmd(world, "status", "");
    let first = s.handle(&p, accept.clone()).await.unwrap();
    let old = first["freight"]["active"]["id"].as_str().unwrap();
    let hitch = cmd(world, "freight_load", old);
    park(&s, &p, PICKUP, std::f32::consts::PI).await;
    assert!(s.handle(&p, hitch.clone()).await.is_err());
    park(&s, &p, PICKUP, 0.).await;
    let (peer, _, _) = client(&s, "Parked driver").await;
    s.spawn(&peer, "harbor_loop", "brz").await.unwrap();
    park(&s, &peer, [-292., 0., -323.], 0.).await;
    let blocked = s.handle(&p, status.clone()).await.unwrap();
    assert_eq!(blocked["freight"]["active"]["can_load"], false);
    assert!(s.handle(&p, hitch.clone()).await.is_err());
    assert!(runtime.lock().await.physics.trailers.is_empty());
    park(&s, &peer, crate::tow_yard::BAYS[0], 0.).await;
    s.handle(&p, hitch).await.unwrap();
    let tractor = runtime.lock().await.physics.vehicles[&p].body;
    let original = runtime.lock().await.physics.trailers[&tractor].body;

    // A recovery cannot drag the old rig through the map or keep its ticket.
    park(&s, &p, PICKUP, 0.).await;
    {
        let room = runtime.lock().await;
        assert!(!room.physics.bodies.contains(original));
        assert!(room.physics.trailers.is_empty());
        assert!(room.physics.vehicles[&p].freight.is_none());
    }
    let next = s.handle(&p, accept).await.unwrap();
    let ticket = next["freight"]["active"]["id"].as_str().unwrap();
    assert_ne!(old, ticket);
    let load = cmd(world, "freight_load", ticket);
    s.handle(&p, load.clone()).await.unwrap();
    let deck = runtime.lock().await.physics.trailers[&tractor].body;
    let board = s.handle(&p, load).await.unwrap();
    assert!(board["freight"]["active"]["remaining_m"].as_u64().unwrap() > 350);
    check_mass(&s, &p, 0.).await;
    let deliver = cmd(world, "freight_deliver", ticket);
    assert!(s.handle(&peer, deliver.clone()).await.is_err());
    {
        let mut room = runtime.lock().await;
        let w = &mut room.physics;
        assert_eq!(w.trailers.len(), 1);
        assert_eq!(w.trailers[&tractor].body, deck);
        assert!((w.bodies[deck].mass() - 1770.).abs() < 0.1);
        // Skip only the cross-town haul. Move the intact rig to a straight
        // approach, with the deck seven metres ahead of the bay center.
        let start = *w.bodies[deck].translation();
        let shift = vector![108. - start.x, 0., -282. - start.z];
        for h in [tractor, deck] {
            let pos = *w.bodies[h].translation() + shift;
            w.bodies[h].set_translation(pos, true);
        }
        w.vehicles
            .get_mut(&p)
            .unwrap()
            .freight
            .as_mut()
            .unwrap()
            .finish_test_haul();
        for _ in 0..45 {
            w.step(SIMULATION_DT);
        }
    }
    let approach = s.handle(&p, status.clone()).await.unwrap();
    assert_eq!(approach["freight"]["active"]["remaining_m"], 0);
    assert!(s.handle(&p, deliver.clone()).await.is_err());
    // Even a stopped tractor cannot release a trailer that is still moving.
    runtime.lock().await.physics.bodies[deck].set_linvel(-Vector::z(), true);
    assert!(
        s.handle(&p, cmd(world, "freight_cancel", ticket))
            .await
            .is_err()
    );
    {
        let mut room = runtime.lock().await;
        let w = &mut room.physics;
        let truck = w.vehicles.get_mut(&p).unwrap();
        truck.brake = 0.;
        truck.handbrake = 0.;
        for _ in 0..180 {
            if w.bodies[deck].translation().z <= -289. {
                break;
            }
            for h in [tractor, deck] {
                let vy = w.bodies[h].linvel().y;
                w.bodies[h].set_linvel(vector![0., vy, -3.], true);
            }
            w.step(SIMULATION_DT);
        }
        for h in [tractor, deck] {
            w.bodies[h].set_linvel(Vector::zeros(), true);
        }
        w.vehicles.get_mut(&p).unwrap().brake = 1.;
        for _ in 0..35 {
            w.step(SIMULATION_DT);
        }
        assert!(
            w.bodies[tractor].translation().z > -285.,
            "cab must be outside the bay"
        );
    }
    let board = s.handle(&p, status).await.unwrap();
    let active = &board["freight"]["active"];
    assert!(
        active["dock"]["reverse_m"].as_f64().unwrap() >= 6.,
        "{active}"
    );
    assert_eq!(active["can_deliver"], true, "{active}");
    for _ in 0..2 {
        let paid = s.handle(&p, deliver.clone()).await.unwrap();
        assert!(paid["freight"]["active"].is_null());
        assert_eq!(
            paid["freight"]["receipt"],
            json!({"id":ticket,"offer":"flatbed","avb":215})
        );
    }
    {
        let room = runtime.lock().await;
        assert!(!room.physics.bodies.contains(deck));
        assert!(room.physics.trailers.is_empty());
        assert_eq!(room.physics.vehicles[&p].body, tractor);
    }
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    assert_eq!(saved.profiles[&owner].progression.cash, 215);
    cleanup(s).await;
}

#[tokio::test]
async fn dispatch_prioritizes_a_confirmed_friend_and_routes_the_selected_call_only() {
    let (s, driver, owner, world) = fixture().await;
    let (friend, identity, _) = client(&s, "Friend in mud").await;
    let (other, _, _) = client(&s, "Closer driver").await;
    s.handle(
        &driver,
        json!({"action":"friend_request","target":identity["profile_id"]}),
    )
    .await
    .unwrap();
    s.handle(&friend, json!({"action":"friend_accept","target":owner}))
        .await
        .unwrap();
    park(&s, &driver, [-320., 0., -270.], 0.).await;
    for (p, x) in [(&friend, -300.), (&other, -330.)] {
        s.spawn(p, "harbor_loop", "brz").await.unwrap();
        park(&s, p, [x, 0., -270.], 0.).await;
    }
    let room = s.runtime(&driver).await.unwrap();
    let status = cmd(world, "status", "");
    assert!(
        s.handle(&friend, cmd(world, "rescue_call", ""))
            .await
            .is_err()
    );
    for p in [&other, &friend] {
        room.lock()
            .await
            .physics
            .vehicles
            .get_mut(p)
            .unwrap()
            .tires
            .depth = 0.8;
        let board = s.handle(p, cmd(world, "rescue_call", "")).await.unwrap();
        assert_eq!(board["calling"], true);
    }
    let open = s.handle(&driver, status.clone()).await.unwrap();
    let calls = open["calls"].as_array().unwrap();
    assert_eq!(calls.len(), 2);
    assert_eq!(calls[0]["friend"], true);
    assert_eq!(calls[0]["name"], "Friend in mud");
    assert_eq!(calls[1]["friend"], false);
    assert!(calls[0]["meters"].as_u64().unwrap() > calls[1]["meters"].as_u64().unwrap());
    assert!(
        !open
            .to_string()
            .contains(identity["profile_id"].as_str().unwrap())
    );
    let ticket = calls[0]["id"].as_str().unwrap();
    assert!(
        s.handle(&driver, cmd(world, "rescue_accept", &friend))
            .await
            .is_err()
    );
    let claimed = s
        .handle(&driver, cmd(world, "rescue_accept", ticket))
        .await
        .unwrap();
    assert_eq!(claimed["calls"][0]["mine"], true);
    assert_eq!(
        s.handle(&friend, status.clone()).await.unwrap()["helper"],
        "Hauler"
    );
    assert!(s.handle(&other, status.clone()).await.unwrap()["helper"].is_null());
    let attached = s
        .handle(&driver, cmd(world, "rescue_assist", ticket))
        .await
        .unwrap();
    assert_eq!(attached["calls"][0]["attached"], true);
    s.handle(&friend, cmd(world, "rescue_cancel", ""))
        .await
        .unwrap();
    assert!(
        s.handle(&driver, cmd(world, "rescue_accept", ticket))
            .await
            .is_err()
    );
    let after = s.handle(&driver, status).await.unwrap();
    assert_eq!(after["calls"][0]["name"], "Closer driver");
    assert_eq!(s.data.lock().await.profiles[&owner].progression.cash, 0);
    cleanup(s).await;
}
