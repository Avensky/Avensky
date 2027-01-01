//! The Point Loma street pack is sparse west of Saturn. Ground under the
//! old road isn't guaranteed to exist, even where pavement was surveyed.
use super::{at, avenue, ribbon, Catalog, Faces, InteractionGroups, Result};
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Deserialize)]
pub(super) struct West {
    pub(super) sections: Vec<[f32; 8]>,
    #[serde(rename = "northSplits")]
    north_splits: Vec<super::Vertex>,
    // The fork and cross streets use the same triangles as the renderer.
    deck: Faces,
    soil: Faces,
    // Half-open rectangles in native cell space, [west,east,north,south].
    cut: Vec<[f64; 4]>,
    #[serde(rename = "armCuts")]
    arm_cuts: Vec<[f32; 5]>,
    pub(super) routes: std::collections::BTreeMap<String, Vec<super::Vertex>>,
    #[cfg(test)]
    pub(super) junctions: Vec<Junction>,
}

#[cfg(test)]
#[derive(Deserialize)]
pub(super) struct Junction {
    pub(super) x: f32,
    pub(super) y: f32,
    pub(super) z: f32,
    pub(super) north: f32,
    pub(super) south: f32,
    #[serde(rename = "approachGuides")]
    pub(super) approach_guides: Option<[Vec<super::Vertex>; 2]>,
}

pub(super) fn plan() -> &'static West {
    static PLAN: OnceLock<West> = OnceLock::new();
    PLAN.get_or_init(|| serde_json::from_str(include_str!("../../palmWest.json")).expect("Palm west"))
}

pub(super) fn replace_road(x: f64, z: f64) -> bool {
    plan().cut.iter().any(|&[w,e,n,s]| (w..e).contains(&x) && (n..s).contains(&z))
}

pub(super) fn bank(x: f32, mut y: f32, z: f32) -> f32 {
    if x > 6530. || !(14520.0..=14765.).contains(&z) { return y; }
    let p = plan();
    if let Some([_,h,_,n,s,..]) = at(&p.sections,x) && (n-2.0..=s+2.).contains(&z) {
        y = y.min(h-0.5);
    }
    for &[w,e,n,s,h] in &p.arm_cuts {
        if (w..=e).contains(&x) && (n..=s).contains(&z) { y = y.min(h); }
    }
    y
}

fn earth(p: &West) -> Faces {
    let mut faces = p.soil.clone();
    // Keep the braking window covered through bends and past a removed
    // deck-only tile. Dirt and pavement stay in separate material layers.
    ribbon(&mut faces, &p.sections, |[x,h,_,n,s,..]| [[x,h-0.65,n],[x,h-0.65,s]]);
    for (edge, direction) in [(3,-1.),(4,1.)] {
        ribbon(&mut faces, &p.sections, |row| {
            let [x,h,c,_,_,_,_,fall] = row;
            let z = row[edge];
            let y = h-(z-c).abs()*fall;
            [[x,y-0.09,z],[x,y-0.38,z+direction*8.]]
        });
    }
    faces
}

pub(super) fn install(
    catalog: &mut Catalog, groups: InteractionGroups, dirt: u128, pavement: u128,
) -> Result<()> {
    let p = plan();
    let mut faces = p.deck.clone();
    avenue(&mut faces, &p.sections, None, &p.north_splits);
    catalog.fill_crossing(&earth(p), groups, dirt, true).map_err(str::to_owned)?;
    catalog.add_deck(&faces, groups, pavement).map_err(str::to_owned)
}
