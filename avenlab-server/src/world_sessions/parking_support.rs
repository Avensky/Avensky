//! Fixed surfaces near edited bays, kept only for the lifetime of a retained
//! room. Share shape data without retaining the editor, cars or whole world.
use crate::physics::PhysicsWorld;
use rapier3d::prelude::*;
use std::collections::HashSet;

pub(crate) struct ParkingSupport {
    queries: QueryPipeline,
    colliders: ColliderSet,
    bodies: RigidBodySet,
}

pub(crate) fn level_support(
    queries: &QueryPipeline, bodies: &RigidBodySet, colliders: &ColliderSet,
    frame: &Isometry<f32>, x: f32, z: f32,
) -> bool {
    let ray = Ray::new(frame * point![x, 0.5, z], -Vector::y());
    queries.cast_ray_and_get_normal(
        bodies, colliders, &ray, 0.58, true, QueryFilter::only_fixed().exclude_sensors(),
    ).is_some_and(|(_, hit)| hit.normal.y > 0.95 && hit.time_of_impact >= 0.42)
}

impl ParkingSupport {
    pub(crate) fn capture(physics: &PhysicsWorld, bays: impl Iterator<Item = Aabb>) -> Self {
        let mut colliders = ColliderSet::new();
        let filter = QueryFilter::only_fixed().exclude_sensors();
        let mut copied = HashSet::new();
        for bounds in bays {
            physics.query_pipeline.colliders_with_aabb_intersecting_aabb(&bounds, |&handle| {
                let c = &physics.colliders[handle];
                if filter.test(&physics.bodies, handle, c) && copied.insert(handle) {
                    colliders.insert(ColliderBuilder::new(c.shared_shape().clone()).position(*c.position()));
                }
                true
            });
        }
        let mut queries = QueryPipeline::new();
        queries.update(&colliders);
        Self { queries, colliders, bodies: RigidBodySet::new() }
    }

    pub(crate) fn obstructs(&self, hull: &Isometry<f32>, clearance: &Cuboid) -> bool {
        self.queries.intersection_with_shape(
            &self.bodies, &self.colliders, hull, clearance, QueryFilter::default(),
        ).is_some()
    }

    pub(crate) fn supports(&self, frame: &Isometry<f32>, x: f32, z: f32) -> bool {
        level_support(&self.queries, &self.bodies, &self.colliders, frame, x, z)
    }
}
