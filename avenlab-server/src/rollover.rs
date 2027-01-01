//! The tires own upright grip. When a side or roof supports a car, let
//! Rapier resolve dry sliding friction at the actual patch, including spin.
use crate::vehicle_state::VehicleConfig;
use rapier3d::prelude::*;

pub(crate) fn hooks(config: &VehicleConfig) -> ActiveHooks {
    if config.wheeled_ground() {
        ActiveHooks::MODIFY_SOLVER_CONTACTS
    } else {
        ActiveHooks::empty()
    }
}

pub(crate) struct RoadContacts;

impl PhysicsHooks for RoadContacts {
    fn modify_solver_contacts(&self, context: &mut ContactModificationContext) {
        if context.solver_contacts.is_empty() {
            return;
        }
        let first = context.colliders[context.collider1]
            .active_hooks()
            .contains(ActiveHooks::MODIFY_SOLVER_CONTACTS);
        let (car, surface, mut support) = if first {
            (context.rigid_body1, context.collider2, -*context.normal)
        } else {
            (context.rigid_body2, context.collider1, *context.normal)
        };
        let Some(body) = car.and_then(|h| context.bodies.get(h)) else {
            return;
        };
        let ground = &context.colliders[surface];
        if ground
            .parent()
            .is_some_and(|h| context.bodies[h].is_dynamic())
        {
            return;
        }
        // A coplanar convex face against a very wide, thin road slab can
        // report an oblique separating axis and kick the car sideways.
        // Within the slab face use its exact normal. Preserve edge contacts.
        if let Some(slab) = ground.shape().as_cuboid() {
            let pose = ground.position();
            let half = slab.half_extents;
            let axis = half.imin();
            if let Some(c) = context.solver_contacts.first() {
                let p = pose.inverse_transform_point(&c.point);
                let mut face = Vector::zeros();
                face[axis] = p[axis].signum();
                let normal = pose.rotation * face;
                if normal.y > 0.9
                    && (p[axis].abs() - half[axis]).abs() < 0.015
                    && (0..3).all(|i| i == axis || p[i].abs() < half[i] - 0.05)
                {
                    support = normal;
                    *context.normal = if first { -normal } else { normal };
                }
            }
        }
        let up = body.rotation() * Vector::y();
        if support.y < 0.55 || up.y > 0.35 || up.dot(&support) > 0.45 {
            return;
        }
        // On normal pavement (1.2) use 0.54. Respect smoother authored
        // materials and cap rough surfaces below the tire grip range.
        let friction = (0.45 * ground.friction()).clamp(0., 0.60);
        for contact in &mut *context.solver_contacts {
            contact.friction = friction;
        }
    }
}

/// Sum friction work over contact points, once per car per substep. Never
/// interpret the same distance as a separate scrape on each convex child.
#[derive(Default)]
pub(crate) struct Scrape {
    work: Real,
    support: Real,
}

impl Scrape {
    pub(crate) fn observe(
        &mut self,
        pair: &ContactPair,
        own: ColliderHandle,
        body: &RigidBody,
        bodies: &RigidBodySet,
        colliders: &ColliderSet,
    ) {
        let other = if pair.collider1 == own {
            pair.collider2
        } else {
            pair.collider1
        };
        let surface = colliders[other].parent().map(|h| &bodies[h]);
        for manifold in &pair.manifolds {
            // Upright chassis contacts have zero solver friction. Skip
            // speculative contacts and require a real supporting impulse.
            let Some(c) = manifold
                .data
                .solver_contacts
                .iter()
                .find(|c| c.friction > 0.)
            else {
                continue;
            };
            let normal = manifold.data.normal;
            let relative = body.velocity_at_point(&c.point)
                - surface.map_or_else(Vector::zeros, |s| s.velocity_at_point(&c.point));
            let speed = (relative - normal * relative.dot(&normal)).norm();
            for contact in &manifold.points {
                if !contact.data.impulse.is_finite() || contact.data.impulse <= 0. {
                    continue;
                }
                self.support += contact.data.impulse;
                if speed.is_finite() && speed > 1.0 {
                    // Sliding friction work is the loaded normal impulse
                    // times the patch's friction coefficient and slip speed.
                    self.work += speed * c.friction * contact.data.impulse;
                }
            }
        }
    }

    /// A roof landing can hurt at a lower speed than a bumper strike.
    /// Feed the existing single-impact cooldown, never a second impact.
    pub(crate) fn landing(&self, mass: Real) -> Real {
        let speed = self.support / mass.max(1.);
        if speed > 1.5 {
            (speed + 2.).min(9.)
        } else {
            0.
        }
    }

    pub(crate) fn wear(&self, mass: Real, dt: Real, scale: Real, pending: &mut Real) -> Real {
        // Limit the contribution of the landing frame, whose normal
        // impact has its own damage path. Batch wear into 1% events.
        if self.support <= 0. || self.work <= 0. {
            return 0.;
        }
        let supported = (dt * 9.81 * mass / self.support).min(1.);
        *pending += self.work * supported / mass.max(1.) * 0.0008 * scale;
        if *pending < 0.01 {
            return 0.;
        }
        std::mem::take(pending).min(0.05)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        physics::{PhysicsWorld, SIMULATION_DT},
        road_damage::test_driver,
        support::tests::blank_world,
        vehicle_setup::road_test_fleet,
    };

    fn setup(id: &str, roll: Real, speed: Real, height: Real) -> (PhysicsWorld, RigidBodyHandle) {
        let mut w = blank_world();
        let h = test_driver(&mut w, id);
        w.vehicle_health
            .get_mut("driver")
            .unwrap()
            .spawn_protection_s = 0.;
        w.vehicles
            .get_mut("driver")
            .unwrap()
            .powertrain
            .engine_requested = false;
        let config = &w.vehicles["driver"].config;
        let basis = Rotation::from_axis_angle(&Vector::z_axis(), roll);
        let shape = crate::road_hulls::shape(config);
        let offset = basis * Vector::from(config.chassis_com_offset);
        let low = shape
            .compute_aabb(&Isometry::from_parts(offset.into(), basis))
            .mins
            .y;
        let body = &mut w.bodies[h];
        body.set_rotation(basis, true);
        body.set_translation(vector![0., height - low, -60.], true);
        body.set_linvel(vector![0., 0., speed], true);
        let pose = *body.position();
        w.align_semi(h, pose);
        if let Some(&deck) = w.semis.get(&h) {
            w.bodies[deck].set_linvel(vector![0., 0., speed], true);
        }
        (w, h)
    }

    #[test]
    fn roof_slide_stops_and_costs_condition_and_hp_only_while_scraping() {
        for id in road_test_fleet() {
            let speed = 20.;
            let (mut w, h) = setup(id, std::f32::consts::PI, speed, 0.015);
            let mut stopped = None;
            for frame in 1..=360 {
                w.step(SIMULATION_DT);
                if w.bodies[h].linvel().norm() < 0.25 {
                    stopped.get_or_insert(frame);
                }
            }
            let b = &w.bodies[h];
            let health = &w.vehicle_health["driver"];
            let condition = w.vehicles["driver"].powertrain.condition;
            println!(
                "SLIDE {id} speed={:.3} distance={:.2} stopped={stopped:?} hp={:.2}% condition={condition:.4} events={}",
                b.linvel().norm(),
                b.translation().z + 60.,
                health.hp / health.max_hp * 100.,
                health.damage_seq
            );
            assert!(stopped.is_some() && b.linvel().norm() < 0.25, "{id}");
            // The forklift and excavator have much higher drag at 20 m/s
            // than road cars. Integrate v / (mu*g + k*v²) over speed.
            // Allow for damping, the brief initial fall and solver steps.
            let c = &w.vehicles["driver"].config;
            let k = c.resources.road_resistance(
                c.engine_force, c.mass, c.linear_damping, c.max_speed, 1., false,
            ) / c.mass;
            let expected = if k > 1e-6 {
                (k * speed * speed / (0.54 * 9.81)).ln_1p() / (2. * k)
            } else {
                speed * speed / (2. * 0.54 * 9.81)
            };
            let distance = b.translation().z + 60.;
            assert!((distance - expected).abs() < 2., "{id} {distance} vs {expected}");
            assert!(condition < 0.94 && condition > 0.75, "{id}");
            assert!(health.hp < health.max_hp && health.hp > 0.6 * health.max_hp);
            assert_eq!(health.last_attacker, None);
            assert_eq!(
                health.road_parts & 0x3ff0,
                0,
                "{id} roof load should not unlatch panels"
            );
            let hp = health.hp;
            for _ in 0..90 {
                w.step(SIMULATION_DT)
            }
            assert_eq!(w.vehicle_health["driver"].hp, hp);
            assert_eq!(w.vehicles["driver"].powertrain.condition, condition);
        }
    }

    #[test]
    fn zero_friction_control_reproduces_long_roof_slide() {
        let (mut w, h) = setup("brz", std::f32::consts::PI, 20., 0.015);
        let own = w.bodies[h].colliders()[0];
        w.colliders[own].set_active_hooks(ActiveHooks::empty());
        for _ in 0..360 {
            w.step(SIMULATION_DT);
        }
        let b = &w.bodies[h];
        println!(
            "SLIDE control speed={:.3} distance={:.2} hp={:.3}",
            b.linvel().norm(),
            b.translation().z + 60.,
            w.vehicle_health["driver"].hp
        );
        assert!(b.linvel().z > 14.);
        assert_eq!(
            w.vehicle_health["driver"].hp,
            w.vehicle_health["driver"].max_hp
        );
    }

    #[test]
    fn stationary_roof_landing_hurts_once_but_no_wear_in_air_or_at_rest() {
        let (mut w, h) = setup("camaro", std::f32::consts::PI, 0., 1.3);
        let full = w.vehicle_health["driver"].max_hp;
        for _ in 0..20 {
            w.step(SIMULATION_DT);
        }
        assert_eq!(w.vehicle_health["driver"].hp, full);
        for _ in 0..130 {
            w.step(SIMULATION_DT);
        }
        let hp = w.vehicle_health["driver"].hp;
        println!(
            "IMPACT vertical hp={hp} of {full}, events={}",
            w.vehicle_health["driver"].damage_seq
        );
        assert!(hp > 0.8 * full && hp < full);
        assert!(w.bodies[h].linvel().norm() < 0.25);
        for _ in 0..120 {
            w.step(SIMULATION_DT);
        }
        assert_eq!(w.vehicle_health["driver"].hp, hp);
    }

    #[test]
    fn side_contact_brakes_but_respects_spawn_protection_and_chassis_type() {
        let (mut w, h) = setup("mini", std::f32::consts::FRAC_PI_2, 14., 0.01);
        w.vehicle_health
            .get_mut("driver")
            .unwrap()
            .spawn_protection_s = 10.;
        for _ in 0..90 {
            w.step(SIMULATION_DT);
        }
        assert!(w.bodies[h].linvel().z < 11.);
        assert_eq!(w.vehicles["driver"].powertrain.condition, 1.);
        assert_eq!(
            w.vehicle_health["driver"].hp,
            w.vehicle_health["driver"].max_hp
        );
        for id in ["louisiana", "tank"] {
            assert!(hooks(&crate::vehicle_setup::config_for_vehicle(id).unwrap()).is_empty());
        }
    }
}
