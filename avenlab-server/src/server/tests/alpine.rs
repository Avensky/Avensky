//! Opt-in tests of the running BRZ on the World Builder export.
use super::parking::alpine_fixture;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use rapier3d::prelude::*;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

fn alpine_car(reverse: bool) -> (PhysicsWorld, RigidBodyHandle, serde_json::Value, f32) {
    let mut fixture = alpine_fixture(reverse);
    let mut w =
        PhysicsWorld::from_editor_document(serde_json::from_value(fixture["map"].take()).unwrap())
            .unwrap();
    w.set_combat_allowed(false);
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
        .unwrap();
    let end = fixture["exit"].as_f64().unwrap() as f32;
    (w, h, fixture["routes"][0].take(), end)
}

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn paced_lap_keeps_brz_on_the_exported_driving_line() {
    drive_lap(false);
}

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn paced_reverse_lap_drives_the_opposite_switchback_lanes() {
    drive_lap(true);
}

fn drive_lap(reverse: bool) {
    let (mut w, h, points, end) = alpine_car(reverse);
    if reverse {
        // Start on the opposite side of the bridge, facing the pit junction.
        let height = w.vehicles["driver"].config.spawn_height(0.);
        w.bodies[h].set_position(
            Isometry::new(
                vector![2.5, height, -191.],
                Vector::y() * std::f32::consts::PI,
            ),
            true,
        );
    }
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
        if p.z >= end {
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
    if reverse {
        assert!(peak > 30. && crest > 40.);
    } else {
        assert!(peak > 36. && entrance.unwrap() > 35. && exit.unwrap() > 14.);
    }
    assert!(worst < 1.2, "maximum lane error {worst:.2} m");
    assert_eq!(lost, 0, "wheel lift on the paced circuit");
    assert!(w.asset_health.is_empty(), "{:?}", w.asset_health);
}

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn ridge_impact_opens_only_the_struck_panel() {
    let (mut w, h, _, _) = alpine_car(false);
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

#[test]
#[ignore = "cross-stack fixture requires Node 24 and installed frontend dependencies"]
fn full_throttle_portals_keep_brz_on_the_road() {
    let (mut w, h, _, end) = alpine_car(false);
    for _ in 0..60 {
        w.step(SIMULATION_DT);
    }
    let mut entry = None;
    let mut exit = None;
    let mut lost = 0;
    for _ in 0..1800 {
        let v = w.vehicles.get_mut("driver").unwrap();
        v.powertrain.engine_requested = true;
        v.throttle = 1.;
        w.step(SIMULATION_DT);
        let b = &w.bodies[h];
        let z = b.translation().z;
        let grounded = w.wheels[&h].iter().filter(|wheel| wheel.grounded).count();
        if grounded != 4 {
            lost += 1;
            if lost <= 5 {
                eprintln!("At z={z:.2}, {grounded} tires grounded");
            }
        }
        if z >= 25. {
            entry.get_or_insert(b.linvel().norm());
        }
        if z >= end {
            exit.get_or_insert(b.linvel().norm());
        }
        if z >= end + 10. {
            break;
        }
    }
    let speed = entry.unwrap();
    eprintln!("Full throttle entrance {speed:.2} m/s, exit {exit:?}, lost contact {lost} ticks");
    assert!((end - 490.).abs() < 0.01);
    assert!(speed > 36. && exit.unwrap() > 45. && w.bodies[h].translation().z >= end + 10.);
    assert_eq!(
        lost, 0,
        "wheel lift through the portals or first 10 m of the bend"
    );
}
