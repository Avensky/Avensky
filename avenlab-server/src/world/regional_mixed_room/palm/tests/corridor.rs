//! Offline check of an editor route against the installed staging revision.
//! The input supplies steering and elevation hints only. It adds no collision.
use super::*;
use super::super::super::{native_pavement, sweep, Keys, FRAME};
use crate::vehicle_state::VehicleConfig;

#[derive(serde::Deserialize)]
struct Corridor {
    approach: String,
    sections: Vec<Section>,
}

#[derive(serde::Deserialize)]
struct Section {
    name: String,
    guide: Vec<[f32; 3]>,
}

fn probe(
    w: &mut PhysicsWorld,
    room: &mut MixedRoom,
    config: VehicleConfig,
    [x, y, z]: [f32; 3],
    forward: Vector<f32>,
) -> Result<(), &'static str> {
    let mut keys = race_pages(x, z, 0., 0.).ok_or("outside region")?;
    if !keys.is_subset(&room.active) {
        keys.extend(&room.pins);
        room.swap(w, &keys).map_err(|_| "page unavailable")?;
    }

    // Use the same half-metre envelope as the native staging start. A
    // surface above or below this deck cannot rescue a failed sample.
    let ray = Ray::new(point![x, y + 0.5, z], -Vector::y());
    let (handle, hit) = w.query_pipeline.cast_ray_and_get_normal(
        &w.bodies, &w.colliders, &ray, 1., true, QueryFilter::only_fixed().exclude_sensors(),
    ).ok_or("no surface at guide height")?;
    if !native_pavement(&w.colliders[handle]) || hit.normal.y < 0.9 || hit.time_of_impact <= 0.01 {
        return Err("not usable pavement");
    }
    let road = ray.origin.y - hit.time_of_impact;
    let tangent = forward - hit.normal * forward.dot(&hit.normal);
    let clearance = config.nominal_chassis_y(0.).max(0.05 - config.chassis_floor_y());
    let pose = Isometry::from_parts(
        vector![x, road + clearance / hit.normal.y, z].into(),
        Rotation::face_towards(&tangent, &hit.normal),
    );
    if paved_wheels(w, config, pose) != 4 {
        return Err("incomplete BRZ wheel support");
    }
    Ok(())
}

#[test]
#[ignore = "Requires the verified private staging installation and an exported corridor guide"]
fn regional_corridor_drive() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let dir = Path::new(&dir);
    let bytes = std::fs::read(std::env::var("AVENLAB_CORRIDOR_PATH").unwrap()).unwrap();
    let Corridor { approach, sections } = serde_json::from_slice(&bytes).unwrap();
    assert!(matches!(approach.as_str(), "northbound" | "southbound"));
    assert!(!sections.is_empty());
    let (mut w, mut room) = open(dir, POINT_LOMA_MANIFEST).unwrap();
    assert!(room.race, "AVENLAB_STAGING_RACE_SHA256 must match the pinned installation");
    let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    let mut path = Vec::new();
    let mut missing = 0;
    let mut joins = 0;
    for Section { name, guide } in sections {
        assert!(guide.len() >= 2 && guide.iter().flatten().all(|v| v.is_finite()), "{name}");
        if let Some(last) = path.last() {
            if *last != guide[0] {
                joins += 1;
                println!("Corridor {approach} gap before {name}: {last:?} to {:?}", guide[0]);
            }
        }
        let samples = resample(&guide);
        let mut gaps = 0;
        let mut station = 0_f64;
        for (i, &p) in samples.iter().enumerate() {
            let a = samples[i.saturating_sub(1)];
            let b = samples[(i+1).min(samples.len()-1)];
            station += f64::from((p[0]-a[0]).hypot(p[2]-a[2]));
            let forward = vector![b[0]-a[0], 0., b[2]-a[2]];
            assert!(forward.norm_squared() > 0., "Degenerate tangent in {name} at {p:?}");
            if let Err(reason) = probe(&mut w, &mut room, config, p, forward) {
                if gaps == 0 {
                    println!("Corridor {approach} {name} first unsupported at +{station:.2}m {p:?}: {reason}");
                }
                gaps += 1;
            }
        }
        println!("Corridor {approach} {name} length={station:.2}m supported={}/{} unsupported={gaps}",
            samples.len()-gaps, samples.len());
        missing += gaps;
        // Keep the exact exported endpoint, avoiding interpolation roundoff.
        let skip = usize::from(!path.is_empty());
        path.extend(samples.into_iter().skip(skip));
        *path.last_mut().unwrap() = *guide.last().unwrap();
    }
    assert!(missing == 0 && joins == 0,
        "{approach}: {missing} unsupported samples, {joins} broken joins. No vehicle spawned.");
    drop((w, room));
    // One fresh room, one stock BRZ and no resets between sections.
    assert!(drive(dir, &path, Grid::Corridor, &approach));
}

#[derive(serde::Deserialize)]
struct IslandApproach {
    direction: String,
    id: String,
    probes: [[f32; 5]; 5],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum IslandSurface {
    Pavement,
    Ground,
    Unmatched,
    Unavailable,
}

const ISLAND_OFFSETS: [f32; 5] = [0., -1.675, 1.675, -3., 3.];

// A finite public route can extend beyond the pinned catalog. Survey each
// lateral ray in the same quarter-metre frame used by native room paging.
// Include owners on both sides of a seam. Missing primary cells are coverage
// findings; failure to load verified cells/pins/seam dependencies is an error.
fn island_station(
    w: &mut PhysicsWorld,
    room: &mut MixedRoom,
    p @ [x, _, z, nx, nz]: [f32; 5],
) -> Result<IslandSurface, String> {
    if !p.iter().all(|n| n.is_finite()) || (nx.hypot(nz) - 1.).abs() >= 0.001 {
        return Err("Invalid island approach station".into());
    }
    let mut surveyed = [false; 5];
    let mut keys = Keys::new();
    for (i, offset) in ISLAND_OFFSETS.iter().enumerate() {
        let center = [FRAME[0] + f64::from(x + offset * nx) + 0.25,
            -FRAME[1] - f64::from(z + offset * nz) - 0.25];
        let ray_keys = sweep(center, center, 0.001).filter(|ks| !ks.is_empty())
            .ok_or("Invalid island ray footprint")?;
        if ray_keys.iter().all(|&key| room.ring.has_reviewed_tile(key)) {
            surveyed[i] = true;
            keys.extend(ray_keys);
        }
    }
    if keys.is_empty() {
        return Ok(IslandSurface::Unavailable);
    }
    keys.extend(&room.pins);
    room.swap(w, &keys)?;
    Ok(island_surface(w, p, surveyed))
}

// Five nearby rays allow for a median, a lane offset and small survey error.
// Use only the first walkable fixed surface in the ±3 m public grade range.
// Ground over a buried road does not pass as pavement.
fn island_surface(w: &PhysicsWorld, [x, y, z, nx, nz]: [f32; 5], surveyed: [bool; 5]) -> IslandSurface {
    let mut surface = IslandSurface::Unmatched;
    for (offset, available) in ISLAND_OFFSETS.into_iter().zip(surveyed) {
        if !available { continue; }
        let origin = point![x + offset * nx, y + 3., z + offset * nz];
        let ray = Ray::new(origin, -Vector::y());
        let Some((handle, hit)) = w.query_pipeline.cast_ray_and_get_normal(
            &w.bodies, &w.colliders, &ray, 6., true, QueryFilter::only_fixed().exclude_sensors(),
        ) else { continue };
        if hit.normal.y < 0.9 || hit.time_of_impact <= 0.01 {
            continue;
        }
        let collider = &w.colliders[handle];
        if native_pavement(collider) {
            return IslandSurface::Pavement;
        }
        if collider.parent().is_none() && collider.shape().as_trimesh().is_some()
            && collider.user_data == crate::loose_surface::Surface::Dirt as u128 {
            surface = IslandSurface::Ground;
        }
    }
    // An observed road is conclusive even at the survey edge. Dirt and
    // unmatched must not imply we inspected the missing lateral rays.
    if surveyed.contains(&false) { IslandSurface::Unavailable } else { surface }
}

#[test]
fn regional_island_probe_respects_grade_offset_and_covered_pavement() {
    let mut world = PhysicsWorld::new();
    let dirt = crate::loose_surface::Surface::Dirt as u128;
    let road = crate::weather::pavement::PAVEMENT_TAG;
    let patch = |x: f32, y: f32, half: f32, tag| {
        // The native page catalog installs tagged, upward-facing triangle meshes.
        let corners = vec![point![-half, 0., -4.], point![-half, 0., 4.],
            point![half, 0., -4.], point![half, 0., 4.]];
        ColliderBuilder::trimesh(corners, vec![[0, 1, 2], [2, 1, 3]])
            .translation(vector![x, y, 100.]).user_data(tag).build()
    };
    world.colliders.insert(patch(100., -0.2, 4., dirt));
    world.colliders.insert(patch(103., 0.4, 0.25, road));
    world.colliders.insert(patch(110., -1., 4., road));
    world.colliders.insert(patch(110., 0.4, 4., dirt));
    world.colliders.insert(patch(120., 8., 4., road));
    world.colliders.insert(patch(130., 0., 4., 0));
    world.colliders.insert(ColliderBuilder::cuboid(4., 0.1, 4.)
        .translation(vector![140., 0., 100.]).user_data(road).build());
    world.query_pipeline.update(&world.colliders);
    let at = |x| island_surface(&world, [x, 0., 100., 1., 0.], [true; 5]);
    assert_eq!(at(100.), IslandSurface::Pavement);
    assert_eq!(at(110.), IslandSurface::Ground);
    assert_eq!(at(120.), IslandSurface::Unmatched);
    assert_eq!(at(130.), IslandSurface::Unmatched);
    assert_eq!(at(140.), IslandSurface::Unmatched);
    let partial = [true, false, false, false, true];
    assert_eq!(island_surface(&world, [100., 0., 100., 1., 0.], partial), IslandSurface::Pavement);
    assert_eq!(island_surface(&world, [110., 0., 100., 1., 0.], partial), IslandSurface::Unavailable);
}

#[test]
fn regional_island_audit_reports_sparse_coverage_and_propagates_invalid_pages() {
    use super::super::super::tests::fixture;
    let (dir, pin, _) = fixture(false);
    let (mut w, mut room) = open(&dir, &pin).unwrap();
    std::fs::remove_dir_all(dir).unwrap();
    let dirt = [4., 1., 4., 1., 0.];
    let unknown = [900., 1., 900., 1., 0.];
    assert_eq!(island_station(&mut w, &mut room, unknown).unwrap(), IslandSurface::Unavailable);
    assert_eq!(island_station(&mut w, &mut room, dirt).unwrap(), IslandSurface::Ground);
    assert_eq!(island_station(&mut w, &mut room, [4., 50., 4., 1., 0.]).unwrap(), IslandSurface::Unmatched);
    assert!(island_station(&mut w, &mut room, [2e7, 1., 4., 1., 0.]).is_err());
    // Missing pinned owners must fail the native page transaction even
    // when the station's primary cells are all in the reviewed catalog.
    room.pins.insert((0, 0));
    assert!(island_station(&mut w, &mut room, dirt).is_err());
}

#[test]
#[ignore = "Requires the verified normal room and public island approaches"]
fn regional_island_intersection_pavement_audit() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let guide = std::fs::read(std::env::var("AVENLAB_ISLAND_AUDIT").unwrap()).unwrap();
    let rows: Vec<IslandApproach> = serde_json::from_slice(&guide).unwrap();
    assert_eq!(rows.iter().filter(|r| r.direction == "toBridge").count(), 23);
    assert_eq!(rows.iter().filter(|r| r.direction == "fromBridge").count(), 24);
    assert_eq!(rows.len(), 47);
    let (mut w, mut room) = open(Path::new(&dir), POINT_LOMA_MANIFEST).unwrap();
    assert!(room.race, "Expected the pinned staging installation");
    let mut visited = std::collections::HashSet::new();
    println!();
    for row in rows {
        assert!(visited.insert((row.direction.clone(), row.id.clone())));
        assert!(!row.id.is_empty() && row.id.len() <= 32 && row.id.bytes().all(|b|
            b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'));
        let mut road = 0;
        let mut ground = 0;
        let mut unavailable = 0;
        for p in row.probes {
            match island_station(&mut w, &mut room, p).expect("Invalid native approach audit") {
                IslandSurface::Pavement => road += 1,
                IslandSurface::Ground => ground += 1,
                IslandSurface::Unmatched => {},
                IslandSurface::Unavailable => unavailable += 1,
            }
        }
        println!("Island approach {} {} road={road} ground={ground} unmatched={} unavailable={unavailable}",
            row.direction, row.id, 5-road-ground-unavailable);
    }
}
