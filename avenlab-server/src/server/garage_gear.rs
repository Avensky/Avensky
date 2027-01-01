//! Owner-only preferences. A separate per-copy revision avoids invalidating
//! a showroom purchase or a paint save when a chassis control changes.
use crate::{alpha::progression::Progression, server::Server};
use serde_json::{Value, json};

fn checked_gear(vehicle: &str, setup: &Value) -> Result<Option<&'static str>, String> {
    let config = if crate::hub::supports_vehicle(vehicle) {
        crate::vehicle_setup::config_for_vehicle(vehicle)
    } else {
        crate::world::regional_mixed_room::palm_vehicle_config(vehicle)
    }
    .filter(|c| c.wheeled_ground() && !c.motorcycle)
    .ok_or("Unsupported running gear.")?;
    let valid = |value: &Value, keys: &[&str]| value.as_object().is_some_and(|map|
        map.len() == keys.len() && keys.iter().all(|key| map.contains_key(*key)));
    let mut request = setup["ride"].clone();
    let fields = ["height","spring","compression","rebound","front","rear"];
    if !valid(setup, &["ride","tires","setting","stages"])
        || !valid(&request, &fields)
        || !valid(&setup["stages"], &["tires","suspension"])
        || !setup["tires"].is_object() || !setup["tires"]["compound"].is_string()
        || !setup["tires"]["front"].is_i64() || !setup["tires"]["rear"].is_i64()
        || !fields.iter().all(|key| request[*key].as_i64().is_some_and(|n| (-2..=2).contains(&n)))
        || !["tires","suspension"].iter().all(|key| setup["stages"][*key].as_u64().is_some_and(|n| n <= 3))
    {
        return Err("Invalid running gear.".into());
    }
    let matches = |values: [i64; 6]| fields.iter().zip(values)
        .all(|(key, value)| request[*key].as_i64() == Some(value));
    let kit = match setup["setting"].as_str() {
        None if setup["setting"].is_null() => None,
        Some("stock") if matches([0;6]) => None,
        Some("sport") if matches([-2,2,1,2,1,0]) => Some("springs"),
        Some("street") if matches([-1,1,1,2,1,0]) => Some("springs"),
        Some(mode @ ("aired" | "low" | "cruise" | "lift")) => {
            request["air_preset"] = json!(mode);
            Some("air")
        }
        Some(mode @ ("level" | "front" | "rear" | "left" | "right")) => {
            request["hydraulic_preset"] = json!(mode);
            Some("hydraulic")
        }
        _ => return Err("Invalid suspension kit.".into()),
    };
    request["stages"] = setup["stages"].clone();
    request["tire_setup"] = setup["tires"].clone();
    crate::vehicle_tuning::regional_ride(config, Some(&request))?;
    Ok(kit)
}

fn next_save(p: &Progression, vehicle: &str, value: &Value, full: bool) -> Result<(String, Value), String> {
    let mut setup = value["setup"].clone();
    let kit = checked_gear(vehicle, &setup)?;
    if !full && vehicle != crate::emergency_vehicle::AMBULANCE_ID {
        if !p.garage_vehicles().contains(vehicle) {
            return Err("Earn this vehicle before saving a build.".into());
        }
        if crate::hub::supports_vehicle(vehicle) && kit.is_some_and(|id|
            !p.garage_suspension.get(vehicle).is_some_and(|owned| owned.contains(id)))
        {
            // The free Dry Sport preset shares conventional detents with the
            // spring kit. Keep the rates without claiming paid hardware.
            if kit == Some("springs") {
                setup["setting"] = Value::Null;
            } else {
                return Err("Unlock that suspension kit first.".into());
            }
        }
    }
    let copy = p.running_gear_copy(vehicle);
    if value["garage_copy"].as_u64() != Some(u64::from(copy)) {
        return Err("Reopen the selected garage car.".into());
    }
    let key = format!("{vehicle}#{copy}");
    let prior = p.garage_gear.get(&key);
    let revision = prior.and_then(|v| v["revision"].as_u64()).unwrap_or(0);
    if let Some(saved) = prior.filter(|v| v["setup"] == setup) {
        return Ok((key, saved.clone()));
    }
    if value["revision"].as_u64() != Some(revision) {
        return Err("This setup changed on another device. Reopen the garage.".into());
    }
    let next = revision.checked_add(1).ok_or("Setup revision limit reached.")?;
    Ok((key, json!({"revision":next,"setup":setup})))
}

impl crate::vehicle_state::Vehicle {
    // Only a fresh departure can install new running gear. An exact retry
    // must preserve the live body's pose, damage, fuel and roadside pressure.
    pub(in crate::server) fn confirm_running_gear(&self, copy: u32, requested: &crate::vehicle_state::VehicleConfig)
        -> Result<(), String>
    {
        let current = &self.config;
        if self.tires.garage_copy != Some(copy)
            || current.tire_setup != requested.tire_setup
            || current.mu_base != requested.mu_base
            || current.hydraulic_preset != requested.hydraulic_preset
            || current.suspension_rest_length != requested.suspension_rest_length
            || current.suspension_max_length != requested.suspension_max_length
            || current.suspension_sag != requested.suspension_sag
            || current.suspension_damping_ratio != requested.suspension_damping_ratio
            || current.damper_scale != requested.damper_scale
            || current.pickup.map(|p| (p.droop_offset, p.helper_rate))
                != requested.pickup.map(|p| (p.droop_offset, p.helper_rate))
            || current.arb_front != requested.arb_front || current.arb_rear != requested.arb_rear
        {
            return Err("A different car or setup is still active. Leave Free Drive, then choose Drive Out again.".into());
        }
        Ok(())
    }
}

impl Server {
    pub(in crate::server) async fn save_running_gear(&self, player: &str, value: &Value) -> Result<Value, String> {
        let owner = self.actor(player).await?;
        let slot = value["character_slot_id"].as_str().ok_or("Choose a character.")?;
        let vehicle = value["vehicle"].as_str().ok_or("Choose a vehicle.")?;
        let mut data = self.data.lock().await;
        let profile = data.profile(&owner)?;
        if !self.player_accounts_enabled() || profile.account.is_none()
            || profile.active_character.as_deref() != Some(slot) || !profile.characters.contains_key(slot)
            || (!crate::hub::supports_vehicle(vehicle) && (!self.private_staging || !self.staging_craft_available(vehicle)))
        {
            return Err("Open this character's garage before saving.".into());
        }
        let p = &profile.progression;
        let (key, saved) = next_save(p, vehicle, value, self.full_garage(player, profile))?;
        let receipt = json!({"character_slot_id":slot,"key":key,"revision":saved["revision"]});
        if p.garage_gear.get(&key) != Some(&saved) {
            let previous = data.clone();
            data.profiles.get_mut(&owner).ok_or("Profile unavailable.")?
                .progression.garage_gear.insert(key, saved);
            drop(data);
            self.commit(previous).await?;
        }
        Ok(receipt)
    }
}

#[test]
fn coast_garage_gear_round_trip_is_private_bounded_and_copy_specific() {
    let mut p = Progression::default();
    let mut request = json!({"revision":0,"garage_copy":1,"setup":{
        "setting":null, "ride":{"height":2,"spring":-2,"compression":-1,"rebound":1,"front":-1,"rear":-1},
        "tires":{"compound":"mud","front":0,"rear":0,"pressure":-1,"sidewall":1,"width":1},
        "stages":{"tires":0,"suspension":0}
    }});
    for id in ["stage-garbage-truck", "stage-heavy-truck-01", "stage-heavy-truck-03"] {
        assert!(checked_gear(id, &request["setup"]).is_ok(), "{id}");
    }
    let save = |p:&Progression, request:&Value| next_save(p,"brz",request,true);
    let (key, saved) = save(&p,&request).unwrap();
    assert_eq!(key, "brz#1");
    p.garage_gear.insert(key.clone(),saved.clone());
    let restored:Progression = serde_json::from_value(json!(p)).unwrap();
    assert_eq!(save(&restored,&request).unwrap().1,saved);
    assert_eq!(restored.garage_revision,0);
    assert!(restored.view().get("garage_gear").is_none());
    request["setup"]["ride"]["height"] = json!(1);
    assert!(save(&restored,&request).is_err());
    request["revision"] = json!(1);
    assert_eq!(save(&restored,&request).unwrap().1["revision"],2);
    request["garage_copy"] = json!(2);
    assert!(save(&restored,&request).is_err());
    request["garage_copy"] = json!(1);
    request["setup"]["tires"]["pressure"] = json!(-3);
    assert!(save(&restored,&request).is_err());
    request["setup"]["tires"]["pressure"] = json!(-1);
    request["setup"]["stages"]["turbo"] = json!(1);
    assert!(save(&restored,&request).is_err());
}

#[test]
fn regional_work_fleet_valley_32_gear_requires_an_owned_active_copy() {
    check_owned_service_gear(crate::vehicle_setup::VALLEY_32, 16_000);
}

#[test]
fn regional_work_fleet_ambulance_gears_require_their_own_active_copy() {
    check_owned_service_gear("review-vito-ambulance", 16_000);
    check_owned_service_gear("review-shvan-92", 8_000);
}

#[test]
fn regional_work_fleet_s730_gear_requires_an_owned_active_copy() {
    check_owned_service_gear(crate::vehicle_setup::S730, 28_000);
}

#[test]
fn regional_work_fleet_tactical_44_gear_requires_an_owned_active_copy() {
    check_owned_service_gear(crate::vehicle_setup::TACTICAL_44, 28_000);
}

#[cfg(test)]
fn check_owned_service_gear(id: &str, price: u64) {
    use crate::alpha::collection::{Kind, Order};
    let mut p = Progression::default();
    let mut request = json!({"garage_copy":1, "revision":0, "setup":{
        "setting":null, "ride":{"height":1,"spring":0,"compression":1,"rebound":0,"front":0,"rear":0},
        "tires":{"compound":"all-terrain","front":0,"rear":0},
        "stages":{"tires":0,"suspension":0}
    }});
    assert!(next_save(&p, id, &request, false).is_err());
    p.cash = price * 2;
    for number in 1..=2 {
        let order = Order {
            kind: Kind::Buy, vehicle: id.into(), number, avb: price, veyrite: 0,
            revision: p.garage_revision, cosmetics: p.cosmetics_revision,
        };
        assert!(p.garage_order(&order).unwrap());
    }
    let (key, saved) = next_save(&p, id, &request, false).unwrap();
    assert_eq!(key, format!("{id}#1"));
    p.garage_gear.insert(key, saved.clone());
    let p: Progression = serde_json::from_value(json!(p)).unwrap();
    assert_eq!(next_save(&p, id, &request, false).unwrap().1, saved);
    assert!(p.view().get("garage_gear").is_none());
    request["garage_copy"] = json!(2);
    assert!(next_save(&p, id, &request, false).is_err());
    request["garage_copy"] = json!(1);
    request["setup"]["ride"]["height"] = json!(2);
    assert!(next_save(&p, id, &request, false).is_err()); // stale revision
    request["revision"] = saved["revision"].clone();
    assert!(next_save(&p, id, &request, false).is_ok());
    for field in ["engine_force", "wheel_radius", "beacon", "role"] {
        let mut forged = request.clone();
        forged["setup"][field] = json!(true);
        assert!(next_save(&p, id, &forged, false).is_err());
    }
}
