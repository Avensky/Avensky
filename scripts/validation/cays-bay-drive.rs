use super::*;
use crate::world::regional_mixed_room::{footprint, race_window};

#[derive(serde::Deserialize)]
struct BayRepair {
    version: u8,
    rows: Vec<[f32; 9]>,
    runouts: BayGuides,
}

#[derive(serde::Deserialize)]
struct BayGuides {
    inner: Vec<[f32; 3]>,
    outer: Vec<[f32; 3]>,
}

fn fitted_guide(repair: &BayRepair, column: usize, tails: &[[f32; 3]]) -> Vec<[f32; 3]> {
    let mut guide = tails[..4].to_vec();
    guide.extend(repair.rows.iter().map(|r| [
        (r[column] + r[column+2]) * 0.5,
        (r[column+1] + r[column+3]) * 0.5,
        r[0],
    ]));
    guide.extend_from_slice(&tails[4..]);
    guide
}

fn check_bay_lane(lane: &str) {
    let dir = std::path::PathBuf::from(std::env::var("AVENLAB_PALM_TEST_DIR").unwrap());
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("src/world/caysBayCrossings.json");
    let repair: BayRepair = serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
    assert_eq!(repair.version, 2);
    assert_eq!(repair.rows.len(), 712);
    assert!(repair.rows.iter().flatten().all(|v| v.is_finite()));
    assert!(repair.rows.windows(2).all(|r| r[0][0] > r[1][0]));
    let south = repair.rows.first().unwrap()[0];
    let north = repair.rows.last().unwrap()[0];
    assert!(south > 10744. && north < 9421., "Both crossings and the Cays overlap must be exercised");
    assert_eq!(repair.runouts.inner.len(), 10);
    assert_eq!(repair.runouts.outer.len(), 10);
    let inner_guide = fitted_guide(&repair, 1, &repair.runouts.inner);
    let outer_guide = fitted_guide(&repair, 3, &repair.runouts.outer);
    for (inner, outer) in inner_guide.iter().zip(&outer_guide) {
        assert!(inner.iter().chain(outer).all(|v| v.is_finite()));
        assert!((inner[2] - outer[2]).abs() < 0.05 && outer[0] > inner[0] + 1.5,
            "Each northbound lane needs its own registered guide");
    }
    let guide = if lane == "inner" { inner_guide } else { outer_guide };
    let column = if lane == "inner" { 1 } else { 3 };
    for row in &repair.rows {
        let pair = guide.windows(2).find(|p| p[0][2] >= row[0] && row[0] >= p[1][2])
            .expect("Every installed section must intersect the guide");
        let t = (row[0] - pair[0][2]) / (pair[1][2] - pair[0][2]);
        let sample = |axis: usize| pair[0][axis] + t * (pair[1][axis] - pair[0][axis]);
        let x = (row[column] + row[column+2]) * 0.5;
        let y = (row[column+1] + row[column+3]) * 0.5;
        assert!((x - sample(0)).abs() < 0.01 && (y - sample(1)).abs() < 0.01,
            "The guide must traverse the actual physical lane's middle at each corrected cross-section");
    }
    // Include an entire car on the original roadway before and after the
    // geometry. The last four metres are used by the ordinary brake/park pilot.
    assert!(guide.first().unwrap()[2] >= south + 7. && guide.last().unwrap()[2] <= north - 11.,
        "Both corrected ends need stock-road lead-in and runout");
    assert!(guide.windows(2).all(|r| r[0][2] > r[1][2]));
    let path = resample(&guide);
    let (mut world, mut room) = open(&dir, POINT_LOMA_MANIFEST).unwrap();
    assert!(room.race);
    let installed = room.installation()["cays_bay_repair"] == 2;
    let state = if installed { "candidate" } else { "baseline" };
    let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    let mut supported = [0; 3];
    let mut tested = [0; 3];
    let mut highway = [0; 3];
    let mut budget_holds = 0;
    let mut unreviewed = 0;
    let mut rejected = 0;
    let mut distance = 0_f32;
    for (i, &p) in path.iter().enumerate() {
        let a = path[i.saturating_sub(1)];
        let b = path[(i+1).min(path.len()-1)];
        let forward = vector![b[0]-a[0], 0., b[2]-a[2]];
        distance += (p[0]-a[0]).hypot(p[2]-a[2]);
        let keys = race_pages(p[0], p[2], 0., 0.).expect("Cays lane left regional frame");
        let phase = if p[2] > south { 0 } else if p[2] < north { 2 } else { 1 };
        tested[phase] += 1;
        // Exercise full normal braking interest at 55 mph, in the actual
        // lane direction, independently of the cautious physical BRZ replay.
        let velocity = forward.normalize() * 24.5872;
        let mut braking = race_window(p[0], p[2], velocity.x, velocity.z, true, footprint(&config))
            .expect("Cays braking window left the regional frame");
        if braking.iter().all(|&key| room.ring.has_reviewed_tile(key)) {
            braking.extend(&room.pins);
            if room.ring.room_fits(&braking, room.reserve) {
                if !braking.is_subset(&room.active) {
                    room.swap(&mut world, &braking).expect("Reviewed Cays braking pages must cook");
                }
                highway[phase] += 1;
            } else {
                budget_holds += 1;
            }
        }
        if keys.iter().any(|&key| !room.ring.has_reviewed_tile(key)) {
            unreviewed += 1;
            continue;
        }
        match probe(&mut world, &mut room, config, p, forward) {
            Ok(()) => supported[phase] += 1,
            Err("page unavailable" | "outside region") => panic!("A reviewed native footprint could not load"),
            Err(reason) => {
                if rejected == 0 {
                    // This diagnostic stays in the private temporary log.
                    println!("Cays bay {lane} first rejected at {distance:.2}m {p:?}: {reason}");
                }
                rejected += 1;
            }
        }
    }
    println!("CaysBay {state} lane={lane} samples={} before={} inside={} after={} rejected={rejected} unreviewed={unreviewed}",
        path.len(), supported[0], supported[1], supported[2]);
    println!("CaysBay braking state={state} lane={lane} mph=55 before={}/{} inside={}/{} after={}/{} budget_holds={budget_holds}",
        highway[0], tested[0], highway[1], tested[1], highway[2], tested[2]);
    assert!(installed, "The complete Cays crossing surface must be active");
    assert_eq!(supported.iter().sum::<usize>(), path.len(), "Every stationary pose needs four native tire contacts");
    assert!(supported.iter().all(|n| *n > 10) && distance > 1450.);
    world.set_combat_allowed(false);
    let handle = room.spawn_staging_grid(&mut world, "pilot", "brz", "red", super::super::super::guide_grid(&path))
        .expect("Normal staging-grid admission on existing roadway");
    let label = format!("cays-bay-{lane}");
    assert!(follow(world, room, handle, &path, Grid::CaysBay, &label),
        "The stock BRZ must cross both pavement joins, brake and hold position on the existing road");
    assert_eq!(highway, tested, "All three phases need the full 55 mph braking-interest envelope");
    println!("CaysBay passed lane={lane} length_m={distance:.2}");
}

#[test]
#[ignore = "Requires the verified pinned normal-room package and complete public correction"]
fn regional_cays_bay_repair_inner() { check_bay_lane("inner"); }

#[test]
#[ignore = "Requires the verified pinned normal-room package and complete public correction"]
fn regional_cays_bay_repair_outer() { check_bay_lane("outer"); }
