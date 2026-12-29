//! A two-lane fit on the installed Exit 5A, not an additional deck.
//! The coordinates are game controls in the existing one-metre world.
//! The profile also drives the worker and the stock BRZ steering guides.
use super::{Catalog, Result};
use std::sync::LazyLock;

// z, original x, dx/dz, nominal height, west widening, east widening.
static PROFILE: LazyLock<Vec<[f64; 6]>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../palm.json")).expect("Exit 5A profile"));

#[derive(serde::Deserialize)]
struct North {
    routes: Routes,
}

#[derive(serde::Deserialize)]
struct Routes {
    left: Vec<[f32; 3]>,
    straight: Vec<[f32; 3]>,
    #[cfg(test)]
    #[serde(rename = "outsideLeft")]
    outside_left: Vec<[f32; 3]>,
}

static NORTH: LazyLock<North> = LazyLock::new(||
    serde_json::from_str(include_str!("../palmNorth.json")).expect("Palm northbound guides")
);

pub(super) fn north_grid(left: bool) -> [f32; 4] {
    let path = if left { &NORTH.routes.left } else { &NORTH.routes.straight };
    let [x, y, z] = path[0];
    [x, y, z, (path[1][0] - x).atan2(path[1][2] - z)]
}

fn widen(x: f64, z: f64) -> f64 {
    if !(6909.0..=7039.0).contains(&x) || !(14120.0..=14660.0).contains(&z) {
        return x;
    }
    let i = PROFILE.partition_point(|r| r[0] < z);
    let a = PROFILE[i - 1];
    let b = PROFILE[i];
    let length = b[0] - a[0];
    let t = (z - a[0]) / length;
    let mix = |j: usize| a[j] + (b[j] - a[j]) * t;
    let axis = a[1] + (b[1] - a[1]) * t * t * (3. - 2. * t)
        + length * t * (1. - t) * ((1. - t) * a[2] - t * b[2]);
    let d = x - axis;
    if d.abs() >= 18. { return x; }
    let (west, east) = (mix(4), mix(5));
    let gain = (d / 2.5).clamp(-1., 1.);
    let dx = 0.5 * (east - west + (east + west) * gain) * ((18. - d.abs()) / 13.).min(1.);
    if z >= 14640. && dx > 0. { x + dx * ((6935.5 - x) / 3.).clamp(0., 1.) } else { x + dx }
}

pub(super) fn install(catalog: &mut Catalog) -> Result<()> {
    catalog.widen_road_x([6909., 14120., 7039., 14660.], widen).map_err(str::to_owned)
}

// Inside approach before the right turn, in the widened lane.
pub(super) fn signal() -> [f32; 4] {
    let &[z, x, slope, y, west, east] = PROFILE.iter().find(|p| p[0] == 14620.).expect("Palm signal approach");
    [(x + 0.5 * (east - west) - 1.825 * slope.hypot(1.)) as f32, y as f32, z as f32, slope.atan() as f32]
}

pub(super) fn grid(inside: bool) -> [f32; 4] {
    let [z, x, slope, y, ..] = PROFILE[0];
    let offset = if inside { -1.825 } else { 1.825 };
    [(x + offset * slope.hypot(1.)) as f32, y as f32, z as f32, slope.atan() as f32]
}

#[test]
fn regional_palm_width_and_ownership() {
    assert!(PROFILE.windows(2).all(|p| p[1][0] > p[0][0]));
    assert_eq!(widen(7020., 14200.), 7020.);
    assert_eq!(widen(7055., 14640.), 7055.);
    assert_eq!(widen(6928., 14660.), 6928.);
    assert!((widen(7014., 14200.) - 7009.2).abs() < 0.01);
    for z in 14120..=14660 {
        let mut last = f64::NEG_INFINITY;
        for j in 0..=1300 {
            let x = 6909. + j as f64 / 10.;
            let mapped = widen(x, z as f64);
            assert!(mapped > last && (mapped - x).abs() <= 4.801);
            last = mapped;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::{open, paved_wheels, POINT_LOMA_MANIFEST, SIMULATION_DT};
    use rapier3d::prelude::*;
    use std::path::Path;

    // Use both live guides. No transforms after spawn and no tire, engine,
    // traction, gravity or residency overrides. One run per empty room.
    fn drive(dir: &Path, path: &[[f32; 3]], inside: bool, lane: &str) -> bool {
        let (mut w, mut room) = open(dir, POINT_LOMA_MANIFEST).unwrap();
        assert_eq!(room.installation()["exit_5a"], true);
        w.set_combat_allowed(false);
        let north = lane.starts_with("north-");
        let h = if north {
            assert_eq!(room.installation()["palm_north"], 1);
            room.spawn_palm_north(&mut w, "pilot", "brz", "red", inside)
        } else {
            room.spawn_exit_5a(&mut w, "pilot", "brz", "red", inside)
        }.unwrap();
        let n = path.len();
        assert!(n > if north { 120 } else { 1000 });
        let mut stations = vec![0_f32];
        for pair in path.windows(2) {
            let step = (pair[1][0]-pair[0][0]).hypot(pair[1][2]-pair[0][2]);
            assert!(step > 0. && step < 1.);
            stations.push(stations.last().unwrap() + step);
        }
        let mut index = 0usize;
        let mut ticks = 0;
        let mut rest = 0;
        let mut last_progress = 0;
        let mut distance = 0_f32;
        let mut error = 0_f32;
        let mut airborne = 0;
        let mut offroad = 0;
        let mut speed = 0_f32;
        let mut previous = *w.bodies[h].translation();
        for tick in 1..=(180. / SIMULATION_DT) as usize {
            ticks = tick;
            let p = *w.bodies[h].translation();
            let f = w.bodies[h].rotation() * Vector::z();
            speed = w.bodies[h].linvel().x.hypot(w.bodies[h].linvel().z);
            let step = (p.x - previous.x).hypot(p.z - previous.z);
            if !speed.is_finite() || !step.is_finite() || step > 0.5 { break; }
            distance += step;
            previous = p;
            let delta = |j: usize| (path[j][0] - p.x).hypot(path[j][2] - p.z);
            let best = (index..(index+10).min(n)).min_by(|&a, &b| delta(a).total_cmp(&delta(b))).unwrap();
            if best > index { last_progress = tick; }
            index = best;
            error = error.max(delta(index));
            if error > 1.65 || (p.y - path[index][1]).abs() > 2.5 || tick-last_progress > (6./SIMULATION_DT) as usize { break; }
            let remaining = stations[n-1] - stations[index];
            let ending = remaining < 4.;
            let settle = tick < (2./SIMULATION_DT) as usize;
            let bend = if north { (p.x - 7160.).hypot(p.z - 14659.5) }
                else { (p.x - 6919.3).hypot(p.z - 14646.5) };
            let goal = (4.5_f32.powi(2) + 3. * (bend-29.).max(0.)).sqrt()
                .min(9.).min((3. * (remaining-6.).max(0.)).sqrt().max(2.));
            let mut j = index;
            let lookahead = (3. + 0.64*speed).max(3.6) - 1.15;
            while j+1 < n && stations[j]-stations[index] < lookahead { j += 1; }
            let (dx, dz) = (path[j][0] - p.x, path[j][2] - p.z);
            let lateral = dx*f.z - dz*f.x;
            let forward = dx*f.x + dz*f.z + 1.22;
            let car = w.vehicles.get_mut("pilot").unwrap();
            car.powertrain.engine_requested = true;
            car.throttle = if settle || ending { 0. } else { (0.45*(goal-speed)).clamp(0., 1.) };
            car.brake = if settle || ending { 1. } else { (0.30*(speed-goal)).clamp(0., 1.) };
            car.handbrake = if ending && speed < 0.5 { 1. } else { 0. };
            car.steer = if ending { 0. } else {
                (-(2.*car.config.wheelbase()*lateral).atan2((lateral*lateral+forward*forward).max(0.25))
                    / car.config.max_steer_angle).clamp(-1., 1.)
            };
            if !room.before_step(&mut w) { break; }
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
            if room.halted { break; }
            if !settle {
                let tires = &w.wheels[&h];
                if tires.len()!=4 || tires.iter().any(|v| !v.grounded || !v.normal_force.is_finite() || v.normal_force<=0.) {
                    airborne += 1;
                }
                if paved_wheels(&w, w.vehicles["pilot"].config, *w.bodies[h].position()) != 4 {
                    offroad += 1;
                }
            }
            if ending && speed < 0.15 { rest += 1; } else { rest = 0; }
            if rest >= (2./SIMULATION_DT) as usize { break; }
        }
        let progress = stations[index];
        let stopped = rest >= (2./SIMULATION_DT) as usize;
        println!("\nExit5A lane={lane} ticks={ticks} distance={distance:.2} progress={progress:.2} error={error:.2} airborne={airborne} offroad={offroad} speed={speed:.2} stopped={stopped}");
        stopped && !room.halted && airborne == 0 && offroad == 0 && distance >= progress - 5.
            && if north { progress > 100. && progress >= stations[n-1] - 4.5 } else { progress > 700. }
    }

    #[test]
    #[ignore = "Requires the verified private staging installation and both generated guides"]
    fn regional_palm_exit_drive() {
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        let bytes = std::fs::read(std::env::var("AVENLAB_PALM_LANES").unwrap()).unwrap();
        let paths: [Vec<[f32; 3]>; 2] = serde_json::from_slice(&bytes).unwrap();
        let dir = Path::new(&dir);
        let inside = drive(dir, &paths[0], true, "inside");
        let outside = drive(dir, &paths[1], false, "outside");
        let routes = &super::NORTH.routes;
        let north = [
            ("north-left", &routes.left, true),
            ("north-outside", &routes.outside_left, false),
            ("north-straight", &routes.straight, false),
        ].map(|(name, guide, left)| {
            let mut path = vec![guide[0]];
            for segment in guide.windows(2) {
                let [a, b] = [segment[0], segment[1]];
                let n = ((b[0]-a[0]).hypot(b[2]-a[2]) * 2.).ceil() as usize;
                for i in 1..=n {
                    path.push(std::array::from_fn(|j| a[j]+(b[j]-a[j])*(i as f32/n as f32)));
                }
            }
            drive(dir, &path, left, name)
        });
        assert!(inside && outside && north.into_iter().all(|ok| ok));
    }
}
