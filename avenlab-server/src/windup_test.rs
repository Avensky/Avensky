use super::*;
use crate::physics::{SIMULATION_DT, vehicle_collision_groups};
use crate::trail_drive::{Lock, Range, TrailDrive};

const SPEED: f32 = 3.5;
const ENTRY: f32 = -5.;
const EXIT: f32 = -10.;

fn course(id: &str, range: Range, mixed: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let mut w = PhysicsWorld::new();
    w.select_map("road_precision").unwrap();
    let h = w
        .spawn_vehicle_for_player("driver".into(), [0.; 3], id, "red")
        .unwrap();
    let mut pad = |lo: f32, hi: f32, ground: Surface| {
        w.colliders.insert(
            ColliderBuilder::cuboid((hi - lo) / 2., 0.5, 40.)
                .translation(vector![(lo + hi) / 2., 24.5, 0.])
                .collision_groups(vehicle_collision_groups(false))
                .user_data(ground as u128)
                .build(),
        );
    };
    if mixed {
        pad(-40., EXIT, Surface::Firm);
        pad(EXIT, ENTRY, Surface::Dirt);
        pad(ENTRY, 40., Surface::Firm);
    } else {
        pad(-40., 40., Surface::Firm);
    }
    let y = w.vehicles["driver"].config.nominal_chassis_y(25.);
    w.relocate_vehicle("driver", Isometry::translation(0., y, 0.));
    let driver = w.vehicles.get_mut("driver").unwrap();
    driver.powertrain.engine_requested = true;
    driver.brake = 1.;
    for _ in 0..75 {
        w.step(SIMULATION_DT);
    }
    w.trail_drive(
        "driver",
        Some(TrailDrive {
            range,
            lock: Lock::Off,
        }),
    )
    .unwrap();
    w.vehicles.get_mut("driver").unwrap().brake = 0.;
    // Set matched entry speeds once. The driver only uses throttle and
    // steering from here, including while crossing either surface boundary.
    w.bodies[h].set_linvel(Vector::z() * SPEED, true);
    (w, h)
}

fn steer(w: &mut PhysicsWorld, h: RigidBodyHandle, input: f32) {
    let speed = w.bodies[h].linvel().norm();
    let driver = w.vehicles.get_mut("driver").unwrap();
    driver.steer = input;
    // Below the Sierra's automatic 4WD launch threshold in every mode.
    driver.throttle = ((SPEED - speed) * 1.5).clamp(0., 0.55);
    w.step(SIMULATION_DT);
    assert!((0.0..=1.0).contains(&w.vehicles["driver"].windup.level()));
    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
}

#[test]
fn paved_windup_widens_both_turns_only_in_manual_four_wheel_drive() {
    for id in ["sierra", "fortuner", "landcruiser"] {
        let turns = [1., -1.].map(|direction| {
            [Range::Auto, Range::Rear, Range::High, Range::Low].map(|range| {
                let (mut w, h) = course(id, range, false);
                let mut distance = 0.;
                let mut heading = 0.;
                let mut peak = 0_f32;
                let mut warned = false;
                for tick in 0..180 {
                    let start = *w.bodies[h].translation();
                    let a = w.bodies[h].rotation() * Vector::z();
                    steer(&mut w, h, direction);
                    let driver = &w.vehicles["driver"];
                    peak = peak.max(driver.windup.level());
                    warned |= driver.windup.warning();
                    if tick < 60 { continue; }
                    // Measure signed yaw per metre after turn-in. A slower
                    // truck alone must not count as having a wider turn.
                    let b = w.bodies[h].rotation() * Vector::z();
                    heading -= direction * (a.z * b.x - a.x * b.z).atan2(a.x * b.x + a.z * b.z);
                    let travel = w.bodies[h].translation() - start;
                    distance += travel.x.hypot(travel.z);
                }
                let radius = distance / heading;
                println!("PAVED {id} steer={direction} {range:?} speed={:.2}m/s radius={radius:.2}m peak={peak:.3} warned={warned}", distance / (120. * SIMULATION_DT));
                assert!(distance > 4. && (2.0..15.0).contains(&radius));
                if matches!(range, Range::High | Range::Low) {
                    assert!(peak > 0.1 && warned);
                } else {
                    assert_eq!(peak, 0.);
                    assert!(!warned);
                }
                radius
            })
        });
        for [auto, rear, high, low] in turns {
            assert!((auto - rear).abs() < 0.05);
            for manual in [high, low] {
                assert!(
                    manual > rear * 1.01 && manual < rear * 1.8,
                    "{id} manual 4WD radius {manual} versus 2H {rear}"
                );
            }
        }
        for (left, right) in turns[0].into_iter().zip(turns[1]) {
            assert!((left - right).abs() < left * 0.05, "{id} {left} vs {right}");
        }
    }
}

#[test]
fn windup_releases_across_a_dirt_strip_and_returns_on_pavement() {
    for range in [Range::Rear, Range::Auto, Range::High, Range::Low] {
        let manual = matches!(range, Range::High | Range::Low);
        let (mut w, h) = course("sierra", range, true);
        let mut before = 0_f32;
        let mut loose = 1_f32;
        let mut after = 0_f32;
        let mut split = 0;
        let mut samples = [0; 3];
        let mut warned = [false; 3];
        let mut cleared_on_dirt = false;
        for _ in 0..480 {
            steer(&mut w, h, 0.82);
            let wheels = &w.wheels[&h];
            let windup = &w.vehicles["driver"].windup;
            let level = windup.level();
            let warning = windup.warning();
            if wheels.iter().all(|p| p.world_center[0] > ENTRY) {
                samples[0] += 1;
                before = before.max(level);
                warned[0] |= warning;
            } else if wheels.iter().all(|p| (EXIT..=ENTRY).contains(&p.world_center[0])) {
                samples[1] += 1;
                loose = loose.min(level);
                warned[1] |= warning;
                cleared_on_dirt |= !warning;
            } else if wheels.iter().all(|p| p.world_center[0] < EXIT) {
                samples[2] += 1;
                after = after.max(level);
                warned[2] |= warning;
                if warned[2] || (!manual && samples[2] >= 30) {
                    break;
                }
            } else {
                split += 1;
                if !manual {
                    assert_eq!(level, 0., "{range:?} bound while axles straddled a boundary");
                    assert!(!warning);
                }
            }
        }
        println!("MIXED Sierra {range:?} firm={before:.3} dirt={loose:.3} firm={after:.3} split_ticks={split} surface_ticks={samples:?} warnings={warned:?}");
        assert!(split > 10 && samples.iter().all(|&n| n > 0), "{range:?} did not traverse both boundaries");
        if manual {
            assert!(loose < before * 0.5 && loose < after * 0.5);
            assert!(warned[0] && cleared_on_dirt && warned[2], "{range:?} did not warn, release and warn again");
        } else {
            assert_eq!((before, loose, after), (0., 0., 0.));
            assert_eq!(warned, [false; 3]);
        }
        if range == Range::High {
            w.vehicles.get_mut("driver").unwrap().throttle = 0.;
            w.trail_drive("driver", Some(TrailDrive { range: Range::Rear, lock: Lock::Off })).unwrap();
            assert_eq!(w.vehicles["driver"].windup.level(), 0.);
            assert!(!w.vehicles["driver"].windup.warning());
        }
    }
}

#[test]
fn windup_preserves_shift_guards_and_clears_on_relocation() {
    let (mut w, h) = course("sierra", Range::High, false);
    for _ in 0..120 {
        steer(&mut w, h, 1.);
    }
    assert!(w.vehicles["driver"].windup.warning());
    assert!(
        w.trail_drive(
            "driver",
            Some(TrailDrive {
                range: Range::Low,
                lock: Lock::Both
            })
        )
        .is_err()
    );
    assert!(w.vehicles["driver"].windup.warning());
    let current = *w.bodies[h].position();
    w.relocate_vehicle("driver", current);
    assert_eq!(w.vehicles["driver"].windup.level(), 0.);
    assert!(!w.vehicles["driver"].windup.warning());
    assert_eq!(w.vehicles["driver"].trail.range, Range::High);
}

/// Record trajectories from the same closed-loop driver used by the comparison.
/// Each row contains time, world pose, speed, binding level, warning and tire
/// positions along the axis perpendicular to the dirt strip.
#[test]
#[ignore = "record steering and split-grip replay at 20 Hz"]
fn windup_motion_capture() {
    for (name, range, mixed) in [
        ("auto", Range::Auto, false),
        ("high", Range::High, false),
        ("strip", Range::High, true),
    ] {
        let (mut w, h) = course("sierra", range, mixed);
        for i in 0..=660 {
            if i % 3 == 0 {
                let b = &w.bodies[h];
                let p = b.translation();
                let r = b.rotation();
                let state = &w.vehicles["driver"].windup;
                let tires: Vec<_> = w.wheels[&h]
                    .iter()
                    .map(|wheel| wheel.world_center[0])
                    .collect();
                println!(
                    "TRACE {}",
                    serde_json::json!([
                        name,
                        i,
                        p.x,
                        p.y - 25.,
                        p.z,
                        r.i,
                        r.j,
                        r.k,
                        r.w,
                        b.linvel().norm(),
                        state.level(),
                        state.warning(),
                        tires
                    ])
                );
            }
            steer(&mut w, h, if mixed { 0.82 } else { 1. });
        }
    }
}
