//! One shared Inez delivery. All mutations use the existing serialized control
//! plane and commit(previous); clients send intent, never progress or money.
use super::*;
use crate::harbor_delivery::{self as delivery, Cargo, Definition, Receipt, SharedShipment, Turn};

pub(super) fn pallet_revision(profile: &Profile, world: usize) -> Option<&str> {
    let progress = &profile.progression;
    let career = &progress.harbor_delivery;
    let cargo = career.cargo.as_ref()?;
    (career.receipt.is_none() && cargo.world_id == world
        && progress.uri_loan.as_ref()?.vehicle_id == "sierra")
        .then_some(cargo.revision.as_str())
}

pub(super) fn view(data: &SocialData, profile: &Profile, player: &str, world: usize, definition: &Definition, now: u64) -> Value {
    // Display only committed availability. An elapsed timestamp is not proof
    // that the respawn transaction succeeded (including on a read request).
    let initial = SharedShipment::default();
    let shared = data.harbor_shipments.get(&world).unwrap_or(&initial);
    let career = &profile.progression.harbor_delivery;
    let turn = shared.turn.as_ref();
    json!({
        "id":delivery::QUEST_ID, "career_id":profile.career_id(), "world_id":world,
        "revision":definition.revision, "sequence":shared.sequence, "server_now":now,
        "stage":career.stage(world, &definition.revision), "cash":profile.progression.cash,
        "reward":delivery::REWARD,
        "pallet_kg":(pallet_revision(profile, world) == Some(definition.revision.as_str()))
            .then_some(delivery::PALLET_KG),
        "route_changed":career.receipt.is_none() && career.cargo.as_ref()
            .is_some_and(|cargo| cargo.world_id != world || cargo.revision != definition.revision),
        "npc":{
            "id":"inez", "anchor_id":delivery::NPC_ANCHOR, "position":definition.npc,
            "yaw":definition.npc_yaw, "reach":delivery::REACH,
            "busy":turn.is_some(), "owned":turn.is_some_and(|turn| turn.player == player && turn.career == profile.career_id()),
            "available_at":turn.map_or(0, |turn| turn.expires),
            "retry_at":shared.turn_cooldowns.get(profile.career_id()).copied().unwrap_or(0)
        },
        "shipment":{
            "anchor_id":delivery::SHIPMENT_ANCHOR, "position":definition.shipment,
            "generation":shared.generation, "available_at":shared.available_at,
            "available":shared.available_at == 0, "reach":delivery::REACH
        }
    })
}

impl Server {
    /// Bind the admitted authored bundle before its first personalized view.
    /// A new publication keeps the resource deadline and career receipt, but
    /// advances the room sequence so delayed old-map responses cannot win.
    pub(super) async fn bind_quest_world(&self, world: usize, definition: &Definition) -> Result<(), String> {
        let mut data = self.data.lock().await;
        if !data.worlds.get(&world).is_some_and(World::is_garage_hub)
            || data.harbor_shipments.get(&world).is_some_and(|shared| shared.revision == definition.revision) {
            return Ok(());
        }
        let previous = data.clone();
        let shared = data.harbor_shipments.entry(world).or_default();
        shared.revision.clone_from(&definition.revision);
        shared.release_turn(timestamp());
        shared.bump();
        drop(data);
        self.commit(previous).await
    }

    async fn quest_view_for(&self, player: &str) -> Result<Value, String> {
        let client = self.connections.lock().await.get(player).cloned().ok_or("The connection closed.")?;
        let actor = client.profile_id.as_deref().ok_or("Choose a player profile first.")?;
        let Some(world) = client.world_id else { return Ok(Value::Null); };
        if !self.data.lock().await.worlds.get(&world).is_some_and(World::is_garage_hub) {
            return Ok(Value::Null);
        }
        let runtime = self.runtimes.lock().await.get(&world).cloned();
        let Some(runtime) = runtime else { return Ok(Value::Null); };
        let definition = {
            let room = runtime.lock().await;
            if !room.game.clients.contains_key(player) { return Ok(Value::Null); }
            room.quest_definition()
        };
        let Some(definition) = definition else { return Ok(Value::Null); };
        let data = self.data.lock().await;
        Ok(view(&data, data.profile(actor)?, player, world, &definition, timestamp()))
    }

    pub(super) async fn handle_quest(&self, player: &str, action: &str, value: &Value) -> Result<Value, String> {
        if action == "quest_get" { return Ok(json!({"quest":self.quest_view_for(player).await?})); }
        let client = self.connections.lock().await.get(player).cloned().ok_or("The connection closed.")?;
        let actor = client.profile_id.as_deref().ok_or("Choose a player profile first.")?;
        let world = client.world_id.ok_or("Join Harbor Gate before starting Inez's delivery.")?;
        if !self.data.lock().await.worlds.get(&world).is_some_and(World::is_garage_hub) {
            return Err("Inez's delivery is available in the shared Harbor Gate world.".into());
        }
        let runtime = self.runtimes.lock().await.get(&world).cloned().ok_or("This world is unavailable.")?;
        let room = runtime.lock().await;
        if room.game.room_id != world || !room.game.clients.contains_key(player) {
            return Err("Join Harbor Gate before interacting.".into());
        }
        let definition = room.quest_definition().ok_or("The published delivery route is unavailable.")?;
        if value.get("world_id").and_then(Value::as_u64) != Some(world as u64)
            || value.get("revision").and_then(Value::as_str) != Some(definition.revision.as_str()) {
            return Err("The delivery location changed. Refresh the objective before trying again.".into());
        }

        let mut data = self.data.lock().await;
        let profile = data.profile(actor)?;
        let career_id = profile.career_id().to_string();
        let mut progression = profile.progression.clone();
        let career = &progression.harbor_delivery;
        // Repeated accepted outcomes are reads. They need no new NPC lease and
        // cannot consume a second shipment, even after an acknowledgement loss.
        let already_applied = career.receipt.is_some() && matches!(action, "quest_accept" | "quest_collect" | "quest_deliver")
            || action == "quest_accept" && career.attempt.is_some()
            || action == "quest_collect" && career.stage(world, &definition.revision) == "deliver";
        if already_applied {
            return Ok(json!({"quest":view(&data, profile, player, world, &definition, timestamp())}));
        }
        // Earlier saved staff layouts can still run the existing Inez job.
        // Never require an NPC that is absent from the admitted content bundle.
        if action == "quest_accept" && career.attempt.is_none() && progression.uri_loan.is_none()
            && room.uri_definition().is_some() {
            return Err("Meet Uri at AVENSKY TECH and accept the shop car keys before starting Inez's delivery.".into());
        }
        if matches!(action, "quest_accept" | "quest_collect" | "quest_deliver")
            && let Some(loan) = &progression.uri_loan {
            if room.game.entities.get(player).and_then(|entity|entity.vehicle_id.as_deref()) != Some(loan.vehicle_id.as_str())
                || !room.physics.vehicles.contains_key(player) {
                return Err(format!("Use Uri's borrowed {} for this delivery. Select it in the garage and return.", loan.vehicle_id.to_uppercase()));
            }
        }
        if action != "quest_cancel" {
            room.validate_quest_reach(player, world,
                if action == "quest_collect" { definition.shipment } else { definition.npc })?;
        }
        // Do not hold the physics room while the durable database commit runs.
        drop(room);
        let now = timestamp();
        let mut shared = data.harbor_shipments.get(&world).cloned().unwrap_or_default();
        shared.advance(now);
        if shared.revision != definition.revision {
            shared.revision.clone_from(&definition.revision);
            shared.release_turn(now);
            shared.bump();
        }
        // New published geometry resumes an unfinished job at collection.
        // Its old cargo never authorizes an event in another map revision.
        if progression.harbor_delivery.receipt.is_none()
            && progression.harbor_delivery.cargo.as_ref().is_some_and(|c| c.world_id != world || c.revision != definition.revision) {
            progression.harbor_delivery.cargo = None;
        }
        let owns_turn = shared.turn.as_ref().is_some_and(|turn| turn.player == player && turn.career == career_id);
        match action {
            "quest_talk" => {
                if let Some(turn) = &shared.turn {
                    if turn.player != player || turn.career != career_id {
                        return Err("Inez is talking with another driver. Wait for her next opening.".into());
                    }
                    // Repeated Talk does not extend the 15-second turn.
                    return Ok(json!({"quest":view(&data, data.profile(actor)?, player, world, &definition, now)}));
                }
                if shared.turn_cooldowns.get(&career_id).is_some_and(|until| *until > now) {
                    return Err("Give the next driver a moment before speaking with Inez again.".into());
                }
                shared.turn = Some(Turn { player: player.into(), career: career_id, expires: now + delivery::TURN_SECONDS });
            }
            "quest_accept" => {
                if !owns_turn { return Err("Speak with Inez before accepting the delivery.".into()); }
                progression.harbor_delivery.attempt = Some(id());
                shared.release_turn(now);
            }
            "quest_collect" => {
                if progression.harbor_delivery.attempt.is_none() {
                    return Err("Speak with Inez and accept the delivery first.".into());
                }
                if shared.available_at != 0 {
                    return Err("Another driver collected this shipment. The next one arrives after the shared wait.".into());
                }
                if value.get("generation").and_then(Value::as_u64) != Some(shared.generation) {
                    return Err("That shipment is no longer available. Refresh the objective for the current arrival.".into());
                }
                progression.harbor_delivery.cargo = Some(Cargo {
                    world_id: world, revision: definition.revision.clone(), generation: shared.generation,
                });
                shared.available_at = now + delivery::RESPAWN_SECONDS;
            }
            "quest_deliver" => {
                if !owns_turn { return Err("Speak with Inez before handing over the shipment.".into()); }
                let cargo = progression.harbor_delivery.cargo.as_ref().ok_or("Collect the shared shipment first.")?;
                let attempt = progression.harbor_delivery.attempt.as_ref().ok_or("Accept Inez's delivery first.")?;
                progression.cash = progression.cash.checked_add(delivery::REWARD).ok_or("The AvenBits balance is full.")?;
                progression.harbor_delivery.receipt = Some(Receipt {
                    key: delivery::REWARD_KEY.into(), attempt: attempt.clone(), world_id: cargo.world_id,
                    revision: cargo.revision.clone(), generation: cargo.generation,
                    amount: delivery::REWARD, committed_at: now,
                });
                progression.harbor_delivery.cargo = None;
                shared.release_turn(now);
            }
            "quest_cancel" => {
                if owns_turn { shared.release_turn(now); }
                else { return Ok(json!({"quest":view(&data, data.profile(actor)?, player, world, &definition, now)})); }
            }
            _ => return Err("Unknown delivery action.".into()),
        }
        shared.bump();
        let previous = data.clone();
        if action == "quest_deliver" && progression.uri_loan.is_some() {
            if let Some(uri) = data.uri_encounters.get_mut(&world) { uri.bump(); }
        }
        data.profiles.get_mut(actor).expect("validated profile").progression = progression;
        data.harbor_shipments.insert(world, shared);
        let loaded = pallet_revision(data.profile(actor)?, world) == Some(definition.revision.as_str());
        drop(data);
        self.commit(previous).await?;
        // Apply only durable changes. Failed commits leave the body untouched.
        {
            let mut room = runtime.lock().await;
            let active = loaded && room.physics.map_revision() == Some(definition.revision.as_str());
            room.physics.set_delivery_pallet(player, active);
        }
        self.publish().await;
        Ok(json!({"quest":self.quest_view_for(player).await?}))
    }

    /// Called with operations held by the existing departure/disconnect path.
    pub(super) async fn release_quest_turn(&self, player: &str) {
        let mut data = self.data.lock().await;
        if !data.harbor_shipments.values().any(|shared| shared.turn.as_ref().is_some_and(|turn| turn.player == player))
            && !data.uri_encounters.values().any(|shared| shared.turn.as_ref().is_some_and(|turn| turn.player == player)) { return; }
        let previous = data.clone();
        for shared in data.harbor_shipments.values_mut() {
            if shared.turn.as_ref().is_some_and(|turn| turn.player == player) { shared.release_turn(timestamp()); }
        }
        for shared in data.uri_encounters.values_mut() {
            if shared.turn.as_ref().is_some_and(|turn| turn.player == player) { shared.release(timestamp()); }
        }
        drop(data);
        if let Err(error) = self.commit(previous).await {
            // A failed release can delay another visitor only until lease expiry.
            eprintln!("[quest] Could not release the conversation turn: {error}");
        }
    }

    pub async fn maintain_quests(&self) {
        let Ok(_operation) = self.operations.try_lock() else { return; };
        self.advance_quests(timestamp()).await;
    }

    pub(super) async fn advance_quests(&self, now: u64) {
        let mut data = self.data.lock().await;
        let due = data.harbor_shipments.values().any(|shared|
            shared.available_at != 0 && shared.available_at <= now
            || shared.turn.as_ref().is_some_and(|turn| turn.expires <= now)
            || shared.turn_cooldowns.values().any(|until| *until <= now))
            || data.uri_encounters.values().any(|shared| shared.due(now));
        if !due { return; }
        let previous = data.clone();
        for shared in data.harbor_shipments.values_mut() { shared.advance(now); }
        for shared in data.uri_encounters.values_mut() { shared.advance(now); }
        drop(data);
        if self.commit(previous).await.is_ok() { self.publish().await; }
    }
}
