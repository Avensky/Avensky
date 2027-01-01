use super::*;
use crate::physics::{SIMULATION_DT, vehicle_collision_groups};

fn frs_on_grade(grade: f32) -> (PhysicsWorld, RigidBodyHandle, Vector<f32>) {
    let mut world = PhysicsWorld::new();
    world.select_map("road_precision").unwrap();
    let handle = world
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "frs", "red")
        .unwrap();
    // The ramp and chassis share a frame. Compare speed along the road,
    // not horizontal speed, which falls even at constant climbing speed.
    let rot = Rotation::from_axis_angle(&Vector::x_axis(), -grade.atan());
    let origin = vector![0., 25., -20.];
    let up = rot * Vector::y();
    let forward = rot * Vector::z();
    world.colliders.insert(
        ColliderBuilder::cuboid(12., 0.5, 90.)
            .position(Isometry::from_parts((origin - up * 0.5).into(), rot))
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    world.step(SIMULATION_DT);
    let car = world.vehicles.get_mut("driver").unwrap();
    car.powertrain.engine_requested = true;
    car.brake = 1.;
    let y = car.config.nominal_chassis_y(0.);
    world.bodies[handle]
        .set_position(Isometry::from_parts((origin + up * y).into(), rot), true);
    for _ in 0..120 {
        world.step(SIMULATION_DT);
    }
    (world, handle, forward)
}

#[test]
fn road_assists_hold_then_release_and_slow_a_descent() {
    let run = |grade: f32, neutral: bool, launch: bool| {
        let (mut world, handle, forward) = frs_on_grade(grade);
        let car = world.vehicles.get_mut("driver").unwrap();
        car.brake = 0.;
        if neutral {
            car.cockpit.enabled = true;
            car.cockpit.automatic = false;
            car.cockpit.gear = 0;
        }
        if grade < 0. {
            world.bodies[handle].set_linvel(forward * 18., true);
        } else {
            assert!(car.powertrain.hill_hold_s > 1.);
        }
        for _ in 0..45 {
            world.step(SIMULATION_DT);
        }
        if grade > 0. {
            let speed = world.bodies[handle].linvel().dot(&forward);
            assert!(speed.abs() < 0.2, "hold speed {speed}");
            if launch {
                world.vehicles.get_mut("driver").unwrap().throttle = 0.75;
            }
        }
        for _ in 0..70 {
            world.step(SIMULATION_DT);
        }
        assert_eq!(world.vehicles["driver"].powertrain.hill_hold_s, 0.);
        world.bodies[handle].linvel().dot(&forward)
    };
    let drive = run(-0.12, false, false);
    let neutral = run(-0.12, true, false);
    println!("Descent in drive {drive:.2} vs neutral {neutral:.2} m/s");
    assert!(neutral > drive + 0.2);
    assert!(run(0.10, false, true) > 0.5);
    assert!(run(0.10, false, false) < -0.15);
}

#[test]
fn drift_pad_frs_stops_and_holds_in_drive_until_release() {
    const DRIVE: u32 = (1 << 6) | (1 << 7);
    for latch in [false, true] {
        let (mut world, h, forward) = frs_on_grade(0.10);
        world.bodies[h].set_linvel(forward * 8., true);
        let mut packet = crate::state::InputPacket {
            r#type: "input".into(), seq: 0, dt: SIMULATION_DT,
            throttle: 0., steer: 0., brake: 0., handbrake: 1.,
            cockpit_mask: Some(DRIVE), parking_brake: Some(0.),
            vehicleMask: (VehicleStateFlags::ENGINE_ON | VehicleStateFlags::ABS | VehicleStateFlags::TCS).bits(),
            playerMask: 0, cabin_mask: None, debug_mask: None, combat: None,
        };
        let step = |world: &mut PhysicsWorld, packet: &mut crate::state::InputPacket| {
            packet.seq += 1;
            world.apply_player_input_packet("driver", packet);
            world.step(SIMULATION_DT);
            let car = &world.vehicles["driver"];
            assert_eq!(car.cockpit.gear, 1);
            assert_eq!(car.powertrain.hill_hold_s, 0.);
            assert_eq!(car.cockpit.drift.pitch, 0., "a hold must never fire a tap");
        };

        // B is momentary. It reaches full tension after 36 server ticks.
        for tick in 1..=300 {
            step(&mut world, &mut packet);
            let cockpit = &world.vehicles["driver"].cockpit;
            let expected = (tick as f32 * SIMULATION_DT / 0.60).min(1.);
            assert!((cockpit.drift.pressure - expected).abs() < 0.0001);
            assert_eq!(cockpit.parking_force(), 0.);
        }
        let stopped = *world.bodies[h].translation();
        let speed = world.bodies[h].linvel().dot(&forward);
        assert!(speed.abs() < 0.08, "latch={latch} speed={speed}");

        let anchors = &world.vehicles["driver"].parking_tires;
        assert!(anchors[..2].iter().all(Option::is_none));
        assert!(anchors[2..4].iter().all(Option::is_some));

        // Either keep B down or transfer to the explicit full lever at rest.
        if latch {
            packet.handbrake = 0.;
            packet.parking_brake = Some(1.);
            packet.cockpit_mask = Some(DRIVE | (1 << 11) | (1 << 16) | (3 << 24) | (3 << 30));
        }
        for tick in 0..120 {
            if tick == 60 { packet.throttle = 1.; }
            step(&mut world, &mut packet);
            let car = &world.vehicles["driver"];
            assert_eq!(car.cockpit.parking_force(), if latch { 1. } else { 0. });
            let travel = (world.bodies[h].translation() - stopped).dot(&forward);
            assert!(travel.abs() < 0.05, "latch={latch} tick={tick} travel={travel} m");
        }

        // Leave the throttle down. Releasing the cable should launch the car.
        packet.handbrake = 0.;
        if latch {
            packet.parking_brake = Some(0.);
            packet.cockpit_mask = Some(DRIVE | (2 << 16) | (3 << 24));
        }
        for _ in 0..90 {
            step(&mut world, &mut packet);
            let cockpit = &world.vehicles["driver"].cockpit;
            assert_eq!(cockpit.parking_force(), 0.);
            assert_eq!(cockpit.drift.pressure, 0.);
            assert!(world.vehicles["driver"].parking_tires.iter().all(Option::is_none));
        }
        assert!(world.bodies[h].linvel().dot(&forward) > 0.5, "latch={latch}");
    }
}

#[test]
fn starter_blips_without_creep_or_rubber_in_park_and_neutral() {
    let mut world = PhysicsWorld::new();
    world.select_map("road_precision").unwrap();
    let h = world
        .spawn_vehicle_for_player("rev".into(), [0.; 3], "frs", "red")
        .unwrap();
    let car = world.vehicles.get_mut("rev").unwrap();
    car.powertrain.engine_requested = true;
    car.cockpit.enabled = true;
    car.cockpit.gear = 8;
    for _ in 0..120 {
        world.step(SIMULATION_DT);
    }
    let origin = *world.bodies[h].translation();
    for gear in [8, 0] {
        world.vehicles.get_mut("rev").unwrap().cockpit.gear = gear;
        for pedal in [0.65, 0., 0.9, 0.] {
            world.vehicles.get_mut("rev").unwrap().throttle = pedal;
            for _ in 0..24 {
                world.step(SIMULATION_DT);
                let power = &world.vehicles["rev"].powertrain;
                assert_eq!(power.gear, 0);
                assert_eq!(power.drive_throttle, 0.);
                assert!(world.wheels[&h].iter().all(|w| w.tire_contact.is_none()));
            }
            let rpm = world.vehicles["rev"].powertrain.rpm;
            println!("blip {gear} {pedal} {rpm:.0}");
            assert!(if pedal > 0. { rpm > 4500. } else { rpm < 1250. });
        }
    }
    assert!((world.bodies[h].translation() - origin).norm() < 0.1);
}

#[test]
fn steady_road_turns_do_not_leave_rubber() {
    for id in ["frs", "camaro", "supra"] {
        for steer in [0., 0.12, 0.25] {
            let mut world = PhysicsWorld::new();
            world.select_map("road_precision").unwrap();
            let h = world
                .spawn_vehicle_for_player("driver".into(), [0.; 3], id, "red")
                .unwrap();
            let car = world.vehicles.get_mut("driver").unwrap();
            car.powertrain.engine_requested = true;
            car.cockpit.enabled = true;
            car.vehicle_flags.insert(VehicleStateFlags::TCS);
            world.colliders.insert(
                ColliderBuilder::cuboid(300., 0.5, 300.)
                    .translation(vector![0., 24.5, 0.])
                    .collision_groups(vehicle_collision_groups(false))
                    .build(),
            );
            world.bodies[h].set_position(Isometry::translation(0., 25.9, 0.), true);
            for _ in 0..120 {
                world.step(SIMULATION_DT);
            }
            let mut marked = 0;
            let mut peak = 0_f32;
            for tick in 0..300 {
                let car = world.vehicles.get_mut("driver").unwrap();
                car.throttle = if tick < 180 { 1. } else { 0.20 };
                car.steer = if tick > 90 { steer } else { 0. };
                world.step(SIMULATION_DT);
                let wheels = &world.wheels[&h];
                if wheels.iter().any(|w| w.tire_contact.is_some()) {
                    marked += 1;
                }
                for w in wheels {
                    peak = peak.max(w.skid_intensity);
                }
            }
            println!(
                "survey {id} steer {steer} marked {marked} peak {peak} speed {}",
                world.bodies[h].linvel().norm()
            );
            assert_eq!(marked, 0);
        }
    }
}

#[test]
fn tornado_lifts_a_light_car_then_releases_it_but_roofs_and_mass_protect() {
    let run = |id: &str, roof: bool| {
        let mut world = PhysicsWorld::new();
        world.select_map("harbor_loop").unwrap();
        let h = world
            .spawn_vehicle_for_player("trail".into(), [0.; 3], id, "red")
            .unwrap();
        let z = -248.6077;
        world.bodies[h].set_position(Isometry::translation(-242., 1.1, z), true);
        if roof {
            world.colliders.insert(
                ColliderBuilder::cuboid(10., 0.2, 9.)
                    .translation(vector![-242., 8., z])
                    .build(),
            );
        }
        for _ in 0..90 {
            world.step(SIMULATION_DT);
        }
        world.simulation_time_s = 1013.;
        let y = world.bodies[h].translation().y;
        let mut peak = 0_f32;
        for _ in 0..240 {
            world.step(SIMULATION_DT);
            peak = peak.max(world.bodies[h].translation().y - y);
        }
        println!("vortex {id} roof={roof} rise={peak}");
        assert!(world.wheels[&h].iter().all(|w| w.grounded));
        peak
    };
    assert!((0.45..3.5).contains(&run("frs", false)));
    assert!(run("frs", true) < 0.1);
    assert!(run("landcruiser", false) < 0.25);
}

#[test]
fn drift_brake_frs_turn_in() {
    #[derive(Debug)]
    struct Turn {
        slip: f32,
        yaw: f32,
        pitch: f32,
        marks: usize,
        end_slip: f32,
        half_lock: usize,
        rear_scrub: f32,
        recovery_confirmed_step: Option<usize>,
        // Protocol order: front left/right, rear left/right. Zero means unseen.
        last_contact_tick: [usize; 4],
    }
    let run = |steer: f32, pull_ticks: usize, speed: f32, weather_start_s: f64, tagged_pad: bool| {
        let mut w = PhysicsWorld::new();
        w.select_map("road_precision").unwrap();
        w.simulation_time_s = weather_start_s;
        let h = w
            .spawn_vehicle_for_player("driver".into(), [0.; 3], "frs", "red")
            .unwrap();
        w.colliders.insert(
            ColliderBuilder::cuboid(65., 0.5, 80.)
                .translation(vector![0., 24.5, 0.])
                .user_data(if tagged_pad { crate::weather::pavement::PAVEMENT_TAG } else { 0 })
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        w.step(SIMULATION_DT);
        let v = w.vehicles.get_mut("driver").unwrap();
        v.powertrain.engine_requested = true;
        v.cockpit.enabled = true;
        v.vehicle_flags.insert(VehicleStateFlags::TCS);
        w.bodies[h].set_position(
            Isometry::translation(0., 25. + v.config.nominal_chassis_y(0.), -25.),
            true,
        );
        for _ in 0..100 {
            w.step(SIMULATION_DT);
        }
        w.bodies[h].set_linvel(Vector::z() * speed, true);
        let (mut slip, mut yaw, mut pitch, mut marks) = (0.0_f32, 0.0_f32, 0.0_f32, 0);
        let mut half_lock = None;
        let mut rear_scrub = 0_f32;
        let follow_recovery = steer.abs() == 0.34 && matches!(pull_ticks, 3 | 4) && speed == 19.;
        let trace = tagged_pad && follow_recovery && std::env::var_os("AVENSKY_SKID_TRACE").is_some();
        let mut frames = Vec::new();
        let mut last_contact_tick = [0; 4];
        let mut peak_water_lift = [0_f32; 4];
        let mut wetness_range = [1_f32, 0_f32];
        let mut observe_skid = |world: &PhysicsWorld, tick: usize| {
            for (peak, lift) in peak_water_lift.iter_mut().zip(world.vehicles["driver"].water_lift) {
                assert!(lift.is_finite() && (0. ..=1.).contains(&lift));
                *peak = peak.max(lift);
            }
            let p = world.bodies[h].translation();
            let wetness = crate::weather::road_wetness(world.simulation_time_s, p.x, p.z);
            wetness_range[0] = wetness_range[0].min(wetness);
            wetness_range[1] = wetness_range[1].max(wetness);
            let mut seen = [false; 4];
            let wheels = world.wheel_snapshots_for_body(h, 0.);
            for wheel in &wheels {
                let index = match wheel.id.as_str() {
                    "fl" => 0, "fr" => 1, "rl" => 2, "rr" => 3,
                    id => panic!("unexpected wheel {id} at {tick}"),
                };
                assert!(!seen[index], "duplicate {} at {tick}", wheel.id);
                seen[index] = true;
                if let Some(contact) = wheel.tire_contact {
                    assert!(wheel.grounded && contact[6].is_finite() && contact[6] > 0.);
                    last_contact_tick[index] = tick;
                }
            }
            assert_eq!(seen, [true; 4], "missing wheel at {tick}");
            if trace {
                frames.push((world.vehicles["driver"].cockpit.cluster_mask(0.), wheels));
            }
        };
        for i in 0..145 {
            let v = w.vehicles.get_mut("driver").unwrap();
            v.throttle = 0.32;
            v.steer = if (10..44).contains(&i) { steer } else { 0. };
            v.handbrake = if (15..15 + pull_ticks).contains(&i) { 1. } else { 0. };
            w.step(SIMULATION_DT);
            if follow_recovery {
                observe_skid(&w, i + 1);
            }
            let v = &w.vehicles["driver"];
            let body = &w.bodies[h];
            let velocity = body.rotation().inverse() * body.linvel();
            slip = slip.max(velocity.x.abs().atan2(velocity.z).to_degrees());
            if i >= 10 && steer != 0. && v.steer_angle / (steer * v.config.max_steer_angle) >= 0.5 {
                half_lock.get_or_insert(i - 9);
            }
            if body.angvel().y.abs() > yaw.abs() {
                yaw = body.angvel().y;
            }
            // Rear wheels are unsteered on this flat pad. Measure lateral
            // velocity at the patch, including rotation about the mass center.
            for wheel in w.wheels[&h].iter().filter(|wheel| !wheel.steer && wheel.grounded) {
                let mut patch = Point::from(wheel.world_center);
                patch.y = 25.;
                let local = body.rotation().inverse() * body.velocity_at_point(&patch);
                rear_scrub = rear_scrub.max(local.x.abs());
            }
            pitch = pitch.max(v.cockpit.drift.pitch);
            if w.wheels[&h].iter().any(|wheel| wheel.skid_intensity > 0.34) {
                marks += 1;
            }
        }
        let v = &w.vehicles["driver"];
        assert_eq!(v.cockpit.drift.pressure, 0.);
        assert_eq!(v.cockpit.parking_force(), 0.);
        let end = w.bodies[h].rotation().inverse() * w.bodies[h].linvel();
        let end_slip = end.x.abs().atan2(end.z).to_degrees();
        // Continue the same partial-lock tap after the original 145-step
        // sample. Steering and cable are released; maintain the entry throttle.
        // A single zero crossing in sideslip is insufficient to show recovery.
        let mut recovery_confirmed_step = None;
        if follow_recovery {
            let mut stable_steps = 0;
            for step in 146..=215 {
                w.step(SIMULATION_DT);
                observe_skid(&w, step);
                let body = &w.bodies[h];
                let local = body.rotation().inverse() * body.linvel();
                let sideslip = local.x.abs().atan2(local.z).to_degrees();
                assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded), "lost contact at {step}");
                assert!(local.z > 5., "vehicle stopped advancing at {step}");
                if sideslip <= 1. && body.angvel().y.abs() <= 0.1 {
                    stable_steps += 1;
                    if stable_steps == 30 {
                        recovery_confirmed_step = Some(step);
                        break;
                    }
                } else {
                    stable_steps = 0;
                }
            }
            assert!(recovery_confirmed_step.is_some(), "no sustained recovery: steer={steer} pull={pull_ticks}");
        }
        if follow_recovery {
            if weather_start_s == 0. { assert_eq!(wetness_range, [0., 0.]); }
            else { assert!(wetness_range[0] > 0., "wet replay sampled {wetness_range:?}"); }
            // At this entry speed the tag can change puddle grip even when
            // no wheel loses suspension support to water film.
            assert_eq!(peak_water_lift, [0.; 4], "water-film support loss at 19 m/s");
            println!("PAD_RECOVERY {}", serde_json::json!({
                "tagged": tagged_pad, "startS": weather_start_s, "steer": steer, "pull": pull_ticks,
                "peakWaterLift": peak_water_lift, "lastContact": last_contact_tick,
                "confirmed": recovery_confirmed_step,
            }));
        }
        if trace {
            println!("DRIFT_RECOVERY {}", serde_json::json!({
                "hz": crate::physics::SIMULATION_HZ, "steer": steer, "pull": pull_ticks,
                "weatherStartS": weather_start_s, "wetnessRange": wetness_range, "confirmed": recovery_confirmed_step, "frames": frames,
            }));
        }
        let turn = Turn { slip, yaw, pitch, marks, end_slip, half_lock: half_lock.unwrap_or(0), rear_scrub, recovery_confirmed_step, last_contact_tick };
        println!("speed={speed} steer={steer} pull={pull_ticks} {turn:?}");
        turn
    };
    let dry = |steer, ticks, speed| run(steer, ticks, speed, 0., true);
    let normal = dry(0.34, 0, 19.);
    let entry = dry(0.34, 6, 19.);
    let straight = dry(0., 6, 19.);
    let fast = dry(-0.34, 6, 29.);
    assert!(entry.slip > normal.slip + 3. && entry.yaw.abs() > normal.yaw.abs());
    assert!(entry.pitch > 0. && entry.marks > 0 && entry.rear_scrub > normal.rear_scrub);
    assert!(entry.slip < 20. && entry.end_slip < entry.slip);
    assert!(fast.slip < 20.);
    assert!(straight.slip < 1. && straight.pitch == 0. && straight.marks == 0);

    // A 60 ms tap sampled at 30 Hz lasts one or two sends (2 or 4 physics
    // ticks). At 60 Hz it spans 3 or 4 ticks. Keep the 100 ms reference.
    for (steer, ticks) in [(1., 6), (1., 2), (1., 3), (1., 4), (0.34, 2), (0.34, 3), (0.34, 4)] {
        let a = dry(steer, ticks, 19.);
        let b = dry(-steer, ticks, 19.);
        for turn in [&a, &b] {
            assert!(turn.pitch > 0. && turn.slip < 20. && turn.end_slip < turn.slip);
            assert!((4..=6).contains(&turn.half_lock));
        }
        if let (Some(left), Some(right)) = (a.recovery_confirmed_step, b.recovery_confirmed_step) {
            for (turn, confirmed) in [(&a, left), (&b, right)] {
                let [fl, fr, rl, rr] = turn.last_contact_tick;
                assert!(fl.min(fr) > 0 && fl.max(fr) < rl.min(rr), "axle recovery: {turn:?}");
                assert!(rl.max(rr) <= confirmed - 30, "skid during stable window: {turn:?}");
            }
            for (left_tick, mirror) in a.last_contact_tick.iter().zip([1, 0, 3, 2]) {
                assert!(left_tick.abs_diff(b.last_contact_tick[mirror]) <= 2, "wheel recovery: {a:?} vs {b:?}");
            }
            assert!(left.abs_diff(right) <= 2, "uneven recovery: {left} vs {right}");
        }
        assert_eq!(a.half_lock, b.half_lock);
        assert!(a.yaw * b.yaw < 0. && (a.yaw + b.yaw).abs() < 0.03);
        assert!((a.slip - b.slip).abs() < 1.);
        assert!((a.rear_scrub - b.rear_scrub).abs() < 0.5);
    }
    for steer in [0.34, -0.34] {
        for ticks in [3, 4] {
            run(steer, ticks, 19., 90., true);
            run(steer, ticks, 19., 90., false);
        }
    }
}

#[test]
fn frs_control_sample_replay() {
    #[derive(serde::Deserialize)]
    struct Capture {
        version: u32, basis: String, device: String, revision: Option<String>,
        // Relative milliseconds, steer, throttle, brake, raw cable, buffered cable.
        samples: Vec<[f64; 6]>,
    }
    let file = std::env::var_os("AVENSKY_CONTROL_CAPTURE");
    let capture: Capture = if let Some(path) = &file {
        serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap()
    } else {
        // A detected digital tap entirely between two browser samples.
        let samples = (0..90).map(|i| [
            i as f64 * 1000. / 60., if (10..44).contains(&i) { 0.34 } else { 0. },
            if (1..80).contains(&i) { 0.32 } else { 0. }, 0., 0.,
            if (15..19).contains(&i) { 1. } else { 0. },
        ]).collect();
        Capture { version:1, basis:"synthetic".into(), revision:None, device:"keyboard".into(), samples }
    };
    assert_eq!(capture.version, 1);
    if file.is_some() {
        assert!(matches!(capture.basis.as_str(), "browser-sample" | "simulated-dom"));
        assert!(capture.revision.as_ref().is_some_and(|s| s.len()==40 && s.bytes().all(|b| b.is_ascii_hexdigit())),
            "capture must identify its source revision");
    }
    assert!(matches!(capture.device.as_str(),"keyboard" | "gamepad" | "touch"));
    let samples = &capture.samples;
    assert!((2..=1000).contains(&samples.len()));
    assert!((0. ..=50.).contains(&samples[0][0]) && samples.last().unwrap()[0] <= 4000.);
    for sample in samples {
        assert!(sample.iter().all(|x| x.is_finite()));
        assert!(sample[1..3].iter().all(|v| (-1. ..=1.).contains(v)));
        assert!(sample[3..].iter().all(|v| (0. ..=1.).contains(v)));
    }
    if file.is_some() {
        assert!(samples.last().unwrap()[0] >= 3000., "incomplete capture");
    }
    assert!(samples.windows(2).all(|w| w[1][0]>w[0][0] && w[1][0]-w[0][0]<=250.));
    assert!(samples[0][1..].iter().chain(&samples.last().unwrap()[1..]).all(|v| v.abs()<0.001),
        "repeat capture with neutral start and end");
    assert!(samples.iter().any(|r| r[1].abs()>0.05) && samples.iter().any(|r| r[5]>=0.95),
        "steer and tap the cable during the capture");

    let drive = |cable: usize, steer_sign: f32| {
        let mut world = PhysicsWorld::new();
        world.select_map("road_precision").unwrap();
        let h = world.spawn_vehicle_for_player("driver".into(),[0.;3],"frs","red").unwrap();
        world.colliders.insert(ColliderBuilder::cuboid(150.,0.5,150.)
            .translation(vector![0.,24.5,0.]).collision_groups(vehicle_collision_groups(false)).build());
        world.step(SIMULATION_DT);
        let v = world.vehicles.get_mut("driver").unwrap();
        v.cockpit.enabled = true;
        v.powertrain.engine_requested = true;
        v.vehicle_flags.insert(VehicleStateFlags::TCS);
        world.bodies[h].set_position(Isometry::translation(0.,25.+v.config.nominal_chassis_y(0.),-25.),true);
        for _ in 0..100 { world.step(SIMULATION_DT); }
        world.bodies[h].set_linvel(Vector::z()*19.,true);
        let mut next=0;
        let mut first_drift_tick=None;
        let mut yaw_by_tick = Vec::new();
        let hz=crate::physics::SIMULATION_HZ;
        let ticks=(samples.last().unwrap()[0]*hz/1000.).ceil() as usize+hz as usize+1;
        for tick in 0..ticks {
            let ms=tick as f64*1000./hz;
            while next<samples.len() && samples[next][0]<=ms {
                let row=samples[next];
                let packet=crate::state::InputPacket {
                    r#type:"input".into(), seq:next as u32, dt:SIMULATION_DT,
                    steer:steer_sign * row[1] as f32,throttle:row[2] as f32,brake:row[3] as f32,handbrake:row[cable] as f32,
                    vehicleMask:(VehicleStateFlags::ENGINE_ON | VehicleStateFlags::TCS).bits(),
                    playerMask:0,cockpit_mask:None,parking_brake:None,cabin_mask:None,debug_mask:None,combat:None,
                };
                world.apply_player_input_packet("driver",packet);
                next+=1;
            }
            world.step(SIMULATION_DT);
            if world.vehicles["driver"].cockpit.drift.pitch>0. { first_drift_tick.get_or_insert(tick+1); }
            yaw_by_tick.push(world.bodies[h].angvel().y);
        }
        assert_eq!(next,samples.len());
        assert_eq!(world.vehicles["driver"].cockpit.drift.pressure,0.);
        assert!(yaw_by_tick.iter().all(|yaw| yaw.is_finite()));
        let peak_yaw = yaw_by_tick.iter().copied().map(f32::abs).fold(0., f32::max);
        (serde_json::json!({"firstDriftTick":first_drift_tick,"peakAbsYawRadS":peak_yaw}), yaw_by_tick)
    };
    let (raw, _) = drive(4, 1.);
    let (buffered, original_yaw) = drive(5, 1.);
    // Same packets, timestamps, entry speed and surface. Reflect only steering.
    let (mirrored, mirrored_yaw) = drive(5, -1.);
    assert_eq!(original_yaw.len(), mirrored_yaw.len());
    let (worst_tick, yaw_error) = original_yaw.iter().zip(&mirrored_yaw)
        .enumerate().map(|(tick,(a,b))| (tick+1, (a+b).abs()))
        .max_by(|a,b| a.1.total_cmp(&b.1)).unwrap();
    println!("CONTROL {}",serde_json::json!({"device":capture.device,"basis":capture.basis,
        "captureRevision":capture.revision,"samples":samples.len(),"raw":raw,"buffered":buffered,
        "derivedSteeringMirror":{"buffered":mirrored,"maxOpposedYawErrorRadS":yaw_error,"worstTick":worst_tick}}));
    if file.is_none() {
        assert!(raw["firstDriftTick"].is_null());
        assert_eq!(buffered["firstDriftTick"], mirrored["firstDriftTick"]);
        assert!(yaw_error < 0.03, "synthetic mirrored yaw diverged by {yaw_error} rad/s at tick {worst_tick}");
    }
    assert!(buffered["firstDriftTick"].is_number(), "buffered capture did not enter drift on the server");
    assert!(mirrored["firstDriftTick"].is_number(), "mirrored buffered capture did not enter drift on the server");
}
