//! Only authored ladder solids grant vertical movement. Use the same swept
//! capsule as walking so a ceiling or a closed hatch can still block ascent.
use super::*;

pub(crate) const TAG: u128 = 0x4c4144444552;
pub(crate) fn is_ladder(piece: &str) -> bool {
    matches!(
        piece,
        "stage-prop-91" | "stage-prop-92" | "stage-prop-237" | "works-access-ladder"
    )
}
pub(super) fn ascent(physics: &PhysicsWorld, feet: Vector<f32>, direction: Vector<f32>) -> bool {
    if direction.norm_squared() < 0.16 {
        return false;
    }
    let dir = direction.normalize();
    let origin = Point::from(feet + Vector::y() * 0.018);
    let Some((handle, hit)) = physics.query_pipeline.cast_ray_and_get_normal(
        &physics.bodies,
        &physics.colliders,
        &Ray::new(origin, dir),
        RADIUS + 0.105,
        true,
        QueryFilter::default().exclude_sensors(),
    ) else {
        return false;
    };
    let collider = &physics.colliders[handle];
    collider.user_data == TAG
        && hit.normal.dot(&dir) < -0.75
        && collider
            .parent()
            .is_none_or(|h| physics.bodies[h].is_fixed())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn approach(tag: u128, roof: bool, stop: u64, yaw: f32) -> (f32, f32, f32) {
        let mut physics = PhysicsWorld::new();
        let dir = Vector::new(yaw.sin(), 0.0, yaw.cos());
        physics
            .colliders
            .insert(ColliderBuilder::cuboid(20.0, 0.25, 20.0).translation(-Vector::y() * 0.25));
        physics.colliders.insert(
            ColliderBuilder::cuboid(0.5, 1.5, 0.12)
                .translation(dir * 1.6 + Vector::y() * 1.5)
                .rotation(Vector::y() * yaw)
                .user_data(tag),
        );
        physics.colliders.insert(
            ColliderBuilder::cuboid(2.0, 0.15, 2.0)
                .translation(dir * 3.72 + Vector::y() * 2.85)
                .rotation(Vector::y() * yaw),
        );
        if roof {
            physics
                .colliders
                .insert(ColliderBuilder::cuboid(3.0, 0.1, 3.0).translation(Vector::y() * 2.7));
        }
        physics.query_pipeline.update(&physics.colliders);
        let mut hub = Hub::default();
        hub.place_test_walker("worker", [0.0, 0.025, 0.0], true);
        let mut maximum = 0.0_f32;
        for tick in 0..185 {
            if tick < stop {
                hub.input(
                    "worker",
                    Motion {
                        x: dir.x,
                        z: dir.z,
                        ..Motion::default()
                    },
                    tick,
                );
            }
            hub.step(&physics, tick);
            maximum = maximum.max(hub.walkers["worker"].feet.y);
        }
        let p = hub.walkers["worker"].feet;
        (p.dot(&dir), p.y, maximum)
    }
    #[test]
    fn ascends_authored_ladders_to_rotated_platforms() {
        for yaw in [0.0, 1.2, -2.55] {
            let (distance, y, peak) = approach(TAG, false, 155, yaw);
            assert!(
                distance > 2.0 && (y - 3.0).abs() < 0.08 && peak < 3.35,
                "{distance} {y} {peak}"
            );
        }
    }
    #[test]
    fn ordinary_walls_roofs_and_stale_input_restrict_climbing() {
        assert!(approach(0, false, 185, 0.0).2 < 0.1);
        assert!(approach(TAG, true, 185, 0.0).2 < 1.1);
        let (_, y, peak) = approach(TAG, false, 50, 0.0);
        assert!(y < 0.08 && peak > 0.5 && peak < 2.0);
    }
}
