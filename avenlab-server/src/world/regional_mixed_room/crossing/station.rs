//! Generated Palm station approach. Every road, verge and walk uses the
//! renderer's triangles, clipped into the usual ten-metre collision pages.
use super::{Catalog, Faces, InteractionGroups, Result};
use crate::loose_surface::Surface;
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Deserialize)]
struct Station {
    deck: Faces,
    soil: Faces,
    walks: Faces,
    lot: Lot,
    cut: Vec<[f64; 4]>,
    bank: Vec<[f64; 5]>,
    #[cfg(test)]
    routes: std::collections::BTreeMap<String, Vec<super::Vertex>>,
}

#[derive(Deserialize)]
struct Lot {
    cars: Vec<Bay>,
    #[cfg(test)]
    vacant: Vec<Bay>,
}

#[derive(Deserialize)]
struct Bay {
    x: f32,
    y: f32,
    z: f32,
    yaw: f32,
}

static STATION: LazyLock<Station> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../palmStation.json")).expect("Palm station approach")
});

pub(super) fn parked_cars() -> impl Iterator<Item = (super::Vertex, f32)> {
    STATION.lot.cars.iter().map(|c| ([c.x, c.y, c.z], c.yaw))
}

// The old deck is selected by face centroid, using half-open bounds.
// Earth is lowered by vertex instead, including shared cell edges.
pub(super) fn replace_road(x: f64, z: f64) -> bool {
    x >= 7210.
        && STATION
            .cut
            .iter()
            .any(|&[w, e, n, s]| (w..e).contains(&x) && (n..s).contains(&z))
}

pub(super) fn bank(x: f64, mut y: f64, z: f64) -> f64 {
    if x >= 7210. {
        for &[w, e, n, s, level] in &STATION.bank {
            if (w..=e).contains(&x) && (n..=s).contains(&z) {
                y = y.min(level);
            }
        }
    }
    y
}

pub(super) fn install(
    catalog: &mut Catalog,
    groups: InteractionGroups,
    dirt: u128,
    pavement: u128,
) -> Result<()> {
    catalog
        .fill_crossing(&STATION.soil, groups, dirt, true)
        .map_err(str::to_owned)?;
    catalog
        .add_deck(&STATION.deck, groups, pavement)
        .map_err(str::to_owned)?;
    // A pedestrian surface must never create a road spawn or service stop.
    catalog
        .add_trail_surface(&STATION.walks, groups, Surface::Firm as u128, false)
        .map_err(str::to_owned)
}

#[cfg(test)]
pub(crate) fn parking_guide() -> &'static [super::Vertex] {
    &STATION.routes["parking"]
}

#[cfg(test)]
pub(crate) fn guide(west: bool) -> Vec<super::Vertex> {
    // Continue the two freeway guides across their original end at the
    // bridge. Match the taper and retain the old lane until the new seam.
    let path = &STATION.routes[if west { "west" } else { "east" }];
    let approach = super::plan().stations;
    let [end, _, center, ..] = approach[approach.len() - 1];
    let [seam, _, z] = if west { *path.last().unwrap() } else { path[0] };
    assert_eq!(seam, end);
    assert_eq!(z < center, west);
    let old = super::avenue_guide(west);
    let start = if west { old[0] } else { *old.last().unwrap() };
    let mut bridge = vec![start];
    for [x, h, crown, _, _, _, _, fall] in approach {
        if x > start[0] && x < end {
            let lane = start[2] + (z - start[2]) * ((x - start[0]) / (end - start[0]));
            bridge.push([x, h - (lane - crown).abs() * fall, lane]);
        }
    }
    if west {
        path.iter()
            .copied()
            .chain(bridge.into_iter().rev())
            .collect()
    } else {
        bridge.extend_from_slice(path);
        bridge
    }
}

#[cfg(test)]
fn station_key(x: f32, z: f32) -> super::super::Key {
    use crate::world::regional_mixed_room::FRAME;
    (
        ((FRAME[0] + f64::from(x)) / 10.).floor() as i32 * 10,
        ((-FRAME[1] - f64::from(z)) / 10.).ceil() as i32 * 10,
    )
}

#[test]
fn regional_palm_bench_slots_are_supported_with_all_parked_cars() {
    use crate::{hub::Hub, world::regional_mixed_room::tests::palm_fixture};
    use rapier3d::prelude::*;

    let (mut world, mut room) = palm_fixture();
    super::structures(&mut world, InteractionGroups::new(Group::GROUP_1, Group::GROUP_2));
    let mut hub = Hub::default();
    for (slot, [x, y, z], yaw) in Hub::test_bench_slots() {
        // Include the corners checked by the standing capsule on tile seams.
        let pages = [-1., 1.].into_iter().flat_map(|dx| {
            [-1., 1.].into_iter().map(move |dz| station_key(x + dx, z + dz))
        }).collect();
        room.swap(&mut world, &pages).unwrap();
        let front = [x + 0.6 * yaw.sin(), y + 0.025, z + 0.6 * yaw.cos()];
        hub.place_test_walker("rider", front, true);
        hub.interact("rider", Some(&format!("bench:{slot}")), "brz", 1, &mut world)
            .unwrap_or_else(|e| panic!("{slot} at {x} {z}: {e}"));
        assert!((hub.feet("rider").unwrap()[1] - y).abs() < 0.005, "{slot}");
        hub.interact("rider", Some("bench:stand"), "brz", 2, &mut world).unwrap();
        assert!(hub.standing_still("rider"), "{slot}");
    }
}

#[test]
fn regional_palm_station_parked_cars_block_only_occupied_bays() {
    use crate::world::regional_mixed_room::{native_pavement, tests::palm_fixture};
    use rapier3d::prelude::*;

    let (mut world, mut room) = palm_fixture();
    let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
    // The public fixture installs the paged road, but omits fixed structures.
    super::structures(&mut world, groups);
    let lot = &STATION.lot;
    assert!(!lot.cars.is_empty() && !lot.vacant.is_empty());
    let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    let mut check = |[x, y, z]: super::Vertex, occupied: bool, yaw: Option<f32>| {
        room.swap(&mut world, &[station_key(x, z)].into()).unwrap();
        if let Some(yaw) = yaw {
            let pose = Isometry::new(
                vector![x, y + config.nominal_chassis_y(0.), z],
                vector![0., yaw, 0.],
            );
            assert_eq!(
                world.vehicle_pose_clear(RigidBodyHandle::invalid(), config, pose),
                !occupied,
                "BRZ clearance at {x} {z}"
            );
        }
        let ray = Ray::new(point![x, y + 3., z], -Vector::y());
        let (handle, distance) = world
            .query_pipeline
            .cast_ray(
                &world.bodies,
                &world.colliders,
                &ray,
                3.25,
                true,
                QueryFilter::only_fixed().exclude_sensors(),
            )
            .unwrap_or_else(|| panic!("missing parking surface at {x} {z}"));
        let hit = &world.colliders[handle];
        if occupied {
            assert!(hit.parent().is_some() && !native_pavement(hit));
            assert_eq!(hit.collision_groups(), groups);
            assert_eq!(
                hit.shape().as_cuboid().unwrap().half_extents,
                vector![0.95, 0.725, 2.2]
            );
            assert!((distance - 1.55).abs() < 0.004, "car height at {x} {z}");
        } else {
            assert!(native_pavement(hit), "blocked access at {x} {z}");
            assert!((distance - 3.).abs() < 0.03, "pavement at {x} {z}");
        }
    };
    for car in &lot.cars {
        check([car.x, car.y, car.z], true, Some(car.yaw));
    }
    for bay in &lot.vacant {
        check([bay.x, bay.y, bay.z], false, Some(bay.yaw));
    }
    for &p in parking_guide() {
        check(p, false, None);
    }
}

#[test]
fn regional_palm_station_protects_the_freeway_and_pedestrian_surfaces() {
    use crate::world::regional_mixed_room::tests::palm_fixture;
    use rapier3d::prelude::*;

    let (mut world, mut room) = palm_fixture();
    assert!(room.road_overview().is_some());
    assert!(!replace_road(7190., 14659.5));
    assert_eq!(bank(7190., 22., 14659.5), 22.);
    for &[x, y, z] in STATION.routes.values().flatten() {
        let (x, y, z) = (f64::from(x), f64::from(y), f64::from(z));
        assert!(bank(x, 22., z) < y - 0.1, "untrimmed ground at {x} {z}");
        assert_eq!(bank(x, -5., z), -5.);
    }
    // Exercise each walk and platform through clipped native pages. A walk
    // is firm footing and never contributes a tagged street or a jump.
    for &[a, b, c] in &STATION.walks {
        let [x, y, z] = std::array::from_fn(|i| (a[i] + b[i] + c[i]) / 3.);
        room.swap(&mut world, &[station_key(x, z)].into()).unwrap();
        let ray = Ray::new(point![x, y + 0.5, z], -Vector::y());
        let (handle, distance) = world
            .query_pipeline
            .cast_ray(
                &world.bodies,
                &world.colliders,
                &ray,
                1.,
                true,
                QueryFilter::only_fixed(),
            )
            .unwrap_or_else(|| panic!("missing walk at {x} {z}"));
        assert!((distance - 0.5).abs() < 0.004, "walk height at {x} {z}");
        assert_eq!(
            world.colliders[handle].user_data,
            Surface::Firm as u128,
            "walk at {x} {z}"
        );
        assert!(!room.ring.trail_hit(handle));
    }
}

#[test]
fn regional_palm_station_clears_ground_cell_corners_under_the_walks() {
    use crate::world::regional_mixed_room::FRAME;

    // A high source tile is graded at its vertices. A band measured from
    // the road edge alone can miss the far corners under the outer walk.
    for &[x, y, z] in STATION.walks.iter().flatten() {
        let west = ((FRAME[0] + f64::from(x)) / 10.).floor() * 10. - FRAME[0];
        let north = ((FRAME[1] + f64::from(z)) / 10.).floor() * 10. - FRAME[1];
        for u in [west, west + 10.] {
            for v in [north, north + 10.] {
                let cut = bank(f64::from(u as f32), 22., f64::from(v as f32));
                assert!(
                    cut < f64::from(y) - 0.1,
                    "uncut cell at {u} {v} under walk {x} {z}"
                );
            }
        }
    }
}
