//! Offline check of an editor route against the installed staging revision.
//! The input supplies steering and elevation hints only. It adds no collision.
use super::*;
use super::super::super::native_pavement;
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
