//! Staging regional room startup and authenticated release identity.
use super::*;

impl Server {
    // Run before accepting connections. Only the operator's single pinned provider
    // can initialize an unassigned main world. Never choose by numeric room ID.
    pub(crate) async fn ensure_staging_regional_main(&self) -> Result<(), String> {
        if !self.private_staging || std::env::var_os("AVENLAB_STAGING_STRAND_DIR").is_some() {
            return Ok(());
        }
        let Some((dir, approved)) = crate::world::regional_mixed_room::configured()? else {
            return Ok(());
        };
        let Some(world) = self.data.lock().await.unassigned_regional_hub() else {
            return Ok(());
        };

        // Use the admission loader to verify the collision, assets and spawn support
        // before persisting the choice. Physics still starts on player admission.
        tokio::task::spawn_blocking(move || {
            crate::world::regional_mixed_room::open(&dir, &approved).map(drop)
        }).await.map_err(|_| "Regional room validation stopped.")??;

        let mut data = self.data.lock().await;
        if data.unassigned_regional_hub() != Some(world) {
            return Err("Regional selection changed during validation.".into());
        }
        let previous = data.clone();
        data.authored.main_world = Some(world);
        drop(data);
        self.commit(previous).await?;
        println!("[maps] Selected verified regional Free Drive world {world} as main.");
        Ok(())
    }

    // Called under the social operation lock. A development jump never joins
    // a room, deploys a car, changes the reset point or commits profile data.
    pub(super) async fn regional_teleport(&self, player: &str, request: &Value) -> Result<Value, String> {
        if !self.private_staging {
            return Err("Development points require private staging.".into());
        }
        let delivery = request["action"] == "regional_delivery";
        if request.as_object().is_none_or(|fields| fields.keys().any(|key|
            !matches!(key.as_str(), "type" | "action" | "request_id" | "world_id")
                && (delivery || !matches!(key.as_str(), "point" | "on_foot"))))
            || request.get("on_foot").is_some_and(|v| v != true)
            || request.get("type").is_some_and(|v| v != "social_request")
            || request.get("request_id").is_some_and(|v| !v.is_string())
        {
            return Err("Invalid development point request.".into());
        }
        let client = self.connections.lock().await.get(player).cloned().ok_or("Connection closed.")?;
        let actor = client.profile_id.as_deref().ok_or("Choose a player profile first.")?;
        let world = client.world_id.ok_or("Enter the regional world first.")?;
        if client.staging_session.as_deref().is_none_or(str::is_empty)
            || client.garage_departure.is_some() || request["world_id"].as_u64() != Some(world as u64)
        {
            return Err("Finish entering Free Drive from a signed-in staging garage first.".into());
        }
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        {
            let data = self.data.lock().await;
            data.profile(actor)?;
            if data.regional_entry() != Some(world) || data.authored.main_world != Some(world)
                || room.game.room_id != world || !room.game.clients.contains_key(player)
                || !data.worlds.get(&world).is_some_and(|w| w.mode.is_none() && w.map == "binational_practice")
            {
                return Err("Enter the current regional Free Drive world first.".into());
            }
        }
        if delivery {
            let stop = room.summon_parked(player)?;
            return Ok(json!({"world_id":world,"point":stop.point,"vehicle":stop.vehicle}));
        }
        let point = request["point"].as_str().ok_or("Choose a development point.")?;
        if request["on_foot"] == true {
            room.travel_on_foot(player, point)?;
            client.input_tx.send_replace(None);
            return Ok(json!({"teleported":true,"point":point,"on_foot":true}));
        }
        room.teleport_palm(player, point)?;
        client.input_tx.send_replace(None);
        Ok(json!({"teleported": true, "point": point}))
    }

    pub(super) async fn regional_installation(&self, player: &str, request: &Value) -> Result<Value, String> {
        if !self.private_staging {
            return Err("Installation checks require private staging.".into());
        }
        let client = self.connections.lock().await.get(player).cloned().ok_or("Connection closed.")?;
        if client.staging_session.is_none() {
            return Err("Sign in to the staging tester portal first.".into());
        }
        let actor = client.profile_id.ok_or("Choose a player profile first.")?;
        let world = client.world_id.ok_or("Enter the regional world first.")?;
        let runtime = self.runtime(player).await?;
        let room = runtime.lock().await;
        let data = self.data.lock().await;
        let profile = data.profile(&actor)?;
        if request["world_id"].as_u64() != Some(world as u64)
            || data.regional_entry() != Some(world) || room.game.room_id != world
            || !room.game.clients.contains_key(player)
            || !data.worlds.get(&world).is_some_and(|w| w.mode.is_none() && w.map == "binational_practice")
            || room.physics.active_map_id() != Some("binational_practice") {
            return Err("Enter the current regional Free Drive world first.".into());
        }
        let revision = room.physics.map_revision().ok_or("Map revision unavailable.")?;
        // Never substitute a client claim, map filename, saved layout or terrain
        // fallback for a receipt from the actual native collision runtime.
        let native = room.mixed_live.as_ref().map(|live| live.installation())
            .or_else(|| room.strand_live.as_ref().map(|live| live.installation()));
        let mut response = json!({
            "world_id": world, "map": "binational_practice", "map_revision": revision,
            "main_world_id": data.authored.main_world, "native": native,
            "profile_id": actor, "career_id": profile.career_id()
        });
        // The ordinary installation heartbeat stays small. Only an admitted
        // Free Drive client requesting its map receives this static overview.
        if request["road_overview"].as_bool() == Some(true)
            && let Some(roads) = room.mixed_live.as_ref().and_then(|live| live.road_overview())
        {
            response["road_overview"] = json!(roads);
        }
        Ok(response)
    }
}
