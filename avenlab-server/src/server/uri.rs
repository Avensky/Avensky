//! Shared, bounded Uri introduction using the same career/database as Inez.
use super::*;
use crate::{harbor_delivery::{REACH, TURN_SECONDS, Turn}, uri::{Definition, Handoff, Loan, Shared}};

pub(super) fn view(data: &SocialData, profile: &Profile, player: &str, world: usize, definition: &Definition, now: u64) -> Value {
    let initial = Shared::default();
    let shared = data.uri_encounters.get(&world).unwrap_or(&initial);
    let loan = profile.progression.uri_loan.as_ref();
    let delivery = &profile.progression.harbor_delivery;
    let stage = if loan.is_some() {
        if delivery.receipt.is_some() { "finished" } else { "loaned" }
    } else if delivery.attempt.is_some() || delivery.receipt.is_some() { "legacy" } else { "meet" };
    json!({"id":crate::uri::QUEST_ID,"career_id":profile.career_id(),"world_id":world,
        "revision":definition.revision,"sequence":shared.sequence,"server_now":now,"stage":stage,
        "loan":loan.map(|loan| json!({"id":loan.id,"vehicle_id":loan.vehicle_id,"lender":"uri",
            "issued_at":loan.issued_at,"active":delivery.receipt.is_none(),"provenance":"shop_demonstrator"})),
        "npc":{"id":"uri","anchor_id":crate::uri::ANCHOR,"position":definition.npc,"yaw":definition.yaw,"reach":REACH,
            "busy":shared.turn.is_some()||shared.handoff.is_some(),"owned":shared.turn.as_ref().is_some_and(|turn|turn.player==player&&turn.career==profile.career_id()),
            "available_at":shared.turn.as_ref().map_or(0,|turn|turn.expires).max(shared.handoff.as_ref().map_or(0,|event|event.expires_at)),
            "retry_at":shared.cooldowns.get(profile.career_id()).copied().unwrap_or(0)},
        "handoff":shared.handoff})
}

impl Server {
    pub(super) async fn bind_uri_world(&self, world: usize, definition: &Definition) -> Result<(), String> {
        let mut data = self.data.lock().await;
        if !data.worlds.get(&world).is_some_and(World::is_garage_hub)
            || data.uri_encounters.get(&world).is_some_and(|shared| shared.revision == definition.revision) { return Ok(()); }
        let previous = data.clone();
        let shared = data.uri_encounters.entry(world).or_default();
        shared.revision.clone_from(&definition.revision);
        shared.release(timestamp());
        shared.handoff = None;
        shared.bump();
        drop(data);
        self.commit(previous).await
    }

    async fn uri_view_for(&self, player: &str) -> Result<Value, String> {
        let client = self.connections.lock().await.get(player).cloned().ok_or("The connection closed.")?;
        let actor = client.profile_id.as_deref().ok_or("Choose a player profile first.")?;
        let Some(world) = client.world_id else { return Ok(Value::Null); };
        if !self.data.lock().await.worlds.get(&world).is_some_and(World::is_garage_hub) { return Ok(Value::Null); }
        let runtime = self.runtimes.lock().await.get(&world).cloned();
        let Some(runtime) = runtime else { return Ok(Value::Null); };
        let definition = {
            let room = runtime.lock().await;
            if !room.game.clients.contains_key(player) { return Ok(Value::Null); }
            room.uri_definition()
        };
        let Some(definition) = definition else { return Ok(Value::Null); };
        let data = self.data.lock().await;
        Ok(view(&data, data.profile(actor)?, player, world, &definition, timestamp()))
    }

    pub(super) async fn handle_uri(&self, player: &str, action: &str, value: &Value) -> Result<Value, String> {
        if action == "uri_get" { return Ok(json!({"uri":self.uri_view_for(player).await?})); }
        let client = self.connections.lock().await.get(player).cloned().ok_or("The connection closed.")?;
        let actor = client.profile_id.as_deref().ok_or("Choose a player profile first.")?;
        let world = client.world_id.ok_or("Enter the shared AVENSKY TECH yard first.")?;
        if !self.data.lock().await.worlds.get(&world).is_some_and(World::is_garage_hub) {
            return Err("Uri's opening job is available in the shared AVENSKY TECH yard.".into());
        }
        let runtime = self.runtime(player).await?;
        let room = runtime.lock().await;
        if room.game.room_id != world || !room.game.clients.contains_key(player) { return Err("Join Uri's shared yard first.".into()); }
        let definition = room.uri_definition().ok_or("The published Uri encounter is unavailable.")?;
        if value["world_id"].as_u64() != Some(world as u64) || value["revision"].as_str() != Some(&definition.revision) {
            return Err("The yard changed. Refresh Uri's objective and try again.".into());
        }
        let mut data = self.data.lock().await;
        let profile = data.profile(actor)?;
        let career_id = profile.career_id().to_owned();
        if action == "uri_accept" && (profile.progression.uri_loan.is_some()
            || profile.progression.harbor_delivery.attempt.is_some() || profile.progression.harbor_delivery.receipt.is_some()) {
            return Ok(json!({"uri":view(&data, profile, player, world, &definition, timestamp())}));
        }
        if action != "uri_cancel" { room.validate_quest_reach(player, world, definition.npc)?; }
        let now = timestamp();
        let mut shared = data.uri_encounters.get(&world).cloned().unwrap_or_default();
        shared.advance(now);
        if shared.revision != definition.revision {
            shared.revision.clone_from(&definition.revision); shared.release(now); shared.handoff = None; shared.bump();
        }
        let owned = shared.turn.as_ref().is_some_and(|turn| turn.player == player && turn.career == career_id);
        let mut loan = None;
        match action {
            "uri_talk" => {
                if shared.handoff.is_some() { return Err("Uri is handing over the keys. Wait a moment for him to finish.".into()); }
                if let Some(turn) = &shared.turn {
                    if turn.player != player || turn.career != career_id {
                        return Err("Uri is speaking with another driver. Wait for his next opening.".into());
                    }
                    return Ok(json!({"uri":view(&data, profile, player, world, &definition, now)}));
                }
                if shared.cooldowns.get(&career_id).is_some_and(|until| *until > now) {
                    return Err("Give the next driver a moment before speaking with Uri again.".into());
                }
                shared.turn = Some(Turn { player: player.into(), career: career_id, expires: now + TURN_SECONDS });
            }
            "uri_accept" => {
                if !owned { return Err("Speak with Uri before accepting the keys.".into()); }
                let vehicle_id = room.game.entities.get(player).and_then(|entity|entity.vehicle_id.as_deref())
                    .filter(|id| crate::hub::supports_vehicle(id)).ok_or("Bring a supported road car from the garage for Uri's job.")?;
                let vehicle = room.physics.vehicles.get(player).ok_or("Your selected shop car is unavailable.")?;
                let body = room.physics.bodies.get(vehicle.body).ok_or("Your selected shop car is unavailable.")?;
                if vehicle.config.tracked || vehicle.config.wheels != 4 || body.linvel().norm() > 1.0
                    || (body.rotation() * rapier3d::prelude::Vector::y()).y < 0.8 {
                    return Err("Park your selected road car safely before taking the keys.".into());
                }
                let mut to = room.hub_feet(player).ok_or("Get out and stand beside Uri first.")?;
                let mut from = definition.npc;
                from[1] += 1.25; to[1] += 1.1;
                let receipt = Loan { id: id(), key: crate::uri::LOAN_KEY.into(), vehicle_id: vehicle_id.into(),
                    issued_at: now, world_id: world, revision: definition.revision.clone() };
                shared.handoff = Some(Handoff { id: receipt.id.clone(), player_id: player.into(), started_at: now,
                    expires_at: now + 2, from, to });
                loan = Some(receipt);
                shared.release(now);
            }
            "uri_cancel" => {
                if owned { shared.release(now); }
                else { return Ok(json!({"uri":view(&data, profile, player, world, &definition, now)})); }
            }
            _ => return Err("Unknown Uri action.".into()),
        }
        drop(room);
        let previous = data.clone();
        if let Some(loan) = loan { data.profiles.get_mut(actor).unwrap().progression.uri_loan = Some(loan); }
        shared.bump();
        data.uri_encounters.insert(world, shared);
        drop(data);
        self.commit(previous).await?;
        self.publish().await;
        Ok(json!({"uri":self.uri_view_for(player).await?}))
    }
}
