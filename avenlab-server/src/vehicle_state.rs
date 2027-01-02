use bitflags::bitflags;
use rapier3d::prelude::*;
use serde::Serialize;
use avenlab_physics::chassis::ChassisGeometry;
pub use avenlab_physics::suspension::Wheel;
use crate::aven_tire::steering::SteeringState;
use crate::powertrain::{Powertrain, ResourceConfig};

/// Pickup-specific empty axle distribution and rear helper spring.
/// Independent of the collision box, cosmetic origin and garage weight mods.
#[derive(Clone, Copy, Debug)]
pub struct Pickup {
    pub empty_front: f32,
    pub helper_rate: f32,
    /// Independent wishbones instead of the Sierra rear beam.
    pub independent_rear: bool,
    /// Only the No. 27 has the Tacoma skid plate and raised overhangs.
    pub(crate) baja_skid_plate: bool,
    /// Optional high-speed compression circuit resolved from the factory fit.
    pub landing_damper: bool,
    /// Furthest supported drop below the factory hub, in body space.
    pub(crate) droop_limit: Option<f32>,
    /// Extra reach from the tender spring (+) or a limiting strap (-).
    pub(crate) droop_offset: f32,
    pub(crate) work: Option<&'static crate::vehicle_setup::work_suspension::Profile>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MotionClass {
    Ground,
    Boat,
    Plane,
    Helicopter,
    Drone,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BoatPropulsion {
    #[default]
    Motor,
    Sail,
    Paddle,
}

#[derive(Serialize, Clone, Copy, Debug)]
pub struct VehicleConfig {
    #[serde(skip)]
    pub motion: MotionClass,
    /// Driving choices are validated separately from appearance and telemetry.
    #[serde(skip)]
    pub(crate) tire_setup: crate::vehicle_tuning::TireSetup,
    #[serde(skip)]
    pub(crate) hydraulic_preset: Option<crate::hydraulics::Mode>,
    /// Factory fit only. Never populated by raw tuning or a saved ride.
    #[serde(skip)]
    pub(crate) suspension_fit: Option<crate::vehicle_tuning::SuspensionFit>,
    #[serde(skip)]
    pub(crate) motorcycle: bool,
    #[serde(skip)]
    pub(crate) road_hull: Option<crate::road_hulls::RoadHull>,
    #[serde(skip)]
    pub waterline_offset: f32,
    #[serde(skip)]
    pub water_ballast_depth: f32,
    #[serde(skip)]
    pub propulsion: BoatPropulsion,
    pub tracked: bool,
    #[serde(skip)]
    pub pickup: Option<Pickup>,
    #[serde(skip)]
    pub all_terrain_tires: bool,
    pub hull_hp: f32,
    pub front_wheel_drive: bool,
    #[serde(skip)]
    pub differential: crate::aven_tire::differential::Differential,
    #[serde(skip)]
    pub resources: ResourceConfig,
    pub mass: f32,              // kg
    pub engine_force: f32,      // N
    pub brake_force: f32,       // N
    pub max_speed: f32,         // m/s
    pub linear_damping: f32,    // drag
    pub angular_damping: f32,   // rotational drag
    pub mu_base: f32,          // base friction coefficient
    pub load_sensitivity: f32, // how much friction decreases with load

    // --- Geometry ---
    pub front_axle_z: f32,       // chassis-local meters; forward is positive Z
    pub rear_axle_z: f32,        // chassis-local meters; rearward is negative Z
    pub front_track_width: f32,  // front wheel-center distance, left to right
    pub rear_track_width: f32,   // rear wheel-center distance, left to right
    pub max_steer_angle: f32,    // radians
    pub ackermann: f32,          // 0..1 blend (0 = parallel, 1 = full ackermann)

    /// Count of physical supports. Coaxial dual tires share one strut.
    pub wheels: usize,
    #[serde(skip)]
    pub(crate) axles: Option<&'static [crate::vehicle_setup::physical_axles::Axle]>,
    pub wheel_radius: f32,              // meters (for visual size + suspension geometry)
    // This solver uses rest + max as its zero-load/full-droop length and caps
    // compression at max. These names are retained for the network config.
    pub suspension_rest_length: f32,    // m; shortest represented suspension length
    pub suspension_max_length: f32,     // m; travel from full droop to maximum compression
    pub suspension_sag: f32,            // m; desired compression from full droop under static load
    #[serde(skip)]
    pub damper_scale: [f32; 2], // compression, rebound
    pub suspension_damping_ratio: f32,  // dimensionless; 1 = critical damping in the quarter-car approximation
    pub wheel_y: f32,                   // m; SUSPENSION MOUNT Y relative to the body origin, not wheel center Y

    // --- Anti-roll bars ---
    pub arb_front: f32,         // N/m
    pub arb_rear: f32,          // N/m

    // NEW: assists (toggles + thresholds)
    pub abs_enabled: bool,
    pub tcs_enabled: bool,

    // “how aggressive” (dimensionless, relative demand vs capacity)
    pub abs_nx_limit: f32,  // typical 0.85–1.0
    pub tcs_nx_limit: f32,  // typical 0.85–1.0

    // --- Chassis geometry ---
    /// Conservative vessel height above the waterline, including top-side art (m).
    #[serde(skip)]
    pub air_draft: f32,
    pub chassis_half_extents: [f32; 3], // [hx, hy, hz] meters
    // Collision-box translation (legacy field name retained). Mass properties
    // are independent, so changing handling does not move the box or the GLB.
    pub chassis_com_offset: [f32; 3],
    pub center_of_mass_height: f32, // m above a level road at nominal suspension sag
}

pub struct Vehicle {
    pub ram:crate::ram::RamState,
    pub team:String,
    // ==========================================
    // Physics
    // ==========================================
    // Retain the career entitlement across in-room chassis changes.
    pub tires: crate::soft_ground::Tires,
    pub trail: crate::trail_drive::TrailDrive,
    pub(crate) hydraulics: crate::hydraulics::Controller,
    pub(crate) landing: [crate::vehicle_forces::Landing; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub(crate) brake_heat: crate::brake_heat::BrakeHeat,
    pub(crate) parking_tires: [Option<crate::parking_tire::Anchor>; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub(crate) windup: crate::windup::Windup,
    pub(crate) carried_by: Option<RigidBodyHandle>,
    pub(crate) yard_custody: bool,
    pub delivery_pallet: bool,
    pub(crate) bed_load: crate::world_sessions::work_equipment::BedLoad,
    pub(crate) forks: Option<crate::world_sessions::fork_transfer::Forks>,
    pub freight: Option<crate::server::freight::Job>,
    pub(crate) rideshare: Option<crate::server::rideshare::Shift>,
    pub body: RigidBodyHandle,  // the chassis body
    pub config: VehicleConfig,  // vehicle parameters

    // ==========================================
    // Inputs
    // ==========================================
    pub throttle: f32,          // -1.0 (full reverse) .. 1.0 (full forward)
    pub steer: f32,             // positive = left toward local -X; negative = right toward +X
    pub brake: f32,             // 0.0 (no brake) .. 1.0 (full brake)
    pub handbrake: f32,
    pub pitch: f32,             // for flying vehicles
    pub yaw: f32,               // for flying vehicles
    pub roll: f32,              // for flying vehicles
    pub ascend: f32,            // for flying vehicles

    // ==========================================
    // State
    // ==========================================
    pub steer_angle: f32,       // current steering angle (radians)
    pub steer_rate: f32,        // radians / sec
    pub steering: SteeringState,// state
    pub rack_torque: f32,       // from tires
    pub(crate) balance: crate::vehicle_setup::electra_glide::Balance,
    pub rack_torque_filtered: f32, // from tires

    // ==========================================
    // Bit Masking
    // ==========================================
    pub vehicle_flags: VehicleStateFlags,
    pub player_flags: u16, // later: bitflags too

    // ==========================================
    // Telemetry
    // ==========================================
    pub powertrain: Powertrain,
    pub cockpit: crate::cockpit::Cockpit,
    pub rotors: [crate::aven_tire::rotation::Rotor; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub water_lift: [f32; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub(crate) small_craft: crate::naval::small_craft::Controls,
}

bitflags! {
    #[derive(Clone, Copy, Debug, Default)]
    pub struct VehicleStateFlags: u16 {
        const ENGINE_ON     = 1 << 0;
        const HEADLIGHTS    = 1 << 1;
        const BLINKER_LEFT  = 1 << 2;
        const BLINKER_RIGHT = 1 << 3;
        const HAZARDS       = 1 << 4;
        const ABS           = 1 << 5;
        const TCS           = 1 << 6;
        const BOOST         = 1 << 7;
        const DECK_HOLD     = 1 << 8; // Server-owned wheel contact
    }
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct PhysicsWheelSnapshot {
    pub id: String,
    pub position: [f32; 3],
    pub rotation: [f32; 4],
    pub radius: f32,
    pub wheel_speed: f32,
    pub steer_angle: f32,
    pub grounded: bool,
    /// Contact XYZ, surface normal XYZ, and normalized modeled skid intensity.
    pub tire_contact: Option<[f32; 7]>,
}

impl VehicleConfig {
    /// Keep the main spring's rate and static load even if full extension
    /// changes. Blend out the offset over the last half of droop so there
    /// is no load step as the tire leaves the surface.
    pub(crate) fn spring_compression(&self, compression: f32) -> f32 {
        let offset = self.pickup.map_or(0., |p| p.droop_offset);
        if offset == 0. { return compression; }
        compression - offset * (2. * compression / self.suspension_sag).clamp(0., 1.)
    }

    pub(crate) fn wheeled_ground(&self) -> bool {
        self.motion == MotionClass::Ground && !self.tracked && self.wheels > 0
    }

    pub fn is_vessel(&self) -> bool { self.motion == MotionClass::Boat }

    pub fn is_aircraft(&self) -> bool { matches!(self.motion, MotionClass::Plane | MotionClass::Helicopter | MotionClass::Drone) }

    fn geometry(&self) -> ChassisGeometry {
        ChassisGeometry {
            mass: self.mass,
            chassis_half_extents: self.chassis_half_extents,
            chassis_com_offset: self.chassis_com_offset,
            center_of_mass_height: self.center_of_mass_height,
            wheel_y: self.wheel_y,
            wheel_radius: self.wheel_radius,
            suspension_rest_length: self.suspension_rest_length,
            suspension_max_length: self.suspension_max_length,
            suspension_sag: self.suspension_sag,
            front_axle_z: self.front_axle_z,
            rear_axle_z: self.rear_axle_z,
        }
    }

    pub fn spawn_height(&self, road_y: Real) -> Real {
        if self.is_vessel() { return road_y + self.waterline_offset; }
        if self.is_aircraft() {
            return road_y + self.chassis_half_extents[1] - self.chassis_com_offset[1] + 0.06;
        }
        self.geometry().spawn_height(road_y)
    }

    pub fn mass_properties(&self) -> MassProperties {
        if self.motion != MotionClass::Ground {
            let [x, y, z] = self.chassis_half_extents;
            let inertia = (self.mass / 3.0) * vector![y*y + z*z, x*x + z*z, x*x + y*y];
            return MassProperties::new(
                point![self.chassis_com_offset[0], -self.waterline_offset - self.water_ballast_depth, 0.0], self.mass, inertia,
            );
        }
        let mut geometry = self.geometry();
        if let Some(pickup) = self.pickup {
            geometry.chassis_com_offset[2] = self.rear_axle_z + pickup.empty_front * self.wheelbase();
        }
        geometry.mass_properties()
    }

    pub fn delivery_mass(self, loaded: bool) -> MassProperties {
        let empty = self.mass_properties();
        if !loaded || self.pickup.is_none() { return empty; }
        if self.pickup.is_some_and(|axle| axle.work.is_some()) {
            return self.work_load_mass(crate::harbor_delivery::PALLET_KG);
        }
        // A fixed, centered load near the rear axle. Adding mass properties
        // combines inertia about the new COM without changing the spring tune.
        let kg = crate::harbor_delivery::PALLET_KG;
        empty + MassProperties::new(point![0., 0.28, -1.45], kg, Vector::repeat(kg * 0.12))
    }

    pub fn nominal_wheel_center_y(&self) -> f32 {
        self.geometry().nominal_wheel_center_y()
    }

    pub fn nominal_chassis_y(&self, road_y: f32) -> f32 {
        self.geometry().nominal_chassis_y(road_y)
    }

    /// Same registration order for suspension, recovery and road admission.
    pub(crate) fn support_mounts(&self) -> impl Iterator<Item = (f32, f32)> + '_ {
        (0..self.wheels).map(move |i| {
            let (half_track, z) = if let Some(axles) = self.axles {
                let axle = &axles[i / 2];
                (axle.half_track, axle.z)
            } else if i < 2 {
                (self.front_track_width * 0.5, self.front_axle_z)
            } else {
                (self.rear_track_width * 0.5, self.rear_axle_z)
            };
            (if i % 2 == 0 { -half_track } else { half_track }, z)
        })
    }

    pub fn wheelbase(&self) -> f32 {
        self.geometry().wheelbase()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle_setup::{AE86, BRZ, GT86, CAMARO, SUPRA, TANK};

    #[test]
    fn visual_reference_matches_nominal_wheel_center_in_body_coordinates() {
        for config in [AE86, BRZ, GT86, CAMARO, SUPRA, TANK] {
            let body_y = config.nominal_chassis_y(0.32);
            let world_wheel_y = body_y + config.nominal_wheel_center_y();
            assert!((world_wheel_y - (0.32 + config.wheel_radius)).abs() < 1.0e-5);
        }
    }

    #[test]
    fn every_config_spawns_at_target_sag_above_its_chassis_clearance() {
        for road_y in [0.0, 0.32, 12.0] {
            for id in crate::vehicle_setup::road_test_fleet().chain(["tank"]) {
                let config = crate::vehicle_setup::config_for_vehicle(id)
                    .or_else(|| crate::vehicle_setup::staging_fleet_config(id)).unwrap();
                let body_y = config.nominal_chassis_y(road_y);
                let mount_y = body_y + config.wheel_y;
                let wheel_center_y = road_y + config.wheel_radius;
                let compression = config.suspension_rest_length + config.suspension_max_length
                    - (mount_y - wheel_center_y);
                assert!((compression - config.suspension_sag).abs() < 1.0e-5);
                let bottom = body_y + config.chassis_floor_y();
                assert!(bottom >= road_y + 0.05);
            }
        }
    }
}

impl crate::physics::PhysicsWorld {
    pub fn set_delivery_pallet(&mut self, player: &str, loaded: bool) {
        let Some(car) = self.vehicles.get_mut(player) else { return };
        if car.delivery_pallet == loaded { return; }
        car.delivery_pallet = loaded;
        if car.config.pickup.is_none() { return; }
        let (handle, config) = (car.body, car.config);
        if self.set_semi_load(handle, config, if loaded { crate::harbor_delivery::PALLET_KG } else { 0. }) {
            return;
        }
        if let Some(body) = self.bodies.get_mut(handle) {
            body.set_additional_mass_properties(config.delivery_mass(loaded), true);
            body.recompute_mass_properties_from_colliders(&self.colliders);
        }
    }
}
