//! Stock touring and police Electra Glides use two paired ray contacts on each narrow tire.
use super::{GT86, StagingTestVehicle, VehicleConfig};
use rapier3d::prelude::*;
use std::sync::LazyLock;

static MODELS: LazyLock<Vec<StagingTestVehicle>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../assets/electra-glides.json"))
        .expect("Electra Glide geometry")
});

pub(crate) fn ids() -> impl Iterator<Item = &'static str> {
    MODELS.iter().map(|model| model.id.as_str())
}

const RAKE: f32 = 29.45_f32.to_radians();
const LOCK: f32 = std::f32::consts::FRAC_PI_6;
const GRAVITY: f32 = 9.81;
const MAX_BANK: f32 = 24.0_f32.to_radians();

pub(crate) fn config(id: &str) -> Option<VehicleConfig> {
    let m = MODELS.iter().find(|model| model.id == id)?;
    let rest = 0.180;
    let sag = 0.035;
    let travel = sag + 0.060;
    let mut c = VehicleConfig {
        motorcycle: true,
        front_axle_z: m.front_axle,
        rear_axle_z: m.rear_axle,
        wheel_radius: m.wheel_radius,
        front_track_width: m.front_track,
        rear_track_width: m.rear_track,
        wheel_y: m.wheel_radius + rest + travel - sag - m.origin_y,
        max_steer_angle: (LOCK.tan() * RAKE.cos()).atan(),
        ackermann: 0.,
        arb_front: 0.,
        arb_rear: 0.,
        suspension_rest_length: rest,
        suspension_max_length: travel,
        suspension_sag: sag,
        suspension_damping_ratio: 0.75,
        chassis_half_extents: [
            m.dimensions[0] * 0.46,
            m.origin_y - m.clearance,
            m.dimensions[2] * 0.49,
        ],
        chassis_com_offset: [0.; 3],
        center_of_mass_height: 0.46,
        mass: m.mass,
        engine_force: m.mass * 5.5,
        brake_force: m.mass * 8.4,
        max_speed: m.max_speed,
        ..GT86
    };
    // Catalog mass and COM represent the motorcycle, its rider, and gear.
    let r = &mut c.resources;
    r.nos_seconds = 0.;
    r.model.gear_ratios = [3.34, 2.31, 1.72, 1.39, 1.17, 1.0];
    r.model.fuel_capacity_liters = 22.;
    r.model.redline_rpm = 5400.;
    r.model.max_rpm = 5900.;
    r.model.final_drive = r.model.effective_final_drive(c.wheel_radius, c.max_speed);
    Some(c)
}

// The mounted stock profile above includes one 80 kg game rider. Removing
// this load preserves the sprung chassis and changes its mass and vertical COM.
pub(crate) fn rider_mass(c: VehicleConfig, mounted: bool) -> MassProperties {
    if mounted {
        return c.mass_properties();
    }
    const RIDER_KG: f32 = 80.;
    const RIDER_HEIGHT: f32 = 0.95;
    let bike_mass = c.mass - RIDER_KG;
    let unladen = VehicleConfig {
        mass: bike_mass,
        center_of_mass_height: (c.mass * c.center_of_mass_height - RIDER_KG * RIDER_HEIGHT)
            / bike_mass,
        ..c
    };
    unladen.mass_properties()
}

// Bound steering curvature to the acceleration available at the assisted bank angle.
pub(crate) fn steer_limit(c: &VehicleConfig, speed: f32) -> f32 {
    c.max_steer_angle
        .min((GRAVITY * MAX_BANK.tan() * c.wheelbase()).atan2(speed * speed))
}

// The lower body tapers so the outer edge does not catch flat pavement while banking.
pub(crate) fn hull(c: &VehicleConfig) -> SharedShape {
    let [x, y, z] = c.chassis_half_extents;
    let mut points = Vec::with_capacity(12);
    for side in [-1., 1.] {
        for end in [-z, z] {
            points.push(point![side * x, y, end]);
            points.push(point![side * x, -y + 0.22, end]);
            points.push(point![side * 0.155, -y, end]);
        }
    }
    SharedShape::convex_hull(&points).expect("valid Electra Glide hull")
}

#[derive(Default)]
pub(crate) struct Balance {
    lateral: f32,
}

impl Balance {
    pub(crate) fn assist(
        &mut self,
        body: &mut RigidBody,
        c: &VehicleConfig,
        supported: bool,
        dt: f32,
    ) {
        let forward = body.rotation() * Vector::z();
        let tangent = vector![forward.x, 0., forward.z]
            .try_normalize(1e-6)
            .unwrap_or_else(Vector::z);
        let up = body.rotation() * Vector::y();
        let bank = up.dot(&Vector::y().cross(&tangent)).atan2(up.y);
        if !supported || bank.abs() > 50_f32.to_radians() || up.y < 0.5 {
            self.lateral = 0.;
            return;
        }
        let speed = body.linvel().dot(&tangent);
        self.lateral += (speed * body.angvel().y - self.lateral) * (1. - (-dt / 0.07).exp());
        let fade = ((speed.abs() - 0.5) / 2.).clamp(0., 1.);
        let target =
            self.lateral.atan2(GRAVITY).clamp(-MAX_BANK, MAX_BANK) * fade * fade * (3. - 2. * fade);
        let roll_rate = -body.angvel().dot(&tangent);
        let [hx, hy, _] = c.chassis_half_extents;
        let inertia = body.mass() * (hx * hx + hy * hy) / 3.;
        let acceleration = 100. * (target - bank) - 20. * roll_rate;
        let torque = (inertia * acceleration).clamp(-1900., 1900.);
        body.apply_torque_impulse(-tangent * torque * dt, true);
    }
}
