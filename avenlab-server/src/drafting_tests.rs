use super::*;
use crate::physics::{SIMULATION_DT as DT, vehicle_collision_groups};
const MPH: f32 = 1. / 0.44704;

fn prepare(w: &mut PhysicsWorld, h: Handle, l: Handle, side: f32, gap: f32) {
    w.colliders.insert(
        ColliderBuilder::cuboid(55., 0.5, 550.)
            .translation(vector![0., 24.5, 0.])
            .user_data(PAVEMENT_TAG)
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    w.step(DT);
    for (id, body, x, z) in [
        ("driver", h, side, -100.),
        ("lead", l, 0., -100. + 4.24 + gap),
    ] {
        let car = w.vehicles.get_mut(id).unwrap();
        car.powertrain.engine_requested = true;
        car.cockpit.enabled = true;
        w.bodies[body].set_position(
            Isometry::translation(x, car.config.nominal_chassis_y(25.), z),
            true,
        );
        w.bodies[body].set_linvel(Vector::zeros(), true);
    }
    for _ in 0..100 {
        w.step(DT);
    }
    for body in [h, l] {
        w.bodies[body].set_linvel(Vector::z() * (60. / MPH), true);
    }
}

fn track(side: f32, gap: f32) -> (PhysicsWorld, Handle, Handle) {
    let mut w = PhysicsWorld::new();
    w.select_map("road_precision").unwrap();
    w.simulation_time_s = 0.;
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
        .unwrap();
    let l = w
        .spawn_vehicle_for_player("lead".into(), [0.; 3], "brz", "blue")
        .unwrap();
    prepare(&mut w, h, l, side, gap);
    (w, h, l)
}
fn run(side: f32, throttle: f32) -> f32 {
    let (mut w, h, l) = track(side, 8.0);
    for v in w.vehicles.values_mut() {
        v.throttle = throttle;
    }
    for tick in 1..=300 {
        w.step(DT);
        if tick % 60 == 0 {
            println!(
                "WAKE tick={tick} side={side} throttle={throttle} v={:.3} lead={:.3} gap={:.2} t={:?}",
                w.bodies[h].linvel().z * MPH,
                w.bodies[l].linvel().z * MPH,
                w.bodies[l].translation().z - w.bodies[h].translation().z - 4.24,
                w.drafting.telemetry(h)
            );
        }
    }
    w.bodies[h].linvel().z * MPH
}

#[test]
fn drafting_speed_comparison() {
    for throttle in [0.24, 0.5, 0.8, 1.0] {
        let solo = run(4., throttle);
        let draft = run(0., throttle);
        println!(
            "DRAFT_GAIN throttle={throttle} outside_mph={solo:.3} inside_mph={draft:.3} diff={:.3}",
            draft - solo
        );
        assert!((2.0..=4.0).contains(&(draft - solo)));
    }
}

#[test]
fn drafting_clean_pass_is_visible_once_to_both_players() {
    use crate::world_sessions::WorldRuntime;
    use tokio::sync::watch;
    let mut room = WorldRuntime::new(43, "road_precision").unwrap();
    let mut join = |id: &str| {
        let (tx, rx) = crate::outbox::channel();
        let (frames, view) = watch::channel(None);
        let (_, input) = watch::channel(None);
        let team = room.join(id, tx, frames, input, None, 8);
        room.admission_map(id, team, false);
        room.spawn(id, "brz").unwrap();
        (rx, view, room.physics.vehicles[id].body)
    };
    let (_inbox, driver, h) = join("driver");
    let (_other, observer, l) = join("lead");
    prepare(&mut room.physics, h, l, 0., 6.);
    for v in room.physics.vehicles.values_mut() {
        v.throttle = 0.42;
    }
    let mut previous = 0;
    let mut awarded = None;
    let mut outside = None;
    for tick in 1..=460 {
        if tick > 140 {
            pull_out(&mut room.physics, h, 1.);
        }
        room.tick(0.);
        let a = driver.borrow();
        let b = observer.borrow();
        let frame = &a.as_ref().unwrap().snapshot;
        assert_eq!(frame, &b.as_ref().unwrap().snapshot);
        let packet: serde_json::Value = serde_json::from_str(frame).unwrap();
        let rows = packet["data"]["entities"].as_array().unwrap();
        let row = rows.iter().find(|c| c["id"] == "driver").unwrap();
        let t = room.physics.drafting.telemetry(h).unwrap_or_default();
        if tick > 1 {
            let wire = &row["drafting"];
            assert_eq!(wire["ready"], t.ready);
            assert_eq!(wire["points"], t.points);
            if t.skills.slipstream > 0 {
                assert_eq!(wire["skills"]["slipstream"], SLIPSTREAM);
                assert_eq!(t.skills.drift, 0);
            }
            assert_eq!(wire["strength"].as_f64().unwrap() as f32, t.strength);
            assert_eq!(wire["progress"].as_f64().unwrap() as f32, t.progress);
        }
        if tick == 121 {
            assert!(t.ready && t.progress == 1.);
            assert_eq!(t.skills.slipstream, SLIPSTREAM);
            assert_eq!(t.points, 0);
            println!("SLIPSTREAM tick={tick} points={}", t.skills.slipstream);
        }
        if t.ready && t.progress == 0. {
            outside.get_or_insert(tick);
        }
        if t.points != previous {
            assert!(awarded.replace(tick).is_none());
            assert_eq!(t.points, BONUS);
            assert!(!t.ready);
            assert!(
                room.physics.bodies[h].translation().z - room.physics.bodies[l].translation().z
                    > 4.74
            );
            assert!(tick - outside.unwrap() <= 300);
        }
        previous = t.points;
    }
    assert_eq!(previous, BONUS);
    assert!(room.physics.drafting.paid.contains(&pair(l, h)));
    println!(
        "CLEAN_PASS exit={} awarded={} points={previous}",
        outside.unwrap(),
        awarded.unwrap()
    );
    // The same cars cannot farm another 100 by swapping places. A reset
    // clears live inputs and the wake but keeps this pair's session lock.
    prepare(&mut room.physics, l, h, 0., 6.);
    for v in room.physics.vehicles.values_mut() {
        v.throttle = 0.42;
    }
    for _ in 0..150 {
        room.tick(0.);
    }
    let reverse = room.physics.drafting.telemetry(l).unwrap();
    assert!(reverse.strength > 0.95);
    assert!(!reverse.ready && reverse.progress == 0. && reverse.points == 0);
    assert_eq!(reverse.skills, Skills::default());
    assert_eq!(room.physics.drafting.telemetry(h).unwrap().skills.slipstream, SLIPSTREAM);
    assert_eq!(room.physics.drafting.telemetry(h).unwrap().points, BONUS);
}

fn pull_out(w: &mut PhysicsWorld, h: Handle, throttle: f32) {
    let b = &w.bodies[h];
    let v = w.vehicles.get_mut("driver").unwrap();
    v.throttle = throttle;
    let f = b.rotation() * Vector::z();
    v.steer = (0.06 * (b.translation().x + 3.7) + 1.48 * f.x).clamp(-0.30, 0.30);
}

#[test]
fn drafting_missed_window_and_early_exit_do_not_pay() {
    for early in [false, true] {
        let (mut w, h, _) = track(0., 6.);
        for v in w.vehicles.values_mut() {
            v.throttle = 0.42;
        }
        let mut exit = None;
        let mut saw_ready = false;
        for tick in 1..=530 {
            if tick > if early { 35 } else { 140 } {
                pull_out(&mut w, h, if early { 1. } else { 0.42 });
            }
            w.step(DT);
            let t = w.drafting.telemetry(h).unwrap_or_default();
            saw_ready |= t.ready;
            if t.ready && t.progress == 0. {
                exit.get_or_insert(tick);
            }
            if let Some(left) = exit {
                if tick - left == 299 {
                    assert!(t.ready);
                }
                if tick - left >= 300 {
                    assert!(!t.ready);
                }
            }
            assert_eq!(t.points, 0);
        }
        assert_eq!(saw_ready, !early);
        assert_eq!(exit.is_some(), !early);
        let scored = w.drafting.telemetry(h);
        assert_eq!(scored.is_none(), early);
        assert_eq!(scored.unwrap_or_default(), Telemetry {
            skills: Skills { slipstream: if early { 0 } else { SLIPSTREAM }, ..Skills::default() },
            ..Telemetry::default()
        });
    }
}

#[test]
fn drafting_geometry_and_speed_limits() {
    assert_eq!(wake(6., 0., 1.), 1.);
    for (gap, side, alignment) in [
        (-4., 0., 1.),
        (1., 0., 1.),
        (35., 0., 1.),
        (6., 2.5, 1.),
        (6., 0., -1.),
    ] {
        assert_eq!(wake(gap, side, alignment), 0.);
    }
    assert!(wake(7., 0., 1.) > wake(19., 0., 1.));
    assert!(wake(7., 0., 1.) > wake(7., 1., 1.));
    let (mut w, h, l) = track(0., 7.);
    // Align the velocity with the chassis to test exactly the minimum forward speed.
    w.bodies[h].set_rotation(Rotation::identity(), true);
    w.bodies[h].set_linvel(Vector::z() * MIN_SPEED, true);
    let car = Car::read(&w, h, None, DT).unwrap();
    let mut lead = Car::read(&w, l, None, DT).unwrap();
    assert!(car.connected(lead, &w));
    assert!(car.relative_to(lead).is_some());
    lead.road.y += 1.2;
    assert!(car.relative_to(lead).is_none());
    w.bodies[h].set_linvel(Vector::z() * (MIN_SPEED - 0.01), true);
    assert!(Car::read(&w, h, None, DT).is_none());
    w.bodies[h].set_linvel(-Vector::z() * 30., true);
    assert!(Car::read(&w, h, None, DT).is_none());
}

fn charge(w: &mut PhysicsWorld, h: Handle) {
    for v in w.vehicles.values_mut() {
        v.throttle = 0.42;
    }
    for _ in 0..120 {
        w.step(DT);
    }
    let t = w.drafting.telemetry(h).unwrap();
    assert!(!t.ready && t.progress > 0.98);
    assert_eq!(t.skills.slipstream, 0);
    w.step(DT);
    let t = w.drafting.telemetry(h).unwrap();
    assert!(t.ready && t.progress == 1. && t.points == 0);
    assert_eq!(t.skills.slipstream, SLIPSTREAM);
}

#[test]
fn drafting_barrier_reset_and_collision_cancel_the_pass() {
    for scenario in [
        "median",
        "reset",
        "collision",
        "teleport",
        "left",
        "head-on",
    ] {
        let (mut w, h, l) = track(0., 7.);
        charge(&mut w, h);
        let p = *w.bodies[h].translation();
        let q = *w.bodies[l].translation();
        match scenario {
            "median" => {
                w.colliders.insert(
                    ColliderBuilder::cuboid(2., 0.26, 0.08)
                        .translation(vector![p.x, 25.26, (p.z + q.z) * 0.5])
                        .build(),
                );
                w.query_pipeline.update(&w.colliders);
            }
            "reset" => w.relocate_vehicle("lead", Isometry::translation(q.x, q.y, q.z)),
            "collision" => {
                w.colliders.insert(
                    ColliderBuilder::cuboid(2., 1., 0.1)
                        .translation(p + Vector::z() * 2.20)
                        .collision_groups(vehicle_collision_groups(false))
                        .build(),
                );
            }
            "teleport" => w.bodies[h].set_translation(p + Vector::z() * 25., true),
            "left" => w.despawn_vehicle_for_player("lead"),
            "head-on" => w.bodies[l].set_linvel(-Vector::z() * 27., true),
            _ => unreachable!(),
        }
        w.step(DT);
        let t = w.drafting.telemetry(h).unwrap_or_default();
        assert_eq!(t, Telemetry {
            skills: Skills { slipstream: SLIPSTREAM, ..Skills::default() },
            ..Telemetry::default()
        }, "{scenario} {t:?}");
    }
}

#[test]
fn drafting_brz_south_bay() {
    // An installed, shallow two-way straight in the shared San Diego world.
    let mut w = PhysicsWorld::new();
    w.select_map("binational_practice").unwrap();
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
        .unwrap();
    let l = w
        .spawn_vehicle_for_player("lead".into(), [0.; 3], "brz", "blue")
        .unwrap();
    let layout = w
        .active_map_definition()
        .unwrap()
        .authored_layout
        .as_ref()
        .unwrap();
    let o = layout
        .objects
        .iter()
        .find(|o| o.id == "south-bay-street-31-0-73")
        .unwrap();
    assert_eq!(o.yaw, 0.);
    let points = &o.terrain.as_ref().unwrap().points;
    let at = |i: usize| -> Vector<f32> {
        Vector::from_fn(|k, _| o.position[k] + points[i][k] * o.size[k])
    };
    let start = (at(8) + at(9)) * 0.5;
    let end = (at(10) + at(11)) * 0.5;
    let dir = (end - start).normalize();
    let rot = Rotation::from_axis_angle(&Vector::y_axis(), dir.x.atan2(dir.z))
        * Rotation::from_axis_angle(&Vector::x_axis(), -dir.y.asin());
    let right = rot * Vector::x();
    w.simulation_time_s = 120. - 100. / 60.;
    for (id, distance) in [("driver", 12.), ("lead", 22.24)] {
        let pos = start
            + dir * distance
            + right * 1.85
            + rot * Vector::y() * w.vehicles[id].config.nominal_chassis_y(0.);
        w.relocate_vehicle(id, Isometry::from_parts(pos.into(), rot));
        let v = w.vehicles.get_mut(id).unwrap();
        v.powertrain.engine_requested = true;
        v.cockpit.enabled = true;
        v.brake = 1.;
    }
    for _ in 0..100 {
        w.step(DT);
    }
    for id in ["driver", "lead"] {
        let v = w.vehicles.get_mut(id).unwrap();
        v.brake = 0.;
        v.throttle = 0.42;
        w.bodies[v.body].set_linvel(dir * (60. / MPH), true);
    }
    let mut lost = 0;
    let mut exit = None;
    let mut bonus = None;
    let mut straight = 0;
    let capture = std::env::var_os("AVENSKY_DRAFT_TRACE").is_some();
    for tick in 1..=460 {
        if tick > 140 {
            let b = &w.bodies[h];
            let v = w.vehicles.get_mut("driver").unwrap();
            v.throttle = 1.;
            let f = b.rotation() * Vector::z();
            v.steer = (0.06 * ((b.translation() - start).dot(&right) + 1.85)
                + 1.48 * f.dot(&right))
            .clamp(-0.30, 0.30);
        }
        w.step(DT);
        let t = w.drafting.telemetry(h).unwrap_or_default();
        let driver = &w.bodies[h];
        let lead = &w.bodies[l];
        for car in [h, l] {
            let delta = w.bodies[car].translation() - start;
            if delta.dot(&right).abs() > 6.
                || delta.dot(&dir) > (end - start).norm() - 2.2
                || !w.wheels[&car].iter().all(|wheel| wheel.grounded)
            {
                lost += 1;
            }
        }
        if t.ready && t.progress == 1. {
            straight += 1;
        }
        if t.ready && t.progress == 0. {
            exit.get_or_insert(tick);
        }
        if t.points == 100 {
            bonus.get_or_insert(tick);
        }
        if capture {
            let rel = |b: &RigidBody| {
                let p = b.translation() - start;
                let f = b.rotation() * Vector::z();
                [
                    p.dot(&dir),
                    p.dot(&right),
                    b.linvel().norm() * MPH,
                    f.dot(&right).atan2(f.dot(&dir)).to_degrees(),
                ]
            };
            println!(
                "DRAFT_TRACE {}",
                serde_json::json!([tick, rel(driver), rel(lead), t])
            );
        }
    }
    println!(
        "SOUTH_BAY ready_ticks={straight} exit={exit:?} awarded={bonus:?} lost={lost} points={:?}",
        w.drafting.telemetry(h)
    );
    assert_eq!(lost, 0);
    assert!(straight > 0 && bonus.unwrap() - exit.unwrap() <= 300);
    assert_eq!(w.drafting.telemetry(h).unwrap().points, BONUS);
}

#[test]
fn drafting_strongest_wake_wins_without_stacking() {
    let (mut w, h, near) = track(1.6, 5.);
    let far = w
        .spawn_vehicle_for_player("far".into(), [0.; 3], "brz", "red")
        .unwrap();
    let p = *w.bodies[h].translation();
    for body in [h, near] {
        w.bodies[body].set_linvel(Vector::zeros(), true);
    }
    w.relocate_vehicle("far", Isometry::translation(p.x, p.y, p.z + 20.24));
    for v in w.vehicles.values_mut() {
        v.powertrain.engine_requested = true;
        v.cockpit.enabled = true;
    }
    for _ in 0..100 {
        w.step(DT);
    }
    for body in [h, near, far] {
        w.bodies[body].set_linvel(Vector::z() * (60. / MPH), true);
    }
    for v in w.vehicles.values_mut() {
        v.throttle = 0.42;
    }
    for _ in 0..25 {
        w.step(DT);
    }
    let state = &w.drafting.drivers[&h];
    assert_eq!(state.attempt.unwrap().leader, far);
    assert!(
        (0.73..0.79).contains(&state.strength),
        "{} should be about 76%",
        state.strength
    );
    assert!((w.drafting.relief(h) - state.strength * MAX_RELIEF).abs() < 1e-5);
    // Loss of the current leader cannot transfer its timer to the other car.
    w.despawn_vehicle_for_player("far");
    w.step(DT);
    w.step(DT);
    assert!(w.drafting.telemetry(h).unwrap().progress < 0.02);
    assert_eq!(w.drafting.drivers[&h].attempt.unwrap().leader, near);
}

#[test]
fn drafting_slipstream_does_not_pay_again_after_recharging_or_reset() {
    let (mut w, h, l) = track(0., 7.);
    charge(&mut w, h);
    w.drafting.cancel(h);
    for _ in 0..135 {
        w.step(DT);
    }
    let t = w.drafting.telemetry(h).unwrap();
    assert!(t.ready);
    assert_eq!(t.skills.slipstream, 25);
    assert_eq!(t.points, 0);
    assert_eq!(w.drafting.telemetry(l).unwrap_or_default().skills, Skills::default());
    w.despawn_vehicle_for_player("driver");
    assert!(w.drafting.telemetry(h).is_none() && w.drafting.charged.is_empty());
}

#[test]
fn drafting_solo_brz_banks_one_mirrored_drift_only_after_recovery() {
    // Same 42.5 mph input sequence as drift_pad_one_tap_duration. Use a
    // single driver, below the minimum drafting speed, on a dry road.
    for side in [-1., 1.] {
        // The four-tick tap sustains the lower tier. A second pull during
        // recovery must clear even a fully charged slide before it pays.
        for (run, tap_ticks, expected_pending, expected_drift) in [
            ("turn", 0, 0, 0),
            ("passive", 11, 0, 0),
            ("short", 4, 50, 50),
            ("reset", 11, 100, 0),
            ("rebrake", 11, 100, 0),
            ("clean", 11, 100, 100),
        ] {
            let (mut w, h, _) = track(0., 7.);
            w.despawn_vehicle_for_player("lead");
            let car = w.vehicles.get_mut("driver").unwrap();
            car.cockpit.assist = 3;
            car.vehicle_flags.set(VehicleStateFlags::TCS, false);
            w.bodies[h].set_linvel(Vector::z() * 19., true);
            let mut peak = 0;
            let mut first_fifty = None;
            let mut first_hundred = None;
            let mut award = None;
            for tick in 0..330 {
                let car = w.vehicles.get_mut("driver").unwrap();
                let catch = !matches!(run, "turn" | "passive") && (44..210).contains(&tick);
                car.steer = side * if (10..44).contains(&tick) { 0.34 }
                    else if catch { -0.13 } else { 0. };
                car.throttle = if catch { 1. } else { 0.32 };
                let rebrake = run == "rebrake" && tick == 210;
                car.handbrake = if (15..15 + tap_ticks).contains(&tick) || rebrake { 1. } else { 0. };
                if tick == 210 && run == "reset" {
                    let pose = *w.bodies[h].position();
                    w.relocate_vehicle("driver", pose);
                }
                w.step(DT);
                let t = w.drafting.telemetry(h).unwrap_or_default();
                assert_eq!((t.points, t.skills.slipstream), (0, 0));
                peak = peak.max(t.skills.pending);
                match t.skills.pending {
                    0 => {}
                    50 => { first_fifty.get_or_insert(tick); }
                    100 => { first_hundred.get_or_insert(tick); }
                    other => panic!("unexpected pending tier {other}"),
                }
                if tick == 210 && matches!(run, "reset" | "rebrake") {
                    assert_eq!(t.skills.pending, 0);
                }
                if t.skills.drift != 0 || award.is_some() {
                    assert_eq!(t.skills.drift, expected_drift);
                    assert_eq!(t.skills.pending, 0);
                    award.get_or_insert(tick);
                }
            }
            println!("DRIFT_SCORE side={side} run={run} pending={peak} award_tick={award:?} first_50={first_fifty:?} first_100={first_hundred:?}");
            assert_eq!(peak, expected_pending);
            assert_eq!(first_fifty.is_some(), peak >= 50);
            if let Some(at) = first_hundred {
                assert_eq!(at - first_fifty.unwrap(), 60);
            }
            assert_eq!(award.is_some(), expected_drift != 0);
            if let Some(at) = award {
                assert!(at >= 210);
                assert_eq!(w.drafting.telemetry(h).unwrap().skills.drift, expected_drift);
            }
        }
    }
}
