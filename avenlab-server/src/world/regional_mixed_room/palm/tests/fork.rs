//! Two continuous westbound runs through 9th, 8th and the Delaware split.
//! Only the steering path changes. The installed room supplies every contact.
use super::{drive, resample, Grid, Path};
use serde::Deserialize;

#[derive(Deserialize)]
struct West {
    sections: Vec<[f32; 8]>,
    routes: Turns,
}

#[derive(Deserialize)]
struct Turns {
    beach: Vec<[f32; 3]>,
    strand: Vec<[f32; 3]>,
}

#[derive(Deserialize)]
struct Coast {
    beach: Vec<[f32; 5]>,
    edge: Vec<[f32; 9]>,
}

#[derive(Deserialize)]
struct Medians {
    beds: Vec<Vec<[f32; 5]>>,
}

fn guide(beach: bool) -> Vec<[f32; 3]> {
    let west: West = serde_json::from_str(include_str!("../../../palmWest.json")).unwrap();
    let coast: Coast = serde_json::from_str(include_str!("../../../palmRainbow.json")).unwrap();
    let turn = if beach { &west.routes.beach } else { &west.routes.strand };
    // Approach in the chosen lane before 9th. The left lane is half a lane
    // from the median. The right branch keeps the existing BRZ guide offset.
    let offset = if beach { 3.3 + 3.55 * 0.5 } else { 8.6 };
    let lane = |&[x, y, center, _, _, _, _, fall]: &[f32; 8]| {
        [x, y - offset * fall, center - offset]
    };
    let entry = if beach { 4330. } else { turn[0][0] };
    let mut path: Vec<_> = west.sections.iter().rev()
        .filter(|p| p[0] <= 5000. && p[0] > entry).map(lane).collect();
    if beach {
        // The legacy beach guide enters from the median and ends on the
        // new dashed divider. Follow the other left without crossing the
        // solid line, then take the northern half of the receiving deck.
        for &[x, y, z] in turn.iter().filter(|p| p[0] <= entry) {
            let t = ((entry - x) / 32.).clamp(0., 1.);
            let shift = 1.65 * (-2. + t * t * (3. - 2. * t));
            path.push([x, y, z + shift]);
        }
        // Hold that lane at 7th, continuing west through the narrowing
        // at 3rd and stopping short of Seacoast.
        for &[x, y, north, south, _] in coast.beach.iter().rev().take_while(|p| p[0] >= 2940.) {
            let t = ((4189.635 - x) / 12.).clamp(0., 1.);
            path.push([x, y, (north + south) * 0.5 - 1.65 - 0.05 * t]);
        }
    } else {
        path.extend_from_slice(turn);
        // Retain the lane through the exact Palm West seam. Use the
        // installed northern Strand curb past 7th, not a line to the island.
        let end = turn.last().unwrap()[0];
        path.extend(west.sections.iter().rev().filter(|p| p[0] < end).map(lane));
        let [x, y, z] = *path.last().unwrap();
        let [lip, h, curb, ..] = coast.edge[0];
        assert_eq!(x, lip);
        let inset = z - curb;
        for &[u, v, w, dx, dz, ..] in coast.edge.iter().skip(1).take_while(|p| p[0] >= 4144.) {
            path.push([u - inset * dx, v + (y - h), w - inset * dz]);
        }
    }
    assert!(path[0][0] > 4900. && path.last().unwrap()[0] < if beach { 2960. } else { 4150. });
    for pair in path.windows(2) {
        let [a, b] = [pair[0], pair[1]];
        let step = a[0] - b[0];
        assert!(step > 0. && step <= 30.);
        assert!((b[1] - a[1]).abs() < 0.04 * step);
        assert!((b[2] - a[2]).abs() < 0.8 * step);
    }
    resample(&path)
}

#[test]
fn regional_palm_fork_guides_clear_the_actual_median() {
    let plan: Medians = serde_json::from_str(include_str!("../../../palmMedians.json")).unwrap();
    let left = guide(true);
    let right = guide(false);
    for path in [&left, &right] {
        assert!(path.windows(2).all(|p| (p[0][0]-p[1][0]).hypot(p[0][2]-p[1][2]) < 0.502));
        for &[x, _, z] in path {
            for bed in &plan.beds {
                if x < bed[0][0] || x > bed.last().unwrap()[0] { continue; }
                let i = bed.partition_point(|r| r[0] < x).max(1);
                let (a, b) = (bed[i-1], bed[i]);
                let t = (x-a[0]) / (b[0]-a[0]);
                let at = |k: usize| a[k] + (b[k]-a[k]) * t;
                assert!(z + 1.2 < at(2) || z - 1.2 > at(4), "median at {x} {z}");
            }
        }
    }
    let z = |path: &[[f32; 3]], x: f32| path.iter().find(|p| p[0] <= x).unwrap()[2];
    assert!((z(&left, 4548.) - z(&right, 4548.) - 3.55).abs() < 0.1);
    assert!(z(&left, 4200.) - z(&right, 4200.) > 60.);
    let west: West = serde_json::from_str(include_str!("../../../palmWest.json")).unwrap();
    for &[x, _, center, ..] in &west.sections {
        if (4330.0..=4368.0).contains(&x) {
            assert!((z(&left, x) - (center - 5.075)).abs() < 0.15);
        }
    }
    for &[x, _, divider] in &west.routes.beach {
        if x <= 4268. {
            assert!((z(&left, x) - (divider - 1.65)).abs() < 0.15);
        }
    }
}

#[test]
fn regional_palm_fork_beach_braking_and_wheel_contact() {
    super::drive_fixture(&guide(true), Grid::Fork, "forkBeach");
}

#[test]
#[ignore = "Requires the verified private staging installation"]
pub(super) fn regional_palm_fork_beach_drive() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    assert!(drive(Path::new(&dir), &guide(true), Grid::Fork, "forkBeach"));
}

#[test]
#[ignore = "Requires the verified private staging installation"]
pub(super) fn regional_palm_fork_strand_drive() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    assert!(drive(Path::new(&dir), &guide(false), Grid::Fork, "forkStrand"));
}
