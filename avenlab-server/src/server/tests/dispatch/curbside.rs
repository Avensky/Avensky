//! The installed Harbor geometry and the shared queue visible to dispatch clients.
use super::*;
use crate::{physics::PhysicsWorld, server::rideshare::curb_stops::STOPS};

pub(super) fn party<'a>(board: &'a Value, id: &str) -> Option<&'a Value> {
    board["rideshare_parties"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == id)
}

// Only timers are accelerated. A normal room tick must service elapsed time,
// query chassis contacts, update the public revision and publish the transition.
pub(super) async fn advance_clock(s: &Server, driver: &str, seconds: u64) {
    let room = s.runtime(driver).await.unwrap();
    let mut room = room.lock().await;
    room.game.tick += seconds * crate::physics::SIMULATION_HZ as u64;
    for _ in 0..5 {
        room.tick(0.);
    }
}

fn check_walk_line(physics: &PhysicsWorld, from: [f32; 3], to: [f32; 3]) {
    let from = Vector::from(from);
    let delta = Vector::from(to) - from;
    let steps = (delta.norm() / 0.25).ceil().max(1.) as usize;
    let pedestrian = Capsule::new_y(0.5, 0.29);
    for sample in 0..=steps {
        let p = from + delta * (sample as f32 / steps as f32);
        let filter = QueryFilter::only_fixed().exclude_sensors();
        let ray = Ray::new(Point::from(p + Vector::y() * 0.65), -Vector::y());
        let (_, hit) = physics
            .query_pipeline
            .cast_ray_and_get_normal(&physics.bodies, &physics.colliders, &ray, 1.3, false, filter)
            .unwrap_or_else(|| panic!("Missing ground at {p:?}"));
        assert!(hit.normal.y >= 0.7, "Steep floor at {p:?}");
        let floor = ray.origin.y - hit.time_of_impact;
        assert!(
            (floor - p.y).abs() < 0.06,
            "Feet at {p:?} but actual floor y is {floor}"
        );
        let standing = Isometry::translation(p.x, floor + 0.84, p.z);
        assert!(
            physics
                .query_pipeline
                .intersection_with_shape(
                    &physics.bodies,
                    &physics.colliders,
                    &standing,
                    &pedestrian,
                    QueryFilter::default().exclude_sensors()
                )
                .is_none(),
            "Pedestrian intersects a vehicle or obstacle at {p:?}"
        );
    }
}

pub(super) async fn survey_walk(s: &Server, driver: &str, party: &Value) {
    let room = s.runtime(driver).await.unwrap();
    let room = room.lock().await;
    let feet = party["positions"].as_array().unwrap();
    let doors = party["doors"].as_array().unwrap();
    assert_eq!(feet.len(), doors.len());
    let read = |point: &Value| serde_json::from_value::<[f32; 3]>(point.clone()).unwrap();
    for (i, (feet, door)) in feet.iter().zip(doors).enumerate() {
        let (feet, door) = (read(feet), read(door));
        let via = party["via"].get(i).map(read).unwrap_or(feet);
        check_walk_line(&room.physics, feet, via);
        check_walk_line(&room.physics, via, door);
    }
}

#[test]
fn all_waiting_and_exit_rows_have_walkable_ground_and_clearance() {
    let mut physics = PhysicsWorld::new();
    physics.select_map("harbor_loop").unwrap();
    physics.query_pipeline.update(&physics.colliders);
    use crate::server::parking_rules::{Reason, Zones};
    let zones = Zones::from_map(physics.active_map_definition().unwrap());
    physics
        .spawn_vehicle_for_player("survey".into(), [0.; 3], "fortuner", "blue")
        .unwrap();
    let config = physics.vehicles["survey"].config;
    for stop in STOPS {
        let berth = Vector::from(stop.vehicle);
        let curb = Vector::from(stop.feet(0, 1));
        let outward = (curb - berth).normalize();
        let along = vector![-outward.z, 0., outward.x];
        let yaw = along.x.atan2(along.z);
        let pose = Isometry::new(
            vector![berth.x, config.nominal_chassis_y(berth.y), berth.z],
            Vector::y() * yaw,
        );
        let reason = zones.reason(&pose, config, false);
        assert!(
            !matches!(reason, Some(Reason::Traffic | Reason::Hydrant | Reason::RedCurb)),
            "{} pull-up obstructs {reason:?}",
            stop.name
        );
        for longitudinal in [-2.5, 0., 2.5] {
            for lateral in [-1., 0., 1.] {
                let corner = berth + along * longitudinal + outward * lateral;
                check_walk_line(&physics, corner.into(), corner.into());
            }
        }
        // Every supported party occupies a subsegment of this same strip.
        // Probe its full length once and verify every endpoint lies inside.
        let first = Vector::from(stop.feet(0, 6));
        let last = Vector::from(stop.exit(5, 6));
        let axis = (last - first).normalize();
        let length = (last - first).norm();
        check_walk_line(&physics, first.into(), last.into());
        for count in 1..=6 {
            for member in 0..count {
                let start = stop.feet(member, count);
                let exit = stop.exit(member, count);
                assert!((Vector::from(start) - berth).dot(&outward) > config.chassis_half_extents[0] + 0.8);
                assert!((Vector::from(exit) - berth).dot(&outward) > config.chassis_half_extents[0] + 0.8);
                for waiting in 0..6 {
                    assert!(
                        (Vector::from(exit) - Vector::from(stop.feet(waiting, 6))).norm() > 1.,
                        "Arrivals overlap the waiting group at {}",
                        stop.name
                    );
                }
                for point in [start, exit].map(Vector::from) {
                    let distance = (point - first).dot(&axis);
                    assert!((-0.01..=length + 0.01).contains(&distance));
                    assert!((point - (first + distance * axis)).norm() < 0.01);
                }
                if member > 0 {
                    let previous = Vector::from(stop.feet(member - 1, count));
                    assert!((Vector::from(start) - previous).norm() >= 1.);
                }
            }
        }
    }
}

fn solo_offer(board: &Value) -> &Value {
    board["rideshare"]["offers"]
        .as_array()
        .unwrap()
        .iter()
        .find(|offer| offer["party_size"] == 1 && offer["live"] == false)
        .unwrap()
}

#[tokio::test]
async fn simultaneous_drivers_share_one_claim_and_released_claims_get_fresh_tokens() {
    let (s, first, _, world) = fixture().await;
    let (second, _, _) = client(&s, "Second driver").await;
    s.spawn(&second, "harbor_loop", "fortuner").await.unwrap();
    let (observer, _, _) = client(&s, "Observer").await;
    s.spawn(&observer, "harbor_loop", "brz").await.unwrap();
    let a = s.handle(&first, cmd(world, "rideshare_start", "")).await.unwrap();
    let b = s.handle(&second, cmd(world, "rideshare_start", "")).await.unwrap();
    let public = s.handle(&observer, cmd(world, "status", "")).await.unwrap();
    assert_eq!(public["rideshare_parties"], a["rideshare_parties"]);
    assert_eq!(public["rideshare_parties"].as_array().unwrap().len(), 6);
    for size in 1..=6 {
        let count = public["rideshare_parties"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|p| p["phase"] == "waiting" && p["positions"].as_array().unwrap().len() == size)
            .count();
        assert_eq!(count, 1, "There should be one waiting party of {size}");
    }
    let offered = solo_offer(&a);
    assert_eq!(solo_offer(&b), offered);
    let id = offered["id"].as_str().unwrap();
    let appearance = offered["party"].as_str().unwrap();
    let (claim_a, claim_b) = tokio::join!(
        s.handle(&first, cmd(world, "rideshare_accept", id)),
        s.handle(&second, cmd(world, "rideshare_accept", id))
    );
    let (driver, competing, accepted) = match (claim_a, claim_b) {
        (Ok(accepted), Err(_)) => (&first, &second, accepted),
        (Err(_), Ok(accepted)) => (&second, &first, accepted),
        _ => panic!("Exactly one driver must acquire the shared pickup"),
    };
    let ticket = accepted["rideshare"]["active"]["id"].as_str().unwrap();
    let reserved = s.handle(competing, cmd(world, "status", "")).await.unwrap();
    let group = party(&reserved, appearance).unwrap();
    assert_eq!(group["phase"], "reserved");
    assert_eq!(group["driver"].as_str(), Some(driver.as_str()));
    assert!(reserved["rideshare"]["active"].is_null() && !reserved.to_string().contains(ticket));
    assert!(
        !reserved["rideshare"]["offers"]
            .as_array()
            .unwrap()
            .iter()
            .any(|o| o["party"] == appearance)
    );

    let released = s.handle(driver, cmd(world, "rideshare_cancel", ticket)).await.unwrap();
    assert!(released["rideshare"]["active"].is_null());
    let new_offer = solo_offer(&released);
    let fresh_id = new_offer["id"].as_str().unwrap();
    assert_ne!(fresh_id, id);
    assert_eq!(new_offer["party"], appearance);
    assert_eq!(party(&released, appearance).unwrap()["phase"], "waiting");
    assert!(s.handle(competing, cmd(world, "rideshare_accept", id)).await.is_err());
    let new_claim = s
        .handle(competing, cmd(world, "rideshare_accept", fresh_id))
        .await
        .unwrap();
    let second_ticket = new_claim["rideshare"]["active"]["id"].as_str().unwrap();
    assert_ne!(second_ticket, ticket);
    advance_clock(&s, competing, 181).await;
    let expired = s.handle(competing, cmd(world, "status", "")).await.unwrap();
    assert!(expired["rideshare"]["active"].is_null());
    assert_eq!(party(&expired, appearance).unwrap()["phase"], "waiting");
    assert_ne!(solo_offer(&expired)["id"], fresh_id);
    assert!(
        s.handle(competing, cmd(world, "rideshare_pickup", second_ticket))
            .await
            .is_err()
    );
    assert!(
        s.handle(driver, cmd(world, "rideshare_accept", fresh_id))
            .await
            .is_err()
    );
    cleanup(s).await;
}

#[tokio::test]
async fn a_blocked_curb_or_moving_driver_cannot_board_the_group() {
    let (s, driver, _, world) = fixture().await;
    let (blocker, _, _) = client(&s, "Parked driver").await;
    s.spawn(&blocker, "harbor_loop", "brz").await.unwrap();
    let stop = STOPS[0];
    let along = std::f32::consts::FRAC_PI_2;
    park(&s, &driver, stop.vehicle, along).await;
    // Park across the walking passenger's starting position.
    park(&s, &blocker, stop.feet(0, 1), along).await;
    let board = s.handle(&driver, cmd(world, "rideshare_start", "")).await.unwrap();
    let offer = solo_offer(&board);
    let appearance = offer["party"].as_str().unwrap();
    let accepted = s
        .handle(&driver, cmd(world, "rideshare_accept", offer["id"].as_str().unwrap()))
        .await
        .unwrap();
    let ticket = accepted["rideshare"]["active"]["id"].as_str().unwrap();
    let pickup = cmd(world, "rideshare_pickup", ticket);
    assert_eq!(accepted["rideshare"]["active"]["can_pickup"], false);
    assert!(s.handle(&driver, pickup.clone()).await.is_err());

    // Once the taxi can reach the group again, an interrupted walk retains
    // the reservation. Passengers never appear in a rolling car's seats.
    park(&s, &blocker, STOPS[1].vehicle, along).await;
    let boarding = s.handle(&driver, pickup.clone()).await.unwrap();
    assert_eq!(party(&boarding, appearance).unwrap()["phase"], "boarding");
    {
        let runtime = s.runtime(&driver).await.unwrap();
        let mut room = runtime.lock().await;
        let chassis = room.physics.vehicles[&driver].body;
        room.physics.bodies[chassis].set_linvel(Vector::x() * 3., true);
        room.tick(0.);
        room.physics.bodies[chassis].set_linvel(Vector::zeros(), true);
        for _ in 0..30 {
            room.tick(0.);
        }
    }
    let stopped = s.handle(&driver, cmd(world, "status", "")).await.unwrap();
    assert_eq!(stopped["rideshare"]["active"]["id"], ticket);
    assert_eq!(stopped["rideshare"]["active"]["seats"], json!([]));
    assert_eq!(stopped["rideshare_cars"], json!([]));
    assert_eq!(party(&stopped, appearance).unwrap()["phase"], "reserved");
    s.handle(&driver, pickup.clone()).await.unwrap();
    park(&s, &blocker, stop.feet(0, 1), along).await;
    {
        let runtime = s.runtime(&driver).await.unwrap();
        let mut room = runtime.lock().await;
        for _ in 0..32 {
            room.tick(0.);
        }
    }
    let interrupted = s.handle(&driver, cmd(world, "status", "")).await.unwrap();
    assert_eq!(party(&interrupted, appearance).unwrap()["phase"], "reserved");
    assert_eq!(interrupted["rideshare"]["active"]["id"], ticket);
    assert_eq!(interrupted["rideshare"]["active"]["can_pickup"], false);
    assert_eq!(interrupted["rideshare_cars"], json!([]));
    park(&s, &blocker, STOPS[1].vehicle, along).await;
    s.handle(&driver, pickup).await.unwrap();
    advance_clock(&s, &driver, 5).await;
    let onboard = s.handle(&blocker, cmd(world, "status", "")).await.unwrap();
    assert!(party(&onboard, appearance).is_none());
    assert_eq!(onboard["rideshare_cars"][0]["seats"], json!(["rear_right"]));
    cleanup(s).await;
}

#[tokio::test]
async fn every_posted_harbor_pickup_has_a_routable_door_for_all_members() {
    let (s, _observer, _, world) = fixture().await;
    let (driver, _, _) = client(&s, "Six-seat driver").await;
    s.spawn(&driver, "harbor_loop", "fortuner").await.unwrap();
    for (i, stop) in STOPS.into_iter().enumerate() {
        let along = stop.facing_yaw() + std::f32::consts::FRAC_PI_2;
        park(&s, &driver, stop.vehicle, along).await;
        let shift = s.handle(&driver, cmd(world, "rideshare_start", "")).await.unwrap();
        let offer = shift["rideshare"]["offers"]
            .as_array()
            .unwrap()
            .iter()
            .find(|o| o["party_size"] == i + 1 && o["live"] == false)
            .unwrap();
        let booking = offer["id"].as_str().unwrap();
        let appearance = offer["party"].as_str().unwrap();
        let reserve = s
            .handle(&driver, cmd(world, "rideshare_accept", booking))
            .await
            .unwrap();
        let ticket = reserve["rideshare"]["active"]["id"].as_str().unwrap();
        assert_eq!(
            reserve["rideshare"]["active"]["can_pickup"], true,
            "Can't board at {}",
            stop.name
        );
        let boarding = s.handle(&driver, cmd(world, "rideshare_pickup", ticket)).await.unwrap();
        let walk = party(&boarding, appearance).unwrap();
        assert_eq!(walk["positions"].as_array().unwrap().len(), i + 1);
        survey_walk(&s, &driver, walk).await;
        s.handle(&driver, cmd(world, "rideshare_cancel", ticket)).await.unwrap();
    }
    cleanup(s).await;
}
