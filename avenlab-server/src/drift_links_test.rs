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

impl Bend {
    // Count the gap only between sustained slides, even if a single frame
    // clips the angle threshold. Keep power tied to the longest hold.
    fn observe(&mut self, tick: usize, ticks: usize, driven: usize) {
        if ticks >= 30 {
            self.first_tick.get_or_insert(tick + 1 - ticks);
            self.last_tick = tick;
        }
        if ticks > self.best || (ticks == self.best && driven > self.powered) {
            self.best = ticks;
            self.powered = driven;
        }
    }
}

#[derive(Debug)]
struct Course {
    bends: [Bend; 2],
    peak: f32,
    min_mph: f32,
    changes: usize,
    entries: usize,
    stable: usize,
    settled_between: bool,
    supported: bool,
    finish_mph: f32,
    rack_half_tick: Option<usize>,
    intervention_ticks: usize,
    peak_excess_mph: f32,
    first_lift_mph: f32,
}

impl Course {
    fn gap(&self) -> Option<usize> {
        self.bends[1].first_tick?.checked_sub(self.bends[0].last_tick + 1)
    }

    fn linked(&self) -> bool {
        self.supported && self.min_mph > 5. * MPH && self.peak < 30.
            && self.entries == 2 && self.changes == 1 && !self.settled_between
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

// Exercise only existing cockpit settings. No saved preset or tire tuning.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Assist { Normal, Sport, Off }

fn drive(side: f32, mode: Assist, exercise: Exercise, trace: bool) -> Course {
    let tcs = mode != Assist::Off;
    let mut world = stock_pad(tcs);
    if mode == Assist::Sport {
        world.vehicles.get_mut("driver").unwrap().cockpit.assist = 1;
    }
    let h = world.vehicles["driver"].body;
    let start = world.bodies[h].translation();
    let (mut x0, mut z0) = (start.x, start.z);
    // The second apex is measured against the actual approach tangent.
    // Turning the camera or rotating the chassis in place cannot clear it.
    let (mut tx, mut tz) = (0., 1.);
    let mut run = Course {
        bends: Default::default(), peak: 0., min_mph: f32::INFINITY, changes: 0,
        entries: 0, stable: 0, settled_between: false, supported: true, finish_mph: 0.,
        rack_half_tick: None, intervention_ticks: 0, peak_excess_mph: 0., first_lift_mph: 0.,
    };
    let mut streak = 0;
    let mut power = 0;
    let mut longest_power = 0;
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
                    longest_power = 0;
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
        if (10..CORRECT).contains(&tick) && car.steer_angle * side >= 0.17 * car.config.max_steer_angle {
            run.rack_half_tick.get_or_insert(tick + 1 - 10);
        }
        run.intervention_ticks += car.cockpit.traction_active as usize;
        run.peak_excess_mph = run.peak_excess_mph.max(car.powertrain.axle_slip * MPH);
        if tick == 103 {
            run.first_lift_mph = run.finish_mph;
        }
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
        let driving = throttle > 0.32 && car.steer_angle * sign < -0.001 && car.powertrain.drive_throttle > 0.
            && car.powertrain.axle_slip * MPH > 0.5;
        power = if in_band && driving { power + 1 } else { 0 };
        longest_power = if in_band { longest_power.max(power) } else { 0 };
        bend.observe(tick, streak, longest_power);
        seen_second |= leg == 1 && streak >= 30;
        let settled = grounded && free && forward > 5. && beta.abs() <= 1. && yaw.abs() <= 0.1;
        run.stable = if settled { run.stable + 1 } else { 0 };
        if run.bends[0].best >= 30 && !seen_second && run.stable >= 30 {
            run.settled_between = true;
        }
    }
    run
}

#[test]
fn drift_pad_power_entry() {
    for mode in [Assist::Normal, Assist::Sport, Assist::Off] {
        for side in [-1., 1.] {
            for gas in [0.32, 0.65, 1.] {
                let result = drive(side, mode, Exercise::Corner(gas), false);
                println!("DRIFT_POWER side={side} mode={mode:?} throttle={gas} {result:?}");
                assert_eq!(result.entries, 0);
                assert!(result.supported && result.min_mph > 5. * MPH && result.stable >= 30);
                assert!(result.peak < 2. && result.bends[0].best == 0,
                    "unexpected breakaway on the stock no-tap line: {result:?}");
            }
        }
    }
}

#[test]
fn drift_pad_gap_ignores_short_crossings() {
    let mut bend = Bend::default();
    bend.observe(52, 1, 1);
    bend.observe(102, 40, 16);
    bend.observe(124, 17, 17);
    assert_eq!((bend.first_tick, bend.last_tick, bend.best, bend.powered), (Some(63), 102, 40, 16));
}

#[test]
fn drift_pad_mirrored_link() {
    let mut best = None;
    let mut valid = 0;
    let mut tried = 0;
    let mut best_ticks = 0;
    // Keep both directions on identical inputs. Rank by the shorter second
    // slide so a good turn on just one side cannot win.
    for switch in [168, 180, 192, 204, 216] {
        for steering in [0.28, 0.34, 0.40] {
            for counter in [0.10, 0.13, 0.16, 0.19, 0.22] {
                for tap in [5, 7, 11] {
                    tried += 1;
                    let link = Link { switch, steering, counter, tap };
                    let pair = [-1., 1.].map(|side| drive(side, Assist::Off, Exercise::Pair(link), false));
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
    println!("DRIFT_LINK valid={valid}/{tried} second_ticks={best_ticks} best={best:?}");
    let winner = best.expect("no clean mirrored S-bend in the stock driver input sweep");
    // Lock in the independently measured original transfer. A different
    // combination winning the wider sweep must not hide a regression here.
    let fixed = Link { switch: 204, steering: 0.40, counter: 0.16, tap: 7 };
    for side in [-1., 1.] {
        let fixed_run = drive(side, Assist::Off, Exercise::Pair(fixed), false);
        println!("DRIFT_REFERENCE side={side} {fixed_run:?}");
        assert!(fixed_run.linked() && fixed_run.bends[1].best >= 48);
        let control = drive(side, Assist::Off, Exercise::Pair(Link { tap: 0, ..fixed }), false);
        println!("DRIFT_NO_SECOND_TAP side={side} {control:?}");
        assert_eq!(control.entries, 1);
        assert_eq!(control.bends[1].best, 0);
        assert!(control.supported && control.stable >= 30);
        for mode in [Assist::Normal, Assist::Sport, Assist::Off] {
            let result = drive(side, mode, Exercise::Pair(winner), false);
            println!("DRIFT_ASSIST side={side} mode={mode:?} {result:?}");
            assert!(result.rack_half_tick.is_some() && result.supported && result.min_mph > 5. * MPH);
        }
        for attempt in 1..=3 {
            let result = drive(side, Assist::Off, Exercise::Pair(winner), side == 1. && attempt == 1);
            println!("DRIFT_LINKED side={side} attempt={attempt} gap={:?} {result:?}", result.gap());
            assert!(result.linked() && result.bends[1].best >= best_ticks);
        }
    }
}
