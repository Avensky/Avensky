//! Read-only release identity for the authenticated player's normal staging room.
use super::*;

impl Server {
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
        Ok(json!({
            "world_id": world, "map": "binational_practice", "map_revision": revision,
            "main_world_id": data.authored.main_world, "native": native,
            "profile_id": actor, "career_id": profile.career_id()
        }))
    }
}
