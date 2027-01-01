//! Server-owned breakaway state. This never adds mass or a physical obstacle.
//! In wire order each two-bit slot is intact / flexing / loose / detached.
mod hood;
pub(crate) mod suspension;
#[cfg(test)]
mod strut_tests;
pub(crate) use hood::Hood;
use crate::{
    physics::{PhysicsWorld, vehicle_collision_groups},
    road_hulls::RoadHull,
    vehicle_state::VehicleConfig,
    vehicle_setup::supra_1998_model_scale,
};
use rapier3d::{parry::query::ShapeCastOptions, prelude::*};

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Wear {
    pub(crate) hood: Hood,
    pub(crate) suspension: [suspension::Strut; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub(crate) tires: [crate::tire_thermals::Condition; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub(crate) pre_step_deck_velocity: Vector<Real>,
    pub(crate) scrape_pending: Real,
    separation: [Real; 7],
    flex: [Real; 7],
    last_pose: Option<Isometry<Real>>,
    pub(crate) pre_step_velocity: Vector<Real>,
    pub(crate) pre_step_spin: Option<Vector<Real>>,
}

impl Wear {
    fn tick(&mut self, parts: &mut u16, hits: [Real; 7], dt: Real) {
        for (slot, speed) in hits.into_iter().enumerate() {
            let shift = 2 * slot;
            let old = (*parts >> shift) & 3;
            if old == 3 {
                continue;
            }
            self.flex[slot] = (self.flex[slot] - dt).max(0.);
            let mut state = if old == 1 && self.flex[slot] == 0. {
                0
            } else {
                old
            };
            // Playtest tuning in m/s. Mirrors sense relative movement while
            // bumper covers use the change in velocity from actual impulses.
            let (brush, loose, release) = match slot {
                0 | 1 => (0.8, 4., 8.),
                2 | 3 => (1., 4.5, 10.),
                4 | 5 => (3., 8., 14.),
                _ => (3., 7., hood::BREAK_SPEED),
            };
            if speed.is_finite() && speed >= brush {
                if self.separation[slot] <= 0. {
                    if speed >= release || (old == 2 && speed >= loose) {
                        state = 3;
                    } else if speed >= loose {
                        state = 2;
                    } else if old < 2 {
                        state = 1;
                        self.flex[slot] = 0.38;
                    }
                }
                // Require a distinct contact, not another solver step.
                self.separation[slot] = 0.18;
            } else {
                self.separation[slot] = (self.separation[slot] - dt).max(0.);
            }
            *parts = (*parts & !(3 << shift)) | (state << shift);
        }
    }
}

// Outboard glass and housing only. Chassis coordinates are +X left, +Z
// forward. Y below is measured from the stock wheel plane, not the roof.
fn mirrors(model: RoadHull, ride: Real) -> [(Point<Real>, Vector<Real>); 2] {
    let (left, right, y, z, half) = match model {
        RoadHull::Brz => (0.956, -0.953, 0.884, 0.33, vector![0.055, 0.064, 0.087]),
        RoadHull::Gt86 => (0.956, -0.953, 0.894, 0.33, vector![0.055, 0.064, 0.087]),
        RoadHull::Camaro => (0.956, -1.001, 1.035, 0.386, vector![0.033, 0.073, 0.109]),
        RoadHull::Ae86 => (0.881, -0.939, 0.892, 0.483, vector![0.051, 0.063, 0.078]),
        RoadHull::GrSupra => (0.960, -0.960, 0.974, 0.138, vector![0.048, 0.054, 0.090]),
        // The trial mirrors are fixed to the raised shell. Their measured
        // midpoint is 0.713 m in model space, above a -0.070 m tire plane.
        RoadHull::Supra1998 => (0.753, -0.739, 0.783, 0.289, vector![0.043, 0.069, 0.078]),
    };
    let scale = if matches!(model, RoadHull::Supra1998) { supra_1998_model_scale() } else { 1. };
    let ride = if matches!(model, RoadHull::Supra1998) { 0.510 * scale } else { ride };
    [
        (point![left * scale, y * scale - ride, z * scale], half * scale),
        (point![right * scale, y * scale - ride, z * scale], half * scale),
    ]
}

/// Use the actual impulsive contacts in the car's local frame. A normal on
/// the floor or roof must not pop a door or either bumper.
pub(crate) fn panel_hits(
    hits: &mut [Real; 7],
    pair: &ContactPair,
    own: ColliderHandle,
    body: &RigidBody,
    config: &VehicleConfig,
    pre_step_velocity: Vector<Real>,
) {
    // Collider-local lengths in metres. Include the beam under each
    // cover. The A80 has a shorter shell with a much lower chassis origin.
    let half_length = config.chassis_half_extents[2];
    let (nose, tail, cover_top, door_x, door_z, door_top) = match config.road_hull {
        Some(RoadHull::GrSupra) => (1.37, -1.58, -0.10, 0.78, -0.72..0.445, 0.20),
        Some(RoadHull::Supra1998) => {
            let s = supra_1998_model_scale();
            (1.31*s, -1.54*s, 0.13*s, 0.58*s, -0.52*s..0.562*s, 0.23*s)
        },
        _ => (
            0.72 * half_length,
            -0.72 * half_length,
            0.085,
            0.61,
            -0.75..0.75,
            0.19,
        ),
    };
    // CCD can consume the entire impulse before the final manifold is
    // reported. Recover only the velocity lost along an active contact
    // normal in this substep. Never count the same loss once per point.
    let first = pair.collider1 == own;
    let fallback = pair.has_any_active_contact && pair.total_impulse_magnitude() == 0.;
    let loss = (pre_step_velocity - body.linvel()) * if first { 1. } else { -1. };
    for manifold in &pair.manifolds {
        let normal = body
            .rotation()
            .inverse_transform_vector(&manifold.data.normal);
        if normal.y.abs() > 0.60 {
            continue;
        }
        let projected = loss.dot(&manifold.data.normal);
        if fallback && projected < 1. {
            continue;
        }
        let child = if first {
            manifold.subshape_pos1
        } else {
            manifold.subshape_pos2
        };
        for contact in &manifold.points {
            if contact.data.impulse <= 0. && !(fallback && contact.dist <= 0.) {
                continue;
            }
            let local = if first {
                contact.local_p1
            } else {
                contact.local_p2
            };
            let p = child.map_or(local, |pose| pose * local);
            let dv = contact.data.impulse / body.mass().max(1.);
            let mut hit = |slot: usize| {
                if fallback {
                    hits[slot] = hits[slot].max(projected);
                } else {
                    hits[slot] += dv;
                }
            };
            if normal.z.abs() >= 0.28 && (p.z >= nose || p.z <= tail) && p.y <= cover_top {
                hit(if p.z > 0. { 2 } else { 3 });
            }
            // A severe frontal load reaches the hood latch through the beam.
            if normal.z.abs() > 0.65 && p.z >= half_length * 0.56 && p.y <= 0.115 {
                hit(6);
            }
            // Central side strike only. Exclude front and rear wheel arches.
            if normal.x.abs() > 0.7 && p.x.abs() > door_x && door_z.contains(&p.z) && p.y < door_top
            {
                hit(if p.x > 0. { 4 } else { 5 });
            }
        }
    }
}

impl PhysicsWorld {
    pub(crate) fn next_road_parts(
        &self,
        id: &str,
        model: RoadHull,
        mut hits: [Real; 7],
        dt: Real,
    ) -> (Wear, u16) {
        let vehicle = &self.vehicles[id];
        let handle = vehicle.body;
        let body = &self.bodies[handle];
        let health = &self.vehicle_health[id];
        let mut wear = health.road_wear;
        let pose = *body.position();
        let previous = wear.last_pose.replace(pose).unwrap_or(pose);
        let inactive = vehicle.yard_custody
            || vehicle.carried_by.is_some()
            || health.spawn_protection_s > 0.
            || !body.is_enabled();
        if inactive {
            hits = [0.; 7];
        } else {
            // A teleport/recovery must never sweep an entire street. The
            // normal integration step is 1/120 s, even at the top speed.
            if (pose.translation.vector - previous.translation.vector).norm_squared() < 1.5 * 1.5 {
                for (i, (center, half)) in mirrors(model, vehicle.config.nominal_chassis_y(0.))
                    .into_iter()
                    .enumerate()
                {
                    if (health.road_parts >> (2 * i)) & 3 == 3
                        || (health.road_parts >> (8 + 2 * i)) & 3 == 3
                    {
                        continue;
                    }
                    let end = pose * center;
                    let start = previous * center;
                    let travel = end - start;
                    if travel.norm_squared() < (0.8 * dt).powi(2) && self.vehicles.len() == 1 {
                        continue;
                    }
                    let cast = Isometry::from_parts(start.coords.into(), previous.rotation);
                    let filter = QueryFilter::default()
                        .exclude_rigid_body(handle)
                        .exclude_sensors()
                        .groups(vehicle_collision_groups(false));
                    if let Some((hit, _)) = self.query_pipeline.cast_shape(
                        &self.bodies,
                        &self.colliders,
                        &cast,
                        &travel,
                        &Cuboid::new(half),
                        ShapeCastOptions::with_max_time_of_impact(1.),
                        filter,
                    ) {
                        let other = self.colliders[hit]
                            .parent()
                            .map(|h| self.bodies[h].velocity_at_point(&end))
                            .unwrap_or_default();
                        let relative = travel / dt - other;
                        // Suppress vertical bounce when passing over a crest.
                        let up = pose.rotation * Vector::y();
                        hits[i] = (relative - up * relative.dot(&up)).norm();
                    }
                }
            }
            if hits.iter().any(|h| *h > 0.)
                && (self.garage_protected(id) || self.dive_protected(id))
            {
                hits = [0.; 7];
            }
        }
        let mut parts = health.road_parts;
        wear.tick(&mut parts, hits, dt);
        if !inactive && (parts >> 12) & 3 >= 2 {
            let forward = body.rotation().inverse_transform_vector(body.linvel()).z;
            wear.hood.step(health.road_parts, &mut parts, hits[6], forward, dt);
        }
        (wear, parts)
    }
}

#[cfg(test)]
pub(crate) const PILOTS: [&str; 6] = ["brz", "gt86", "ae86", "camaro", "supra", "stage-supra-1998"];

#[cfg(test)]
pub(crate) fn test_driver(world: &mut PhysicsWorld, id: &str) -> RigidBodyHandle {
    if let Some(config) = crate::vehicle_setup::staging_fleet_config(id) {
        assert!(crate::vehicle_setup::config_for_vehicle(id).is_none());
        world
            .spawn_vehicle_with_config("driver".into(), id, "red", config)
            .unwrap()
    } else {
        world
            .spawn_vehicle_for_player("driver".into(), [0.; 3], id, "red")
            .unwrap()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{physics::SIMULATION_DT, support::tests::blank_world};

    fn pilot(id: &str) -> (PhysicsWorld, RigidBodyHandle) {
        let mut world = blank_world();
        let handle = test_driver(&mut world, id);
        world
            .vehicles
            .get_mut("driver")
            .unwrap()
            .powertrain
            .engine_requested = false;
        for _ in 0..40 {
            world.step(SIMULATION_DT);
        }
        world
            .vehicle_health
            .get_mut("driver")
            .unwrap()
            .spawn_protection_s = 0.;
        (world, handle)
    }
    #[test]
    fn independent_thresholds_ignore_repeated_contact_and_rearm_on_separation() {
        let mut wear = Wear::default();
        let mut parts = 0;
        let hit = [1., 4.5, 11., 0., 9., 16., 8.];
        for _ in 0..10 {
            wear.tick(&mut parts, hit, 0.01);
        }
        assert_eq!(parts, 1 | 2 << 2 | 3 << 4 | 2 << 8 | 3 << 10 | 2 << 12);
        for _ in 0..60 {
            wear.tick(&mut parts, [0.; 7], 0.01);
        }
        assert_eq!(parts & 3, 0);
        wear.tick(&mut parts, hit, 0.01);
        assert_eq!(parts, 1 | 3 << 2 | 3 << 4 | 3 << 8 | 3 << 10 | 3 << 12);
    }
    #[test]
    fn hood_handling_requires_clear_reach_to_the_owners_stopped_car() {
        for (id, target, code) in [("brz", "hood_tie", 81), ("supra", "hood_toss", 82)] {
            let (mut w, h) = pilot(id);
            let mut hub = crate::hub::Hub::default();
            let mut damage = [0.; 7];
            damage[6] = 8.;
            let (wear, parts) = w.next_road_parts("driver", w.vehicles["driver"].config.road_hull.unwrap(), damage, SIMULATION_DT);
            let health = w.vehicle_health.get_mut("driver").unwrap();
            health.road_wear = wear;
            health.road_parts = parts;
            let hp = health.hp;
            assert_eq!(parts, 2 << 12);
            assert!(hub.interact("driver", Some(target), id, 0, &mut w).is_err());
            let pose = *w.bodies[h].position();
            let front = (pose * point![0., -0.55, 2.9]).coords;
            let rear = (pose * point![0., -0.55, -2.9]).coords;
            for (feet, grounded) in [(front, false), (rear, true), (front + Vector::y() * 3., true)] {
                hub.place_test_walker("driver", feet.into(), grounded);
                assert!(hub.interact("driver", Some(target), id, 1, &mut w).is_err());
            }
            hub.place_test_walker("driver", front.into(), true);
            w.bodies[h].set_linvel(Vector::z() * 0.5, true);
            assert!(hub.interact("driver", Some(target), id, 2, &mut w).is_err());
            w.bodies[h].set_linvel(Vector::zeros(), true);
            w.bodies[h].set_angvel(Vector::zeros(), true);
            assert!(hub.interact_with_readiness("driver", Some(target), id, 2, &mut w, |_,_,_| false).is_err());
            let wall = w.colliders.insert(ColliderBuilder::cuboid(1., 1., 0.05)
                .position(pose * Isometry::translation(0., 0., 2.4)).build());
            w.query_pipeline.update(&w.colliders);
            assert!(hub.interact("driver", Some(target), id, 3, &mut w).is_err());
            w.colliders[wall].set_position(Isometry::translation(0., -50., 0.));
            w.query_pipeline.update(&w.colliders);
            hub.interact("driver", Some(target), id, 4, &mut w).unwrap();
            assert!(hub.interact("driver", Some(target), id, 5, &mut w).is_err());
            assert!(hub.walking("driver"));
            w.step(SIMULATION_DT);
            let health = w.vehicle_health.get_mut("driver").unwrap();
            assert_eq!(health.hp, hp);
            assert_eq!(health.road_wear.hood.wire(), Some(code));
            health.restore_road_parts();
            assert_eq!(health.road_wear.hood.wire(), None);
        }
    }
    #[test]
    fn mirror_height_post_clips_the_correct_side_without_a_chassis_impulse() {
        for id in PILOTS {
            for side in 0..2 {
                let (mut w, h) = pilot(id);
                let p = *w.bodies[h].position();
                let config = &w.vehicles["driver"].config;
                let (center, half) =
                    mirrors(config.road_hull.unwrap(), config.nominal_chassis_y(0.))[side];
                let target = p * point![
                    center.x + center.x.signum() * half.x * 0.75,
                    center.y,
                    center.z + 1.8
                ];
                w.colliders.insert(
                    ColliderBuilder::cuboid(0.012, 0.02, 0.012)
                        .translation(target.coords)
                        .build(),
                );
                w.bodies[h].set_linvel(p.rotation * vector![0., 0., 17.], true);
                for _ in 0..15 {
                    w.step(SIMULATION_DT);
                }
                assert_eq!(
                    w.vehicle_health["driver"].road_parts,
                    3 << (side * 2),
                    "{id} {side}"
                );
                assert_eq!(w.vehicles["driver"].powertrain.condition, 1.);
                assert!(w.bodies[h].linvel().norm() > 14.);
                assert_eq!(w.bodies[h].colliders().len(), 1);
            }
        }
    }
    #[test]
    fn actual_beam_strikes_release_the_cover_and_only_front_hits_release_the_hood() {
        for id in PILOTS {
            for sign in [1., -1.] {
                let (mut w, h) = pilot(id);
                let p = *w.bodies[h].position();
                let target = p * point![0., -0.15, sign * 4.];
                w.colliders.insert(
                    ColliderBuilder::cuboid(2., 0.48, 0.12)
                        .translation(target.coords)
                        .build(),
                );
                w.bodies[h].set_linvel(p.rotation * vector![0., 0., sign * 17.], true);
                let mut swung = false;
                for _ in 0..42 {
                    w.step(SIMULATION_DT);
                    let health = &w.vehicle_health["driver"];
                    swung |= (health.road_parts >> 12) & 3 == 2
                        && matches!(health.road_wear.hood.wire(), Some(20..=80));
                }
                assert_eq!(swung, sign > 0., "hinge swing {id} {sign}");
                let expected = if sign > 0. { 3 << 4 | 3 << 12 } else { 3 << 6 };
                assert_eq!(
                    w.vehicle_health["driver"].road_parts, expected,
                    "{id} {sign}"
                );
            }
        }
    }
    #[test]
    fn narrow_door_hits_are_local_and_partial_repair_leaves_panels_missing() {
        for id in PILOTS {
            for sign in [1., -1.] {
                let (mut w, h) = pilot(id);
                let p = *w.bodies[h].position();
                let target = p * point![sign * 1.85, -0.13, 0.];
                w.colliders.insert(
                    ColliderBuilder::cuboid(0.06, 0.15, 0.18)
                        .translation(target.coords)
                        .build(),
                );
                w.bodies[h].set_linvel(p.rotation * vector![sign * 18., 0., 0.], true);
                for _ in 0..12 {
                    w.step(SIMULATION_DT);
                }
                let health = w.vehicle_health.get_mut("driver").unwrap();
                let slot = if sign > 0. { 8 } else { 10 };
                assert_eq!((health.road_parts >> slot) & 3, 3, "{id} {sign}");
                assert_eq!(
                    (health.road_parts >> (18 - slot)) & 3,
                    0,
                    "opposite door {id} {sign}"
                );
                // Cosmetic loss is independent of HP. A full-health car
                // already qualifies for panel restoration on service.
                health.hp = health.max_hp * 0.5;
                health.repair(1.);
                assert_eq!((health.road_parts >> slot) & 3, 3);
                health.repair(health.max_hp);
                assert_eq!(health.road_parts, 0);
            }
        }
    }
}

