//! One solid chassis per vehicle. Roof and lower shell are two small convex
//! children of that single collider. Wheel support, mass and inertia retain
//! their existing owners. Mirror probes and loose trim never belong to it.
use crate::vehicle_setup::{AE86, BRZ, CAMARO, GT86, SUPRA, staging_test_config, supra_1998_model_scale};
use crate::vehicle_state::VehicleConfig;
use rapier3d::prelude::*;
use std::sync::LazyLock;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RoadHull {
    Ae86,
    Brz,
    Gt86,
    Camaro,
    GrSupra,
    Supra1998,
}

struct Profile {
    // The authored shell centerline can be slightly offset from the rig.
    center_x: Real,
    // [drop below the old box, half width]. The new floor spans the axles
    // inside the wheel tracks. The original ends stay high for ramp approach.
    belly: [Real; 2],
    // [z, lower half width, shoulder y, upper half width, deck/hood y]
    body: [[Real; 5]; 8],
    // [z, half width, y] around the glazing and roof.
    cabin: [[Real; 3]; 6],
}

impl RoadHull {
    // Symmetric sections of the installed outer skins and glass, omitting
    // mirrors, wings and wheels. Heights are collider-local after registering
    // the GLB to the stock wheel plane or the staging model's authored origin.
    // Measure fixed floor panels independently of skirts, wheels and exhaust.
    fn profile(self) -> Profile {
        match self {
            Self::Ae86 => Profile {
                center_x: -0.029,
                belly: [0.345, 0.590],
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
                belly: [0.425, 0.670],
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
            Self::Gt86 => {
                // Same visible shell as the BRZ. The GT86 wheel centers
                // register it 20 mm higher relative to the body origin.
                let mut p = Self::Brz.profile();
                p.belly = [0.405, 0.670];
                // Keep the forward corners of the beam inside the nose fit.
                p.body[6][1] = 0.700;
                for station in &mut p.body {
                    station[2] += 0.020;
                    station[4] += 0.020;
                }
                for station in &mut p.cabin {
                    station[2] += 0.020;
                }
                p
            }
            Self::Camaro => Profile {
                center_x: -0.023,
                belly: [0.305, 0.660],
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
            Self::GrSupra => Profile {
                // The stock wheel plane places the chassis at 0.920 m, the
                // collider at 0.840 m. Bridge the waist inside the broad arches.
                center_x: 0.0,
                belly: [0.365, 0.680],
                body: [
                    [-2.212, 0.430, -0.230, 0.320, -0.180],
                    [-2.089, 0.582, -0.140, 0.430,  0.112],
                    [-1.760, 0.938, -0.090, 0.745,  0.110],
                    [-1.380, 0.984, -0.080, 0.790,  0.106],
                    [ 0.770, 0.940, -0.095, 0.790,  0.084],
                    [ 1.540, 0.953, -0.135, 0.780,  0.016],
                    [ 1.980, 0.635, -0.235, 0.480, -0.134],
                    [ 2.236, 0.212, -0.265, 0.145, -0.250],
                ],
                cabin: [
                    [-1.845, 0.695, 0.093],
                    [-1.110, 0.610, 0.353],
                    [-0.700, 0.580, 0.433],
                    [-0.400, 0.580, 0.450],
                    [-0.010, 0.640, 0.397],
                    [ 0.585, 0.745, 0.078],
                ],
            },
            Self::Supra1998 => {
                // Original measured source stations; world profile scales once.
                // Exclude the high rear wing.
                let mut p = Profile {
                    center_x: 0.007,
                    belly: [0.000, 0.000],
                    body: [
                        [-1.775, 0.430, -0.010, 0.250, 0.050],
                        [-1.597, 0.590,  0.080, 0.465, 0.242],
                        [-1.245, 0.705,  0.060, 0.565, 0.232],
                        [-0.900, 0.725,  0.055, 0.600, 0.224],
                        [ 0.710, 0.716,  0.030, 0.600, 0.192],
                        [ 1.415, 0.693, -0.035, 0.540, 0.099],
                        [ 1.685, 0.550, -0.075, 0.380, 0.008],
                        [ 1.825, 0.245,  0.005, 0.155, 0.016],
                    ],
                    cabin: [
                        [-1.595, 0.460, 0.232],
                        [-0.735, 0.480, 0.429],
                        [-0.440, 0.440, 0.477],
                        [-0.230, 0.435, 0.486],
                        [ 0.070, 0.485, 0.444],
                        [ 0.620, 0.570, 0.186],
                    ],
                };
                let scale = supra_1998_model_scale();
                p.center_x *= scale;
                for v in &mut p.belly { *v *= scale; }
                for station in &mut p.body { for v in station { *v *= scale; } }
                for station in &mut p.cabin { for v in station { *v *= scale; } }
                p
            },
        }
    }

    // Garage adjustments retain the same solid. Extreme legacy editor
    // settings may consume the entire available space below the old box.
    // Limit the extra depth in that case, keeping 5 cm static clearance.
    fn belly_drop(self, c: &VehicleConfig) -> Real {
        let room = c.nominal_chassis_y(0.) + c.chassis_com_offset[1] - c.chassis_half_extents[1] - 0.05;
        self.profile().belly[0].min(room.max(0.))
    }

    fn build(self, c: &VehicleConfig) -> SharedShape {
        let half_height = c.chassis_half_extents[1];
        let p = self.profile();
        let mut shell = Vec::with_capacity(52);
        for [z, width, shoulder, upper, top] in p.body {
            for sign in [-1., 1.] {
                shell.push(point![p.center_x + sign * width, -half_height, z]);
                shell.push(point![p.center_x + sign * width, shoulder, z]);
                shell.push(point![p.center_x + sign * upper, top, z]);
            }
        }
        // Four points in the existing lower solid give continuous support
        // across the floor without a new contact seam or separate collider.
        let drop = self.belly_drop(c);
        if drop > 0. {
            for z in [c.rear_axle_z, c.front_axle_z] {
                for sign in [-1., 1.] {
                    shell.push(point![p.center_x + sign * p.belly[1], -half_height - drop, z]);
                }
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

// Only extreme custom setups require a shallower floor. All ordinary
// setups share the immutable stock shape, including during recovery checks.
fn stock_shape(hull: RoadHull) -> &'static SharedShape {
    static AE86_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Ae86.build(&AE86));
    static BRZ_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Brz.build(&BRZ));
    static GT86_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Gt86.build(&GT86));
    static CAMARO_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::Camaro.build(&CAMARO));
    static GR_SUPRA_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| RoadHull::GrSupra.build(&SUPRA));
    static SUPRA_1998_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| {
        let stock = staging_test_config("stage-supra-1998").expect("staging Supra catalog entry");
        RoadHull::Supra1998.build(&stock)
    });
    match hull {
        RoadHull::Ae86 => &AE86_SHAPE,
        RoadHull::Brz => &BRZ_SHAPE,
        RoadHull::Gt86 => &GT86_SHAPE,
        RoadHull::Camaro => &CAMARO_SHAPE,
        RoadHull::GrSupra => &GR_SUPRA_SHAPE,
        RoadHull::Supra1998 => &SUPRA_1998_SHAPE,
    }
}

// Keep the Baja skid plate between the axles and inside the tire tracks.
// The old box extended its floor to the bumper corners, so those corners
// could strike first on a diagonal landing. The overhangs rise 100 mm
// while the roof, side walls and full parking envelope stay in place.
static BAJA_SHAPE: LazyLock<SharedShape> = LazyLock::new(|| {
    let c = staging_test_config("review-tacoma-baja").expect("Baja catalog entry");
    let [x, y, z] = c.chassis_half_extents;
    let mut shell = Vec::with_capacity(12);
    for p in belly_samples(&c) {
        shell.push(p - Vector::from(c.chassis_com_offset));
    }
    for width in [-x, x] {
        for end in [-z, z] {
            shell.push(point![width, -y + 0.10, end]);
            shell.push(point![width, y, end]);
        }
    }
    SharedShape::convex_hull(&shell).expect("valid Baja skid plate")
});

pub(crate) fn shape(config: &VehicleConfig) -> SharedShape {
    match config.road_hull {
        Some(hull) if hull.belly_drop(config) < hull.profile().belly[0] => hull.build(config),
        Some(hull) => stock_shape(hull).clone(),
        None if config.motorcycle => crate::vehicle_setup::electra_glide::hull(config),
        None if config.pickup.is_some_and(|p| p.independent_rear) => BAJA_SHAPE.clone(),
        None => {
            let [x, y, z] = config.chassis_half_extents;
            SharedShape::cuboid(x, y, z)
        }
    }
}

// Keep the existing four bottom-out probes on the real bottom face.
// An imaginary box corner in empty space must never lift the car.
pub(crate) fn belly_samples(c: &VehicleConfig) -> [Point<Real>; 4] {
    let [x, _, z] = c.chassis_half_extents;
    let [mut cx, _, cz] = c.chassis_com_offset;
    let y = c.chassis_floor_y();
    let [(tail, back), (nose, front)] = if let Some(hull) = c.road_hull {
        let p = hull.profile();
        cx += p.center_x;
        if p.belly[1] > 0. {
            [(c.rear_axle_z, p.belly[1]), (c.front_axle_z, p.belly[1])]
        } else {
            [(p.body[2][0], p.body[2][1]), (p.body[5][0], p.body[5][1])]
        }
    } else if c.wheeled_ground() {
        // Sample the working floor inside the tire tracks. Box overhangs
        // can extend far beyond either axle on a bus or a rigid trailer.
        // Axles are body-local, including on the offset forklift chassis.
        let probe = |axle: Real, track: Real| ((axle - cz).clamp(-z, z), x.min(track * 0.5));
        [probe(c.rear_axle_z, c.rear_track_width), probe(c.front_axle_z, c.front_track_width)]
    } else {
        [(-z, x), (z, x)]
    };
    [
        point![cx - back, y, cz + tail],
        point![cx + back, y, cz + tail],
        point![cx - front, y, cz + nose],
        point![cx + front, y, cz + nose],
    ]
}

impl VehicleConfig {
    /// Signed height of the lowest solid point in the chassis frame.
    pub(crate) fn chassis_floor_y(&self) -> Real {
        self.chassis_com_offset[1] - self.chassis_half_extents[1]
            - self.road_hull.map_or(0., |h| h.belly_drop(self))
    }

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
        if let Some(hull) = self.road_hull {
            let mut bounds = stock_shape(hull).compute_local_aabb();
            bounds.mins.y = self.chassis_floor_y() - self.chassis_com_offset[1];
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
    use crate::vehicle_setup::{config_for_vehicle, staging_fleet_config};

    fn pilot(id: &str) -> VehicleConfig {
        config_for_vehicle(id).or_else(|| staging_fleet_config(id)).unwrap()
    }

    #[test]
    fn fleet_floors_are_solid_between_axles_and_fit_the_parking_envelope() {
        for id in crate::vehicle_setup::road_test_fleet() {
            let c = pilot(id);
            assert!(c.wheeled_ground(), "{id}");
            let solid = shape(&c);
            let ride = c.nominal_chassis_y(0.);
            let floor = ride + c.chassis_floor_y();
            let [cx, cy, cz] = c.chassis_com_offset;
            let (half, center) = c.clearance_box();
            assert!(floor >= 0.05, "{id}");
            assert!((center[1] - half[1] - c.chassis_floor_y()).abs() < 1e-5, "{id}");
            for (i, sample) in belly_samples(&c).iter().enumerate() {
                let p = *sample - Vector::from(c.chassis_com_offset);
                assert!((p.y - solid.compute_local_aabb().mins.y).abs() < 1e-5, "{id}");
                if let Some(compound) = solid.as_compound() {
                    // The probes sit exactly on convex vertices. Test every
                    // face plane directly to avoid ambiguous edge projections.
                    let (pose, shell) = &compound.shapes()[0];
                    let local = pose.inverse_transform_point(&p);
                    let poly = shell.as_convex_polyhedron().unwrap();
                    for face in poly.faces() {
                        let index = poly.vertices_adj_to_face()[face.first_vertex_or_edge as usize];
                        let origin = poly.points()[index as usize];
                        assert!(face.normal.dot(&(local - origin)) < 1e-4, "{id} {p:?}");
                    }
                } else if let Some(poly) = solid.as_convex_polyhedron() {
                    assert!(poly.points().iter().any(|v| (v - p).norm() < 1e-5), "{id} probe {p:?}");
                } else {
                    let extents = solid.as_cuboid().unwrap().half_extents;
                    assert!(p.x.abs() <= extents.x && p.z.abs() <= extents.z, "{id} {p:?}");
                    let axle = if i < 2 { c.rear_axle_z } else { c.front_axle_z };
                    assert!((sample.z - axle).abs() < 1e-5, "{id}");
                }
            }
            for row in 0..=16 {
                let z = c.rear_axle_z + c.wheelbase() * row as Real / 16.;
                for column in -5..=5 {
                    // A motorcycle is narrower than the one-meter car test strip.
                    // Sample to just inside both sides, keeping all 11 probes.
                    let span = (c.chassis_half_extents[0] - 0.001).min(0.5);
                    let x = column as Real * span / 5.;
                    let ray = Ray::new(point![x - cx, -ride - cy, z - cz], Vector::y());
                    let hit = solid.cast_local_ray(&ray, 1., true).unwrap_or_else(|| panic!("{id} uncovered at {x}, {z}"));
                    assert!((hit - floor).abs() < 0.001, "{id} at {x}, {z} hit {hit}");
                }
            }
        }
    }

    #[test]
    fn baja_skid_plate_clears_overhangs_and_preserves_the_stock_envelope() {
        let c = pilot("review-tacoma-baja");
        let [x, y, z] = c.chassis_half_extents;
        let solid = shape(&c);
        let old_box = SharedShape::cuboid(x, y, z);
        assert_eq!(solid.compute_local_aabb(), old_box.compute_local_aabb());
        assert_eq!(c.clearance_box(), (c.chassis_half_extents, c.chassis_com_offset));
        let ride = c.nominal_chassis_y(0.);
        let floor = ride + c.chassis_floor_y();
        assert!((floor - 0.235).abs() < 1e-5);
        for sign in [-1., 1.] {
            let ray = Ray::new(point![0., -ride, sign * (z - 0.01)], Vector::y());
            let end = solid.cast_local_ray(&ray, 1., true).unwrap();
            assert!((end - floor - 0.10).abs() < 0.005);
            let tilt = Isometry::from_parts(Translation::identity(),
                Rotation::from_euler_angles(0.14, 0., sign * 0.14));
            assert!(solid.compute_aabb(&tilt).mins.y - old_box.compute_aabb(&tilt).mins.y > 0.09);
        }
        for id in ["sierra", "review-sierra-2500-hd-double-cab", "review-tacoma-trd-pro-2024"] {
            let other = pilot(id);
            assert_eq!(shape(&other).as_cuboid().unwrap().half_extents,
                Vector::from(other.chassis_half_extents), "{id}");
        }
    }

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
            ("gt86", RoadHull::Gt86), ("toyota-gt86", RoadHull::Gt86), ("Toyota_GT86", RoadHull::Gt86),
            ("supra", RoadHull::GrSupra), ("A90", RoadHull::GrSupra),
            ("Toyota_Supra", RoadHull::GrSupra), ("gr-supra", RoadHull::GrSupra),
            ("supra-2020", RoadHull::GrSupra), ("stage-supra-1998", RoadHull::Supra1998),
        ] {
            let c = pilot(id);
            let patch = serde_json::json!({"mass": 1234});
            let tuned = crate::vehicle_tuning::validated_config(c, patch.as_object().unwrap()).unwrap();
            assert_eq!(tuned.road_hull, Some(hull));
            assert!(serde_json::to_value(tuned).unwrap().get("road_hull").is_none());
        }
        assert!(config_for_vehicle("stage-supra-1998").is_none());
        assert!(config_for_vehicle("supra-1998").is_none());
        for id in ["charger70", "cx30", "mini", "sierra", "tank", "louisiana"] {
            let c = config_for_vehicle(id).unwrap();
            assert_eq!(c.road_hull, None);
            assert_eq!(shape(&c).as_cuboid().unwrap().half_extents, Vector::from(c.chassis_half_extents));
        }
    }

    #[test]
    fn lower_chassis_follows_the_registered_floor_without_moving_bumper_beams() {
        for (id, ride, offset, floor) in [
            ("ae86", 0.855, 0.0, 0.160),
            ("brz", 0.895, 0.0, 0.120),
            ("gt86", 0.885, 0.0, 0.130),
            ("camaro", 0.905, 0.0, 0.200),
            ("supra", 0.920, -0.080, 0.115),
            ("stage-supra-1998", 0.510 * supra_1998_model_scale(), 0.050 * supra_1998_model_scale(), 0.11296 * supra_1998_model_scale()),
        ] {
            let c = pilot(id);
            assert!((c.nominal_chassis_y(0.) - ride).abs() < 1e-5);
            assert_eq!(c.chassis_com_offset, [0., offset, 0.]);
            let shape = shape(&c);
            assert!((ride + offset + shape.compute_local_aabb().mins.y - floor).abs() < 1e-5);
            for point in belly_samples(&c) {
                assert!((ride + point.y - floor).abs() < 1e-5);
            }
            for i in 0..=16 {
                let z = c.rear_axle_z + c.wheelbase() * (i as Real / 16.);
                for x in [-0.5, 0., 0.5] {
                    let ray = Ray::new(point![x, -ride - offset, z], Vector::y());
                    let y = shape.cast_local_ray(&ray, 1., true).unwrap();
                    assert!((y - floor).abs() < 0.001, "{id} at {x}, {z} hit {y}");
                }
            }
            let ends = shape.compute_local_aabb();
            for z in [ends.mins.z + 0.005, ends.maxs.z - 0.005] {
                let ray = Ray::new(point![0., -ride - offset, z], Vector::y());
                let y = shape.cast_local_ray(&ray, 1., true).unwrap();
                assert!((y - (ride + offset - c.chassis_half_extents[1])).abs() < 0.006,
                    "{id} approach clearance changed at {z}");
            }
            if !matches!(id, "supra" | "stage-supra-1998") { continue; }
            // Compare the verified source-space beam sections in their
            // registered world frame, not the old undersized body.
            for z in [ends.mins.z + 0.005, ends.maxs.z - 0.005] {
                let scale = if id == "stage-supra-1998" { supra_1998_model_scale() } else { 1. };
                for y in [0.485 * scale, 0.510 * scale] {
                    assert!(shape.contains_local_point(&point![0., y - ride - offset, z]), "{id} beam at {z}, {y}");
                }
            }
        }
    }

    #[test]
    fn floor_tracks_garage_height_and_stays_above_ground_on_extreme_editor_setups() {
        for id in ["ae86", "brz", "gt86", "camaro", "supra"] {
            let c = pilot(id);
            let stock = shape(&c).compute_local_aabb();
            for height in [-2, 2] {
                let tune = crate::vehicle_tuning::garage_ride(c, &serde_json::json!({"height":height})).unwrap();
                assert_eq!(shape(&tune).compute_local_aabb(), stock);
                assert_eq!(tune.chassis_floor_y(), c.chassis_floor_y());
            }
            // Narrow the tire radius until the untrimmed floor would have
            // only 25 mm clearance. Keep the historical 50 mm editor guard.
            let clearance = c.nominal_chassis_y(0.) + c.chassis_floor_y();
            let patch = serde_json::json!({"wheel_radius": c.wheel_radius - clearance + 0.025});
            let tuned = crate::vehicle_tuning::validated_config(c, patch.as_object().unwrap()).unwrap();
            let bounds = shape(&tuned).compute_local_aabb();
            assert!((tuned.nominal_chassis_y(0.) + tuned.chassis_floor_y() - 0.05).abs() < 1e-5);
            assert!((bounds.mins.y + tuned.chassis_com_offset[1] - tuned.chassis_floor_y()).abs() < 1e-5);
            let (half, center) = tuned.clearance_box();
            assert!((center[1] - half[1] - tuned.chassis_floor_y()).abs() < 1e-5);
            assert!((bounds.maxs - stock.maxs).norm() < 1e-5);
            assert_eq!(shape(&c).compute_local_aabb(), stock);
        }
    }

    #[test]
    fn trimmed_corners_and_hood_air_clear_while_cabin_and_bumpers_stay_solid() {
        for id in crate::road_damage::PILOTS {
            let c = pilot(id);
            let [x, y, z] = c.chassis_half_extents;
            let s = shape(&c);
            let children = s.as_compound().unwrap().shapes();
            assert_eq!(children.len(), 2);
            let (half, mut center) = c.clearance_box();
            // Clearance is chassis-local, the child shapes are collider-local.
            for (v, offset) in center.iter_mut().zip(c.chassis_com_offset) {
                *v -= offset;
            }
            assert!((center[1] - half[1] + c.chassis_com_offset[1] - c.chassis_floor_y()).abs() < 1e-5);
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
        for (id, vertical, rear_z, rear_width) in [
            ("ae86", [(-1.90, 0.92), (-0.60, 1.28), (1.40, 0.82), (1.90, 0.70)], -1.35, 0.84),
            ("brz", [(-1.90, 0.89), (-0.30, 1.23), (1.40, 0.79), (1.90, 0.66)], -1.35, 1.00),
            ("gt86", [(-1.90, 0.90), (-0.30, 1.24), (1.40, 0.80), (1.90, 0.67)], -1.35, 1.00),
            ("camaro", [(-2.20, 0.99), (-0.40, 1.36), (1.40, 0.99), (2.10, 0.85)], -1.35, 0.95),
            ("supra", [(-1.98, 0.944), (-0.99, 1.218), (1.54, 0.843), (2.09, 0.646)], -1.54, 0.960),
            // Re-sampled above the fitted tire plane (model Y = -0.070305).
            // At the tail use the trunk lid beneath the separate raised wing.
            ("stage-supra-1998", [(-1.597, 0.840), (-0.266, 1.064), (1.42, 0.680), (1.597, 0.625)], -1.35, 0.652),
        ] {
            let c = pilot(id);
            let origin = c.nominal_chassis_y(0.) + c.chassis_com_offset[1];
            let s = shape(&c);
            let scale = if id == "stage-supra-1998" { supra_1998_model_scale() } else { 1. };
            for (z, expected) in vertical {
                let (z, expected) = (z * scale, expected * scale);
                let ray = Ray::new(point![0., 2. - origin, z], -Vector::y());
                let top = 2. - s.cast_local_ray(&ray, 2., true).unwrap();
                assert!((top - expected).abs() < 0.04, "{id} top at z={z} was {top}");
            }
            let side = |sign: Real| {
                let ray = Ray::new(point![sign * 2., 0.62 * scale - origin, rear_z * scale], -sign * Vector::x());
                2. - s.cast_local_ray(&ray, 2., true).unwrap()
            };
            let width = (side(-1.) + side(1.)) * 0.5;
            assert!((width - rear_width * scale).abs() < 0.04, "{id} rear half width was {width}");
        }
    }
}
