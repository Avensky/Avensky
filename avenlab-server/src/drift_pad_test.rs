//! Stock FR-S / BRZ dry-pad comparison. Only the starting pose and speed are
//! prescribed. All rotation, wheelspin and recovery come from PhysicsWorld.
use super::*;
use crate::physics::{SIMULATION_DT, SIMULATION_HZ, vehicle_collision_groups};

const MPH: f32 = 3600. / 1609.344;
const CORRECT: usize = 44;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Run {
    Normal,
    Passive,
    Catch,
    EarlyLift,
}

#[derive(Clone, Copy, Debug)]
struct Inputs {
    counter: f32,
    throttle: f32,
    tap_ticks: usize,
    release: usize,
    ease_at: usize,
}

const BASE: Inputs = Inputs {
    counter: 0.10, throttle: 0.85, tap_ticks: 4, release: 194, ease_at: 194,
};

#[derive(Default, Debug)]
struct Reading {
    peak_deg: f32,
    before_catch_deg: f32,
    angle_ticks: usize,
    powered_ticks: usize,
    reverse_rack_ticks: usize,
    brake_entries: usize,
    intervention_ticks: usize,
    peak_rear_excess_mph: f32,
    stable_tick: Option<usize>,
    forward_mph: f32,
    progress_m: f32,
    // Signed distance into the bend at radii 10, 25 and 40 m from the start.
    gate_x: [Option<f32>; 3],
    gate_mph: Option<f32>,
    lost_support: bool,
    snapped_back: bool,
    min_hold_mph: Option<f32>,
    hold_ends_at: usize,
    // First downward crossing after a sustained slide, before the separate
    // steering-release and stability gates. Distance follows the chassis path.
    exit: Option<(usize, f32)>,
}

impl Reading {
    fn on_course(&self) -> bool {
        let [Some(entry), Some(apex), Some(exit)] = self.gate_x else { return false; };
        entry.abs() <= 2. && (1.0..=12.0).contains(&apex) && (8.0..=31.0).contains(&exit)
            && exit > apex && !self.lost_support && !self.snapped_back && self.peak_deg < 30.
    }
}

pub(super) fn stock_pad(tcs: bool) -> PhysicsWorld {
    let mut world = PhysicsWorld::new();
    world.select_map("road_precision").unwrap();
    world.simulation_time_s = 0.;
    let h = world.spawn_vehicle_for_player("driver".into(), [0.; 3], "frs", "red").unwrap();
    world.colliders.insert(
        ColliderBuilder::cuboid(150., 0.5, 150.)
            .translation(vector![0., 24.5, 0.])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(vehicle_collision_groups(false))
            .build(),
    );
    world.step(SIMULATION_DT);
    let car = world.vehicles.get_mut("driver").unwrap();
    car.powertrain.engine_requested = true;
    car.cockpit.enabled = true;
    world.bodies[h].set_position(
        Isometry::translation(0., 25. + car.config.nominal_chassis_y(0.), -25.), true,
    );
    for _ in 0..100 {
        world.step(SIMULATION_DT);
    }
    // Ignition resets assist settings. Select after the warmup and check the
    // effective flag on every measured step.
    let car = world.vehicles.get_mut("driver").unwrap();
    car.cockpit.assist = if tcs { 0 } else { 3 };
    car.vehicle_flags.set(VehicleStateFlags::TCS, tcs);
    world.bodies[h].set_linvel(Vector::z() * 19., true);

    world
}

fn planar_motion(world: &PhysicsWorld) -> (f32, f32, f32) {
    let body = &world.bodies[world.vehicles["driver"].body];
    // Resolve velocity on the flat contact plane. Body roll and pitch
    // must not convert vertical motion into longitudinal or lateral slip.
    let nose = body.rotation() * Vector::z();
    let len = nose.x.hypot(nose.z);
    let v = body.linvel();
    let forward = (v.x * nose.x + v.z * nose.z) / len;
    let lateral = (v.x * nose.z - v.z * nose.x) / len;
    let beta = lateral.atan2(forward).to_degrees();
    let yaw = body.angvel().y;
    assert!(beta.is_finite() && yaw.is_finite() && forward.is_finite());
    (forward, beta, yaw)
}

fn replay(run: Run, side: f32, tcs: bool, input: Inputs) -> Reading {
    let mut world = stock_pad(tcs);
    let h = world.vehicles["driver"].body;
    let active = matches!(run, Run::Catch | Run::EarlyLift);
    let lift = if run == Run::EarlyLift { 104 } else { input.release };
    let mut out = Reading::default();
    let (mut angle, mut powered, mut stable) = (0, 0, 0);
    let mut pitching = false;
    let mut streak_min = f32::INFINITY;
    let mut last_z = world.bodies[h].translation().z;
    let start_z = last_z;
    let start_x = world.bodies[h].translation().x;
    let (mut last_x, mut travel) = (start_x, 0.0_f32);
    // Match drift_brake_frs_turn_in through step 44. A constant correction is
    // deliberately open-loop so a bad catch is visible in the measurements.
    for tick in 0..330 {
        let correcting = active && (CORRECT..lift).contains(&tick);
        let car = world.vehicles.get_mut("driver").unwrap();
        car.steer = side * if (10..CORRECT).contains(&tick) { 0.34 }
            else if correcting { -input.counter } else { 0. };
        car.throttle = if correcting && tick < input.ease_at { input.throttle } else { 0.32 };
        car.handbrake = if run != Run::Normal && (15..15 + input.tap_ticks).contains(&tick) { 1. } else { 0. };
        world.step(SIMULATION_DT);

        let car = &world.vehicles["driver"];
        let body = &world.bodies[h];
        assert_eq!(car.vehicle_flags.contains(VehicleStateFlags::TCS), tcs);
        let pos = body.translation();
        assert_eq!(crate::weather::road_wetness(world.simulation_time_s, pos.x, pos.z), 0.);
        let (forward, beta, yaw) = planar_motion(&world);
        let pitch = car.cockpit.drift.pitch > 0.;
        out.brake_entries += (pitch && !pitching) as usize;
        pitching = pitch;
        out.peak_deg = out.peak_deg.max(beta.abs());
        out.forward_mph = forward * MPH;
        out.progress_m = pos.z - start_z;
        let into_bend = (start_x - pos.x) * side;
        let distance = into_bend.hypot(out.progress_m);
        for (k, radius) in [10., 25., 40.].into_iter().enumerate() {
            if distance >= radius && out.gate_x[k].is_none() {
                out.gate_x[k] = Some(into_bend);
                if k == 2 {
                    out.gate_mph = Some(out.forward_mph);
                }
            }
        }
        let advancing = pos.z > last_z;
        travel += (pos.x - last_x).hypot(pos.z - last_z);
        last_x = pos.x;
        last_z = pos.z;
        if tick < CORRECT {
            out.before_catch_deg = beta;
            continue;
        }

        let grounded = world.wheels[&h].iter().all(|w| w.grounded);
        out.lost_support |= !grounded;
        out.snapped_back |= beta * side < -3.;
        let free = car.cockpit.drift.pressure == 0. && car.cockpit.drift.pitch == 0.;
        let reverse_rack = side * car.steer_angle < -0.001;
        let excess = car.powertrain.axle_slip;
        assert!(excess.is_finite());
        out.peak_rear_excess_mph = out.peak_rear_excess_mph.max(excess * MPH);
        out.intervention_ticks += car.cockpit.traction_active as usize;
        out.reverse_rack_ticks += (correcting && reverse_rack) as usize;
        // A zero crossing, an opposite slide or a renewed cable pull breaks
        // the streak. Count duration, not the sum of scattered good ticks.
        let in_band = grounded && free && advancing && forward > 8.
            && (10.0..=20.0).contains(&beta.abs()) && beta * out.before_catch_deg > 0.;
        if angle >= 60 && beta.abs() < 10. && beta * side >= 0. {
            out.exit.get_or_insert((tick + 1, travel));
        }
        angle = if in_band { angle + 1 } else { 0 };
        out.angle_ticks = out.angle_ticks.max(angle);
        // The rotor model does not retain wheel overspeed under TCS. Count
        // only measurable excess (>0.5 mph) in the unassisted power test.
        let driving = correcting && tick < input.ease_at && reverse_rack
            && car.powertrain.drive_throttle > 0. && excess * MPH > 0.5;
        powered = if in_band && driving { powered + 1 } else { 0 };
        streak_min = if powered > 0 { streak_min.min(out.forward_mph) } else { f32::INFINITY };
        if powered > out.powered_ticks {
            out.powered_ticks = powered;
            out.min_hold_mph = Some(streak_min);
            out.hold_ends_at = tick + 1;
        }
        if tick >= lift {
            let settled = free && grounded && forward > 5. && beta.abs() <= 1. && yaw.abs() <= 0.1;
            stable = if settled { stable + 1 } else { 0 };
            if stable == 30 {
                out.stable_tick.get_or_insert(tick + 1);
            }
        }
    }
    assert_eq!(world.vehicles["driver"].cockpit.drift.pressure, 0.);
    assert_eq!(out.brake_entries, (run != Run::Normal) as usize);
    assert!(out.powered_ticks <= out.angle_ticks);
    assert_eq!(out.reverse_rack_ticks > 0, active);
    assert!(out.min_hold_mph.is_none_or(|mph| mph > 8. * MPH));
    if input.tap_ticks <= 5 {
        println!("DRIFT_PAD {run:?} side={side} tcs={tcs} {input:?} {out:?}");
    }
    out
}

#[test]
fn drift_pad_stock_comparison() {
    assert_eq!(SIMULATION_HZ, 60.);
    for tcs in [true, false] {
        for side in [-1., 1.] {
            let normal = replay(Run::Normal, side, tcs, BASE);
            let passive = replay(Run::Passive, side, tcs, BASE);
            let catch = replay(Run::Catch, side, tcs, BASE);
            let early = replay(Run::EarlyLift, side, tcs, BASE);
            assert!(passive.before_catch_deg.abs() > normal.before_catch_deg.abs() + 3.);
            assert!((catch.before_catch_deg - passive.before_catch_deg).abs() < 0.1);
            assert!((early.before_catch_deg - passive.before_catch_deg).abs() < 0.1);
            if tcs {
                assert!(passive.stable_tick.is_some());
                assert_eq!(normal.angle_ticks, 0);
            } else {
                // The original mirrored 85% catch holds the band for 91 ticks.
                assert!(catch.angle_ticks >= 80 && catch.stable_tick.is_some());
                assert!(catch.angle_ticks > passive.angle_ticks);
            }
            // This is a measurement, not a requirement to make stock tires
            // slide. A long coast or a single peak cannot qualify as a hold.
            println!("DRIFT_WINDOW side={side} tcs={tcs} passive={} active={} powered={} target=120",
                passive.angle_ticks, catch.angle_ticks, catch.powered_ticks);
        }
    }
}

#[test]
fn drift_pad_tap_hold_release() {
    for (ticks, turning, expected) in [(0, true, 0), (6, true, 1), (6, false, 0), (36, true, 0)] {
        let mut brake = crate::cockpit::Cockpit::default().drift;
        let mut pulses = 0;
        let mut previous = false;
        for step in 0..120 {
            let demand = if step < ticks { 1. } else { 0. };
            brake.advance(SIMULATION_DT, demand, turning, true);
            let pitch = brake.pitch > 0.;
            if pitch && !previous {
                assert_eq!(step, ticks, "pulse must start on release");
                pulses += 1;
            }
            previous = pitch;
            if ticks == 36 && step == 35 {
                assert!(brake.pressure > 0.99);
            }
            if step >= ticks && expected == 0 {
                assert_eq!(brake.pressure, 0.);
            }
        }
        assert_eq!(pulses, expected);
        assert_eq!(brake.pressure, 0.);
    }
}

// Fixed commands only. Search driver inputs, never tire parameters or body
// state. Keep the shorter result of the two directions and report misses too.
#[test]
fn drift_pad_driver_inputs() {
    let mut best = (0, BASE);
    let mut on_course = 0;
    for counter in [0.04, 0.07, 0.10, 0.13, 0.16, 0.20, 0.25] {
        for throttle in [0.80, 0.85, 0.90, 0.95, 1.00] {
            let input = Inputs { counter, throttle, release: 210, ease_at: 210, ..BASE };
            let pair = [-1., 1.].map(|side| replay(Run::Catch, side, false, input));
            let valid = pair.iter().all(|r| r.on_course() && r.stable_tick.is_some());
            let ticks = pair[0].powered_ticks.min(pair[1].powered_ticks);
            println!("DRIFT_PAIR counter={counter} throttle={throttle} valid={valid} ticks={ticks}");
            if valid {
                on_course += 1;
                if ticks > best.0 {
                    best = (ticks, input);
                }
            }
        }
    }
    println!("DRIFT_BEST valid_pairs={on_course} ticks={} input={:?}", best.0, best.1);
    // The first dry-pad sweep measured 104 ticks in each direction. Protect
    // that baseline without treating a shorter slide as a two-second pass.
    assert!(best.0 >= 100, "stock drift regression: {best:?}");
    // Keep steering and release timing identical when isolating the pedal.
    for side in [-1., 1.] {
        for tap_ticks in [3, 4, 5] {
            let input = Inputs { tap_ticks, ..best.1 };
            let hold = replay(Run::Catch, side, false, input);
            let ease = replay(Run::Catch, side, false, Inputs { ease_at: 104, ..input });
            println!("DRIFT_REPEAT side={side} tap={tap_ticks} valid={} ticks={} eased={} stable={:?}/{:?}",
                hold.on_course() && hold.stable_tick.is_some(), hold.powered_ticks,
                ease.angle_ticks, hold.stable_tick, ease.stable_tick);
        }
    }
}

// Test longer single taps without crossing the 200 ms tap/hold boundary.
// Include countersteer positions above the standard gamepad deadzone. These
// are simulation requests, not physical gamepad readings.
#[test]
fn drift_pad_one_tap_duration() {
    let mut best = (0, BASE);
    let target = (2. * SIMULATION_HZ) as usize;
    for counter in [0.13, 0.16, 0.10, 0.07] {
        for tap_ticks in 6..=11 {
            let input = Inputs { counter, throttle: 1., tap_ticks, release: 210, ease_at: 210 };
            let pair = [-1., 1.].map(|side| replay(Run::Catch, side, false, input));
            let ticks = pair[0].powered_ticks.min(pair[1].powered_ticks);
            let clean = pair.iter().all(|r| r.on_course() && r.stable_tick.is_some());
            println!("DRIFT_TAP counter={counter} tap={tap_ticks} ticks={ticks} clean={clean}");
            if clean && ticks > best.0 {
                best = (ticks, input);
            }
        }
    }
    let (ticks, candidate) = best;
    println!("DRIFT_TARGET ticks={ticks} target={target} met={} input={candidate:?}", ticks >= target);
    assert!(ticks >= target, "no mirrored input pair sustained a two-second slide");
    // Pin the measured maneuver too. Finding a different winner must not
    // conceal a regression in the same recorded driver commands.
    let input = Inputs {
        counter: 0.13, throttle: 1., tap_ticks: 11, release: 210, ease_at: 210,
    };
    // Rebuild the world on every repetition. Repeatability is deterministic
    // simulation evidence only. Compare early throttle release and passive
    // recovery against the same tap and the same initial steering trajectory.
    for side in [-1., 1.] {
        let passive = replay(Run::Passive, side, false, input);
        let ease = replay(Run::Catch, side, false, Inputs { ease_at: 104, ..input });
        println!("DRIFT_CONTROL side={side} passive={passive:?} eased={ease:?}");
        assert!(passive.on_course() && passive.stable_tick.is_some());
        assert!(ease.on_course() && ease.stable_tick.is_some());
        assert_eq!(passive.powered_ticks, 0);
        for attempt in 1..=3 {
            let hold = replay(Run::Catch, side, false, input);
            assert!(hold.on_course() && hold.stable_tick.is_some());
            let met = hold.powered_ticks >= target && hold.powered_ticks > passive.angle_ticks;
            assert!(met, "short powered slide: {hold:?}");
            assert!(hold.angle_ticks > ease.angle_ticks);
            assert!(ease.stable_tick.unwrap() < hold.stable_tick.unwrap(),
                "easing the throttle should settle earlier: {ease:?} vs {hold:?}");
            assert!(hold.hold_ends_at <= input.release);
            assert!((hold.before_catch_deg - passive.before_catch_deg).abs() < 0.1);
            assert!((hold.before_catch_deg - ease.before_catch_deg).abs() < 0.1);
            let (early_tick, early_m) = ease.exit.expect("early slide must cross below 10 degrees");
            let (late_tick, late_m) = hold.exit.expect("late slide must cross below 10 degrees");
            println!("DRIFT_EXIT side={side} attempt={attempt} early={early_tick}@{early_m:.2}m late={late_tick}@{late_m:.2}m");
            // The reference crossed at 48.96 m and 58.12 m. These are distance
            // gates along each trajectory, not distances from a fixed origin.
            assert!((early_m - 49.).abs() <= 1.5 && (late_m - 58.).abs() <= 1.5);
            assert!(late_m - early_m >= 6. && late_tick >= early_tick + 20);
            println!("DRIFT_TRIAL side={side} attempt={attempt} met={met} hold={hold:?}");
        }
    }
}

#[path = "drift_links_test.rs"]
mod linked;

#[path = "drift_strand_test.rs"]
mod strand;

#[path = "drift_road_join_test.rs"]
mod joins;
