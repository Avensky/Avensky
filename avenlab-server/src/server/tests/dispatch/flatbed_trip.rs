//! Continuous Harbor delivery on the installed map. The two connections use
//! independent input and frame mailboxes. Only the unhitched truck is placed
//! on LOAD; every subsequent pose and metre comes from the normal room tick.
use super::*;
use crate::{state::InputPacket, vehicle_state::VehicleStateFlags};

fn route() -> Vec<(f32, f32)> {
    let mut points = Vec::new();
    // Follow the painted gate, swing east onto South Avenue, then use the
    // southern lane to give the trailer room to straighten at High Bridge.
    for i in 0..=36 {
        let t = (i as f32 / 27.).min(1.);
        points.push((-292. - 16. * t * t * (3. - 2. * t), -316. + i as f32));
    }
    for i in 1..=18 {
        let a = i as f32 * std::f32::consts::FRAC_PI_2 / 18.;
        points.push((-297. - 11. * a.cos(), -280. + 11. * a.sin()));
    }
    for x in -296..=97 {
        let t = ((x + 285) as f32 / 45.).clamp(0., 1.);
        points.push((x as f32, -269. - 8. * t * t * (3. - 2. * t)));
    }
    for i in 1..=18 {
        let a = i as f32 * std::f32::consts::FRAC_PI_2 / 18.;
        points.push((97. + 11. * a.sin(), -266. - 11. * a.cos()));
    }
    for z in -265..=-245 {
        points.push((108., z as f32));
    }
    points
}

fn steer_forward(points: &[(f32, f32)], index: &mut usize, x: f32, z: f32, yaw: f32) -> f32 {
    let distance = |(px, pz): (f32, f32)| (px - x).hypot(pz - z);
    while *index + 1 < points.len() && distance(points[*index + 1]) <= distance(points[*index]) {
        *index += 1;
    }
    let (tx, tz) = points[*index..]
        .iter()
        .copied()
        .find(|&pt| distance(pt) >= 5.)
        .unwrap_or(*points.last().unwrap());
    let error = yaw - (tx - x).atan2(tz - z);
    (error.sin().atan2(error.cos()) * 1.7).clamp(-1., 1.)
}

fn steer_reverse(x: f32, deck_yaw: f32, truck_yaw: f32) -> f32 {
    // With the rig rolling backwards, turn the nose toward the outside
    // of the desired trailer turn. Bring both axes back onto the bay line.
    let aim = (x - 108.).atan2(8.);
    let articulation = (1.6 * (deck_yaw - aim)).clamp(-0.5, 0.5);
    ((deck_yaw + articulation - truck_yaw) * 4.).clamp(-1., 1.)
}

fn pedals(speed: f32, goal: f32) -> (f32, f32) {
    if goal == 0. {
        return (0., 1.);
    }
    let error = goal.abs() - speed * goal.signum();
    (
        (error * 0.45).clamp(0., 0.82) * goal.signum(),
        (-error * 0.6).clamp(0., 1.),
    )
}

pub(super) fn packet(seq: u32, throttle: f32, brake: f32, steer: f32) -> InputPacket {
    InputPacket {
        r#type: "input".into(),
        seq,
        dt: SIMULATION_DT,
        throttle,
        steer,
        brake,
        handbrake: 0.,
        cockpit_mask: None,
        parking_brake: None,
        cabin_mask: None,
        vehicleMask: VehicleStateFlags::ENGINE_ON.bits(),
        playerMask: 0,
        debug_mask: None,
        combat: None,
    }
}

fn visible(
    frame: &watch::Receiver<Option<Arc<crate::state::PhysicsFrame>>>,
    driver: &str,
    peer: &str,
) -> Value {
    let message: Value = serde_json::from_str(&frame.borrow().as_ref().unwrap().snapshot).unwrap();
    let entities = message["data"]["entities"].as_array().unwrap();
    let find = |id: &str| entities.iter().find(|e| e["id"] == id).unwrap();
    let tractor = find(driver);
    let observer = find(peer);
    let separation = (0..3)
        .map(|axis| {
            let a = tractor["position"][axis].as_f64().unwrap();
            let b = observer["position"][axis].as_f64().unwrap();
            (a - b).powi(2)
        })
        .sum::<f64>()
        .sqrt();
    // Leave room for the chase camera inside the client's 160 m render range.
    assert!(
        separation < 140.,
        "observer is {separation:.1} m from the rig"
    );
    println!("observer distance={separation:.1} m");
    tractor.clone()
}

#[tokio::test]
#[ignore = "full 60 Hz, two-client Harbor delivery replay"]
async fn harbor_flatbed_full_trip() {
    let mut s = server(2, 6);
    s.accounts = Some(AccountAccess::default());
    let (mut owner, identity, _) = client(&s, "Harbor recovery driver").await;
    let (peer, _, _) = client(&s, "Harbor recovery observer").await;
    let (tx, frames) = watch::channel(None);
    s.connections.lock().await.get_mut(&peer).unwrap().frame = tx.into();
    for (p, car) in [(&owner, "sierra"), (&peer, "brz")] {
        s.spawn(p, "harbor_loop", car).await.unwrap();
    }
    let world = s.connections.lock().await[&owner].world_id.unwrap();
    let runtime = s.runtime(&owner).await.unwrap();
    // Place the stationary observer clear of the tow lane, in view of both
    // the roadside reconnect point and the delivery bay.
    park(&s, &peer, [0., 0., -265.], 0.).await;
    park(&s, &owner, PICKUP, 0.).await;
    let accept = s
        .handle(&owner, cmd(world, "freight_accept", "flatbed"))
        .await
        .unwrap();
    let ticket = accept["freight"]["active"]["id"].as_str().unwrap();
    s.handle(&owner, cmd(world, "freight_load", ticket))
        .await
        .unwrap();
    let status = cmd(world, "status", "");
    let deliver = cmd(world, "freight_deliver", ticket);
    let (tractor, deck) = {
        let room = runtime.lock().await;
        let h = room.physics.vehicles[&owner].body;
        (h, room.physics.trailers[&h].body)
    };
    let mut sender = s.connections.lock().await[&owner].input_tx.clone();
    let points = route();
    let mut index = 0;
    let mut passed_gate = false;
    let mut resumed = false;
    let mut reversing = false;
    let mut stopped = 0;
    let mut finished = false;
    let mut last = (PICKUP[0], PICKUP[2]);
    let mut traveled = 0.;
    let mut peak = 0_f32;
    let mut final_tick = 0;
    for tick in 0..9500 {
        let mut room = runtime.lock().await;
        let w = &room.physics;
        let truck = &w.bodies[tractor];
        let trailer = &w.bodies[deck];
        let f = truck.rotation() * Vector::z();
        let g = trailer.rotation() * Vector::z();
        let (x, z) = (truck.translation().x, truck.translation().z);
        let (dx, dz) = (trailer.translation().x, trailer.translation().z);
        let (yaw, deck_yaw) = (f.x.atan2(f.z), g.x.atan2(g.z));
        let speed = truck.linvel().dot(&f);
        let hitch = w.trailer_angle(tractor).abs();
        peak = peak.max(hitch);
        let step = (x - last.0).hypot(z - last.1);
        assert!(
            step < 0.5 && truck.translation().y > -1.,
            "discontinuous or off-map at tick {tick}, x={x} z={z}"
        );
        traveled += step;
        last = (x, z);
        if !passed_gate && dz > -280. {
            assert!((dx + 308.).abs() < 6., "wrong gate at ({dx}, {dz})");
            passed_gate = true;
        }
        let pause = !resumed && x > -110.;
        let pull_up = x > 100. && z > -250.;
        let parked = reversing && dz <= -288.95;
        let goal = if pause || parked || (!reversing && pull_up) || tick < 50 {
            0.
        } else if reversing {
            -1.6
        } else if x > -270. && x < 80. {
            10.
        } else {
            4.5
        };
        let steer = if reversing {
            steer_reverse(dx, deck_yaw, yaw)
        } else {
            steer_forward(&points, &mut index, x, z, yaw)
        };
        let (throttle, brake) = pedals(speed, goal);
        sender.send_replace(Some(packet(tick, throttle, brake, steer)));
        room.tick(0.);
        if tick % 600 == 0 {
            println!(
                "tick={tick} cab=({x:.1},{z:.1}) deck=({dx:.1},{dz:.1}) yaw={:.1}/{:.1} v={speed:.2} steer={steer:.2} target={goal}",
                yaw.to_degrees(),
                deck_yaw.to_degrees()
            );
        }
        if goal == 0. && speed.abs() < 0.12 {
            stopped += 1;
        } else {
            stopped = 0;
        }
        drop(room);
        if pause && stopped >= 30 {
            assert!(passed_gate);
            assert!(visible(&frames, &owner, &peer)["trailer"].is_array());
            let observed = s.handle(&peer, status.clone()).await.unwrap();
            // Bed cargo uses dispatch's loads list. Articulated trailers use
            // the tractor's joint pose in the physics snapshot.
            assert_eq!(observed["loads"], json!([]));
            assert!(observed["freight"]["active"].is_null());
            assert!(s.handle(&peer, deliver.clone()).await.is_err());
            s.disconnect(&owner).await;
            // The observer remains connected while the vacant, leased rig
            // settles under the server's normal disconnect brake.
            for _ in 0..60 {
                runtime.lock().await.tick(0.);
            }
            assert!(visible(&frames, &owner, &peer)["trailer"].is_array());
            let (next, _, _) = test_socket(&s).await;
            let (tx, restored_frames) = watch::channel(None);
            s.connections.lock().await.get_mut(&next).unwrap().frame = tx.into();
            s.handle(
                &next,
                json!({"action":"identify","token":identity["token"]}),
            )
            .await
            .unwrap();
            owner = next;
            sender = s.connections.lock().await[&owner].input_tx.clone();
            let mut room = runtime.lock().await;
            assert_eq!(room.physics.vehicles[&owner].body, tractor);
            assert_eq!(room.physics.trailers[&tractor].body, deck);
            let prior_tick = frames.borrow().as_ref().unwrap().tick;
            room.tick(0.);
            drop(room);
            let peer_tick = frames.borrow().as_ref().unwrap().tick;
            assert!(peer_tick > prior_tick);
            assert_eq!(restored_frames.borrow().as_ref().unwrap().tick, peer_tick);
            let owner_rig = visible(&restored_frames, &owner, &peer);
            let observer_rig = visible(&frames, &owner, &peer);
            assert_eq!(owner_rig["trailer"].as_array().unwrap().len(), 3);
            assert_eq!(owner_rig["trailer"], observer_rig["trailer"]);
            let board = s.handle(&owner, status.clone()).await.unwrap();
            assert_eq!(board["freight"]["active"]["id"], ticket);
            resumed = true;
            stopped = 0;
        } else if !reversing && pull_up && stopped >= 30 {
            assert!(s.handle(&owner, deliver.clone()).await.is_err());
            reversing = true;
            stopped = 0;
        } else if parked && stopped >= 45 {
            finished = true;
            final_tick = tick;
            break;
        }
    }
    let board = s.handle(&owner, status.clone()).await.unwrap();
    let active = &board["freight"]["active"];
    println!("ticks={final_tick} cab travel={traveled:.2} m peak hitch={peak:.2}°; {active}");
    assert!(
        finished && passed_gate && resumed && reversing,
        "drive incomplete"
    );
    assert!(visible(&frames, &owner, &peer)["trailer"].is_array());
    assert_eq!(active["remaining_m"], 0);
    assert_eq!(active["dock"]["inside"], true);
    assert_eq!(active["dock"]["aligned"], true);
    assert!(active["dock"]["reverse_m"].as_f64().unwrap() >= 6.);
    assert_eq!(active["can_deliver"], true);
    for _ in 0..2 {
        let paid = s.handle(&owner, deliver.clone()).await.unwrap();
        assert_eq!(
            paid["freight"]["receipt"],
            json!({"id":ticket,"offer":"flatbed","avb":215})
        );
    }
    let previous_tick = frames.borrow().as_ref().unwrap().tick;
    runtime.lock().await.tick(0.);
    assert!(frames.borrow().as_ref().unwrap().tick > previous_tick);
    assert!(visible(&frames, &owner, &peer)["trailer"].is_null());
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let progress = &saved.profiles[identity["profile_id"].as_str().unwrap()].progression;
    assert_eq!(progress.cash, 215);
    assert_eq!(progress.freight_receipt.as_ref().unwrap().id, ticket);
    cleanup(s).await;
}
