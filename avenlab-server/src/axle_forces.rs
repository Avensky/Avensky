//! Each physical pair gets its own tire solve and rotor state. WheelId is
//! local to that pair when calling the versioned four-output tire library.
use super::{articulation_scale, pickup_suspension};
use crate::aven_tire::{
    ContactPatch, ControlInput, Impulse, SolveContext, WheelId,
    anti_roll::apply_arb_load_transfer,
    brush_lite::{BrushLiteConfig, solve_brush_lite},
    differential::Differential,
    rotation::Rotor,
    solve::{DriveTraction, assess_drive, solve_axle_with_drag},
    v_mag,
};
use crate::trail_drive::{Lock, solve_locked};
use crate::vehicle_setup::physical_axles::MAX_WHEELS;
use crate::vehicle_state::VehicleConfig;

pub(super) fn redistribute(
    config: &VehicleConfig,
    speed: f32,
    reference: f32,
    compression: &[Option<f32>; MAX_WHEELS],
    loads: &mut [f32; MAX_WHEELS],
) {
    let mut front = [loads[0], loads[1], 0., 0.];
    let stroke = [compression[0], compression[1], None, None];
    apply_arb_load_transfer(
        WheelId::FL,
        WheelId::FR,
        &mut front,
        &stroke,
        config.arb_front,
        reference,
    );
    loads[..2].copy_from_slice(&front[..2]);

    // A bar may only move load between the two ends of its own axle.
    for i in (2..config.wheels).step_by(2) {
        let share = config.support_share(i);
        let mut pair = [front[0], front[1], loads[i], loads[i + 1]];
        let stroke = [
            compression[0],
            compression[1],
            compression[i],
            compression[i + 1],
        ];
        let scale = if config.pickup.is_some_and(|p| !p.independent_rear) {
            let scale = articulation_scale(stroke, speed);
            pickup_suspension::link_loads(&mut pair, (1. - scale) / 0.8);
            scale
        } else {
            1.
        };
        apply_arb_load_transfer(
            WheelId::RL,
            WheelId::RR,
            &mut pair,
            &stroke,
            config.arb_rear * share * scale,
            reference * share,
        );
        loads[i..i + 2].copy_from_slice(&pair[2..]);
    }
}

const MAX_AXLES: usize = MAX_WHEELS / 2;

pub(super) struct Solved {
    pub impulses: Vec<Impulse>,
    pub traction: DriveTraction,
    pub brake_work: f32,
    pub axle_slip: f32,
    /// Signed newtons at each physical mount after any left/right transfer.
    pub demand: [f32; MAX_WHEELS],
}

/// Split a single equal-radius torque budget between the powered rows.
/// The center clutch still limits front/rear transfer when both groups are
/// loaded. The rear group divides its share by usable grip after cornering.
fn shares(grip: [f32; MAX_AXLES], differential: Differential) -> [f32; MAX_AXLES] {
    let front = grip[0];
    let rear = grip[1..].iter().sum::<f32>();
    if front + rear <= 0. {
        return [0.; MAX_AXLES];
    }
    let mut ratio = front / (front + rear);
    if front > 0.
        && rear > 0.
        && let Differential::AllWheel { center_lock, .. } = differential
    {
        let max_shift = center_lock.clamp(0., 1.) * 0.5;
        ratio = ratio.clamp(0.5 - max_shift, 0.5 + max_shift);
    }
    let mut result = [0.; MAX_AXLES];
    result[0] = ratio;
    if rear > 0. {
        for axle in 1..MAX_AXLES {
            result[axle] = (1. - ratio) * grip[axle] / rear;
        }
    }
    result
}

/// The public model uses mass / 4 for brush response and near-stop braking.
/// Scale that mass and the rear actuator budget by the physical support
/// share. Powered axles may exchange drive torque, never brake capacity.
#[allow(clippy::too_many_arguments)]
pub(super) fn solve(
    config: &VehicleConfig,
    ctx: &SolveContext,
    input: &ControlInput,
    pressure: f32,
    patches: &mut [ContactPatch],
    mounts: impl Iterator<Item = usize>,
    radii: [f32; 4],
    rotors: &mut [Rotor; MAX_WHEELS],
    differential: Differential,
    lock: Lock,
    drag: f32,
) -> Solved {
    let mut grip = [0.; MAX_AXLES];
    let mut counts = [0; MAX_AXLES];
    let brush = BrushLiteConfig::default();
    // Missing raycasts are omitted from patches. Keep physical registration
    // order and identify each pair using the accompanying mount index.
    for (p, i) in patches.iter_mut().zip(mounts) {
        counts[i / 2] += 1;
        p.drive &= !config.trailer_mount(i);
        if !p.drive || !p.grounded || p.normal_force < 50. {
            continue;
        }
        let local = SolveContext {
            mass: ctx.mass * config.support_share(i),
            ..*ctx
        };
        let lateral = v_mag(solve_brush_lite(&brush, &local, input, p));
        let used = (lateral / (p.normal_force * p.mu_lat * ctx.dt).max(1e-6)).min(1.);
        grip[i / 2] += (p.mu_long * p.normal_force).max(0.) * (1. - used * used).sqrt();
    }
    debug_assert_eq!(counts.iter().sum::<usize>(), patches.len());
    let fraction = shares(grip, differential);
    let previous = std::mem::take(rotors);
    let mut result = Solved {
        impulses: Vec::with_capacity(patches.len()),
        traction: DriveTraction {
            demand_n: 0.,
            grounded: false,
            control_active: false,
            saturated: false,
        },
        brake_work: 0.,
        axle_slip: 0.,
        demand: [0.; MAX_WHEELS],
    };
    let mut start = 0;
    for (axle, count) in counts.into_iter().enumerate() {
        if count == 0 {
            continue;
        }
        let pair = &mut patches[start..start + count];
        start += count;
        let hub = axle * 2;
        let output = hub.min(2);
        let share = config.support_share(hub);
        let local = SolveContext {
            engine_force: ctx.engine_force * fraction[axle],
            driven_wheels: 2.,
            brake_force: ctx.brake_force * share,
            mass: ctx.mass * share,
            ..*ctx
        };
        let mut state = [Rotor::default(); 4];
        state[output..output + 2].copy_from_slice(&previous[hub..hub + 2]);
        let mut control = *input;
        control.throttle = super::cornering_throttle(&local, input, pair);
        let locked = lock != Lock::Off && !config.trailer_mount(hub);
        let coast = drag * fraction[axle];
        let (assessment, impulses) = if locked {
            let solved = solve_locked(
                lock, &local, &control, pair, radii, &mut state, differential, coast,
            );
            // Every rear row uses RL/RR locally, including after a missed ray.
            result.demand[hub..hub + 2].copy_from_slice(&solved.demand[output..output + 2]);
            (solved.traction(&local, pair), solved.impulses)
        } else {
            result.demand[hub..hub + 2].fill(control.throttle * local.engine_force * 0.5);
            let assessment = assess_drive(&local, input, pair);
            let solved = solve_axle_with_drag(
                &local, &control, pair, radii, &mut state, differential, coast,
            );
            (assessment, solved.impulses)
        };
        result.traction.grounded |= assessment.grounded;
        result.traction.saturated |= assessment.saturated;
        result.traction.control_active |=
            assessment.control_active || control.throttle.abs() + 1e-5 < input.throttle.abs();
        result.traction.demand_n = result.traction.demand_n.max(assessment.demand_n);
        rotors[hub..hub + 2].copy_from_slice(&state[output..output + 2]);
        for i in output..output + 2 {
            result.axle_slip += state[i].slip_speed(radii[i]) * fraction[axle] * 0.5;
        }
        result.brake_work +=
            crate::brake_heat::pickup_work(&local, &control, pressure, locked, pair, &impulses);
        result.impulses.extend(impulses);
    }
    result
}
