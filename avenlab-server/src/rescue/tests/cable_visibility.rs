use super::*;

#[test]
fn disconnect_and_radius_exit_preserve_the_second_sierra_pull() {
    let (mut room, car, _) = course();
    room.physics.land_tornado = false;
    for (id, kind, z) in [
        ("second", "brz", -248.),
        ("rig", "sierra", -268.),
        ("viewer", "brz", -230.),
    ] {
        let (tx, _) = crate::outbox::channel();
        let (frame, _) = tokio::sync::watch::channel(None);
        let (_, inputs) = tokio::sync::watch::channel(None);
        room.join(id, tx, frame, inputs, None, 10);
        room.spawn(id, kind).unwrap();
        let h = room.physics.vehicles[id].body;
        room.physics.bodies[h].set_position(Isometry::translation(-314., 1., z), true);
    }
    let second = room.physics.vehicles["second"].body;
    let viewer = room.physics.vehicles["viewer"].body;
    room.physics.vehicles.get_mut("second").unwrap().tires.depth = 0.8;
    for (target, helper) in [("target", "helper"), ("second", "rig")] {
        room.roadside(target, "call").unwrap();
        room.roadside(helper, "assist").unwrap();
        assert_eq!(room.helping(helper), Some(target));
    }
    let (tx, mut rx) = crate::outbox::channel();
    room.game.clients.insert("viewer".into(), tx);
    let mut frames = Vec::new();
    let mut anchor = Vector::zeros();
    // Sample the service and outbox at controlled times without advancing the chassis.
    for (tick, expected) in [(0, 2), (270, 2), (300, 1), (330, 0), (360, 0), (390, 1), (420, 0)] {
        room.game.tick = tick;
        room.physics.simulation_time_s = tick as f64 / crate::physics::SIMULATION_HZ;
        match tick {
            300 => room.leave("helper"),
            330 | 390 => {
                let offset = if tick == 330 { 101. } else { 99. };
                room.physics.bodies[viewer].set_translation(anchor + Vector::z() * offset, true);
            }
            420 => { room.roadside("rig", "cancel").unwrap(); }
            _ => {}
        }
        let w = &mut room.physics;
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.query_pipeline.update(&w.colliders);
        let before = [car, second].map(|h| w.bodies[h].linvel().z);
        room.service_roadside();
        for (i, h) in [car, second].into_iter().enumerate() {
            let pulling = tick == 270 || (i == 1 && (300..420).contains(&tick));
            let speed = room.physics.bodies[h].linvel().z;
            if pulling {
                assert!(speed < before[i]);
            } else {
                assert_eq!(speed, before[i]);
            }
        }
        if tick == 300 {
            assert_eq!(room.roadside("target", "status").unwrap()["phase"], "waiting");
            assert_eq!(room.helping("rig"), Some("second"));
        }
        let packets: Vec<Value> = std::iter::from_fn(|| rx.try_recv().ok())
            .map(|s| serde_json::from_str::<Value>(&s).unwrap())
            .filter(|packet| packet["type"] == "soft_ground")
            .collect();
        if tick == 360 {
            assert!(packets.is_empty(), "no repeated clear outside the radius");
            continue;
        }
        assert_eq!(packets.len(), 1, "tick {tick}");
        let lines = packets[0]["cables"].as_array().unwrap();
        assert_eq!(lines.len(), expected, "tick {tick}");
        if expected > 0 {
            let surviving = lines.iter().find(|line| line["to"][0] == -314.).unwrap();
            let xyz: [f32; 3] = serde_json::from_value(surviving["to"].clone()).unwrap();
            anchor = Vector::from(xyz);
            assert_eq!(surviving["pulling"], tick >= 270);
        }
        frames.extend(packets);
    }
    assert!(room.physics.soil.completed_rescues.is_empty());
    if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
        println!("TOW_VIEWER_TRACE {}", json!(frames));
    }
}
