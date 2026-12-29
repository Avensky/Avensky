//! The I-5 carriageways, Palm overpass and existing northbound entrance
//! cross in plan only. The two through roads stay below the Palm slab.
use super::{Catalog, Result};
use rapier3d::prelude::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct Crossing {
    south: Vec<[f32; 3]>,
    north: Vec<[f32; 3]>,
    // x, crest Y, crest Z, north/south edges, median edges, crossfall.
    stations: Vec<[f32; 8]>,
    // x, road height, center Z, half-width in Z.
    flyover: Vec<[f32; 4]>,
    low: Vec<[f32; 4]>,
    // The southbound merge uses the signed transverse vector (dx, dz).
    #[serde(rename = "lowJoin")]
    low_join: Vec<[f32; 5]>,
    bike: Vec<[f32; 3]>,
    piers: Vec<[f32; 4]>,
    banks: Faces,
}

fn plan() -> Crossing {
    serde_json::from_str(include_str!("../palmCrossing.json")).expect("Palm crossing profile")
}

fn ease(t: f64) -> f64 {
    let t = t.clamp(0., 1.);
    t * t * (3. - 2.*t)
}

// Retain the upper connector and the I-5 cut outside the new pavement.
pub(super) fn grade(x: f64, y: f64, z: f64, road: bool) -> f64 {
    if !(6958.0..=7155.0).contains(&x) || !(14500.0..=14900.0).contains(&z) { return y; }
    if !road {
        // Set the bank back from the through lanes. Ease back into the
        // untouched survey on the west side of the abutment.
        let cut = ease((x-7029.)/14.) * ease((z-14559.)/16.) * ease((7110.-x)/12.);
        return y - cut*(y-1.95).max(0.);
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

// Limits follow existing cell seams at Saturn, the off-ramp approach
// and the handoff to the original single-lane upper connector.
fn replace_road(x: f64, y: f64, z: f64) -> bool {
    let north = if x < 6915.635 { 14635.387 } else { 14645.387 };
    let south = if x < 6535.635 { 14685.387 } else { 14705.387 };
    ((6515.635..6935.635).contains(&x) && (north..south).contains(&z))
        || ((6985.63..=7015.64).contains(&x) && (14655.38..=14667.15).contains(&z)
            && (10.0..=11.1).contains(&y))
}

fn at<const N: usize>(rows: &[[f32; N]], x: f32) -> Option<[f32; N]> {
    let i = rows.partition_point(|r| r[0] < x).max(1);
    let (a, b) = (rows.get(i-1)?, rows.get(i)?);
    if x < a[0] || x > b[0] { return None; }
    let t = (x-a[0]) / (b[0]-a[0]);
    Some(std::array::from_fn(|k| a[k]+(b[k]-a[k])*t))
}

// Native dirt can run up to the old retaining wall or the upper deck.
// Lower only affected vertices, including a margin around path shoulders.
fn bank(p: &Crossing, x: f32, mut y: f32, z: f32) -> f32 {
    if !(6515.6..=7238.).contains(&x) || !(14630.0..=14894.).contains(&z)
        || (x >= 6915.635 && z < 14645.387)
    {
        return y;
    }
    if x <= 6935.635 && let Some([_, h, _, n, s, ..]) = at(&p.stations, x)
        && (n-1.5..=s+1.5).contains(&z)
    {
        y = y.min(h-0.38);
    }
    for branch in [&p.flyover, &p.low] {
        if let Some([_, h, center, half]) = at(branch, x) && (center-z).abs() <= half+4. {
            y = y.min(h-0.38);
        }
    }
    if let Some([_, h, center]) = at(&p.bike, x) {
        if (center-z).abs() <= 5.5 { y = y.min(h-0.38); }
        // Match palmEarth and the gravel slope under the upper connector.
        if x <= 7015.635 && z >= center && z <= (14701.+0.25*(x-6935.635)).min(14712.) {
            let fall = ((z-center-2.85)/15.15).clamp(0.,1.);
            y = y.min(h-0.38-(h-1.88)*fall);
        }
    }
    if let Some([_, h, center, ..]) = at(&p.low_join, x) && (center-z).abs() <= 7.15 {
        y = y.min(h-0.38);
    }
    y
}

fn ribbon<const N: usize>(
    faces: &mut Faces, rows: &[[f32; N]], edges: impl Fn([f32; N]) -> [Vertex; 2],
) {
    for pair in rows.windows(2) {
        let [a, b] = edges(pair[0]);
        let [d, c] = edges(pair[1]);
        quad(faces, a, b, c, d);
    }
}

fn decks(p: &Crossing) -> Faces {
    let mut faces = vec![];
    for w in p.stations.windows(2) {
        let [mut a, b] = [w[0], w[1]];
        // At the fork the outer three lanes continue on the two ramps.
        if a[0] == p.flyover[0][0] { a[4] = p.flyover[0][2] - p.flyover[0][3]; }
        let point = |[x,y,center,_,_,_,_,fall]: [f32;8], z:f32| [x,y-(z-center).abs()*fall,z];
        for (i,j) in [(3,2), (2,4)] {
            quad(&mut faces, point(a,a[i]), point(a,a[j]), point(b,b[j]), point(b,b[i]));
        }
    }
    for branch in [&p.flyover, &p.low] {
        ribbon(&mut faces, branch, |[x,y,z,h]| [[x,y,z-h],[x,y,z+h]]);
    }
    ribbon(&mut faces, &p.low_join, |[x,y,z,dx,dz]| [[x-dx,y,z-dz],[x+dx,y,z+dz]]);
    ribbon(&mut faces, &p.bike, |[x,y,z]| [[x,y,z-1.5],[x,y,z+1.5]]);
    for lane in [&p.south, &p.north] {
        ribbon(&mut faces, lane, |[z,x,y]| [[x-8.95,y,z],[x+8.95,y,z]]);
    }
    faces
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let layout = plan();
    catalog.grade_crossing(|x,y,z,road| {
        let h = grade(x,y,z,road);
        if road { h } else { bank(&layout, x as f32, h as f32, z as f32).into() }
    }, replace_road).map_err(str::to_owned)?;
    catalog.fill_crossing(&layout.banks, groups, crate::loose_surface::Surface::Dirt as u128)
        .map_err(str::to_owned)?;
    catalog.add_deck(&decks(&layout), groups, crate::weather::pavement::PAVEMENT_TAG)
        .map_err(str::to_owned)
}

// Fixed hardware is registered before the normal structural inventory is
// captured. It never participates in the tagged pavement support rays.
pub(super) fn structures(w: &mut super::PhysicsWorld, groups: InteractionGroups) {
    let p = plan();
    let mut fixed = |center: Vector<f32>, angle: f32, shape: ColliderBuilder| {
        let body = w.bodies.insert(RigidBodyBuilder::fixed().translation(center)
            .rotation(vector![0.,0.,angle]).build());
        w.colliders.insert_with_parent(shape.collision_groups(groups).build(), body, &mut w.bodies);
    };
    for [x,z,radius,top] in p.piers {
        let bottom = if (z-14659.5).abs() < 2.2 { 11.4 } else { 1.8 };
        fixed(vector![x,(top+bottom)*0.5,z], 0., ColliderBuilder::cylinder((top-bottom)*0.5, radius));
    }
    for rows in p.stations.windows(2) {
        let [a,b] = [rows[0],rows[1]];
        if a[0] < 7015.635 || b[0] > 7128. { continue; }
        let (x,y) = ((a[0]+b[0])*0.5, (a[1]+b[1])*0.5);
        let (dx,dy) = (b[0]-a[0], b[1]-a[1]);
        let half = dx.hypot(dy)*0.5;
        fixed(vector![x,y-0.58,a[2]], dy.atan2(dx), ColliderBuilder::cuboid(half,0.32,12.));
        fixed(vector![x,y-0.08,a[2]], dy.atan2(dx), ColliderBuilder::cuboid(half,0.20,2.04));
    }
}

#[cfg(test)]
mod tests;
