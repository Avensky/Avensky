use super::*;

impl Server {
    /// Install the shared staging playtest as a durable saved world. Allocate
    /// once through the normal world ID registry and keep user worlds intact.
    pub(crate) async fn ensure_staging_marina(&self) -> Result<(), String> {
        if !self.staging_marina_enabled {
            return Ok(());
        }
        let mut data = self.data.lock().await;
        if let Some(world) = data.worlds.values().find(|world| world.is_staging_marina()) {
            return if data.authored.documents.contains_key(&world.id) {
                Ok(())
            } else {
                Err("The saved Harbor Flight & Marina document is missing.".into())
            };
        }
        if data.worlds.len() >= 256 {
            return Err("No saved world slot is available for Harbor Flight & Marina.".into());
        }
        let previous = data.clone();
        let document = marina_document()?;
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
                max_players: 1,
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

    pub(super) async fn select_staging_craft(
        &self,
        player: &str,
        request: &Value,
    ) -> Result<Value, String> {
        if !self.staging_marina_enabled {
            return Err("The fleet is available in private staging.".into());
        }
        self.actor(player).await?;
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
            .ok_or("Join Harbor Flight & Marina before choosing a craft.")?;
        if !self
            .data
            .lock()
            .await
            .worlds
            .get(&world_id)
            .is_some_and(World::is_staging_marina)
        {
            return Err("The fleet is available in Harbor Flight & Marina.".into());
        }
        let requested = request["vehicle"].as_str().ok_or("Choose a fleet craft.")?;
        let config = crate::vehicle_setup::staging_fleet_config(requested)
            .ok_or("Choose a truck, aircraft, or vessel from the marina fleet.")?;
        let runtime = self.runtime(player).await?;
        let driver = self.saved_driver(player).await;
        let mut room = runtime.lock().await;
        let entity = room
            .game
            .entities
            .get(player)
            .ok_or("Join the marina before spawning.")?;
        if entity.vehicle_id.as_deref() == Some(requested)
            && room.physics.vehicles.contains_key(player)
        {
            return Ok(json!({"world_id":world_id,"vehicle":requested}));
        }
        let team = entity.team;
        let handle = room
            .physics
            .launch_staging_craft(player, requested, team.as_str(), config)?;
        connection.input_tx.send_replace(None);
        room.game.attach_body(player, handle);
        room.game.set_vehicle_id(player, requested);
        if let Some(entity) = room.game.entities.get_mut(player) {
            entity.last_packet = None;
            entity.driver = Some(driver);
            entity.appearance = Default::default();
        }
        let room = &mut *room;
        room.game
            .broadcast_vehicle_config(player, &room.physics.vehicles[player]);
        let _ = connection.tx.send(
            json!({"type":"vehicle_changed","player_id":player,"vehicle":requested}).to_string(),
        );
        Ok(json!({"world_id":world_id,"vehicle":requested}))
    }
}

fn marina_document() -> Result<Value, String> {
    let invalid =
        |_: serde_json::Error| "The staging marina map definition is invalid.".to_string();
    let mut map: Value =
        serde_json::from_str(include_str!("../assets/blocks/harbor_loop_colliders.json"))
            .map_err(invalid)?;
    let fragment: Value =
        serde_json::from_str(include_str!("../assets/staging-marina-layout.json"))
            .map_err(invalid)?;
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
    serde_json::from_value::<crate::world::block_colliders::BlockColliderFile>(map.clone())
        .map_err(invalid)?;
    Ok(map)
}

#[cfg(test)]
#[path = "staging_fleet_tests.rs"]
mod fleet_tests;
