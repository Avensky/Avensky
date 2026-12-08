use super::*;
use crate::career_course::{Course, Event, Owner, Trial};
use crate::career_jobs::{Activity, DAY_SECONDS, DailyKind, Gig};
use crate::vehicle_state::MotionClass;
use rapier3d::prelude::Point;

impl Server {
    pub(super) async fn record_staging_visit(&self, actor: &str) -> Result<(), String> {
        if !self.private_staging {
            return Ok(());
        }
        let day = timestamp() / DAY_SECONDS;
        let mut data = self.data.lock().await;
        if data
            .profile(actor)?
            .daily_jobs
            .as_ref()
            .is_some_and(|daily| daily.last_login >= day)
        {
            return Ok(());
        }
        let previous = data.clone();
        data.profiles
            .get_mut(actor)
            .expect("authenticated profile")
            .daily_jobs
            .get_or_insert_with(Default::default)
            .visit(day);
        drop(data);
        self.commit(previous).await
    }

    pub(super) async fn handle_career_jobs(
        &self,
        player: &str,
        action: &str,
        request: &Value,
    ) -> Result<Value, String> {
        let client = self
            .connections
            .lock()
            .await
            .get(player)
            .cloned()
            .ok_or("The connection closed.")?;
        if !self.private_staging || client.staging_session.is_none() {
            return Err("Sign in to private staging to use Careers and Daily Rewards.".into());
        }
        let actor = client
            .profile_id
            .as_deref()
            .ok_or("Sign in to private staging.")?;
        if matches!(action, "career_gig_select" | "career_daily_claim") {
            let mut data = self.data.lock().await;
            let previous = data.clone();
            let profile = data
                .profiles
                .get_mut(actor)
                .ok_or("Choose a character first.")?;
            if profile.active_character.is_none() {
                return Err("Choose a character first.".into());
            }
            let mut avb = None;
            if action == "career_gig_select" {
                let gig: Gig = serde_json::from_value(request["gig"].clone())
                    .map_err(|_| "Choose a listed side gig.")?;
                if !profile.progression.driving_jobs.select(gig)? {
                    return Ok(json!({}));
                }
            } else {
                let day = timestamp() / DAY_SECONDS;
                let daily = profile.daily_jobs.get_or_insert_with(Default::default);
                daily.visit(day);
                let (cash, amount) = daily
                    .award(DailyKind::Login, day, profile.progression.cash)
                    .ok_or("Today's check-in reward is already claimed or unavailable.")?;
                profile.progression.cash = cash;
                avb = Some(amount);
            }
            drop(data);
            self.commit(previous).await?;
            self.publish().await;
            return Ok(json!({"avb":avb}));
        }
        let world = client
            .world_id
            .filter(|id| request["world_id"].as_u64() == Some(*id as u64))
            .ok_or("Join Harbor Flight & Marina first.")?;
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        if room.game.room_id != world || !room.game.clients.contains_key(player) {
            return Err("Join Harbor Flight & Marina first.".into());
        }
        let data = self.data.lock().await;
        if !data
            .worlds
            .get(&world)
            .is_some_and(World::is_staging_marina)
        {
            return Err("Join Harbor Flight & Marina to use the test course.".into());
        }
        let profile = data.profile(actor)?;
        if profile.active_character.is_none() {
            return Err("Choose a character first.".into());
        }
        let career = &profile.progression.driving_jobs;
        let owner = Owner {
            profile: profile.id.clone(),
            career: profile.career_id().to_owned(),
        };
        if action == "career_trial_get" {
            return Ok(
                json!({"trial":room.club.trials.get(player).map(|trial| trial.view(world))}),
            );
        }
        if let Some(heat) = &room.club.team_race
            && heat.phase != crate::career_team_race::Phase::Results
        {
            if action == "career_trial_start" {
                return Err("The club course is reserved for a team race.".into());
            }
            if heat.holds_grid(player) || heat.driving(player) {
                return Err("Leave the team race from the Daily board first.".into());
            }
        }
        if room
            .club
            .pending
            .iter()
            .any(|finish| finish.owner.profile == owner.profile)
            || room.club.trials.get(player).is_some_and(Trial::settling)
        {
            return Err("Wait for the finish receipt to be saved.".into());
        }
        if action == "career_trial_start" {
            let activity: Activity = serde_json::from_value(request["activity"].clone())
                .map_err(|_| "Choose a listed sidequest or lap.")?;
            if !career.permits(activity) {
                return Err("That activity is completed or still locked.".into());
            }
            let day = timestamp() / DAY_SECONDS;
            if activity == Activity::DailyLap
                && profile
                    .daily_jobs
                    .as_ref()
                    .is_some_and(|daily| daily.day == day && daily.lap)
            {
                return Err("Today's lap reward is already earned.".into());
            }
            let course = Course::resolve(&room.physics)
                .ok_or("The test course is unavailable on this map revision.")?;
            // Drivers who arrived without a car use the normal session-only
            // spawn. Starting a job never changes ownership or an active car.
            if !room.physics.vehicles.contains_key(player) {
                room.spawn(player, "brz")?;
            }
            room.career_relocate(player, &course.grid, course.yaw)?;
            let body = room.physics.vehicles[player].body;
            let vehicle = room.game.entities[player]
                .vehicle_id
                .clone()
                .expect("validated road car");
            room.club.trials.insert(
                player.into(),
                Trial::new(id(), owner, activity, course, body, vehicle),
            );
            client.input_tx.send_replace(None);
        } else if action == "career_trial_fix" {
            let trial = room
                .club
                .trials
                .get(player)
                .ok_or("Start a diagnostic run first.")?;
            trial.check_fix(request["choice"].as_str().unwrap_or_default())?;
            let course = trial.course.clone();
            room.career_relocate(player, &course.grid, course.yaw)?;
            room.club
                .trials
                .get_mut(player)
                .expect("validated diagnostic trial")
                .verify_fix();
            client.input_tx.send_replace(None);
        } else if action == "career_trial_exit" {
            let course = Course::resolve(&room.physics).ok_or("The test course is unavailable.")?;
            let car = room
                .physics
                .vehicles
                .get(player)
                .ok_or("Get into a road car first.")?;
            if !course.contains(Point::from(*room.physics.bodies[car.body].translation())) {
                return Err("You are already outside the test apron.".into());
            }
            let (slots, yaw) = Course::return_slots(&room.physics)
                .ok_or("The marina return bays are unavailable.")?;
            room.career_relocate(player, &slots, yaw)?;
            room.club.trials.remove(player);
            client.input_tx.send_replace(None);
        } else if action == "career_trial_cancel" {
            room.club.trials.remove(player);
        } else {
            return Err("Unknown career job action.".into());
        }
        drop(data);
        let _ = client.tx.send(room.club.packet(player, world));
        Ok(json!({"trial":room.club.trials.get(player).map(|trial| trial.view(world))}))
    }

    pub(crate) async fn maintain_career_trials(&self) {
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
        let pending = {
            let Ok(room) = runtime.try_lock() else {
                return;
            };
            room.club.pending.clone()
        };
        if pending.is_empty() {
            return;
        }
        let mut data = self.data.lock().await;
        let previous = data.clone();
        let mut recorded = false;
        for finish in &pending {
            let Some(profile) = data.profiles.get_mut(&finish.owner.profile) else {
                continue;
            };
            let mut daily = profile.daily_jobs.clone().unwrap_or_default();
            let Some(progress) = profile.character_progression(&finish.owner.career) else {
                continue;
            };
            if let Some(balance) = progress.driving_jobs.settle(
                finish.activity,
                finish.id.clone(),
                finish.lap_ms,
                progress.cash,
                &mut daily,
                finish.day,
            ) {
                progress.cash = balance;
                profile.daily_jobs = Some(daily);
                recorded = true;
            }
        }
        drop(data);
        if recorded && let Err(error) = self.commit(previous).await {
            eprintln!("[career jobs] Retaining finish for retry: {error}");
            return;
        }
        let mut room = runtime.lock().await;
        for finish in &pending {
            room.acknowledge_career_finish(&finish.id);
        }
        drop(room);
        if recorded {
            self.publish().await;
        }
    }
}

impl WorldRuntime {
    pub(super) fn career_relocate(
        &mut self,
        player: &str,
        slots: &[[f32; 3]],
        yaw: f32,
    ) -> Result<(), String> {
        let id = self
            .game
            .entities
            .get(player)
            .and_then(|entity| entity.vehicle_id.as_deref())
            .ok_or("Get into a road car first.")?;
        let car = self
            .physics
            .vehicles
            .get(player)
            .ok_or("Get into a road car first.")?;
        if self.hub_walking(player)
            || self.physics.is_defeated(player)
            || car.config.motion != MotionClass::Ground
            || car.config.tracked
            || crate::physics::construction::is_construction_vehicle(id)
        {
            return Err("Use a working road car for the test course.".into());
        }
        if car.freight.is_some()
            || car.rideshare.is_some()
            || car.carried_by.is_some()
            || car.yard_custody
            || self.physics.trailers.contains_key(&car.body)
        {
            return Err("Finish your current transport job before using the test course.".into());
        }
        if self.physics.bodies[car.body].linvel().norm() > 1.5 {
            return Err("Stop the car before changing sites.".into());
        }
        self.physics
            .relocate_job_vehicle(player, slots, yaw)
            .map_err(str::to_owned)
    }

    pub(crate) fn step_career_trials(&mut self) {
        if self.club.trials.is_empty() {
            return;
        }
        let walking = &self.hub;
        let mut team_finishes = Vec::new();
        let mut team_withdrawals = Vec::new();
        for (player, trial) in &mut self.club.trials {
            let Some(client) = self.game.clients.get(player) else {
                continue;
            };
            let valid = !walking.as_ref().is_some_and(|hub| hub.walking(player))
                && self
                    .physics
                    .vehicles
                    .get(player)
                    .is_some_and(|car| car.body == trial.body)
                && self
                    .game
                    .entities
                    .get(player)
                    .and_then(|entity| entity.vehicle_id.as_deref())
                    == Some(&trial.vehicle)
                && !self.physics.is_defeated(player);
            let event = if valid && let Some(body) = self.physics.bodies.get(trial.body) {
                let grounded = self.physics.wheels.get(&trial.body).is_some_and(|wheels| {
                    wheels.iter().filter(|wheel| wheel.grounded).count() >= 2
                });
                trial.tick(
                    Point::from(*body.translation()),
                    body.linvel().norm(),
                    grounded,
                    self.game.tick,
                )
            } else if trial.invalidate() {
                Event::Update
            } else {
                Event::NoChange
            };
            if !matches!(event, Event::NoChange) {
                let _ = client.send(
                    json!({"type":"career_trial","world_id":self.game.room_id,
                    "trial":trial.view(self.game.room_id)})
                    .to_string(),
                );
            }
            if trial.activity == Activity::TeamRace {
                if let Event::Finish(finish) = event && let Some(time) = finish.lap_ms {
                    team_finishes.push((player.clone(), time, trial.owner.career.clone()));
                } else if trial.invalid() {
                    team_withdrawals.push(player.clone());
                }
            } else if let Event::Finish(finish) = event {
                self.club.pending.push(finish);
            }
        }
        // Same-tick finishers may share an elapsed time. Break that tie
        // consistently regardless of room iteration order.
        team_finishes.sort_by(|a, b| (a.1, &a.2).cmp(&(b.1, &b.2)));
        for (player, time, _) in team_finishes { self.apply_team_lap(&player, time); }
        for player in team_withdrawals { self.withdraw_team_racer(&player); }
    }

    fn acknowledge_career_finish(&mut self, id: &str) {
        self.club.pending.retain(|finish| finish.id != id);
        self.club.trials.retain(|player, trial| {
            if trial.id != id {
                return true;
            }
            if let Some(tx) = self.game.clients.get(player) {
                let _ = tx.send(
                    json!({"type":"career_trial","world_id":self.game.room_id,"trial":null})
                        .to_string(),
                );
            }
            false
        });
    }
}
