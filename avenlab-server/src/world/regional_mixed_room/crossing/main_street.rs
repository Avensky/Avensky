//! Keep the auxiliary lane alongside the four northbound through lanes
//! until the Main Street diverge. Each panel includes the shared edge.
use super::{at, Catalog, Faces, InteractionGroups, Result};
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Deserialize)]
struct MainStreet {
    bridge: [f32; 2],
    slab: f32,
    // Z, through west/east/height, auxiliary west/east/height, through center.
    rows: Vec<[f32; 8]>,
    cut: Vec<[f64; 4]>,
    deck: Faces,
    soil: Faces,
    #[cfg(test)]
    route: Vec<super::Vertex>,
}

static MAIN: LazyLock<MainStreet> = LazyLock::new(||
    serde_json::from_str(include_str!("../../palmMain.json")).expect("Main Street auxiliary lane")
);

pub(super) fn replace_road(x: f64, z: f64) -> bool {
    (13205.387..14105.387).contains(&z) && (6880.0..7100.).contains(&x)
        && MAIN.cut.iter().any(|&[w,e,n,s]| (w..e).contains(&x) && (n..s).contains(&z))
}

pub(super) fn bank(x: f32, y: f32, z: f32) -> f32 {
    if (13205.387..=14105.387).contains(&z)
        && let Some([_,west,_,h,_,east,_,_]) = at(&MAIN.rows,z)
        && (west-2.0..=east+2.0).contains(&x)
    {
        let [north,south] = MAIN.bridge;
        if (north..=south).contains(&z) {
            // Leave clearance below the slab and taper away from
            // each abutment. The added embankment supplies the seat.
            let distance = (z-north).min(south-z).min(10.);
            y.min(h-MAIN.slab-0.2-0.55*distance)
        } else {
            y.min(h-0.4)
        }
    } else {
        y
    }
}

pub(super) fn install(
    catalog: &mut Catalog, groups: InteractionGroups, dirt: u128, pavement: u128,
) -> Result<()> {
    catalog.fill_crossing(&MAIN.soil, groups, dirt, true).map_err(str::to_owned)?;
    catalog.add_deck(&MAIN.deck, groups, pavement).map_err(str::to_owned)
}

#[cfg(test)]
pub(super) fn through() -> Vec<super::Vertex> {
    let [z,_,_,h,_,_,_,x] = MAIN.rows[0];
    let mut stations = vec![[z-5.,x-0.635,h]];
    stations.extend(MAIN.rows.iter().map(|&[z,_,_,h,_,_,_,x]| [z,x,h]));
    stations
}

#[cfg(test)]
pub(super) fn guide() -> &'static [super::Vertex] {
    // Stop with a 20 m reserve before the temporary end of the Exit 5B ramp.
    let end = MAIN.rows[0][0] + 20.;
    &MAIN.route[..MAIN.route.partition_point(|p| p[2] >= end)]
}

#[test]
fn regional_palm_auxiliary_lane_extends_to_the_main_street_exit() {
    let n = super::north_plan();
    let [z,_,_,_,w,e,h,_] = *MAIN.rows.last().unwrap();
    assert_eq!(n.entry[0], [z,w,e,h,h]);
    let route = guide();
    assert_eq!(route[0][2], z);
    assert!(z - route.last().unwrap()[2] >= 875.);
    for pair in route.windows(2) {
        let [a,b] = [pair[0],pair[1]];
        let [_,_,through,_,left,right,_,_] = at(&MAIN.rows,a[2]).unwrap();
        assert!(a[2] > b[2] && (a[1]-b[1]).abs() < 0.06*(a[2]-b[2]));
        // Where the pavement is shared, the old outside shoulder forms
        // part of the lane. After the split both tires must be on the ramp.
        assert!(a[0] > left && a[0] < right-1.4);
        if left > through { assert!(a[0] > left+1.4); }
    }
    let joined = super::connector_guide("flyoverRight");
    assert_eq!(joined.last(), route.last());
    let [x,y,z] = joined[joined.len() - route.len() - 1];
    assert!((x-route[0][0]).hypot(z-route[0][2]) < 16. && (y-route[0][1]).abs() < 0.1);
}

#[test]
fn regional_main_street_bank_clears_both_bridge_seats() {
    let [north,south] = MAIN.bridge;
    for (z,depth) in [(north-5.,0.4),(north,1.3),(north+5.,4.05),
                      (south-10.,6.8),(south,1.3),(south+5.,0.4)] {
        let [_,_,_,h,_,e,_,x] = at(&MAIN.rows,z).unwrap();
        assert!((bank(x,h,z) - (h-depth)).abs() < 0.001);
        assert_eq!(bank(x,h-10.,z), h-10.);
        assert_eq!(bank(e+3.,h,z), h);
    }
}
