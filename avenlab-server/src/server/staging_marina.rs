use super::*;

// Kept in the saved system map only. A later startup leaves deliberate removals alone.
const HELD_MOORINGS: &str = "staging_marina_unregistered_moorings";
const MOORINGS_KEY: &str = "staging_marina_moorings_revision";

impl World {
    pub(super) fn regional_flight_practice(&self) -> bool {
        self.map == "binational_practice" && self.mode == Some(crate::alpha::Mode::Sandbox)
    }
}

pub(super) fn collection_enabled() -> Result<bool, serde_json::Error> {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Marina {
        collection_enabled: bool,
    }
    let marina: Marina = serde_json::from_str(include_str!("../assets/staging-marina-layout.json"))?;
    Ok(marina.collection_enabled)
}

fn collection_piece(id: &str) -> bool {
    id.starts_with("stage-marina-")
}

fn collection_mooring(row: &Value) -> bool {
    row["piece"].as_str().is_some_and(collection_piece)
}

impl Server {
    pub(super) fn staging_craft_available(&self, id: &str) -> bool {
        self.marina_collection_enabled || !collection_piece(id)
    }

    /// Install the shared staging playtest as a durable saved world. Allocate
    /// once through the normal world ID registry and keep user worlds intact.
    pub(crate) async fn ensure_staging_marina(&self) -> Result<(), String> {
        if !self.private_staging {
            return Ok(());
        }
        let mut data = self.data.lock().await;
        let capacity = crate::career_course::race_capacity("harbor_loop");
        if let Some(world) = data.worlds.values().find(|world| world.is_staging_marina()) {
            let world_id = world.id;
            let saved = data.authored.documents.get(&world_id)
                .ok_or("The saved Harbor Flight & Marina document is missing.")?;
            let installed = saved[MOORINGS_KEY].as_u64().unwrap_or(0);
            let target = if self.marina_collection_enabled { 2 } else { 1 };
            let needs_moorings = installed < target
                || (!self.marina_collection_enabled && (installed == 2 || saved
                    .pointer("/authored_layout/objects").and_then(Value::as_array)
                    .is_some_and(|rows| rows.iter().any(collection_mooring))));
            let needs_course = crate::career_course::needs_install(saved);
            if !needs_moorings && !needs_course && world.max_players >= capacity { return Ok(()); }
            let previous = data.clone();
            if needs_moorings || needs_course {
                let mut updated = saved.clone();
                if needs_course { crate::career_course::install(&mut updated)?; }
                if needs_moorings {
                    install_moorings(&mut updated, &marina_fragment()?, self.marina_collection_enabled)?;
                } else {
                    validate_marina(&updated)?;
                }
                data.authored.documents.insert(world_id, updated);
            }
            if let Some(world) = data.worlds.get_mut(&world_id) {
                world.max_players = world.max_players.max(capacity);
            }
            drop(data);
            return self.commit(previous).await;
        }
        if data.worlds.len() >= 256 {
            return Err("No saved world slot is available for Harbor Flight & Marina.".into());
        }
        let previous = data.clone();
        let document = marina_document(self.marina_collection_enabled)?;
        let world_id = data.next_world;
        data.next_world += 1;
        data.worlds.insert(
            world_id,
            World {
                id: world_id,
                name: STAGING_MARINA_NAME.into(),
                map: "harbor_loop".into(),
                owner_id: None,
                listed: true,
                max_players: capacity,
                password_hash: None,
                invite_code: id(),
                mode: None,
                tire_thermals: false,
            },
        );
        data.authored.documents.insert(world_id, document);
        drop(data);
        self.commit(previous).await?;
        println!("Saved private staging world {STAGING_MARINA_NAME} ({world_id})");
        Ok(())
    }

    pub(super) async fn change_kayak_seat(&self, player: &str, request: &Value, board: bool) -> Result<Value, String> {
        if !self.private_staging || !self.marina_collection_enabled { return Err("Kayak seats are available in the staging marina.".into()); }
        self.actor(player).await?;
        let connection = self.connections.lock().await.get(player).cloned().ok_or("Connection closed.")?;
        let world_id = connection.world_id.filter(|id| request["world_id"].as_u64() == Some(*id as u64))
            .ok_or("Join Harbor Flight & Marina to change kayak seats.")?;
        if !self.data.lock().await.worlds.get(&world_id).is_some_and(World::is_staging_marina) {
            return Err("Kayak seats are available in Harbor Flight & Marina.".into());
        }
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        if board {
            let helm = request["helm"].as_str().ok_or("Choose a nearby tandem kayak.")?;
            room.board_kayak(player, helm)?;
        } else if !room.game.kayak_bows.values().any(|bow| bow == player) {
            return Err("You are not in a bow seat.".into());
        } else {
            room.clear_kayak_seat(player);
        }
        connection.input_tx.send_replace(None);
        Ok(json!({"world_id":world_id,"boarded":board}))
    }

    pub(super) async fn select_staging_craft(
        &self,
        player: &str,
        request: &Value,
    ) -> Result<Value, String> {
        if !self.private_staging {
            return Err("The fleet is available in private staging.".into());
        }
        let actor = self.actor(player).await?;
        let connection = self
            .connections
            .lock()
            .await
            .get(player)
            .cloned()
            .ok_or("Your connection closed.")?;
        let world_id = request["world_id"]
            .as_u64()
            .and_then(|id| usize::try_from(id).ok())
            .filter(|id| Some(*id) == connection.world_id)
            .ok_or("Join your fleet world before choosing a craft.")?;
        let requested = request["vehicle"].as_str().ok_or("Choose a fleet craft.")?;
        let (regional, work, claim, copy) = {
            let data = self.data.lock().await;
            let world = data.worlds.get(&world_id).ok_or("Fleet world closed.")?;
            let work = world.mode.is_none() && world.map == "binational_practice"
                && data.authored.main_world == Some(world_id) && data.regional_entry() == Some(world_id);
            // The EMS fleet trial is temporary access, not a
            // title, reward, or client-selected role. Never route this trial
            // through a fallback world or an unsigned/characterless session.
            if requested == crate::emergency_vehicle::AMBULANCE_ID && work {
                let profile = data.profile(&actor)?;
                if !self.player_accounts_enabled() || profile.account.is_none()
                    || profile.active_character.as_ref().is_none_or(|id| !profile.characters.contains_key(id))
                {
                    return Err("Choose a signed-in character for the ambulance trial.".into());
                }
            }
            if work && (connection.staging_session.as_deref().is_none_or(str::is_empty)
                || request.get("garage_departure").is_some_and(|v| v.as_str().is_none_or(str::is_empty))
                || connection.garage_departure.as_deref() != request["garage_departure"].as_str()
                || !crate::world::regional_mixed_room::palm_vehicle(requested)
                || request.get("suspension").is_some_and(|ride| !regional_suspension_fields(requested, ride))
                || request.as_object().is_none_or(|fields| fields.keys().any(|key|
                    !matches!(key.as_str(), "type" | "action" | "request_id" | "world_id" | "vehicle" | "garage_departure" | "garage_start" | "suspension"))))
            {
                return Err("Choose a stock Free Drive vehicle from your signed-in Garage.".into());
            }
            if work && requested != crate::emergency_vehicle::AMBULANCE_ID
                && (requested == "stage-supra-1998" || request.get("suspension").is_some())
            {
                let driver = data.profile(&actor)?;
                if (self.player_accounts_enabled() || driver.account.is_some()) && !self.full_garage(player, driver)
                    && !driver.progression.garage_vehicles().contains(requested)
                {
                    return Err("Choose a vehicle you own for Free Drive.".into());
                }
            }
            // An older client cannot accidentally start a Palm trial here,
            // and a stale home request must never launch at the marina.
            if (work && !matches!(request["garage_start"].as_str(), Some("home" | "continue"))) || (!work && request.get("garage_start").is_some()) {
                return Err("Choose Drive Out from the current Vehicle menu to start at home.".into());
            }
            if !work && matches!(requested, "review-miata-mx5-base" | "review-civic-ek9-spoon" | "review-wrx-sti-sti") {
                return Err("Choose Drive Out from your normal regional home garage.".into());
            }
            if !work && !world.is_staging_marina() && !world.regional_flight_practice() {
                return Err("Choose Harbor Flight & Marina or the regional practice world.".into());
            }
            let regional = work || world.regional_flight_practice();
            let claim = if regional {
                None
            } else {
                super::marina_hauling::active_claim(data.profile(&actor)?, player)
            };
            let copy = if work { Some(data.profile(&actor)?.progression.running_gear_copy(requested)) } else { None };
            (regional, work, claim, copy)
        };
        if !self.staging_craft_available(requested) {
            return Err("Choose an installed marina craft.".into());
        }
        let mut config = if work {
            crate::world::regional_mixed_room::palm_vehicle_config(requested)
        } else {
            crate::vehicle_setup::staging_fleet_config(requested)
        }.ok_or("Choose an available fleet vehicle.")?;
        // Validate the ride before any world changes. The independent trial
        // bottle policy below still owns capacity, refill and retained seats.
        if let Some(ride) = request.get("suspension") {
            config = if work {
                crate::vehicle_tuning::regional_ride(config, Some(ride))?
            } else {
                trial_suspension(requested, config, ride)?
            };
        }
        let bottle = trial_bottle_capacity(requested, request);
        if let Some(seconds) = bottle {
            config.resources.nos_seconds = seconds;
        }
        let runway = if regional && config.wheeled_ground() {
            // Existing road_transfer_pose validates support, occupancy and coast hazards.
            // Machines that need a shared work site belong at the marina.
            if crate::physics::construction::is_construction_vehicle(requested)
                || request.get("runway_id").is_some() {
                return Err("Choose a road vehicle without a runway or use the marina work site.".into());
            }
            None
        } else if regional && requested == crate::naval::REGIONAL_RIB {
            if request.get("runway_id").is_some() { return Err("Launch the Harbor RIB from its marina berth.".into()); }
            None
        } else if regional {
            if !config.is_aircraft() { return Err("Choose a road vehicle, regional aircraft or the Harbor RIB.".into()); }
            Some(request["runway_id"].as_str().filter(|id| matches!(*id,
                "regional-runway-san" | "regional-runway-myf" | "regional-runway-sdm" | "regional-runway-tij"))
                .ok_or("Select a regional departure runway.")?)
        } else { None };
        let runtime = self.runtime(player).await?;
        let driver = self.saved_driver(player).await;
        let character = self.saved_character(player).await;
        let mut room = runtime.lock().await;
        if room.club.team_race.as_ref().is_some_and(|heat| heat.holds_grid(player) || heat.driving(player)) {
            return Err("Finish or leave your team race before changing vehicles.".into());
        }
        if work && (room.game.room_id != world_id || !room.game.clients.contains_key(player)
            || room.mixed_live.is_none() || room.physics.combat_allowed() || room.round.is_some())
        {
            return Err("Enter the current Free Drive installation first.".into());
        }
        room.physics.check_construction_claim(player, requested)?;
        let entity = room
            .game
            .entities
            .get(player)
            .ok_or("Join the marina before spawning.")?;
        if runway.is_none() && entity.vehicle_id.as_deref() == Some(requested)
            && let Some(car) = room.physics.vehicles.get(player)
        {
            if let Some(copy) = copy { car.confirm_running_gear(copy, &config)?; }
            if let Some(claim) = claim { room.physics.claim_haul(claim); }
            // Changing the mount on a retained car must not reset the vehicle
            // or refill its gauges. A reinstalled empty bottle needs service.
            if let Some(capacity) = bottle {
                let room = &mut *room;
                if let Some(car) = room.physics.vehicles.get_mut(player) {
                    if change_trial_bottle(car, capacity) {
                        room.game.broadcast_vehicle_config(player, car);
                    }
                }
            }
            let mut reply = json!({"world_id":world_id,"vehicle":requested});
            if work {
                reply["garage_origin"] = json!("retained");
                reply["walking"] = json!(room.hub_walking(player));
            }
            return Ok(reply);
        }
        let team = entity.team;
        let mut reply = json!({"world_id":world_id,"vehicle":requested});
        let handle = if work {
            let site = {
                let data = self.data.lock().await;
                room.garage_site(&data, &actor, requested, request["garage_start"] == "continue")
            };
            let room = &mut *room;
            let (handle, origin) = match site {
                SpawnSite::Physical(arrival) => room.arrive_in_garage(player, requested, team.as_str(), config, &arrival)?,
                SpawnSite::Home(home) => room.mixed_live.as_mut().ok_or("Free Drive is unavailable.")?
                    .spawn_fitted_garage_vehicle(&mut room.physics, player, requested, team.as_str(), home, config)?,
                _ => return Err("The garage is unavailable.".into()),
            };
            reply["walking"] = json!(room.hub_walking(player));
            if let Some(car) = room.physics.vehicles.get_mut(player) { car.tires.garage_copy = copy; }
            reply["garage_origin"] = json!(origin);
            handle
        } else {
            room.physics.launch_staging_craft(player, requested, team.as_str(), config, runway)?
        };
        if bottle.is_some() {
            if let Some(car) = room.physics.vehicles.get_mut(player) {
                crate::vehicle_tuning::apply_bottle_fill(car, request);
            }
        }
        if let Some(claim) = claim.filter(|_| room.physics.hauling_operator(player)) {
            room.physics.claim_haul(claim);
        } else {
            room.physics.release_haul(player);
        }
        room.clear_kayak_seat(player);
        connection.input_tx.send_replace(None);
        if let Some(entity) = room.game.entities.get_mut(player) {
            entity.last_packet = None;
            entity.driver = Some(driver);
            entity.character = character.map(std::sync::Arc::new);
            entity.appearance = Default::default();
        }
        room.attach_spawned_vehicle(player, requested, handle);
        let _ = connection.tx.send(
            json!({"type":"vehicle_changed","player_id":player,"vehicle":requested}).to_string(),
        );
        Ok(reply)
    }
}

fn marina_fragment() -> Result<Value, String> {
    serde_json::from_str(include_str!("../assets/staging-marina-layout.json"))
        .map_err(|error| format!("Invalid staging marina definition: {error}"))
}

fn install_moorings(map: &mut Value, fragment: &Value, collection_enabled: bool) -> Result<(), String> {
    let installed = map[MOORINGS_KEY].as_u64().unwrap_or(0);
    // A rollback of a previously active catalog keeps the saved placements and deliberate removals.
    // Only authored_layout.objects creates colliders. Restore these exact rows if the catalog returns.
    let held = map.as_object_mut().and_then(|m| m.remove(HELD_MOORINGS));
    let objects = map.pointer_mut("/authored_layout/objects").and_then(Value::as_array_mut)
        .ok_or("The staging marina has no authored objects.")?;
    let target = if collection_enabled { 2 } else { 1 };
    for (revision, source) in [
        (1, &fragment["mooredObjects"]),
        (2, held.as_ref().unwrap_or(&fragment["collectionMoorings"])),
    ] {
        if installed >= revision || revision > target {
            continue;
        }
        for mooring in source.as_array().ok_or("Missing marina moorings.")? {
            let id = mooring["id"].as_str().ok_or("Missing marina mooring ID.")?;
            if !objects.iter().any(|object| object["id"] == id) {
                objects.push(mooring.clone());
            }
        }
    }
    if !collection_enabled {
        let had_collection = held.is_some() || installed >= 2 || objects.iter().any(collection_mooring);
        let mut paused = held.and_then(|value| value.as_array().cloned()).unwrap_or_default();
        objects.retain(|object| {
            if collection_mooring(object) {
                paused.retain(|stored| stored["id"] != object["id"]);
                paused.push(object.clone());
                return false;
            }
            true
        });
        if had_collection {
            map[HELD_MOORINGS] = Value::Array(paused);
        }
    }
    validate_marina(map)?;
    map[MOORINGS_KEY] = json!(target);
    Ok(())
}

fn validate_marina(map: &Value) -> Result<(), String> {
    let definition = serde_json::from_value(map.clone()).map_err(|error| format!("Invalid staging marina: {error}"))?;
    crate::world::block_colliders::validate_block_collider_file(definition)
        .map(|_| ())
        .map_err(|error| format!("Invalid staging marina: {error}"))
}

fn marina_document(collection_enabled: bool) -> Result<Value, String> {
    let invalid =
        |_: serde_json::Error| "The staging marina map definition is invalid.".to_string();
    let mut map: Value =
        serde_json::from_str(include_str!("../assets/blocks/harbor_loop_colliders.json"))
            .map_err(invalid)?;
    let fragment = marina_fragment()?;
    let layout = &mut map["authored_layout"];
    let objects = layout["objects"]
        .as_array_mut()
        .ok_or("Harbor Loop has no authored layout.")?;
    if let Some(pad) = objects
        .iter_mut()
        .find(|object| object["id"] == "harbor-helipad")
    {
        pad["name"] = fragment["helipadLabel"].clone();
    }
    objects.extend(
        fragment["objects"]
            .as_array()
            .ok_or("The marina launch objects are missing.")?
            .iter()
            .cloned(),
    );
    layout["title"] = json!(STAGING_MARINA_NAME);
    crate::career_course::install(&mut map)?;
    install_moorings(&mut map, &fragment, collection_enabled)?;
    Ok(map)
}

#[cfg(test)]
#[path = "staging_fleet_tests.rs"]
mod fleet_tests;

// A regional fleet ticket can carry only running gear. The stock catalog
// still owns every engine, collision shape, landing valve and wheel mount.
fn regional_suspension_fields(id: &str, ride: &Value) -> bool {
    !crate::vehicle_setup::electra_glide::ids().any(|model| model == id)
        && ride.as_object().is_some_and(|fields| !fields.is_empty() && fields.keys().all(|key| {
            matches!(key.as_str(), "height" | "spring" | "compression" | "rebound" | "front" | "rear" | "tire_setup")
                || (id == "stage-supra-1998" && matches!(key.as_str(), "air_preset" | "hydraulic_preset"))
        }))
}

fn trial_suspension(id: &str, config: crate::vehicle_state::VehicleConfig, ride: &Value)
    -> Result<crate::vehicle_state::VehicleConfig, String>
{
    if id != "stage-supra-1998" || !ride.as_object().is_some_and(|fields| fields.keys().all(|key|
        matches!(key.as_str(), "height" | "spring" | "compression" | "rebound" | "front" | "rear"
            | "air_preset" | "hydraulic_preset" | "tire_setup")))
    {
        return Err("Unsupported fleet suspension.".into());
    }
    crate::vehicle_tuning::garage_ride(config, ride)
}

#[test]
fn trial_suspension_only_accepts_measured_chassis_and_road_settings() {
    let id = "stage-supra-1998";
    let base = crate::vehicle_setup::staging_fleet_config(id).unwrap();
    let air = json!({"air_preset":"aired","height":-1,"spring":-1,"rebound":1});
    let fitted = trial_suspension(id, base, &air).unwrap();
    assert!((base.nominal_chassis_y(0.) - fitted.nominal_chassis_y(0.) - 0.020).abs() < 1e-5);
    assert!(trial_suspension("stage-nissan-gt-r-black-edition", base, &air).is_err());
    let tires = json!({"tire_setup":{"compound":"rain"}});
    let wet = trial_suspension(id, base, &tires).unwrap();
    assert_eq!(wet.nominal_chassis_y(0.), base.nominal_chassis_y(0.));
    assert!(wet.tire_setup.grip(true, 1., 1.).0 > 1.);
    let mut combined = air;
    combined["tire_setup"] = tires["tire_setup"].clone();
    let custom = trial_suspension(id, base, &combined).unwrap();
    assert_eq!(custom.tire_setup, wet.tire_setup);
    assert_eq!(custom.nominal_chassis_y(0.), fitted.nominal_chassis_y(0.));
    for invalid in [json!({"tire_setup":{"front":-1}}), json!({"tire_setup":{"radius":0.5}}),
        json!({"spring":3}), json!({"stages":{"turbo":1}}), json!({"gearbox":"sport"}),
        json!({"nitrous_bottle":true}), json!({"height":-1,"air_preset":"aired"}), json!(null)] {
        assert!(trial_suspension(id, base, &invalid).is_err());
    }
}

// Only surveyed cargo areas accept a removable trial bottle. Leave
// independent vessel, aircraft and other trial resources unchanged.
fn trial_bottle_capacity(id: &str, request: &Value) -> Option<f32> {
    matches!(id, "stage-supra-1998" |
        "stage-nissan-gt-r-black-edition" |
        "stage-garbage-truck" |
        "stage-heavy-truck-01" |
        "stage-heavy-truck-02" |
        "stage-heavy-truck-03" |
        "stage-medium-truck" |
        "stage-van" |
        "stage-semi-truck-white-trailer").then(|| {
        if request.get("nitrous_bottle").and_then(Value::as_bool) == Some(true) {
            let compact = request.get("nitrous_compact").and_then(Value::as_bool) == Some(true);
            crate::powertrain::ROAD_RESOURCES.nos_seconds * if compact { 0.5 } else { 1.0 }
        } else {
            0.0
        }
    })
}

#[test]
fn trial_nitrous_requires_a_supported_car_and_an_explicit_bottle() {
    let car = "stage-supra-1998";
    for request in [json!({}), json!({"nitrous_bottle":false}), json!({"nitrous_bottle":"true"})] {
        assert_eq!(trial_bottle_capacity(car, &request), Some(0.0));
    }
    let fitted = json!({"nitrous_bottle":true});
    assert_eq!(trial_bottle_capacity(car, &fitted), Some(crate::powertrain::ROAD_RESOURCES.nos_seconds));
    assert_eq!(trial_bottle_capacity(car, &json!({"nitrous_bottle":true,"nitrous_compact":true})), Some(5.0));
    for id in [
        "stage-nissan-gt-r-black-edition",
        "stage-garbage-truck",
        "stage-heavy-truck-01",
        "stage-heavy-truck-02",
        "stage-heavy-truck-03",
        "stage-medium-truck",
        "stage-van",
        "stage-semi-truck-white-trailer",
    ] {
        assert_eq!(trial_bottle_capacity(id, &fitted), Some(10.0));
        assert_eq!(trial_bottle_capacity(id, &json!({})), Some(0.0));
    }
    for other in ["stage-city-bus", "stage-harbor-rib", "stage-unknown"] {
        assert_eq!(trial_bottle_capacity(other, &fitted), None);
    }
}

fn change_trial_bottle(car: &mut crate::vehicle_state::Vehicle, capacity: f32) -> bool {
    if car.config.resources.nos_seconds == capacity {
        return false;
    }
    car.config.resources.nos_seconds = capacity;
    car.powertrain.nos_remaining_s = 0.0;
    car.powertrain.boost_requested = false;
    car.powertrain.boost_active = false;
    true
}
