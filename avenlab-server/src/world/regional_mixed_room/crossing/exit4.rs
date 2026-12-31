//! Southbound Exit 4 and its right turn onto westbound Coronado Avenue.
//! The generated deck and embankment are shared with the street renderer.
use super::{face_height, Catalog, Faces, InteractionGroups, Result, Vertex};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
pub(super) struct Exit {
    road: Faces,
    soil: Faces,
    #[cfg(test)]
    routes: BTreeMap<String, Vec<Vertex>>,
}

pub(super) fn load() -> Exit {
    serde_json::from_str(include_str!("../../palmExit4.json")).expect("Coronado Avenue exit")
}

#[cfg(test)]
pub(super) fn guide() -> Vec<Vertex> {
    load().routes.remove("exit4West").expect("Coronado Avenue west turn")
}

impl Exit {
    // This short-lived index is needed only while lowering the original
    // ground. Never move existing pavement or flatten the whole interchange.
    pub(super) fn terrain(&self) -> impl Fn(f32, f32, f32) -> f32 + '_ {
        let bin = |p: f32| (p / 20.).floor() as i32;
        let mut bins: BTreeMap<_, Vec<_>> = BTreeMap::new();
        for face in self.road.iter().chain(&self.soil) {
            let extent = |axis: usize| {
                let [a,b,c] = face.map(|p| p[axis]);
                bin(a.min(b).min(c)-0.001)..=bin(a.max(b).max(c)+0.001)
            };
            for i in extent(0) {
                for j in extent(2) {
                    bins.entry((i,j)).or_default().push(face);
                }
            }
        }
        move |x, y, z| {
            let Some(faces) = bins.get(&(bin(x),bin(z))) else { return y };
            // At a shared edge the lowest layer governs the cut, including
            // the soil backing beneath the running surface.
            faces.iter().filter_map(|f| face_height(f,x,z))
                .fold(y, |height, h| height.min(h-0.40))
        }
    }

    pub(super) fn install(
        &self, catalog: &mut Catalog, groups: InteractionGroups, dirt: u128, pavement: u128,
    ) -> Result<()> {
        catalog.fill_crossing(&self.soil, groups, dirt, true).map_err(str::to_owned)?;
        catalog.add_deck(&self.road, groups, pavement).map_err(str::to_owned)
    }
}

#[test]
fn regional_palm_exit4_preserves_ground_outside_the_ramp() {
    // Cross an index boundary with overlapping, sloped triangles.
    let test = Exit {
        road: vec![[[19.,8.,19.],[19.,8.,23.],[23.,8.,19.]]],
        soil: vec![[[19.,6.,19.],[19.,6.,23.],[23.,7.,19.]]],
        routes: BTreeMap::new(),
    };
    let trim = test.terrain();
    assert!((trim(20.,12.,20.)-5.85).abs()<0.001);
    assert_eq!(trim(20.,3.,20.), 3.);
    assert_eq!(trim(22.,12.,22.), 12.);
}
