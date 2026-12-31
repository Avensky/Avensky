//! A tilted strut can hit the vertical lip of one road slab just before the
//! drivable top of the next. Both contacts must come from the same physical ray.
use rapier3d::prelude::*;
use crate::suspension_contact::{Wheel, CONTACT_EPSILON};
use crate::weather::pavement::PAVEMENT_TAG;

pub(super) fn cast<T>(
    wheel: &Wheel,
    handle: RigidBodyHandle,
    query: &QueryPipeline,
    bodies: &RigidBodySet,
    colliders: &ColliderSet,
    measure: impl Fn(&QueryPipeline) -> Option<T>,
) -> Option<T> {
    if let Some(contact) = measure(query) { return Some(contact); }

    let body = &bodies[handle];
    let dir = body.rotation() * -Vector::y();
    if dir.y >= 0. { return None; }
    let ray = Ray::new(body.position() * wheel.offset, dir);
    let groups = body.colliders().first().and_then(|h| colliders.get(*h))
        .map_or_else(|| crate::physics::vehicle_collision_groups(false), |c| c.collision_groups());
    let filter = QueryFilter::default().groups(groups).exclude_sensors().exclude_rigid_body(handle);
    let fixed_pavement = |h: ColliderHandle| {
        let c = &colliders[h];
        c.user_data == PAVEMENT_TAG && c.parent().is_none_or(|parent| bodies[parent].is_fixed())
    };
    let reach = wheel.ground_ray_length();
    let (edge, side) = query.cast_ray_and_get_normal(bodies, colliders, &ray, reach, true, filter)?;
    if !fixed_pavement(edge) || side.time_of_impact <= CONTACT_EPSILON || side.normal.y.abs() > 0.1 {
        return None;
    }
    // Skip only this nearly vertical pavement face. The first remaining
    // obstacle still blocks the ray. Harbor Gardens Way's overlap is 16 mm
    // high; a kerb, deck above a road, or a larger drop must keep its own edge.
    let (support, top) = query.cast_ray_and_get_normal(bodies, colliders, &ray,
        reach.min(side.time_of_impact + 0.03), true, filter.exclude_collider(edge))?;
    if !fixed_pavement(support) || top.time_of_impact < side.time_of_impact
        || top.normal.y < 0.7 || -dir.dot(&top.normal) < 0.7 {
        return None;
    }
    // Give the existing physics kernel the actual collider, the original
    // world-space wheel and its full suspension limits. Both force sensing and
    // network snapshots use that kernel's normal, length, compression and load.
    let mut support_query = QueryPipeline::new();
    support_query.update_incremental(colliders, &[support], &[], true);
    measure(&support_query)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aven_tire::{WheelId, steering::SteeringState};
    use crate::suspension_contact::{WheelConfig, build_suspension_contact_with_collider, cast_wheel_ground};
    use crate::vehicle_setup::BRZ;
    use crate::world::authored_layout::AuthoredLayout;

    #[test]
    fn waterfront_grade_seam_uses_the_measured_underlying_asphalt_only() {
        let map: serde_json::Value = serde_json::from_str(include_str!("assets/blocks/west_ridge_waterfront_colliders.json")).unwrap();
        let mut layout: AuthoredLayout = serde_json::from_value(map["authored_layout"].clone()).unwrap();
        layout.objects.retain(|o| matches!(o.id.as_str(), "geo-14-2-road-0" | "geo-14-3-road-0"));
        assert_eq!(layout.objects.len(), 2);

        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let roads = layout.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
        let road = |id: &str| bodies[roads[layout.objects.iter().position(|o| o.id == id).unwrap()]].colliders()[0];
        let lip = road("geo-14-2-road-0");
        let asphalt = road("geo-14-3-road-0");
        // The body origin here is the rear wheel mount. A 3% strut tilt
        // crosses the 16 mm vertical face at the end of the steeper slab.
        let car = bodies.insert(RigidBodyBuilder::dynamic().rotation(vector![0., 0., -0.03]));
        let wheel = Wheel::new(WheelConfig { id: WheelId::RL, offset: Point::origin(),
            rest_length: BRZ.suspension_rest_length, max_length: BRZ.suspension_max_length,
            radius: BRZ.wheel_radius, stiffness: 35_000., damping: 3_000., drive: true, steer: false });
        let mut query = QueryPipeline::new();
        query.update(&colliders);
        let mut just_floor = QueryPipeline::new();
        just_floor.update_incremental(&colliders, &[asphalt], &[], true);

        // Sweep four millimetres across the lip to accommodate f32 convex-hull
        // tolerances. The selected wheel pose must fail with the unmodified
        // central query while the same ray reaches the real floor beneath it.
        let groups = crate::physics::vehicle_collision_groups(false);
        let found = (0..400).any(|step| {
            bodies[car].set_translation(vector![-68.390 + step as f32 * 0.00001, 5.72, -94.4], true);
            let measure = |q: &QueryPipeline| cast_wheel_ground(&wheel, &bodies[car], q, &bodies, &colliders, car, groups);
            measure(&query).is_none() && measure(&just_floor).is_some()
                && cast(&wheel, car, &query, &bodies, &colliders, measure).is_some()
        });
        assert!(found, "the native ray must encounter the exposed Harbor Gardens Way end face");

        let ground = |q: &QueryPipeline, colliders: &ColliderSet| {
            cast_wheel_ground(&wheel, &bodies[car], q, &bodies, colliders, car, groups)
        };
        let expected = ground(&just_floor, &colliders).unwrap();
        let actual = cast(&wheel, car, &query, &bodies, &colliders, |q| ground(q, &colliders)).unwrap();
        assert!(actual.ground_normal.y > 0.99 && actual.compression > 0.);
        assert_eq!(actual.hit_point, expected.hit_point);
        assert_eq!(actual.ground_normal, expected.ground_normal);
        assert_eq!(actual.compression, expected.compression);
        let steering = SteeringState::default();
        let force = |q: &QueryPipeline| build_suspension_contact_with_collider(&wheel, &steering,
            &bodies[car], q, &bodies, &colliders, car, 3200., groups);
        let (handle, contact) = cast(&wheel, car, &query, &bodies, &colliders, force).unwrap();
        assert_eq!(handle, asphalt);
        assert!(contact.normal_force > 0.);
        assert_eq!(contact.normal_force, force(&just_floor).unwrap().1.normal_force);

        let mut open_gap = QueryPipeline::new();
        open_gap.update_incremental(&colliders, &[lip], &[], true);
        assert!(cast(&wheel, car, &open_gap, &bodies, &colliders, |q| ground(q, &colliders)).is_none());
        colliders[lip].user_data = 0; // The same face belonging to an ordinary wall must block the ray.
        assert!(cast(&wheel, car, &query, &bodies, &colliders, |q| ground(q, &colliders)).is_none());
    }
}
