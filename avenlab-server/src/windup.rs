//! Part-time 4WD couples axle speeds. On a bend, the steered tires need to
//! travel farther. Track the signed difference as equivalent tread travel,
//! allowing tire creep to release it. This is transient state on the truck.
use crate::aven_tire::{
    ContactPatch, ControlInput, Impulse, SolveContext, state::TireState, v_dot,
};
use crate::loose_surface::Surface;

const MAX_TRAVEL: f32 = 0.16;
const CREEP_LENGTH: f32 = 3.0;

#[derive(Default)]
pub(crate) struct Windup {
    travel: f32,
    warning: bool,
}

impl Windup {
    pub(crate) fn level(&self) -> f32 {
        self.travel.abs() / MAX_TRAVEL
    }

    pub(crate) fn warning(&self) -> bool {
        self.warning
    }

    fn relax(&mut self, amount: f32) {
        self.travel *= (1. - amount).max(0.);
        if self.level() < 0.22 {
            self.warning = false;
        }
    }

    /// Apply one equal and opposite axle pair in the final contact frames.
    /// The normal and locked solvers both emit one impulse per loaded wheel,
    /// omitting unsupported tires. Never zip a partial solve.
    pub(crate) fn couple(
        &mut self,
        ctx: &SolveContext,
        input: &ControlInput,
        patches: &[ContactPatch],
        surfaces: &[Surface; 4],
        impulses: &mut [Impulse],
    ) {
        let dt = ctx.dt;
        if patches.len() != 4
            || impulses.len() != 4
            || input.brake.max(input.handbrake) > 0.001
            || patches.iter().enumerate().any(|(i, p)| {
                p.wheel.index() != i
                    || !p.drive
                    || !p.grounded
                    || p.normal_force < 100.
                    || !matches!(surfaces[i], Surface::Firm)
                    || p.tire_state != TireState::Grip
            })
        {
            self.relax(12. * dt);
            return;
        }

        let front = (patches[0].v_long + patches[1].v_long) * 0.5;
        let rear = (patches[2].v_long + patches[3].v_long) * 0.5;
        let mismatch = front - rear;
        let speed = rear.abs();
        // At turn-in, a steered wheel can merely project a *shorter* speed
        // before the truck yaws. Do not preload the coupling in that phase.
        // Reversing through a bend first unwinds any forward tension.
        self.relax(dt * (0.65 + speed / CREEP_LENGTH));
        let excess = mismatch * rear.signum() - (0.012 * speed + 0.008);
        if speed < 0.35 || excess <= 0. {
            return;
        }
        let mut spare = f32::INFINITY;
        for (p, j) in patches.iter().zip(impulses.iter()) {
            let lateral = v_dot(j.impulse, p.side) / (p.mu_lat * p.normal_force * dt).max(1e-6);
            let capacity =
                p.mu_long * p.normal_force * dt * (1. - lateral * lateral).max(0.).sqrt();
            spare = spare.min(capacity - v_dot(j.impulse, p.forward).abs());
        }
        // A locked axle can spend the last of a gripping tire's allowance
        // on left/right scrub. That limits the extra impulse, but does not
        // uncouple the shafts. Only actual slip relieves the stored load.
        self.travel =
            (self.travel + rear.signum() * excess.min(1.5) * dt).clamp(-MAX_TRAVEL, MAX_TRAVEL);
        if self.level() >= 0.62 {
            self.warning = true;
        }
        if spare <= 0. || self.travel * mismatch <= 0. {
            return;
        }
        // Limit both the torsional reaction and the velocity correction.
        // Work on the four contact paths is -2 * J * (front - rear) <= 0.
        let limit = (0.075 * ctx.mass * 9.81 * dt * self.level())
            .min(ctx.mass * mismatch.abs() * 0.06)
            .min(spare);
        let j = limit.copysign(mismatch);
        for (p, impulse) in patches.iter().zip(impulses) {
            let sign = if p.wheel.is_front() { -1. } else { 1. };
            for axis in 0..3 {
                impulse.impulse[axis] += sign * j * p.forward[axis];
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aven_tire::WheelId;

    fn simulate(direction: f32) -> ([ContactPatch; 4], SolveContext, [Impulse; 4]) {
        let ctx = SolveContext {
            dt: 1. / 60.,
            mass: 2300.,
            engine_force: 12000.,
            brake_force: 14000.,
            abs_enabled: true,
            tcs_enabled: true,
            abs_limit: 0.95,
            tcs_limit: 0.95,
            driven_wheels: 4.,
            base_front_bias: 0.66,
            bias_gain: 0.25,
            wheelbase: 3.,
            mu_base: 1.,
        };
        let patches = [WheelId::FL, WheelId::FR, WheelId::RL, WheelId::RR].map(|wheel| {
            let speed = direction * if wheel.is_front() { 3.6 } else { 3. };
            ContactPatch {
                wheel,
                grounded: true,
                hit_point: [0.; 3],
                apply_point: [0.; 3],
                forward: [0., 0., 1.],
                side: [1., 0., 0.],
                v_long: speed,
                v_lat: 0.,
                normal_force: 6000.,
                mu_lat: 1.,
                mu_long: 1.,
                roll_factor: 1.,
                drive: true,
                brake: 0.,
                steer_angle: 0.,
                compression_ratio: 0.5,
                vel_world: [0., 0., speed],
                brake_dir: [0., 0., -direction],
                speed_planar: speed.abs(),
                yaw_rate: 0.,
                relative_com: [0.; 3],
                tire_state: TireState::Grip,
            }
        });
        (
            patches,
            ctx,
            [Impulse {
                impulse: [0.; 3],
                at_point: Some([0.; 3]),
            }; 4],
        )
    }

    #[test]
    fn forward_and_reverse_scrub_are_dissipative_and_respect_the_weakest_tire() {
        for sign in [1., -1.] {
            let (patches, ctx, mut base) = simulate(sign);
            // With a 100 Ns limit and 80 Ns used laterally, the remaining
            // longitudinal capacity is 60 Ns. 55 Ns are already committed.
            base[1].impulse = [80., 0., -55. * sign];
            let mut w = Windup::default();
            for _ in 0..60 {
                let mut output = base;
                w.couple(
                    &ctx,
                    &ControlInput::default(),
                    &patches,
                    &[Surface::Firm; 4],
                    &mut output,
                );
                let delta: [f32; 4] =
                    std::array::from_fn(|i| output[i].impulse[2] - base[i].impulse[2]);
                assert!(delta.iter().sum::<f32>().abs() < 1e-4);
                assert!(
                    delta
                        .iter()
                        .zip(patches)
                        .map(|(j, p)| j * p.v_long)
                        .sum::<f32>()
                        < 0.
                );
                assert!(output[1].impulse[2].abs() <= 60.001);
                assert!(delta[2] * sign > 0. && delta[2].abs() <= 5.001);
            }
            assert!(w.warning());
            let mut output = base;
            w.couple(
                &ctx,
                &ControlInput::default(),
                &simulate(-sign).0,
                &[Surface::Firm; 4],
                &mut output,
            );
            assert_eq!(output.map(|j| j.impulse), base.map(|j| j.impulse));
        }
    }

    #[test]
    fn brakes_slip_loose_ground_or_missing_contacts_cannot_release_a_drive_kick() {
        for case in 0..10 {
            let (mut patches, ctx, mut output) = simulate(1.);
            let mut controls = ControlInput::default();
            let mut surfaces = [Surface::Firm; 4];
            let mut count = 4;
            match case {
                0 => controls.brake = 0.2,
                1 => controls.handbrake = 0.2,
                2 => patches[2].grounded = false,
                3 => patches[0].tire_state = TireState::Slide,
                4 => count = 3,
                5 => patches[2].normal_force = 20.,
                6 => surfaces[0] = Surface::Sand,
                7 => surfaces[1] = Surface::Dirt,
                8 => surfaces[2] = Surface::Grass,
                _ => surfaces[3] = Surface::Mud,
            }
            let mut w = Windup {
                travel: MAX_TRAVEL,
                warning: true,
            };
            for _ in 0..20 {
                w.couple(&ctx, &controls, &patches, &surfaces, &mut output[..count]);
            }
            assert_eq!(output.map(|j| j.impulse), [[0.; 3]; 4]);
            assert!(!w.warning() && w.level() < 0.02);
        }
    }
}
