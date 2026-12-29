//! The I-5 carriageways, Palm overpass and existing northbound entrance
//! cross in plan only. The two through roads stay below the Palm slab.
use super::{Catalog, Result};
use rapier3d::prelude::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct Crossing {
    palm: Vec<[f32; 2]>,
    south: Vec<[f32; 3]>,
    north: Vec<[f32; 3]>,
    banks: Faces,
}

fn plan() -> Crossing {
    serde_json::from_str(include_str!("../palmCrossing.json")).expect("Palm crossing profile")
}

fn ease(t: f64) -> f64 {
    let t = t.clamp(0., 1.);
    t * t * (3. - 2.*t)
}

// Adjust only the pre-existing isolated Palm pad, upper connector and
// mainline cut. Preserve the signed source and the original triangle IDs.
pub(super) fn grade(x: f64, y: f64, z: f64, road: bool) -> f64 {
    if !(6958.0..=7155.0).contains(&x) || !(14500.0..=14900.0).contains(&z) { return y; }
    if !road {
        // Set the bank back from the through lanes. Ease back into the
        // untouched survey on the west side of the abutment.
        let cut = ease((x-7029.)/14.) * ease((z-14559.)/16.) * ease((7110.-x)/12.);
        return y - cut*(y-1.95).max(0.);
    }
    let pad = (7005.63..=7015.64).contains(&x) && (14655.38..=14665.39).contains(&z);
    let apron = (6985.63..=6995.64).contains(&x) && (14665.38..=14667.15).contains(&z);
    if (pad || apron) && (10.0..=11.1).contains(&y) {
        return 11.47 + (x-7005.635)*0.006 - (z-14659.5).abs()*0.015;
    }
    if x <= 7118. && z <= 14694.5 && y > 4. && (x > 7040. || y > 12.) {
        return y + 5.3*ease((x-6958.)/82.)*ease((z-14500.)/82.);
    }
    y
}

type Vertex = [f32; 3];
type Faces = Vec<[Vertex; 3]>;
fn quad(faces: &mut Faces, a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
    faces.push([a,b,c]);
    faces.push([a,c,d]);
}

fn decks(p: &Crossing) -> Faces {
    let mut faces = vec![];
    for w in p.palm.windows(2) {
        // Retain the existing island on the main deck. Its north edge is
        // the south seam of the only strip needed across that cell.
        let edge = if w[0][0] == 7005.635 { 14655.387 } else { 14665.387 };
        let point = |[x,y]: [f32;2], z:f32| [x,y-(z-14659.5).abs()*0.015,z];
        let mut z = 14651.5;
        for end in [14655.387, 14659.5, 14665.387] {
            if end > edge { break; }
            quad(&mut faces, point(w[0], z), point(w[0], end), point(w[1], end), point(w[1], z));
            z = end;
        }
    }
    for lane in [&p.south, &p.north] {
        for w in lane.windows(2) {
            let point = |[z,x,y]: [f32;3], d:f32| [x+d,y,z];
            quad(&mut faces,point(w[0],-8.95),point(w[1],-8.95),point(w[1],8.95),point(w[0],8.95));
        }
    }
    faces
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let layout = plan();
    catalog.grade_crossing(grade).map_err(str::to_owned)?;
    catalog.fill_crossing(&layout.banks, groups, crate::loose_surface::Surface::Dirt as u128)
        .map_err(str::to_owned)?;
    catalog.add_deck(&decks(&layout), groups, crate::weather::pavement::PAVEMENT_TAG)
        .map_err(str::to_owned)
}

#[test]
fn regional_palm_separates_all_three_levels() {
    let profile = plan();
    assert_eq!(decks(&profile).len(), 86);
    assert!(profile.palm.windows(2).all(|w| (w[0][1]-w[1][1]).abs() < 0.05*(w[1][0]-w[0][0])));
    assert!(grade(7047., 13.6, 14651.5, true) - 11.8 - 0.9 > 5.);
    assert!(grade(7035., 15., 14659., true) - 11.8 - 0.9 > 5.);
    assert_eq!(grade(7055., 2.5, 14635., true), 2.5);
    assert!(grade(7050., 6.4, 14675., false) < 2.);
    assert_eq!(grade(6990., 4.1, 14510., true), 4.1);
    assert!((grade(6990., 10.95, 14665.387, true)-11.29).abs() < 0.01);
    assert_eq!(grade(6927., 10.8, 14649., true), 10.8);
}
