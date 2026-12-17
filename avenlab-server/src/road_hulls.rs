//! One solid chassis per vehicle. Roof and lower shell are two small convex
//! children of that single collider. Wheel support, mass and inertia retain
//! their existing owners. Mirror probes and loose trim never belong to it.
use crate::vehicle_setup::{AE86, BRZ, CAMARO};
use crate::vehicle_state::VehicleConfig;
use rapier3d::prelude::*;
use std::sync::LazyLock;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RoadHull {
    Ae86,
    Brz,
    Camaro,
}

struct Profile {
    // The authored shell centerline can be slightly offset from the rig.
    center_x: Real,
    // [z, lower half width, shoulder y, upper half width, deck/hood y]
    body: [[Real; 5]; 8],
    // [z, half width, y] around the glazing and roof.
    cabin: [[Real; 3]; 6],
}

impl RoadHull {
    // Symmetric sections of the installed outer skins and glass, omitting
    // mirrors, wings and wheels. The GLB section heights are relative to each
    // stock chassis origin (0.855, 0.895 and 0.905 m above level ground).
    // Only the bottom plane is fixed to the original suspension clearance.
    fn profile(self) -> Profile {
        match self {
            Self::Ae86 => Profile {
                center_x: -0.029,
                body: [
                    [-2.08, 0.66, -0.33, 0.60, -0.31],
                    [-1.95, 0.77, -0.06, 0.71,  0.055],
                    [-1.25, 0.84, -0.10, 0.77,  0.065],
                    [ 0.82, 0.82, -0.10, 0.77,  0.045],
                    [ 1.38, 0.83, -0.16, 0.72, -0.025],
                    [ 1.80, 0.76, -0.22, 0.68, -0.125],
                    [ 1.99, 0.71, -0.31, 0.64, -0.235],
                    [ 2.09, 0.60, -0.33, 0.56, -0.305],
                ],
                cabin: [
                    [-1.94, 0.70,  0.005],
                    [-1.00, 0.61,  0.370],
                    [-0.65, 0.56,  0.418],
                    [ 0.09, 0.58,  0.393],
                    [ 0.38, 0.67,  0.255],
                    [ 0.80, 0.74,  0.005],
                ],
            },
            Self::Brz => Profile {
                // Give the bumper beams enough vertical overlap for a horizontal
                // normal in rear-end impacts, even under braking pitch.
                center_x: 0.006,
                body: [
                    [-2.11, 0.25, -0.26, 0.19, -0.240],
                    [-2.00, 0.63, -0.22, 0.40, -0.015],
                    [-1.71, 0.89, -0.18, 0.75, -0.005],
                    [-1.43, 0.97, -0.19, 0.77, -0.010],
                    [ 1.10, 0.92, -0.20, 0.75, -0.055],
                    [ 1.65, 0.91, -0.24, 0.76, -0.155],
                    [ 1.91, 0.64, -0.29, 0.56, -0.240],
                    [ 2.12, 0.29, -0.295, 0.21, -0.270],
                ],
                cabin: [
                    [-1.84, 0.71, -0.020],
                    [-1.01, 0.64,  0.247],
                    [-0.64, 0.59,  0.315],
                    [-0.27, 0.57,  0.329],
                    [ 0.16, 0.64,  0.297],
                    [ 0.82, 0.76, -0.050],
                ],
            },
            Self::Camaro => Profile {
                center_x: -0.023,
                body: [
                    [-2.42, 0.30, -0.20, 0.18, -0.110],
                    [-2.25, 0.76, -0.13, 0.65,  0.065],
                    [-1.78, 0.93, -0.06, 0.82,  0.135],
                    [-1.34, 0.95, -0.03, 0.83,  0.135],
                    [ 0.90, 0.92, -0.03, 0.77,  0.115],
                    [ 1.70, 0.92, -0.06, 0.78,  0.045],
                    [ 2.01, 0.81, -0.12, 0.66, -0.015],
                    [ 2.31, 0.20, -0.27, 0.10, -0.180],
                ],
                cabin: [
                    [-2.04, 0.74, 0.095],
                    [-1.17, 0.63, 0.436],
                    [-0.80, 0.60, 0.445],
                    [-0.32, 0.61, 0.455],
                    [ 0.19, 0.65, 0.405],
                    [ 0.88, 0.76, 0.095],
                ],
            },
        }
    }

    fn build(self, half_height: Real) -> SharedShape {
        let p = self.profile();
        let mut shell = Vec::with_capacity(48);
        for [z, width, shoulder, upper, top] in p.body {
            for sign in [-1., 1.] {
                shell.push(point![p.center_x + sign * width, -half_height, z]);
                shell.push(point![p.center_x + sign * width, shoulder, z]);
                shell.push(point![p.center_x + sign * upper, top, z]);
            }
        }
        let mut cabin = Vec::with_capacity(12);
        for [z, width, y] in p.cabin {
            cabin.push(point![p.center_x - width, y, z]);
            cabin.push(point![p.center_x + width, y, z]);
        }
        SharedShape::compound(vec![
            (Isometry::identity(), SharedShape::convex_hull(&shell).expect("valid road shell")),
            (Isometry::identity(), SharedShape::convex_hull(&cabin).expect("valid road cabin")),
        ])
    }
}

// Construct each immutable compound at most once, including when checking
// several recovery locations. Tuning cannot edit the stock hull dimensions.
pub(crate) fn shape(config: &VehicleConfig) -> SharedShape {
    static AE86_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Ae86.build(AE86.chassis_half_extents[1]));
    static BRZ_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Brz.build(BRZ.chassis_half_extents[1]));
    static CAMARO_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Camaro.build(CAMARO.chassis_half_extents[1]));
    match config.road_hull {
        Some(RoadHull::Ae86) => AE86_SHAPE.clone(),
        Some(RoadHull::Brz) => BRZ_SHAPE.clone(),
        Some(RoadHull::Camaro) => CAMARO_SHAPE.clone(),
        None => {
            let [x, y, z] = config.chassis_half_extents;
            SharedShape::cuboid(x, y, z)
        }
    }
}

// Keep the existing four bottom-out probes on the real shoulder corners.
// An imaginary box corner in empty space must never lift the car.
pub(crate) fn belly_samples(c: &VehicleConfig) -> [Point<Real>; 4] {
    let [x, y, z] = c.chassis_half_extents;
    let [mut cx, cy, cz] = c.chassis_com_offset;
    let [(tail, back), (nose, front)] = if let Some(hull) = c.road_hull {
        let p = hull.profile();
        cx += p.center_x;
        let body = p.body;
        [(body[2][0], body[2][1]), (body[5][0], body[5][1])]
    } else {
        [(-z, x), (z, x)]
    };
    [
        point![cx - back, cy - y, cz + tail],
        point![cx + back, cy - y, cz + tail],
        point![cx - front, cy - y, cz + nose],
        point![cx + front, cy - y, cz + nose],
    ]
}

impl VehicleConfig {
    /// Conservative placement box (half extents and local center). Protect
    /// existing bay margins and include the raised roof and wide rear arches
    /// without changing the suspension, mass properties or model anchor.
    pub(crate) fn clearance_box(&self) -> ([Real; 3], [Real; 3]) {
        self.clearance_with_margin(0.)
    }

    /// Padding is a reserve around the nominal chassis. Widened fenders
    /// occupy some of that reserve. Always include the entire fitted shell.
    pub(crate) fn clearance_with_margin(&self, padding: Real) -> ([Real; 3], [Real; 3]) {
        let mut half = self.chassis_half_extents;
        half[0] += padding;
        half[2] += padding;
        let mut center = self.chassis_com_offset;
        if self.road_hull.is_some() {
            let bounds = shape(self).compute_local_aabb();
            for i in 0..3 {
                let low = (-half[i]).min(bounds.mins[i]);
                let high = half[i].max(bounds.maxs[i]);
                half[i] = (high - low) * 0.5;
                center[i] += (high + low) * 0.5;
            }
        }
        (half, center)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle_setup::config_for_vehicle;

    #[test]
    fn parking_reserves_the_whole_shell_without_padding_the_widest_arch_twice() {
        let config = config_for_vehicle("brz").unwrap();
        let (half, center) = config.clearance_with_margin(0.08);
        let bounds = shape(&config).compute_local_aabb();
        for axis in [0, 2] {
            assert!(center[axis] - half[axis] <= bounds.mins[axis] + 1e-5);
            assert!(center[axis] + half[axis] >= bounds.maxs[axis] - 1e-5);
            assert!(half[axis] - center[axis].abs() >= config.chassis_half_extents[axis] + 0.08 - 1e-5);
        }
        // Nearest edge of a column in the regional airport garage.
        assert!(center[0].abs() + half[0] < 0.985);
    }

    #[test]
    fn aliases_and_tunes_keep_only_the_selected_road_hulls() {
        for (id, hull) in [
            ("Toyota_AE86", RoadHull::Ae86), ("camaro-2017", RoadHull::Camaro),
            ("scion-fr-s", RoadHull::Brz), ("brz", RoadHull::Brz),
        ] {
            let c = config_for_vehicle(id).unwrap();
            let patch = serde_json::json!({"mass": 1234});
            let tuned = crate::vehicle_tuning::validated_config(c, patch.as_object().unwrap()).unwrap();
            assert_eq!(tuned.road_hull, Some(hull));
            assert!(serde_json::to_value(tuned).unwrap().get("road_hull").is_none());
        }
        for id in ["charger70", "gt86", "cx30", "mini", "sierra", "supra", "tank", "louisiana"] {
            let c = config_for_vehicle(id).unwrap();
            assert_eq!(c.road_hull, None);
            assert_eq!(shape(&c).as_cuboid().unwrap().half_extents, Vector::from(c.chassis_half_extents));
        }
    }

    #[test]
    fn trimmed_corners_and_hood_air_clear_while_cabin_and_bumpers_stay_solid() {
        for id in ["ae86", "brz", "camaro"] {
            let c = config_for_vehicle(id).unwrap();
            let [x, y, z] = c.chassis_half_extents;
            let s = shape(&c);
            let children = s.as_compound().unwrap().shapes();
            assert_eq!(children.len(), 2);
            let (half, center) = c.clearance_box();
            assert!((center[1] - half[1] + y).abs() < 1e-5);
            for (_, child) in children {
                assert!(child.is_convex());
                let b = child.compute_local_aabb();
                for axis in 0..3 {
                    assert!(b.mins[axis] >= center[axis] - half[axis] - 1e-5);
                    assert!(b.maxs[axis] <= center[axis] + half[axis] + 1e-5);
                }
            }
            assert!(s.contains_local_point(&point![0., y - 0.04, -0.30]), "{id} roof");
            assert!(!s.contains_local_point(&point![0., y - 0.03, z - 0.35]), "{id} hood");
            for sign in [-1., 1.] {
                assert!(s.contains_local_point(&point![0., -y + 0.035, sign * (z - 0.06)]), "{id} bumper");
                assert!(!s.contains_local_point(&point![x - 0.03, -y + 0.035, sign * (z - 0.06)]), "{id} corner");
            }
        }
    }

    #[test]
    fn road_sections_follow_the_installed_roof_hood_tail_and_fenders() {
        // Independent GLB slices in nominal road coordinates. Cast against
        // Rapier so a wrong sign, local origin or station order is observable.
        for (id, vertical, rear_width) in [
            ("ae86", [(-1.90, 0.92), (-0.60, 1.28), (1.40, 0.82), (1.90, 0.70)], 0.84),
            ("brz", [(-1.90, 0.89), (-0.30, 1.23), (1.40, 0.79), (1.90, 0.66)], 1.00),
            ("camaro", [(-2.20, 0.99), (-0.40, 1.36), (1.40, 0.99), (2.10, 0.85)], 0.95),
        ] {
            let c = config_for_vehicle(id).unwrap();
            let origin = c.nominal_chassis_y(0.);
            let s = shape(&c);
            for (z, expected) in vertical {
                let ray = Ray::new(point![0., 2. - origin, z], -Vector::y());
                let top = 2. - s.cast_local_ray(&ray, 2., true).unwrap();
                assert!((top - expected).abs() < 0.04, "{id} top at z={z} was {top}");
            }
            let side = |sign: Real| {
                let ray = Ray::new(point![sign * 2., 0.62 - origin, -1.35], -sign * Vector::x());
                2. - s.cast_local_ray(&ray, 2., true).unwrap()
            };
            let width = (side(-1.) + side(1.)) * 0.5;
            assert!((width - rear_width).abs() < 0.04, "{id} rear half width was {width}");
        }
    }
}
