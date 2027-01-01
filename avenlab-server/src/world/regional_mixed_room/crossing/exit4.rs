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
        // Shallow street verges keep the 20 m falloff. Extend the deep
        // freeway cut to 32 m, blending back along the climbing ramps.
        const MAX_RUN: f32 = 32.;
        fn bank_run(height: f32) -> f32 {
            let t = ((5.5-height)/1.5).clamp(0.,1.);
            20. + (MAX_RUN-20.)*t*t*(3.-2.*t)
        }
        #[derive(Default)]
        struct Bin<'a> {
            faces: Vec<&'a [Vertex;3]>,
            banks: Vec<(Vertex,Vertex)>,
        }
        let bin = |p: f32| (p / 20.).floor() as i32;
        let mut bins: BTreeMap<_, Bin<'_>> = BTreeMap::new();
        let key = |p: Vertex| [p[0].to_bits(), p[2].to_bits()];
        let mut edges = BTreeMap::new();
        for face in self.road.iter().chain(&self.soil) {
            let extent = |axis: usize| {
                let [a,b,c] = face.map(|p| p[axis]);
                bin(a.min(b).min(c)-0.001)..=bin(a.max(b).max(c)+0.001)
            };
            for i in extent(0) {
                for j in extent(2) {
                    bins.entry((i,j)).or_default().faces.push(face);
                }
            }
            for k in 0..3 {
                let (a,b) = (face[k],face[(k+1)%3]);
                let edge = edges.entry((key(a),key(b))).or_insert((a,b));
                if a[1]+b[1] < edge.0[1]+edge.1[1] { *edge = (a,b); }
            }
        }
        // The perimeter is the set of projected edges with no reverse.
        // Co-located asphalt and soil edges use the lower backing.
        for (&(u,v), &(a,b)) in &edges {
            if edges.contains_key(&(v,u)) { continue; }
            let run = bank_run(a[1].min(b[1])-0.40);
            let extent = |k: usize| bin(a[k].min(b[k])-run)..=bin(a[k].max(b[k])+run);
            for i in extent(0) {
                for j in extent(2) {
                    bins.entry((i,j)).or_default().banks.push((a,b));
                }
            }
        }
        move |x: f32, y: f32, z: f32| {
            let Some(cell) = bins.get(&(bin(x),bin(z))) else { return y };
            // At a shared edge the lowest layer governs the cut, including
            // the soil backing beneath the running surface.
            if let Some(h) = cell.faces.iter().filter_map(|f| face_height(f,x,z)).reduce(f32::min) {
                return y.min(h-0.40);
            }
            // Match palmExit4Surface.ts. Weight adjacent banks by inverse
            // distance, then fade once using normalized bank distance.
            let (mut nearest, mut total, mut drop) = (1_f32, 0., 0.);
            for &(a,b) in &cell.banks {
                let (dx,dz,u,v) = (b[0]-a[0],b[2]-a[2],x-a[0],z-a[2]);
                let t = ((dx*u+dz*v)/(dx*dx+dz*dz)).clamp(0.,1.);
                let d2 = (u-dx*t).powi(2)+(v-dz*t).powi(2);
                if d2 >= MAX_RUN*MAX_RUN { continue; }
                let h = a[1]+(b[1]-a[1])*t-0.40;
                let relative = d2/bank_run(h).powi(2);
                if relative >= 1. { continue; }
                let w = ((1.-relative)/d2.max(1e-6)).powi(2);
                nearest = nearest.min(relative);
                total += w;
                drop += w*(y-h).max(0.);
            }
            if total == 0. { return y; }
            let r = nearest.sqrt();
            y - drop/total*(1.-r*r*(3.-2.*r))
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
    assert!(trim(22.,12.,22.) < 6.3);
    assert_eq!(trim(22.,3.,22.), 3.);
    for d in [0.,5.,10.,15.,20.,25.] {
        let r = (d/20_f32).min(1.);
        let expected = 5.6 + (12.-5.6)*r*r*(3.-2.*r);
        assert!((trim(19.-d,12.,21.) - expected).abs() < 0.001);
    }
}

#[test]
fn regional_palm_exit4_blends_the_east_shoulder_into_native_ground() {
    // Same cross section as the client, from the east pavement to the
    // unaffected ground. The central sample includes neighboring banks.
    let exit = load();
    let trim = exit.terrain();
    for (x, y) in [(7778.,9.93), (7783.,10.65), (7788.,12.226), (7793.,13.734), (7798.,14.43)] {
        assert!((trim(x,14.43,15475.)-y).abs() < 0.005, "east verge at {x}");
        assert_eq!(trim(x,3.,15475.), 3.);
    }
}

#[test]
fn regional_palm_exit4_preserves_clearance_over_the_freeway_and_both_returns() {
    use super::super::{native_pavement, race_pages, tests::palm_fixture};
    use rapier3d::prelude::*;

    let exit = load();
    let (mut world, mut room) = palm_fixture();
    // Sample the same XZ from above the bridge and inside its opening.
    // The lower ray must first hit pavement, never a bank or the upper deck.
    let mut check = |lane: &str, x: f32, y: f32, z: f32| {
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
    };
    let z = 15472.;
    for (lane, direction) in [
        ("coronadoUnderNorth", -1.), ("coronadoLoopNorth", -1.),
        ("coronadoUnderSouth", 1.), ("coronadoLoopSouth", 1.),
    ] {
        // Select the lower crossing by direction, even when a regraded
        // return is higher than the former seven-metre height cutoff.
        let segment = exit.routes[lane].windows(2).find(|w| {
            direction * (w[0][2] - z) <= 0. && direction * (w[1][2] - z) > 0.
        }).unwrap_or_else(|| panic!("{lane} does not pass beneath the bridge"));
        let [a, b] = [segment[0], segment[1]];
        let t = (z - a[2]) / (b[2] - a[2]);
        let x = a[0] + t * (b[0] - a[0]);
        let y = a[1] + t * (b[1] - a[1]);
        for side in [-0.96, 0., 0.96] {
            check(lane, x + side, y, z);
        }
    }
    // Stay on the rightmost through lane below Palm Avenue and then
    // below its curved northbound entrance. These are different decks.
    let palm = super::plan();
    for (lane, z) in [("palmAvenue", 14655.5), ("palmFlyover", 14603.)] {
        let [_, center, y] = super::at(&palm.north, z).unwrap();
        for side in [-0.96, 0., 0.96] {
            check(lane, center + 5.475 + side, y, z);
        }
    }
}
