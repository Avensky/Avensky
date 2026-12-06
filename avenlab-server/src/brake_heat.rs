//! Lumped service-brake temperatures for the Sierra and its recovery flatbed.
//! Work is measured at loaded contact patches in joules per physics substep.
use crate::aven_tire::{
    ContactPatch, ControlInput, Impulse, SolveContext, longitudinal::solve_longitudinal, v_dot,
};

const AMBIENT_C: f32 = 25.;
const FADE_START_C: f32 = 225.;
const MAX_FADE_C: f32 = 465.;

#[derive(Clone, Copy)]
pub(crate) enum BrakeSet {
    Pickup,
    Flatbed,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct BrakeHeat {
    temperature_c: f32,
    warning: bool,
}

impl Default for BrakeHeat {
    fn default() -> Self {
        Self {
            temperature_c: AMBIENT_C,
            warning: false,
        }
    }
}

impl BrakeHeat {
    #[cfg(test)]
    pub(crate) fn temperature_c(self) -> f32 {
        self.temperature_c
    }

    pub(crate) fn warning(self) -> bool {
        self.warning
    }

    pub(crate) fn effectiveness(self) -> f32 {
        let fade =
            ((self.temperature_c - FADE_START_C) / (MAX_FADE_C - FADE_START_C)).clamp(0., 1.);
        1. - 0.55 * fade
    }

    pub(crate) fn advance(&mut self, set: BrakeSet, work_j: f32, speed: f32, dt: f32) {
        // Effective heat capacity of the four friction surfaces, J/K. The
        // smaller trailer brakes warm independently of the truck.
        let capacity = match set {
            BrakeSet::Pickup => 16_000.,
            BrakeSet::Flatbed => 9000.,
        };
        if self.temperature_c == AMBIENT_C && work_j == 0. {
            return;
        }
        let cooling_rate = 1. / 300. + speed.abs().min(45.) / 5500.;
        let cooling = (self.temperature_c - AMBIENT_C) * (cooling_rate * dt).clamp(0., 1.);
        self.temperature_c =
            (self.temperature_c + work_j / capacity - cooling).clamp(AMBIENT_C, 850.);
        self.warning = self.temperature_c >= if self.warning { 165. } else { 200. };
    }
}

/// A normal pedal application has one source of longitudinal impulse. Read it
/// before center-coupling scrub. In mixed drive or locked-axle cases the net
/// impulse also contains drivetrain torque, so estimate brake work using the
/// same public brake/ABS solve and the grip left after cornering.
pub(crate) fn pickup_work(
    ctx: &SolveContext,
    input: &ControlInput,
    service: f32,
    locked: bool,
    contacts: &[ContactPatch],
    impulses: &[Impulse],
) -> f32 {
    if service <= 0.001 {
        return 0.;
    }
    let brakes_only = ControlInput {
        throttle: 0.,
        ..*input
    };
    contacts
        .iter()
        .filter(|p| p.grounded && p.normal_force >= 50.)
        .zip(impulses)
        .map(|(p, applied)| {
            let bias = 0.5
                * if p.wheel.is_front() {
                    ctx.base_front_bias
                } else {
                    1. - ctx.base_front_bias
                };
            let brake_j = if input.throttle == 0. && !locked {
                (-v_dot(applied.impulse, p.forward) * p.v_long.signum()).max(0.)
            } else {
                let braking = solve_longitudinal(ctx, &brakes_only, p, bias);
                let lateral_cap = (p.mu_lat * p.normal_force * ctx.dt).max(1e-6);
                let lateral = (v_dot(applied.impulse, p.side) / lateral_cap).clamp(-1., 1.);
                let remaining =
                    p.mu_long * p.normal_force * ctx.dt * (1. - lateral * lateral).sqrt();
                v_dot(braking.impulse, p.forward).abs().min(remaining)
            };
            // The shared brake solver uses the stronger request. Attribute
            // overlapping pedal, drift pitch and rear cable by their demands
            // and never charge the hydraulic circuit more than its actuator.
            let cable = if p.wheel.is_front() {
                0.
            } else {
                0.5 * input.handbrake
            };
            let hydraulic = service * bias;
            let fraction = hydraulic / (input.brake * bias + cable);
            let service_j = (brake_j * fraction).min(ctx.brake_force * ctx.dt * hydraulic);
            service_j * p.v_long.abs()
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn energy_capacity_warning_hysteresis_and_fade_are_independent() {
        let mut tractor = BrakeHeat::default();
        let mut trailer = BrakeHeat::default();
        tractor.advance(BrakeSet::Pickup, 1_800_000., 0., 0.01);
        trailer.advance(BrakeSet::Flatbed, 1_800_000., 0., 0.01);
        assert_eq!(tractor.temperature_c(), 137.5);
        assert_eq!(trailer.temperature_c(), 225.);
        assert!(trailer.warning() && !tractor.warning());
        assert_eq!(trailer.effectiveness(), 1.);
        trailer.advance(BrakeSet::Flatbed, 3_000_000., 0., 0.01);
        assert!((trailer.effectiveness() - 0.45).abs() < 1e-6);
        let mut rolling = trailer;
        while rolling.temperature_c() > 180. {
            trailer.advance(BrakeSet::Flatbed, 0., 0., 0.05);
            rolling.advance(BrakeSet::Flatbed, 0., 20., 0.05);
        }
        assert!(rolling.warning() && rolling.temperature_c() < trailer.temperature_c());
        while rolling.temperature_c() > 164. {
            rolling.advance(BrakeSet::Flatbed, 0., 20., 0.05);
        }
        assert!(!rolling.warning());
        assert_eq!(rolling.effectiveness(), 1.);
    }
}
