//! Per-mount rotation across loss of contact. Tread speed is signed r * omega
//! in m/s. The tire library still owns all ordinary grounded drive slip.
use crate::aven_tire::{ContactPatch, ControlInput, Impulse, SolveContext, v_dot};

// I/r² of the rotating assembly in the versioned tire model.
const ROTATING_MASS: f32 = 12.;
const MAX_SLIP: f32 = 35.;

#[derive(Clone, Copy, Default)]
pub(super) struct Spin {
    tread: Option<f32>,
    free_s: f32,
    // Extra speed from touchdown only. Never write back into the drive rotor.
    pub(super) slip: f32,
}

impl Spin {
    pub(super) fn airborne(self) -> bool {
        self.free_s > 0.
    }

    /// Drive and brake torque change spin, never vehicle momentum in flight.
    /// Brake torque may stop a wheel but cannot spin it backwards.
    pub(super) fn fly(&mut self, rolling: f32, drive: f32, brake: f32, tcs: bool, dt: f32) -> f32 {
        let speed = self.tread.unwrap_or(rolling);
        let excess = ((speed - rolling) * drive.signum()).max(0.);
        // Match the grounded falloff with excess wheel speed. With TCS,
        // progressively close the throttle on an unloaded drive wheel.
        let limit = if tcs { 4. } else { MAX_SLIP };
        let available = (limit - excess).max(0.);
        let pull = (drive.abs() * dt / (ROTATING_MASS * (1. + excess / 8.))).min(available);
        let driven = speed + drive.signum() * pull;
        let next = driven.signum() * (driven.abs() - brake * dt / ROTATING_MASS).max(0.);
        self.tread = Some(next);
        self.free_s = (self.free_s + dt).min(0.075);
        next
    }

    /// Spend only unused longitudinal grip, at the same physical contact,
    /// after cornering, drive, braking, and transfer-case windup.
    pub(super) fn contact(
        &mut self,
        patch: &ContactPatch,
        impulse: &mut Impulse,
        rotor: f32,
        ctx: &SolveContext,
        control: &ControlInput,
    ) {
        if self.airborne() {
            // Ignore a single missed ray. A real jump earns the full mismatch.
            let gain = super::pickup_suspension::flight_gain(self.free_s);
            let mismatch = self.tread.unwrap_or(patch.v_long) - patch.v_long;
            self.slip += gain * (mismatch.clamp(-MAX_SLIP, MAX_SLIP) - self.slip);
            self.free_s = 0.;
        }
        if self.slip != 0. {
            let cable = !patch.wheel.is_front() && control.handbrake > 0.001;
            let braking = cable || control.brake > 0.001;
            let spinning = self.slip * patch.v_long >= 0.;
            // Brakes absorb excess spin rather than delivering a delayed
            // forward kick. A stopped wheel still has to spin back up.
            if braking && spinning {
                self.slip = 0.;
            } else {
                let mut limit = 1.;
                if spinning && patch.drive && ctx.tcs_enabled {
                    limit = ctx.tcs_limit;
                } else if !spinning && ctx.abs_enabled && !cable && braking {
                    limit = ctx.abs_limit;
                }
                let load_dt = patch.normal_force * ctx.dt;
                let delta = transfer(
                    self.slip,
                    patch.mu_long * load_dt,
                    patch.mu_lat * load_dt,
                    v_dot(impulse.impulse, patch.forward),
                    v_dot(impulse.impulse, patch.side),
                    limit,
                );
                for (j, axis) in impulse.impulse.iter_mut().zip(patch.forward) {
                    *j += delta * axis;
                }
                self.slip -= delta / ROTATING_MASS;
                // Dissipate unresolved scrub on a saturated patch. A wheel
                // cannot bank a launch impulse through a prolonged slide.
                if self.slip.abs() < 1e-4 {
                    self.slip = 0.;
                } else {
                    self.slip *= (-ctx.dt / 0.20).exp();
                }
            }
        }
        self.tread = Some(patch.v_long + rotor + self.slip);
    }
}

fn transfer(slip: f32, long_cap: f32, lat_cap: f32, long: f32, lat: f32, limit: f32) -> f32 {
    let used = lat / lat_cap.max(1e-6);
    let available = (1. - used * used).max(0.).sqrt().min(limit.clamp(0., 1.));
    let spare = (long_cap * available - long.abs()).max(0.);
    (slip * ROTATING_MASS).clamp(-spare, spare)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn free_wheels_coast_drive_and_brake_symmetrically() {
        for sign in [-1., 1.] {
            let mut coast = Spin::default();
            let mut drive = coast;
            let mut limited = coast;
            let mut brake = coast;
            let dt = 1. / 120.;
            let rolling = 16. * sign;
            assert_eq!(coast.fly(rolling, 0., 0., false, dt), rolling);
            // A pitch or steering change cannot spin an undriven hub.
            assert_eq!(coast.fly(rolling * 0.8, 0., 0., false, dt), rolling);
            for _ in 0..120 {
                drive.fly(rolling, 2500. * sign, 0., false, dt);
                limited.fly(rolling, 2500. * sign, 0., true, dt);
                brake.fly(rolling, 0., 1000., false, dt);
            }
            assert_eq!(brake.tread, Some(0.));
            let slip = |spin: Spin| (spin.tread.unwrap() - rolling) * sign;
            assert!(slip(limited) > 0. && slip(limited) <= 4.);
            assert!(slip(drive) > slip(limited) && slip(drive) <= MAX_SLIP);
        }
    }

    #[test]
    fn touchdown_shares_grip_with_cornering_and_cannot_create_spin() {
        assert_eq!(transfer(0., 100., 50., 10., 5., 1.), 0.);
        assert_eq!(transfer(4., 0., 50., 0., 0., 1.), 0.);
        assert_eq!(transfer(4., 100., 50., 0., 50., 1.), 0.);
        assert_eq!(transfer(4., 100., 50., 90., 0., 0.85), 0.);
        for sign in [-1., 1.] {
            // 80% lateral use leaves 60% longitudinal, of which 40 N s
            // have already gone into drive or braking.
            let j = transfer(sign * 5., 100., 50., sign * 40., -40., 1.);
            assert!((sign * j - 20.).abs() < 1e-4);
            assert_eq!(transfer(sign, 100., 50., 0., 0., 1.), sign * ROTATING_MASS);
        }
    }
}
