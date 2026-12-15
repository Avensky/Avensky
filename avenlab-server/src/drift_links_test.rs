//! Stock dry-pad exits and direction changes. Each run drives a single
//! freshly spawned car. No pose, velocity or assist changes after the start.
use super::*;

#[derive(Clone, Copy, Debug)]
struct Link {
    switch: usize,
    steering: f32,
    counter: f32,
    tap: usize,
}

#[derive(Debug, Default)]
struct Bend {
    // Chord-relative apex, measured 25 m from the start of each turn.
    apex_m: Option<f32>,
    best: usize,
    powered: usize,
    first_tick: Option<usize>,
    last_tick: usize,
}

#[derive(Debug)]
struct Course {
    bends: [Bend; 2],
    peak: f32,
    min_mph: f32,
    changes: usize,
    entries: usize,
    stable: usize,
    stopped_between: bool,
    supported: bool,
    finish_mph: f32,
}

impl Course {
    fn gap(&self) -> Option<usize> {
        self.bends[1].first_tick?.checked_sub(self.bends[0].last_tick + 1)
    }

    fn linked(&self) -> bool {
        self.supported && self.min_mph > 5. * MPH && self.peak < 30.
            && self.entries == 2 && self.changes == 1 && !self.stopped_between
            && self.stable >= 30 && self.gap().is_some_and(|ticks| ticks <= 90)
            && self.bends.iter().all(|b| b.best >= 30 && b.powered >= 15
                && b.apex_m.is_some_and(|m| (1.0..=14.0).contains(&m)))
    }
}

#[derive(Clone, Copy)]
enum Exercise {
    Corner(f32),
    Pair(Link),
}

fn drive(side: f32, tcs: bool, exercise: Exercise, trace: bool) -> Course {
    let mut world = stock_pad(tcs);
    let h = world.vehicles["driver"].body;
    let start = world.bodies[h].translation();
    let (mut x0, mut z0) = (start.x, start.z);
    // The second apex is measured against the actual approach tangent.
    // Turning the camera or rotating the chassis in place cannot clear it.
    let (mut tx, mut tz) = (0., 1.);
    let mut run = Course {
        bends: Default::default(), peak: 0., min_mph: f32::INFINITY, changes: 0,
        entries: 0, stable: 0, stopped_between: false, supported: true, finish_mph: 0.,
    };
    let mut streak = 0;
    let mut power = 0;
    let mut pitching = false;
    let mut direction = 0;
    let mut seen_second = false;
    let length = match exercise {
        Exercise::Corner(_) => 330,
        Exercise::Pair(link) => link.switch + 320,
    };
    for tick in 0..length {
        let (leg, steer, throttle, pull) = match exercise {
            Exercise::Corner(gas) => {
                let steer = if (10..44).contains(&tick) { 0.34 } else { 0. };
                (0, steer, if (10..104).contains(&tick) { gas } else { 0.32 }, false)
            }
            Exercise::Pair(link) if tick < link.switch => {
                // Match the early-lift entry. Keep countersteering until the transfer.
                let steer = if tick < 10 { 0. } else if tick < CORRECT { 0.34 } else { -0.13 };
                (0, steer, if (CORRECT..104).contains(&tick) { 1. } else { 0.32 }, (15..26).contains(&tick))
            }
            Exercise::Pair(link) => {
                let t = tick - link.switch;
                if t == 0 {
                    let body = &world.bodies[h];
                    let v = body.linvel();
                    let norm = v.x.hypot(v.z).max(0.001);
                    (tx, tz) = (v.x / norm, v.z / norm);
                    (x0, z0) = (body.translation().x, body.translation().z);
                    streak = 0;
                    power = 0;
                }
                let steer = if t < 34 { -link.steering } else if t < 200 { link.counter } else { 0. };
                (1, steer, if (34..94).contains(&t) { 1. } else { 0.32 }, (5..5 + link.tap).contains(&t))
            }
        };
        let car = world.vehicles.get_mut("driver").unwrap();
        car.steer = steer * side;
        car.throttle = throttle;
        car.handbrake = if pull { 1. } else { 0. };
        world.step(SIMULATION_DT);

        let car = &world.vehicles["driver"];
        let body = &world.bodies[h];
        let pos = body.translation();
        let (forward, beta, yaw) = planar_motion(&world);
        assert_eq!(car.vehicle_flags.contains(VehicleStateFlags::TCS), tcs);
        assert_eq!(crate::weather::road_wetness(world.simulation_time_s, pos.x, pos.z), 0.);
        let grounded = world.wheels[&h].len() == 4 && world.wheels[&h].iter().all(|w| w.grounded);
        let sign = if leg == 0 { side } else { -side };
        let bend = &mut run.bends[leg];
        let (dx, dz) = (pos.x - x0, pos.z - z0);
        if bend.apex_m.is_none() && dx.hypot(dz) >= 25. {
            bend.apex_m = Some((dz * tx - dx * tz) * sign);
        }
        let pitch = car.cockpit.drift.pitch > 0.;
        run.entries += (pitch && !pitching) as usize;
        pitching = pitch;
        let free = !pitch && car.cockpit.drift.pressure == 0.;
        run.peak = run.peak.max(beta.abs());
        run.min_mph = run.min_mph.min(forward * MPH);
        run.finish_mph = forward * MPH;
        run.supported &= grounded;
        if trace && tick % 6 == 0 {
            println!("DRIFT_PATH {tick} {:.3} {:.3} {:.2} {:.2}", pos.x, pos.z, beta, run.finish_mph);
        }

        // Hysteresis ignores the normal steering transient near zero. Any
        // return to the first slide after the transfer fails the link.
        if tick >= CORRECT && beta.abs() >= 3. {
            let next = if beta * side > 0. { 1 } else { -1 };
            run.changes += (direction != 0 && next != direction) as usize;
            direction = next;
        }
        let in_band = free && grounded && forward > 8. && (10.0..=20.0).contains(&(beta * sign));
        streak = if in_band { streak + 1 } else { 0 };
        bend.best = bend.best.max(streak);
        if in_band {
            bend.first_tick.get_or_insert(tick);
            bend.last_tick = tick;
            seen_second |= leg == 1;
        }
        let driving = car.steer_angle * sign < -0.001 && car.powertrain.drive_throttle > 0.
            && car.powertrain.axle_slip * MPH > 0.5;
        power = if in_band && driving { power + 1 } else { 0 };
        bend.powered = bend.powered.max(power);
        let settled = grounded && free && forward > 5. && beta.abs() <= 1. && yaw.abs() <= 0.1;
        run.stable = if settled { run.stable + 1 } else { 0 };
        if run.bends[0].best >= 30 && !seen_second && run.stable >= 30 {
            run.stopped_between = true;
        }
    }
    run
}

#[test]
fn drift_pad_power_entry() {
    for tcs in [true, false] {
        for side in [-1., 1.] {
            for gas in [0.32, 0.65, 1.] {
                let result = drive(side, tcs, Exercise::Corner(gas), false);
                println!("DRIFT_POWER side={side} tcs={tcs} throttle={gas} {result:?}");
                assert_eq!(result.entries, 0);
                assert!(result.supported && result.min_mph > 5. * MPH && result.stable >= 30);
                if gas == 0.32 {
                    assert!(result.peak < 2.);
                }
            }
        }
    }
}

#[test]
fn drift_pad_mirrored_link() {
    let mut best = None;
    let mut valid = 0;
    let mut best_ticks = 0;
    // Keep both directions on identical inputs. Rank by the shorter second
    // slide so a good turn on just one side cannot win.
    for switch in [168, 180, 192, 204, 216] {
        for steering in [0.28, 0.34, 0.40] {
            for counter in [0.10, 0.13, 0.16] {
                for tap in [7, 11] {
                    let link = Link { switch, steering, counter, tap };
                    let pair = [-1., 1.].map(|side| drive(side, false, Exercise::Pair(link), false));
                    let ticks = pair[0].bends[1].best.min(pair[1].bends[1].best);
                    let clean = pair.iter().all(Course::linked);
                    if steering == 0.34 && counter == 0.13 && tap == 11 {
                        println!("DRIFT_PROBE {link:?} clean={clean} {:?}", pair[1]);
                    }
                    if clean {
                        valid += 1;
                        if ticks > best_ticks {
                            best_ticks = ticks;
                            best = Some(link);
                        }
                    }
                }
            }
        }
    }
    println!("DRIFT_LINK valid={valid}/90 second_ticks={best_ticks} best={best:?}");
    let link = best.expect("no clean mirrored S-bend in the stock driver input sweep");
    for side in [-1., 1.] {
        let control = drive(side, false, Exercise::Pair(Link { tap: 0, ..link }), false);
        println!("DRIFT_NO_SECOND_TAP side={side} {control:?}");
        assert_eq!(control.entries, 1);
        for attempt in 1..=3 {
            let result = drive(side, false, Exercise::Pair(link), side == 1. && attempt == 1);
            println!("DRIFT_LINKED side={side} attempt={attempt} gap={:?} {result:?}", result.gap());
            assert!(result.linked());
        }
    }
}
