pub(crate) mod electra_glide;
mod commercial;
#[cfg(test)]
mod suspension_audit;
#[path = "work_suspension.rs"]
pub(crate) mod work_suspension;
#[path = "physical_axles.rs"]
pub(crate) mod physical_axles;

use rapier3d::prelude::*;

use crate::aven_tire::{WheelId, differential::Differential};
use avenlab_physics::suspension::{WheelConfig, suspension_from_sag};
use crate::physics::PhysicsWorld;
use crate::road_hulls::RoadHull;
use crate::vehicle_state::{MotionClass, VehicleConfig, Wheel};
use crate::powertrain::{ROAD_RESOURCES, MUSCLE_RESOURCES, SUPRA_RESOURCES, TANK_RESOURCES};

// =============================================================================
// VEHICLE LOOKUP
// -----------------------------------------------------------------------------
// Canonical vehicle groups are alphabetical here so frontend ids are easy to
// find. Platform aliases resolve to the same authoritative physics config.
// =============================================================================

pub fn config_for_vehicle(vehicle_id: &str) -> Option<VehicleConfig> {
    let id = vehicle_id.trim().to_ascii_lowercase();
    let mut c = match id.as_str() {
        // AE86
        "ae86" | "toyota-ae86" | "toyota_ae86" => Some(VehicleConfig { road_hull: Some(RoadHull::Ae86), ..AE86 }),

        // BRZ / FR-S
        "brz" | "subaru-brz" | "subaru_brz"
        | "frs" | "fr-s" | "fr_s"
        | "scion-frs" | "scion-fr-s" | "scion_frs" | "scion_fr_s" => Some(VehicleConfig { road_hull: Some(RoadHull::Brz), ..BRZ }),

        "enforcer" => Some(VehicleConfig {
            front_axle_z: 1.2426, rear_axle_z: -1.4379, front_track_width: 1.7011, rear_track_width: 1.7257,
            wheel_radius: 0.3470, wheel_y: -0.0431,
            chassis_half_extents: [1.1211, 0.5353, 2.2422], chassis_com_offset: [0., 0.09, 0.],
            suspension_max_length: 0.14, suspension_sag: 0.085, suspension_damping_ratio: 0.96,
            ..GT86
        }),
        "interceptor" => Some(VehicleConfig {
            front_axle_z: 1.3006, rear_axle_z: -1.3804, front_track_width: 1.5149, rear_track_width: 1.6476,
            wheel_radius: 0.3213, wheel_y: -0.0306,
            chassis_half_extents: [1.0493, 0.4970, 2.2272], chassis_com_offset: [0., 0.09, 0.],
            suspension_max_length: 0.14, suspension_sag: 0.085, suspension_damping_ratio: 0.96,
            ..GT86
        }),
        "charger70" => Some(VehicleConfig {
            front_axle_z: 1.6319, rear_axle_z: -1.2921, front_track_width: 1.5409, rear_track_width: 1.5351,
            wheel_radius: 0.3460, wheel_y: -0.1296,
            chassis_half_extents: [0.9915, 0.6208, 2.6327], chassis_com_offset: [0., 0.09, 0.],
            differential: Differential::Open,
            ..CAMARO
        }),
        "skyline34" => Some(VehicleConfig {
            front_axle_z: 1.3365, rear_axle_z: -1.3011, front_track_width: 1.4583, rear_track_width: 1.4682,
            wheel_radius: 0.3233, wheel_y: -0.1031,
            chassis_half_extents: [0.9393, 0.5729, 2.3000], chassis_com_offset: [0., 0.09, 0.],
            suspension_max_length: 0.14, suspension_sag: 0.085, suspension_damping_ratio: 0.96,
            ..GT86
        }),
        "timecar" => Some(VehicleConfig {
            front_axle_z: 1.2727, rear_axle_z: -1.1613, front_track_width: 1.5241, rear_track_width: 1.5084,
            wheel_radius: 0.3136, wheel_y: -0.0924,
            chassis_half_extents: [0.9874, 0.5513, 2.2102], chassis_com_offset: [0., 0.09, 0.],
            suspension_max_length: 0.14, suspension_sag: 0.085, suspension_damping_ratio: 0.96,
            ..GT86
        }),

        // Camaro
        "camaro" | "camaro-2017" | "camaro_2017" => Some(VehicleConfig { road_hull: Some(RoadHull::Camaro), ..CAMARO }),

        // GT86
        "gt86" | "toyota-gt86" | "toyota_gt86" => Some(VehicleConfig { road_hull: Some(RoadHull::Gt86), ..GT86 }),

        // GR Supra (A90 / 2020)
        "supra" | "supra-2020" | "supra_2020"
        | "gr-supra" | "gr_supra"
        | "toyota-supra" | "toyota_supra"
        | "a90" | "toyota-a90" | "toyota_a90" => Some(VehicleConfig { road_hull: Some(RoadHull::GrSupra), ..SUPRA }),

        "mini" | "mini-cooper" => Some(MINI),
        "sierra" => Some(SIERRA),
        "fortuner" => Some(FORTUNER),
        "landcruiser" => Some(LAND_CRUISER),
        "cx30" => Some(CX30),

        // Tank
        "tank" => Some(TANK),

        // Naval rescue craft; intentionally no wheels or tire contact solver.
        "hawaii-rescue" => Some(HAWAII_RESCUE),
        "louisiana" => Some(LOUISIANA),

        _ => None,
    }?;
    if c.tracked || c.motion != MotionClass::Ground { return Some(c); }
    if id == "sierra" {
        fit_trail_struts(&mut c, false);
    }
    // Resolve only after selecting the actual car. Several vehicles share
    // base constants or have no special road hull, but have different wells.
    use crate::vehicle_tuning::SuspensionFit;
    use crate::hydraulics::Travel::{Standard, Short, Compact};
    c.suspension_fit = match c.road_hull {
        Some(RoadHull::Ae86) => Some(SuspensionFit { air_out_mm: 15, hydraulics: Some(Compact) }),
        Some(RoadHull::Brz) => Some(SuspensionFit { air_out_mm: 15, hydraulics: Some(Standard) }),
        Some(RoadHull::Camaro) => Some(SuspensionFit { air_out_mm: 55, hydraulics: Some(Standard) }),
        Some(RoadHull::GrSupra) => Some(SuspensionFit { air_out_mm: 20, hydraulics: Some(Short) }),
        None => match id.as_str() {
            "mini" | "mini-cooper" | "sierra" => Some(SuspensionFit { air_out_mm: 30, hydraulics: Some(Standard) }),
            "skyline34" => Some(SuspensionFit { air_out_mm: 20, hydraulics: Some(Short) }),
            "enforcer" => Some(SuspensionFit { air_out_mm: 14, hydraulics: Some(Compact) }),
            "charger70" | "timecar" => Some(SuspensionFit { air_out_mm: 15, hydraulics: Some(Compact) }),
            "interceptor" => Some(SuspensionFit { air_out_mm: 15, hydraulics: Some(Short) }),
            "cx30" | "fortuner" | "landcruiser" => Some(SuspensionFit { air_out_mm: 55, hydraulics: Some(Standard) }),
            _ => None,
        },
        _ => None,
    };
    // Six-speed game calibrations. Aliases share the canonical car's ratios.
    // Only the audited cabin and cargo layouts can carry a road bottle.
    // Aliases share the same model. Tracked ram and marine power are separate.
    if !matches!(id.as_str(),
        "brz" | "subaru-brz" | "subaru_brz" | "frs" | "fr-s" | "fr_s" |
        "scion-frs" | "scion-fr-s" | "scion_frs" | "scion_fr_s" |
        "gt86" | "toyota-gt86" | "toyota_gt86" | "mini" | "mini-cooper" |
        "ae86" | "toyota-ae86" | "toyota_ae86" | "camaro" | "camaro-2017" | "camaro_2017" |
        "charger70" | "skyline34" | "supra" | "supra-2020" | "supra_2020" |
        "gr-supra" | "gr_supra" | "toyota-supra" | "toyota_supra" | "a90" | "toyota-a90" | "toyota_a90" |
        "cx30" | "fortuner" | "landcruiser" | "sierra" | "enforcer" | "timecar" | "interceptor"
    ) {
        c.resources.nos_seconds = 0.0;
    }
    // Size the factory cooling package against sustained road load. Match
    // the hull so a shared engine alone does not change other models.
    let r = &mut c.resources;
    match c.road_hull {
        Some(RoadHull::Camaro) => r.model.cooling_multiplier = 1.58,
        Some(RoadHull::Brz) => r.model.cooling_multiplier = 1.13,
        _ => {}
    }
    r.utility = matches!(id.as_str(), "cx30"|"fortuner"|"landcruiser"|"sierra"|"enforcer"|"interceptor");
    if c.all_terrain_tires {
        r.model.redline_rpm = 5200.;
        r.model.max_rpm = 5700.;
        r.shift_seconds = 0.31;
    }
    r.model.gear_ratios = match id.as_str() {
        "ae86"|"toyota-ae86"|"toyota_ae86" => [3.59,2.36,1.69,1.31,1.,0.86],
        "gt86"|"toyota-gt86"|"toyota_gt86" => [3.62,2.24,1.57,1.23,1.,0.81],
        "mini"|"mini-cooper" => [3.78,2.29,1.55,1.16,0.95,0.78],
        "camaro"|"camaro-2017"|"camaro_2017" => [2.97,2.07,1.43,1.,0.84,0.67],
        "charger70" => [3.1,2.12,1.45,1.08,0.86,0.7],
        "skyline34" => [3.83,2.36,1.69,1.31,1.,0.79],
        "timecar" => [3.44,2.06,1.47,1.12,0.9,0.74],
        "enforcer" => [3.75,2.3,1.58,1.17,0.93,0.76],
        "interceptor" => [3.52,2.21,1.6,1.2,0.98,0.8],
        "cx30" => [3.55,2.02,1.45,1.,0.83,0.65],
        "fortuner" => [3.6,2.09,1.49,1.12,0.87,0.69],
        "landcruiser" => [3.84,2.25,1.49,1.,0.83,0.68],
        "sierra" => [4.03,2.36,1.53,1.15,0.85,0.67],
        "supra"|"supra-2020"|"supra_2020"|"gr-supra"|"gr_supra"|"toyota-supra"|"toyota_supra"
        |"a90"|"toyota-a90"|"toyota_a90" => [3.91,2.51,1.78,1.32,1.,0.8],
        _ => r.model.gear_ratios,
    };
    r.model.final_drive = r.model.effective_final_drive(c.wheel_radius, c.max_speed);
    Some(c)
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct StagingTestVehicle {
    id: String,
    fleet_group: Option<String>,
    mass: f32,
    max_speed: f32,
    dimensions: [f32; 3],
    origin_y: f32,
    clearance: f32,
    front_axle: f32,
    rear_axle: f32,
    front_track: f32,
    rear_track: f32,
    wheel_radius: f32,
    #[serde(default)]
    model_scale: Option<f32>,
    #[serde(default)]
    wheels: Vec<physical_axles::Hub>,
}

static STAGING_TEST_VEHICLES: std::sync::LazyLock<Vec<StagingTestVehicle>> =
    std::sync::LazyLock::new(|| {
        let mut trials: Vec<StagingTestVehicle> = serde_json::from_str(include_str!("assets/staging-test-vehicles.json"))
            .expect("valid staging vehicle catalog");
        let normalized: Vec<StagingTestVehicle> = serde_json::from_str(include_str!("assets/normalized-road.json"))
            .expect("valid normalized road fleet");
        trials.extend(normalized);
        trials
    });

// This is the same source-to-world ratio as the client. Catalog physics
// dimensions are already world metres; only source-space hull stations
// and the model-local body lift need the registration factor.
pub(crate) fn supra_1998_model_scale() -> f32 {
    STAGING_TEST_VEHICLES.iter().find(|row| row.id == "stage-supra-1998")
        .and_then(|row| row.model_scale).expect("registered 1998 Supra scale")
}

const F450_PLATINUM: &str = "review-f450-platinum";
const RAM_TRX: &str = "review-cars3-2021-ram-1500-trx";
const COLORADO_Z71: &str = "review-colorado-z71";
const SILVERADO_CENTENNIAL: &str = "review-silverado-centennial";
const RAPTOR_CREW: &str = "review-f150-raptor-crew";
pub(crate) const LIGHTBODY_85: &str = "review-lightbody-85";
pub(crate) const VALLEY_32: &str = "review-valley-32";
pub(crate) const VITO: &str = "review-vito-ambulance";
pub(crate) const SHVAN: &str = "review-shvan-92";
pub(crate) const S730: &str = "review-s730-2016";
pub(crate) const TACTICAL_44: &str = "review-tactical-44";

// Workshop utility vehicles use regional garage departure and the Palm route. Keep
// them out of STAGING_TEST_VEHICLES, which also authorizes editor and marina.
static WORKSHOP_TRUCKS: std::sync::LazyLock<Vec<StagingTestVehicle>> =
    std::sync::LazyLock::new(|| {
        serde_json::from_str(include_str!("assets/workshop-trucks.json"))
            .expect("valid workshop truck profiles")
    });

pub(crate) fn workshop_truck_config(id: &str) -> Option<VehicleConfig> {
    WORKSHOP_TRUCKS.iter()
        .find(|row| row.id == id && row.fleet_group.as_deref() == Some("utility"))
        .and_then(staging_road_config)
}

#[cfg(test)]
pub(crate) fn workshop_truck_ids() -> impl Iterator<Item = &'static str> {
    WORKSHOP_TRUCKS.iter().map(|row| row.id.as_str())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct StagingCraft {
    id: String,
    motion: MotionClass,
    #[serde(default)]
    propulsion: crate::vehicle_state::BoatPropulsion,
    #[serde(default)]
    seats: Vec<[f32; 3]>,
    /// Bare hull bounds in the authored asset. Packed deck equipment can extend beyond it.
    hull_x: Option<[f32; 2]>,
    mass: f32,
    max_speed: f32,
    dimensions: [f32; 3],
    draft: f32,
    fuel_tank_liters: Option<f32>,
    idle_liters_per_hour: Option<f32>,
}

static STAGING_CRAFT: std::sync::LazyLock<Vec<StagingCraft>> = std::sync::LazyLock::new(||
    serde_json::from_str(include_str!("assets/staging-air-water-controls.json")).expect("valid staging craft catalog"));

static STAGING_DRONES: std::sync::LazyLock<Vec<StagingCraft>> = std::sync::LazyLock::new(||
    serde_json::from_str(include_str!("assets/staging-drone-controls.json")).expect("valid staging drone catalog"));

/// Published seats use keel-local metres. Physics places these hulls at the waterline.
pub(crate) fn staging_paddle_bow_offset(id: &str) -> Option<[f32; 3]> {
    let craft = STAGING_CRAFT.iter().find(|row| row.id == id
        && row.propulsion == crate::vehicle_state::BoatPropulsion::Paddle)?;
    let [x, y, z] = *craft.seats.get(1)?;
    Some([x, y - craft.draft, z])
}

pub(crate) fn is_staging_drone(id: &str) -> bool {
    STAGING_DRONES.iter().any(|row| row.id == id)
}

fn staging_craft_config(id: &str) -> Option<VehicleConfig> {
    let craft = STAGING_CRAFT.iter().chain(STAGING_DRONES.iter()).find(|row| row.id == id)?;
    let [width, height, length] = craft.dimensions;
    let boat = craft.motion == MotionClass::Boat;
    let (center_x, half_beam) = craft.hull_x.map_or((0.0, width * 0.48), |[min, max]|
        ((min + max) * 0.5, (max - min) * 0.5));
    let half_height = if boat { (craft.draft + height * 0.14) * 0.5 } else { height * 0.22 };
    Some(VehicleConfig {
        motion: craft.motion,
        propulsion: craft.propulsion,
        waterline_offset: 0.0,
        // Keep the prototype's ballast below the center of buoyancy. The
        // lower center of mass gives narrow boats a righting arm in a swell.
        water_ballast_depth: craft.draft * 0.82,
        mass: craft.mass,
        engine_force: if craft.propulsion != crate::vehicle_state::BoatPropulsion::Motor { 0.0 } else { craft.mass * if boat { 1.3 } else { 8.0 } },
        brake_force: craft.mass * 6.0,
        max_speed: craft.max_speed,
        air_draft: height - craft.draft,
        chassis_half_extents: [half_beam, half_height, length * 0.48],
        chassis_com_offset: [center_x, if boat { half_height - craft.draft } else { 0.0 }, 0.0],
        linear_damping: if boat { 0.01 } else { 0.025 },
        angular_damping: if boat { 0.20 } else { 0.10 },
        resources: if craft.propulsion == crate::vehicle_state::BoatPropulsion::Motor {
            crate::powertrain::vessel_resources(craft.fuel_tank_liters.unwrap_or(1500.0), craft.idle_liters_per_hour.unwrap_or(90.0))
        } else {
            crate::powertrain::UNPOWERED_RESOURCES
        },
        ..HAWAII_RESCUE
    })
}

/// The regular vehicle lookup intentionally excludes these World Editor prototypes.
pub(crate) fn staging_test_config(id: &str) -> Option<VehicleConfig> {
    if let Some(craft) = staging_craft_config(id) { return Some(craft); }
    STAGING_TEST_VEHICLES.iter().find(|entry| entry.id == id)
        .filter(|entry| entry.id != "stage-silverado-ambulance" || ambulance_profile_matches(entry))
        .and_then(staging_road_config)
}

fn ambulance_profile_matches(entry: &StagingTestVehicle) -> bool {
    let close = |actual: f32, expected: f32, tolerance: f32| (actual - expected).abs() <= tolerance;
    entry.id == "stage-silverado-ambulance" && entry.fleet_group.as_deref() == Some("utility")
        && close(entry.mass, 4200., 0.1) && close(entry.max_speed, 38., 0.001)
        && close(entry.origin_y, 1.403, 0.002) && close(entry.clearance, 0.18, 0.002)
        && close(entry.front_axle, 2.738, 0.004) && close(entry.rear_axle, -1.693, 0.004)
        && close(entry.front_track, 1.883, 0.004) && close(entry.rear_track, 2.004, 0.004)
        && close(entry.wheel_radius, 0.470, 0.003)
        && entry.dimensions.into_iter().zip([3.0433,2.8058,7.5616])
            .all(|(actual, expected)| close(actual, expected, 0.01))
}

fn ambulance_road_config() -> VehicleConfig {
    // Rounded fit-derived wheel dimensions; all load/handling values are
    // gameplay estimates, not certified manufacturer specifications.
    let mut c = VehicleConfig {
        mass: 4200.,
        engine_force: 13020.,
        brake_force: 35280.,
        max_speed: 38.,
        front_wheel_drive: false,
        differential: Differential::LimitedSlip { preload_nm: 100., power_lock: 0.42 },
        pickup: Some(crate::vehicle_state::Pickup { empty_front: 0.47, helper_rate: 0.75,
            independent_rear: false, baja_skid_plate: false, landing_damper: false, droop_limit: None, droop_offset: 0., work: None }),
        all_terrain_tires: false,
        front_axle_z: 2.738,
        rear_axle_z: -1.693,
        front_track_width: 1.883,
        rear_track_width: 2.004,
        wheel_radius: 0.470,
        wheel_y: 0.470 + 0.080 + 0.280 - 0.125 - 1.403,
        chassis_half_extents: [1.22, 1.313, 3.72],
        chassis_com_offset: [0., 0.09, 0.],
        center_of_mass_height: 0.90,
        suspension_rest_length: 0.080,
        suspension_max_length: 0.280,
        suspension_sag: 0.125,
        suspension_damping_ratio: 1.0,
        max_steer_angle: 0.50,
        ackermann: 0.90,
        arb_front: 35000.,
        arb_rear: 22000.,
        suspension_fit: None,
        hydraulic_preset: None,
        road_hull: None,
        abs_enabled: true,
        tcs_enabled: true,
        ..SIERRA
    };
    c.resources.nos_seconds = 0.;
    c.resources.utility = false;
    c.resources.model.gear_ratios = [4.03, 2.36, 1.53, 1.15, 0.85, 0.67];
    c.resources.model.final_drive = c.resources.model.effective_final_drive(c.wheel_radius, c.max_speed);
    c
}

#[cfg(test)]
#[path = "ambulance_factory_test.rs"]
mod ambulance_factory_test;

// Keep long struts within the existing softest-spring, full-lift sweep.
// The three short rigs need a strap at their measured factory droop.
fn fit_trail_struts(c: &mut VehicleConfig, strapped: bool) {
    if let Some(pickup) = &mut c.pickup {
        pickup.droop_limit = Some(if strapped { c.suspension_sag } else { c.suspension_sag / 0.8 + 0.020 });
    }
}

// Six-speed game calibration for the short pickup. The work profile owns
// axle weights, load response, bump travel, damping and roll stiffness.
fn fit_lightbody(c: &mut VehicleConfig) {
    c.engine_force = c.mass * 3.5;
    c.all_terrain_tires = true;
    c.differential = FORTUNER.differential;
    c.max_steer_angle = 0.55;
    c.suspension_rest_length = 0.117;
    // The 105 mm curb droop leaves 20 mm for a raised perch or softer
    // spring. Apply the strap after fit() replaces the pickup settings.
    let axle = c.pickup.as_mut().expect("compact pickup suspension");
    axle.droop_limit = Some(0.125);
    c.resources.model.redline_rpm = 5200.;
    c.resources.model.max_rpm = 5700.;
    c.resources.shift_seconds = 0.31;
    c.resources.model.gear_ratios = [3.60, 2.09, 1.49, 1.12, 0.87, 0.69];
}

// Gameplay calibration for the service SUV. Use the automatic transfer case
// and independent rear suspension regardless of the cosmetic equipment fitted.
fn fit_valley_32(c: &mut VehicleConfig) {
    // The front guard extends the shared shell from -2.373407 to +2.518 m.
    // Keep the fitted hub stations fixed when the cosmetic guard is hidden.
    c.chassis_com_offset[2] = 0.0722965;
    c.engine_force = c.mass * 4.25;
    c.all_terrain_tires = true;
    c.differential = FORTUNER.differential;
    // Leave room for the inside tire at full Ackermann lock.
    c.max_steer_angle = 0.46;
    c.suspension_rest_length = 0.135;
    let axle = c.pickup.as_mut().expect("service SUV suspension");
    axle.independent_rear = true;
    axle.droop_limit = Some(0.116);
    c.resources.model.redline_rpm = 5900.;
    c.resources.model.max_rpm = 6400.;
    c.resources.shift_seconds = 0.26;
    c.resources.model.gear_ratios = [4.17, 2.34, 1.52, 1.14, 0.87, 0.69];
}

// One six-speed diesel calibration for the bare transport and all cosmetic
// kits. Keep the linked rear and payload split from the work profile.
fn fit_tactical_44(c: &mut VehicleConfig) {
    c.engine_force = c.mass * 3.25;
    c.brake_force = c.mass * 8.0;
    c.all_terrain_tires = true;
    c.differential = SIERRA.differential;
    c.max_steer_angle = 0.46;
    c.suspension_rest_length = 0.150;
    c.pickup.as_mut().expect("transport suspension").droop_limit = Some(0.125);
    c.resources.shift_seconds = 0.35;
    let engine = &mut c.resources.model;
    engine.idle_rpm = 700.;
    engine.redline_rpm = 3500.;
    engine.max_rpm = 3900.;
    engine.gear_ratios = [3.98, 2.32, 1.52, 1.15, 0.85, 0.67];
    engine.fuel_capacity_liters = 140.;
    engine.fuel_density_grams_per_liter = 835.;
    engine.bsfc_grams_per_kwh = 240.;
}

// Bobtail game tune. One driven hub per rear dual, a short road suspension
// and a six-ratio approximation of the low-speed diesel. Trailer controls
// stay unavailable until a separate articulated rig is ready.
fn fit_s730(c: &mut VehicleConfig) {
    c.engine_force = c.mass * 3.2;
    c.brake_force = c.mass * 8.;
    c.differential = Differential::LimitedSlip { preload_nm: 180., power_lock: 0.40 };
    c.max_steer_angle = 0.46;
    c.suspension_rest_length = 0.16;
    // Let the tire follow a receding road while the upper stop stays fixed.
    c.pickup.as_mut().expect("road tractor suspension").droop_limit = Some(0.095);
    c.resources.shift_seconds = 0.42;
    let engine = &mut c.resources.model;
    engine.idle_rpm = 550.;
    engine.redline_rpm = 2100.;
    engine.max_rpm = 2350.;
    engine.gear_ratios = [5.20, 3.24, 2.17, 1.54, 1.11, 0.82];
    engine.fuel_capacity_liters = 600.;
    engine.fuel_density_grams_per_liter = 835.;
    engine.bsfc_grams_per_kwh = 215.;
}

// The two patient vans use road tires and their own work profiles. The
// inside wheel gains angle from Ackermann, so the rack stops before the
// tested 30° (Vito) and 25° (Shvan) inner steering limits.
fn fit_ambulance_van(id: &str, c: &mut VehicleConfig) {
    let vito = id == VITO;
    c.engine_force = c.mass * if vito { 3.75 } else { 3.35 };
    c.brake_force = c.mass * if vito { 8.6 } else { 8.3 };
    c.differential = Differential::LimitedSlip { preload_nm: 85., power_lock: 0.32 };
    c.max_steer_angle = if vito { 0.46 } else { 0.390 };
    c.suspension_rest_length = if vito { 0.135 } else { 0.15 };
    let axle = c.pickup.as_mut().expect("ambulance van suspension");
    axle.independent_rear = vito;
    axle.droop_limit = Some(0.095);
    c.resources.shift_seconds = if vito { 0.27 } else { 0.35 };
    let engine = &mut c.resources.model;
    if vito {
        engine.idle_rpm = 760.;
        engine.redline_rpm = 4300.;
        engine.max_rpm = 4700.;
        engine.gear_ratios = [4.12, 2.37, 1.56, 1.16, 0.91, 0.72];
        engine.fuel_capacity_liters = 75.;
        engine.fuel_density_grams_per_liter = 835.;
        engine.bsfc_grams_per_kwh = 245.;
    } else {
        engine.redline_rpm = 4800.;
        engine.max_rpm = 5300.;
        engine.gear_ratios = [3.24, 2.07, 1.54, 1.16, 0.92, 0.74];
        engine.fuel_capacity_liters = 100.;
    }
}

fn staging_road_config(entry: &StagingTestVehicle) -> Option<VehicleConfig> {
    // Dormant until a licensed release adds the exact Utility profile.
    // Never substitute the generic truck tune for this tall chassis.
    if entry.id == "stage-silverado-ambulance" { return Some(ambulance_road_config()); }
    let id = entry.id.as_str();
    let [width, height, length] = entry.dimensions;
    // Model pivots can sit high in the cab. Use handling heights measured
    // from the ground and assign trail tires by fitment, independent of mass.
    let trail_height = match id {
        "review-sierra-2500-hd-double-cab" => Some(0.80),
        "review-tacoma-baja" => Some(0.75),
        "review-tacoma-trd-pro-2024" | "review-tacoma-single-cab" | COLORADO_Z71 => Some(0.68),
        "review-tacoma-baja-sprint" | "review-cars3-ford-f-150-raptor" | RAPTOR_CREW => Some(0.70),
        "review-strand-rescue-08" => Some(0.72),
        SILVERADO_CENTENNIAL => Some(0.735),
        F450_PLATINUM => Some(0.75),
        RAM_TRX => Some(0.71),
        "review-fortuner-sigma4" => Some(FORTUNER.center_of_mass_height),
        "review-land-cruiser-lc300-vxr" => Some(LAND_CRUISER.center_of_mass_height),
        "review-wrangler-adventure-rubicon" | "review-wrangler-rubicon-4xe-2024"
        | "review-wrangler-unlimited-rubicon-2013" | "review-wrangler-sport-s-1941-2025" => Some(0.69),
        _ => None,
    };
    // Select the suspension family explicitly. Curb mass scales the spring
    // and damper rates at registration but must never select a different
    // rear axle, helper spring or stroke. Unknown models have no road fit.
    let light = match id {
        "stage-nissan-gt-r-black-edition" | "stage-supra-1998"
        | "review-corvette-grand-sport-1962" | "review-corvette-stingray-c8-2019"
        | "review-corvette-stingray-harlows" | "review-trueno-ae86-project-d"
        | "review-trueno-ae86-1985" | "review-trueno-ae86-pandem-v1"
        | "review-supra-jza80-versus" | "review-supra-jza80-bomex" | "review-supra-jza80-varis"
        | "review-gr-supra-lb-silhouette" | "review-gr-supra-a91-cf"
        | "review-bmw-m3-e46-gtr-2005" | "review-bmw-m3-e46-m2-motoring"
        | "review-camry-stock-car-nascar-2015" | "review-camry-xv70-hybrid"
        | "review-gr86-zn8-pandem-v1" | "review-gr86-zn8-xeno-rz" | "review-gr86-zn8-xeno-wide"
        | "review-kawasaki-ninja-cyberpunk" | "review-kawasaki-ninja-zx-6r"
        | "review-wrx-sti-spec-c" | "review-wrx-sti-sti" | "review-civic-ek9-spoon"
        | "review-miata-mx5-mx5" | "review-miata-mx5-base"
        | "review-model-3-realistic-graphics" | "review-model-3-standard-source"
        // Lightweight trail rig retains long travel without a pickup helper.
        | "review-wrangler-sport-s-1941-2025" => true,
        "stage-semi-truck-white-trailer" | "stage-forklift" | "stage-zbl-excavator"
        | "stage-tatra-815" | "review-granvia-hybrid" | "review-sprinter-2006" => false,
        _ if trail_height.is_some() || work_suspension::has_profile(id) => false,
        _ => return None,
    };
    let mut config = if light { GT86 } else { SIERRA };
    // A borrowed donor chassis is not proof that the new body has a mount.
    config.resources.nos_seconds = 0.0;
    config.mass = entry.mass;
    config.max_speed = entry.max_speed;
    config.engine_force = entry.mass * if light { 5.5 } else { 3.1 };
    config.brake_force = entry.mass * 8.4;
    config.front_axle_z = entry.front_axle;
    config.rear_axle_z = entry.rear_axle;
    config.front_track_width = entry.front_track;
    config.rear_track_width = entry.rear_track;
    config.wheel_radius = entry.wheel_radius;
    if id == "review-tacoma-baja" {
        // Keep the normalized donor as the fallback asset. The playable
        // No. 27 uses its centered wheelbase and measured hub spacing.
        config.front_track_width = 1.980;
        config.rear_track_width = 1.980;
        config.front_axle_z = 1.63444;
        config.rear_axle_z = -1.63444;
        config.wheel_radius = 0.470;
        if let Some(pickup) = &mut config.pickup {
            pickup.independent_rear = true;
            pickup.baja_skid_plate = true;
            pickup.landing_damper = true;
        }
    }
    config.chassis_half_extents = [width * 0.46, (height - entry.clearance) * 0.50, length * 0.49];
    config.chassis_com_offset = [0.0; 3];
    if id == "stage-supra-1998" {
        config.road_hull = Some(RoadHull::Supra1998);
        // Match the source-local 50 mm body lift in factoryWheelFit.ts.
        // The imported shell and wheel plane scale together.
        config.chassis_com_offset[1] = 0.050 * supra_1998_model_scale();
        // The registered undertray's 165 sampled heights span 186–264 mm.
        // Keep the continuous collision floor at 195 mm (at most 9 mm
        // overlap above the lowest undertray detail), not the old box floor.
        config.chassis_half_extents[1] = entry.origin_y + config.chassis_com_offset[1] - entry.clearance;
        config.suspension_fit = Some(crate::vehicle_tuning::SuspensionFit {
            air_out_mm: 20, hydraulics: Some(crate::hydraulics::Travel::Compact),
        });
    }
    if id == crate::physics::construction::FORKLIFT {
        // The tines must slide beneath a pallet. Only the chassis is solid.
        config.chassis_half_extents[2] = 1.42;
        config.chassis_com_offset[2] = -0.51;
    }
    config.all_terrain_tires = trail_height.is_some() || id == "stage-tatra-815";
    if let Some(height) = trail_height {
        config.center_of_mass_height = height;
        config.differential = SIERRA.differential;
        // Default to 155 mm above the loaded hub and 125 mm of droop.
        // Keep the loaded hub 235 mm below the mount for both travel limits.
        config.suspension_rest_length = 0.080;
        config.suspension_max_length = 0.280;
        config.suspension_sag = 0.125;
        config.suspension_damping_ratio = 0.90;
        // The two Chevrolet wheel sweeps cover ±125 mm. Both TRX meshes
        // clear 125 mm, but the distance tire clips the liner at 145 mm.
        let strapped = matches!(id, RAM_TRX | COLORADO_Z71 | SILVERADO_CENTENNIAL);
        if strapped {
            config.suspension_rest_length = 0.110;
            config.suspension_max_length = 0.250;
        }
        if id == "review-tacoma-baja" || WORKSHOP_TRUCKS.iter().any(|row| row.id == id) {
            fit_trail_struts(&mut config, strapped);
        }
        // Keep the measured shell centers independent of the hub locations.
        // Engine forces and anti-roll rates are gameplay targets.
        match id {
            F450_PLATINUM => {
                // Each rear pair shares a hub on the heavier four-contact rig.
                config.arb_front *= entry.mass / SIERRA.mass;
                config.arb_rear *= entry.mass / SIERRA.mass;
            }
            RAM_TRX => {
                config.chassis_com_offset[2] = -0.1228;
                config.engine_force = entry.mass * 4.7;
            }
            SILVERADO_CENTENNIAL => config.chassis_com_offset[2] = -0.06135,
            RAPTOR_CREW => {
                config.chassis_com_offset[2] = -0.00158;
                config.engine_force = entry.mass * 4.2;
            }
            _ => {}
        }
    } else {
        config.center_of_mass_height = entry.origin_y * if light { 0.8 } else { 0.85 };
    }
    config.max_steer_angle = if length > 8.0 { 0.43 } else { 0.56 };
    work_suspension::fit(id, &mut config);
    match id {
        LIGHTBODY_85 => fit_lightbody(&mut config),
        VALLEY_32 => fit_valley_32(&mut config),
        TACTICAL_44 => fit_tactical_44(&mut config),
        S730 => fit_s730(&mut config),
        VITO | SHVAN => fit_ambulance_van(id, &mut config),
        _ => {}
    }
    physical_axles::fit(id, &mut config);
    commercial::apply(id, &mut config);
    config.wheel_y = config.wheel_radius + config.suspension_rest_length
        + config.suspension_max_length - config.suspension_sag - entry.origin_y;
    // The two motorcycle meshes use a narrow paired contact patch per axle
    // for stability on the four-contact practice chassis.
    if entry.id.starts_with("review-kawasaki-") {
        config.center_of_mass_height = 0.22;
    }
    config.ackermann = 0.8;
    config.resources.utility = false;
    config.resources.model.final_drive = config.resources.model.effective_final_drive(config.wheel_radius, config.max_speed);
    Some(config)
}

/// The saved marina accepts ground vehicles marked for the fleet and configured air or water craft.
pub(crate) fn staging_fleet_config(id: &str) -> Option<VehicleConfig> {
    if STAGING_TEST_VEHICLES.iter().any(|row| row.id == id && matches!(row.fleet_group.as_deref(), Some("truck" | "utility" | "car"))) {
        staging_test_config(id)
    } else {
        staging_craft_config(id)
    }
}

#[cfg(test)]
pub(crate) fn road_test_fleet() -> impl Iterator<Item = &'static str> {
    let trials = STAGING_TEST_VEHICLES
        .iter()
        .filter(|row| row.fleet_group.is_some())
        .map(|row| row.id.as_str());
    crate::hub::WALKING_VEHICLES
        .into_iter()
        .chain(["gt86", "frs"])
        .chain(trials)
}

pub(crate) fn staging_tests_enabled() -> bool {
    matches!(std::env::var("AVENLAB_ENV").as_deref(), Ok("staging" | "test"))
}

// =============================================================================
// VEHICLE REGISTRATION
// =============================================================================

impl PhysicsWorld {
    pub fn register_vehicle(
        &mut self,
        body: RigidBodyHandle,
        config: VehicleConfig,
    ) {
        if config.wheels == 0 {
            self.wheels.insert(body, Vec::new());
            return;
        }
        let (stiffness, damping) = suspension_from_sag(
            config.mass,
            4, // quarter-car reference, then divide each group across its mounts
            config.spring_compression(config.suspension_sag),
            config.suspension_damping_ratio,
        );

        // WheelId denotes one of the four drivetrain outputs. A physical
        // spring is identified by its stable mount index, including ray misses.
        let wheels = config.support_mounts().enumerate().map(|(i, (x, z))| {
            let id = match i {
                0 => WheelId::FL,
                1 => WheelId::FR,
                _ if i % 2 == 0 => WheelId::RL,
                _ => WheelId::RR,
            };
            let steer = id.is_front() && !config.tracked;
            let drive = !config.trailer_mount(i)
                && (config.tracked || id.is_front() == config.front_wheel_drive);
            let share = config.support_share(i) * config.pickup.map_or(1., |p| {
                if id.is_front() { 2. * p.empty_front } else { 2. * (1. - p.empty_front) }
            });
            Wheel::new(WheelConfig {
                id,
                offset: point![x, config.wheel_y, z],
                rest_length: config.suspension_rest_length,
                max_length: config.suspension_max_length,
                radius: config.wheel_radius,
                stiffness: stiffness * share,
                damping: damping * share,
                drive,
                steer,
            })
        }).collect();
        self.wheels.insert(body, wheels);
    }
}

// =============================================================================
// VEHICLE CONFIGURATIONS
// -----------------------------------------------------------------------------
// Within each config, fields are organized by function:
//   1. Performance and identity
//   2. Physical dimensions
//   3. Steering and wheel layout
//   4. Suspension
//   5. Handling and damping
//   6. Anti-roll bars
//   7. Driver assists
//
// Derived configs list only their defining overrides and inherit the rest.
// center_of_mass_height controls roll without changing ride height or collider
// geometry. wheel_y, radius, travel and sag still determine body ride height;
// keep the GLB's static import registration separate from handling tuning.
// =============================================================================

// -----------------------------------------------------------------------------
// BASELINE / CLASSIC RWD SPORTS CAR
// -----------------------------------------------------------------------------

pub const AE86: VehicleConfig = VehicleConfig {
    suspension_fit: None,
    hydraulic_preset: None,
    tire_setup: crate::vehicle_tuning::TireSetup::STOCK,
    road_hull: None,
    motorcycle: false,
    axles: None,
    motion: MotionClass::Ground,
    propulsion: crate::vehicle_state::BoatPropulsion::Motor,
    waterline_offset: 0.0,
    water_ballast_depth: 0.0,
    differential: Differential::Open,
    all_terrain_tires: false,
    hull_hp: 500.0,
    front_wheel_drive: false,
    tracked: false,
    resources: ROAD_RESOURCES,
    // Performance and identity
    mass: 950.0,
    engine_force: 7_800.0,
    brake_force: 6_500.0,
    max_speed: 50.0,

    // Physical dimensions
    air_draft: 0.0,
    chassis_half_extents: [0.86, 0.35, 2.10],
    chassis_com_offset: [0.0, 0.0, 0.0],
    center_of_mass_height: 0.50,
    // Axle centers in chassis-local Z. Their difference is the wheelbase.
    front_axle_z: 1.27,
    rear_axle_z: -1.11,
    front_track_width: 1.35,
    rear_track_width: 1.35,
    wheel_radius: 0.31,
    wheel_y: -0.31,

    // Steering and wheel layout
    wheels: 4,
    max_steer_angle: 0.60,
    ackermann: 0.80,

    // Suspension
    pickup: None,
    damper_scale: [1.; 2],
    suspension_rest_length: 0.18,
    suspension_max_length: 0.12,
    suspension_sag: 0.065,
    suspension_damping_ratio: 1.05,

    // Handling and damping
    linear_damping: 0.006,
    angular_damping: 0.60,
    mu_base: 0.85,
    load_sensitivity: 0.15,

    // Anti-roll bars
    arb_front: 14_000.0,
    arb_rear: 10_000.0,

    // Driver assists
    abs_enabled: true,
    abs_nx_limit: 0.90,
    tcs_enabled: true,
    tcs_nx_limit: 0.85,
};

// -----------------------------------------------------------------------------
// TOYOTA 86 / SUBARU BRZ PLATFORM
// -----------------------------------------------------------------------------

pub const GT86: VehicleConfig = VehicleConfig {
    tracked: false,
    // Performance and identity
    mass: 1_270.0,
    engine_force: 9_600.0,
    brake_force: 7_500.0,
    max_speed: 55.0,

    // Physical dimensions
    chassis_half_extents: [1.00, 0.35, 2.10],
    center_of_mass_height: 0.46,
    front_axle_z: 1.365,
    rear_axle_z: -1.205,
    front_track_width: 1.52,
    rear_track_width: 1.52,
    wheel_radius: 0.34,

    ..AE86
};

pub const BRZ: VehicleConfig = VehicleConfig {
    differential: Differential::LimitedSlip { preload_nm: 28., power_lock: 0.18 },
    tracked: false,
    // Performance and identity
    mass: 1_280.0,
    engine_force: 10_200.0,
    brake_force: 7_600.0,
    max_speed: 62.0, // approximately 139 mph

    // Physical dimensions: approximately 1.78 m x 0.70 m x 4.24 m.
    chassis_half_extents: [0.89, 0.35, 2.12],
    // Keep the stock contact patches and handling. The full-detail renderer
    // seats the visible hubs inside the model's wheel openings.
    front_axle_z: 1.38,
    rear_axle_z: -1.22,
    front_track_width: 1.68,
    rear_track_width: 1.78,
    wheel_radius: 0.33,
    wheel_y: -0.33,

    ..GT86
};

// -----------------------------------------------------------------------------
// HIGH-POWER ROAD CAR
// -----------------------------------------------------------------------------

// CX-30 asset measurements are in metres. The collider follows the bodywork
// and roof, excluding accessories and mirrors. Handling values are alpha tuning.
pub const CX30: VehicleConfig = VehicleConfig {
    differential: Differential::Open,
    mass: 1510.0, engine_force: 10_080.0, brake_force: 8600.0, max_speed: 48.0,
    chassis_half_extents: [0.935,0.695,2.165], chassis_com_offset: [0.0,0.0,0.0],
    front_axle_z: 1.2449, rear_axle_z: -1.3740, front_track_width: 1.6249, rear_track_width: 1.6249,
    wheel_radius: 0.3406, wheel_y: -0.2694, center_of_mass_height: 0.58,
    ..BRZ
};

// Hub positions and radius are measured from the exported Mini. The suspension
// mount includes the inherited spring travel so the nominal pose matches the GLB.
pub const MINI: VehicleConfig = VehicleConfig {
    front_wheel_drive: true, mass: 1180.0, engine_force: 9_360.0,
    brake_force: 7500.0, max_speed: 53.0, chassis_half_extents: [0.865, 0.62, 1.938],
    front_axle_z: 1.1682, rear_axle_z: -1.3197, front_track_width: 1.4776,
    rear_track_width: 1.4776, wheel_radius: 0.3079, wheel_y: -0.2264,
    center_of_mass_height: 0.47, ..AE86
};

// Measured hub positions in chassis space. The front axle uses the midpoint
// of the Fortuner source's slightly asymmetric left/right tire centers.
// Trail springs compress farther at rest. Increase travel by the same
// amount to preserve the nominal hub pose. Lift only the collision box,
// independently of the handling center of mass.
pub const FORTUNER: VehicleConfig = VehicleConfig {
    differential: Differential::AllWheel { preload_nm: 65., power_lock: 0.32, center_lock: 0.4 },
    suspension_max_length: 0.165, suspension_sag: 0.110, suspension_damping_ratio: 0.90,
    chassis_com_offset: [0., 0.065, 0.],
    all_terrain_tires: true,
    mass: 2100.0, engine_force: 12_960.0, brake_force: 11300.0, max_speed: 45.0,
    chassis_half_extents: [0.93,0.80,2.398], center_of_mass_height: 0.64,
    front_axle_z: 1.4003, rear_axle_z: -1.3497, front_track_width: 1.5434,
    rear_track_width: 1.5427, wheel_radius: 0.3725, wheel_y: -0.3707, ..CX30
};

pub const LAND_CRUISER: VehicleConfig = VehicleConfig {
    differential: Differential::AllWheel { preload_nm: 90., power_lock: 0.4, center_lock: 0.5 },
    suspension_max_length: 0.165, suspension_sag: 0.110, suspension_damping_ratio: 0.90,
    chassis_com_offset: [0., 0.11, 0.],
    all_terrain_tires: true,
    mass: 2450.0, engine_force: 14_280.0, brake_force: 12800.0, max_speed: 43.0,
    chassis_half_extents: [0.966,0.82,2.464], center_of_mass_height: 0.67,
    front_axle_z: 1.5258, rear_axle_z: -1.3272, front_track_width: 1.6860,
    rear_track_width: 1.6860, wheel_radius: 0.4134, wheel_y: -0.3215, ..CX30
};

// The AT4X is a wheeled Tank. Its independent hull capacity does not enable
// tracked pivot steering, the Vanguard cannon, scope or directional barrier.
pub const SIERRA: VehicleConfig = VehicleConfig {
    differential: Differential::AllWheel { preload_nm: 100., power_lock: 0.42, center_lock: 0.5 },
    // Gameplay targets for the empty bed. Preserve the nominal mount height
    // while giving the chassis another 40 mm of travel over sharp crests.
    pickup: Some(crate::vehicle_state::Pickup { empty_front: 0.54, helper_rate: 0.65,
        independent_rear: false, baja_skid_plate: false, landing_damper: false, droop_limit: None, droop_offset: 0., work: None }),
    suspension_rest_length: 0.140, suspension_max_length: 0.205,
    suspension_sag: 0.110, suspension_damping_ratio: 0.90,
    max_steer_angle: 0.66, ackermann: 0.92,
    arb_front: 23_000., arb_rear: 13_000.,
    chassis_com_offset: [0., 0.105, 0.],
    all_terrain_tires: true,
    hull_hp: 900.0, mass: 2650.0, engine_force: 15_720.0, brake_force: 14100.0,
    max_speed: 45.0, chassis_half_extents: [1.045,0.92,2.934], center_of_mass_height: 0.68,
    front_axle_z: 2.0058, rear_axle_z: -1.7030, front_track_width: 1.7235,
    rear_track_width: 1.7235, wheel_radius: 0.4305, wheel_y: -0.4278, ..CX30
};

pub const CAMARO: VehicleConfig = VehicleConfig {
    differential: Differential::LimitedSlip { preload_nm: 40., power_lock: 0.22 },
    tracked: false,
    resources: MUSCLE_RESOURCES,
    // Performance and identity
    mass: 1_650.0,
    engine_force: 13_200.0,
    brake_force: 9_000.0,
    max_speed: 65.0,

    // Physical dimensions
    chassis_half_extents: [1.05, 0.40, 2.35],
    center_of_mass_height: 0.53,
    front_axle_z: 1.485,
    rear_axle_z: -1.325,
    front_track_width: 1.60,
    rear_track_width: 1.60,
    wheel_radius: 0.36,

    // Extra travel and static sag preserve ride height while letting the
    // driven rear axle load up under acceleration.
    suspension_max_length: 0.165,
    suspension_sag: 0.110,
    suspension_damping_ratio: 0.86,

    // Heavier anti-roll tuning
    arb_front: 18_000.0,
    arb_rear: 14_000.0,

    ..GT86
};

// -----------------------------------------------------------------------------
// MODERN RWD SPORTS CAR
// -----------------------------------------------------------------------------

pub const SUPRA: VehicleConfig = VehicleConfig {
    suspension_fit: None,
    hydraulic_preset: None,
    tire_setup: crate::vehicle_tuning::TireSetup::STOCK,
    road_hull: None,
    motorcycle: false,
    axles: None,
    motion: MotionClass::Ground,
    propulsion: crate::vehicle_state::BoatPropulsion::Motor,
    waterline_offset: 0.0,
    water_ballast_depth: 0.0,
    differential: Differential::LimitedSlip { preload_nm: 34., power_lock: 0.20 },
    all_terrain_tires: false,
    hull_hp: 500.0,
    front_wheel_drive: false,
    tracked: false,
    resources: SUPRA_RESOURCES,
    // Performance and identity
    mass: 1_540.0,
    engine_force: 12_600.0,
    brake_force: 8_800.0,
    max_speed: 69.0, // approximately 155 mph

    // The original lower-body box still defines the floor and mass properties.
    // The wide-body GLB measures about 2.03 m x 1.29 m x 4.51 m overall.
    air_draft: 0.0,
    chassis_half_extents: [1.00, 0.36, 2.20],
    chassis_com_offset: [0.0, -0.08, 0.0],
    center_of_mass_height: 0.46,

    // These axle centers and tracks come directly from supra_2020.glb so the
    // backend wheels, debug wheels and visual wheel assemblies line up.
    front_axle_z: 1.239,
    rear_axle_z: -1.227,
    front_track_width: 1.698,
    rear_track_width: 1.778,
    wheel_radius: 0.325,
    wheel_y: -0.325,

    // Steering and wheel layout
    wheels: 4,
    max_steer_angle: 0.55,
    ackermann: 0.85,

    // Suspension
    pickup: None,
    damper_scale: [1.; 2],
    suspension_rest_length: 0.20,
    suspension_max_length: 0.14,
    suspension_sag: 0.070,
    suspension_damping_ratio: 1.08,

    // Handling and damping
    linear_damping: 0.006,
    angular_damping: 0.62,
    mu_base: 0.95,
    load_sensitivity: 0.14,

    // Anti-roll bars
    arb_front: 17_000.0,
    arb_rear: 13_000.0,

    // Driver assists
    abs_enabled: true,
    abs_nx_limit: 0.92,
    tcs_enabled: true,
    tcs_nx_limit: 0.88,
};

// -----------------------------------------------------------------------------
// HEAVY / TRACKED VEHICLE
// -----------------------------------------------------------------------------

pub const TANK: VehicleConfig = VehicleConfig {
    suspension_fit: None,
    hydraulic_preset: None,
    tire_setup: crate::vehicle_tuning::TireSetup::STOCK,
    road_hull: None,
    motorcycle: false,
    axles: None,
    motion: MotionClass::Ground,
    propulsion: crate::vehicle_state::BoatPropulsion::Motor,
    waterline_offset: 0.0,
    water_ballast_depth: 0.0,
    differential: Differential::Independent,
    all_terrain_tires: false,
    hull_hp: 1200.0,
    front_wheel_drive: false,
    tracked: true,
    resources: TANK_RESOURCES,
    // Performance and identity
    mass: 40_000.0,
    engine_force: 200_000.0,
    brake_force: 240_000.0,
    max_speed: 30.0,

    // Physical dimensions
    air_draft: 0.0,
    chassis_half_extents: [1.38, 0.60, 2.80],
    chassis_com_offset: [-0.005, -0.03, -0.04],
    center_of_mass_height: 0.85, // Preserve the tracked vehicle's existing mass height.
    front_axle_z: 1.694,
    rear_axle_z: -1.720,
    front_track_width: 2.216,
    rear_track_width: 2.216,
    wheel_radius: 0.416,
    wheel_y: -0.35,

    // Steering and wheel layout
    wheels: 4,
    max_steer_angle: 0.0,
    ackermann: 0.0,

    // Suspension
    pickup: None,
    damper_scale: [1.; 2],
    suspension_rest_length: 0.30,
    suspension_max_length: 0.50,
    suspension_sag: 0.10,
    suspension_damping_ratio: 1.10,

    // Handling and damping
    linear_damping: 0.003,
    angular_damping: 0.32,
    mu_base: 1.20,
    load_sensitivity: AE86.load_sensitivity,

    // Anti-roll bars
    arb_front: 30_000.0,
    arb_rear: 30_000.0,

    // Driver assists
    abs_enabled: AE86.abs_enabled,
    abs_nx_limit: AE86.abs_nx_limit,
    tcs_enabled: false,
    tcs_nx_limit: AE86.tcs_nx_limit,
};

/// First playable naval hull. Buoyancy/propulsion are solved on water tiles,
/// never by the road tire solver. Dimensions approximate a full-size cruiser.
pub const HAWAII_RESCUE: VehicleConfig = VehicleConfig {
    motion: MotionClass::Boat,
    waterline_offset: crate::naval::ORIGIN_ABOVE_WATER,
    air_draft: 26.0, // Conservative full-height art envelope used by World Builder.
    resources: crate::powertrain::vessel_resources(4_000.0, 150.0),
    tracked: false,
    hull_hp: 6500.0,
    mass: 7_000_000.0,
    engine_force: 5_400_000.0,
    brake_force: 3_600_000.0,
    max_speed: 16.0,
    linear_damping: 0.01,
    angular_damping: 0.09,
    chassis_half_extents: [12.0, 5.0, 77.0],
    chassis_com_offset: [0.0, 0.0, 0.0],
    center_of_mass_height: 0.7,
    wheels: 0,
    // Used as an equivalent drivetrain radius by the telemetry model only.
    wheel_radius: 1.0,
    max_steer_angle: 0.0,
    ..TANK
};

/// Art manifest dimensions: 188.08m long, 36.67m beam. A broad, heavy
/// displacement hull rides on the same naval solver as Hawaii, but its single
/// lower-hull Rapier collider does not approximate turrets or upper decks.
pub const LOUISIANA: VehicleConfig = VehicleConfig {
    air_draft: 40.1, // Conservative full-height art envelope used by World Builder.
    resources: crate::powertrain::vessel_resources(24_000.0, 900.0),
    hull_hp: 15_000.0,
    mass: 48_000_000.0,
    engine_force: 35_000_000.0,
    brake_force: 22_000_000.0,
    max_speed: 14.0,
    linear_damping: 0.01,
    angular_damping: 0.12,
    chassis_half_extents: [18.335, 5.5, 94.04],
    chassis_com_offset: [0.0, 0.0, 0.0],
    wheels: 0,
    wheel_radius: 1.0,
    max_steer_angle: 0.0,
    ..HAWAII_RESCUE
};

/// One immutable catalog per server build, sent on initial connection only.
/// Use the resolved setup so aliases and inherited settings stay consistent.
pub(crate) fn garage_specs() -> &'static serde_json::Value {
    static SPECS: std::sync::OnceLock<serde_json::Value> = std::sync::OnceLock::new();
    SPECS.get_or_init(|| {
        let mut specs = serde_json::Map::new();
        for id in crate::hub::WALKING_VEHICLES.into_iter().chain(["gt86", "frs", "stage-supra-1998"]) {
            let c = if id == "stage-supra-1998" {
                staging_fleet_config(id)
            } else {
                config_for_vehicle(id)
            }.expect("garage vehicle requires physics");
            let drive = if c.front_wheel_drive { "FWD" } else { "RWD" };
            let diff = match c.differential {
                Differential::AllWheel { .. } => "auto4",
                Differential::LimitedSlip { .. } => "lsd",
                _ => "open",
            };
            specs.insert(id.into(), serde_json::json!({
                "ratios": c.resources.gear_ratios, "finalDrive": c.resources.final_drive,
                "radius": c.wheel_radius, "shift": c.resources.shift_seconds,
                "stockWheelY": c.nominal_wheel_center_y(),
                "drive": drive, "diff": diff, "at": c.all_terrain_tires,
                "mu": c.mu_base, "damping": c.suspension_damping_ratio,
                "sag": (1000. * c.suspension_sag).round() as u16,
                "front": (100. * (c.mass_properties().local_com.z - c.rear_axle_z) / c.wheelbase()).round() as u8,
                "clearance": (1000. * (c.nominal_chassis_y(0.) + c.chassis_floor_y())).round() as u16,
            }));
        }
        serde_json::Value::Object(specs)
    })
}

#[test]
fn supra_1998_registration_scales_real_chassis_not_mass_or_identity() {
    let c = staging_fleet_config("stage-supra-1998").unwrap();
    let expected = [(c.wheel_radius, 0.3144125), (c.front_axle_z, 1.3670875),
        (c.rear_axle_z, -1.19483875), (c.front_track_width, 1.4925),
        (c.rear_track_width, 1.4925), (c.nominal_chassis_y(0.), 0.6375),
        (c.chassis_com_offset[1], 0.0625)];
    for (actual, target) in expected { assert!((actual - target).abs() < 1e-5); }
    assert_eq!(supra_1998_model_scale(), 1.25);
    assert_eq!(c.mass, 1510.);
    assert_eq!(c.max_speed, 46.);
    assert_eq!(c.resources.nos_seconds, 0.);
    assert!(config_for_vehicle("stage-supra-1998").is_none());
    let bounds = crate::road_hulls::shape(&c).compute_local_aabb();
    assert!((bounds.maxs.z - bounds.mins.z - 4.5).abs() < 1e-5);
}

#[test]
fn garage_matches_resolved_chassis_and_trail_clearance() {
    let specs = garage_specs();
    assert_eq!(specs["brz"], specs["frs"]);
    let trial = staging_fleet_config("stage-supra-1998").unwrap();
    assert_eq!(specs["stage-supra-1998"]["radius"], serde_json::json!(trial.wheel_radius));
    assert_eq!(specs["gt86"]["clearance"], 130);
    assert_eq!(specs["mini"]["drive"], "FWD");
    assert_eq!(specs["cx30"]["drive"], "RWD");
    assert_eq!(specs["brz"]["diff"], "lsd");
    for id in ["brz", "camaro"] {
        let c = config_for_vehicle(id).unwrap();
        let reference = specs[id]["stockWheelY"].as_f64().unwrap() as f32;
        assert!((c.nominal_chassis_y(0.) + reference - c.wheel_radius).abs() < 1e-5);
    }
    for id in ["sierra", "fortuner", "landcruiser"] {
        let c = config_for_vehicle(id).unwrap();
        assert_eq!(specs[id]["diff"], "auto4");
        assert!(specs[id]["clearance"].as_u64().unwrap() >= 240);
        assert!(c.suspension_sag > BRZ.suspension_sag);
        assert!((c.nominal_wheel_center_y() - (c.wheel_y - 0.235)).abs() < 1e-5);
        assert!((c.nominal_chassis_y(0.) + c.mass_properties().local_com.y - c.center_of_mass_height).abs() < 1e-5);
    }
}

#[test]
fn regional_work_fleet_workshop_trucks_only_use_the_palm_pickup_chassis() {
    assert!(!WORKSHOP_TRUCKS.is_empty());
    for row in WORKSHOP_TRUCKS.iter() {
        let id = row.id.as_str();
        assert!(config_for_vehicle(id).is_none(), "{id}");
        assert!(staging_test_config(id).is_none(), "{id}");
        assert!(staging_fleet_config(id).is_none(), "{id}");
        let c = crate::world::regional_mixed_room::palm_vehicle_config(id).unwrap();
        assert!(c.pickup.is_some() && c.suspension_fit.is_none(), "{id}");
        assert_eq!(c.all_terrain_tires, !matches!(id, S730 | VITO | SHVAN), "{id}");
        assert!(c.center_of_mass_height < 0.5 * c.front_track_width.min(c.rear_track_width), "{id}");
        let (sag, bump) = match id {
            LIGHTBODY_85 => (0.105, 0.118),
            VALLEY_32 => (0.096, 0.100),
            TACTICAL_44 => (0.105, 0.120),
            S730 => (0.095, 0.050),
            VITO => (0.095, 0.040),
            SHVAN => (0.095, 0.020),
            RAM_TRX | COLORADO_Z71 | SILVERADO_CENTENNIAL => (0.125, 0.125),
            _ => (0.125, 0.155),
        };
        assert!((c.suspension_max_length - c.suspension_sag - bump).abs() < 1e-5, "{id}");
        assert!((c.suspension_sag - sag).abs() < 1e-5, "{id}");
        assert!((c.nominal_chassis_y(0.) - row.origin_y).abs() < 1e-5, "{id}");
        assert!((c.nominal_wheel_center_y() + row.origin_y - row.wheel_radius).abs() < 1e-5, "{id}");
        let bounds = crate::road_hulls::shape(&c).compute_local_aabb();
        assert!((row.origin_y + bounds.mins.y - row.clearance).abs() < 1e-5, "{id}");
        assert!((row.origin_y + bounds.maxs.y - row.dimensions[1]).abs() < 1e-5, "{id}");
    }
}

#[test]
fn regional_work_fleet_pickups_keep_their_own_hubs() {
    for (id, front, rear, front_track, rear_track, radius, shell_center) in [
        (VITO, 1.832248, -1.625375, 1.626157, 1.626161, 0.350429, 0.),
        (SHVAN, 1.835791, -1.299444, 1.658041, 1.658041, 0.350, 0.),
        (S730, 1.495016, -2.195506, 2.07656, 1.817598, 0.526908, 0.),
        (TACTICAL_44, 2.237, -2.04775, 2.42, 2.4148, 0.48629, 0.),
        (VALLEY_32, 1.485131, -1.374941, 1.554979, 1.554979, 0.379230, 0.0722965),
        (LIGHTBODY_85, 1.583289, -1.31446, 1.572, 1.572, 0.34845, 0.),
        (F450_PLATINUM, 2.16764, -2.02236, 1.798, 1.9, 0.449, 0.),
        (RAM_TRX, 1.8435, -1.8435, 1.8542, 1.8742, 0.452, -0.1228),
        (COLORADO_Z71, 1.7745, -1.7855, 1.644, 1.676, 0.449, 0.),
        (SILVERADO_CENTENNIAL, 1.81, -1.81, 1.9075, 1.9075, 0.475, -0.06135),
        (RAPTOR_CREW, 2.022125, -1.726905, 1.82, 1.82, 0.428, -0.00158),
    ] {
        let c = crate::world::regional_mixed_room::palm_vehicle_config(id).unwrap();
        assert_eq!(c.wheels, 4, "{id}");
        assert_eq!((c.front_axle_z, c.rear_axle_z), (front, rear), "{id}");
        assert_eq!((c.front_track_width, c.rear_track_width), (front_track, rear_track), "{id}");
        assert_eq!(c.wheel_radius, radius, "{id}");
        assert_eq!(c.chassis_com_offset[2], shell_center, "{id}");
        assert_eq!(c.resources.nos_seconds, 0., "{id}");
        assert!(!c.resources.utility && !c.tracked, "{id}");
    }
}

#[test]
fn regional_work_fleet_lift_and_mud_tires_preserve_the_fitted_arch_limits() {
    let ride = serde_json::json!({
        "height": 2, "spring": -2, "compression": -1, "rebound": 1,
        "tire_setup": {"compound": "mud", "pressure": -1}
    });
    for (id, limit) in [(VITO, 0.040), (SHVAN, 0.020), (S730, 0.050), (TACTICAL_44, 0.120), (VALLEY_32, 0.100), (LIGHTBODY_85, 0.118), (COLORADO_Z71, 0.125), (SILVERADO_CENTENNIAL, 0.125), (RAPTOR_CREW, 0.155)] {
        let base = crate::world::regional_mixed_room::palm_vehicle_config(id).unwrap();
        let fitted = crate::vehicle_tuning::regional_ride(base, Some(&ride)).unwrap();
        assert_eq!(fitted.tire_setup.fitted_compound(fitted.all_terrain_tires), "mud", "{id}");
        assert_eq!(fitted.tire_setup.cold_pressure_percent(), 90, "{id}");
        assert_eq!(fitted.wheel_radius, base.wheel_radius, "{id}");
        assert_eq!(fitted.engine_force, base.engine_force, "{id}");
        let lift = fitted.nominal_chassis_y(0.) - base.nominal_chassis_y(0.);
        assert!((lift - 0.020).abs() < 1e-5, "{id}");
        // The lift creates more compression travel below the same upper stop.
        let available = fitted.suspension_max_length - fitted.suspension_sag;
        assert!((available - lift - limit).abs() < 1e-5, "{id}");
    }
}

#[test]
fn road_trial_floors_reach_catalog_clearance_and_leave_forks_open() {
    for row in STAGING_TEST_VEHICLES.iter() {
        let c = staging_test_config(&row.id).unwrap();
        assert!((c.nominal_chassis_y(0.) - row.origin_y).abs() < 1e-5, "{}", row.id);
        let bounds = crate::road_hulls::shape(&c).compute_local_aabb();
        let floor = row.origin_y + c.chassis_com_offset[1] + bounds.mins.y;
        // Some equipment has a lower frame than its declared running clearance.
        assert!(floor >= 0.05 && floor <= row.clearance + 0.0001, "{} {floor}", row.id);
        if row.id == crate::physics::construction::FORKLIFT {
            assert!((bounds.mins.z + c.chassis_com_offset[2] + 1.93).abs() < 1e-5);
            assert!((bounds.maxs.z + c.chassis_com_offset[2] - 0.91).abs() < 1e-5);
        }
    }
}
