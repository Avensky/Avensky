//! Only completed room-physics rescues enter this path. A request or a cable
//! attachment by itself never changes anyone's wallet.
use super::*;

const REWARD: u64 = 50;
const DAILY_LIMIT: usize = 5;

fn award(helper: &mut Profile, target: &str, day: u64) -> bool {
    if helper.id == target { return false; }
    let Some(cash) = helper.progression.cash.checked_add(REWARD) else { return false };
    if helper.rescue_day.as_ref().is_none_or(|log| log.utc_day < day) {
        helper.rescue_day = Some(RescueDay { utc_day: day, assisted: Default::default() });
    }
    let log = helper.rescue_day.as_mut().unwrap();
    if log.utc_day != day || log.assisted.len() >= DAILY_LIMIT || !log.assisted.insert(target.into()) {
        return false;
    }
    helper.progression.cash = cash;
    true
}

// Device guest credentials are freely renewable. Permit both the staging
// portal and registered accounts, and validate the current room again.
fn account<'a>(clients: &'a HashMap<String, Connection>, data: &SocialData, world: usize, player: &str) -> Option<&'a str> {
    let client = clients.get(player)?;
    let profile = client.profile_id.as_deref()?;
    let record = data.profiles.get(profile)?;
    (client.world_id == Some(world) && (client.staging_session.is_some() || record.account.is_some()))
        .then_some(profile)
}

impl Server {
    pub async fn maintain_rescue_rewards(&self) {
        // Use the maintenance task, never the simulation tick, for durable work.
        let Ok(_operation) = self.operations.try_lock() else { return };
        let rooms = self.runtimes.lock().await.clone();
        let mut pending = Vec::new();
        for (&world, runtime) in &rooms {
            let Ok(mut room) = runtime.try_lock() else { continue };
            let events = std::mem::take(&mut room.physics.soil.completed_rescues);
            if room.round.is_some() || room.game.room_id != world { continue; }
            for (helper, target) in events {
                if [&helper, &target].into_iter().all(|id|
                    room.game.clients.contains_key(id) && room.physics.vehicles.contains_key(id)) {
                    pending.push((world, helper, target));
                }
            }
        }
        if pending.is_empty() { return; }
        let day = timestamp() / 86_400;
        let mut data = self.data.lock().await;
        let clients = self.connections.lock().await;
        let previous = data.clone();
        pending.retain(|(world, helper, target)| {
            let Some(a) = account(&clients, &data, *world, helper) else { return false };
            let Some(b) = account(&clients, &data, *world, target) else { return false };
            data.profiles.get_mut(a).is_some_and(|p| award(p, b, day))
        });
        drop(clients);
        drop(data);
        if pending.is_empty() { return; }
        // The receipt and the wallet share a single transaction. Failed saves
        // restore both and retry only while this connection pair is still valid.
        if let Err(error) = self.commit(previous).await {
            eprintln!("[roadside] Could not save rescue rewards: {error}");
            for (world, helper, target) in pending {
                let mut room = rooms[&world].lock().await;
                let queue = &mut room.physics.soil.completed_rescues;
                if queue.len() < crate::rescue::MAX_REWARDS { queue.push((helper, target)); }
            }
            return;
        }
        self.publish().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_cap_survives_reload_and_never_spills_into_public_views() {
        let mut data = SocialData::default();
        let (id, _) = data.authenticate(None, "Helper").unwrap();
        let helper = data.profiles.get_mut(&id).unwrap();
        assert!(!award(helper, &id, 20));
        assert!(award(helper, "private-target-id", 20));
        assert!(!award(helper, "private-target-id", 20));
        assert!(!helper.player_view(true).to_string().contains("private-target-id"));
        let mut helper: Profile = serde_json::from_slice(&serde_json::to_vec(helper).unwrap()).unwrap();
        for i in 1..DAILY_LIMIT { assert!(award(&mut helper, &i.to_string(), 20)); }
        assert!(!award(&mut helper, "other", 20));
        assert!(!award(&mut helper, "other", 19));
        assert_eq!(helper.progression.cash, 250);
        assert!(award(&mut helper, "private-target-id", 21));
        assert_eq!(helper.progression.cash, 300);
        helper.progression.cash = u64::MAX;
        assert!(!award(&mut helper, "other", 21));
        assert_eq!(helper.rescue_day.unwrap().assisted.len(), 1);
    }
}
