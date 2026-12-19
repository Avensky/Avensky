//! Admission runs under the server operation lock. The room tick only reads
//! an immutable clock, never the social store or the registration set.
use super::*;
use crate::weather::episode::{ANCHOR, BAYS, Ledger, ROAD, TURN};
use crate::world_sessions::storm_trial::active_vehicle;

// Scope simulated admission time to one test future, including map loading.
#[cfg(test)]
tokio::task_local! {
    pub(super) static ADMISSION_MS: u64;
}

fn now_ms() -> u64 {
    #[cfg(test)]
    if let Ok(now) = ADMISSION_MS.try_with(|ms| *ms) { return now; }
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default().as_millis() as u64
}

fn supported(physics: &mut crate::physics::PhysicsWorld) -> bool {
    use rapier3d::prelude::*;
    let Some(map) = physics.active_map_definition() else { return false };
    if map.map_id != "binational_practice" || map.authored_anchor() != [0, 0] { return false; }
    let Some(layout) = map.authored_layout.as_ref() else { return false };
    if layout.repeat || !layout.replaces_base() { return false; }
    let mut roads = layout.objects.iter().enumerate().filter(|(_, o)| o.id == ROAD);
    let Some((index, road)) = roads.next() else { return false };
    if roads.next().is_some() || !road.solid || road.piece != "excavated-road" { return false; }

    // A replacement deck at the same XZ must never stand in for this road.
    // Newly loaded rooms may not have stepped their physics pipeline yet.
    let [x, y, z] = ANCHOR;
    physics.query_pipeline.update(&physics.colliders);
    let ray = Ray::new(point![x, y + 0.05, z], -Vector::y());
    physics.query_pipeline.cast_ray(&physics.bodies, &physics.colliders, &ray, 0.1,
        true, QueryFilter::only_fixed()).is_some_and(|(handle, distance)| {
            (0.05 - distance).abs() <= 0.02 &&
                physics.colliders[handle].parent().is_some_and(|body|
                    physics.bodies[body].user_data == (index + 1) as u128)
        })
}

// The named deck and both halves of the driveway must still support cars on
// the admitted layout. Check the fixed corridor above the pavement as well.
pub(super) fn refuge_supported(physics: &crate::physics::PhysicsWorld) -> bool {
    use rapier3d::prelude::*;
    let Some(layout) = physics.active_map_definition().and_then(|m| m.authored_layout.as_ref()) else { return false };
    let on = |name: &str, [x, y, z]: [f32; 3]| {
        let ray = Ray::new(point![x, y + 0.10, z], -Vector::y());
        physics.query_pipeline.cast_ray(&physics.bodies, &physics.colliders, &ray, 0.2,
            true, QueryFilter::only_fixed()).is_some_and(|(handle, distance)| {
                (0.10 - distance).abs() <= 0.04 &&
                physics.colliders[handle].parent().is_some_and(|body| {
                    let index = physics.bodies[body].user_data as usize;
                    index.checked_sub(1).and_then(|i| layout.objects.get(i)).is_some_and(|o| o.id == name)
                })
            })
    };
    let clear = |x: f32, z: f32, u: f32, v: f32| {
        let pose = Isometry::from_parts(vector![x, 6.56, z].into(),
            Rotation::from_axis_angle(&Vector::y_axis(), -39.247744_f32.to_radians()));
        physics.query_pipeline.intersection_with_shape(&physics.bodies, &physics.colliders, &pose,
            &*SharedShape::cuboid(u, 1.55, v), QueryFilter::only_fixed()).is_none()
    };
    on("bin-barrio-approach-5", TURN)
        && on("mts-drive", [243.37838, 4.82358, 250.31593])
        && on("mts-drive", [245.93396, 4.84790, 252.40375])
        && clear(243.0, 253.4, 3.0, 7.8)
        && clear(237.24755, 260.42827, 20., 5.5)
        && on("mts-parking", [237.24755, 4.83574, 260.42827])
        && BAYS.iter().all(|&[x, y, z]| {
            [[0., 0.], [4., 0.], [-4., 0.], [0., 4.], [0., -4.]].iter()
                .all(|[dx, dz]| on("mts-parking", [x + dx, y, z + dz]))
        })
}

impl Server {
    pub(super) async fn bind_storm(&self, room: &mut WorldRuntime) {
        if room.physics.combat_allowed() { return; }
        let hurricane = supported(&mut room.physics);
        if !hurricane { room.physics.query_pipeline.update(&room.physics.colliders); }
        let escape = crate::weather::escape::Escape::admit(&room.physics);
        if !hurricane && escape.is_none() { return; }
        let Some(revision) = room.physics.map_revision() else { return };
        let world = room.game.room_id;
        let mut data = self.data.lock().await;
        if data.regional_entry() != Some(world) { return; }
        let now = now_ms();
        let mut debris = Vec::new();
        let mut clock = if let Some(saved) = data.regional_storm.as_ref().filter(|s|
            s.world_id == world && s.map_revision == revision && now >= s.started_ms) {
            debris.clone_from(&saved.debris);
            saved.clock(now)
        } else {
            let previous = data.clone();
            let ledger = Ledger {
                world_id: world, map_revision: revision.to_string(), epoch: id(), started_ms: now,
                registration: String::new(), careers: Default::default(), results: Default::default(), debris: Vec::new(),
            };
            let clock = ledger.clock(now);
            data.regional_storm = Some(ledger);
            drop(data);
            if let Err(error) = self.commit(previous).await {
                eprintln!("[weather] Storm registration unavailable in room {world}: {error}");
                return;
            }
            clock
        };
        clock.hurricane = hurricane;
        clock.escape = escape;
        clock.refuge = hurricane && refuge_supported(&room.physics);
        room.physics.simulation_time_s = clock.offset_s;
        if hurricane { room.physics.arm_yard(&debris); }
        room.game.storm_clock = Some(clock);
    }

    pub(super) async fn restore_storm(&self, room: &mut WorldRuntime, actor: &str, player: &str) {
        let Some(event) = room.game.storm_event(&room.physics) else { return };
        let data = self.data.lock().await;
        let Some(saved) = data.regional_storm.as_ref() else { return };
        let Ok(profile) = data.profile(actor) else { return };
        let career = profile.career_id();
        if saved.registration == event.event_id && saved.careers.contains(career)
            && !saved.results.contains_key(career) {
            room.storm_trial.attach(&event, career, player);
        }
    }

    // Save only newly terminal careers and changed municipal work orders. Storm
    // damage is public even when nobody signed up. No I/O on physics ticks.
    pub(super) async fn save_storm_results(&self, runtime: &Runtime) -> Result<(), String> {
        let mut room = runtime.lock().await;
        let trial = &room.storm_trial;
        let dirty = room.physics.yard.as_ref().is_some_and(|y|y.dirty);
        if !dirty && !trial.attempts.values().any(|a| a.result.is_some()) { return Ok(()); }
        let mut data = self.data.lock().await;
        let Some(saved) = data.regional_storm.as_ref() else { return Ok(()) };
        if saved.world_id != room.game.room_id || room.physics.map_revision() != Some(saved.map_revision.as_str())
            || !room.game.storm_clock.as_ref().is_some_and(|c| c.epoch == saved.epoch) { return Ok(()); }
        let changes: Vec<_> = trial.attempts.iter().filter_map(|(id, attempt)| {
            if saved.registration != trial.event_id || !saved.careers.contains(id) ||
                saved.results.contains_key(id) { return None; }
            Some((id.clone(), attempt.result?))
        }).collect();
        if !dirty && changes.is_empty() { return Ok(()); }
        let previous = data.clone();
        let target = data.regional_storm.as_mut().unwrap();
        target.results.extend(changes);
        if let Some(yard) = room.physics.yard.as_mut().filter(|y|y.dirty) {
            target.debris.clone_from(&yard.records);
            yard.dirty=false;
        }
        drop(data);
        drop(room);
        let result=self.commit(previous).await;
        if dirty && result.is_err() {
            if let Some(yard)=runtime.lock().await.physics.yard.as_mut() { yard.dirty=true; }
        }
        result
    }

    pub async fn maintain_storms(&self) {
        let Ok(_operation) = self.operations.try_lock() else { return };
        let Some(world) = self.data.lock().await.regional_entry() else { return };
        let runtime = self.runtimes.lock().await.get(&world).cloned();
        if let Some(runtime) = runtime {
            if let Err(error) = self.save_storm_results(&runtime).await {
                eprintln!("[weather] Retrying storm result save: {error}");
            }
        }
    }

    pub(super) async fn quit_storm(&self, player: &str) {
        if let Ok(runtime) = self.runtime(player).await {
            runtime.lock().await.storm_trial.quit(player);
            if let Err(error) = self.save_storm_results(&runtime).await {
                eprintln!("[weather] Storm departure save failed: {error}");
            }
        }
    }

    pub(super) async fn handle_storm(&self, player: &str, action: &str, value: &Value) -> Result<Value, String> {
        let client = self.connections.lock().await.get(player).cloned().ok_or("The connection closed.")?;
        let actor = client.profile_id.as_deref().ok_or("Choose a player profile first.")?;
        let world = client.world_id.ok_or("Enter San Diego–Baja first.")?;
        let runtime = self.runtime(player).await?;
        let room = runtime.lock().await;
        if client.garage_departure.is_some() || room.round.is_some() || room.game.room_id != world
            || !room.game.clients.contains_key(player) {
            return Err("Enter shared free drive first.".into());
        }
        let event = room.game.storm_event(&room.physics).ok_or("No active regional storm.")?;
        if value["world_id"].as_u64() != Some(world as u64)
            || value["map_revision"].as_str() != Some(event.map_revision.as_str())
            || value["event_id"].as_str() != Some(event.event_id.as_str()) {
            return Err("This storm bulletin has expired.".into());
        }
        let mut data = self.data.lock().await;
        let career = data.profile(actor)?.career_id().to_string();
        let ledger = data.regional_storm.as_ref().filter(|s|
            data.regional_entry() == Some(world) && s.world_id == world && s.map_revision == event.map_revision
            && room.game.storm_clock.as_ref().is_some_and(|clock| clock.epoch == s.epoch))
            .ok_or("This regional route has changed.")?;
        let joined = ledger.registration == event.event_id && ledger.careers.contains(&career);
        let result = joined.then(|| ledger.results.get(&career)).flatten().copied();
        let attempt = room.storm_trial.attempts.get(&career)
            .filter(|_| joined && room.storm_trial.event_id == event.event_id);
        let held_ms = attempt.map_or(0, |a| a.held_ms());
        let escaped = attempt.is_some_and(|a| a.escaped);
        let confirming = result.is_none() && attempt.is_some_and(|a| a.result.is_some());
        let reply = |registered: bool| json!({"event_id":event.event_id, "registered":registered,
            "held_ms":if registered { held_ms } else { 0 }, "result":result, "confirming":confirming, "escaped":registered && escaped});
        let join = action == "storm_join";
        if action == "storm_status" || join == joined || result.is_some() || confirming {
            return Ok(reply(joined));
        }
        if join {
            if event.phase != "warning" { return Err("The warning has ended. Registration closed.".into()); }
            if !active_vehicle(&room.physics, player) || room.hub_walking(player) {
                return Err("Enter an active road vehicle to join.".into());
            }
            if let Some(track) = event.escape {
                let v = &room.physics.vehicles[player];
                if v.config.tracked || room.in_taxi(player) || room.physics.trailers.contains_key(&v.body)
                    || !track.may_start(room.physics.bodies[v.body].translation())
                    || !crate::world_sessions::storm_trial::grounded(&room.physics, player) {
                    return Err("Join in a grounded car near the middle of the University Avenue strip. Unhitch first.".into());
                }
            }
        }
        drop(room);
        let previous = data.clone();
        let ledger = data.regional_storm.as_mut().expect("validated regional storm");
        if ledger.registration != event.event_id {
            ledger.registration.clone_from(&event.event_id);
            ledger.careers.clear();
            ledger.results.clear();
        }
        if join { ledger.careers.insert(career.clone()); } else { ledger.careers.remove(&career); }
        drop(data);
        self.commit(previous).await?;
        let mut room = runtime.lock().await;
        if join {
            room.storm_trial.attach(&event, &career, player);
        } else {
            room.storm_trial.attempts.remove(&career);
        }
        Ok(reply(join))
    }
}
