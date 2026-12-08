//! The stage room verifies loads and destinations. The control plane commits
//! the personal wallet, rank, and receipt together through the existing store.
use super::*;
use crate::hauling::{self, Claim};

pub(super) fn active_claim(profile: &Profile, player: &str) -> Option<Claim> {
    Some(Claim {
        player: player.into(),
        profile: profile.id.clone(),
        career: profile.career_id().into(),
        order: profile.progression.hauling.active.clone()?,
    })
}

impl Server {
    pub(super) async fn handle_marina_hauling(
        &self,
        player: &str,
        action: &str,
        request: &Value,
    ) -> Result<Value, String> {
        if !self.private_staging {
            return Err("Hauling contracts are available in private staging.".into());
        }
        let actor = self.actor(player).await?;
        let connection = self
            .connections
            .lock()
            .await
            .get(player)
            .cloned()
            .ok_or("The connection closed.")?;
        let world = connection
            .world_id
            .filter(|id| request["world_id"].as_u64() == Some(*id as u64))
            .ok_or("Join Harbor Flight & Marina first.")?;
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        if room.game.room_id != world || !room.game.clients.contains_key(player) {
            return Err("Join Harbor Flight & Marina first.".into());
        }
        let mut data = self.data.lock().await;
        if !data
            .worlds
            .get(&world)
            .is_some_and(World::is_staging_marina)
        {
            return Err("These hauling contracts use Harbor Flight & Marina.".into());
        }
        let profile = data.profile(&actor)?;
        let mut work = profile.progression.hauling.clone();
        match action {
            "haul_accept" => {
                let offer = request["offer"]
                    .as_str()
                    .and_then(hauling::offer)
                    .ok_or("Choose a listed hauling contract.")?;
                work.accept(offer, id())?;
            }
            "haul_cancel" => {
                let active = work
                    .active
                    .as_ref()
                    .ok_or("There is no active hauling contract.")?;
                if request["order"].as_str() != Some(active.id.as_str()) {
                    return Err("The hauling contract changed. Reopen Jobs.".into());
                }
                if room.physics.haul_delivery_committing(&active.id) {
                    return Err("Wait for the delivery payment to be recorded.".into());
                }
                work.active = None;
            }
            _ => return Err("Unknown hauling action.".into()),
        }
        let previous = data.clone();
        let profile = data.profiles.get_mut(&actor).expect("authorized profile");
        profile.progression.hauling = work;
        let claim = active_claim(profile, player);
        drop(data);
        // Keep the load's physical state stable while changing its contract.
        // The commit takes only the social-data lock.
        self.commit(previous).await?;
        if let Some(claim) = claim {
            room.physics.claim_haul(claim);
        } else {
            room.physics.release_haul(player);
        }
        drop(room);
        self.publish().await;
        Ok(json!({"world_id": world}))
    }

    pub(crate) async fn maintain_marina_hauling(&self) {
        if !self.private_staging {
            return;
        }
        let Ok(_operation) = self.operations.try_lock() else {
            return;
        };
        let Some(world) = self
            .data
            .lock()
            .await
            .worlds
            .values()
            .find(|world| world.is_staging_marina())
            .map(|world| world.id)
        else {
            return;
        };
        let Some(runtime) = self.runtimes.lock().await.get(&world).cloned() else {
            return;
        };
        let delivery = {
            let Ok(room) = runtime.try_lock() else {
                return;
            };
            room.physics.pending_haul_delivery().cloned()
        };
        let Some(delivery) = delivery else {
            return;
        };
        let mut data = self.data.lock().await;
        let previous = data.clone();
        let mut recorded = false;
        let mut active = None;
        if let Some(progress) = data
            .profiles
            .get_mut(&delivery.profile)
            .and_then(|profile| profile.character_progression(&delivery.career))
        {
            match progress.hauling.settle(&delivery, progress.cash) {
                Ok(Some(cash)) => {
                    progress.cash = cash;
                    recorded = true;
                }
                Ok(None) => {}
                Err(error) => eprintln!("[hauling] Could not settle load: {error}"),
            }
            active = progress
                .hauling
                .active
                .clone()
                .filter(|order| order.id == delivery.order);
        }
        drop(data);
        if recorded && let Err(error) = self.commit(previous).await {
            // The room owns an unacknowledged delivery until persistence succeeds.
            eprintln!("[hauling] Will retry the delivery: {error}");
            return;
        }
        runtime
            .lock()
            .await
            .physics
            .acknowledge_haul(&delivery, active);
        if recorded {
            self.publish().await;
        }
    }
}
