//! Dry ground between at-grade streets, X east, Z south. The original grids
//! use centimetres. Half centimetres preserve exact 10 m edge midpoints in IB.
use super::{Catalog, Deserialize, InteractionGroups, Result};

#[derive(Deserialize)]
struct Ground {
    patches: [Patch; 2],
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Infill {
    units_per_metre: u16,
    patches: Vec<Patch>,
}

#[derive(Deserialize)]
struct Patch {
    x: f64,
    z: f64,
    step: usize,
    rows: Vec<Vec<i16>>,
}

impl Patch {
    fn quads(&self, units: f32) -> impl Iterator<Item = [[f32; 3]; 4]> + '_ {
        self.rows.windows(2).enumerate().flat_map(move |(j, pair)| {
            let point = move |i: usize, r: usize, h: i16| {
                [
                    (self.x + (i * self.step) as f64) as f32,
                    f32::from(h) / units,
                    (self.z + (r * self.step) as f64) as f32,
                ]
            };
            pair[0]
                .windows(2)
                .zip(pair[1].windows(2))
                .enumerate()
                .filter_map(move |(i, (north, south))| {
                    if north.contains(&i16::MIN) || south.contains(&i16::MIN) {
                        return None;
                    }
                    Some([
                        point(i, j, north[0]),
                        point(i, j + 1, south[0]),
                        point(i + 1, j, north[1]),
                        point(i + 1, j + 1, south[1]),
                    ])
                })
        })
    }
}

fn infill() -> Result<Infill> {
    let mut grid: Infill = serde_json::from_str(include_str!("../ibGround.json"))
        .map_err(|_| "invalid IB ground")?;
    let apron: Vec<Patch> = serde_json::from_str(include_str!("../ibShoreApron.json"))
        .map_err(|_| "invalid western braking margin")?;
    if apron.len() != 3 { return Err("missing IB braking margin".into()); }
    grid.patches.extend(apron);
    if grid.units_per_metre != 200 || grid.patches.is_empty() {
        return Err("IB ground scale or coverage".into());
    }
    for p in &grid.patches {
        let w = p.rows.first().map_or(0, Vec::len);
        let d = p.rows.len();
        let east = (p.x + super::FRAME[0]) / 10.;
        let south = (p.z + super::FRAME[1]) / 10.;
        if p.step != 5
            || w < 3 || d < 3 || w % 2 != 1 || d % 2 != 1
            || p.rows.iter().any(|r| r.len() != w)
            || (east - east.round()).abs() > 0.00001
            || (south - south.round()).abs() > 0.00001
            || p.x <= 2875.
            || p.z <= 14520.
            || p.x + ((w - 1) * 5) as f64 >= 7140.
            || p.z + ((d - 1) * 5) as f64 >= 15490.
        {
            return Err("IB ground bounds".into());
        }
        // The braking sweep requests whole 10 m pages. An isolated quad
        // would admit a car even if its other wheels were over a hole.
        let mut occupied = false;
        for rows in p.rows.windows(3).step_by(2) {
            for c in (0..w - 1).step_by(2) {
                let valid = |r: usize, i: usize| {
                    !rows[r][c + i..c + i + 2].contains(&i16::MIN)
                        && !rows[r + 1][c + i..c + i + 2].contains(&i16::MIN)
                };
                let present = valid(0, 0);
                if valid(1, 0) != present || valid(0, 1) != present || valid(1, 1) != present {
                    return Err("partial IB ground page".into());
                }
                occupied |= present;
            }
        }
        if !occupied {
            return Err("empty IB ground patch".into());
        }
    }
    Ok(grid)
}

fn plan() -> Result<Ground> {
    let ground: Ground = serde_json::from_str(include_str!("../streetGround.json"))
        .map_err(|_| "invalid street ground")?;
    for (p, (x, z, step, w, d)) in ground
        .patches
        .iter()
        .zip([(2756, 1555, 5, 71, 41), (4216, 14195, 10, 312, 139)])
    {
        if (p.x - (f64::from(x) - 0.3651178514)).abs() > 0.00001
            || (p.z - (f64::from(z) + 0.3866035114)).abs() > 0.00001
            || p.step != step
            || p.rows.len() != d
            || p.rows.iter().any(|r| r.len() != w)
        {
            return Err("street ground bounds".into());
        }
    }
    Ok(ground)
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let ground = plan()?;
    let ib = infill()?;
    // A complete infill page uses all eight faces. Installing together lets
    // the catalog reject overlap with legacy ground before changing the room.
    let legacy = ground.patches.iter().flat_map(|p| p.quads(100.));
    let extension = ib.patches.iter().flat_map(|p| p.quads(f32::from(ib.units_per_metre)));
    catalog
        .add_street_ground(legacy.chain(extension), groups, crate::loose_surface::Surface::Dirt as u128)
        .map_err(str::to_owned)
}

#[test]
fn regional_street_ground_follows_dry_blocks_and_excludes_overpasses() {
    let [logan, ib] = plan().unwrap().patches;
    assert_eq!(logan.quads(100.).count(), 2800);
    assert_eq!(ib.quads(100.).count(), 26124);
    let covered = |patch: &Patch, x: f32, z: f32| {
        patch
            .quads(100.)
            .any(|[a, _, _, b]| a[0] <= x && x < b[0] && a[2] <= z && z < b[2])
    };
    for (x, z) in [(2980.31, 1650.), (2950., 1685.)] {
        assert!(covered(&logan, x, z));
    }
    for (x, z) in [
        (7253., 15530.),
        (6690., 14467.),
        (5330., 14400.),
        (6977., 15415.),
    ] {
        assert!(covered(&ib, x, z));
    }
    for (x, z) in [
        (3980., 14654.),
        (4900., 14380.),
        (7000., 14670.),
        (7450., 15470.),
        (6000., 13416.),
    ] {
        assert!(!covered(&ib, x, z));
    }
}

#[test]
fn regional_ib_ground_has_no_steps_at_old_road_edges() {
    // Every shared corner and every midpoint of a 10 m edge has a unique
    // elevation, including the half-centimetre ties on odd rises.
    let mut heights = std::collections::HashMap::new();
    let mut record = |x: f32, z: f32, h: f32| {
        let key = (x.round() as i32, z.round() as i32);
        let height = (h * 200.).round() as i32;
        if let Some(previous) = heights.insert(key, height) {
            assert_eq!(previous, height, "ground split at {key:?}");
        }
    };
    let [_, ib] = plan().unwrap().patches;
    for [nw, sw, ne, se] in ib.quads(100.) {
        for (a, b) in [(nw, sw), (sw, se), (se, ne), (ne, nw)] {
            record(a[0], a[2], a[1]);
            record((a[0] + b[0]) * 0.5, (a[2] + b[2]) * 0.5, (a[1] + b[1]) * 0.5);
        }
    }
    for patch in infill().unwrap().patches {
        for quad in patch.quads(200.) {
            for [x, y, z] in quad {
                record(x, z, y);
            }
        }
    }
}

#[test]
fn regional_ib_ground_keeps_braking_pages_and_brz_wheel_contact() {
    use super::{race_pages, tests::palm_fixture};
    use crate::vehicle_setup::BRZ;
    use rapier3d::prelude::*;
    let (mut w, mut room) = palm_fixture();
    // West to east across the old patch boundary, through the shore blocks,
    // and south through the end of Palm's previous ground coverage.
    for (x0, z0, dx, dz, metres) in [
        (4460., 15020., 1., 0., 50),
        (2940., 15020., 1., 0., 50),
        (4370., 14705., 0., 1., 75),
        // Elm Avenue, passing from the Saturn patch into Raedel Drive.
        (6740., 15014., 1., 0., 60),
    ] {
        let mut previous = [None; 4];
        for i in 0..=metres {
            let x = x0 + dx * i as f32;
            let z = z0 + dz * i as f32;
            let keys = race_pages(x, z, dx * 12., dz * 12.).unwrap();
            room.swap(&mut w, &keys).unwrap_or_else(|e| panic!("gap at ({x}, {z}): {e}"));
            for (wheel, (side, axle)) in BRZ.support_mounts().enumerate() {
                let u = x + dx * axle + dz * side;
                let v = z + dz * axle - dx * side;
                let ray = Ray::new(point![u, 20., v], -Vector::y());
                let (handle, hit) = w.query_pipeline.cast_ray_and_get_normal(
                    &w.bodies, &w.colliders, &ray, 20., true,
                    QueryFilter::only_fixed().exclude_sensors(),
                ).unwrap_or_else(|| panic!("unsupported wheel {wheel} at ({u}, {v})"));
                assert!(hit.normal.y > 0.9);
                assert_eq!(w.colliders[handle].user_data, crate::loose_surface::Surface::Dirt as u128);
                let y = 20. - hit.time_of_impact;
                if let Some(last) = previous[wheel].replace(y) {
                    assert!((y - last).abs() < 0.16, "wheel step at ({u}, {v})");
                }
            }
        }
    }
}

#[test]
fn regional_braking_interest_and_contact_across_donax_blocks() {
    use super::{native_pavement, race_pages, tests::palm_fixture};
    use rapier3d::prelude::*;
    let (mut w, mut room) = palm_fixture();
    // Cross Donax between Emory and 10th with a full 12 m/s braking
    // corridor. Both tracks must hit the installed ground on every page.
    for z in (14745..=15395).step_by(5) {
        let keys = race_pages(4715., z as f32, 0., 12.).unwrap();
        room.swap(&mut w, &keys).unwrap();
        for x in [4714.2, 4715.8] {
            let ray = Ray::new(point![x, 15., z as f32], -Vector::y());
            let (handle, hit) = w
                .query_pipeline
                .cast_ray_and_get_normal(
                    &w.bodies,
                    &w.colliders,
                    &ray,
                    16.,
                    true,
                    QueryFilter::only_fixed().exclude_sensors(),
                )
                .expect("missing block contact");
            assert!(hit.normal.y > 0.7);
            if z == 14815 {
                assert!(native_pavement(&w.colliders[handle]));
            } else if z == 15020 {
                assert_eq!(
                    w.colliders[handle].user_data,
                    crate::loose_surface::Surface::Dirt as u128
                );
            }
        }
    }
}
