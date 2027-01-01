//! A two-lane fit on the installed Exit 5A, not an additional deck.
//! The coordinates are game controls in the existing one-metre world.
//! The profile also drives the worker and the stock BRZ steering guides.
use super::{crossing::avenue_guide, Catalog, Result};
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
    #[serde(rename = "flyoverLeft")]
    flyover_left: Vec<[f32; 3]>,
    #[serde(rename = "flyoverRight")]
    flyover_right: Vec<[f32; 3]>,
    #[cfg(test)]
    #[serde(rename = "outsideLeft")]
    outside_left: Vec<[f32; 3]>,
}

static NORTH: LazyLock<North> = LazyLock::new(||
    serde_json::from_str(include_str!("../palmNorth.json")).expect("Palm northbound guides")
);

fn guide_grid(path: &[[f32; 3]]) -> [f32; 4] {
    let [x, y, z] = path[0];
    [x, y, z, (path[1][0] - x).atan2(path[1][2] - z)]
}

pub(super) fn north_grid(left: bool) -> [f32; 4] {
    guide_grid(if left { &NORTH.routes.left } else { &NORTH.routes.straight })
}

pub(super) fn avenue_grid(west: bool) -> [f32; 4] {
    guide_grid(avenue_guide(west))
}

pub(super) fn flyover_grid(left: bool) -> [f32; 4] {
    guide_grid(if left { &NORTH.routes.flyover_left } else { &NORTH.routes.flyover_right })
}

// Follow the shared landing, where the I-5 entrance and Palm return
// have already agreed on a grade. The review pin stays at the same Z.
pub(super) fn merge_grid() -> [f32; 4] {
    let z = 14412.;
    let pair = NORTH.routes.flyover_right.windows(2)
        .find(|w| w[0][2] >= z && w[1][2] < z)
        .expect("northbound flyover reaches the Palm merge");
    let [a, b] = [pair[0], pair[1]];
    let t = (z - a[2]) / (b[2] - a[2]);
    [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), z,
        (b[0] - a[0]).atan2(b[2] - a[2])]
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
    mod corridor;
    mod divider;
    mod fork;
    mod turns;

    use super::super::{crossing::{parking_guide, station_guide}, open, paved_wheels, race_pages, tests::palm_fixture,
        MixedRoom, PhysicsWorld, POINT_LOMA_MANIFEST, SIMULATION_DT};
    use rapier3d::prelude::*;
    use std::path::Path;

    fn resample(guide: &[[f32; 3]]) -> Vec<[f32; 3]> {
        let mut path = vec![guide[0]];
        for segment in guide.windows(2) {
            let [a, b] = [segment[0], segment[1]];
            let n = ((b[0]-a[0]).hypot(b[2]-a[2]) * 2.).ceil() as usize;
            assert!(n > 0);
            for i in 1..=n {
                path.push(std::array::from_fn(|j| a[j]+(b[j]-a[j])*(i as f32/n as f32)));
            }
        }
        path
    }

    enum Grid {
        Exit { inside: bool },
        North { left: bool },
        Avenue { west: bool },
        Station,
        Parking,
        Saturn,
        Boulevard,
        CoronadoTurn,
        PalmTurn,
        CoronadoBridge,
        CoronadoLoop,
        CoronadoFreeway,
        CoronadoExit,
        OuterRoad,
        OuterHill,
        Flyover { left: bool },
        SouthRamp,
        Exit4,
        Corridor,
        Fork,
    }

    const CROSSING_DRIVES: [(&str, Grid); 7] = [
        ("coronadoOverWest", Grid::CoronadoBridge),
        ("coronadoOverEast", Grid::CoronadoBridge),
        ("coronadoLoopSouth", Grid::CoronadoLoop),
        ("coronadoLoopNorth", Grid::CoronadoLoop),
        ("outerToNorth", Grid::CoronadoLoop),
        ("coronadoUnderNorth", Grid::CoronadoFreeway),
        ("coronadoUnderSouth", Grid::CoronadoFreeway),
    ];

    const OUTER_DRIVES: [(&str, Grid); 3] = [
        ("coronadoExitNorthWest", Grid::CoronadoExit),
        ("coronadoExitNorthEast", Grid::CoronadoExit),
        ("outerRoadNorth", Grid::OuterRoad),
    ];

    // Use the live guides. No transforms after spawn and no tire, engine,
    // traction, gravity or residency overrides. One run per empty room.
    fn drive(dir: &Path, path: &[[f32; 3]], grid: Grid, lane: &str) -> bool {
        let (mut w, mut room) = open(dir, POINT_LOMA_MANIFEST).unwrap();
        assert_eq!(room.installation()["exit_5a"], true);
        w.set_combat_allowed(false);
        assert_eq!(room.installation()["palm_streets"], 1);
        if lane == "coronadoToPalm" {
            divider::check(&mut w, &mut room);
        }
        let h = match grid {
            Grid::Saturn | Grid::Boulevard | Grid::CoronadoTurn | Grid::SouthRamp | Grid::Station |
            Grid::PalmTurn | Grid::Parking | Grid::Corridor | Grid::Fork | Grid::Exit4 |
            Grid::CoronadoBridge | Grid::CoronadoLoop | Grid::CoronadoFreeway |
            Grid::CoronadoExit | Grid::OuterRoad | Grid::OuterHill => {
                if matches!(grid, Grid::Exit4 | Grid::CoronadoBridge | Grid::CoronadoLoop |
                    Grid::CoronadoFreeway | Grid::CoronadoExit | Grid::OuterRoad | Grid::OuterHill) {
                    assert_eq!(room.installation()["palm_exit4"], 1);
                }
                if matches!(grid, Grid::Fork) {
                    assert_eq!(room.installation()["palm_west"], 1);
                    assert_eq!(room.installation()["palm_rainbow"], 1);
                }
                if matches!(grid, Grid::Station | Grid::Parking) {
                    assert_eq!(room.installation()["palm_station"], 1);
                }
                room.spawn_staging_grid(&mut w, "pilot", "brz", "red", super::guide_grid(path))
            }
            Grid::Flyover { left } => {
                assert_eq!(room.installation()["palm_north"], 1);
                assert!(path.last().unwrap()[2] <= 14120.);
                room.spawn_palm_flyover(&mut w, "pilot", "brz", "red", left)
            }
            Grid::Avenue { west } => {
                assert_eq!(room.installation()["palm_west"], 1);
                room.spawn_palm_avenue(&mut w, "pilot", "brz", "red", west)
            }
            Grid::North { left } => {
                assert_eq!(room.installation()["palm_north"], 1);
                room.spawn_palm_north(&mut w, "pilot", "brz", "red", left)
            }
            Grid::Exit { inside } => room.spawn_exit_5a(&mut w, "pilot", "brz", "red", inside),
        }.unwrap();
        follow(w, room, h, path, grid, lane)
    }

    fn follow(
        mut w: PhysicsWorld, mut room: MixedRoom, h: RigidBodyHandle,
        path: &[[f32; 3]], grid: Grid, lane: &str,
    ) -> bool {
        let north = matches!(grid, Grid::North { .. });
        let avenue = matches!(grid, Grid::Avenue { .. });
        let station = matches!(grid, Grid::Station);
        let parking = matches!(grid, Grid::Parking);
        let saturn = matches!(grid, Grid::Saturn);
        let boulevard = matches!(grid, Grid::Boulevard);
        let turn = matches!(grid, Grid::CoronadoTurn);
        let bridge = matches!(grid, Grid::CoronadoBridge);
        let return_loop = matches!(grid, Grid::CoronadoLoop);
        let north_exit = matches!(grid, Grid::CoronadoExit);
        let outer = matches!(grid, Grid::OuterRoad);
        let hill = matches!(grid, Grid::OuterHill);
        let crossing = bridge || return_loop || matches!(grid, Grid::CoronadoFreeway);
        let exit4 = matches!(grid, Grid::Exit4);
        let ramp = matches!(grid, Grid::Flyover { .. } | Grid::SouthRamp);
        let local = matches!(grid, Grid::PalmTurn);
        let n = path.len();
        assert!(n > if local { 50 } else if hill { 110 } else if north || saturn || station || parking || turn { 120 }
            else if crossing || north_exit { 700 } else { 1000 });
        let direction = (path[n-1][0] - path[0][0]).signum();
        let mut stations = vec![0_f32];
        for pair in path.windows(2) {
            let step = (pair[1][0]-pair[0][0]).hypot(pair[1][2]-pair[0][2]);
            assert!(step > 0. && step < 1.);
            stations.push(stations.last().unwrap() + step);
        }
        let mut index = 0usize;
        let mut ticks = 0;
        let mut rest = 0;
        let mut parked_at = None;
        let mut drift = 0_f32;
        let mut last_progress = 0;
        let mut distance = 0_f32;
        let mut error = 0_f32;
        let mut airborne = 0;
        let mut offroad = 0;
        let mut speed = 0_f32;
        let mut previous = *w.bodies[h].translation();
        let corridor = matches!(grid, Grid::Corridor);
        let park_at_end = local || corridor;
        let fork = matches!(grid, Grid::Fork);
        let timeout = if corridor || fork || outer || return_loop { 60. + stations[n-1] / 4. }
            else if avenue || boulevard || ramp || station || exit4 { 540. } else { 180. };
        for tick in 1..=(timeout / SIMULATION_DT) as usize {
            ticks = tick;
            let p = *w.bodies[h].translation();
            let f = w.bodies[h].rotation() * Vector::z();
            if (avenue || boulevard || station || fork || bridge) && (!f.x.is_finite() || f.x * direction <= 0.65) { break; }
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
            // Cross the loose crest at a controlled crawl (about 8 mph).
            let cruise = if local { 3.8 } else if hill { 3.5 } else if corridor || fork || return_loop || outer { 5.5 } else if parking || turn { 4.5 }
                else if avenue || boulevard || ramp || station || crossing { 9. } else {
                let bend = if exit4 { (p.x - 7379.97).hypot(p.z - 15475.71) }
                    else if north_exit { (p.x - 7715.8).hypot(p.z - 15475.615) }
                    else if saturn { (p.x - 6506.).hypot(p.z - 14664.75) }
                    else if north { (p.x - 7160.).hypot(p.z - 14659.5) }
                    else { (p.x - 6919.3).hypot(p.z - 14646.5) };
                (4.5_f32.powi(2) + 3. * (bend-29.).max(0.)).sqrt().min(9.)
            };
            let goal = cruise.min((3. * (remaining-6.).max(0.)).sqrt().max(2.));
            let mut j = index;
            let lookahead = if local { 2.5 } else { (3. + 0.64*speed).max(3.6) - 1.15 };
            while j+1 < n && stations[j]-stations[index] < lookahead { j += 1; }
            let (dx, dz) = (path[j][0] - p.x, path[j][2] - p.z);
            let lateral = dx*f.z - dz*f.x;
            let forward = dx*f.x + dz*f.z + 1.22;
            let car = w.vehicles.get_mut("pilot").unwrap();
            car.powertrain.engine_requested = true;
            car.throttle = if settle || ending { 0. } else { (0.45*(goal-speed)).clamp(0., 1.) };
            car.brake = if settle || ending { 1. } else { (0.30*(speed-goal)).clamp(0., 1.) };
            car.handbrake = if ending && speed < 0.5 { 1. } else { 0. };
            // Park on the loose slope once the service brake has slowed the car.
            // The normal tire anchors must hold it without any body correction.
            if hill && ending && speed < 0.25 {
                car.cockpit.enabled = true;
                car.cockpit.gear = 8;
            }
            // The Orange Avenue approach also creeps in Drive. Request Park
            // through normal controls only after braking to a stop.
            if park_at_end && ending && speed < 0.15 && parked_at.is_none() {
                let park = (2 << 24) | (1 << 6) | (8 << 7);
                car.cockpit.receive(Some(park), speed, true);
                parked_at = Some((p.x, p.z));
            }
            if parked_at.is_some() {
                // Let the transmission hold the car, as on the grade
                // replay. Neither brake input stays on in Park.
                car.brake = 0.;
                car.handbrake = 0.;
                if car.cockpit.gear != 8 { break; }
            }
            car.steer = if ending { 0. } else {
                (-(2.*car.config.wheelbase()*lateral).atan2((lateral*lateral+forward*forward).max(0.25))
                    / car.config.max_steer_angle).clamp(-1., 1.)
            };
            if !room.before_step(&mut w) { break; }
            w.step(SIMULATION_DT);
            let driven = *w.bodies[h].position();
            room.after_step(&mut w);
            // A safety recovery must not count as continuous progress.
            if room.halted || *w.bodies[h].position() != driven { break; }
            if !settle {
                let tires = &w.wheels[&h];
                if tires.len()!=4 || tires.iter().any(|v| !v.grounded || !v.normal_force.is_finite() || v.normal_force<=0.) {
                    if corridor && airborne == 0 {
                        println!("Corridor first airborne station_m={:.2}", stations[index]);
                    }
                    if local && airborne == 0 {
                        let loads: Vec<_> = tires.iter().map(|v| (v.grounded, v.normal_force)).collect();
                        println!("First lost contact {lane} at tick {tick} near {:.4}, {:.4}: {loads:?}", p.x, p.z);
                    }
                    airborne += 1;
                }
                let paved = paved_wheels(&w, w.vehicles["pilot"].config, *w.bodies[h].position());
                if paved != (if hill { 0 } else { 4 }) {
                    if corridor && offroad == 0 {
                        println!("Corridor first offroad station_m={:.2}", stations[index]);
                    }
                    offroad += 1;
                }
            }
            // At rest the last tire impulse can oscillate even when the
            // chassis stays still. After braking below 0.15 m/s, measure
            // actual motion over the entire two-second hold, from one
            // fixed origin. Do not restart the clock if the car rolls.
            if let Some((x, z)) = parked_at {
                let q = w.bodies[h].translation();
                let moved = (q.x - x).hypot(q.z - z);
                if !moved.is_finite() { break; }
                drift = drift.max(moved);
                if drift > 0.05 { break; }
            }
            let holding = if park_at_end { parked_at.is_some() } else { speed < 0.15 };
            if ending && holding {
                rest += 1;
            } else {
                rest = 0;
            }
            if rest >= (2./SIMULATION_DT) as usize { break; }
        }
        let progress = stations[index];
        let stopped = rest >= (2./SIMULATION_DT) as usize;
        if park_at_end { println!("Palm hold {lane} peak_drift_m={drift:.4}"); }
        let label = if corridor { "Corridor" } else { "Exit5A" };
        println!("\n{label} lane={lane} ticks={ticks} distance={distance:.2} progress={progress:.2} error={error:.2} airborne={airborne} offroad={offroad} speed={speed:.2} stopped={stopped}");
        stopped && !room.halted && airborne == 0 && offroad == 0 && distance >= progress - 5.
            && progress >= stations[n-1] - 4.5
            && progress > if local { 20. } else if hill { 53. } else if exit4 { 3000. } else if avenue { 2700. } else if boulevard { 1900. } else if north { 100. }
                else if crossing || north_exit { 350. }
                else if station { 350. } else if parking { 105. } else if turn { 50. } else if saturn { 500. } else { 700. }
    }

    #[test]
    #[ignore = "Requires the verified private staging installation and both generated guides"]
    fn regional_palm_exit_drive() {
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        let bytes = std::fs::read(std::env::var("AVENLAB_PALM_LANES").unwrap()).unwrap();
        let paths: [Vec<[f32; 3]>; 2] = serde_json::from_slice(&bytes).unwrap();
        let dir = Path::new(&dir);
        let inside = drive(dir, &paths[0], Grid::Exit { inside: true }, "inside");
        let outside = drive(dir, &paths[1], Grid::Exit { inside: false }, "outside");
        let routes = &super::NORTH.routes;
        let north = [
            ("north-left", &routes.left, true),
            ("north-outside", &routes.outside_left, false),
            ("north-straight", &routes.straight, false),
        ].map(|(name, guide, left)| drive(dir, &resample(guide), Grid::North { left }, name));
        assert!(inside && outside && north.into_iter().all(|ok| ok));
    }

    #[test]
    fn regional_palm_avenue_guides_span_the_fork_and_bridge() {
        for west in [true, false] {
            let guide = super::avenue_guide(west);
            let [x, _, _, yaw] = super::avenue_grid(west);
            let last = guide.last().unwrap()[0];
            let (fork, bridge) = if west { (last, x) } else { (x, last) };
            assert!((4150.0..=4350.0).contains(&fork));
            assert!((7080.0..=7140.0).contains(&bridge));
            let sign = if west { -1. } else { 1. };
            assert!(yaw.sin() * sign > 0.8);
            assert!(guide.windows(2).all(|pair| sign * (pair[1][0] - pair[0][0]) > 0.));
            assert!(resample(guide).windows(2).all(|pair| {
                let [a,b] = [pair[0],pair[1]];
                let step = (b[0]-a[0]).hypot(b[2]-a[2]);
                step > 0. && step < 0.502 && (b[1]-a[1]).abs() < 0.1 * step
            }));
        }
    }

    fn drive_avenue(west: bool, lane: &str) {
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        let path = super::avenue_guide(west);
        // Preserve both existing authenticated starts and stop checks.
        assert!(drive(Path::new(&dir), &resample(path), Grid::Avenue { west }, lane));
        // Then cross the bridge and station in one unbroken drive, in
        // both directions, with the same public controller and limits.
        let mut through = station_guide(west);
        if west {
            through.extend_from_slice(&path[1..]);
        } else {
            through.splice(..0, path[..path.len() - 1].iter().copied());
        }
        let name = if west { "station-west" } else { "station-east" };
        assert!(drive(Path::new(&dir), &resample(&through), Grid::Station, name));
    }

    fn drive_fixture(path: &[[f32; 3]], kind: Grid, name: &str) {
        assert!(follow_fixture(path, kind, name), "{name}");
    }

    fn follow_fixture(path: &[[f32; 3]], kind: Grid, name: &str) -> bool {
        let (mut w, mut room) = palm_fixture();
        assert!(room.installation().get("palm_station").is_none());
        w.set_combat_allowed(false);
        let mut grid = super::guide_grid(path);
        // Spawn level above the uphill bumper, then settle under gravity.
        if matches!(kind, Grid::OuterHill) { grid[1] += 0.19; }
        let mut keys = room.pins.clone();
        keys.extend(race_pages(grid[0], grid[2], 0., 0.).unwrap());
        room.swap(&mut w, &keys).unwrap();
        let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
        let h = w.spawn_vehicle_at_site("pilot".into(), "brz", "red", config, None, Some(grid)).unwrap();
        follow(w, room, h, path, kind, name)
    }

    #[test]
    fn regional_palm_station_braking_and_wheel_contact() {
        for (guide, kind, name) in [
            (station_guide(false), Grid::Station, "station-east"),
            (station_guide(true), Grid::Station, "station-west"),
            (parking_guide().to_vec(), Grid::Parking, "station-parking"),
        ] {
            drive_fixture(&resample(&guide), kind, name);
        }
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_parking_drive() {
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        assert!(drive(Path::new(&dir), &resample(parking_guide()), Grid::Parking, "station-parking"));
    }

    // Separate tests ensure a failed run never suppresses the other direction.
    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_avenue_drive_west() {
        drive_avenue(true, "avenue-west");
        fork::regional_palm_fork_beach_drive();
        fork::regional_palm_fork_strand_drive();
        turns::regional_palm_installed_turns();
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_avenue_drive_east() {
        drive_avenue(false, "avenue-east");
    }

    #[test]
    fn regional_coronado_avenue_approach_to_ninth() {
        let path = resample(&super::super::crossing::connector_guide("coronadoApproach"));
        assert!(path[0][0] > 7350. && path.last().unwrap()[0] < 4530.);
        drive_fixture(&path, Grid::Boulevard, "coronadoApproach");
    }

    #[test]
    fn regional_coronado_avenue_ninth_to_saturn() {
        let guide = super::super::crossing::connector_guide("coronadoEast");
        // Launch on the level 9th Street apron. Finish west of the Saturn
        // stop bar so the BRZ must brake and settle on the uphill approach.
        assert!((4520.0..=4529.0).contains(&guide[0][0]));
        assert!((6550.0..6556.14).contains(&guide.last().unwrap()[0]));
        assert!(guide.windows(2).all(|pair| pair[1][0] > pair[0][0]));
        drive_fixture(&resample(&guide), Grid::Boulevard, "coronadoEast");
    }

    #[test]
    fn regional_palm_coronado_left_turns() {
        for (lane, crossing) in [("greenBayLeft", 6977.22), ("nestorLeft", 7253.54)] {
            let guide = super::super::crossing::connector_guide(lane);
            let [x, _, z] = *guide.last().unwrap();
            assert!(guide[0][0] > crossing + 30. && guide[1][0] < guide[0][0]);
            assert!((x - crossing).abs() < 5. && z > 15500. && z > guide[guide.len()-2][2]);
            drive_fixture(&resample(&guide), Grid::CoronadoTurn, lane);
        }
    }

    #[test]
    fn regional_palm_saturn_realigned_approaches() {
        for lane in ["saturnSouth", "saturnNorth"] {
            let guide = super::super::crossing::connector_guide(lane);
            drive_fixture(&resample(&guide), Grid::Saturn, lane);
        }
    }

    #[test]
    fn regional_palm_exit4_turn_to_ninth() {
        let guide = super::super::crossing::connector_guide("exit4West");
        let approach = super::super::crossing::connector_guide("coronadoApproach");
        assert!(guide[0][2] < 14884.);
        assert!(guide.ends_with(&approach));
        assert!(guide[..guide.len()-approach.len()].iter()
            .any(|&[x,_,z]| x > 7370. && z > 15440.));
        drive_fixture(&resample(&guide), Grid::Exit4, "exit4West");
    }

    #[test]
    fn regional_palm_exit4_bridge_loop_and_both_mainlines() {
        for (name, grid) in CROSSING_DRIVES {
            let guide = super::super::crossing::connector_guide(name);
            let (start, end) = (guide[0], *guide.last().unwrap());
            match name {
                "coronadoOverWest" => assert!(start[0] > 7715. && end[0] < 7380.),
                "coronadoOverEast" => assert!(start[0] < 7380. && end[0] > 7715.),
                _ => {
                    assert_eq!(end[2] < start[2], name.ends_with("North"));
                    if name == "outerToNorth" {
                        // Outer starts at the signal below the bridge crest.
                        // Its lane must meet the same measured return and
                        // acceleration lane as the turn off Coronado Avenue.
                        let main = super::super::crossing::connector_guide("coronadoLoopNorth");
                        assert_eq!(guide.last(), main.last());
                        assert!((start[1] - 10.75).abs() < 0.01);
                        assert!((1.6..1.9).contains(&(start[1] - end[1])));
                        let low = guide.iter().map(|p| p[1]).reduce(f32::min).unwrap();
                        assert!((7.8..8.0).contains(&low));
                    } else if matches!(grid, Grid::CoronadoLoop) {
                        assert!(start[1] - end[1] > 5.);
                    }
                }
            }
            drive_fixture(&resample(&guide), grid, name);
        }
    }

    #[test]
    fn regional_palm_exit4_north_to_palm() {
        let guide = super::super::crossing::connector_guide("coronadoToPalm");
        assert!(guide[0][2] > 15475.);
        let end = guide.last().unwrap();
        assert!(end[2] < 14660. && end[0] < 7070.);
        drive_fixture(&resample(&guide), Grid::CoronadoLoop, "coronadoToPalm");
    }

    #[test]
    fn regional_palm_exit4_outer_hill_both_directions() {
        // Independent target heights across the soil crest. The car must
        // stay on all four wheels without touching any pavement.
        let mut line = [[7659.,10.77,15494.],[7659.,11.36,15504.],[7659.,11.99,15514.],
            [7659.,12.15,15520.],[7659.,11.68,15530.],[7659.,10.70,15540.],[7659.,9.64,15552.]];
        drive_fixture(&resample(&line), Grid::OuterHill, "outerHillSouth");
        line.reverse();
        drive_fixture(&resample(&line), Grid::OuterHill, "outerHillNorth");
    }

    #[test]
    fn regional_palm_exit4_northbound_turns_and_outer_road() {
        for (name, grid) in OUTER_DRIVES {
            let guide = resample(&super::super::crossing::connector_guide(name));
            let (start, end) = (guide[0], *guide.last().unwrap());
            if matches!(grid, Grid::OuterRoad) {
                assert!(start[2] > 15420. && start[2] < 15476. && end[2] < 14700.);
                assert!((end[0] - 7384.).abs() < 5.);
            } else {
                // Follow the ramp from the lower freeway, across the stop
                // line and into the correct side of the upper avenue.
                assert!(start[2] > 15800. && end[1] - start[1] > 5.);
                let west = name == "coronadoExitNorthWest";
                assert!(guide.iter().any(|&[x, y, z]| {
                    (15494.0..15504.).contains(&z) && y > 10.
                        && (x - 7715.8).abs() < 4. && (x < 7715.8) == west
                }));
                let lateral = (end[2] - 15475.615) * if west { -1. } else { 1. };
                assert!((1.7..8.4).contains(&lateral));
                assert!(if west { end[0] < 7450. } else { end[0] > 7760. });
            }
            drive_fixture(&guide, grid, name);
        }
    }

    fn connector(name: &str, grid: Grid) {
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        let path = resample(&super::super::crossing::connector_guide(name));
        assert!(drive(Path::new(&dir), &path, grid, name));
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_saturn_south() {
        connector("saturnSouth", Grid::Saturn);
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_saturn_north() {
        connector("saturnNorth", Grid::Saturn);
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_donax_east() {
        connector("donaxEast", Grid::Boulevard);
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_coronado_west() {
        connector("coronadoWest", Grid::Boulevard);
        connector("coronadoEast", Grid::Boulevard);
        connector("coronadoApproach", Grid::Boulevard);
        // Retain both older starts. Then drive the ramp, right turn and
        // westbound approach through Saturn to 9th with no further spawn.
        connector("exit4West", Grid::Exit4);
        connector("coronadoToPalm", Grid::CoronadoLoop);
        // Each center-pocket departure gets its own stock BRZ start.
        connector("greenBayLeft", Grid::CoronadoTurn);
        connector("nestorLeft", Grid::CoronadoTurn);
        // Exercise both decks, all four ramp movements and the frontage
        // road. Each guide runs continuously from a single stock BRZ spawn.
        for (name, grid) in CROSSING_DRIVES.into_iter().chain(OUTER_DRIVES) {
            connector(name, grid);
        }
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_south_ramp() {
        connector("southRamp", Grid::SouthRamp);
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_flyover_left() {
        connector("flyoverLeft", Grid::Flyover { left: true });
    }

    #[test]
    #[ignore = "Requires the verified private staging installation"]
    fn regional_palm_connector_drive_flyover_right() {
        // Exercise the same stop as the staging camera, then separately
        // keep the continuous run across the next sector to Main Street.
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        let path = resample(&super::NORTH.routes.flyover_right);
        assert!(drive(Path::new(&dir), &path, Grid::Flyover { left: false }, "flyoverRightMerge"));
        connector("flyoverRight", Grid::Flyover { left: false });
    }
}
