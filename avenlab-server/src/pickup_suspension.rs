//! Low-speed tire contact and Sierra beam-axle model. The ordinary ray remains
//! authoritative on a plane, on moving decks and at road speed.
use super::{kinematics, planar_wheel_basis};
use crate::{
    aven_tire::steering::SteeringState,
    loose_surface::Surface,
    suspension_contact::{SuspensionContact, Wheel, WheelGroundHit, compute_suspension_force},
};
use rapier3d::prelude::*;

pub(super) struct Footprint<'a> {
    pub body: &'a RigidBody,
    pub query: &'a QueryPipeline,
    pub bodies: &'a RigidBodySet,
    pub colliders: &'a ColliderSet,
    // The regional BRZ borrows the tread geometry, never the Sierra axle.
    pub shoulder: bool,
}

impl Footprint<'_> {
    /// Sweep the round tread down the same strut. Only a feature above the
    /// central ray's support can win. This lets the leading edge climb a rock
    /// and the trailing edge roll off it, in either gear. A side wall, another
    /// vehicle or an inverted chassis must never generate a new wheel load.
    pub(super) fn edge(
        &self,
        wheel: &Wheel,
        ray_compression: Option<f32>,
    ) -> Option<(ColliderHandle, WheelGroundHit)> {
        if self.shoulder && ray_compression.is_none() {
            return None;
        }
        let up = self.body.rotation() * Vector::y();
        if up.y <= 0. {
            return None;
        }
        // Fade the footprint to the centre ray with increasing speed. Moving
        // the probe centre down by the lost radius preserves the bottom point.
        let fraction = ((8. - self.body.linvel().norm()) / 4.).clamp(0., 1.);
        if fraction < 0.05 {
            return None;
        }
        let radius = wheel.radius * fraction;
        let origin = self.body.position() * wheel.offset;
        let start = origin - up * (wheel.radius - radius);
        let reach = wheel.full_droop_length() - ray_compression.unwrap_or_default();
        let groups = self
            .body
            .colliders()
            .first()
            .and_then(|c| self.colliders.get(*c))
            .map_or_else(
                || crate::physics::vehicle_collision_groups(false),
                |c| c.collision_groups(),
            );
        // Query only the volume occupied by the tire at the ray's solution.
        // An approximate sphere cast alone can report an early contact on
        // broad, perfectly flat road boxes. Resolve the closest point instead.
        let filter = QueryFilter::only_fixed().exclude_sensors().groups(groups);
        // On native roads only let a shoulder tire roll onto a low asphalt
        // lip. Require real dirt under the contact, with no intervening wall.
        // The ordinary ray remains authoritative on air, asphalt and props.
        let dirt = if self.shoulder {
            let (h, hit) = self.query.cast_ray_and_get_normal(
                self.bodies, self.colliders, &Ray::new(origin, -up),
                wheel.ground_ray_length(), true, filter,
            )?;
            let c = &self.colliders[h];
            if c.user_data != Surface::Dirt as u128
                || c.parent().is_some() || c.shape().as_trimesh().is_none()
                || hit.normal.y < 0.7 || up.y < 0.85
                || (hit.time_of_impact - (reach + wheel.radius)).abs() > 0.005
            {
                return None;
            }
            Some(origin - up * hit.time_of_impact)
        } else {
            None
        };
        let center = start - up * reach;
        let bounds = Aabb::from_half_extents(center, Vector::repeat(radius));
        let side = self.body.rotation() * Vector::x();
        let mut best = None;
        let mut length = reach;
        self.query
            .colliders_with_aabb_intersecting_aabb(&bounds, |&handle| {
                let Some(collider) = self.colliders.get(handle) else {
                    return true;
                };
                if !filter.test(self.bodies, handle, collider)
                    || (self.shoulder && !crate::world::regional_mixed_room::native_pavement(collider))
                {
                    return true;
                }
                // Project out along the strut, resolving the changing normal on
                // a round edge. A flat plane needs only the initial projection.
                let mut travel = reach;
                for _ in 0..4 {
                    let probe = start - up * travel;
                    let projection =
                        collider
                            .shape()
                            .project_point(collider.position(), &probe, false);
                    if projection.is_inside {
                        break;
                    }
                    let delta = probe - projection.point;
                    let distance = delta.norm();
                    let penetration = radius - distance;
                    if distance <= 0.001 || (travel == reach && penetration <= 0.002) {
                        break;
                    }
                    let normal = delta / distance;
                    let alignment = normal.dot(&up);
                    if normal.y <= 0.45
                        || alignment <= 0.55
                        || normal.dot(&side).abs() * radius >= 0.15
                    {
                        break;
                    }
                    if penetration.abs() < 0.0005 {
                        if let Some(lower) = dirt {
                            let rise = (projection.point - lower).dot(&up);
                            if !(0.002..=wheel.max_length).contains(&rise) || normal.y < 0.7 {
                                break;
                            }
                        }
                        if travel < length {
                            length = travel;
                            best = Some((handle, normal));
                        }
                        break;
                    }
                    travel -= penetration / alignment;
                    if travel <= 0.005 {
                        break;
                    }
                }
                true
            });
        let (support, normal) = best?;
        let compression = (wheel.full_droop_length() - length).min(wheel.max_length);
        Some((
            support,
            WheelGroundHit {
                origin,
                hit_point: start - up * length - normal * radius,
                ground_normal: normal,
                surface_normal: normal,
                compression,
                compression_ratio: compression / wheel.max_length,
                overtravel: (wheel.rest_length - length).max(0.),
            },
        ))
    }

    /// Use the same strut velocity, load cap and contact frame as the public
    /// suspension API. Only the extra rounded-edge hit needs resolving here.
    pub(super) fn contact(
        &self,
        wheel: &Wheel,
        steering: &SteeringState,
        reference: f32,
        ray: Option<(ColliderHandle, SuspensionContact)>,
    ) -> Option<(ColliderHandle, SuspensionContact)> {
        if self.shoulder && ray.as_ref().is_none_or(|(h, _)| {
            self.colliders[*h].user_data != Surface::Dirt as u128
        }) {
            return ray;
        }
        let Some((support, hit)) = self.edge(wheel, ray.as_ref().map(|(_, c)| c.compression))
        else {
            return ray;
        };
        let n = hit.ground_normal;
        let alignment = (self.body.rotation() * Vector::y()).dot(&n);
        let suspension_vel = self.body.velocity_at_point(&hit.origin).dot(&n) / alignment;
        let spring = compute_suspension_force(
            hit.compression,
            suspension_vel,
            wheel.stiffness,
            wheel.damping,
        ) / alignment;
        let stop = if hit.overtravel > 0.04 && suspension_vel < -2. {
            (hit.overtravel.powi(2) * wheel.stiffness / (0.1 * alignment)).min(0.5 * reference)
        } else {
            0.
        };
        let (raw, _) = kinematics::wheel_basis_world(
            &wheel.debug_id,
            self.body.rotation(),
            &steering.fl,
            &steering.fr,
        );
        let (forward, side) = planar_wheel_basis(raw, n);
        let point_vel = self.body.velocity_at_point(&hit.hit_point);
        let (v_long, v_lat) = kinematics::slip_components(point_vel, forward, side);
        Some((
            support,
            SuspensionContact {
                hit_point: hit.hit_point,
                apply_point: hit.hit_point,
                ground_normal: n,
                compression: hit.compression,
                compression_ratio: hit.compression_ratio,
                suspension_vel,
                normal_force: (spring + stop).min(2.2 * reference),
                point_vel,
                forward,
                side,
                v_long,
                v_lat,
                grounded: true,
            },
        ))
    }
}

// The common ray can register a hit 5 mm past full extension. At droop
// the Baja wishbone also pulls the tread 12 mm inboard, adding another
// 2.1 mm of vertical gap at 10 degrees of roll. Reserve that space and
// the tread-block variation in the contact tolerance. Test the same
// road-normal distance for the force pass and the post-step snapshot.
pub(super) fn baja_reaches(
    wheel: &Wheel,
    body: &RigidBody,
    point: Point<Real>,
    normal: Vector<Real>,
) -> bool {
    let hub = body.position() * wheel.offset
        - body.rotation() * Vector::y() * wheel.full_droop_length();
    (hub - point).dot(&normal) <= wheel.radius + 0.002
}

// Each corner arms only after actual loss of contact. A lightly loaded
// tire on a crest can have zero load and still be touching pavement.
#[derive(Clone, Copy, Default)]
pub(crate) struct Landing {
    pub(super) terrain: super::terrain_suspension::Response,
    pub(super) spin: super::wheel_spin::Spin,
    auto_trail_s: f32,
    free_s: f32,
    gain: f32,
}

// A short seam stays stock. Blend in the landing response over 25–75 ms.
pub(super) fn flight_gain(free_s: f32) -> f32 {
    let t = ((free_s - 0.025) / 0.050).clamp(0., 1.);
    t * t * (3. - 2. * t)
}

impl Landing {
    /// Request Auto 4WD immediately on loose ground. Bridge one firm sample
    /// at 120 Hz, but release within a 60 Hz tick of continuous pavement.
    /// This only selects the driven axles. Actual grip uses the current tag.
    pub(super) fn auto_trail(&mut self, surface: Option<Surface>, dt: f32) -> bool {
        self.auto_trail_s = match surface {
            None => 0.,
            Some(Surface::Firm) => (self.auto_trail_s - dt).max(0.),
            Some(_) => crate::physics::SIMULATION_DT,
        };
        self.auto_trail_s > 0.
    }

    pub(super) fn clear_impact(&mut self) {
        self.free_s = 0.;
        self.gain = 0.;
    }

    pub(super) fn airborne(&mut self, dt: f32) {
        self.free_s = (self.free_s + dt).min(0.075);
        self.gain = 0.;
    }

    pub(super) fn compression(&mut self, speed: f32) -> f32 {
        if self.free_s > 0. {
            self.gain = flight_gain(self.free_s);
            self.free_s = 0.;
        }
        if speed <= 0.55 {
            self.gain = 0.;
        }
        self.gain
    }
}

#[test]
fn bottomed_road_fleet_baja_arms_each_corner_until_its_first_rebound() {
    let mut axle = [Landing::default(); 2];
    assert_eq!(axle[0].compression(4.), 0.);
    axle[0].airborne(0.020);
    assert_eq!(axle[0].compression(4.), 0.);
    for _ in 0..6 {
        for wheel in &mut axle { wheel.airborne(1. / 120.); }
    }
    assert!((axle[0].compression(2.) - 0.5).abs() < 1e-5);
    assert!((axle[0].compression(1.) - 0.5).abs() < 1e-5);
    axle[1].airborne(0.035);
    assert_eq!(axle[0].compression(-1.), 0.);
    assert_eq!(axle[0].compression(4.), 0.);
    assert_eq!(axle[1].compression(0.55), 0.);
}

/// High-speed compression valve on the Baja pickup. Estimate the load
/// needed to dissipate the closing energy over the remaining stroke, with
/// 35 mm for the low-speed handoff and discrete contact sampling. The
/// relief valve bounds the target at six static corner loads before ARB.
pub(super) fn landing_support(
    base: f32, static_load: f32, alignment: f32, speed: f32, remaining: f32,
) -> f32 {
    if alignment < 0.55 || speed <= 0.55 {
        return base;
    }
    let stroke = ((remaining - 0.035) * alignment).max(0.015);
    let target = static_load * (1. + speed * speed / (2. * 9.81 * stroke)).min(6.);
    // Blend only the deficit to avoid stacking two spring/damper impulses.
    let blend = ((speed - 0.55) / 0.55).min(1.);
    base + blend * (target - base).max(0.)
}

#[test]
fn bottomed_road_fleet_valve_preserves_crawl_rebound_and_relief_limit() {
    for closing in [-4., 0., 0.55] {
        assert_eq!(landing_support(8400., 5000., 1., closing, 0.), 8400.);
    }
    assert_eq!(landing_support(8400., 5000., 0.4, 8., 0.05), 8400.);
    assert_eq!(landing_support(8400., 5000., 1., 9., 0.), 30000.);
    let early = landing_support(8400., 5000., 1., 2., 0.18);
    let late = landing_support(8400., 5000., 1., 2., 0.10);
    assert!(8400. < early && early < late && late < 30000.);
}

/// A beam rotates about its centre. Spring seats 70% of the way out to
/// each wheel see 70% of the wheel displacement and apply 70% of the
/// roll moment. Keep the heave load, taper in on crossed axles, and never
/// transfer support across an absent or freely rebounding tire.
pub(super) fn link_loads(loads: &mut [f32; 4], articulation: f32) {
    if loads[2] <= 0. || loads[3] <= 0. {
        return;
    }
    let transfer = 0.5 * (loads[2] - loads[3]) * (1. - 0.70_f32.powi(2)) * articulation;
    loads[2] -= transfer;
    loads[3] += transfer;
}

/// Both rear hubs share one axle orientation, including the wheel at droop.
/// Keep the existing hub hardpoints and the tire solver's road-normal frame.
pub(super) fn orient_rear(wheels: &mut [Wheel], rotation: Rotation<Real>, track: f32) {
    let [_, _, left, right] = wheels else {
        return;
    };
    let tilt = (right.compression - left.compression).atan2(track);
    let q = rotation * Rotation::from_axis_angle(&Vector::z_axis(), tilt);
    left.world_rotation = [q.i, q.j, q.k, q.w];
    right.world_rotation = left.world_rotation;
}
