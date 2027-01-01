//! Crowned side streets meet the ends of the existing Palm junctions.
//! A linking avenue uses the same sections with the horizontal axes swapped.
use super::{at, ribbon, Catalog, Faces, InteractionGroups, Result, Vertex};
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Deserialize)]
struct Street {
    // Increasing Z (or X), center X (or Z), height, half-width, crossfall.
    rows: Vec<[f32; 5]>,
}

#[derive(Deserialize)]
pub(super) struct Streets {
    roads: Vec<Street>,
    #[serde(default)]
    links: Vec<Street>,
    cut: Vec<[f64; 4]>,
    #[cfg(test)]
    pub(super) routes: std::collections::BTreeMap<String, Vec<Vertex>>,
}

pub(super) fn plan() -> &'static Streets {
    static PLAN: OnceLock<Streets> = OnceLock::new();
    PLAN.get_or_init(|| serde_json::from_str(include_str!("../../palmStreets.json")).expect("Palm streets"))
}

impl Streets {
    fn sections(&self) -> impl Iterator<Item = (&Street, bool)> {
        self.roads.iter().map(|s| (s, false)).chain(self.links.iter().map(|s| (s, true)))
    }
}

pub(super) fn replace_road(x: f64, z: f64) -> bool {
    plan().cut.iter().any(|&[w,e,n,s]| (w..e).contains(&x) && (n..s).contains(&z))
}

pub(super) fn bank(x: f32, mut y: f32, z: f32) -> f32 {
    if !(4480.0..=7371.).contains(&x) || !(14200.0..=15530.).contains(&z) { return y; }
    for (street, east) in plan().sections() {
        let (station, lateral) = if east { (x,z) } else { (z,x) };
        if let Some([_, center, h, half, _]) = at(&street.rows, station)
            && (center - lateral).abs() <= half + 3.
        {
            y = y.min(h - 0.58);
        }
    }
    y
}

fn point(east: bool, station: f32, x: f32, y: f32) -> Vertex {
    if east { [station,y,x] } else { [x,y,station] }
}

pub(super) fn install(
    catalog: &mut Catalog, groups: InteractionGroups, dirt: u128, pavement: u128,
) -> Result<()> {
    let mut road = Faces::new();
    let mut soil = Faces::new();
    for (street, east) in plan().sections() {
        let p = |s,x,y| point(east,s,x,y);
        ribbon(&mut soil, &street.rows, |[s,c,y,w,_]| [p(s,c-w,y-0.60),p(s,c+w,y-0.60)]);
        for d in [-1.,1.] {
            ribbon(&mut road, &street.rows, |[s,c,y,w,g]| {
                let middle = p(s,c,y);
                let edge = p(s,c+d*w,y-w*g);
                if d < 0. { [edge,middle] } else { [middle,edge] }
            });
            ribbon(&mut soil, &street.rows, |[s,c,y,w,g]| {
                let edge = y-w*g;
                [p(s,c+d*w,edge-0.09),p(s,c+d*(w+5.),edge-0.38)]
            });
        }
    }
    catalog.fill_crossing(&soil, groups, dirt, true).map_err(str::to_owned)?;
    catalog.add_deck(&road, groups, pavement).map_err(str::to_owned)
}

#[test]
fn regional_palm_street_rows_and_guides_follow_the_ground() {
    for (street,east) in plan().sections() {
        assert!(street.rows.len() >= 2);
        for pair in street.rows.windows(2) {
            let [s,c,h,w,g] = pair[0];
            let [t,d,k,_,_] = pair[1];
            assert!(t > s && (k-h).abs() < (t-s).hypot(d-c)*0.06);
            assert!(w >= 3. && (0.0..=0.04).contains(&g));
            let [x,_,z] = point(east,s,c,h);
            assert!(bank(x,h,z) <= h-0.57);
        }
    }
    for name in ["saturnNorth","saturnSouth","donaxEast","coronadoWest","coronadoEast"] {
        let guide = &plan().routes[name];
        assert!(guide.len() > 40);
        for pair in guide.windows(2) {
            let [a,b] = [pair[0],pair[1]];
            assert!((a[1]-b[1]).abs() < (a[0]-b[0]).hypot(a[2]-b[2])*0.06);
        }
    }
}
