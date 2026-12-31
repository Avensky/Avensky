//! A locked wheel can hold a parked vehicle on a grade through static tire friction.
use rapier3d::prelude::*;

#[derive(Clone, Copy)]
pub(crate) struct Anchor {
    ground: ColliderHandle,
    local: Point<Real>,
}

impl Anchor {
    /// Keep the tread's resting point in the supporting collider's frame.
    /// Elastic deformation supplies a force at zero speed. Once sliding,
    /// keep only the deformation that the contact's grip can sustain.
    pub(crate) fn impulse(
        previous: Option<Self>,
        ground: ColliderHandle,
        ground_pose: &Isometry<Real>,
        point: Point<Real>,
        relative_velocity: Vector<Real>,
        axes: [Vector<Real>; 2],
        load: Real,
        limits: [Real; 2],
        dt: Real,
    ) -> Option<(Self, Vector<Real>)> {
        let [forward, side] = axes;
        let [vx, vy] = [relative_velocity.dot(&forward), relative_velocity.dot(&side)];
        if vx * vx + vy * vy > 0.65 * 0.65 || load < 50. || limits[0] <= 0. || limits[1] <= 0. {
            return None;
        }
        let mut anchor = previous.filter(|a| a.ground == ground).unwrap_or_else(|| Self {
            ground,
            local: ground_pose.inverse_transform_point(&point),
        });
        let offset = point - ground_pose.transform_point(&anchor.local);
        // One normal load of tangential force at 30 mm of tread deflection;
        // damp wheel motion relative to the surface, including a moving deck.
        let dx = offset.dot(&forward);
        let dy = offset.dot(&side);
        let fx = -load * (dx / 0.03 + 1.5 * vx);
        let fy = -load * (dy / 0.03 + 1.5 * vy);
        let usage = (fx / limits[0]).hypot(fy / limits[1]).max(1.);
        if usage > 1. {
            let retained = (dx * forward + dy * side) / usage;
            anchor.local = ground_pose.inverse_transform_point(&(point - retained));
        }
        Some((anchor, (forward * fx + side * fy) * (dt / usage)))
    }
}
