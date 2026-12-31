//! Exit 4, the Coronado Avenue overpass and its I-5 connections.
//! The street renderer and collision pages share the generated geometry.
use super::{face_height, Catalog, Faces, InteractionGroups, Result, Vertex};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
pub(super) struct Exit {
    road: Faces,
    soil: Faces,
    #[serde(default)]
    walls: Faces,
    #[cfg(test)]
    routes: BTreeMap<String, Vec<Vertex>>,
}

pub(super) fn load() -> Exit {
    serde_json::from_str(include_str!("../../palmExit4.json")).expect("Coronado Avenue exit")
}

#[cfg(test)]
pub(super) fn guide(name: &str) -> Option<Vec<Vertex>> {
    load().routes.remove(name)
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
        catalog.add_deck(&self.road, groups, pavement).map_err(str::to_owned)?;
        catalog.add_walls(&self.walls, groups, crate::loose_surface::Surface::Firm as u128).map_err(str::to_owned)
    }
}

#[test]
fn regional_palm_exit4_preserves_ground_outside_the_ramp() {
    // Cross an index boundary with overlapping, sloped triangles.
    let test = Exit {
        road: vec![[[19.,8.,19.],[19.,8.,23.],[23.,8.,19.]]],
        soil: vec![[[19.,6.,19.],[19.,6.,23.],[23.,7.,19.]]],
        walls: vec![],
        routes: BTreeMap::new(),
    };
    let trim = test.terrain();
    assert!((trim(20.,12.,20.)-5.85).abs()<0.001);
    assert_eq!(trim(20.,3.,20.), 3.);
    assert_eq!(trim(22.,12.,22.), 12.);
}

#[test]
fn regional_palm_exit4_preserves_clearance_over_the_freeway_and_both_returns() {
    use super::super::{native_pavement, race_pages, tests::palm_fixture};
    use rapier3d::prelude::*;

    let exit = load();
    let (mut world, mut room) = palm_fixture();
    // Sample the same XZ from above the bridge and inside its opening.
    // The lower ray must first hit pavement, never a bank or the upper deck.
    let z = 15472.;
    for (lane, direction) in [
        ("coronadoUnderNorth", -1.), ("coronadoLoopNorth", -1.),
        ("coronadoUnderSouth", 1.), ("coronadoLoopSouth", 1.),
    ] {
        let segment = exit.routes[lane].windows(2).find(|w| {
            direction * (w[0][2] - z) <= 0. && direction * (w[1][2] - z) > 0.
                && w[0][1] < 7.
        }).unwrap_or_else(|| panic!("{lane} does not pass beneath the bridge"));
        let [a, b] = [segment[0], segment[1]];
        let t = (z - a[2]) / (b[2] - a[2]);
        let x = a[0] + t * (b[0] - a[0]);
        let y = a[1] + t * (b[1] - a[1]);
        let mut keys = room.pins.clone();
        keys.extend(race_pages(x, z, 0., 0.).unwrap());
        room.swap(&mut world, &keys).unwrap();
        let hit = |height| {
            let ray = Ray::new(point![x, height, z], -Vector::y());
            let (collider, depth) = world.query_pipeline.cast_ray(
                &world.bodies, &world.colliders, &ray, 25., true, QueryFilter::only_fixed(),
            ).unwrap();
            assert!(native_pavement(&world.colliders[collider]), "{lane} at {height}");
            height - depth
        };
        let upper = hit(22.);
        let lower = hit(y + 5.);
        assert!((lower - y).abs() < 0.1 && upper - lower > 5., "{lane}: {lower}, {upper}");
    }
}
