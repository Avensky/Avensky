//! Isolate physical upgrades from wheel artwork. Each run starts from a fresh
//! car and the same entry velocity, independent of its acceleration tune.
use super::*;

const JOINT_RISE: f32 = 0.03;

fn start(id: &str, stages: Value, weather: f64, bump: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let mut stages = stages;
    let setup = stages.as_object_mut().unwrap().remove("tire_setup").unwrap_or(json!({}));
    start_ride(id, json!({"stages":stages,"tire_setup":setup}), weather, bump)
}

#[test]
fn measured_cars_keep_factory_geometry_across_road_setups() {
    for id in ["brz", "camaro", "mini", "cx30", "fortuner", "landcruiser", "sierra",
        "supra", "skyline34", "interceptor", "enforcer", "charger70", "ae86",
        "timecar", "stage-supra-1998"]
    {
        let base = audit_chassis(id);
        let wet = json!({"tire_setup":{"compound":"rain"}});
        let dry = json!({"height":-2,"spring":2,"compression":1,"rebound":2,"front":1,
            "tire_setup":{"compound":"track"}});
        let rain = practice_ride(id, base, &wet).unwrap();
        let sport = practice_ride(id, base, &dry).unwrap();
        assert_eq!(rain.suspension_sag, base.suspension_sag);
        assert_eq!(rain.nominal_chassis_y(0.), base.nominal_chassis_y(0.));
        assert!((sport.suspension_sag * 1.2 - base.suspension_sag).abs() < 1e-6);
        assert_eq!(sport.damper_scale, [1.1, 1.2]);
        let drop = f32::from(base.suspension_fit.unwrap().air_out_mm.min(20)) * 0.001;
        assert!((sport.nominal_chassis_y(0.) + drop - base.nominal_chassis_y(0.)).abs() < 1e-5);
        for front in [true, false] {
            for load in [0.6, 1.5] {
                let gain = |c: crate::vehicle_state::VehicleConfig, water| c.tire_setup.grip(front, water, load);
                assert!(gain(rain, 1.).0 > 1. && gain(rain, 1.).1 > 1.);
                assert!(gain(sport, 0.).0 > 1. && gain(sport, 0.).1 > 1.);
                assert!(gain(rain, 0.).0 < 1. && gain(sport, 1.).1 < 1.);
            }
        }
        // Approach a 30 mm joint at 45 MPH, load either side and then refit stock.
        for (settings, time, side) in [(wet, 144., -1.), (dry, 12., 1.)] {
            let (mut w, h) = start_ride(id, settings, time, true);
            let c = w.vehicles["p"].config;
            assert_eq!(c.wheel_radius, base.wheel_radius);
            assert_eq!(c.all_terrain_tires, base.all_terrain_tires);
            assert_eq!(c.mu_base, base.mu_base);
            assert_eq!((c.front_axle_z, c.rear_axle_z), (base.front_axle_z, base.rear_axle_z));
            assert_eq!((c.front_track_width, c.rear_track_width), (base.front_track_width, base.rear_track_width));
            let mut crossed = [false; 4];
            for tick in 0..110 {
                w.vehicles.get_mut("p").unwrap().steer = if tick < 45 { side * 0.18 } else { 0. };
                w.step(DT);
                check_hubs(id, &w, h);
                for (i, wheel) in w.wheels[&h].iter().enumerate() {
                    crossed[i] |= wheel.grounded && (10.0..=12.0).contains(&wheel.world_center[2]);
                }
            }
            assert_eq!(crossed, [true; 4], "{id} time={time}");
            let reset = practice_ride(id, base, &json!({})).unwrap();
            w.configure_vehicle_for_player("p", reset).unwrap();
            for _ in 0..120 { w.step(DT); }
            let restored = w.vehicles["p"].config;
            assert_eq!(restored.tire_setup, base.tire_setup);
            assert_eq!(restored.suspension_sag, base.suspension_sag);
            assert_eq!(restored.suspension_max_length, base.suspension_max_length);
            assert_eq!(restored.damper_scale, base.damper_scale);
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded), "{id} time={time}");
            assert!((w.bodies[h].translation().y - base.nominal_chassis_y(30.)).abs() < 0.008, "{id}");
        }
    }
    let track = json!({"tire_setup":{"compound":"track"}});
    for id in ["gt86", "tank"] {
        assert!(practice_ride(id, config_for_vehicle(id).unwrap(), &track).is_err());
    }
}

fn start_ride(id: &str, ride: Value, weather: f64, bump: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let (mut world, h) = track_with_ride(id, ride);
    let pavement = |z: f32, length: f32, height: f32| {
        ColliderBuilder::cuboid(100., 0.25, length / 2.)
            .translation(vector![0., 29.75 + height, z])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build()
    };
    world.colliders.insert(pavement(0., 300., 0.));
    if bump {
        // The leading axle reaches the first edge after about 0.43 s.
        world.colliders.insert(pavement(11., 2., JOINT_RISE));
    }
    let y = world.vehicles["p"].config.nominal_chassis_y(30.);
    world.bodies[h].set_position(Isometry::translation(0., y, 0.), true);
    world.bodies[h].set_linvel(Vector::zeros(), true);
    world.bodies[h].set_angvel(Vector::zeros(), true);
    for _ in 0..60 { world.step(DT); }
    world.simulation_time_s = weather;
    world.bodies[h].set_linvel(Vector::z() * (45. / MPH), true);
    (world,h)
}

fn stop(id: &str, stages: Value, side: f32, weather: f64) -> f32 {
    let (mut w,h) = start(id,stages.clone(),weather,false);
    let wet = crate::weather::road_wetness(weather,0.,0.);
    assert_eq!(wet > 0., weather > 12.);
    let mut distance = 0.;
    let mut slip = 0_f32;
    let mut contact_loss = 0;
    for tick in 0..360 {
        let car = w.vehicles.get_mut("p").unwrap();
        // Begin braking as the wheel reaches its turning input, then unwind.
        car.steer = side * 0.4 * (tick as f32 / 24.).min((114. - tick as f32) / 36.).clamp(0.,1.);
        car.brake = if tick >= 24 { 1. } else { 0. };
        let old = *w.bodies[h].translation();
        w.step(DT);
        let b = &w.bodies[h];
        let v = b.linvel();
        let speed = v.x.hypot(v.z);
        let forward = b.rotation() * Vector::z();
        let delta = b.translation() - old;
        if tick >= 24 { distance += delta.x.hypot(delta.z); }
        if speed > 5. {
            let lateral = v.dot(&(b.rotation() * Vector::x()));
            slip = slip.max(lateral.atan2(v.dot(&forward)).to_degrees().abs());
        }
        if w.wheels[&h].iter().any(|wheel| !wheel.grounded) { contact_loss += 1; }
        assert!((b.rotation() * Vector::y()).y > 0.9);
        if speed * MPH < 0.5 {
            let feet = distance / 0.3048;
            let turn = forward.x.atan2(forward.z).to_degrees();
            println!("BRAKE {id} {stages} {side} {weather} ft={feet:.3} turn={turn:.2} slip={slip:.2} lift={contact_loss}");
            assert!((20.0..300.0).contains(&feet));
            assert!(turn * side < -5. && slip < 30.);
            assert_eq!(contact_loss,0);
            return feet;
        }
    }
    panic!("{id} failed to stop in the turn: {stages} {side} {weather}");
}

#[test]
fn brake_in_both_directions_on_dry_and_wet_pavement() {
    for id in ["brz","camaro"] {
        let mut dry = 0.;
        for weather in [12.,90.,144.] {
            let mut stock = 0.;
            for stages in [json!({}),json!({"brakes":3}),json!({"tires":3}),
                           json!({"tires":3,"brakes":3})] {
                let a = stop(id,stages.clone(),1.,weather);
                let b = stop(id,stages.clone(),-1.,weather);
                let mean = (a+b)*0.5;
                if stages == json!({}) {
                    stock = mean;
                    if weather == 12. { dry = mean; } else { assert!(mean > dry); }
                }
                if stages["brakes"] == 3 && stages["tires"] == 3 {
                    assert!(mean < stock, "{id} {weather} {mean} vs {stock}");
                }
            }
        }
    }
}

#[test]
fn damping_response_over_a_raised_joint() {
    for id in ["brz","camaro"] {
        let mut stock = 0.;
        for stage in [0,1,2,3] {
            let (mut w,h) = start(id,json!({"suspension":stage}),12.,true);
            let damping = w.wheels[&h][0].damping;
            if stage == 0 { stock = damping; }
            assert!((damping / stock - (1. + stage as f32 * 0.08)).abs() < 0.001);
            let mut lift = 0;
            let mut peak = 0_f32;
            let mut residual = 0_f32;
            let mut travel = 0_f32;
            for tick in 0..150 {
                w.step(DT);
                let b = &w.bodies[h];
                let vz = b.linvel().y.abs();
                peak = peak.max(vz);
                if tick >= 75 { residual = residual.max(vz); }
                for wheel in &w.wheels[&h] { travel = travel.max(wheel.compression); }
                if w.wheels[&h].iter().any(|wheel| !wheel.grounded) { lift += 1; }
            }
            println!("JOINT {id} {stage} damping={damping:.1} vertical={peak:.4} residual={residual:.4} compression={travel:.4} lift={lift}");
            assert!(w.bodies[h].translation().z > 20.);
            assert!(peak > 0.02 && residual < 0.1);
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        }
    }
}

#[test]
fn air_presets_settle_and_restore_over_a_raised_joint() {
    air_audit(&["brz", "camaro"]);
}

// Verify the actual outgoing wheel centers, including in midair. Pitch
// and roll are body transforms and must not pull a hub off its strut.
fn check_hubs(id: &str, w: &PhysicsWorld, h: RigidBodyHandle) {
    let c = w.vehicles["p"].config;
    let pose = w.bodies[h].position();
    assert_eq!(w.wheels[&h].len(), 4);
    for wheel in &w.wheels[&h] {
        let p = pose.inverse_transform_point(&Point::from(wheel.world_center));
        let (track, z) = if wheel.steer { (c.front_track_width, c.front_axle_z) }
            else { (c.rear_track_width, c.rear_axle_z) };
        assert!((p.x - wheel.offset.x).abs() < 1e-4 && (p.x.abs() - track * 0.5).abs() < 1e-4
            && (p.z - z).abs() < 1e-4, "{id} hub drift at {p:?}");
    }
}

fn air_audit(ids: &[&str]) {
    for &id in ids {
        let base = audit_chassis(id);
        let (stock, body) = start(id, json!({}), 12., true);
        let stock_y = stock.bodies[body].translation().y;
        let (lowest, low) = match id {
            "brz" | "interceptor" | "charger70" | "ae86" | "timecar" => (-15, -10),
            "skyline34" | "supra" | "stage-supra-1998" => (-20, -15),
            "enforcer" => (-14, -9),
            "mini" | "sierra" => (-30, -20),
            _ => (-55, -20),
        };
        for (preset, detent, mm) in [("aired", -1, lowest), ("low", -2, low),
                                     ("cruise", 0, 0), ("lift", 2, 46)] {
            let request = json!({
                "air_preset": preset, "height": detent, "spring": -1,
                "compression": 0, "rebound": 1, "front": 0, "rear": 0
            });
            let (mut w, h) = start_ride(id, request, 12., true);
            let c = w.vehicles["p"].config;
            let shift = mm as f32 * 0.001;
            let settled_y = w.bodies[h].translation().y;
            let measured = settled_y - stock_y;
            assert!((c.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) - shift).abs() < 1e-5);
            assert!((measured - shift).abs() < 0.003, "{id} {preset} shift={measured}");
            // No trimming the hull or shrinking travel to make air out fit.
            assert_eq!(c.chassis_floor_y(), base.chassis_floor_y());
            let extension = if id == "sierra" { shift.max(0.) } else { 0. };
            assert!((c.suspension_max_length - base.suspension_max_length - extension).abs() < 1e-5);
            let clearance = c.nominal_chassis_y(0.) + c.chassis_floor_y();
            let bump_travel = c.suspension_max_length - c.suspension_sag;
            assert!(clearance >= 0.05 && bump_travel > 0. && clearance > bump_travel);

            let floor = crate::road_hulls::belly_samples(&c);
            let mut min_gap = f32::INFINITY;
            let mut peak = 0_f32;
            let mut residual = 0_f32;
            let mut axle_peak = [0_f32; 2];
            for tick in 0..150 {
                w.step(DT);
                check_hubs(id, &w, h);
                let b = &w.bodies[h];
                // Conservative even between axles: compare every floor probe
                // to the top of the joint for the entire pass.
                for p in &floor {
                    min_gap = min_gap.min((b.position() * p).y - 30. - JOINT_RISE);
                }
                let vy = b.linvel().y.abs();
                peak = peak.max(vy);
                if tick >= 75 { residual = residual.max(vy); }
                for wheel in &w.wheels[&h] {
                    assert!(wheel.grounded, "{id} {preset} lost contact at tick {tick}");
                    assert!((0.0..=c.suspension_max_length).contains(&wheel.compression));
                    let axle = usize::from(!wheel.steer);
                    axle_peak[axle] = axle_peak[axle].max(wheel.compression);
                }
            }
            println!("AIR {id} {preset} shift={measured:.4} clearance={clearance:.4} gap_bound={min_gap:.4} compression={axle_peak:?} vertical={peak:.4} residual={residual:.4}");
            assert!(min_gap > 0. && w.bodies[h].translation().z > 20.);
            assert!(axle_peak.iter().all(|&v| v > c.suspension_sag + 0.005));
            if matches!(id, "enforcer" | "charger70" | "ae86" | "timecar" | "stage-supra-1998") {
                let limits = match id {
                    "ae86" => [0.063; 2],
                    "timecar" => [0.075; 2],
                    "stage-supra-1998" => [0.072; 2],
                    "enforcer" => [0.060, 0.045],
                    _ => [0.045, 0.060],
                };
                for (peak, limit) in axle_peak.into_iter().zip(limits) {
                    assert!(peak - c.suspension_sag - shift <= limit, "{id} {preset} peak={peak}");
                }
            }
            if id == "supra" {
                // The tire sweep in audit-wheel-clearance.mjs covers the
                // straight joint up to 45 mm above the stock hub height.
                assert!(axle_peak[0] - c.suspension_sag - shift <= 0.045);
            }
            assert!(peak > 0.02 && residual < 0.1);
            assert!((w.bodies[h].translation().y - settled_y).abs() < 0.005);

            // Refit the factory ride on this body after both axles clear the joint.
            w.configure_vehicle_for_player("p", practice_ride(id, base, &json!({})).unwrap()).unwrap();
            for _ in 0..120 { w.step(DT); }
            assert!((w.bodies[h].translation().y - stock_y).abs() < 0.003, "{id} {preset} reset");
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        }
    }
}

fn hydraulic_ride(mode: &str) -> Value {
    json!({"hydraulic_preset": mode, "height": -1, "spring": 1, "compression": 2,
        "rebound": 1, "front": -1, "rear": -1})
}

// Measure the rigid body at the axle centers and midway along each sill.
// The model's left is +X (internal FR is serialized as fl). Do not read
// actuator targets to infer the actual displacement of a loaded chassis.
fn body_heights(w: &PhysicsWorld, h: RigidBodyHandle) -> [f32; 4] {
    let c = w.vehicles["p"].config;
    let b = &w.bodies[h];
    let slope = (b.rotation() * Vector::z()).y;
    let front = b.translation().y + slope * c.front_axle_z;
    let rear = b.translation().y + slope * c.rear_axle_z;
    let mid = (front + rear) * 0.5;
    let side = (b.rotation() * Vector::x()).y * (c.front_track_width + c.rear_track_width) * 0.25;
    [front, rear, mid + side, mid - side]
}

fn check_pose(id: &str, mode: &str, actual: [f32; 4], stock: [f32; 4]) -> [f32; 4] {
    let short = matches!(id, "skyline34" | "interceptor" | "supra");
    let compact = matches!(id, "charger70" | "enforcer" | "ae86" | "timecar" | "stage-supra-1998");
    let target = match mode {
        "front" if compact => [35., -10., 12.5, 12.5],
        "rear" if compact => [-10., 35., 12.5, 12.5],
        "left" if compact => [10., 10., -15., 35.],
        "right" if compact => [10., 10., 35., -15.],
        "front" if short => [55., -10., 22.5, 22.5],
        "rear" if short => [-10., 55., 22.5, 22.5],
        "left" if short => [20., 20., -15., 55.],
        "right" if short => [20., 20., 55., -15.],
        "front" => [145., -15., 65., 65.],
        "rear" => [-15., 126., 55.5, 55.5],
        "left" => [38., 38., -30., 106.],
        "right" => [38., 38., 106., -30.],
        "level" => [-10.; 4],
        "stock" => [0.; 4],
        _ => unreachable!(),
    };
    let mm: [f32; 4] = std::array::from_fn(|i| (actual[i] - stock[i]) * 1000.);
    let tolerance = match mode { "stock" => 4., "level" => 8., _ if compact => 8., _ => 20. };
    for (got, wanted) in mm.into_iter().zip(target) {
        assert!((got - wanted).abs() < tolerance, "{id} {mode} measured mm={mm:?}");
    }
    mm
}

#[test]
fn hydraulic_poses_transition_level_at_speed_and_restore() {
    hydraulic_audit(&["brz", "camaro"]);
}

fn hydraulic_audit(ids: &[&str]) {
    for &id in ids {
        let base = audit_chassis(id);
        let (factory, body) = track(id, json!({}));
        let stock = body_heights(&factory, body);
        let floor = crate::road_hulls::belly_samples(&base);
        for (mode, next) in [("level", "front"), ("front", "rear"), ("rear", "level"),
                             ("left", "right"), ("right", "left")] {
            let (mut w, h) = track_with_ride(id, hydraulic_ride(mode));
            for _ in 0..30 { w.step(DT); }
            let fitted = check_pose(id, mode, body_heights(&w, h), stock);
            assert_eq!(w.hydraulic_action("p", "status").unwrap()["mode"], mode);
            if mode != "level" { assert!(w.hydraulic_action("p", "hop").is_err()); }
            assert_eq!(w.hydraulic_action("p", next).unwrap()["mode"], next);
            let mut min_gap = f32::INFINITY;
            let mut up = 1_f32;
            for phase in ["change", "drive", "stop"] {
                if phase == "drive" {
                    w.bodies[h].set_linvel(Vector::z() * (45. / MPH), true);
                } else if phase == "stop" {
                    w.bodies[h].set_linvel(Vector::zeros(), true);
                }
                for tick in 0..150 {
                    w.step(DT);
                    check_hubs(id, &w, h);
                    let b = &w.bodies[h];
                    up = up.min((b.rotation() * Vector::y()).y);
                    for p in &floor { min_gap = min_gap.min((b.position() * p).y - 25.); }
                    for wheel in &w.wheels[&h] {
                        assert!(wheel.grounded, "{id} {mode}->{next} {phase} contact at {tick}");
                        assert!((0.0..=base.suspension_max_length).contains(&wheel.compression));
                    }
                }
                let driving = phase == "drive";
                check_pose(id, if driving { "level" } else { next }, body_heights(&w, h), stock);
                if driving {
                    assert!(w.bodies[h].translation().z > 30.);
                    assert!(w.hydraulic_action("p", "left").is_err());
                    assert!(w.hydraulic_action("p", "hop").is_err());
                }
            }
            let tilt = up.acos().to_degrees();
            println!("HYDRAULIC {id} {mode}->{next} mm={fitted:.1?} max_tilt={tilt:.2} min_gap={min_gap:.4}");
            assert!(tilt < 10. && min_gap > 0.03);
            w.configure_vehicle_for_player("p", practice_ride(id, base, &json!({})).unwrap()).unwrap();
            for _ in 0..150 { w.step(DT); }
            assert!(w.hydraulic_action("p", "front").is_err());
            check_pose(id, "stock", body_heights(&w, h), stock);
        }
    }
}

#[test]
fn hydraulic_hop_lands_once_and_reassignment_cancels_pending_hops() {
    hop_audit(&["brz", "camaro"]);
}

fn hop_audit(ids: &[&str]) {
    for &id in ids {
        let (mut w, h) = track_with_ride(id, hydraulic_ride("level"));
        let start = body_heights(&w, h);
        w.hydraulic_action("p", "hop").unwrap();
        assert!(w.hydraulic_action("p", "hop").is_err());
        let mut peak = 0_f32;
        let mut flight = 0;
        let mut rear_lift = 0;
        let mut airborne = false;
        let mut launches = 0;
        for tick in 0..180 {
            w.step(DT);
            check_hubs(id, &w, h);
            peak = peak.max(body_heights(&w, h)[0] - start[0]);
            let wheels = &w.wheels[&h];
            let lifted = wheels.iter().filter(|wheel| wheel.steer && !wheel.grounded).count() == 2;
            if wheels.iter().filter(|wheel| !wheel.steer && wheel.grounded).count() != 2 {
                rear_lift += 1;
            }
            if lifted {
                if !airborne { launches += 1; }
                flight += 1;
            }
            airborne = lifted;
            assert!((w.bodies[h].rotation() * Vector::y()).y > 0.96);
            if tick >= 120 { assert!(wheels.iter().all(|wheel| wheel.grounded)); }
        }
        println!("HYDRAULIC_HOP {id} peak={peak:.4} flight_ticks={flight} launches={launches} rear_lift_ticks={rear_lift}");
        assert!((0.04..0.4).contains(&peak) && (1..45).contains(&flight));
        assert_eq!(launches, 1);
        assert_eq!(rear_lift, 0, "{id} lost rear contact during front hop");
        assert!((body_heights(&w, h)[0] - start[0]).abs() < 0.005);

        // A new controller inherits the cooldown, not an unexecuted jump.
        w.hydraulic_action("p", "hop").unwrap();
        assert!(w.reassign_player("p", "new"));
        assert!(w.hydraulic_action("p", "front").is_err());
        let status = w.hydraulic_action("new", "status").unwrap();
        assert!(status["cooldown"].as_f64().unwrap() > 0.);
        assert!(w.hydraulic_action("new", "hop").is_err());
        for _ in 0..150 {
            w.step(DT);
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        }
        w.hydraulic_action("new", "left").unwrap();
        assert!(w.reassign_player("new", "p"));
        assert_eq!(w.hydraulic_action("p", "status").unwrap()["mode"], "left");
        for _ in 0..150 { w.step(DT); }
        let [_, _, left, right] = body_heights(&w, h);
        let span = if matches!(id, "skyline34" | "interceptor" | "supra") { 0.060 } else { 0.09 };
        assert!(right - left > span);
    }
}

#[test]
fn mini_air() { air_audit(&["mini"]); }
#[test]
fn mini_hydraulics() { hydraulic_audit(&["mini"]); hop_audit(&["mini"]); }
#[test]
fn cx30_air() { air_audit(&["cx30"]); }
#[test]
fn cx30_hydraulics() { hydraulic_audit(&["cx30"]); hop_audit(&["cx30"]); }
#[test]
fn fortuner_air() { air_audit(&["fortuner"]); }
#[test]
fn fortuner_hydraulics() { hydraulic_audit(&["fortuner"]); hop_audit(&["fortuner"]); }
#[test]
fn landcruiser_air() { air_audit(&["landcruiser"]); }
#[test]
fn landcruiser_hydraulics() { hydraulic_audit(&["landcruiser"]); hop_audit(&["landcruiser"]); }

#[test]
fn sierra_air() { air_audit(&["sierra"]); }
#[test]
fn sierra_hydraulics() { hydraulic_audit(&["sierra"]); hop_audit(&["sierra"]); }
#[test]
fn supra_air() { air_audit(&["supra"]); }
#[test]
fn supra_hydraulics() { hydraulic_audit(&["supra"]); hop_audit(&["supra"]); }
#[test]
fn skyline_air() { air_audit(&["skyline34"]); }
#[test]
fn skyline_hydraulics() { hydraulic_audit(&["skyline34"]); hop_audit(&["skyline34"]); }
#[test]
fn enforcer_air() { air_audit(&["enforcer"]); }
#[test]
fn charger_air() { air_audit(&["charger70"]); }
#[test]
fn ae86_air() { air_audit(&["ae86"]); }
#[test]
fn timecar_air() { air_audit(&["timecar"]); }
#[test]
fn supra_1998_air() { air_audit(&["stage-supra-1998"]); }

#[test]
fn low_cars_keep_spring_rates_and_factory_stops_over_a_joint() {
    for (id, drop_mm) in [("enforcer", 14), ("ae86", 15), ("charger70", 15), ("timecar", 15),
        ("brz", 15), ("interceptor", 15), ("supra", 20), ("skyline34", 20), ("stage-supra-1998", 20)]
    {
        let base = audit_chassis(id);
        for step in [1_i32, 2] {
            let ride = json!({"height":-step,"spring":step,"compression":1,"rebound":2,"front":1});
            let (mut w, h) = start_ride(id, ride, 12., true);
            let c = w.vehicles["p"].config;
            let drop = (step * 10).min(drop_mm) as f32 / 1000.;
            assert!((c.nominal_chassis_y(0.) + drop - base.nominal_chassis_y(0.)).abs() < 1e-5);
            assert!((c.suspension_sag * (1. + step as f32 * 0.1) - base.suspension_sag).abs() < 1e-6);
            assert_eq!(c.damper_scale, [1.1, 1.2]);
            assert_eq!(c.arb_front, base.arb_front * 1.1);
            assert_eq!(c.arb_rear, base.arb_rear);
            assert!((c.suspension_rest_length - base.suspension_rest_length).abs() < 1e-6);
            assert!(c.suspension_max_length - c.suspension_sag >= JOINT_RISE);
            let mut crossed = [false; 4];
            for _ in 0..120 {
                w.step(DT);
                check_hubs(id, &w, h);
                for (i, wheel) in w.wheels[&h].iter().enumerate() {
                    crossed[i] |= wheel.grounded && (10.0..=12.0).contains(&wheel.world_center[2]);
                }
            }
            assert_eq!(crossed, [true; 4], "{id} step={step}");
            assert!((w.bodies[h].translation().y - c.nominal_chassis_y(30.)).abs() < 0.006, "{id} step={step}");
        }
    }
}
#[test]
fn compact_kit_joint_under_steer() {
    // Repeat the 45 MPH approach in both directions with the lowest air
    // detent and the hydraulic driving position. Check all four wheels in
    // body space, including the loaded outer wheel at partial lock.
    for id in ["enforcer", "charger70", "ae86", "timecar", "stage-supra-1998"] {
        let base = audit_chassis(id);
        let air = json!({"air_preset":"aired","height":-1,"spring":-1,"rebound":1});
        for (kit, ride) in [("air", air), ("hydraulic", hydraulic_ride("level"))] {
            for input in [-1_f32, -0.7, -0.4, 0.4, 0.7, 1.] {
                let (mut w, h) = start_ride(id, ride.clone(), 12., true);
                if kit == "hydraulic" {
                    let fitted = w.vehicles["p"].config;
                    assert!((fitted.suspension_rest_length - base.suspension_rest_length).abs() < 1e-6);
                }
                let mut crossed = [false; 4];
                let mut peaks = [(f32::NEG_INFINITY, 0_f32, 0_f32); 4];
                for tick in 0..60 {
                    let ramp = if input.abs() < 1. { (tick as f32 / 24.).min(1.) } else { 1. };
                    w.vehicles.get_mut("p").unwrap().steer = input * ramp;
                    w.step(DT);
                    check_hubs(id, &w, h);
                    let b = &w.bodies[h];
                    for wheel in &w.wheels[&h] {
                        let side = usize::from(wheel.offset.x > 0.) + 2 * usize::from(!wheel.steer);
                        let p = Point::from(wheel.world_center);
                        let yaw = wheel.steer_angle.to_degrees().abs();
                        let mm = 1000. * (b.position().inverse_transform_point(&p).y - base.nominal_wheel_center_y());
                        crossed[side] |= (10.0..=12.0).contains(&p.z) && wheel.grounded && (!wheel.steer || yaw > 5.);
                        let limit = match id {
                            "ae86" => 63.,
                            "timecar" => 75.,
                            "stage-supra-1998" => 72.,
                            "charger70" if yaw > 31. => 45.,
                            _ => 60.,
                        };
                        assert!(yaw <= 40. && mm <= limit + 0.01, "{id} {kit} {input} corner={side} rise={mm} yaw={yaw}");
                        if mm > peaks[side].0 {
                            peaks[side] = (mm, yaw, b.linvel().x.hypot(b.linvel().z) * MPH);
                        }
                    }
                }
                println!("TURN_JOINT {id} {kit} input={input} (mm,deg,mph)={peaks:.2?}");
                assert_eq!(crossed, [true; 4], "{id} {kit} {input}");
            }
        }
    }
}
#[test]
fn compact_hydraulics() {
    for id in ["charger70", "enforcer", "ae86", "timecar", "stage-supra-1998"] {
        hydraulic_audit(&[id]);
        let (mut w, _) = track_with_ride(id, hydraulic_ride("level"));
        let status = w.hydraulic_action("p", "status").unwrap();
        assert!(w.hydraulic_action("p", "hop").unwrap_err().contains("unavailable"));
        assert_eq!(w.hydraulic_action("p", "status").unwrap(), status);
        assert_eq!(w.hydraulic_action("p", "left").unwrap()["mode"], "left");
        assert!(w.reassign_player("p", "new"));
        assert_eq!(w.hydraulic_action("new", "status").unwrap()["mode"], "left");
    }
}
#[test]
fn interceptor_air() { air_audit(&["interceptor"]); }
#[test]
fn interceptor_hydraulics() { hydraulic_audit(&["interceptor"]); hop_audit(&["interceptor"]); }

#[test]
fn sierra_hitch_cancels_a_queued_hop_and_keeps_the_truck_level() {
    let (mut w, h) = track_with_ride("sierra", hydraulic_ride("level"));
    w.hydraulic_action("p", "hop").unwrap();
    w.attach_trailer(h).unwrap();
    for command in ["front", "left", "hop"] {
        assert!(w.hydraulic_action("p", command).unwrap_err().contains("trailer"));
    }
    let road = w.vehicles["p"].config.suspension_rest_length;
    for _ in 0..150 {
        w.step(DT);
        assert!(w.wheels[&h].iter().all(|wheel| (wheel.rest_length - road).abs() < 1e-5));
    }
    w.detach_trailer(h);
    for _ in 0..150 { w.step(DT); }
    w.hydraulic_action("p", "left").unwrap();
}

// Use the same bed positions and inertias as the delivery and freight jobs.
// Flatbeds transfer weight through a hitch and are not a bed payload.
fn load_sierra(w: &mut PhysicsWorld, h: RigidBodyHandle, cargo: &str) {
    let empty = w.bodies[h].mass();
    let kg = if cargo == "pallet" {
        w.set_delivery_pallet("p", true);
        crate::harbor_delivery::PALLET_KG
    } else {
        let offer = crate::server::freight::OFFERS.into_iter()
            .find(|o| o.id == cargo && !o.flatbed()).unwrap();
        let mass = w.vehicles["p"].config.mass_properties() + offer.mass();
        w.bodies[h].set_additional_mass_properties(mass, true);
        w.bodies[h].recompute_mass_properties_from_colliders(&w.colliders);
        offer.kg
    };
    assert!((w.bodies[h].mass() - empty - kg).abs() < 0.1);
    for _ in 0..180 { w.step(DT); }
    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
}

#[test]
fn sierra_loaded_joint_and_recovery() {
    for cargo in ["pumps", "pallet", "cable"] {
        for (preset, detent) in [("aired", -1), ("low", -2), ("cruise", 0), ("lift", 2), ("level", -1)] {
            let request = if preset == "level" { hydraulic_ride("level") } else {
                json!({"air_preset":preset, "height":detent, "spring":-1, "rebound":1})
            };
            let (mut w, h) = start_ride("sierra", request, 12., true);
            w.bodies[h].set_linvel(Vector::zeros(), true);
            let empty = body_heights(&w, h);
            load_sierra(&mut w, h, cargo);
            let loaded = body_heights(&w, h);
            let sag = empty[1] - loaded[1];
            assert!(sag > 0.005, "{cargo} {preset} rear sag {sag}");
            let c = w.vehicles["p"].config;
            let floor = crate::road_hulls::belly_samples(&c);
            let mut gap = f32::INFINITY;
            let mut reserve = f32::INFINITY;
            w.bodies[h].set_linvel(Vector::z() * (45. / MPH), true);
            for tick in 0..180 {
                w.step(DT);
                check_hubs("sierra", &w, h);
                for p in &floor {
                    gap = gap.min((w.bodies[h].position() * p).y - 30. - JOINT_RISE);
                }
                for wheel in &w.wheels[&h] {
                    assert!(wheel.grounded, "{cargo} {preset} wheel lifted at {tick}");
                    reserve = reserve.min(c.suspension_max_length - wheel.compression);
                }
            }
            let residual = (body_heights(&w, h)[1] - loaded[1]).abs();
            println!("BED {cargo} {preset} sag={sag:.4} gap={gap:.4} reserve={reserve:.4} residual={residual:.4}");
            assert!(gap > 0. && reserve > 0. && residual < 0.005, "{cargo} {preset}");
            assert!(w.bodies[h].translation().z > 20.);
        }
    }
}

#[test]
fn sierra_loaded_hop_and_landing() {
    for cargo in ["pumps", "pallet", "cable"] {
        let (mut w, h) = track_with_ride("sierra", hydraulic_ride("level"));
        load_sierra(&mut w, h, cargo);
        let start = body_heights(&w, h);
        w.hydraulic_action("p", "hop").unwrap();
        let mut peak = 0_f32;
        let mut launches = 0;
        let mut airborne = false;
        for tick in 0..240 {
            w.step(DT);
            check_hubs("sierra", &w, h);
            peak = peak.max(body_heights(&w, h)[0] - start[0]);
            let wheels = &w.wheels[&h];
            let up = wheels.iter().filter(|wheel| wheel.steer && !wheel.grounded).count() == 2;
            if up && !airborne { launches += 1; }
            airborne = up;
            assert!(wheels.iter().filter(|wheel| !wheel.steer).all(|wheel| wheel.grounded));
            assert!((w.bodies[h].rotation() * Vector::y()).y > 0.96);
            if tick >= 120 { assert!(wheels.iter().all(|wheel| wheel.grounded)); }
        }
        let end = body_heights(&w, h);
        println!("BED_HOP {cargo} peak={peak:.4} launches={launches} rear_delta={:.4}", end[1]-start[1]);
        assert_eq!(launches, 1);
        assert!((0.04..0.4).contains(&peak));
        assert!(end.into_iter().zip(start).all(|(a,b)| (a-b).abs() < 0.005));
        // The bed stays loaded between commands. Check both directions,
        // then return to the original loaded height without removing cargo.
        for mode in ["left", "right", "front", "rear", "level"] {
            w.hydraulic_action("p", mode).unwrap();
            for _ in 0..180 {
                w.step(DT);
                check_hubs("sierra", &w, h);
                assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded), "{cargo} {mode}");
            }
            let [front, rear, left, right] = body_heights(&w, h);
            match mode {
                "left" => assert!(right - left > 0.09),
                "right" => assert!(left - right > 0.09),
                "front" => assert!(front - start[0] > 0.10),
                "rear" => assert!(rear - start[1] > 0.09),
                _ => assert!(body_heights(&w,h).into_iter().zip(start).all(|(a,b)| (a-b).abs() < 0.005)),
            }
        }
    }
}

#[test]
fn unmeasured_siblings_cannot_inherit_expanded_kits() {
    let air = json!({"air_preset":"lift","height":2,"spring":-1,"rebound":1});
    for id in ["gt86"] {
        let base = config_for_vehicle(id).unwrap();
        assert!(practice_ride(id,base,&air).is_err(), "{id}");
        assert!(practice_ride(id,base,&hydraulic_ride("front")).is_err(), "{id}");
    }
    for id in ["enforcer", "charger70", "ae86", "timecar", "stage-supra-1998"] {
        let base = audit_chassis(id);
        assert!(practice_ride(id, base, &air).is_ok());
        assert!(practice_ride(id, base, &hydraulic_ride("front")).is_ok());
    }
    let truck = config_for_vehicle("sierra").unwrap();
    let fitted = practice_ride("sierra", truck, &air).unwrap();
    assert!(fitted.pickup.unwrap().helper_rate > truck.pickup.unwrap().helper_rate);
    for ride in [json!({}), json!({"spring":-1}), hydraulic_ride("level")] {
        let separate = practice_ride("sierra", truck, &ride).unwrap();
        assert_eq!(separate.pickup.unwrap().helper_rate, truck.pickup.unwrap().helper_rate);
    }
}

#[test]
fn raw_alignment_and_compound_fields_cannot_change_grip() {
    for id in ["brz","camaro"] {
        let base = config_for_vehicle(id).unwrap();
        for request in [json!({"camber":-3}),json!({"compound":"slick"}),
                        json!({"tread":"rain"}),json!({"stages":{"compound":2}})] {
            assert!(practice_ride(id,base,&request).is_err());
        }
    }
}

#[test]
fn compound_tradeoffs_on_exposed_pavement() {
    for id in ["brz","camaro"] {
        for t in [12.,144.] {
            let pair = |compound| {
                let s = json!({"brakes":3,"tire_setup":{"compound":compound}});
                (stop(id,s.clone(),1.,t) + stop(id,s,-1.,t)) * 0.5
            };
            let road = pair("road");
            let rain = pair("rain");
            let track = pair("track");
            println!("COMPOUND {id} {t} road={road:.2} rain={rain:.2} track={track:.2}");
            if t == 12. { assert!(track < road && road < rain); }
            else { assert!(rain < road && road < track); }
        }
    }
}

#[test]
fn camber_is_axle_specific_and_preserves_wheel_centers() {
    for id in ["brz","camaro"] {
        let (stock, s) = track(id,json!({}));
        let (w,h) = track_with_ride(id,json!({"tire_setup":{"front":-2,"rear":-1}}));
        let setup = w.vehicles["p"].config.tire_setup;
        let (long,lat) = setup.grip(true,0.,1.6);
        assert!(long < 1. && lat > 1. && lat > setup.grip(false,0.,1.6).1);
        for (a,b) in stock.wheels[&s].iter().zip(&w.wheels[&h]) {
            for (x,y) in a.world_center.iter().zip(b.world_center) { assert!((*x-y).abs()<0.002); }
            let [x,y,z,r] = b.world_rotation;
            let up = Rotation::new_normalize(rapier3d::na::Quaternion::new(r,x,y,z)) * Vector::y();
            let local = w.bodies[h].rotation().inverse() * up;
            let degrees = local.x.atan2(local.y).to_degrees() * b.offset.x.signum();
            assert!((degrees + if b.steer { 2. } else { 1. }).abs() < 0.05);
        }
        for direction in [-1.,1.] {
            stop(id,json!({"tire_setup":{"front":-2,"rear":-1,"compound":"rain"}}),direction,144.);
        }
    }
}

#[test]
fn tire_setup_is_bounded_and_default_is_neutral() {
    let base = config_for_vehicle("brz").unwrap();
    for bad in [json!({"front":1}),json!({"rear":-3}),json!({"front":-0.5}),
                json!({"compound":"slick"}),json!({"grip":2})] {
        assert!(practice_ride("brz",base,&json!({"tire_setup":bad})).is_err());
    }
    let request = json!({"tire_setup":{"compound":"track","rear":-1}});
    assert!(practice_ride("ae86",config_for_vehicle("ae86").unwrap(),&request).is_err());
    let tuned = practice_ride("brz",base,&request).unwrap();
    let reset = practice_ride("brz",tuned,&json!({})).unwrap();
    assert_eq!(reset.tire_setup,base.tire_setup);
    assert_eq!(reset.tire_setup.grip(false,1.,1.5),(1.,1.));
}

// Each row is one 120 Hz solve, FL/FR/RL/RR. Preserve the contact mask
// independently of load, including tires touching the ground at zero load.
#[derive(Default)]
struct BajaTrace(Vec<[i32; 11]>);

impl BajaTrace {
    fn step(&mut self, w: &mut PhysicsWorld, h: RigidBodyHandle, dt: f32, sag: f32, travel: f32) {
        assert!((dt - 1.0 / 120.0).abs() < 1e-7);
        let frame = crate::vehicle_forces::force_probe::sample(h, || { w.step(dt); });
        let mut row = [0; 11];
        for i in 0..4 {
            let compression = frame.compression[i].unwrap_or(0.0);
            let load = frame.loads[i];
            assert!((0.0..=travel).contains(&compression));
            assert!(load.is_finite() && load >= 0.0);
            if frame.compression[i].is_some() {
                row[0] |= 1 << i;
            } else {
                assert_eq!(load, 0.0, "unsupported wheel received normal force");
            }
            row[1 + i] = ((compression - sag) * 1e6).round() as i32;
            row[5 + i] = (load * (100.0 / 4.44822)).round() as i32;
        }
        for (i, angle) in frame.steer.iter().enumerate() {
            assert!(angle.is_finite());
            row[9 + i] = (angle * 1e6).round() as i32;
        }
        self.0.push(row);
    }

    fn report(&self, case: &str) {
        assert!(self.0.iter().any(|r| r[0] == 15 && r[5..9].iter().all(|&f| f > 0)));
        println!("Baja120 {case} count={} mask travel_um[4] load_centi_lbf[4] steer_urad[2]", self.0.len());
        for (i, rows) in self.0.chunks(12).enumerate() {
            println!("Baja120 {case} {} {rows:?}", i * 12);
        }
    }
}

// Compare the registered Baja against its previous pickup response on a
// single support slab. No map, imported model or saved setup is required.
#[test]
fn bottomed_road_fleet_tacoma_baja_lands_with_stroke_in_reserve() {
    let id = "review-tacoma-baja";
    let registered = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    assert!(registered.pickup.unwrap().landing_damper);
    assert_eq!(registered.suspension_max_length, 0.205);
    assert_eq!(registered.suspension_sag, 0.110);
    assert!((registered.nominal_chassis_y(0.) - 1.2383).abs() < 1e-5);
    for other in [crate::vehicle_setup::SIERRA,
        crate::vehicle_setup::staging_fleet_config("review-tacoma-trd-pro-2024").unwrap()] {
        assert!(!other.pickup.unwrap().landing_damper);
    }
    let shape = crate::road_hulls::shape(&registered);
    let ground = 30.;
    let rest = registered.nominal_chassis_y(ground);
    let mut failed = Vec::new();
    for (label, mph, height, pitch, roll, steer) in [
        ("level", 0., 0.45, 0., 0., 0.),
        ("running", 45., 0.75, 0., 0., 0.),
        ("nose", 35., 0.60, 5., 0., 0.),
        ("tail", 35., 0.60, -5., 0., 0.),
        ("left", 30., 0.55, 0., 6., 0.),
        ("right", 30., 0.55, 0., -6., 0.),
        ("turn-l", 30., 0.50, 3., 4., 0.25),
        ("turn-r", 30., 0.50, 3., -4., -0.25),
    ] {
        // Replay the historical six at 60 Hz, then sample every 120 Hz
        // step as well so an intervening hard stop cannot disappear.
        for (valve, rate) in [(false, 1), (true, 1), (true, 2)] {
            if !valve && steer != 0. { continue; }
            let mut c = registered;
            c.pickup.as_mut().unwrap().landing_damper = valve;
            let mut w = PhysicsWorld::new();
            w.colliders.insert(ColliderBuilder::cuboid(60., 0.25, 180.)
                .translation(vector![0., ground - 0.25, 0.])
                .user_data(crate::weather::pavement::PAVEMENT_TAG)
                .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2)).build());
            let h = w.spawn_vehicle_at_site("p".into(), id, "red", c, None,
                Some([0., ground, 0., 0.])).unwrap();
            let pose = Isometry::translation(0., rest + height, 0.) *
                Rotation::from_euler_angles(f32::to_radians(pitch), 0., f32::to_radians(roll));
            w.bodies[h].set_position(pose, true);
            w.bodies[h].set_linvel(Vector::z() * (mph / MPH), true);
            w.bodies[h].set_angvel(Vector::zeros(), true);
            let mut gap = f32::INFINITY;
            let mut first = None;
            let mut last_loss = 0;
            let mut peak = 0_f32;
            let mut load = 0_f32;
            let mut accel = 0_f32;
            let mut up = 1_f32;
            let dt = DT / rate as f32;
            let mut trace = BajaTrace::default();
            for tick in 0..240 * rate {
                w.vehicles.get_mut("p").unwrap().steer = if tick < 36 * rate { steer } else { 0. };
                let vy = w.bodies[h].linvel().y;
                if valve && rate == 2 {
                    trace.step(&mut w, h, dt, c.suspension_sag, c.suspension_max_length);
                } else {
                    w.step(dt);
                }
                check_hubs(id, &w, h);
                let body = &w.bodies[h];
                let wheels = &w.wheels[&h];
                let contacts = wheels.iter().filter(|wheel| wheel.grounded).count();
                if contacts > 0 { first.get_or_insert(tick); }
                if contacts < 4 { last_loss = tick; }
                up = up.min((body.rotation() * Vector::y()).y);
                let [x, y, z] = c.chassis_com_offset;
                let hull = body.position() * Isometry::translation(x, y, z);
                gap = gap.min(shape.compute_aabb(&hull).mins.y - ground);
                accel = accel.max((body.linvel().y - vy) / (dt * 9.81));
                for wheel in wheels {
                    assert!((0.0..=c.suspension_max_length).contains(&wheel.compression));
                    assert!(wheel.normal_force.is_finite() && wheel.normal_force >= 0.);
                    peak = peak.max(wheel.compression);
                    load = load.max(wheel.normal_force);
                }
                assert!(body.linvel().iter().chain(body.angvel().iter()).all(|v| v.is_finite()));
            }
            let body = &w.bodies[h];
            if valve && rate == 2 {
                assert_eq!(trace.0.len(), 480);
                trace.report(label);
            }
            let reserve = c.suspension_max_length - peak;
            println!("BAJA {label} {mph} MPH valve={valve} hz={} first={first:?} last_loss={last_loss} gap_mm={:.2} reserve_mm={:.2} wheel_lb={:.0} up_g={accel:.2} upright={up:.4}",
                rate * 60, gap * 1000., reserve * 1000., load / 4.44822);
            if !valve {
                assert!(reserve < 0.001, "{label}: control no longer reproduces bottoming");
                continue;
            }
            assert!(first.is_some_and(|n| (2 * rate..=90 * rate).contains(&n)), "{label}: touchdown");
            assert!(last_loss < 180 * rate && up > 0.94, "{label}: unstable");
            assert!(body.translation().y + c.chassis_floor_y() - ground > 0.15);
            assert!((body.translation().y - rest).abs() < 0.035 && body.linvel().y.abs() < 0.1, "{label}: settle");
            if mph > 0. { assert!(body.translation().z > 15., "{label}: stalled"); }
            if gap < 0.05 || reserve < 0.005 || peak <= c.suspension_sag
                || load > 8500. * 4.44822 || accel > 5.5 {
                failed.push((label, rate, gap, reserve, load, accel));
            }
        }
    }
    assert!(failed.is_empty(), "Baja landing failures {failed:?}");
}

// Fixed, non-playable suspension bench. Only set speed once, so a loss of
// momentum, missed pad or unsettled axle cannot pass by teleporting the truck.
#[test]
fn bottomed_road_fleet_baja_repeated_crests_and_crossed_axles() {
    const N: usize = 5;
    const FLOOR: f32 = 30.;
    const FIRST: f32 = 6.;
    let id = "review-tacoma-baja";
    let c = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    let shape = crate::road_hulls::shape(&c);
    let dt = DT / 2.;
    let rest = c.nominal_chassis_y(FLOOR);
    let [x, y, z] = c.chassis_com_offset;
    let offset = Isometry::translation(x, y, z);

    // Opposite pads one wheelbase apart twist the two axles simultaneously.
    // The wide rows separate front and rear impacts by half a cycle.
    for (mph, lead) in [(14., -1_f32), (14., 1.), (30., 0.), (45., 0.)] {
        let crossed = lead != 0.;
        let pitch = c.wheelbase() * if crossed { 1. } else { 2. };
        let rise = if crossed { 0.052 } else { 0.066 };
        let side = |i: usize| if i % 2 == 0 { lead } else { -lead };
        let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
        let mut w = PhysicsWorld::new();
        w.colliders.insert(ColliderBuilder::cuboid(16., 0.25, 160.)
            .translation(vector![0., FLOOR - 0.25, 0.])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(groups).build());
        for i in 0..N {
            let mut vertices = Vec::new();
            let width = if crossed { 0.85 } else { 3. };
            for x in [-width, width] {
                for s in [-1., 1.] {
                    vertices.push(point![x, 0., s * 1.35]);
                    vertices.push(point![x, rise, s * 0.50]);
                }
            }
            w.colliders.insert(ColliderBuilder::convex_hull(&vertices).unwrap()
                .translation(vector![side(i) * 1.13, FLOOR, FIRST + pitch * i as f32])
                .user_data(crate::weather::pavement::PAVEMENT_TAG)
                .collision_groups(groups).build());
        }
        let h = w.spawn_vehicle_at_site("p".into(), id, "red", c, None,
            Some([0., FLOOR, 0., 0.])).unwrap();
        w.bodies[h].set_position(Isometry::translation(0., rest, 0.), true);
        for _ in 0..120 { w.step(dt); }
        w.simulation_time_s = 12.;
        w.bodies[h].set_linvel(Vector::z() * (mph / MPH), true);

        let mut touched = [0_u8; N];
        let mut split = [0_f32; 2];
        let (mut gap, mut reserve) = (f32::INFINITY, f32::INFINITY);
        let (mut peak, mut accel) = (0_f32, 0_f32);
        let (mut light, mut longest, mut settled) = (0, 0, 0);
        // Report geometric contact separately from the normal load. On
        // rebound a wheel can touch pavement while its damper unloads it.
        let mut off_surface = [0_u32; 4];
        let mut light_contact = [0_u32; 4];
        let finish = FIRST + pitch * (N - 1) as f32 + 1.35 - c.rear_axle_z;
        let mut trace = BajaTrace::default();
        for _ in 0..840 {
            let vy = w.bodies[h].linvel().y;
            trace.step(&mut w, h, dt, c.suspension_sag, c.suspension_max_length);
            check_hubs(id, &w, h);
            let body = &w.bodies[h];
            let wheels = &w.wheels[&h];
            assert!(body.linvel().iter().chain(body.angvel().iter()).all(|v| v.is_finite()));
            // Conservative even on the approaches. Every pad lies below this plane.
            gap = gap.min(shape.compute_aabb(&(body.position() * offset)).mins.y - FLOOR - rise);
            accel = accel.max((body.linvel().y - vy) / (dt * 9.81));
            for (j, wheel) in wheels.iter().enumerate() {
                assert!((0.0..=c.suspension_max_length).contains(&wheel.compression));
                assert!(wheel.normal_force.is_finite() && wheel.normal_force >= 0.);
                peak = peak.max(wheel.normal_force);
                reserve = reserve.min(c.suspension_max_length - wheel.compression);
                if !wheel.grounded {
                    off_surface[j] += 1;
                } else if wheel.normal_force <= 100. {
                    light_contact[j] += 1;
                }
                let [wx, wy, wz] = wheel.world_center;
                for (i, mask) in touched.iter_mut().enumerate() {
                    if (wz - FIRST - pitch * i as f32).abs() < 0.40
                        && (!crossed || (wx - side(i) * 1.13).abs() < 0.85)
                        && (wy - wheel.radius - FLOOR - rise).abs() < 0.005
                        && wheel.grounded && wheel.normal_force > 100. {
                        *mask |= 1 << j;
                    }
                }
            }
            let loaded = wheels.iter().all(|q| q.grounded && q.normal_force > 100.);
            light = if loaded { 0 } else { light + 1 };
            longest = longest.max(light);
            if loaded && crossed {
                let front = wheels[0].compression - wheels[1].compression;
                let rear = wheels[2].compression - wheels[3].compression;
                split[0] = split[0].max(front.min(-rear));
                split[1] = split[1].max(rear.min(-front));
                // A shared rear orientation must point along the actual line of hubs.
                let [x, y, z, q] = wheels[2].world_rotation;
                assert_eq!(wheels[2].world_rotation, wheels[3].world_rotation);
                let axis = vector![1. - 2. * (y*y + z*z), 2. * (x*y + q*z), 2. * (x*z - q*y)];
                let hubs = Point::from(wheels[3].world_center) - Point::from(wheels[2].world_center);
                assert!((axis - hubs.normalize()).norm() < 0.001);
            }
            settled = if body.translation().z > finish && loaded
                && (body.translation().y - rest).abs() < 0.025 && body.linvel().y.abs() < 0.1 {
                settled + 1
            } else { 0 };
            if settled >= 60 { break; }
        }
        trace.report(&format!("rolling-{mph}-{lead}"));
        println!("BAJA rolling {mph} MPH lead={lead} masks={touched:?} split_mm={:?} gap_mm={:.2} reserve_mm={:.2} wheel_lb={:.0} up_g={accel:.2} longest_light_ticks={longest} off_ticks={off_surface:?} low_load_ticks={light_contact:?} settled={settled}",
            split.map(|d| d * 1000.), gap * 1000., reserve * 1000., peak / 4.44822);
        for (i, mask) in touched.iter().enumerate() {
            let expected = if !crossed { 15 } else if side(i) < 0. { 5 } else { 10 };
            assert_eq!(*mask, expected, "{mph} MPH lead={lead} pad {i}");
        }
        assert!(!crossed || split.iter().all(|d| *d >= 0.020), "{split:?}");
        assert!(gap >= 0.05 && reserve >= 0.005 && peak <= 8500. * 4.44822 && accel <= 5.5);
        assert_eq!(off_surface, [0; 4], "{mph} MPH lead={lead} lost tire contact");
        assert!(!crossed || longest == 0, "unloaded tire under articulation");
        assert!(longest <= 24 && settled >= 60, "support loss or incomplete run");
    }
}
