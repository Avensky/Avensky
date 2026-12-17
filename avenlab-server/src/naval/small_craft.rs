//! Wind-powered sails and alternating paddle blades above the shared displacement hull.
use crate::vehicle_state::{BoatPropulsion, VehicleConfig};
use avenlab_physics::watercraft::{HullForces, WaterSample};
use rapier3d::prelude::*;

#[derive(Default)]
pub(crate) struct Paddler {
    phase: f32,
    effort: f32,
    pub(crate) input: f32,
    pub(crate) steer: f32,
}

impl Paddler {
    /// One cycle is a port and a starboard stroke. Positive effort drives the bow ahead.
    pub(crate) fn stroke(&self) -> [f32; 3] { [self.phase, self.effort, self.steer] }

    fn pull(&mut self, wet: f32, dt: f32) -> (f32, f32) {
        self.effort = self.input.clamp(-1.0, 1.0) * wet;
        if self.effort.abs() < 0.02 {
            self.effort = 0.0;
            return (0.0, 0.0);
        }
        // At full effort, 76 alternating catches/minute. Each blade spends
        // part of its half-cycle recovering above the water, with no thrust.
        self.phase = (self.phase + dt * (0.32 + 0.31 * self.effort.abs())).fract();
        let half_cycle = self.phase * 2.0;
        let side = if half_cycle < 1.0 { 1.0 } else { -1.0 };
        let catch = (half_cycle.fract() / 0.72).min(1.0);
        let pull = (catch * std::f32::consts::PI).sin().max(0.0);
        (side, self.effort * pull)
    }
}

#[derive(Default)]
pub(crate) struct Controls {
    sheet: f32,
    wind_angle: Option<f32>,
    rear: Paddler,
    pub(crate) front: Option<Paddler>,
}

impl Controls {
    pub(crate) fn stroke(&self, steer: f32) -> [f32; 3] {
        [self.rear.phase, self.rear.effort, steer]
    }
    pub(crate) fn sail_trim(&self) -> (f32, Option<f32>) { (self.sheet, self.wind_angle) }

    pub(crate) fn rest(&mut self) {
        self.wind_angle = None;
        self.rear.effort = 0.0;
        if let Some(front) = &mut self.front { front.effort = 0.0; }
    }
}

fn sail_load(wind: Vector<f32>, water_velocity: Vector<f32>, hull_velocity: Vector<f32>,
             forward: Vector<f32>, sheet: f32, area: f32) -> Vector<f32> {
    let planar = |v: Vector<f32>| vector![v.x, 0.0, v.z];
    let true_wind = planar(wind - water_velocity);
    let apparent = planar(wind - hull_velocity);
    if true_wind.norm_squared() < 0.09 || apparent.norm_squared() < 0.09 || sheet <= 0.0 {
        return Vector::zeros();
    }
    // Wind vectors point downwind. Luff inside 38 degrees of the true wind
    // source and fill progressively until the close-hauled course at 53 deg.
    let from_bow = -true_wind.normalize().dot(&forward);
    let filled = ((38.0_f32.to_radians().cos() - from_bow)
        / (38.0_f32.to_radians().cos() - 53.0_f32.to_radians().cos())).clamp(0.0, 1.0);
    let apparent_dir = apparent.normalize();
    let side = Vector::y().cross(&forward);
    let crosswind = apparent_dir.dot(&side);
    let downwind = apparent_dir.dot(&forward);
    // Assisted trim keeps lift perpendicular to the apparent wind on either
    // tack and opens the sail for drag-driven running before the wind.
    let lift = (forward * crosswind - side * downwind) * (1.05 * crosswind);
    let drag = apparent_dir * (0.10 + 0.95 * downwind.max(0.0).powi(2));
    (lift + drag) * (0.5 * 1.225 * area * apparent.norm_squared() * sheet * filled)
}

pub(crate) fn apply(
    controls: &mut Controls, body: &RigidBody, cfg: VehicleConfig, input: f32, steer: f32,
    wind: Vector<f32>, water: Option<WaterSample>, dt: f32, forces: &mut HullForces,
) {
    let Some(water) = water else { controls.rest(); return; };
    let [half_beam, half_height, half_length] = cfg.chassis_half_extents;
    let draft = half_height - cfg.chassis_com_offset[1] - cfg.waterline_offset;
    let keel = body.position() * point![cfg.chassis_com_offset[0], -cfg.waterline_offset - draft, 0.0];
    let wet = ((water.height - keel.y) / draft).clamp(0.0, 1.0);
    if wet <= 0.0 { controls.rest(); return; }
    let nose = body.rotation() * Vector::z();
    let Some(forward) = vector![nose.x, 0.0, nose.z].try_normalize(0.01) else {
        controls.rest();
        return;
    };
    let side = Vector::y().cross(&forward);
    let surge = (body.linvel() - water.velocity).dot(&forward);
    // Taper force at rated through-water speed; collisions and currents are
    // still free to carry the hull beyond it. Never clamp world velocity.
    let limit = |direction: f32| 1.0 - (direction.signum() * surge / cfg.max_speed).clamp(0.0, 1.0).powi(2);
    match cfg.propulsion {
        BoatPropulsion::Sail => {
            let true_air = wind - water.velocity;
            let wind_ahead = -true_air.dot(&forward);
            // Looking toward local +Z, starboard is -X, opposite this lateral axis.
            let wind_side = true_air.dot(&side);
            controls.wind_angle = (wind_ahead * wind_ahead + wind_side * wind_side >= 0.09)
                .then(|| wind_side.atan2(wind_ahead).to_degrees());
            controls.sheet = (controls.sheet + input * dt * 0.8).clamp(0.0, 1.0);
            let area = 0.65 * (2.0 * half_length) * cfg.air_draft;
            let load = sail_load(wind, water.velocity, *body.linvel(), forward, controls.sheet, area);
            let drive = load.dot(&forward);
            let force = (forward * (drive * limit(drive)) + side * load.dot(&side)) * wet;
            // A bounded effective heeling arm accounts for crew ballast and for
            // the distributed sail/underwater center of lateral resistance.
            let lever = Vector::y() * (0.16 * half_beam);
            forces.force += force;
            forces.torque += lever.cross(&force);
        }
        BoatPropulsion::Paddle => {
            controls.rear.input = input;
            controls.rear.steer = steer;
            let mut blade = |paddler: &mut Paddler, steering_authority: f32| {
                let (blade_side, pull) = paddler.pull(wet, dt);
                let bias = 1.0 + steering_authority * blade_side * paddler.steer.clamp(-1.0, 1.0);
                // A single paddler contributes the same peak blade load in either
                // kayak. A second paddler contributes only while actively stroking.
                let reverse = if pull < 0.0 { 0.72 } else { 1.0 };
                let force = forward * (210.0 * pull * bias * reverse * limit(pull));
                let lever = side * (blade_side * (half_beam + 0.18));
                forces.force += force;
                forces.torque += lever.cross(&force);
            };
            blade(&mut controls.rear, 0.92);
            if let Some(front) = &mut controls.front { blade(front, 0.45); }
        }
        BoatPropulsion::Motor => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sails_use_the_actual_wind_and_work_on_both_tacks() {
        let forward = Vector::z();
        let water = Vector::zeros();
        for speed in [0.0, 2.0] {
            let hull = forward * speed;
            assert_eq!(sail_load(Vector::zeros(), water, hull, forward, 1.0, 12.0), Vector::zeros());
            assert_eq!(sail_load(-forward * 8.0, water, hull, forward, 1.0, 12.0), Vector::zeros());
            let port = sail_load(vector![-8.0, 0.0, -3.0], water, hull, forward, 1.0, 12.0);
            let starboard = sail_load(vector![8.0, 0.0, -3.0], water, hull, forward, 1.0, 12.0);
            assert!(port.z > 0.0 && (starboard.z - port.z).abs() < 0.0001);
            assert!(port.x < 0.0 && (starboard.x + port.x).abs() < 0.0001);
            assert!(sail_load(forward * 8.0, water, hull, forward, 1.0, 12.0).z > 0.0);
            assert_eq!(sail_load(vector![8.0, 0.0, 0.0], water, hull, forward, 0.0, 12.0), Vector::zeros());
        }
    }

    fn integrated_load(id: &str, speed: f32, input: f32, steer: f32, crew: bool, water: Option<f32>) -> HullForces {
        let cfg = crate::vehicle_setup::staging_fleet_config(id).unwrap();
        let body = RigidBodyBuilder::dynamic().linvel(vector![0.0, 0.0, speed]).build();
        let mut controls = Controls::default();
        if crew {
            controls.front = Some(Paddler { input, steer, ..Default::default() });
        }
        let mut sum = HullForces::default();
        for _ in 0..1200 {
            let mut result = HullForces::default();
            apply(&mut controls, &body, cfg, input, steer, vector![6.0, 0.0, 0.0],
                  water.map(|height| WaterSample { height, velocity: Vector::zeros() }),
                  1.0 / 120.0, &mut result);
            sum.force += result.force / 120.0;
            sum.torque += result.torque / 120.0;
        }
        sum
    }

    #[test]
    fn four_hulls_need_immersed_water_and_respect_their_through_water_limit() {
        for name in ["cruising-catamaran", "blue-sail-dinghy", "solo-wood-kayak", "tandem-wood-kayak"] {
            let id = format!("stage-marina-{name}");
            let cfg = crate::vehicle_setup::staging_fleet_config(&id).unwrap();
            assert_eq!(cfg.engine_force, 0.0, "{name}");
            for water in [None, Some(-100.0)] {
                let dry = integrated_load(&id, 0.0, 1.0, 0.5, false, water);
                assert_eq!(dry.force, Vector::zeros(), "{name}");
                assert_eq!(dry.torque, Vector::zeros(), "{name}");
            }
            let at_limit = integrated_load(&id, cfg.max_speed, 1.0, 0.0, false, Some(0.0));
            assert!(at_limit.force.z <= 0.0001, "{name}");
            let drive = integrated_load(&id, 0.0, 1.0, 0.0, false, Some(0.0));
            assert!(drive.force.z > 0.0, "{name}");
            let neutral = integrated_load(&id, 0.0, 0.0, 1.0, false, Some(0.0));
            assert_eq!(neutral.force, Vector::zeros(), "{name}");
            assert_eq!(neutral.torque, Vector::zeros(), "{name}");
        }
    }

    #[test]
    fn wind_readout_identifies_both_sides_and_calm() {
        let cfg = crate::vehicle_setup::staging_fleet_config("stage-marina-cruising-catamaran").unwrap();
        let body = RigidBodyBuilder::dynamic().build();
        let mut controls = Controls::default();
        for (velocity_x, angle) in [(5.0, Some(90.0)), (-5.0, Some(-90.0)), (0.0, None)] {
            let water = WaterSample { height: 0.0, velocity: Vector::zeros() };
            apply(&mut controls, &body, cfg, 0.0, 0.0, Vector::x() * velocity_x,
                Some(water), 1.0 / 60.0, &mut HullForces::default());
            assert_eq!(controls.sail_trim(), (0.0, angle));
        }
    }

    #[test]
    fn paddle_has_a_recovery_phase_backstrokes_and_independent_seat_effort() {
        let mut blade = Paddler { input: 1.0, ..Default::default() };
        assert!(blade.pull(1.0, 1.0 / 120.0).0 > 0.0, "first catch is port (+X)");
        let mut wet = [false; 2];
        let mut recover = false;
        for _ in 0..240 {
            let (side, pull) = blade.pull(1.0, 1.0 / 120.0);
            wet[usize::from(side > 0.0)] |= pull > 0.6;
            recover |= pull == 0.0;
        }
        assert_eq!(wet, [true, true]);
        assert!(recover);
        let id = "stage-marina-tandem-wood-kayak";
        let solo = integrated_load(id, 0.0, 1.0, 0.0, false, Some(0.0));
        let both = integrated_load(id, 0.0, 1.0, 0.0, true, Some(0.0));
        assert!((both.force.z - 2.0 * solo.force.z).abs() < 0.1);
        for id in [id, "stage-marina-solo-wood-kayak"] {
            let starboard = integrated_load(id, 0.0, 1.0, 1.0, false, Some(0.0));
            let port = integrated_load(id, 0.0, 1.0, -1.0, false, Some(0.0));
            assert!(port.torque.y > 0.0 && starboard.torque.y < 0.0, "{id}");
            assert!(integrated_load(id, 0.0, -1.0, 0.0, false, Some(0.0)).force.z < 0.0);
        }
    }
}
