//! Road-speed stability assist for the Sierra's tandem recovery flatbed.

#[derive(Default)]
pub(super) struct SwayControl {
    // Signed yaw correction request. Positive error calls for the left brakes.
    pub(super) demand: f32,
    recovery_seconds: f32,
}

impl SwayControl {
    /// Use motion relative to the road under the tandem. A steady bend has
    /// little relative yaw rate. A swinging tail has both excess relative yaw
    /// and axle slip opposite that rotation (the axles trail the hitch).
    pub(super) fn update(
        &mut self,
        forward: f32,
        sideways: f32,
        yaw_rate: f32,
        angle_error: f32,
        dt: f32,
    ) {
        if forward <= 9. {
            *self = Self::default();
            return;
        }
        let speed_gain = ((forward - 9.) / 3.).clamp(0., 1.);
        if yaw_rate.abs() > 0.12 && -sideways * yaw_rate.signum() > 0.35 {
            self.recovery_seconds = 1.5;
        } else if angle_error.abs() < 0.009 && yaw_rate.abs() < 0.035 {
            self.recovery_seconds = 0.;
        } else {
            self.recovery_seconds = (self.recovery_seconds - dt).max(0.);
        }

        // Rate alone drops to zero at maximum articulation. After detecting a
        // slide, keep pulling the deck toward the hitch angle for this turn.
        // Back off as the tail returns and its rate cancels the angle error.
        let correction = if self.recovery_seconds > 0. {
            (yaw_rate / 0.65 + angle_error / 0.13).clamp(-1., 1.)
        } else {
            0.
        };
        let target = speed_gain * correction;
        if self.demand * target < 0. {
            self.demand = 0.;
        }
        let slew = if target.abs() > self.demand.abs() {
            24.
        } else {
            8.
        };
        self.demand += (target - self.demand).clamp(-slew * dt, slew * dt);
    }

    pub(super) fn wheel_demand(&self, x: f32) -> f32 {
        // Brake the correcting side only. The loaded wheels there both tension
        // the hitch and oppose yaw. If that side lifts or loses grip, the
        // opposite wheels cannot generate a wrong-way automatic moment.
        if x * self.demand < 0. {
            self.demand.abs()
        } else {
            0.
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sway_brakes_follow_the_swing_and_release_through_center() {
        for direction in [-1., 1.] {
            let mut control = SwayControl::default();
            for _ in 0..30 {
                control.update(16., -2.8 * direction, 0.8 * direction, 0., 1. / 120.);
            }
            assert!((control.demand - direction).abs() < 1e-5);
            assert_eq!(control.wheel_demand(-direction), 1.);
            assert_eq!(control.wheel_demand(direction), 0.);
            control.update(16., -0.05, 0., 0.1 * direction, 1. / 120.);
            assert!(control.demand * direction > 0.7);
            control.update(16., -0.05, -0.8 * direction, 0.01 * direction, 1. / 120.);
            assert!(control.demand * direction <= 0.);
        }
    }

    #[test]
    fn ordinary_turns_reverse_and_docking_do_not_command_sway_braking() {
        let mut control = SwayControl::default();
        for (speed, sideways, yaw_rate) in [
            (16., 1.2, 0.02),  // settled turn
            (16., 0.2, -0.3),  // follows steering without significant axle slip
            (16., 1.2, 0.55),  // tail is already moving against the swing
            (-16., -2.5, 0.7), // reversing
            (5., -2.5, 0.7),   // tight forward maneuver
        ] {
            for _ in 0..30 {
                control.update(speed, sideways, yaw_rate, 0.25, 1. / 120.);
                assert_eq!(control.demand, 0.);
            }
        }
        for _ in 0..30 {
            control.update(15., -3., 1., 0.2, 1. / 120.);
        }
        assert!(control.demand > 0.8);
        control.update(8., -3., 1., 0.2, 1. / 120.);
        assert_eq!(control.demand, 0.);
    }
}
