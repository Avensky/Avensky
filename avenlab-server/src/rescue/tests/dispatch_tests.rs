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
