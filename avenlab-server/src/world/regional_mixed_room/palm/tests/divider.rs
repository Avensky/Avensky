//! Check the concrete barrier against cooked ten-metre collision pages.
//! The section table supplies expectations only, never collision shapes.
use super::super::super::{FRAME, native_pavement};
use super::*;

#[derive(serde::Deserialize)]
struct Plan {
    divider: Vec<[f32; 4]>,
}

#[test]
fn regional_palm_exit4_owns_both_shoulders_and_the_center_barrier() {
    let (mut w, mut room) = palm_fixture();
    check(&mut w, &mut room);
}

pub(super) fn check(w: &mut PhysicsWorld, room: &mut MixedRoom) {
    use crate::loose_surface::Surface;

    let Plan { divider } = serde_json::from_str(include_str!("../../../palmExit4.json")).unwrap();
    assert!(divider[0][0] <= 14555.39 && divider.last().unwrap()[0] >= 15591.99);
    assert!(divider.windows(2).all(|p| p[0][0] < p[1][0]));
    let original = room.active.clone();
    // Sample just before and after every page boundary between the two
    // ramps. The physical left/right edges flare around the bridge piers.
    let offset = (-FRAME[1]).rem_euclid(10.) as f32;
    for seam in (14560..15590).step_by(10) {
        for z in [seam as f32 + offset - 0.23, seam as f32 + offset + 0.23] {
            let i = divider.partition_point(|row| row[0] < z);
            let (a, b) = (divider[i - 1], divider[i]);
            let t = (z - a[0]) / (b[0] - a[0]);
            let at = |j: usize| a[j] + (b[j] - a[j]) * t;
            let (x, y, half) = (at(1), at(2), at(3));
            assert!(half >= 0.30);
            let mut keys = room.pins.clone();
            for side in [-1., 1.] {
                keys.extend(race_pages(x + side * half, z, 0., 0.).unwrap());
            }
            room.swap(w, &keys).unwrap();
            let cast = |ray: Ray| {
                w.query_pipeline.cast_ray_and_get_normal(
                    &w.bodies, &w.colliders, &ray, 2., true,
                    QueryFilter::only_fixed().exclude_sensors(),
                ).unwrap_or_else(|| panic!("missing freeway contact at {z}"))
            };
            for side in [-1., 1.] {
                let edge = x + side * half;
                // Neither the neighboring bank nor a hidden beam may
                // intercept wheels on the emergency shoulder.
                for distance in [0.15, 1., 2.] {
                    let p = point![edge + side * distance, y + 1., z];
                    let (handle, hit) = cast(Ray::new(p, -Vector::y()));
                    assert!(native_pavement(&w.colliders[handle]), "shoulder at {z}");
                    assert!(hit.normal.y > 0.95 && (hit.time_of_impact - 1.).abs() < 0.20);
                }
                // A bumper and the body above it must meet the same face,
                // with a non-road tag, before reaching opposing traffic.
                for lift in [0.20, 0.90] {
                    let p = point![edge + side, y + lift, z];
                    let (handle, hit) = cast(Ray::new(p, -Vector::x() * side));
                    assert_eq!(w.colliders[handle].user_data, Surface::Firm as u128);
                    assert!(!native_pavement(&w.colliders[handle]));
                    assert!((hit.time_of_impact - 1.).abs() < 0.01, "divider at {z}");
                }
            }
        }
    }
    // The signed installation uses these probes before its ordinary BRZ
    // drive. Restore the original window so no extra pages remain pinned.
    room.swap(w, &original).unwrap();
}
