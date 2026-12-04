//! Opt-in tests of the running BRZ on the World Builder export.
use super::parking::alpine_fixture;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use rapier3d::prelude::*;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

fn alpine_car() -> (PhysicsWorld, RigidBodyHandle, serde_json::Value) {
    let mut fixture = alpine_fixture();
    let mut w =
        PhysicsWorld::from_editor_document(serde_json::from_value(fixture["map"].take()).unwrap())
            .unwrap();
    w.set_combat_allowed(false);
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
        .unwrap();
    (w, h, fixture["routes"][0].take())
}

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn paced_lap_keeps_brz_on_the_exported_driving_line() {
    let (mut w, h, points) = alpine_car();
    let mut pilot = Command::new("node")
        .current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../frontend"))
        .arg("tests/fixtures/alpine-driver.mjs")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut input = pilot.stdin.take().unwrap();
    let mut replies = BufReader::new(pilot.stdout.take().unwrap()).lines();
    writeln!(input, "{points}").unwrap();
    for _ in 0..60 {
        w.step(SIMULATION_DT);
    }
    let mut peak = 0_f32;
    let mut worst = 0_f32;
    let mut lost = 0;
    let mut previous_loss = None;
    let mut unsupported = false;
    let mut finish_tick = None;
    let mut entrance = None;
    let mut exit = None;
    let mut crest = 0_f32;
    for i in 0..9000 {
        let b = &w.bodies[h];
        let p = b.translation();
        let forward = b.rotation() * Vector::z();
        let yaw = forward.x.atan2(forward.z);
        let speed = b.linvel().norm();
        writeln!(input, "[{},{},{yaw},{speed}]", p.x, p.z).unwrap();
        let (steer, throttle, brake, metres, error, finished): (f32, f32, f32, f32, f32, bool) =
            serde_json::from_str(&replies.next().unwrap().unwrap()).unwrap();
        peak = peak.max(speed);
        if metres > 0. {
            worst = worst.max(error);
        }
        let grounded = w.wheels[&h].iter().filter(|wheel| wheel.grounded).count();
        if grounded != 4 {
            // Demand four contacts across the viaduct and both portals.
            // On the winding ridge, distinguish a single
            // tire unloading for one sample from loss of axle support.
            unsupported |= metres < 490. || grounded < 3 || previous_loss == Some(i - 1);
            previous_loss = Some(i);
            lost += 1;
            if lost <= 5 {
                eprintln!(
                    "Tick {i}, {metres:.1} m at {p:?}, {speed:.2} m/s, {grounded} tires grounded"
                );
            }
        }
        crest = crest.max(p.y);
        if p.z >= 25. {
            entrance.get_or_insert(speed);
        }
        if p.z >= 280. {
            exit.get_or_insert(speed);
        }
        if finished || error > 5. && metres > 0. {
            finish_tick = finished.then_some(i);
            eprintln!(
                "BRZ after {i} ticks, {metres:.1} m, peak {peak:.2} m/s, entry {entrance:?}, exit {exit:?}, maximum lane error {worst:.2} m, lost contact {lost} ticks"
            );
            break;
        }
        let v = w.vehicles.get_mut("driver").unwrap();
        v.powertrain.engine_requested = true;
        v.throttle = throttle;
        v.brake = brake;
        // The bicycle model uses positive yaw toward +X. Server steering
        // is positive toward -X and normalized to this car's steering lock.
        v.steer = (-steer * 0.68 / v.config.max_steer_angle).clamp(-1., 1.);
        w.step(SIMULATION_DT);
    }
    drop(input);
    assert!(pilot.wait().unwrap().success());
    assert!(
        finish_tick.is_some() && crest > 30.,
        "driver did not finish the ridge lap"
    );
    assert!(peak > 28. && entrance.unwrap() > 20. && exit.unwrap() > 14.);
    assert!(worst < 1.2, "maximum lane error {worst:.2} m");
    assert!(!unsupported, "portal, axle or sustained tire contact loss");
    assert!(
        lost * 1000 < finish_tick.unwrap(),
        "frequent wheel unloading on the ridge"
    );
    assert!(w.asset_health.is_empty(), "{:?}", w.asset_health);
}

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn ridge_impact_opens_only_the_struck_panel() {
    let (mut w, h, _) = alpine_car();
    // Match the installation indices without changing the compact source.
    let mut layout = w
        .active_map_definition()
        .unwrap()
        .authored_layout
        .clone()
        .unwrap();
    crate::world::rails::expand(&mut layout);
    let index = |id: &str| layout.objects.iter().position(|o| o.id == id).unwrap();
    let panels = [0, 1, 2].map(|i| index(&format!("@ridge-rail-out-12:{i}")));
    let panel = &layout.objects[panels[1]];
    let road = &layout.objects[index("alpine-road-12")];
    let aim = Vector::from(panel.position);
    let mut dir = aim - Vector::from(road.position);
    dir.y = 0.;
    dir.normalize_mut();
    let height = w.vehicles["driver"].config.spawn_height(0.);
    let start = aim - dir * 4.5 + Vector::y() * height;
    let yaw = dir.x.atan2(dir.z);
    w.bodies[h].set_position(Isometry::new(start, Vector::y() * yaw), true);
    for _ in 0..60 {
        w.step(SIMULATION_DT);
    }
    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
    w.bodies[h].set_linvel(dir * 10., true);
    for _ in 0..30 {
        w.step(SIMULATION_DT);
    }

    assert_eq!(w.asset_health.get("@ridge-rail-out-12:1"), Some(&0.));
    assert_eq!(w.asset_health.len(), 1);
    for i in panels {
        let body = w
            .bodies
            .iter()
            .find(|(_, b)| b.user_data == (i + 1) as u128)
            .unwrap()
            .1;
        assert!(!body.colliders().is_empty());
        for c in body.colliders() {
            assert_eq!(w.colliders[*c].is_enabled(), i != panels[1]);
        }
    }
}

// Report the unrestricted approach separately. A smoother future portal
// should pass too, so the test never requires the BRZ to go airborne.
#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn full_throttle_portal_reference() {
    let (mut w, h, _) = alpine_car();
    for _ in 0..60 {
        w.step(SIMULATION_DT);
    }
    let mut entry = None;
    let mut airborne = 0;
    for _ in 0..1200 {
        let v = w.vehicles.get_mut("driver").unwrap();
        v.powertrain.engine_requested = true;
        v.throttle = 1.;
        w.step(SIMULATION_DT);
        let b = &w.bodies[h];
        if b.translation().z >= 25. {
            entry.get_or_insert(b.linvel().norm());
            airborne += usize::from(w.wheels[&h].iter().all(|wheel| !wheel.grounded));
        }
        if b.translation().z >= 130. {
            break;
        }
    }
    let speed = entry.unwrap();
    eprintln!(
        "Full throttle entrance {speed:.2} m/s, airborne {airborne} ticks through the descent"
    );
    assert!(speed > 32. && w.bodies[h].translation().z >= 130.);
    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
}
