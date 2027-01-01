//! Permanent damage at individual physical mounts. A hard low side strike can
//! weaken a damper and bend a front steering link. Repairs clear this with Wear.
use crate::{
    aven_tire::steering::WheelSteering, vehicle_setup::physical_axles::MAX_WHEELS,
    vehicle_state::VehicleConfig,
};
use rapier3d::prelude::*;

pub(crate) const FRONT: u16 = 1 << 14;
pub(crate) const REAR: u16 = 1 << 15;
const YIELD_SPEED: Real = 4.0;
const MAX_TOE: Real = 1.75_f32.to_radians();

pub(crate) fn supported(config: &VehicleConfig) -> bool {
    config.wheeled_ground() && !config.motorcycle
}

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Strut {
    severity: Real,
    toe: Real,
}

impl Strut {
    pub(crate) fn severity(&self) -> Real {
        self.severity
    }

    pub(crate) fn toe(&self) -> Real {
        self.toe
    }

    pub(crate) fn damping(&self, rebound: bool) -> Real {
        1. - self.severity * if rebound { 0.45 } else { 0.25 }
    }

    // Keep the deepest bend. Persistent contact and repeated CCD reports
    // cannot turn a light rub into a failed damper.
    fn strike(&mut self, mount: usize, speed: Real) {
        let severity = ((speed - YIELD_SPEED) / 8.).clamp(0., 1.);
        if severity > self.severity {
            self.severity = severity;
            self.toe = match mount {
                0 => -MAX_TOE * severity,
                1 => MAX_TOE * severity,
                _ => 0.,
            };
        }
    }

    // Apply toe after Ackermann, before the road-plane projection. Both the
    // tire solver and the post-step wheel pose use this same basis.
    fn align(&self, wheel: &mut WheelSteering) {
        if self.toe() == 0. {
            return;
        }
        let (sin, cos) = self.toe().sin_cos();
        let forward = Vector::from(wheel.forward);
        let side = Vector::from(wheel.side);
        wheel.forward = (forward * cos + side * sin).into();
        wheel.side = (side * cos - forward * sin).into();
    }
}

impl super::Wear {
    pub(crate) fn align_front(&self, left: &mut WheelSteering, right: &mut WheelSteering) {
        self.suspension[0].align(left);
        self.suspension[1].align(right);
    }

    pub(crate) fn suspension_flags(&self, mounted: usize) -> u16 {
        let mut flags = 0;
        for (i, strut) in self.suspension.iter().take(mounted).enumerate() {
            if strut.severity() > 0. {
                flags |= if i < 2 { FRONT } else { REAR };
            }
        }
        flags
    }
}

// Tractor and trailer use the same coordinates in the straight pose. Restrict
// the search to the struck body and pick one station even on a tight tandem.
fn closest_mount(config: &VehicleConfig, trailer: bool, p: Point<Real>) -> Option<usize> {
    let radius = config.wheel_radius;
    if (p.y - config.nominal_wheel_center_y()).abs() > radius + 0.10 {
        return None;
    }
    let mut distance = radius * 1.35 + 0.10;
    let mut closest = None;
    for (i, (x, z)) in config.support_mounts().enumerate() {
        if config.trailer_mount(i) != trailer || p.x * x <= 0. || p.x.abs() < 0.55 * x.abs() {
            continue;
        }
        let dz = (p.z - z).abs();
        if dz < distance {
            closest = Some(i);
            distance = dz;
        }
    }
    closest
}

#[derive(Default)]
pub(crate) struct Strikes {
    impulse_speed: [Real; MAX_WHEELS],
    ccd_speed: [Real; MAX_WHEELS],
}

impl Strikes {
    pub(crate) fn observe(
        &mut self,
        pair: &ContactPair,
        own: ColliderHandle,
        collider: &Collider,
        body: &RigidBody,
        config: &VehicleConfig,
        trailer: bool,
        before: Vector<Real>,
        factor: Real,
    ) {
        if !body.is_enabled() || (body.rotation() * Vector::y()).y < 0.65 {
            return;
        }
        let first = pair.collider1 == own;
        let fallback = pair.has_any_active_contact && pair.total_impulse_magnitude() == 0.;
        let loss = (before - body.linvel()) * if first { 1. } else { -1. };
        for manifold in &pair.manifolds {
            let normal = manifold.data.normal;
            let local = body.rotation().inverse_transform_vector(&normal);
            if normal.y.abs() > 0.50 || local.x.abs() < 0.65 || local.y.abs() > 0.50 {
                continue;
            }
            let lateral = local.x.abs() * factor;
            let projected = loss.dot(&normal) * lateral;
            let child = if first {
                manifold.subshape_pos1
            } else {
                manifold.subshape_pos2
            };
            for contact in &manifold.points {
                if contact.data.impulse <= 0.
                    && !(fallback && contact.dist <= 0. && projected > YIELD_SPEED)
                {
                    continue;
                }
                let local = if first {
                    contact.local_p1
                } else {
                    contact.local_p2
                };
                let p = child.map_or(local, |pose| pose * local);
                let p = collider.position_wrt_parent().map_or(p, |pose| pose * p);
                let Some(i) = closest_mount(config, trailer, p) else {
                    continue;
                };
                if fallback {
                    self.ccd_speed[i] = self.ccd_speed[i].max(projected);
                } else {
                    self.impulse_speed[i] += contact.data.impulse * lateral / body.mass().max(1.);
                }
            }
        }
    }

    pub(crate) fn significant(&self) -> bool {
        self.impulse_speed
            .iter()
            .chain(&self.ccd_speed)
            .any(|v| *v > YIELD_SPEED)
    }

    pub(crate) fn apply(self, wear: &mut super::Wear, factor: Real) {
        for (i, strut) in wear.suspension.iter_mut().enumerate() {
            strut.strike(i, self.impulse_speed[i].max(self.ccd_speed[i]) * factor);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_peak_side_load_counts_and_damping_is_bounded() {
        let mut strut = Strut::default();
        for _ in 0..60 {
            strut.strike(0, 3.99);
        }
        assert_eq!(strut.damping(true), 1.);
        strut.strike(0, 8.);
        for _ in 0..60 {
            strut.strike(0, 6.);
            strut.strike(0, 8.);
        }
        assert_eq!(strut.severity(), 0.5);
        assert_eq!(strut.toe(), -0.5 * MAX_TOE);
        strut.strike(0, 100.);
        assert_eq!(strut.toe(), -MAX_TOE);
        assert_eq!(strut.damping(false), 0.75);
        assert_eq!(strut.damping(true), 0.55);
        let mut wheel = WheelSteering::default();
        strut.align(&mut wheel);
        assert!((wheel.forward[0].atan2(wheel.forward[2]) + MAX_TOE).abs() < 1e-6);
    }

    #[test]
    fn tandem_contacts_stay_on_the_struck_side_station_and_body() {
        let c =
            crate::vehicle_setup::staging_fleet_config("stage-semi-truck-white-trailer").unwrap();
        assert_eq!(c.wheels, 10);
        for (i, (x, z)) in c.support_mounts().enumerate() {
            let p = point![x, c.nominal_wheel_center_y(), z];
            assert_eq!(closest_mount(&c, i >= 4, p), Some(i));
            assert_eq!(closest_mount(&c, i < 4, p), None);
            assert_eq!(closest_mount(&c, i >= 4, p + Vector::y() * 2.), None);
        }
    }

    #[test]
    fn contact_and_ccd_share_one_peak_per_physical_mount() {
        let mut wear = super::super::Wear::default();
        let mut hits = Strikes::default();
        hits.impulse_speed[0] = 8.;
        hits.ccd_speed[0] = 7.;
        hits.impulse_speed[9] = 16.;
        assert!(hits.significant());
        hits.apply(&mut wear, 1.);
        assert_eq!(wear.suspension[0].severity(), 0.5);
        assert_eq!(wear.suspension[9].severity(), 1.);
        assert_eq!(wear.suspension[9].toe(), 0.);
        assert_eq!(wear.suspension_flags(4), FRONT);
        assert_eq!(wear.suspension_flags(10), FRONT | REAR);
        assert_eq!(wear.suspension[7].severity(), 0.);
    }
}
