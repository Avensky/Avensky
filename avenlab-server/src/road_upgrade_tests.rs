//! Repeatable straight and mirrored steering tests with the real ride installer.
use crate::physics::{PhysicsWorld, SIMULATION_DT as DT};
use crate::vehicle_setup::config_for_vehicle;
use crate::vehicle_tuning::practice_ride;
use rapier3d::prelude::*;
use serde_json::{Value, json};

const MPH: f32 = 2.2369363;

fn track(id: &str, stages: Value) -> (PhysicsWorld, RigidBodyHandle) {
    track_with_ride(id, json!({"stages": stages}))
}

fn audit_chassis(id: &str) -> crate::vehicle_state::VehicleConfig {
    if id == "stage-supra-1998" {
        crate::vehicle_setup::staging_fleet_config(id).unwrap()
    } else {
        config_for_vehicle(id).unwrap()
    }
}

fn track_with_ride(id: &str, ride: Value) -> (PhysicsWorld, RigidBodyHandle) {
    let mut w = PhysicsWorld::new();
    w.select_map("road_precision").unwrap();
    let base = audit_chassis(id);
    let c = practice_ride(id, base, &ride).unwrap();
    let h = w.spawn_vehicle_with_config("p".into(), id, "red", base).unwrap();
    // One uninterrupted flat surface above the map with no drafting partner.
    w.colliders.insert(ColliderBuilder::cuboid(300., 0.5, 10500.)
        .translation(vector![0., 24.5, 0.])
        // Match world ground so a fuel-disabled vehicle still contacts the track.
        .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2)).build());
    w.step(DT);
    w.bodies[h].set_position(Isometry::translation(0., base.nominal_chassis_y(25.), 0.), true);
    w.bodies[h].set_linvel(Vector::zeros(), true);
    w.bodies[h].set_angvel(Vector::zeros(), true);
    w.configure_vehicle_for_player("p", c).unwrap();
    let car = w.vehicles.get_mut("p").unwrap();
    car.powertrain.engine_requested = true;
    car.cockpit.enabled = true;
    for _ in 0..120 { w.step(DT); }
    (w,h)
}

fn bend(id: &str, stages: &Value, side: f32) -> (f32, f32) {
    let (mut w,h) = track(id, stages.clone());
    w.vehicles.get_mut("p").unwrap().throttle = 1.;
    for _ in 0..600 {
        if w.bodies[h].linvel().z * MPH >= 45. { break; }
        w.step(DT);
    }
    let entry = w.bodies[h].linvel().z * MPH;
    assert!((45.0..45.5).contains(&entry));
    let mut lateral = 0_f32;
    let mut slip = 0_f32;
    let mut unloaded = 0;
    let mut turn = 0.;
    let mut exit = 0.;
    for i in 0..240 {
        let car = w.vehicles.get_mut("p").unwrap();
        car.throttle = 0.15;
        // Ramp up for half a second, hold, unwind, then track straight.
        let ramp = (i as f32 / 30.).min((150. - i as f32) / 30.).clamp(0.,1.);
        car.steer = side * 0.45 * ramp;
        let before = *w.bodies[h].linvel();
        w.step(DT);
        let body = &w.bodies[h];
        let forward = body.rotation() * Vector::z();
        let right = body.rotation() * Vector::x();
        let velocity = body.linvel();
        let angle = velocity.dot(&right).atan2(velocity.dot(&forward)).to_degrees().abs();
        slip = slip.max(angle);
        lateral = lateral.max((velocity - before).dot(&right).abs() / (DT * 9.81));
        if i == 149 {
            turn = forward.x.atan2(forward.z).to_degrees();
            exit = velocity.norm() * MPH;
        }
        if w.wheels[&h].iter().any(|wheel| !wheel.grounded) { unloaded += 1; }
        assert!((body.rotation() * Vector::y()).y > 0.9);
    }
    let yaw = w.bodies[h].angvel().y.abs();
    println!("BEND {id} {stages} {side} entry={entry:.2} turn={turn:.2} exit={exit:.2} peak_g={lateral:.3} slip={slip:.2} unloaded={unloaded} yaw={yaw:.3}");
    assert_eq!(unloaded, 0, "{id} {stages} wheel lost contact");
    assert!(slip < 3. && yaw < 0.05, "{id} {stages} slip={slip} residual yaw={yaw}");
    assert!((0.65..1.2).contains(&lateral));
    (turn, exit)
}

#[test]
fn mirrored_bends() {
    for id in ["brz", "camaro"] {
        let mut stock_turn = 0.;
        for stages in [json!({}),json!({"tires":3}),json!({"suspension":3}),
                       json!({"tires":1,"brakes":1,"turbo":1,"intercooler":2})] {
            let (left,a) = bend(id,&stages,1.);
            let (right,b) = bend(id,&stages,-1.);
            assert!(left < -40. && right > 40. && (left+right).abs()<2.);
            if stages == json!({}) { stock_turn = right; }
            if stages["tires"] == 3 { assert!(right > stock_turn * 1.1); }
            assert!(a>35. && (a-b).abs()<1.);
        }
    }
}

#[test]
fn ninety_second_heat_soak() {
    for id in ["brz","camaro"] {
        for stages in [json!({}), json!({"turbo":1}), json!({"turbo":3}),
                       json!({"turbo":3,"intercooler":3}),
                       json!({"turbo":1,"tires":1,"gearing":1,"brakes":1,"aero":1,"intercooler":3})] {
            let (mut w,h) = track(id, stages.clone());
            let car = w.vehicles.get_mut("p").unwrap();
            if stages.get("aero").is_some() {
                let wing = crate::alpha::appearance::HeroAppearance {
                    spoiler: "track".into(), ..Default::default()
                };
                car.config.max_speed = wing.wing_speed(id,config_for_vehicle(id).unwrap().max_speed,car.config.max_speed);
            }
            let cap = car.config.max_speed * MPH;
            car.throttle = 1.;
            let mut recovery = 0;
            let mut peak = 0_f32;
            let mut temp = 0_f32;
            let mut finish = 0.;
            for tick in 0..5400 {
                w.step(DT);
                let car = &w.vehicles["p"];
                let mph = w.bodies[h].linvel().z * MPH;
                if car.powertrain.thermal_recovery { recovery += 1; }
                temp = temp.max(car.powertrain.temperature_c);
                peak = peak.max(mph);
                if tick >= 5100 { finish += mph / 300.; }
            }
            println!("SOAK {id} {stages} peak={peak:.2} finish={finish:.2} cap={cap:.2} temp={temp:.2} recovery_ticks={recovery}");
            assert!(peak > 0.9*cap && peak < cap + 1.);
            assert_eq!(recovery, 0, "{id} {stages}");
            assert!(finish > 0.95 * cap);
            assert!(temp < 109.0, "{id} {stages} lacks thermal margin");
        }
    }
}

#[test]
fn turbo_heat_tracks_delivered_power_and_resets() {
    for id in ["brz","camaro","charger70","ae86"] {
        let base = config_for_vehicle(id).unwrap();
        let build = |n| practice_ride(id,base,&json!({"stages":{"turbo":n}})).unwrap();
        let stock = build(0);
        for stage in 1..=3 {
            let car = build(stage);
            let heat = car.resources.heat_rate_multiplier;
            let original = stock.resources.heat_rate_multiplier;
            assert_eq!(car.max_speed,stock.max_speed);
            assert_eq!(car.resources.overheat_c,stock.resources.overheat_c);
            assert!(car.engine_force * heat > stock.engine_force * original);
            if matches!(id,"brz"|"camaro") {
                assert!(heat < original);
            } else {
                assert_eq!(heat,original);
                assert_eq!(stock.resources.cooling_multiplier,1.);
            }
        }
        assert_eq!(build(0).resources.heat_rate_multiplier,base.resources.heat_rate_multiplier);
    }
}

#[test]
fn running_out_of_fuel_preserves_ground_contact() {
    let (mut w,h) = track("brz",json!({"turbo":3,"intercooler":3}));
    w.bodies[h].set_linvel(Vector::z() * (60. / MPH), true);
    w.vehicles.get_mut("p").unwrap().powertrain.fuel_liters = 0.;
    for _ in 0..120 {
        w.step(DT);
        assert!((25.0..27.0).contains(&w.bodies[h].translation().y));
    }
    assert!(w.is_defeated("p"));
}

#[path = "road_handling_audit.rs"]
mod handling_audit;
