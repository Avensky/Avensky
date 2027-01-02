//! Bounded editor and garage tuning. Omitted fields always come from the factory
//! config, so restoring a preset cannot retain hidden values from an old tune.
#[path = "road_tire_setup.rs"]
mod road_tire_setup;
pub(crate) use road_tire_setup::{Compound, TireSetup};
use crate::vehicle_state::VehicleConfig;
use serde_json::{Map, Value};

pub fn validated_config(mut c: VehicleConfig, patch: &Map<String, Value>) -> Result<VehicleConfig, String> {
    if let Some(stages)=patch.get("mod_stages") {
        if patch.len()!=1 {return Err("Mod stages cannot be mixed with raw tuning fields.".into());}
        let stages=stages.as_object().ok_or("Mod stages must be an object.")?;
        let catalog:Value=serde_json::from_str(include_str!("assets/vehicle-mods.json")).map_err(|_|"Invalid mod catalog")?;
        let mut factors=std::collections::BTreeMap::<String,f64>::new();
        for (id,value) in stages {
            let stage=value.as_u64().filter(|v|*v<=3).ok_or("Mod stage must be an integer from 0 to 3.")?;
            // Ignore obsolete saved stages on vehicles without a mount.
            if id == "nitrous" && c.resources.nos_seconds <= 0.0 { continue; }
            let effects=catalog.get(id).and_then(|p|p["effects"].as_object()).ok_or("Unknown mod part.")?;
            for (stat,amount) in effects {*factors.entry(stat.clone()).or_insert(1.0)+=amount.as_f64().ok_or("Invalid mod effect")?*stage as f64;}
        }
        let mut resolved=Map::new();
        for (stat,factor) in factors {
            let stock=match stat.as_str(){"engine_force"=>c.engine_force,"max_speed"=>c.max_speed,"mu_base"=>c.mu_base,"brake_force"=>c.brake_force,"mass"=>c.mass,"suspension_damping_ratio"=>c.suspension_damping_ratio,"cooling_multiplier"=>c.resources.cooling_multiplier,"angular_damping"=>c.angular_damping,_=>return Err("Unsupported mod stat".into())};
            resolved.insert(stat,serde_json::json!(stock as f64*factor));
        }
        return validated_config(c,&resolved);
    }
    let tracked=c.tracked;
    let marine=c.is_vessel();
    let mass_bounds=if marine {(c.mass*0.85,c.mass*1.15)}else{(300.0,60000.0)};
    let thrust_limit=if marine {c.engine_force*1.4}else if tracked {300000.0}else{200000.0};
    for (key, value) in patch {
        if key == "abs_enabled" || key == "tcs_enabled" {
            let enabled = value.as_bool().ok_or("Assist values must be boolean.")?;
            if key == "abs_enabled" { c.abs_enabled = enabled; } else { c.tcs_enabled = enabled; }
            continue;
        }
        let (target, min, max): (&mut f32, f32, f32) = match key.as_str() {
            "mass" => (&mut c.mass, mass_bounds.0, mass_bounds.1),
            "engine_force" => (&mut c.engine_force, 0.0, thrust_limit),
            "cooling_multiplier" => (&mut c.resources.cooling_multiplier, 0.25, 32.0),
            "brake_force" => (&mut c.brake_force, 100.0, 300000.0),
            "max_speed" => (&mut c.max_speed, 2.0, 150.0),
            "linear_damping" => (&mut c.linear_damping, 0.0, 5.0),
            "angular_damping" => (&mut c.angular_damping, 0.0, 10.0),
            "mu_base" => (&mut c.mu_base, 0.1, 3.0),
            "load_sensitivity" => (&mut c.load_sensitivity, 0.0, 1.0),
            "max_steer_angle" => (&mut c.max_steer_angle, if tracked {0.0}else{0.05}, 1.2),
            "ackermann" => (&mut c.ackermann, 0.0, 1.0),
            "wheel_radius" => (&mut c.wheel_radius, 0.15, 1.5),
            "suspension_rest_length" => (&mut c.suspension_rest_length, 0.01, 1.5),
            "suspension_max_length" => (&mut c.suspension_max_length, 0.02, 1.5),
            "suspension_sag" => (&mut c.suspension_sag, 0.01, 1.0),
            "suspension_damping_ratio" => (&mut c.suspension_damping_ratio, 0.1, 3.0),
            "arb_front" => (&mut c.arb_front, 0.0, 200000.0),
            "arb_rear" => (&mut c.arb_rear, 0.0, 200000.0),
            "center_of_mass_height" => (&mut c.center_of_mass_height, 0.05, 3.0),
            _ => return Err(format!("Unsupported tuning field: {key}")),
        };
        let n = value.as_f64().ok_or_else(|| format!("{key} must be a number."))?;
        if !n.is_finite() || n < min as f64 || n > max as f64 {
            return Err(format!("{key} must be between {min} and {max}."));
        }
        *target = n as f32;
    }
    if marine {return Ok(c);}
    if tracked {c.max_steer_angle=0.0;c.ackermann=0.0;}
    if c.suspension_sag >= c.suspension_max_length {
        return Err("Suspension sag must be smaller than suspension travel.".into());
    }
    let clearance = c.nominal_chassis_y(0.0) + c.chassis_com_offset[1] - c.chassis_half_extents[1];
    if clearance < 0.05 { return Err("Raise the suspension or wheel radius to retain 5 cm chassis clearance.".into()); }
    Ok(c)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle_setup::AE86;
    #[test]
    fn staged_mods_are_bounded_and_factory_relative() {
        let patch=serde_json::json!({"mod_stages":{"turbo":3,"tires":2,"weight":1}});
        let a=validated_config(AE86,patch.as_object().unwrap()).unwrap();
        let b=validated_config(AE86,patch.as_object().unwrap()).unwrap();
        assert!((a.engine_force-AE86.engine_force*1.36).abs()<0.01);
        assert_eq!(a.engine_force,b.engine_force);
        assert!((a.mu_base-AE86.mu_base*1.16).abs()<0.001);
        assert_eq!(validated_config(AE86,serde_json::json!({"mod_stages":{}}).as_object().unwrap()).unwrap().engine_force,AE86.engine_force);
        for invalid in [serde_json::json!({"mod_stages":{"turbo":4}}),serde_json::json!({"mod_stages":{"turbo":-1}}),serde_json::json!({"mod_stages":{"turbo":1.5}}),serde_json::json!({"mod_stages":{"unknown":1}}),serde_json::json!({"mod_stages":{},"engine_force":1000})]{assert!(validated_config(AE86,invalid.as_object().unwrap()).is_err());}
    }
    #[test]
    fn intercooler_stages_increase_cooling_and_restore_stock() {
        let patch = serde_json::json!({"mod_stages":{"intercooler":3}});
        let tuned = validated_config(AE86, patch.as_object().unwrap()).unwrap();
        assert!((tuned.resources.cooling_multiplier - AE86.resources.cooling_multiplier * 1.3).abs() < 0.0001);
        assert_eq!(tuned.engine_force, AE86.engine_force);
        let restored = validated_config(AE86, serde_json::json!({"mod_stages":{"intercooler":0}}).as_object().unwrap()).unwrap();
        assert_eq!(restored.resources.cooling_multiplier, AE86.resources.cooling_multiplier);
        assert!(validated_config(AE86, serde_json::json!({"cooling_multiplier":33}).as_object().unwrap()).is_err());
    }
    #[test]
    fn marine_stages_accept_full_hull_mass_and_thrust() {
        let stock = crate::vehicle_setup::LOUISIANA;
        let patch = serde_json::json!({"mod_stages": {
            "propellers": 1, "reduction_gear": 1, "seawater_cooling": 1, "hull_fairing": 1,
            "stabilizers": 1, "weight": 1
        }});
        let tuned = validated_config(stock, patch.as_object().unwrap()).unwrap();
        assert_eq!(tuned.wheels, 0);
        assert!(tuned.engine_force > stock.engine_force);
        assert!(tuned.max_speed > stock.max_speed);
        assert!(tuned.angular_damping > stock.angular_damping);
        assert!(tuned.resources.cooling_multiplier > stock.resources.cooling_multiplier);
        assert!((tuned.mass / stock.mass - 0.975).abs() < 0.00001);
        assert_eq!(tuned.mu_base, stock.mu_base);
    }
    #[test]
    fn rejects_bad_fields_ranges_and_sag() {
        for patch in [serde_json::json!({"mass":0}), serde_json::json!({"mass":"heavy"}),
            serde_json::json!({"chassis_half_extents":[1,1,1]}),
            serde_json::json!({"suspension_sag":1.0,"suspension_max_length":0.2})] {
            assert!(validated_config(AE86, patch.as_object().unwrap()).is_err());
        }
    }
    #[test]
    fn applies_supported_fields_without_mutating_factory() {
        let c = validated_config(AE86, serde_json::json!({"mass":1500,"abs_enabled":false}).as_object().unwrap()).unwrap();
        assert_eq!(c.mass,1500.0); assert!(!c.abs_enabled); assert_eq!(c.engine_force, AE86.engine_force);
        assert_ne!(AE86.mass,1500.0);
    }
}

#[derive(Debug, Clone, Copy)]
pub(crate) struct SuspensionFit {
    pub air_out_mm: u8,
    pub hydraulics: Option<crate::hydraulics::Travel>,
}

#[derive(serde::Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum AirPreset { Aired, Low, Cruise, Lift }

/// A garage setup consists of bounded detents, never arbitrary physics fields.
#[derive(serde::Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
struct Ride {
    air_preset: Option<AirPreset>,
    hydraulic_preset: Option<crate::hydraulics::Mode>,
    tire_setup: TireSetup,
    nitrous_bottle: bool,
    nitrous_compact: bool,
    nitrous_count: Option<u8>,
    nitrous_fill: Option<u8>,
    stages: Map<String, Value>,
    gearbox: Gearbox,
    height: i8,
    spring: i8,
    compression: i8,
    rebound: i8,
    front: i8,
    rear: i8,
}

impl Ride {
    fn road_height(&self, c: &VehicleConfig) -> Result<f32, String> {
        let Some(mode) = self.air_preset else {
            // The short rear liner on the Shvan allows just 20 mm of bump.
            // Use two 5 mm lowering steps so loaded braking retains travel.
            if self.height < 0 && c.pickup.is_some_and(|p| p.work.is_some()) &&
                c.suspension_max_length - c.suspension_sag < 0.030 {
                return Ok(0.005 * f32::from(self.height));
            }
            // Keep the six saved detents independent of the measured shell limit.
            let drop = c.suspension_fit.map_or(20, |fit| fit.air_out_mm);
            return Ok((0.01 * f32::from(self.height)).max(-f32::from(drop) / 1000.));
        };
        let fit = c.suspension_fit.ok_or("Unsupported air suspension setting")?;
        // The first column identifies the original v1 saved detent. Only a
        // matching fitted kit can request the extended range on these hulls.
        let (detent, metres) = match mode {
            AirPreset::Aired => (-1, -f32::from(fit.air_out_mm) / 1000.),
            // Reserve at least 5 mm between Low and Air out on shallow arches.
            AirPreset::Low => (-2, -f32::from(fit.air_out_mm.saturating_sub(5).min(20)) / 1000.),
            AirPreset::Cruise => (0, 0.0),
            AirPreset::Lift => (2, 0.046),
        };
        if [self.height, self.spring, self.compression, self.rebound, self.front, self.rear]
                != [detent, -1, 0, 1, 0, 0]
        {
            return Err("Unsupported air suspension setting".into());
        }
        Ok(metres)
    }
}

#[derive(serde::Deserialize, Default)]
#[serde(rename_all = "lowercase")]
enum Gearbox { #[default] Stock, Sport, Low }

fn install_parts(mut c: VehicleConfig, stages: &Map<String, Value>) -> Result<VehicleConfig, String> {
    let utility = c.resources.utility;
    let catalog: Value = serde_json::from_str(include_str!("assets/vehicle-mods.json"))
        .map_err(|_| "Invalid mod catalog")?;
    for (id, stage) in stages {
        if !catalog[id]["systems"].as_array().is_some_and(|systems| systems.iter().any(|s| s == "road"))
            || !stage.as_u64().is_some_and(|n| n <= if utility { 2 } else { 3 }) {
            return Err("Unsupported road upgrade".into());
        }
    }
    let stock = c;
    let patch = serde_json::json!({"mod_stages": stages});
    c = validated_config(c, patch.as_object().unwrap())?;
    // Mirror the garage's upgrade budget, including its uncapped live tire preview.
    let cap = |road, truck| if utility { truck } else { road };
    c.engine_force = c.engine_force.min(stock.engine_force * cap(1.45, 1.32));
    c.max_speed = c.max_speed.min(stock.max_speed * cap(1.2, 1.12));
    c.brake_force = c.brake_force.min(stock.brake_force * cap(1.32, 1.24));
    c.suspension_damping_ratio = c.suspension_damping_ratio.min(stock.suspension_damping_ratio * cap(1.24, 1.2));
    c.resources.model.cooling_multiplier = c.resources.cooling_multiplier.min(stock.resources.cooling_multiplier * cap(1.3, 1.2));
    // Each garage turbo stage requests 12% more force. Credit charge
    // efficiency on the delivered increment only, after the power cap.
    // An already capped build must not earn free cooling from another stage.
    use crate::road_hulls::RoadHull;
    if c.engine_force > 0.0 && matches!(stock.road_hull, Some(RoadHull::Brz | RoadHull::Camaro))
        && stages.get("turbo").and_then(Value::as_u64).unwrap_or(0) > 0
    {
        let mut without = stages.clone();
        without.remove("turbo");
        let baseline = validated_config(stock, serde_json::json!({"mod_stages": without}).as_object().unwrap())?;
        let extra = (c.engine_force - baseline.engine_force).max(0.0);
        // Retain 40% of the additional thermal load. The original engine
        // load still heats normally and actual fuel use tracks shaft work.
        c.resources.model.heat_rate_multiplier *= 1.0 - 0.60 * extra / c.engine_force;
    }
    let stage = stages.get("gearing").and_then(Value::as_u64).unwrap_or(0);
    c.resources.model.final_drive /= 1. + stage as f32 * 0.04;
    Ok(c)
}

// Rebuild from the admitted physical model before checking the bay, street
// or fallback. The same request can contain a practice powertrain, but only
// the running gear crosses into Free Drive. Never accept raw physics fields.
pub(crate) fn regional_ride(base: VehicleConfig, request: Option<&Value>) -> Result<VehicleConfig, String> {
    if !base.wheeled_ground() || base.motorcycle {
        return Err("This vehicle has no road suspension setup.".into());
    }
    let mut fit = match request {
        Some(v) => serde_json::from_value::<Ride>(v.clone()).map_err(|_| "Invalid garage settings")?,
        None => Ride::default(),
    };
    fit.stages.retain(|key, _| matches!(key.as_str(), "tires" | "suspension"));
    apply_ride(base, Ride {
        height: fit.height, spring: fit.spring, compression: fit.compression,
        rebound: fit.rebound, front: fit.front, rear: fit.rear,
        air_preset: fit.air_preset, hydraulic_preset: fit.hydraulic_preset,
        stages: fit.stages, tire_setup: fit.tire_setup,
        ..Ride::default()
    })
}

#[cfg(test)]
pub(crate) fn regional_brz_config(request: Option<&Value>) -> Result<VehicleConfig, String> {
    let stock = crate::vehicle_setup::config_for_vehicle("brz").ok_or("Unknown vehicle.")?;
    regional_ride(stock, request)
}

pub fn garage_ride(c: VehicleConfig, value: &Value) -> Result<VehicleConfig, String> {
    let r: Ride = serde_json::from_value(value.clone()).map_err(|_| "Invalid garage settings")?;
    // Practice and standalone trial setups still require measured fitment.
    // Only the regional launcher's road catalog admits the other fleet rigs.
    if r.tire_setup != TireSetup::STOCK && c.suspension_fit.is_none()
        && !matches!(c.road_hull, Some(crate::road_hulls::RoadHull::Brz | crate::road_hulls::RoadHull::Camaro))
    {
        return Err("Unsupported tire setup".into());
    }
    apply_ride(c, r)
}

fn apply_ride(mut c: VehicleConfig, r: Ride) -> Result<VehicleConfig, String> {
    if !c.wheeled_ground() || [r.height, r.spring, r.compression, r.rebound, r.front, r.rear]
        .iter().any(|v| !(-2..=2).contains(v)) {
        return Err("Unsupported suspension setting".into());
    }
    use crate::road_hulls::RoadHull;
    if r.hydraulic_preset.is_some() && (r.air_preset.is_some()
        || c.suspension_fit.and_then(|fit| fit.hydraulics).is_none()
        || [r.height, r.spring, r.compression, r.rebound, r.front, r.rear] != [-1, 1, 2, 1, -1, -1])
    {
        return Err("Unsupported hydraulic suspension setting".into());
    }
    if matches!(c.road_hull, Some(RoadHull::Brz)) {
        if r.hydraulic_preset.is_some() {
            // Fixed kit mounts, in metres. The BRZ wheel openings are aft
            // of the original physics axles. Allow room inside both lips
            // on the compressed side of a lean. See factoryWheelFit.ts.
            c.front_axle_z = 1.313;
            c.rear_axle_z = -1.299;
            c.front_track_width = 1.600;
            c.rear_track_width = 1.684;
        } else if c.hydraulic_preset.is_some() {
            let stock = crate::vehicle_setup::BRZ;
            c.front_axle_z = stock.front_axle_z;
            c.rear_axle_z = stock.rear_axle_z;
            c.front_track_width = stock.front_track_width;
            c.rear_track_width = stock.rear_track_width;
        }
    }
    c.hydraulic_preset = r.hydraulic_preset;
    // Compounds change grip only. Tilt needs a matching visual wheel rig.
    let camber = matches!(c.road_hull, Some(RoadHull::Brz | RoadHull::Camaro));
    if !r.tire_setup.valid()
        || (r.tire_setup.has_camber() && !camber)
        || (r.tire_setup != TireSetup::STOCK && (!c.wheeled_ground() || c.motorcycle))
    {
        return Err("Unsupported tire setup".into());
    }
    c.tire_setup = r.tire_setup;
    if r.nitrous_fill.is_some_and(|n| n > 100) {
        return Err("Invalid bottle fill".into());
    }
    if r.nitrous_bottle {
        let count = r.nitrous_count.unwrap_or(1);
        if !(1..=3).contains(&count) { return Err("Invalid bottle count".into()); }
        c.resources.nos_seconds *= count as f32 * if r.nitrous_compact { 0.5 } else { 1.0 };
    } else {
        c.resources.nos_seconds = 0.0;
    }
    if !r.stages.is_empty() { c = install_parts(c, &r.stages)?; }
    match r.gearbox {
        Gearbox::Stock => {}
        Gearbox::Sport => {
            c.resources.shift_seconds *= 0.55;
            let ratios = &mut c.resources.model.gear_ratios;
            for (i, gain) in [1.08, 1.06, 1.04, 1.02].into_iter().enumerate() {
                ratios[i + 1] *= gain;
            }
        }
        Gearbox::Low if c.all_terrain_tires => c.resources.reduction = 1.8,
        Gearbox::Low => return Err("Low range requires an off-road transfer case".into()),
    }
    let scale = |step: i8| 1. + 0.1 * f32::from(step);
    let height = r.road_height(&c)?;
    let original_floor = c.chassis_floor_y();
    let mut sag = c.suspension_sag / scale(r.spring);
    // k = static load / sag. Compensate the resulting ride-height change
    // so spring rate and perch height remain independently adjustable.
    // A conventional spring changes static sag. A damper or anti-roll
    // adjustment must never move the mechanical compression stop. Keep its
    // body-space position fixed so usable bump travel changes by exactly
    // the ride-height adjustment, on either side of any named preset.
    let conventional = r.air_preset.is_none() && r.hydraulic_preset.is_none();
    if let Some(pickup) = c.pickup.as_mut().filter(|_| conventional) {
        // A factory reset or a tire/damper edit must preserve the original
        // stops exactly. Millimetre profiles and metre limits can round apart.
        if let Some(limit) = pickup.droop_limit.filter(|_| height != 0. || r.spring != 0) {
            // Each raised perch step adds 5 mm of unladen reach, until
            // the strap runs out. A lifted body already uses part of the
            // shell's droop allowance. Damping edits never move either stop.
            let droop = (sag + height.max(0.) * 0.5).min(limit - height);
            pickup.droop_offset = droop - sag;
            pickup.landing_damper |= height > 0.;
            sag = droop;
        }
    }
    let compact = r.hydraulic_preset.is_some()
        && c.suspension_fit.and_then(|fit| fit.hydraulics) == Some(crate::hydraulics::Travel::Compact);
    let extension = height + (sag - c.suspension_sag);
    if conventional || compact {
        c.suspension_max_length += extension;
    } else {
        // Preserve the measured strokes of air bags and longer cylinders.
        let travel = if c.pickup.is_some() { height.max(0.) } else { 0. };
        c.suspension_max_length += travel;
        c.suspension_rest_length += extension - travel;
    }
    c.suspension_sag = sag;
    c.center_of_mass_height += height;
    c.arb_front *= scale(r.front);
    c.arb_rear *= scale(r.rear);
    c.damper_scale = [scale(r.compression), scale(r.rebound)];
    if c.suspension_rest_length < 0.01 || c.center_of_mass_height < 0.05 {
        return Err("Insufficient ride height for this setup".into());
    }
    if r.hydraulic_preset.is_some() {
        let min = c.suspension_fit.and_then(|fit| fit.hydraulics)
            .ok_or("Unsupported hydraulic suspension setting")?.min_stroke();
        let clearance = c.nominal_chassis_y(0.) + original_floor + min;
        if c.suspension_max_length <= c.suspension_sag || c.suspension_rest_length + min < 0.01 || clearance < 0.05
            || clearance <= c.suspension_max_length - c.suspension_sag
        {
            return Err("Insufficient hydraulic suspension clearance".into());
        }
    }
    if r.air_preset.is_some() {
        // Air bags support the cargo past normal sag. With the stock helper
        // rate the cable reel consumes the last millimetres over a road joint.
        // Keep the empty ride height, full travel and mechanical stops intact.
        if let Some(pickup) = c.pickup.as_mut() {
            pickup.helper_rate = 1.50;
        }
        // Check the original underbody before a low ride can trim the hull.
        let clearance = c.nominal_chassis_y(0.) + original_floor;
        let compression = c.suspension_max_length - c.suspension_sag;
        if clearance < 0.05 || clearance <= compression {
            return Err("Insufficient air suspension clearance".into());
        }
    }
    validated_config(c, &Map::new())
}

#[test]
fn hydraulic_fit_requires_all_six_detents_and_an_audited_chassis() {
    use crate::vehicle_setup::config_for_vehicle;
    use serde_json::json;
    let kit = json!({"hydraulic_preset":"left","height":-1,"spring":1,
        "compression":2,"rebound":1,"front":-1,"rear":-1});
    let car = config_for_vehicle("brz").unwrap();
    for field in ["height","spring","compression","rebound","front","rear"] {
        let mut bad = kit.clone();
        bad[field] = json!(0);
        assert!(garage_ride(car, &bad).is_err(), "{field}");
    }
    for patch in [json!({"hydraulic_preset":"hop"}), json!({"hydraulic_preset":0.5}),
        json!({"air_preset":"aired"}), json!({"stroke":0.4})] {
        let mut bad = kit.clone();
        bad.as_object_mut().unwrap().extend(patch.as_object().unwrap().clone());
        assert!(garage_ride(car, &bad).is_err());
    }
    for id in ["charger70", "enforcer", "ae86", "toyota-ae86", "toyota_ae86", "timecar"] {
        let base = config_for_vehicle(id).unwrap();
        assert!(practice_ride(id, base, &kit).is_ok());
        let mut hop = kit.clone();
        hop["hydraulic_preset"] = json!("hop");
        assert!(practice_ride(id, base, &hop).is_err());
    }
    for id in ["gt86"] {
        assert!(practice_ride(id, config_for_vehicle(id).unwrap(), &kit).is_err());
    }
    let mut low = car;
    low.suspension_rest_length -= 0.05;
    assert!(garage_ride(low, &kit).is_err());
    let mut legacy = kit.clone();
    legacy.as_object_mut().unwrap().remove("hydraulic_preset");
    let old = garage_ride(car, &legacy).unwrap();
    assert!(old.hydraulic_preset.is_none());
    let mut mixed = kit;
    mixed["stages"] = json!({"brakes":2,"suspension":3});
    mixed["tire_setup"] = json!({"compound":"rain","front":-1,"rear":-2});
    let tuned = garage_ride(car, &mixed).unwrap();
    assert_eq!(tuned.hydraulic_preset, Some(crate::hydraulics::Mode::Left));
    assert!(tuned.tire_setup != TireSetup::STOCK && tuned.brake_force > car.brake_force);
    assert_eq!(tuned.nominal_chassis_y(0.), old.nominal_chassis_y(0.));
    assert_eq!(tuned.chassis_floor_y(), car.chassis_floor_y());
    let mounts = |c: VehicleConfig| [c.front_axle_z, c.rear_axle_z, c.front_track_width, c.rear_track_width];
    assert_eq!(mounts(tuned), [1.313, -1.299, 1.600, 1.684]);
    assert_eq!(mounts(car), [1.38, -1.22, 1.68, 1.78]);
    assert_eq!(mounts(old), mounts(car));
    assert_eq!(mounts(garage_ride(tuned, &json!({})).unwrap()), mounts(car));
    let camaro = config_for_vehicle("camaro").unwrap();
    assert_eq!(mounts(garage_ride(camaro, &mixed).unwrap()), mounts(camaro));
}

#[test]
fn air_requires_a_matching_kit_and_preserves_manual_tuning() {
    use crate::vehicle_setup::config_for_vehicle;
    use serde_json::json;
    let brz = config_for_vehicle("brz").unwrap();
    let manual = json!({"height":-1,"spring":-1,"rebound":1});
    let custom = garage_ride(brz, &manual).unwrap();
    assert!((custom.nominal_chassis_y(0.) - brz.nominal_chassis_y(0.) + 0.01).abs() < 1e-5);
    let mut kit = manual;
    kit["air_preset"] = json!("aired");
    for key in ["height", "spring", "compression", "rebound", "front", "rear"] {
        let mut bad = kit.clone();
        bad[key] = json!(if key == "rebound" { 0 } else { 1 });
        assert!(garage_ride(brz, &bad).is_err(), "{key}");
    }
    for value in [json!("lift"), json!("invalid"), json!(-55), json!({"height":-55})] {
        let mut bad = kit.clone();
        bad["air_preset"] = value;
        assert!(garage_ride(brz, &bad).is_err());
    }
    for id in ["ae86", "toyota-ae86", "toyota_ae86", "timecar"] {
        let base = config_for_vehicle(id).unwrap();
        let aired = practice_ride(id, base, &kit).unwrap();
        assert!((aired.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) + 0.015).abs() < 1e-5);
    }
    for id in ["gt86"] {
        assert!(garage_ride(config_for_vehicle(id).unwrap(), &kit).is_err());
    }
    let mut too_low = brz;
    // 120 mm stock clearance less 60 mm and the 15 mm BRZ drop leaves
    // 45 mm, below the 50 mm floor even with the shallower kit.
    too_low.suspension_rest_length -= 0.060;
    assert!(garage_ride(too_low, &kit).is_err());
    kit["stages"] = json!({"brakes":2, "suspension":3});
    kit["tire_setup"] = json!({"compound":"rain","front":-2,"rear":-1});
    for id in ["brz", "camaro"] {
        let base = config_for_vehicle(id).unwrap();
        let mixed = practice_ride(id, base, &kit).unwrap();
        let drop = if id == "brz" { 0.015 } else { 0.055 };
        assert!((mixed.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) + drop).abs() < 1e-5);
        assert!(mixed.brake_force > base.brake_force && mixed.suspension_damping_ratio > base.suspension_damping_ratio);
        assert!(mixed.tire_setup != TireSetup::STOCK);
    }
}

#[test]
fn ride_adjustments_are_bounded_and_independent() {
    use crate::vehicle_setup::{BRZ, TANK, HAWAII_RESCUE};
    use serde_json::json;
    for id in crate::hub::WALKING_VEHICLES {
        let base = crate::vehicle_setup::config_for_vehicle(id).unwrap();
        for step in [-2, 2] {
            let tuned = garage_ride(base, &json!({"spring":step,"height":step,"front":step,"rear":-step,
                "compression":-step,"rebound":step})).unwrap();
            let limit = base.suspension_fit.map_or(20, |fit| fit.air_out_mm);
            let height = (step as f32 * 0.01).max(-f32::from(limit) / 1000.);
            assert!((tuned.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) - height).abs() < 1e-5);
            assert_eq!(tuned.engine_force, base.engine_force);
            assert_eq!(tuned.mu_base, base.mu_base);
            assert_eq!(tuned.arb_front > base.arb_front, step > 0);
            assert_eq!(tuned.arb_rear > base.arb_rear, step < 0);
            assert_eq!(tuned.suspension_sag < base.suspension_sag, step > 0);
        }
    }
    for bad in [json!({"height":3}),json!({"spring":-3}),json!({"rebound":1.1}),json!({"engine_force":20000})] {
        assert!(garage_ride(BRZ, &bad).is_err());
    }
    for c in [TANK, HAWAII_RESCUE] { assert!(garage_ride(c, &json!({})).is_err()); }
}

#[test]
fn garage_builds_are_bounded_and_change_wheel_output() {
    use crate::vehicle_setup::config_for_vehicle;
    use serde_json::json;
    let car = config_for_vehicle("frs").unwrap();
    let truck = config_for_vehicle("sierra").unwrap();
    let sport = garage_ride(car, &json!({"nitrous_bottle":true,"gearbox":"sport","stages":{"gearing":2,"turbo":3,"intake":3,"nitrous":3}})).unwrap();
    assert!((sport.engine_force / car.engine_force - 1.45).abs() < 0.001);
    assert!(sport.resources.shift_seconds < car.resources.shift_seconds);
    assert!(sport.resources.gear_ratios[1] > car.resources.gear_ratios[1]);
    assert!((car.resources.final_drive / sport.resources.final_drive - 1.08).abs() < 0.001);
    for bad in [json!({"gearbox":"low"}), json!({"stages":{"bad":1}}), json!({"stages":{"turbo":1.2}})] {
        assert!(garage_ride(car, &bad).is_err());
    }
    assert!(garage_ride(truck, &json!({"stages":{"turbo":3}})).is_err());
    let low = garage_ride(truck, &json!({"gearbox":"low"})).unwrap();
    let launch = |c: VehicleConfig| {
        use crate::powertrain::{Powertrain, Demand};
        let mut p = Powertrain::new(c.resources);
        p.engine_requested = true;
        for _ in 0..240 {
            p.advance_drive(c.resources, Demand { throttle: 0.45, longitudinal_speed: 2.,
                wheel_radius: c.wheel_radius, engine_force: c.engine_force,
                top_speed: c.max_speed / c.resources.reduction }, 1./120., true);
        }
        p.drive_ratio_multiplier
    };
    assert!(launch(low) > launch(truck) * 1.5);
}

#[test]
fn frs_cruise_kickdown_and_taller_final_drive() {
    use crate::powertrain::{Demand, Powertrain};
    let stock = crate::vehicle_setup::config_for_vehicle("frs").unwrap();
    let tall = garage_ride(stock, &serde_json::json!({"stages":{"gearing":2}})).unwrap();
    let run = |c: VehicleConfig, throttle: f32, grade: f32| {
        let mut p = Powertrain::new(c.resources);
        p.engine_requested = true;
        for tick in 0..720 {
            p.grade = if tick < 360 { 0. } else { grade };
            let gear = p.gear;
            p.advance_drive(c.resources, Demand {
                throttle: if tick < 360 { 0.20 } else { throttle },
                longitudinal_speed: 20., wheel_radius: c.wheel_radius,
                engine_force: c.engine_force, top_speed: c.max_speed,
            }, 1./120., true);
            if tick > 600 { assert_eq!(gear, p.gear, "steady demand must not hunt"); }
        }
        println!("FR-S 72 km/h pedal {throttle} grade {grade} gear {} rpm {:.0}", p.gear, p.rpm);
        p
    };
    let cruise = run(stock, 0.20, 0.);
    let passing = run(stock, 1., 0.);
    let level = run(stock, 0.35, 0.);
    let climb = run(stock, 0.35, 0.20);
    let geared = run(tall, 0.20, 0.);
    assert!(passing.gear < cruise.gear && passing.rpm > cruise.rpm);
    assert!(climb.gear < level.gear);
    assert!(geared.rpm < cruise.rpm);
}

#[test]
fn nitrous_requires_a_fitted_model_and_installed_bottle() {
    use crate::vehicle_setup::config_for_vehicle;
    use serde_json::json;
    for id in ["timecar", "interceptor", "enforcer", "brz", "frs", "gt86", "mini", "supra",
        "camaro", "ae86", "skyline34", "charger70", "sierra", "cx30", "fortuner", "landcruiser"] {
        let car = config_for_vehicle(id).unwrap();
        assert!(car.resources.nos_seconds > 0.0, "{id}");
        for installed in [false, true] {
            let build = garage_ride(car, &json!({"nitrous_bottle":installed,"stages":{"nitrous":1}})).unwrap();
            assert_eq!(build.resources.nos_seconds > 0.0, installed, "{id}");
            assert_eq!(build.engine_force > car.engine_force, installed, "{id}");
        }
    }
}

// The shared chassis is not enough to identify the available mounting points.
pub(crate) fn practice_ride(id: &str, c: VehicleConfig, value: &Value) -> Result<VehicleConfig, String> {
    use crate::road_hulls::RoadHull;
    let limit = match c.road_hull {
        Some(RoadHull::Brz | RoadHull::Gt86) => 3,
        _ if matches!(id.trim().to_ascii_lowercase().as_str(), "mini" | "mini-cooper") => 2,
        _ => 1,
    };
    if value.get("nitrous_count").and_then(Value::as_u64).unwrap_or(1) > limit {
        return Err("Not enough bottle mounts".into());
    }
    garage_ride(c, value)
}

// Only used on fresh practice spawns. A saved reading may reduce the starting
// charge, never extend the fitted capacity or refill an existing vehicle.
pub(crate) fn apply_bottle_fill(car: &mut crate::vehicle_state::Vehicle, request: &Value) {
    if request.get("nitrous_bottle").and_then(Value::as_bool) != Some(true) { return; }
    if let Some(fill) = request.get("nitrous_fill").and_then(Value::as_u64) {
        let seconds = car.config.resources.nos_seconds * fill.min(100) as f32 / 100.0;
        car.powertrain.nos_remaining_s = car.powertrain.nos_remaining_s.min(seconds);
    }
}

#[test]
fn practice_bank_capacity_requires_real_slots() {
    use serde_json::json;
    for (id, limit) in [("frs",3), ("gt86",3), ("mini",2), ("camaro",1), ("timecar",1)] {
        let c = crate::vehicle_setup::config_for_vehicle(id).unwrap();
        let fit = |n, small| practice_ride(id,c,&json!({"nitrous_bottle":true,"nitrous_count":n,"nitrous_compact":small}));
        assert_eq!(fit(limit,false).unwrap().resources.nos_seconds, limit as f32 * 10.);
        assert_eq!(fit(limit,true).unwrap().resources.nos_seconds, limit as f32 * 5.);
        assert!(fit(limit+1,false).is_err());
        assert!(fit(0,true).is_err());
        assert!(practice_ride(id,c,&json!({"nitrous_bottle":true,"nitrous_fill":101})).is_err());
    }
}

#[cfg(test)]
#[path = "road_upgrade_tests.rs"]
mod road_upgrade_tests;

#[cfg(test)]
#[path = "road_offroad_test.rs"]
mod offroad_test;
