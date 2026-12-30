//! Run the authored route with the stock truck and the live page manager.
//! After admission the driver can change only ignition, pedals and steering.
use super::*;
use crate::physics::{PhysicsWorld, SIMULATION_DT as DT};
use crate::world::regional_mixed_room::{self as regional, MixedRing, MixedRoom, work_fleet::BAJA};
use sha2::{Digest, Sha256};

const MPH: f32 = 0.44704;

#[derive(serde::Deserialize)]
struct Route {
    guide: Vec<Vertex>,
    markers: Vec<(usize, String)>,
}

// Start at the authenticated Garage handoff, merge left along Palm,
// turn south onto 16th and cross Donax in the same continuous drive.
fn approach() -> Vec<Vertex> {
    let [x, h, z, _] = work_departure().unwrap();
    let mut points = vec![[x, h, z]];
    for &[sx, sy, sz] in avenue_guide(true) {
        if sx < x - 1. && sx > 5954. {
            let t = ((x - sx) / 80.).min(1.);
            points.push([sx, sy, z + t * (sz - z)]);
        }
    }
    for step in 0..=24 {
        let a = std::f32::consts::FRAC_PI_2 * step as f32 / 24.;
        points.push([5953. - 17.5 * a.sin(), 5.4, 14669.9 - 17.5 * a.cos()]);
    }
    points.extend([
        [5935.5, 4.8, 14719.],
        [5932.5, 4.9, 14765.],
        [5931.4, 5.1, 14809.],
        [5932., 5.26, 14842.8],
    ]);
    points
}

fn distance(a: Vertex, b: Vertex) -> f32 {
    (a[0] - b[0]).hypot(a[2] - b[2])
}

#[derive(Clone, Copy, Debug, Default)]
struct Jump {
    mph: f32,
    flight: usize,
    contact: usize,
    recovery: usize,
    compression_mm: f32,
}

fn drive(mut w: PhysicsWorld, mut room: MixedRoom, from_palm: bool) {
    let route: Route = serde_json::from_str(include_str!("../../../bajaTrail.json")).unwrap();
    let mut points = if from_palm { approach() } else { Vec::new() };
    let entry = points.len();
    points.extend(&route.guide);
    let mut path = vec![points[0]];
    let mut stations = vec![0_f32];
    let mut offsets = vec![0_f32];
    for ab in points.windows(2) {
        let length = distance(ab[0], ab[1]);
        assert!(length > 0. && length.is_finite());
        let start = *stations.last().unwrap();
        let count = (length * 2.).ceil() as usize;
        for k in 1..=count {
            let t = k as f32 / count as f32;
            path.push(std::array::from_fn(|j| {
                ab[0][j] + t * (ab[1][j] - ab[0][j])
            }));
            stations.push(start + t * length);
        }
        offsets.push(start + length);
    }
    let markers = |name: &str| {
        route
            .markers
            .iter()
            .filter_map(|(i, kind)| (kind == name).then(|| offsets[entry + *i]))
            .collect::<Vec<_>>()
    };
    let jumps = markers("jump");
    assert_eq!(jumps.len(), 2);
    let turn = markers("turn")[0];
    let dunes = markers("dunes")[0];
    let end = *stations.last().unwrap();
    assert!(jumps[0] < jumps[1] && jumps[1] < turn && turn < dunes && dunes < end);
    let mut index = 0;
    w.set_combat_allowed(false);
    let h = if from_palm {
        room.spawn_palm_vehicle(&mut w, "pilot", BAJA, "red")
            .unwrap()
    } else {
        index = stations.iter().position(|&s| s >= 4.).unwrap();
        let [x, y, z] = path[index];
        let config = regional::palm_vehicle_config(BAJA).unwrap();
        let mut keys = room.pins.clone();
        keys.extend(
            regional::race_window(x, z, 0., 0., true, regional::footprint(&config)).unwrap(),
        );
        room.swap(&mut w, &keys).unwrap();
        w.spawn_vehicle_at_site(
            "pilot".into(),
            BAJA,
            "red",
            config,
            None,
            Some([x, y, z, 0.]),
        )
        .unwrap()
    };
    let c = w.vehicles["pilot"].config;
    let mut stats = [Jump::default(); 2];
    let (mut air, mut longest, mut stopped, mut progress_tick) = (0, 0, 0, 0);
    let mut max_error = 0_f32;
    let mut reserve = c.suspension_max_length;
    let mut traveled = 0_f32;
    let mut min_up = 1_f32;
    for tick in 1..=(180. / DT) as usize {
        let body = &w.bodies[h];
        let p = *body.translation();
        let f = body.rotation() * Vector::z();
        let speed = body.linvel().x.hypot(body.linvel().z);
        let delta = |i: usize| (path[i][0] - p.x).hypot(path[i][2] - p.z);
        let best = (index..(index + 10).min(path.len()))
            .min_by(|&a, &b| delta(a).total_cmp(&delta(b)))
            .unwrap();
        if best > index {
            progress_tick = tick;
        }
        index = best;
        let s = stations[index];
        let remaining = end - s;
        let trail = s - offsets[entry];
        let error = delta(index);
        max_error = max_error.max(error);
        assert!(
            error < 3.5 && tick - progress_tick < (8. / DT) as usize,
            "Baja tracking at {trail:.1} m, offset {error:.2}, speed {:.1} MPH, jumps {stats:?}",
            speed / MPH
        );
        // Coast down for the U-turn, then brake progressively to a stop
        // within the finish apron, clear of through traffic on Donax.
        let cruise = if trail < 0. {
            let bend = (p.x - 5937.).hypot(p.z - 14661.);
            (5_f32.powi(2) + 4. * (bend - 26.).max(0.)).sqrt().min(12.)
        } else if s < dunes {
            ((25. * MPH).powi(2) + 4. * (turn - s - 7.).max(0.))
                .sqrt()
                .min(41. * MPH)
        } else {
            35. * MPH
        };
        let goal = cruise.min((3.2 * (remaining - 7.).max(0.)).sqrt().max(2.));
        let stop = remaining < 5.5;
        let hold = tick < (1.5 / DT) as usize || stop;
        let lookahead = 2. + 0.64 * speed;
        let mut j = index;
        while j + 1 < path.len() && stations[j] < s + lookahead {
            j += 1;
        }
        let (dx, dz) = (path[j][0] - p.x, path[j][2] - p.z);
        let side = dx * f.z - dz * f.x;
        let ahead = dx * f.x + dz * f.z + c.wheelbase() * 0.5;
        let car = w.vehicles.get_mut("pilot").unwrap();
        car.powertrain.engine_requested = true;
        car.throttle = if hold {
            0.
        } else {
            (0.52 * (goal - speed)).clamp(0., 1.)
        };
        car.brake = if hold {
            1.
        } else {
            (0.34 * (speed - goal)).clamp(0., 1.)
        };
        car.handbrake = if stop && speed < 0.5 { 1. } else { 0. };
        car.steer = if stop {
            0.
        } else {
            (-(2. * c.wheelbase() * side).atan2((side * side + ahead * ahead).max(0.25))
                / c.max_steer_angle)
                .clamp(-1., 1.)
        };
        assert!(
            room.before_step(&mut w),
            "Baja page failure at {trail:.1} m"
        );
        w.step(DT);
        let pose = *w.bodies[h].position();
        room.after_step(&mut w);
        assert!(
            !room.halted && *w.bodies[h].position() == pose,
            "Baja recovery at {trail:.1} m, speed {:.1} MPH, air {air}, jumps {stats:?}",
            speed / MPH
        );
        traveled += (pose.translation.x - p.x).hypot(pose.translation.z - p.z);
        min_up = min_up.min((pose.rotation * Vector::y()).y);
        let wheels = &w.wheels[&h];
        assert_eq!(wheels.len(), 4);
        let grounded = wheels.iter().filter(|v| v.grounded).count();
        air = if grounded == 0 { air + 1 } else { 0 };
        longest = longest.max(air);
        let mut peak = 0_f32;
        for wheel in wheels {
            assert!(wheel.normal_force.is_finite() && wheel.normal_force >= 0.);
            assert!((0.0..=c.suspension_max_length).contains(&wheel.compression));
            peak = peak.max(wheel.compression);
        }
        reserve = reserve.min(c.suspension_max_length - peak);
        for (jump, &lip) in stats.iter_mut().zip(&jumps) {
            if !(-8.0..=45.).contains(&(s - lip)) {
                continue;
            }
            if jump.flight == 0 && air > 0 {
                jump.mph = speed / MPH;
            }
            jump.flight = jump.flight.max(air);
            jump.contact = if jump.flight > 0 && grounded == 4 {
                jump.contact + 1
            } else {
                0
            };
            jump.recovery = jump.recovery.max(jump.contact);
            if jump.flight > 0 && grounded > 0 {
                jump.compression_mm = jump.compression_mm.max((peak - c.suspension_sag) * 1000.);
            }
        }
        stopped = if stop && speed < 0.15 && grounded == 4 {
            stopped + 1
        } else {
            0
        };
        if stopped >= (1. / DT) as usize {
            break;
        }
    }
    let remaining = end - stations[index];
    println!(
        "Baja from_palm={from_palm} traveled_m={traveled:.1} remaining_m={remaining:.1} error_m={max_error:.2} longest_air_ticks={longest} up={min_up:.3} reserve_mm={:.1} jumps={stats:?}",
        reserve * 1000.
    );
    assert!(stopped >= (1. / DT) as usize && remaining <= 6. && traveled > end - 12.);
    assert!(longest as f32 * DT < 0.8 && min_up > 0.90 && reserve > 0.003);
    for jump in stats {
        assert!((35.0..=42.0).contains(&jump.mph), "takeoff {jump:?}");
        assert!(
            jump.flight >= 3 && jump.recovery >= 12 && jump.compression_mm > 15.,
            "{jump:?}"
        );
    }
}

#[test]
fn baja_trail_powers_over_both_jumps() {
    // Same authored triangles and streaming limits as the installed road.
    let (dir, pin, _) = regional::tests::fixture(false);
    let (mut w, mut room) = open(&dir, &pin).unwrap();
    let bytes = std::fs::read(dir.join("collision.bin")).unwrap();
    std::fs::remove_dir_all(dir).unwrap();
    let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
    let mut catalog = Catalog::decode_paged(
        &bytes,
        Sha256::digest(&bytes).into(),
        groups,
        crate::loose_surface::Surface::Dirt as u128,
        crate::weather::pavement::PAVEMENT_TAG,
    )
    .unwrap();
    install(&mut catalog, groups).unwrap();
    room.swap(&mut w, &Default::default()).unwrap();
    room.ring = MixedRing::new(catalog);
    room.ring.enable_free_drive();
    room.race = true;
    drive(w, room, false);
}

#[test]
#[ignore = "Requires the pinned private Palm installation"]
fn baja_palm_to_trail() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let (w, room) = open(std::path::Path::new(&dir), POINT_LOMA_MANIFEST).unwrap();
    assert!(room.race && !room.halted);
    drive(w, room, true);
}
