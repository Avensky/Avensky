//! The Donax trail is another surface in the installed Palm room. The
//! client uses these same cross-sections and the same diagonal per quad.
use super::super::{MixedRing, PhysicsWorld};
use super::{Catalog, Faces, Result, Vertex, quad};
use crate::loose_surface::Surface;
use crate::vehicle_state::VehicleConfig;
use rapier3d::prelude::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct Trail {
    version: u8,
    rows: Vec<Vec<Vertex>>,
    sand: Vec<[usize; 2]>,
    #[serde(default)]
    fill: Faces,
}

pub(crate) fn in_area(x: f32, z: f32) -> bool {
    (5760.0..=6115.).contains(&x) && (14853.2..=15395.).contains(&z)
}

fn surfaces(trail: &Trail) -> Result<(Faces, Faces)> {
    let n = trail.rows.len();
    let columns = trail.rows.first().map_or(0, Vec::len);
    if trail.version != 1
        || !(2..=1024).contains(&n)
        || !(2..=17).contains(&columns)
        || trail.rows.iter().any(|r| r.len() != columns)
        || trail
            .rows
            .iter()
            .flatten()
            .chain(trail.fill.iter().flatten())
            .any(|&[x, y, z]| !in_area(x, z) || !(-5.0..=50.).contains(&y))
    {
        return Err("invalid Baja trail profile".into());
    }
    let mut loose = vec![false; n - 1];
    for &[begin, end] in &trail.sand {
        if begin >= end || end >= n || loose[begin..end].contains(&true) {
            return Err("invalid Baja sand segments".into());
        }
        loose[begin..end].fill(true);
    }
    let (mut dirt, mut sand) = (Faces::new(), Faces::new());
    for (rows, is_sand) in trail.rows.windows(2).zip(loose) {
        let dst = if is_sand { &mut sand } else { &mut dirt };
        for j in 0..columns - 1 {
            quad(dst, rows[0][j], rows[1][j], rows[1][j + 1], rows[0][j + 1]);
        }
    }
    if dirt.is_empty() || sand.is_empty() {
        return Err("missing Baja trail material".into());
    }
    Ok((dirt, sand))
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let trail: Trail = serde_json::from_str(include_str!("../../bajaTrail.json"))
        .map_err(|e| format!("invalid Baja trail: {e}"))?;
    let (dirt, sand) = surfaces(&trail)?;
    catalog.add_trail_surface(&dirt, groups, Surface::Dirt as u128, true)?;
    catalog.add_trail_surface(&sand, groups, Surface::Sand as u128, true)?;
    if !trail.fill.is_empty() {
        catalog.add_trail_surface(&trail.fill, groups, Surface::Dirt as u128, false)?;
    }
    Ok(())
}

// All four tire projections must land on the actual streamed ribbon,
// within 1.2 m of nominal height. No inferred ground in a missing page,
// no fallback onto the apron, underlying terrain, or crossing traffic.
pub(crate) fn supported_jump(
    ring: &MixedRing,
    w: &PhysicsWorld,
    c: VehicleConfig,
    pose: Isometry<f32>,
) -> bool {
    let center = pose.translation.vector;
    if !in_area(center.x, center.z) || (pose.rotation * Vector::y()).y < 0.85 {
        return false;
    }
    let nominal = super::super::support_distance(c);
    for (track, z) in [
        (c.front_track_width, c.front_axle_z),
        (c.rear_track_width, c.rear_axle_z),
    ] {
        for side in [-0.5, 0.5] {
            let p = pose * point![track * side, c.wheel_y, z];
            let ray = Ray::new(point![p.x, p.y + 0.35, p.z], -Vector::y());
            let Some((handle, hit)) = w.query_pipeline.cast_ray_and_get_normal(
                &w.bodies,
                &w.colliders,
                &ray,
                nominal + 1.2,
                true,
                QueryFilter::only_fixed().exclude_sensors(),
            ) else {
                return false;
            };
            let surface = &w.colliders[handle];
            if hit.normal.y < 0.7
                || hit.time_of_impact < nominal - c.suspension_max_length
                || surface.parent().is_some()
                || surface.shape().as_trimesh().is_none()
                || !matches!(
                    Surface::from_collider_tag(surface.user_data),
                    Surface::Dirt | Surface::Sand
                )
                || !ring.trail_hit(handle)
            {
                return false;
            }
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::super::super::{Scene, wheel_support};
    use super::*;
    use sha2::{Digest, Sha256};

    #[test]
    fn baja_rejects_out_of_bounds_and_ambiguous_sections() {
        let profile =
            || serde_json::from_str::<Trail>(include_str!("../../bajaTrail.json")).unwrap();
        let mut trail = profile();
        let (dirt, sand) = surfaces(&trail).unwrap();
        let width = trail.rows[0].len() - 1;
        assert_eq!(dirt.len() + sand.len(), (trail.rows.len() - 1) * width * 2);
        trail.version += 1;
        assert!(surfaces(&trail).is_err());
        trail = profile();
        trail.sand.push(trail.sand[0]);
        assert!(surfaces(&trail).is_err());
        trail = profile();
        trail.sand = vec![[1, trail.rows.len()]];
        assert!(surfaces(&trail).is_err());
        trail = profile();
        trail.rows[0][0][0] = 0.;
        assert!(surfaces(&trail).is_err());
        trail = profile();
        trail.rows[1].pop();
        assert!(surfaces(&trail).is_err());
    }

    #[test]
    fn baja_only_four_live_trail_hits_qualify_for_airtime() {
        // A single road in the corner of a page. Neither the track nor
        // its dirt runoff may replace it or be reported as a refuelling site.
        let mut bytes = b"AVMIX001".to_vec();
        for value in [-5900f64, -14900.] {
            bytes.extend(value.to_le_bytes());
        }
        for word in [1u32, 0, 0, 0, 2, 3, 1] {
            bytes.extend(word.to_le_bytes());
        }
        for value in [5900f32, 0., 14900., 5900., 0., 14901., 5901., 0., 14900.] {
            bytes.extend(value.to_le_bytes());
        }
        for i in 0..3u32 {
            bytes.extend(i.to_le_bytes());
        }
        let groups = InteractionGroups::all();
        let mut catalog =
            Catalog::decode_paged(&bytes, Sha256::digest(&bytes).into(), groups, 5, 3).unwrap();
        let stop = catalog.street_stop([5905., 1., 14905.]).unwrap();
        let mut patch = |a, b, c, d, material, track| {
            let mut faces = Faces::new();
            quad(&mut faces, [a, 1., c], [a, 1., d], [b, 1., d], [b, 1., c]);
            catalog
                .add_trail_surface(&faces, groups, material, track)
                .unwrap();
        };
        patch(5900., 5908., 14900., 14905., Surface::Dirt as u128, true);
        patch(5900., 5908., 14905., 14910., Surface::Sand as u128, true);
        patch(5908., 5910., 14900., 14910., Surface::Dirt as u128, false);
        assert_eq!(catalog.street_stop([5905., 1., 14905.]), Some(stop));
        let mut ring = MixedRing::new(catalog);
        let mut w = PhysicsWorld::new();
        w.native_mixed_ground = true;
        let mut scene = Scene {
            colliders: &mut w.colliders,
            bodies: &mut w.bodies,
            islands: &mut w.island_manager,
            query: &mut w.query_pipeline,
        };
        // One road triangle, six raised faces and four units in reserve.
        assert_eq!(ring.sync_room(&mut scene, &[(0, 0)].into(), 4).unwrap(), 11);
        let c = crate::vehicle_setup::staging_fleet_config("review-tacoma-baja").unwrap();
        let pose = |x, height| Isometry::translation(x, c.nominal_chassis_y(1.) + height, 14905.);
        let parked = wheel_support(&w, c, pose(5905., 0.));
        assert_eq!((parked.fixed, parked.nearby, parked.pavement), (4, 4, 0));
        let flight = pose(5905., 0.8);
        assert_eq!(wheel_support(&w, c, flight).fixed, 0);
        assert!(supported_jump(&ring, &w, c, flight));
        assert!(!supported_jump(&ring, &w, c, pose(5905., 1.21)));
        assert!(!supported_jump(&ring, &w, c, pose(5907.5, 0.8))); // two on apron
        assert!(!supported_jump(&ring, &w, c, pose(5909.5, 0.8))); // missing page
        assert!(!supported_jump(
            &ring,
            &w,
            c,
            flight * Isometry::rotation(Vector::z())
        ));
    }
}
