//! Ground-level patrol lanes on the installed Harbor Loop. Each vehicle has
//! its own running clock so one crew can stop without freezing the others.
use std::f32::consts::{FRAC_PI_2, PI};

struct Route {
    start: [f32; 2], // centerline at the first turn, [x, z]
    north_south: bool,
    straight: f32,
    radius: f32,
    speed: f32,
}

const ROUTES: [Route; 5] = [
    // Preserve the original patrol beside the mud and sand strips.
    Route { start: [-334., -270.], north_south: false, straight: 180., radius: 5., speed: 7. },
    // North shore. Turn back before the raised bridge.
    Route { start: [-474., 270.], north_south: false, straight: 598., radius: 6.5, speed: 6. },
    // Western return through Headland. Both turns happen outside the tunnel.
    Route { start: [-540., -205.], north_south: true, straight: 410., radius: 6.5, speed: 6. },
    // East end of the south shore, separated from the first crew's U-turn.
    Route { start: [-132., -270.], north_south: false, straight: 256., radius: 6.5, speed: 6. },
    // Approach the workshop from the west without driving across spawn bays.
    Route { start: [-474., -270.], north_south: false, straight: 48., radius: 6.5, speed: 5. },
];

pub const COUNT: usize = ROUTES.len();

/// Return [x, z, yaw in radians] for a +Z-forward truck at road elevation 0.
/// Use distance along the lane for both straights and tangent semicircles.
pub fn pose(index: usize, time: f64) -> [f32; 3] {
    let route = &ROUTES[index];
    let (length, r) = (route.straight, route.radius);
    let arc = PI * r;
    let cycle = 2. * (length + arc);
    let d = (time * f64::from(route.speed)).rem_euclid(f64::from(cycle)) as f32;
    let (along, across, yaw) = if d < length {
        (d, r, FRAC_PI_2)
    } else if d < length + arc {
        let turn = (d - length) / r;
        (length + r * turn.sin(), r * turn.cos(), FRAC_PI_2 + turn)
    } else if d < 2. * length + arc {
        (2. * length + arc - d, -r, -FRAC_PI_2)
    } else {
        let turn = (d - 2. * length - arc) / r;
        (-r * turn.sin(), -r * turn.cos(), -FRAC_PI_2 + turn)
    };
    let [x, z] = route.start;
    if route.north_south {
        [x - across, z + along, yaw - FRAC_PI_2]
    } else {
        [x + along, z + across, yaw]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::PhysicsWorld;
    use rapier3d::prelude::*;

    #[test]
    fn every_patrol_follows_pavement_and_clears_the_tunnel() {
        let mut world = PhysicsWorld::new();
        world.select_map("harbor_loop").unwrap();
        world.query_pipeline.update(&world.colliders);
        assert_eq!(pose(0, 0.), [-334., -265., FRAC_PI_2]);
        // Allow a 7 m truck plus its mirrors and roof beacon at any stop.
        let shape = SharedShape::cuboid(1.35, 1.5, 3.5);
        for (index, route) in ROUTES.iter().enumerate() {
            let cycle = 2. * (route.straight + PI * route.radius);
            for sample in 0..=cycle.ceil() as usize {
                // Avoid casting exactly on a seam between adjacent deck boxes.
                let t = (sample as f64 + 0.125) / f64::from(route.speed);
                let [x, z, yaw] = pose(index, t);
                let truck = Isometry::new(vector![x, 1.65, z], vector![0., yaw, 0.]);
                let obstruction = world.query_pipeline.intersection_with_shape(
                    &world.bodies, &world.colliders, &truck, &*shape, QueryFilter::only_fixed(),
                );
                assert!(obstruction.is_none(), "route {index} obstructed at {x}, {z}");
                let down = Ray::new(point![x, 1., z], -Vector::y());
                let (floor, distance) = world.query_pipeline.cast_ray(
                    &world.bodies, &world.colliders, &down, 1.1, true, QueryFilter::only_fixed(),
                ).expect("patrol left the road");
                assert_eq!(world.colliders[floor].user_data, crate::weather::pavement::PAVEMENT_TAG);
                // The north shore crosses the sloping helipad access deck.
                // Its top is 6 cm at z=238, falling 12 cm over 64 m.
                // At the lane (z=263.5) it sits 12.19 mm above the road.
                let expected_y = if index == 1 && (x + 450.).abs() < 11.3923 {
                    (0.06 - (z - 238.) * (0.12 / 64.)).max(0.)
                } else { 0. };
                assert!((1. - distance - expected_y).abs() < 0.01,
                    "route {index} at {x}, {z}: expected deck {expected_y}, got {}", 1. - distance);
                // Heading, including both loop seams, matches forward travel.
                let [nx, nz, _] = pose(index, t + 0.05);
                let advance = (nx - x) * yaw.sin() + (nz - z) * yaw.cos();
                assert!((advance - route.speed * 0.05).abs() < 0.002);
            }
        }
    }
}
