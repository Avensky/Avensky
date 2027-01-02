//! Driver-selected transfer case. Settings live with the spawned vehicle.
use crate::aven_tire::{ContactPatch, ControlInput, Impulse, SolveContext, v_dot, v_mag,
    brush_lite::{BrushLiteConfig, solve_brush_lite}, differential::Differential,
    rotation::Rotor, solve::{DriveTraction, solve_axle_with_drag}};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub enum Range {
    #[default]
    Auto,
    #[serde(rename = "2H")]
    Rear,
    #[serde(rename = "4H")]
    High,
    #[serde(rename = "4L")]
    Low,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub enum Lock { #[default] Off, Rear, Both }

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TrailDrive {
    pub range: Range,
    pub lock: Lock,
}

impl TrailDrive {
    pub fn from_reduction(reduction: f32) -> Self {
        Self { range: if reduction > 1. { Range::Low } else { Range::Auto }, lock: Lock::Off }
    }

    pub fn drives_front(self, auto: bool) -> bool {
        match self.range {
            Range::Rear => false,
            Range::Auto => auto,
            Range::High | Range::Low => true,
        }
    }
}

impl crate::physics::PhysicsWorld {
    pub fn trail_drive(&mut self, player: &str, requested: Option<TrailDrive>) -> Result<TrailDrive, String> {
        if self.is_defeated(player) { return Err("Wait for respawn.".into()); }
        let car = self.vehicles.get_mut(player).ok_or("Spawn a vehicle first.")?;
        if !matches!(car.config.differential, Differential::AllWheel { .. }) {
            return Err("This vehicle has no transfer case.".into());
        }
        let Some(next) = requested else { return Ok(car.trail) };
        if next == car.trail { return Ok(next); }
        if next.lock != Lock::Off && !matches!(next.range, Range::High | Range::Low) {
            return Err("Select 4H or 4L before locking an axle.".into());
        }
        let speed = self.bodies[car.body].linvel().norm();
        let stop = next.range == Range::Low || car.trail.range == Range::Low || next.lock != car.trail.lock;
        if car.throttle.abs() > 0.05 || speed > if stop { 0.5 } else { 8. } {
            return Err(if stop { "Stop and release the throttle to shift 4L or lockers." }
                else { "Slow below 28 km/h and release the throttle." }.into());
        }
        car.config.resources.reduction = if next.range == Range::Low { 1.8 } else { 1. };
        car.trail = next;
        car.windup = Default::default();
        Ok(next)
    }
}

// Redistribute only unused torque within a locked axle. A lifted tire has
// zero capacity. The opposite tire can take up to the whole axle allocation.
fn split(half: f32, left: f32, right: f32) -> [f32; 2] {
    let shift = (half - left).max(0.).min((right - half).max(0.))
        - (half - right).max(0.).min((left - half).max(0.));
    [half - shift, half + shift]
}

pub(crate) struct LockedDrive {
    pub impulses: Vec<Impulse>,
    /// Signed newtons per local WheelId, after the lock moves unused torque.
    pub demand: [f32; 4],
}

impl LockedDrive {
    pub fn traction(&self, ctx: &SolveContext, contacts: &[ContactPatch]) -> DriveTraction {
        let mut out = DriveTraction {
            demand_n: 0., grounded: false, saturated: false, control_active: false,
        };
        for p in contacts.iter().filter(|p| p.drive && p.grounded && p.normal_force >= 50.) {
            let force = self.demand[p.wheel.index()].abs();
            let grip = p.normal_force * p.mu_long;
            // Moving the exact surplus to the partner can round a few ULPs
            // above capacity. Ignore sub-centinewton error at that boundary.
            out.grounded = true;
            out.demand_n = out.demand_n.max(force);
            out.saturated |= force > grip + 0.01;
            out.control_active |= ctx.tcs_enabled && force > grip * ctx.tcs_limit + 0.01;
        }
        out
    }
}

pub(crate) fn solve_locked(
    lock: Lock, ctx: &SolveContext, input: &ControlInput, contacts: &mut [ContactPatch],
    radii: [f32; 4], rotors: &mut [Rotor; 4], differential: Differential, drag: f32,
) -> LockedDrive {
    // Registration order is front then rear, including when a ray misses.
    let front_count = contacts.partition_point(|p| p.wheel.is_front());
    let (front, rear) = contacts.split_at_mut(front_count);
    let previous = std::mem::take(rotors);
    let mut out = Vec::with_capacity(4);
    let mut demand = [ctx.engine_force * input.throttle / ctx.driven_wheels; 4];
    for (axle, patches) in [front, rear].into_iter().enumerate() {
        let start = 2 * axle;
        if axle == 0 && lock == Lock::Rear {
            let mut state = previous;
            out.extend(solve_axle_with_drag(ctx, input, patches, radii, &mut state, differential, drag).impulses);
            rotors[..2].copy_from_slice(&state[..2]);
            continue;
        }
        let mut capacity = [0.; 2];
        let mut paths = [None; 2];
        let mut longitudinal = [0.; 2];
        for p in patches.iter() {
            if !p.grounded || p.normal_force < 100. { continue; }
            let lateral = v_mag(solve_brush_lite(&BrushLiteConfig::default(), ctx, input, p));
            let used = (lateral / (p.mu_lat * p.normal_force * ctx.dt).max(1e-6)).min(1.);
            let tcs = if ctx.tcs_enabled { ctx.tcs_limit.clamp(0., 1.) } else { 1. };
            let i = p.wheel.index() - start;
            capacity[i] = p.mu_long * p.normal_force * tcs.min((1. - used * used).sqrt());
        }
        let throttle = input.throttle.abs();
        let half = ctx.engine_force * throttle / ctx.driven_wheels;
        let forces = split(half, capacity[0], capacity[1]);
        for p in patches.iter_mut() {
            let index = p.wheel.index();
            let i = index - start;
            let mut state = previous;
            let mut wheel = *ctx;
            if throttle > 0.001 && input.brake <= 0.001 && input.handbrake <= 0.001 {
                demand[index] = input.throttle.signum() * forces[i];
                wheel.engine_force = forces[i] * ctx.driven_wheels / throttle;
            }
            let result = solve_axle_with_drag(&wheel, input, std::slice::from_mut(p), radii,
                &mut state, Differential::Independent, drag);
            rotors[index] = state[index];
            if let Some(j) = result.impulses.into_iter().next() {
                longitudinal[i] = v_dot(j.impulse, p.forward);
                paths[i] = Some((out.len(), p.v_long, p.forward));
                out.push(j);
            }
        }
        // Resist unequal rolling speeds in a tight turn. Opposed impulses
        // dissipate energy and spend only the remaining friction budget.
        if let [Some((l, vl, fl)), Some((r, vr, fr))] = paths {
            let spare = (capacity[0] * ctx.dt - longitudinal[0].abs())
                .min(capacity[1] * ctx.dt - longitudinal[1].abs()).max(0.);
            let j = ((vl - vr) * ctx.mass * (2. * ctx.dt).min(0.1)).clamp(-spare, spare);
            for k in 0..3 {
                out[l].impulse[k] -= fl[k] * j;
                out[r].impulse[k] += fr[k] * j;
            }
        }
    }
    LockedDrive { impulses: out, demand }
}
