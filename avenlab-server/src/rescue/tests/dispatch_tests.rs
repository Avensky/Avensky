use super::*;

fn board(room: &WorldRuntime, id: &str) -> Value {
    room.rescue_board(id, |player| (format!("Driver {player}"), player == "target"))
}

#[test]
fn phone_reservation_is_exclusive_and_requires_a_real_stopped_rig() {
    let (mut room, _, rig) = course();
    let (tx, _) = crate::outbox::channel();
    let (frame, _) = tokio::sync::watch::channel(None);
    let (_, inputs) = tokio::sync::watch::channel(None);
    room.join("other", tx, frame, inputs, None, 10);
    room.spawn("other", "sierra").unwrap();
    let other = room.physics.vehicles["other"].body;
    room.physics.bodies[other].set_position(Isometry::translation(-307., 1., -248.), true);
    room.physics
        .bodies
        .propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
    room.physics.query_pipeline.update(&room.physics.colliders);

    assert_eq!(board(&room, "target")["can_call"], true);
    room.rescue_command("target", "rescue_call", "").unwrap();
    let before = board(&room, "helper");
    let call = &before["calls"][0];
    assert_eq!(call["name"], "Driver target");
    assert_eq!(call["vehicle"], "brz");
    assert_eq!(call["friend"], true);
    assert_eq!(call["mine"], false);
    assert_eq!(call["meters"], 20);
    let ticket = call["id"].as_str().unwrap();
    assert!(room.rescue_command("target", "rescue_accept", ticket).is_err());
    assert!(room.rescue_command("helper", "rescue_assist", ticket).is_err());
    room.rescue_command("helper", "rescue_accept", ticket).unwrap();
    assert_eq!(board(&room, "target")["helper"], "Driver helper");
    assert_eq!(board(&room, "target")["dispatch"], Value::Null);
    assert_eq!(board(&room, "other")["calls"], json!([]));
    assert!(room.rescue_command("other", "rescue_accept", ticket).is_err());
    assert!(room.rescue_command("other", "rescue_release", ticket).is_err());
    assert!(room.roadside("other", "assist").is_err());
    room.physics.simulation_time_s = 20.;
    room.service_roadside();
    room.rescue_command("helper", "rescue_accept", ticket).unwrap();
    let live = board(&room, "helper");
    assert_eq!(live["calls"][0]["mine"], true);
    assert_eq!(
        live["calls"][0]["seconds"], 100,
        "duplicate accepts must not postpone recovery"
    );
    room.physics.bodies[rig].set_linvel(vector![0., 0., 4.], true);
    assert!(room.rescue_command("helper", "rescue_assist", ticket).is_err());
    room.physics.bodies[rig].set_linvel(Vector::zeros(), true);
    room.rescue_command("helper", "rescue_assist", ticket).unwrap();
    assert_eq!(board(&room, "helper")["calls"][0]["attached"], true);
    room.rescue_command("helper", "rescue_release", ticket).unwrap();
    room.rescue_command("other", "rescue_accept", ticket).unwrap();
    room.detach("other");
    room.service_roadside();
    assert_eq!(board(&room, "target")["helper"], Value::Null);
    assert_eq!(board(&room, "helper")["calls"][0]["mine"], false);
    room.rescue_command("target", "rescue_cancel", "").unwrap();
    assert_eq!(board(&room, "target")["calling"], false);
    room.rescue_command("target", "rescue_call", "").unwrap();
    assert!(room.rescue_command("helper", "rescue_accept", ticket).is_err());
    assert!(room.physics.soil.completed_rescues.is_empty());
}

#[test]
fn routed_patrol_turns_at_the_junction_and_uses_its_actual_winch() {
    let (mut room, car, _) = course();
    let start = vector![-599., 1., -187.];
    room.physics.bodies[car].set_translation(start, true);
    room.physics
        .bodies
        .propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
    room.physics.query_pipeline.update(&room.physics.colliders);
    let response = room.roadside("target", "call").unwrap();
    let plan = &response["dispatch"];
    let unit = plan["id"]
        .as_u64()
        .expect("route should cover the overlook approach") as usize;
    assert_eq!(unit, 4);
    assert!(plan["eta"].as_u64().unwrap() >= 12);
    assert_eq!(board(&room, "target")["dispatch"], *plan);
    assert!(!room.unit_available(unit, "helper"));
    let mut entered_branch = false;
    for tick in 0..1800 {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64 / 60.;
        room.service_roadside();
        let [x, _, _] = room.physics.soil.fleet[unit].cursor(unit).pose();
        if x < -560. {
            entered_branch = true;
        }
        if room.physics.vehicles["target"]
            .tires
            .request
            .as_ref()
            .unwrap()
            .patrol()
            .is_some()
        {
            break;
        }
    }
    assert!(entered_branch);
    assert_eq!(room.roadside("target", "status").unwrap()["phase"], "attaching");
    assert_eq!(board(&room, "target")["attaching"], true);
    assert_eq!(*room.physics.bodies[car].translation(), start);
    room.physics.simulation_time_s += HOOKUP + 0.1;
    room.service_roadside();
    assert_eq!(room.roadside("target", "status").unwrap()["phase"], "pulling");
    assert!(room.physics.bodies[car].linvel().norm() > 0.);
    assert_eq!(board(&room, "target")["pulling"], true);
    assert_eq!(board(&room, "target")["attaching"], false);
    room.roadside("target", "cancel").unwrap();
    room.service_roadside();
    assert!(room.unit_available(unit, "helper"));
    assert_eq!(room.physics.soil.fleet[unit].stopped, None);
}

#[test]
fn forward_caller_gets_a_clear_patrol_approach_before_hookup() {
    let (mut room, car, _) = course();
    // Forward BRZ beside the lane, with space for unit zero to pass.
    let start = vector![-321., 1., -256.];
    let w = &mut room.physics;
    w.bodies[car].set_translation(start, true);
    w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
    w.query_pipeline.update(&w.colliders);
    let rear = anchor(0, &w.soil.fleet[0]);
    assert!(room.unobstructed(start, rear, car, &Source::Patrol(0)));
    let hailed = room.roadside("target", "hail").is_ok();
    if hailed {
        room.roadside("target", "cancel").unwrap();
    }
    let response = room.roadside("target", "call").unwrap();
    assert_eq!(response["dispatch"]["id"], 0);
    let (tx, mut rx) = crate::outbox::channel();
    room.game.clients.insert("target".into(), tx);
    let mut frames = Vec::new();
    for tick in 0..=1020 {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64 / 60.;
        if tick == 1020 {
            room.roadside("target", "cancel").unwrap();
        }
        room.service_roadside();
        if tick % 30 == 0 {
            let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
            if matches!(tick, 720 | 930 | 990 | 1020) {
                frames.push(packet);
            }
        }
    }
    if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
        println!("TOW_APPROACH_TRACE {}", json!({"hailed": hailed, "frames": frames}));
    }
    assert!(!hailed, "immediate hail would run through the cab");
    for (i, packet) in frames.iter().enumerate() {
        let unit = packet["patrols"].as_array().unwrap().iter().find(|p| p["id"] == 0).unwrap();
        assert_eq!(unit["stopped"], i < 3);
        assert_eq!(unit["pulling"], i == 2);
        assert_eq!(unit["target"].is_null(), i == 3);
        if i < 3 {
            assert!(unit["pose"][0].as_f64().unwrap() - 3.48 > start.x as f64);
        }
    }
    assert!(room.physics.bodies[car].linvel().x > 0.);
    assert!(room.unit_available(0, "helper"));
}

#[test]
fn patrol_clearance_rotates_with_the_truck_and_rechecks_a_live_pull() {
    for yaw in [0_f32, 1.2, -1.2, std::f32::consts::PI] {
        let pose = [41., -8., yaw];
        let (sin, cos) = yaw.sin_cos();
        let forward = vector![sin, 0., cos];
        let right = vector![cos, 0., -sin];
        let origin = rear(pose);
        assert!(patrol_lead_clear(pose, origin - forward * 12.));
        for side in [-1., 1.] {
            assert!(patrol_lead_clear(pose, origin + right * side * 12.));
            assert!(!patrol_lead_clear(pose, origin + forward * 14. + right * side * 3.));
        }
    }

    let (mut room, car, _) = course();
    room.roadside("target", "hail").unwrap();
    room.service_roadside();
    room.physics.bodies[car].set_translation(vector![-321., 1., -264.], true);
    room.physics.simulation_time_s = HOOKUP + 0.1;
    room.service_roadside();
    assert_eq!(room.physics.bodies[car].linvel().norm(), 0.);
    assert!(room.unit_available(0, "helper"));
    assert!(room.physics.soil.fleet[0].stopped.is_none());
}

#[test]
fn patrol_cannot_drive_through_a_stopped_caller_to_reach_a_clear_hookup() {
    let (mut room, car, _) = course();
    let start = vector![-321., 1., -264.];
    let w = &mut room.physics;
    w.bodies[car].set_translation(start, true);
    w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
    w.query_pipeline.update(&w.colliders);
    let rear = anchor(0, &w.soil.fleet[0]);
    assert!(room.unobstructed(start, rear, car, &Source::Patrol(0)));
    assert!(room.roadside("target", "hail").is_err());
    let response = room.roadside("target", "call").unwrap();
    let (tx, mut rx) = crate::outbox::channel();
    room.game.clients.insert("target".into(), tx);
    let mut closest = f32::INFINITY;
    let mut preview_x = f64::NEG_INFINITY;
    for tick in 0..=180 {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64 / 60.;
        room.service_roadside();
        let [x, z, _] = room.physics.soil.fleet[0].cursor(0).pose();
        closest = closest.min((x-start.x).hypot(z-start.z));
        if tick % 30 == 0 {
            let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
            let unit = packet["patrols"].as_array().unwrap().iter().find(|p| p["id"] == 0).unwrap();
            preview_x = preview_x.max(unit["next"][0].as_f64().unwrap());
        }
    }
    println!("PATROL_PASS dispatch={} closest_m={closest} preview_x={preview_x}", response["dispatch"]);
    assert_eq!(response["dispatch"]["id"], 3);
    assert!(closest > 6. && preview_x < -327.);
    let stopped = room.physics.soil.fleet[0].cursor(0).pose();
    assert!(room.physics.soil.fleet[0].stopped.is_some());
    // The opposite lane still supplies a real cable and a pull toward its anchor.
    for tick in 181..=1440 {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64 / 60.;
        room.service_roadside();
        assert_eq!(room.physics.soil.fleet[0].cursor(0).pose(), stopped);
        if tick % 30 == 0 {
            let _ = rx.try_recv().unwrap();
        }
    }
    let job = room.physics.vehicles["target"].tires.request.as_ref().unwrap();
    assert_eq!(job.patrol(), Some(3));
    assert!(job.pulling(room.physics.simulation_time_s));
    let delta = anchor(3, &room.physics.soil.fleet[3]) - start;
    let velocity = room.physics.bodies[car].linvel();
    println!("PATROL_PULL delta={delta:?} velocity={velocity:?}");
    assert!(delta.z < 0. && velocity.z < 0.);
    assert!(velocity.dot(&delta.normalize()) > 1.);
    room.roadside("target", "cancel").unwrap();
    room.service_roadside();
    assert!(room.physics.soil.fleet[0].cursor(0).pose()[0] > stopped[0]);
}

#[test]
fn short_low_patrol_lead_checks_the_hitch_before_attachment_and_during_a_pull() {
    let mut unsafe_hails = 0;
    for (id, side) in [("target", 1.), ("helper", -1.)] {
        let (mut room, _, _) = course();
        let car = room.physics.vehicles[id].body;
        room.physics.vehicles.get_mut(id).unwrap().tires.depth = 0.8;
        let end = anchor(0, &room.physics.soil.fleet[0]);
        let pose = room.physics.soil.fleet[0].cursor(0).pose();
        let place = |room: &mut WorldRuntime, delta: Vector<f32>| {
            let w = &mut room.physics;
            let yaw = delta.x.atan2(delta.z);
            w.bodies[car].set_position(Isometry::new(end + delta, Vector::y() * yaw), true);
            w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
            w.query_pipeline.update(&w.colliders);
            hitch(&w.bodies[car], &w.vehicles[id], end)
        };
        // The center passes both the 7 m range and forward-cone checks.
        // The displayed endpoint is closer and lies inside the cone.
        let low = vector![4.74, -0.68, side * 5.14];
        let point = place(&mut room, low);
        assert!(low.norm() > 7. && patrol_lead_clear(pose, end + low));
        assert!(!patrol_lead_clear(pose, point));
        assert!(room.unobstructed(end + low, end, car, &Source::Patrol(0)));
        let hailed = room.roadside(id, "hail").is_ok();
        if hailed {
            unsafe_hails += 1;
            room.roadside(id, "cancel").unwrap();
        }
        let safe = place(&mut room, vector![-1., -0.68, side * 7.]);
        room.roadside(id, "hail").unwrap();
        room.service_roadside();
        assert_eq!(room.physics.vehicles[id].tires.request.as_ref().unwrap().patrol(), Some(0));
        if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
            println!("TOW_LOW_TRACE {}", json!({
                "caller":id, "pose":pose, "hailed":hailed,
                "rejected_target":[point.x,point.y,point.z], "safe_target":[safe.x,safe.y,safe.z]
            }));
        }
        place(&mut room, low);
        room.physics.simulation_time_s = HOOKUP + 0.1;
        room.service_roadside();
        if !hailed {
            assert_eq!(room.physics.bodies[car].linvel().norm(), 0.);
            assert!(room.unit_available(0, "other"));
        }
    }
    assert_eq!(unsafe_hails, 0, "short lead would re-enter the patrol body");
}

fn denied_low_hail(id: &str, side: f32) -> (WorldRuntime, RigidBodyHandle, Vector<f32>) {
    let (mut room, _, _) = course();
    let w = &mut room.physics;
    let car = w.vehicles[id].body;
    w.vehicles.get_mut(id).unwrap().tires.depth = 0.8;
    let start = anchor(0, &w.soil.fleet[0]) + vector![4.74, -0.68, side * 5.14];
    w.bodies[car].set_position(Isometry::new(start, Vector::y() * 4.74_f32.atan2(side * 5.14)), true);
    w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
    w.query_pipeline.update(&w.colliders);
    assert!(room.roadside(id, "hail").is_err());
    (room, car, start)
}

#[test]
fn routed_low_lead_uses_opposite_patrol_or_falls_back_without_a_cable() {
    for (id, side) in [("target", 1.), ("helper", -1.)] {
        let (mut room, car, start) = denied_low_hail(id, side);
        let response = room.roadside(id, "call").unwrap();
        let routed = id == "target";
        if routed {
            assert_eq!(response["dispatch"]["id"], 3);
            assert_eq!(response["dispatch"]["eta"], 20);
        } else {
            assert!(response["dispatch"].is_null());
            assert_eq!(response["eta"], 15);
        }

        let (tx, mut rx) = crate::outbox::channel();
        room.game.clients.insert(id.into(), tx);
        let mut frames = Vec::new();
        let last = if routed { 1440 } else { 900 };
        for tick in 0..=last {
            room.game.tick = tick;
            room.physics.simulation_time_s = tick as f64 / 60.;
            if routed && tick == last {
                room.roadside(id, "cancel").unwrap();
            }
            room.service_roadside();
            if tick < last {
                assert_eq!(*room.physics.bodies[car].translation(), start);
                if tick < 1410 {
                    assert_eq!(room.physics.bodies[car].linvel().norm(), 0.);
                } else {
                    let to_truck = anchor(3, &room.physics.soil.fleet[3]) - start;
                    assert!(room.physics.bodies[car].linvel().dot(&to_truck.normalize()) > 0.);
                }
            }
            if tick % 30 != 0 { continue; }
            let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
            assert_eq!(packet["cables"], json!([]));
            let attached: Vec<_> = packet["patrols"].as_array().unwrap().iter()
                .filter(|p| !p["target"].is_null()).collect();
            if (1170..1440).contains(&tick) {
                assert_eq!(attached.len(), 1);
                assert_eq!(attached[0]["id"], 3);
                assert_eq!(attached[0]["stopped"], true);
                assert_eq!(attached[0]["pulling"], tick >= 1410);
            } else {
                assert!(attached.is_empty());
            }
            if matches!(tick, 1170 | 1380 | 1410 | 1440) {
                frames.push(packet);
            }
        }
        assert!(room.physics.vehicles[id].tires.request.is_none());
        assert!(room.physics.soil.completed_rescues.is_empty());
        if routed {
            assert!(room.unit_available(3, "helper"));
            assert!(room.physics.soil.fleet[3].stopped.is_none());
            if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
                println!("TOW_LOW_ROUTE {}", json!({"frames":frames}));
            }
        } else {
            assert_ne!(*room.physics.bodies[car].translation(), start);
            assert_eq!(room.physics.vehicles[id].tires.depth, 0.);
        }
    }
}

#[test]
fn cancelled_approach_reuses_patrol_with_a_fresh_hookup_window() {
    recall_patrol(false);
}

#[test]
fn cancel_at_patrol_stop_before_driver_window() {
    recall_patrol(true);
}

fn recall_patrol(cancel_at_stop: bool) {
    let (mut room, car, start) = denied_low_hail("target", 1.);
    let first = room.roadside("target", "call").unwrap();
    assert_eq!(first["dispatch"]["id"], 3);
    assert_eq!(first["dispatch"]["eta"], 20);
    let request = |room: &WorldRuntime| room.physics.vehicles["target"].tires.request
        .as_ref().map(|job| job.ticket.clone());
    let old = request(&room).unwrap();
    let (tx, mut rx) = crate::outbox::channel();
    room.game.clients.insert("target".into(), tx);
    let mut frames = Vec::new();
    let mut released = None;
    let (attach, pull, release) = if cancel_at_stop { (2010, 2250, 2370) } else { (1350, 1590, 1650) };
    let mut cancelled_stop = None;
    for tick in 0..=release + 30 {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64 / 60.;
        if tick == 600 {
            assert!(!room.unit_available(3, "helper"));
            assert!(room.physics.soil.fleet[3].stopped.is_none());
            room.roadside("target", "cancel").unwrap();
        }
        if tick == 630 {
            let second = room.roadside("target", "call").unwrap();
            assert_eq!(second["dispatch"]["id"], 3);
            assert_eq!(second["dispatch"]["eta"], 12);
            assert_ne!(request(&room).unwrap(), old);
            assert!(room.rescue_command("helper", "rescue_accept", &old).is_err());
        }
        if cancel_at_stop && tick == 1260 {
            let fleet = &room.physics.soil.fleet[3];
            assert!(fleet.stopped.is_some());
            let ticket = request(&room).unwrap();
            assert_ne!(ticket, old);
            cancelled_stop = Some((fleet.cursor(3).pose(), ticket));
            room.roadside("target", "cancel").unwrap();
        }
        if cancel_at_stop && tick == 1290 {
            let (pose, ticket) = cancelled_stop.as_ref().unwrap();
            let moving = room.physics.soil.fleet[3].cursor(3).pose();
            let travel = (moving[0]-pose[0]).hypot(moving[1]-pose[1]);
            assert!((travel-3.5).abs()<0.002, "patrol moved {travel} m");
            let third = room.roadside("target", "call").unwrap();
            assert_eq!(third["dispatch"]["id"], 3);
            assert_eq!(third["dispatch"]["eta"], 12);
            let current = request(&room).unwrap();
            assert_ne!(&current, ticket);
            assert_ne!(current, old);
            assert!(room.rescue_command("helper", "rescue_accept", ticket).is_err());
        }
        if tick == release {
            released = Some(*room.physics.bodies[car].linvel());
            room.roadside("target", "cancel").unwrap();
        }
        room.service_roadside();
        let free = (600..630).contains(&tick) || tick >= release
            || (cancel_at_stop && (1260..1290).contains(&tick));
        assert_eq!(room.unit_available(3, "helper"), free);
        assert_eq!(room.physics.vehicles["target"].tires.request.is_none(), free);
        let body = &room.physics.bodies[car];
        assert_eq!(*body.translation(), start);
        if let Some(velocity) = released {
            assert_eq!(*body.linvel(), velocity, "extra impulse after release");
        } else if tick < pull {
            assert_eq!(body.linvel().norm(), 0., "premature tension at {tick}");
        } else {
            let toward = anchor(3, &room.physics.soil.fleet[3]) - start;
            assert!(body.linvel().dot(&toward) > 0.);
        }
        if tick % 30 != 0 { continue; }
        let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(packet["cables"], json!([]));
        let attached: Vec<_> = packet["patrols"].as_array().unwrap().iter()
            .filter(|p| !p["target"].is_null()).collect();
        // Arrival itself cannot consume the replacement's driver window.
        if cancel_at_stop && (1170..release).contains(&tick) {
            let unit = packet["patrols"].as_array().unwrap().iter().find(|p| p["id"] == 3).unwrap();
            let moving = (1260..1290).contains(&tick);
            assert_eq!(unit["stopped"], !moving);
            assert_eq!(unit["since"].is_null(), moving);
            assert_eq!(unit["pose"] == unit["next"], !moving);
        }
        if (attach..release).contains(&tick) {
            assert_eq!(attached.len(), 1);
            assert_eq!(attached[0]["id"], 3);
            assert_eq!(attached[0]["pulling"], tick >= pull);
        } else {
            assert!(attached.is_empty());
        }
        let capture = if cancel_at_stop {
            matches!(tick, 1170 | 1230 | 1260 | 1290 | 1350 | 1980 | 2010 | 2220 | 2250 | 2370 | 2400)
        } else { matches!(tick, 600 | 630 | 1170 | 1350 | 1560 | 1590 | 1650 | 1680) };
        if capture {
            frames.push(packet);
        }
    }
    assert!(room.physics.soil.completed_rescues.is_empty());
    if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
        let tag = if cancel_at_stop { "TOW_STOP_RECALL" } else { "TOW_RECALL" };
        println!("{tag} {}", json!({"frames":frames}));
    }
}

#[test]
fn stopped_patrol_handoff_to_second_caller() {
    replay_patrol_handoff(false);
}

#[test]
fn detached_second_caller_frees_the_unit_without_despawning_the_car() {
    replay_patrol_handoff(true);
}

fn replay_patrol_handoff(detach: bool) {
    // Disconnect immediately after the first pull packet. Room departure
    // would despawn the Sierra and cannot exercise retained-body recovery.
    let release = if detach {2251} else {2370};
    let (mut room, first, start) = denied_low_hail("target", 1.);
    let second = room.physics.vehicles["helper"].body;
    let dest = start + vector![7., 0., -2.];
    room.physics.bodies[second].set_position(Isometry::translation(dest.x, dest.y, dest.z), true);
    room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
    room.physics.query_pipeline.update(&room.physics.colliders);
    room.physics.vehicles.get_mut("helper").unwrap().tires.depth = 0.8;
    assert_eq!(room.roadside("target", "call").unwrap()["dispatch"]["id"], 3);
    let (tx, mut rx) = crate::outbox::channel();
    room.game.clients.insert("target".into(), tx);
    let (tx, mut second_rx) = crate::outbox::channel();
    room.game.clients.insert("helper".into(), tx);
    let mut cancelled_ticket = None;
    let mut released = None;
    let mut frames = Vec::new();
    for tick in 0..=if detach {2310} else {2400} {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64/60.;
        match tick {
            600 => { room.roadside("target", "cancel").unwrap(); }
            630 => { assert_eq!(room.roadside("target", "call").unwrap()["dispatch"]["id"], 3); }
            1260 => {
                cancelled_ticket = Some(room.physics.vehicles["target"].tires.request.as_ref().unwrap().ticket.clone());
                room.roadside("target", "cancel").unwrap();
                assert!(room.unit_available(3, "helper"));
            }
            1290 => {
                let reply = room.roadside("helper", "call").unwrap();
                assert_eq!(reply["dispatch"]["id"], 3);
                assert_eq!(reply["dispatch"]["eta"], 12);
                let job = room.physics.vehicles["helper"].tires.request.as_ref().unwrap();
                assert_ne!(&job.ticket, cancelled_ticket.as_ref().unwrap());
            }
            1320 => {
                assert!(room.roadside("target", "call").unwrap()["dispatch"].is_null());
                room.roadside("target", "cancel").unwrap();
                assert!(room.rescue_command("helper", "rescue_accept", cancelled_ticket.as_ref().unwrap()).is_err());
            }
            t if t == release => {
                released = Some(*room.physics.bodies[second].linvel());
                if detach {
                    room.detach("helper");
                    assert!(!room.game.clients.contains_key("helper"));
                    assert_eq!(room.physics.vehicles["helper"].body, second);
                } else {
                    room.roadside("helper", "cancel").unwrap();
                }
            }
            _ => {}
        }
        room.service_roadside();
        if tick >= 1260 {
            assert_eq!(room.unit_available(3, "target"), !(1290..release).contains(&tick));
            assert!(room.physics.vehicles["target"].tires.request.is_none());
        }
        assert_eq!(room.physics.bodies[first].linvel().norm(), 0., "former caller pulled at {tick}");
        let velocity = room.physics.bodies[second].linvel();
        if let Some(v) = released { assert_eq!(*velocity, v); }
        else if tick < 2250 { assert_eq!(velocity.norm(), 0.); }
        else { assert!(velocity.dot(&(anchor(3, &room.physics.soil.fleet[3]) - dest)) > 0.); }
        if tick % 30 != 0 { continue; }
        let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
        let second_packet = if !detach || tick < release {
            Some(serde_json::from_str::<Value>(&second_rx.try_recv().unwrap()).unwrap())
        } else { None };
        if tick >= 1230 {
            let unit = |packet: &Value| packet["patrols"].as_array().unwrap().iter()
                .find(|p| p["id"] == 3).cloned().unwrap();
            if let Some(other) = second_packet {
                assert_eq!(unit(&packet), unit(&other), "viewers disagree at {tick}");
            } else {
                assert_eq!(unit(&packet)["stopped"], false);
                assert!(room.physics.vehicles["helper"].tires.request.is_none());
            }
            let patrols = packet["patrols"].as_array().unwrap();
            let attached: Vec<_> = patrols.iter().filter(|p| !p["target"].is_null()).collect();
            assert_eq!(attached.len(), usize::from((2010..release).contains(&tick)));
            if let Some(p) = attached.first() {
                assert_eq!(p["id"], 3);
                assert_eq!(p["pulling"], tick >= 2250);
                let lead = anchor(3, &room.physics.soil.fleet[3]);
                let endpoint: [f32; 3] = hitch(&room.physics.bodies[second],
                    &room.physics.vehicles["helper"], lead).into();
                assert_eq!(p["target"], json!(endpoint), "wrong vehicle hitch at {tick}");
            }
            assert_eq!(packet["cables"], json!([]));
        }
        if matches!(tick, 1170 | 1230 | 1260 | 1290 | 1350 | 1980 | 2010 | 2220 | 2250)
            || if detach {matches!(tick, 2280 | 2310)} else {matches!(tick, 2370 | 2400)} {
            frames.push(packet);
        }
    }
    assert!(room.physics.soil.completed_rescues.is_empty());
    if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
        let tag = if detach {"TOW_HANDOFF_DETACH"} else {"TOW_HANDOFF"};
        println!("{tag} {}", json!({"frames":frames}));
    }
}
