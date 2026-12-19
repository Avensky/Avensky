use super::*;
use crate::career_course::{Course, Owner, Trial, team_race_map};
use crate::career_jobs::{Activity, DAY_SECONDS, DailyKind};
use crate::career_team_race::{Format, Heat, Phase, Racer, RookieInvite};
use crate::physics::SIMULATION_HZ;
use crate::rookie_cup;
use rapier3d::prelude::Point;

const ROOKIE_INVITE_SECONDS: u64 = 120;

pub(super) fn venue_available(data: &SocialData, world: &World) -> bool {
    world.mode.is_none()
        && world.owner_id.is_none()
        && data
            .world_document(world.id, &world.map)
            .is_some_and(|document| crate::career_course::has_team_course(&world.map, document))
}

impl Server {
    pub(super) async fn handle_team_race(
        &self,
        player: &str,
        action: &str,
        request: &Value,
    ) -> Result<Value, String> {
        let clients = self.connections.lock().await;
        let client = clients
            .get(player)
            .cloned()
            .ok_or("The connection closed.")?;
        if !self.private_staging || client.staging_session.is_none() {
            return Err("Sign in to private staging to race.".into());
        }
        let actor = client
            .profile_id
            .as_deref()
            .ok_or("Choose a character first.")?;
        let world = client
            .world_id
            .filter(|id| request["world_id"].as_u64() == Some(*id as u64))
            .ok_or("Join Harbor Flight & Marina first.")?;
        let guest = if action == "rookie_cup_invite" {
            let target = request["target"].as_str().filter(|target| *target != actor)
                .ok_or("Choose a teammate to invite.")?;
            let guest = clients.iter().find(|(_, client)| {
                client.profile_id.as_deref() == Some(target)
                    && client.staging_session.is_some()
                    && client.world_id == Some(world)
            }).map(|(id, _)| id.clone()).ok_or("Your teammate needs to join this world first.")?;
            Some((target, guest))
        } else {
            None
        };
        drop(clients);
        let runtime = self.runtime(player).await?;
        let data = self.data.lock().await;
        if !data
            .worlds
            .get(&world)
            .is_some_and(|world| venue_available(&data, world))
        {
            return Err("Join a world with a published team race course.".into());
        }
        let profile = data.profile(actor)?;
        if profile.active_character.is_none() {
            return Err("Choose a character first.".into());
        }
        let name = profile.display_name().to_owned();
        let owner = Owner {
            profile: actor.into(),
            career: profile.career_id().into(),
        };
        let invite = if let Some((target, guest_player)) = guest {
            if !profile.friends.contains(target) {
                return Err("Add this driver as a teammate before inviting them.".into());
            }
            let guest = data.profile(target)?;
            if guest.active_character.is_none() {
                return Err("Your teammate needs to choose a character first.".into());
            }
            Some(RookieInvite {
                guest_player,
                guest_profile: target.into(),
                guest_name: guest.display_name().into(),
                expires_at: timestamp() + ROOKIE_INVITE_SECONDS,
            })
        } else {
            None
        };
        drop(data);
        let mut room = runtime.lock().await;
        if room.game.room_id != world || !room.game.clients.contains_key(player) {
            return Err("Join Harbor Flight & Marina first.".into());
        }
        room.expire_rookie_invite();
        match action {
            "team_race_get" => {}
            "team_race_join" | "rookie_cup_join" => {
                let format = if action == "rookie_cup_join" {
                    if room.club.team_race.as_ref().and_then(Heat::pending_invite).is_some() {
                        return Err("This Rookie Cup heat has a reserved seat.".into());
                    }
                    Format::RookieCup
                } else {
                    let size = request["team_size"]
                        .as_u64()
                        .and_then(|raw| usize::try_from(raw).ok())
                        .ok_or("Choose a team size for this course.")?;
                    Format::Teams(size)
                };
                room.join_team_race(player, name, owner, format)?;
                client.input_tx.send_replace(None);
                room.publish_team_race();
            }
            "rookie_cup_invite" => {
                let invite = invite.ok_or("Choose a teammate to invite.")?;
                if !room.game.clients.contains_key(&invite.guest_player) {
                    return Err("Your teammate needs to join this world first.".into());
                }
                if let Some(heat) = room.club.team_race.as_ref().filter(|heat| heat.phase != Phase::Results) {
                    if heat.format != Format::RookieCup || heat.phase != Phase::Lobby || !heat.holds_grid(player) {
                        return Err("Wait for the current heat to finish before inviting a teammate.".into());
                    }
                    if let Some(pending) = heat.pending_invite() {
                        if pending.guest_player == invite.guest_player {
                            return Ok(room.team_race_view(player));
                        }
                        return Err("Cancel your current invite before choosing another teammate.".into());
                    }
                }
                room.join_team_race(player, name, owner, Format::RookieCup)?;
                room.club.team_race.as_mut().expect("the host joined the grid").invite = Some(invite);
                client.input_tx.send_replace(None);
                room.publish_team_race();
            }
            "rookie_cup_accept" | "rookie_cup_decline" => {
                let valid = room.club.team_race.as_ref().is_some_and(|heat| {
                    request["heat_id"].as_str() == Some(heat.id.as_str())
                        && heat.pending_invite().is_some_and(|invite| {
                            invite.guest_player == player && invite.guest_profile == actor
                        })
                });
                if !valid {
                    return Err("This Rookie Cup invitation is no longer available.".into());
                }
                if action == "rookie_cup_accept" {
                    room.join_team_race(player, name, owner, Format::RookieCup)?;
                    client.input_tx.send_replace(None);
                    room.publish_team_race();
                } else {
                    room.withdraw_team_racer(player);
                }
            }
            "team_race_leave" => {
                if !room.withdraw_team_racer(player) {
                    return Err("You are not waiting for or driving in this heat.".into());
                }
            }
            _ => return Err("Unknown team race action.".into()),
        }
        Ok(room.team_race_view(player))
    }

    pub(crate) async fn maintain_team_race(&self) {
        if !self.private_staging {
            return;
        }
        let Ok(_operation) = self.operations.try_lock() else {
            return;
        };
        let runtimes = self.runtimes.lock().await.clone();
        for (world, runtime) in runtimes {
            let pending = runtime.try_lock().ok().is_some_and(|room| {
                room.club
                    .team_race
                    .as_ref()
                    .is_some_and(|heat| matches!(heat.phase, Phase::Settling(_)))
            });
            if !pending {
                continue;
            }
            match self.settle_team_race(&runtime).await {
                Ok(true) if self.world_empty_for_team_rewards(world).await => {
                    self.runtimes.lock().await.remove(&world);
                    self.chat.lock().await.clear_world(world);
                }
                Ok(_) => {}
                Err(error) => eprintln!("[team race] Retaining result for retry: {error}"),
            }
        }
    }

    async fn world_empty_for_team_rewards(&self, world: usize) -> bool {
        if self
            .connections
            .lock()
            .await
            .values()
            .any(|client| client.world_id == Some(world))
        {
            return false;
        }
        !self
            .alpha
            .lock()
            .await
            .reservations
            .values()
            .any(|entry| entry.member.world == world && entry.expires > timestamp())
    }

    /// The caller already owns the social-operation lock. Keep the result
    /// until its prize or daily claims have saved.
    pub(super) async fn settle_team_race(&self, runtime: &Runtime) -> Result<bool, String> {
        let (heat_id, format, day, racers) = {
            let room = runtime.lock().await;
            let Some(heat) = &room.club.team_race else {
                return Ok(false);
            };
            let Phase::Settling(day) = heat.phase else {
                return Ok(false);
            };
            (heat.id.clone(), heat.format, day, heat.racers.clone())
        };
        let mut data = self.data.lock().await;
        let previous = data.clone();
        let mut paid = HashMap::new();
        let contested = racers.iter().all(|racer| racer.place.is_some());
        for racer in racers.iter().filter(|racer| racer.place.is_some()) {
            let Some(profile) = data.profiles.get_mut(&racer.owner.profile) else {
                continue;
            };
            let daily = profile.daily_jobs.clone();
            let Some(career) = profile.character_progression(&racer.owner.career) else {
                continue;
            };
            match format {
                Format::RookieCup if contested && racer.place == Some(1) => {
                    if let Some(lap_ms) = racer.lap_ms
                        && let Some(avb) = rookie_cup::award(career, &heat_id, lap_ms, timestamp())
                    {
                        paid.insert(racer.slot, avb);
                    }
                }
                Format::Teams(_) => {
                    if let Some(mut daily) = daily
                        && let Some((cash, amount)) = daily.award(DailyKind::Casual, day, career.cash)
                    {
                        career.cash = cash;
                        profile.daily_jobs = Some(daily);
                        paid.insert(racer.slot, amount);
                    }
                }
                Format::RookieCup => {}
            }
        }
        drop(data);
        if !paid.is_empty() {
            self.commit(previous).await?;
        }
        let mut room = runtime.lock().await;
        if let Some(heat) = room
            .club
            .team_race
            .as_mut()
            .filter(|heat| heat.id == heat_id)
        {
            heat.phase = Phase::Results;
            for racer in heat.racers.iter_mut().filter(|racer| racer.place.is_some()) {
                racer.payout = Some(paid.get(&racer.slot).copied().unwrap_or(0));
            }
        }
        room.publish_team_race();
        drop(room);
        if !paid.is_empty() {
            self.publish().await;
        }
        Ok(true)
    }
}

impl WorldRuntime {
    fn team_race_view(&self, player: &str) -> Value {
        let venue = self
            .physics
            .active_map_id()
            .and_then(team_race_map)
            .zip(Course::resolve(&self.physics));
        let formats = venue
            .as_ref()
            .map(|(config, course)| {
                config
                    .team_sizes
                    .iter()
                    .copied()
                    .filter(|&size| course.team_grid(config, size).is_some())
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        json!({"type":"team_race", "world_id":self.game.room_id, "formats":formats,
            "rookie_cup":venue.is_some_and(|(config, course)| course.rookie_grid(config).is_some()),
            "heat":self.club.team_race.as_ref().map(|heat| heat.view(player, self.game.tick))})
    }

    pub(super) fn publish_team_race(&self) {
        for (player, tx) in &self.game.clients {
            let _ = tx.send(self.team_race_view(player).to_string());
        }
    }

    fn join_team_race(
        &mut self,
        player: &str,
        name: String,
        owner: Owner,
        format: Format,
    ) -> Result<(), String> {
        let config = self
            .physics
            .active_map_id()
            .and_then(team_race_map)
            .ok_or("Team races are unavailable on this map.")?;
        let course = Course::resolve(&self.physics)
            .ok_or("The club course is unavailable on this map revision.")?;
        let grid = match format {
            Format::Teams(size) => course.team_grid(config, size)
                .ok_or("Choose a team size supported by this course.")?,
            Format::RookieCup => course.rookie_grid(config)
                .ok_or("The Rookie Cup is unavailable on this map.")?,
        };
        if self
            .club
            .trials
            .values()
            .any(|trial| trial.activity != Activity::TeamRace)
            || !self.club.pending.is_empty()
        {
            return Err("Wait for the current solo runs to finish before opening the grid.".into());
        }
        let next = match &self.club.team_race {
            Some(heat) if heat.phase != Phase::Results => {
                if heat.format != format {
                    return Err("The course is reserved for another race format.".into());
                }
                if heat.racers.iter().any(|racer| racer.player == player) {
                    return Ok(());
                }
                if heat.phase != Phase::Lobby {
                    return Err("Wait for the current heat to finish.".into());
                }
                if heat
                    .racers
                    .iter()
                    .any(|racer| racer.owner.profile == owner.profile)
                {
                    return Err("This account already has a grid slot.".into());
                }
                heat.next_slot().ok_or("The grid is full.")?
            }
            _ => 0,
        };
        if !self.physics.vehicles.contains_key(player) {
            self.spawn(player, rookie_cup::LOANER_ID)?;
        }
        if format == Format::RookieCup
            && self.game.entities[player].vehicle_id.as_deref() != Some(rookie_cup::LOANER_ID)
        {
            return Err("Use the BRZ for the Rookie Cup. Select it in the Garage and rejoin.".into());
        }
        let car = &self.physics.vehicles[player];
        let [width, _, length] = car.config.chassis_half_extents;
        if width > 1.4 || length > 2.65 {
            return Err("Use a smaller road car for this grid.".into());
        }
        self.career_relocate(player, &grid[next..=next], course.yaw)?;
        let heat = self
            .club
            .team_race
            .get_or_insert_with(|| Heat::new(id(), format, config.deadline_seconds));
        if heat.phase == Phase::Results {
            *heat = Heat::new(id(), format, config.deadline_seconds);
        }
        heat.add(Racer::new(player, name, owner, next), self.game.tick);
        Ok(())
    }

    fn expire_rookie_invite(&mut self) {
        if self.club.team_race.as_ref().and_then(Heat::pending_invite)
            .is_some_and(|invite| invite.expires_at <= timestamp())
        {
            self.club.team_race = None;
            self.publish_team_race();
        }
    }

    pub(crate) fn advance_team_race(&mut self) {
        self.expire_rookie_invite();
        let Some(heat) = self.club.team_race.as_mut() else {
            return;
        };
        let tick = self.game.tick;
        if let Some(start) = heat.start(tick)
            && let Some(course) = Course::resolve(&self.physics)
        {
            for racer in &mut heat.racers {
                let vehicle = self
                    .game
                    .entities
                    .get(&racer.player)
                    .and_then(|entity| entity.vehicle_id.clone());
                let car = self.physics.vehicles.get(&racer.player);
                if let (Some(vehicle), Some(car)) = (vehicle, car)
                    && self
                        .physics
                        .bodies
                        .get(car.body)
                        .is_some_and(|body| course.contains(Point::from(*body.translation())))
                {
                    let mut trial = Trial::new(
                        heat.id.clone(),
                        racer.owner.clone(),
                        Activity::TeamRace,
                        course.clone(),
                        car.body,
                        vehicle,
                    );
                    trial.arm_at(start);
                    self.club.trials.insert(racer.player.clone(), trial);
                } else {
                    racer.withdrawn = true;
                }
            }
            for racer in &heat.racers {
                if let Some(tx) = self.game.clients.get(&racer.player) {
                    let trial = self
                        .club
                        .trials
                        .get(&racer.player)
                        .map(|trial| trial.view(self.game.room_id));
                    let _ = tx.send(
                        json!({"type":"career_trial","world_id":self.game.room_id,"trial":trial})
                            .to_string(),
                    );
                }
            }
            self.publish_team_race();
        } else if tick % SIMULATION_HZ as u64 == 0
            && matches!(heat.phase, Phase::Countdown(_) | Phase::Running { .. })
        {
            self.publish_team_race();
        }
        self.close_team_race_if_ready();
    }

    pub(super) fn apply_team_lap(&mut self, player: &str, lap_ms: u32) {
        if let Some(heat) = &mut self.club.team_race {
            heat.finish(player, lap_ms);
            self.clear_team_trial(player);
            self.publish_team_race();
            self.close_team_race_if_ready();
        }
    }

    pub(crate) fn withdraw_team_racer(&mut self, player: &str) -> bool {
        let Some(heat) = &mut self.club.team_race else {
            return false;
        };
        if !heat.withdraw(player) {
            return false;
        }
        if heat.racers.is_empty() {
            self.club.team_race = None;
        }
        self.clear_team_trial(player);
        self.publish_team_race();
        self.close_team_race_if_ready();
        true
    }

    fn clear_team_trial(&mut self, player: &str) {
        if self
            .club
            .trials
            .get(player)
            .is_some_and(|trial| trial.activity == Activity::TeamRace)
        {
            self.club.trials.remove(player);
            if let Some(tx) = self.game.clients.get(player) {
                let _ = tx.send(self.club.packet(player, self.game.room_id));
            }
        }
    }

    fn close_team_race_if_ready(&mut self) {
        let day = timestamp() / DAY_SECONDS;
        let Some(heat) = self.club.team_race.as_mut() else {
            return;
        };
        if !heat.close(self.game.tick, day) {
            return;
        }
        let players: Vec<_> = heat
            .racers
            .iter()
            .map(|racer| racer.player.clone())
            .collect();
        for player in players {
            self.clear_team_trial(&player);
        }
        self.publish_team_race();
    }
}
