//! One immutable map and one isolated Rapier world per occupied game world.
//! The server's existing 60 Hz scheduler ticks all worlds; idle worlds are dropped.
mod regional_land;
pub(crate) mod parking_support;
mod horton_signal;
use crate::{
    physics::{PhysicsWorld, SIMULATION_DT},
    spawn::Team,
    state::{EntityType, InputPacket, SharedGameState, VehicleConfigPayload},
    vehicle_debug::DebugFlags,
};
use rapier3d::prelude::RigidBodyHandle;
use serde_json::json;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{watch};

mod regional;
pub(crate) mod work_equipment;
pub(crate) mod fork_transfer;

#[derive(Debug, Clone)]
pub struct RoundPlayerSnapshot {
    pub player_id: String,
    pub team: Team,
    pub vehicle_id: Option<String>,
    pub appearance: crate::alpha::appearance::HeroAppearance,
    pub health: crate::vehicle_health::VehicleHealth,
}
#[derive(Debug, Clone)]
pub struct CompletedRound {
    pub result: crate::ctf::CtfCompletion,
    pub players: Vec<RoundPlayerSnapshot>,
}
pub(crate) enum SpawnSite {
    Team,
    PointLoma,
    Exit5a { inside: bool },
    PalmNorth { left: bool },
    PalmAvenue { west: bool },
    PalmFlyover { left: bool },
    Home(Option<([f32; 4], &'static str)>),
}

pub struct WorldRuntime {
    // A saved edit may replace a deck while a disconnected driver retains
    // this physics room. Never reconfirm that bay using superseded support.
    pub(crate) saved_parking_support: Option<parking_support::ParkingSupport>,
    regional_land: Option<regional_land::RegionalStream>,
    pub(crate) mixed_live: Option<crate::world::regional_mixed_room::MixedRoom>,
    pub(crate) strand_live: Option<crate::world::strand_live::LiveRoom>,
    horton: Option<horton_signal::Signal>,
    pub game: SharedGameState,
    pub physics: PhysicsWorld,
    pub round: Option<crate::ctf::CtfRound>,
    round_players: HashMap<String, RoundPlayerSnapshot>,
    round_completion: Option<CompletedRound>,
    completion_captured: bool,
    harbor_intel: crate::harbor::HarborIntel,
    pub(crate) hub: Option<crate::hub::Hub>,
    pub(crate) transport: crate::server::friend_transport::Service,
    pub(crate) yard: crate::server::yard::Service,
    pub(crate) club: crate::career_course::Club,
    regional: regional::Readiness,
}
impl WorldRuntime {
    pub(crate) fn streamed_trial(&self)->bool { self.strand_live.is_some() || self.mixed_live.is_some() }
    pub fn new(id: usize, map: &str) -> Result<Self, String> {
        let physics=if crate::harbor::VARIANTS.contains(&map) {
            PhysicsWorld::for_harbor_room(id,map).map_err(|e|e.to_string())?
        } else {
            let mut physics=PhysicsWorld::new();
            physics.select_map(map).map_err(|e|e.to_string())?;
            physics
        };
        let mut game = SharedGameState::new();
        game.room_id = id;
        let mut room = Self::from_parts(game, physics);
        room.regional_land = regional_land::RegionalStream::installed(&room.physics);
        Ok(room)
    }
    pub fn from_parts(game: SharedGameState, physics: PhysicsWorld) -> Self {
        let mut regional = regional::Readiness::new(&physics);
        for id in game.clients.keys() { regional.connect(id); }
        // Editor Test Drive uses the same authored approaches as a shared room.
        let horton = horton_signal::Signal::installed(&physics);
        Self { game, physics, saved_parking_support: None, regional_land: None, mixed_live: None, strand_live: None, regional, horton, round: None, round_players: HashMap::new(), round_completion: None, completion_captured: false,
            harbor_intel: Default::default(), hub: None, yard: Default::default(), transport: Default::default(), club: Default::default() }
    }
    pub fn enable_hub(&mut self) { self.hub = Some(crate::hub::Hub::default()); }
    pub fn hub_walking(&self, id: &str) -> bool { self.hub.as_ref().is_some_and(|hub| hub.walking(id)) }
    pub fn hub_feet(&self, id: &str) -> Option<[f32; 3]> { self.hub.as_ref()?.feet(id) }
    pub(crate) fn taxi_view(&self, player: &str) -> serde_json::Value {
        match &self.hub {
            Some(hub) => {
                let mut taxi = hub.taxi_view(player, &self.physics, self.game.tick);
                if taxi["active"]["can_board"] == true && let Some(id) = taxi["active"]["id"].as_str()
                    && let Some(driver) = self.player_ride_driver(player, id) {
                    taxi["active"]["can_board"] = json!(self.at_claimed_pickup(driver, id));
                }
                taxi
            }
            None => json!({"available": false, "can_enter_home": false, "active": null}),
        }
    }
    pub(crate) fn taxi_command(&mut self, player: &str, command: &str, choice: &str) -> Result<&'static str, String> {
        if !self.game.clients.contains_key(player) || self.round.is_some() || !self.physics.land_tornado
            || self.physics.active_map_id() != Some("harbor_loop") {
            return Err("Harbor Taxi serves Harbor Loop free drive.".into());
        }
        if command == "taxi_board" && self.player_ride_driver(player, choice).is_some() {
            return self.board_player_ride(player, choice);
        }
        let seek_driver = command == "taxi_request" && self.game.clients.keys().any(|driver|
            driver != player && crate::server::rideshare::live_driver_available(self, driver));
        let hub = self.hub.as_mut().ok_or("Harbor Taxi needs a world with walking enabled.")?;
        if command == "taxi_fallback" { return hub.taxi_fallback(player, choice, self.game.tick).map_err(str::to_owned); }
        hub.taxi_command(player, command, choice, &self.physics, self.game.tick,
            self.yard.at_overflow(player), seek_driver).map_err(str::to_owned)
    }
    pub fn uri_definition(&self) -> Option<crate::uri::Definition> {
        self.hub.as_ref()?;
        if self.round.is_some() { return None; }
        crate::uri::Definition::resolve(&self.physics)
    }
    pub fn quest_definition(&self) -> Option<crate::harbor_delivery::Definition> {
        self.hub.as_ref()?;
        if self.round.is_some() { return None; }
        crate::harbor_delivery::Definition::resolve(&self.physics)
    }
    pub(crate) fn in_taxi(&self, player: &str) -> bool {
        self.hub.as_ref().is_some_and(|hub| hub.in_taxi(player))
    }
    pub(crate) fn walker_has_support(&self, player: &str, feet: [f32; 3]) -> bool {
        self.game.clients.contains_key(player) && self.hub.as_ref().is_some_and(|hub|
            hub.validate_reach(player, feet, &self.physics, crate::harbor_delivery::REACH).is_ok())
    }
    pub fn validate_quest_reach(&self, id: &str, world: usize, target: [f32; 3]) -> Result<(), &'static str> {
        if self.in_taxi(id) { return Err("Finish your taxi ride before interacting."); }
        if self.game.room_id != world || !self.game.clients.contains_key(id) {
            return Err("Join Harbor Gate before interacting.");
        }
        self.hub.as_ref().ok_or("This world does not support walking interactions.")?
            .validate_reach(id, target, &self.physics, crate::harbor_delivery::REACH)
    }
    #[cfg(test)]
    pub(crate) fn place_test_walker(&mut self, id: &str, feet: [f32; 3], grounded: bool) {
        self.hub.as_mut().expect("test hub enabled").place_test_walker(id, feet, grounded);
    }
    pub fn hub_input(&mut self, id: &str, world: usize, input: crate::hub::Motion) {
        if world == self.game.room_id && self.game.clients.contains_key(id) {
            if let Some(hub) = &mut self.hub { hub.input(id, input, self.game.tick); }
        }
    }
    fn authorize_hub_target(&self, id: &str, target: Option<&str>) -> Result<(), &'static str> {
        // Standing changes no vehicle or room. Never strand a seated player
        // because another player started an event or the parked car moved.
        if target == Some("bench:stand") { return Ok(()); }
        if target.is_some_and(|t| t.starts_with("bench:"))
            && (self.round.is_some() || !self.mixed_live.as_ref().is_some_and(|live| live.walkable())) {
            return Err("These benches are available at Palm Avenue station.");
        }
        if self.game.kayak_bows.values().any(|bow| bow == id) { return Err("Leave the kayak bow seat first."); }
        if self.transport_loaded(id) { return Err("Unload the transported car before changing seats."); }
        if self.rideshare_busy(id) { return Err("Finish or cancel your fare before leaving the driver seat."); }
        if self.yard_held(id) { return Err("Reclaim your vehicle through Dispatch at the yard first."); }
        if self.mixed_live.is_some() && (self.club.team_race.is_some() || self.club.trials.contains_key(id)
            || self.game.bus_rides.contains_key(id)
            || self.hub.as_ref().and_then(|h|h.visit.as_ref()).is_some_and(|v|v.driver == id && v.started.is_some())) {
            return Err("Finish the current ride, event or delivery first.");
        }
        let entity = self.game.entities.get(id).ok_or("Spawn your road car first.")?;
        if !entity.vehicle_id.as_deref().is_some_and(|model| match &self.mixed_live {
            Some(live) => live.walkable() && crate::hub::travel::WALKING_MODELS.contains(&model),
            None => crate::hub::supports_vehicle(model),
        }) {
            return Err("Choose a supported road car in the garage before getting out.");
        }
        Ok(())
    }
    pub fn hub_interact(&mut self, id: &str, world: usize, target: Option<&str>) -> Result<bool, &'static str> {
        if world != self.game.room_id || !self.game.clients.contains_key(id) { return Err("Join the staging hub first."); }
        self.authorize_hub_target(id, target)?;
        let hub = self.hub.as_mut().ok_or("Walking is available in the staging Open World.")?;
        let entity = self.game.entities.get_mut(id);
        let model = entity.as_deref().and_then(|e| e.vehicle_id.as_deref()).unwrap_or_default();
        hub.interact_with_readiness(id, target, model, self.game.tick, &mut self.physics,
            |from, to, radius| self.mixed_live.as_ref().is_none_or(|live| live.walker_ready(to))
                && self.regional.permits_walker(id, from, to, radius))?;
        if let Some(entity) = entity { entity.last_packet = None; }
        if hub.walking(id) && let Some(vehicle) = self.physics.vehicles.get_mut(id) { vehicle.rideshare = None; }
        if let Some(frame) = hub.frame(self.game.room_id, self.game.tick, |id| self.game.clients.contains_key(id)) {
            self.game.hub_frame = Some(frame.into());
        }
        Ok(hub.walking(id))
    }
    /// Server admission owns eligibility and calls start only after its roster gate.
    pub fn configure_round(&mut self, mode: crate::alpha::Mode, training: bool) -> Result<(),String> {
        self.configure_round_format(mode.into(),training)
    }
    pub fn configure_round_format(&mut self, format:crate::alpha::MatchFormat, training:bool)->Result<(),String>{
        if self.round.is_some(){return Ok(());}
        let mode=match format.mode {crate::alpha::Mode::Quickplay=>"quickplay",crate::alpha::Mode::Competitive=>"competitive",crate::alpha::Mode::Skirmish=>"skirmish",_=>return Err("Only matchmaking worlds run CTF rounds.".into())};
        self.round=Some(crate::ctf::CtfRound::new(mode,training,self.physics.ctf_bases()?)?);
        self.round.as_mut().unwrap().team_size=format.team_size;
        self.game.match_state=self.round_view();Ok(())
    }
    pub fn round_view(&self) -> Option<crate::ctf::CtfView> {self.round.as_ref().map(|r|r.view())}
    pub fn validate_hero_change_location(&self, player: &str) -> Result<(), String> {
        if let Some(round) = &self.round {
            if round.phase == crate::ctf::CtfPhase::Ended {
                return Err("This match has ended.".into());
            }
            if self.physics.vehicles.contains_key(player) && !self.physics.can_change_hero_at_spawn(player) {
                return Err("Hero changes require an active vehicle in your team's spawn area and no flag in tow.".into());
            }
        }
        Ok(())
    }
    fn round_observations(&self) -> Vec<crate::ctf::CtfPlayer> {
        self.game.entities.values().filter_map(|entity|{
            let vehicle=self.physics.vehicles.get(&entity.id)?;let body=self.physics.bodies.get(vehicle.body)?;let p=body.translation();
            Some(crate::ctf::CtfPlayer{player_id:entity.id.clone(),team:entity.team,position:[p.x,p.y,p.z],alive:!self.physics.is_defeated(&entity.id)&&self.game.clients.contains_key(&entity.id),resetting:self.physics.ctf_reset_players.contains(&entity.id),grounded:self.physics.wheels.get(&vehicle.body).is_some_and(|wheels|wheels.iter().any(|wheel|wheel.grounded)),vehicle_id:entity.vehicle_id.clone()})
        }).collect()
    }
    pub fn start_round(&mut self) -> Result<(),String> {
        if self.round.as_ref().is_none_or(|r|r.phase!=crate::ctf::CtfPhase::Waiting){return Err("Prepare a waiting round first.".into());}
        if ![Team::Red,Team::Blue].iter().all(|team|self.game.entities.values().any(|e|e.team==*team && self.game.clients.contains_key(&e.id) && self.physics.vehicles.contains_key(&e.id))){return Err("Both teams need a spawned vehicle.".into());}
        self.physics.prepare_ctf_round()?;self.game.clear_round_inputs();
        let observations=self.round_observations();self.round.as_mut().unwrap().start(&observations)?;
        self.round_players.clear();self.round_completion=None;self.completion_captured=false;self.capture_round_players();self.game.match_state=self.round_view();
        // Enemies did not receive chassis-specific setup during selection.
        for (id,vehicle) in &self.physics.vehicles {self.game.broadcast_vehicle_config(id,vehicle);}
        Ok(())
    }
    fn capture_round_player(&mut self,id:&str) {
        let Some(entity)=self.game.entities.get(id)else{return;};let Some(health)=self.physics.vehicle_health.get(id)else{return;};
        self.round_players.insert(id.into(),RoundPlayerSnapshot{player_id:id.into(),team:entity.team,vehicle_id:entity.vehicle_id.clone(),appearance:entity.appearance.clone(),health:health.clone()});
    }
    fn capture_round_players(&mut self){let ids:Vec<_>=self.game.entities.keys().cloned().collect();for id in ids{self.capture_round_player(&id);}}
    fn advance_round(&mut self) {
        if self.round.as_ref().is_none_or(|r|r.phase==crate::ctf::CtfPhase::Ended){self.game.match_state=self.round_view();return;}
        let observations=self.round_observations();self.round.as_mut().unwrap().tick_with_rams(SIMULATION_DT,&observations,&self.physics.dislodged_carriers);self.physics.dislodged_carriers.clear();self.physics.ctf_reset_players.clear();
        let carriers=self.round.as_ref().unwrap().carriers();
        for id in carriers.difference(&self.physics.ctf_carriers){if let Some(h)=self.physics.vehicle_health.get_mut(id){h.spawn_protection_s=0.0;}}
        self.physics.ctf_carriers=carriers;
        if !self.completion_captured && self.round.as_ref().is_some_and(|r|r.phase==crate::ctf::CtfPhase::Ended) {
            // Leaving drivers are saved on departure. Take the remaining totals
            // on the scoring tick so the final hit or capture is included.
            self.capture_round_players();
            if let Some(result)=self.round.as_ref().unwrap().completion() {
                let mut players:Vec<_>=self.round_players.values().cloned().collect();
                players.sort_by(|a,b|a.player_id.cmp(&b.player_id));
                self.round_completion=Some(CompletedRound{result:result.clone(),players});
                self.completion_captured=true;
            }
        }
        self.game.match_state=self.round_view();
    }
    pub fn take_round_completion(&mut self) -> Option<CompletedRound>{self.round_completion.take()}
    pub fn restore_round_completion(&mut self,event:CompletedRound){if self.round_completion.is_none(){self.round_completion=Some(event);}}
    pub fn join(
        &mut self,
        id: &str,
        tx: crate::outbox::Sender,
        frame: impl Into<crate::snapshot_wire::SnapshotSender>,
        input: watch::Receiver<Option<InputPacket>>,
        preferred: Option<Team>,
        capacity: usize,
    ) -> Team {
        let side_limit = capacity.div_ceil(2);
        let preferred = preferred.filter(|team| {
            self.game
                .entities
                .values()
                .filter(|entity| entity.team == *team)
                .count()
                < side_limit
        });
        let spawn = self
            .game
            .spawns
            .allocate_in_room(id.into(), self.game.room_id, preferred);
        self.game.register_client(id.into(), tx, frame, input);
        self.game.add_entity(id, EntityType::Vehicle);
        self.game.apply_spawn_info(&spawn);
        self.regional.connect(id);
        spawn.team
    }
    /// No transport remains for a leased practice body. Clear all held intent.
    pub fn detach(&mut self,id:&str){
        if let Some(stream) = &mut self.regional_land { stream.forget(id); }
        if self.club.team_race.as_ref().is_some_and(|heat| heat.holds_grid(id)
            || heat.pending_invite().is_some_and(|invite| invite.guest_player == id)) {
            self.withdraw_team_racer(id);
        }
        self.transport.disconnect(id);
        self.yard.cancel_countdown(id);
        self.clear_kayak_seat(id);
        self.release_bus_rides(id);
        if let Some(hub) = &mut self.hub { hub.suspend(id); }
        self.harbor_intel.forget_connection(id);
        if let Some(v) = self.physics.vehicles.get(id) { self.physics.drafting.cancel(v.body); }
        self.game.unregister_client(id);
        // Keep a leased body guarded while peers remain in this room. No old
        // socket readiness survives detach or the later connection rebind.
        self.regional.connect(id);
        self.physics.suspend_shields(id);
        if let Some(e)=self.game.entities.get_mut(id){e.last_packet=None;}
        if let Some(v)=self.physics.vehicles.get_mut(id){v.throttle=0.0;v.steer=0.0;v.brake=1.0;v.handbrake=0.0;v.ram.cancel();}
        if let Some(c)=self.physics.combat_poses.get_mut(id){c.fire=false;c.ram=false;}
    }
    pub fn resume(&mut self,old:&str,new:&str,connection:&crate::server::Connection)->bool{
        if !self.game.entities.contains_key(old)||!self.physics.vehicles.contains_key(old){return false;}
        // Keep the replacement socket's freshly admitted terrain window.
        let regional_land = self.regional_land.take();
        self.leave(new); // Release the temporary admission entity, not the leased body.
        self.regional_land = regional_land;
        if !self.physics.reassign_player(old,new){return false;}
        if let Some(trial) = self.club.trials.remove(old) {
            self.club.trials.insert(new.into(), trial);
        }
        if let Some(heat) = &mut self.club.team_race { heat.resume(old, new); }
        self.transport.resume(old, new);
        self.yard.resume(old, new);
        if let Some(hub) = &mut self.hub { hub.resume(old, new); }
        self.round_players.remove(old); // the resumed driver now has the replacement connection ID
        let mut entity=self.game.entities.remove(old).unwrap();entity.id=new.into();entity.last_packet=None;
        self.game.entities.insert(new.into(),entity);
        self.game.register_client(new.into(),connection.tx.clone(),connection.frame.clone(),connection.input.clone());
        // Admission starts at the team pad. Queue the retained body's terrain
        // before spawn_ready instead of waiting up to six simulation ticks.
        self.update_regional_land(Some(new));
        self.regional.remove(old); self.regional.connect(new); true
    }
    pub fn leave(&mut self, id: &str) {
        if let Some(stream) = &mut self.regional_land { stream.forget(id); }
        self.regional.remove(id);
        self.withdraw_team_racer(id);
        self.club.trials.remove(id);
        self.clear_kayak_seat(id);
        self.release_bus_rides(id);
        self.leave_parking_tow(id);
        self.leave_transport(id);
        self.yard.remove(id);
        if let Some(hub) = &mut self.hub { hub.remove(id); }
        self.harbor_intel.forget_connection(id);
        if self.round.as_ref().is_some_and(|r|r.phase==crate::ctf::CtfPhase::Running){self.capture_round_player(id);}
        if let Some(round)=&mut self.round{round.remove_player(id);}
        self.physics.despawn_vehicle_for_player(id);
        if let Some(entity) = self.game.entities.get(id) {
            self.game.spawns.release(self.game.room_id, entity.team);
        }
        self.game.unregister_client(id);
        self.game.remove_entity(id);
    }
    // Both stock fleet and career cars publish a new physics body here.
    // Retaining an existing body must preserve equipment and fuel state.
    pub(crate) fn attach_spawned_vehicle(&mut self, id: &str, model: &str, handle: RigidBodyHandle) {
        self.game.attach_body(id, handle);
        self.game.set_vehicle_id(id, model);
        if let Some(vehicle) = self.physics.vehicles.get(id) {
            self.game.broadcast_vehicle_config(id, vehicle);
        }
    }

    pub fn spawn(&mut self, id: &str, vehicle: &str) -> Result<(), String> {
        self.spawn_for_departure(id, vehicle, SpawnSite::Team)
    }
    pub(crate) fn spawn_for_departure(&mut self, id: &str, vehicle: &str, site: SpawnSite) -> Result<(), String> {
        self.spawn_with_home_ride(id, vehicle, site, None)
    }

    pub(crate) fn spawn_with_home_ride(&mut self, id: &str, vehicle: &str, site: SpawnSite,
        home_ride: Option<&serde_json::Value>) -> Result<(), String> {
        let entity = self
            .game
            .entities
            .get(id)
            .ok_or("Join a world before spawning.")?;
        let team = entity.team;
        let newly_spawned = !self.physics.vehicles.contains_key(id);
        if newly_spawned && let Some(live) = &self.strand_live {
            live.admit_vehicle(vehicle,self.physics.vehicles.len())?;
        }
        let mut origin = None;
        let mut installed_home = None;
        if newly_spawned && let Some(live) = &mut self.mixed_live {
            if vehicle != "brz" && self.round.is_none() && crate::hub::supports_vehicle(vehicle)
                && let SpawnSite::Home(home) = site
            {
                // Additional road chassis use the fleet's measured, fully supported
                // bay or street, never a team spawn or a diagnostic starting grid.
                let base = crate::vehicle_setup::config_for_vehicle(vehicle).ok_or("Unknown vehicle.")?;
                let config = crate::vehicle_tuning::regional_ride(base, home_ride)?;
                let (handle, label) = live.spawn_fitted_garage_vehicle(
                    &mut self.physics, id, vehicle, team.as_str(), home, config,
                )?;
                origin = Some(label);
                installed_home = Some(handle);
            } else {
                live.admit_vehicle(vehicle,self.physics.vehicles.len())?;
            }
        }
        let handle = if let Some(handle) = installed_home {
            handle
        } else if let SpawnSite::Exit5a { inside } = site {
            let live = self.mixed_live.as_mut().ok_or("Exit 5A is not installed.")?;
            live.spawn_exit_5a(&mut self.physics, id, vehicle, team.as_str(), inside)?
        } else if let SpawnSite::PalmNorth { left } = site {
            let live = self.mixed_live.as_mut().ok_or("Palm northbound is not installed.")?;
            live.spawn_palm_north(&mut self.physics, id, vehicle, team.as_str(), left)?
        } else if let SpawnSite::PalmAvenue { west } = site {
            let live = self.mixed_live.as_mut().ok_or("Palm Avenue is not installed.")?;
            live.spawn_palm_avenue(&mut self.physics, id, vehicle, team.as_str(), west)?
        } else if let SpawnSite::PalmFlyover { left } = site {
            let live = self.mixed_live.as_mut().ok_or("The Palm flyover is not installed.")?;
            live.spawn_palm_flyover(&mut self.physics, id, vehicle, team.as_str(), left)?
        } else if matches!(site, SpawnSite::PointLoma) {
            let live = self.mixed_live.as_mut().ok_or("Point Loma is not installed.")?;
            live.spawn_point_loma(&mut self.physics, id, vehicle, team.as_str())?
        } else if let Some(current) = self.physics.vehicles.get(id) {
            if entity.vehicle_id.as_deref() != Some(vehicle) {
                return Err("Your active vehicle differs from this request. Leave the current world, then return from Garage to change cars.".into());
            }
            current.body
        } else {
            // The native map pins collision at both homes. The physics admission
            // synchronizes new bodies, checks the padded hull and checks all four
            // wheels before recording a recovery pose. Never move a live driver.
            let mut home_spawn = None;
            let mut home_config = None;
            if let SpawnSite::Home(candidate) = site {
                // Use the same validated geometry at the bay, street and
                // regional fallback. Never refit a car after spawn_ready.
                let base = crate::vehicle_setup::config_for_vehicle(vehicle).ok_or("Unknown vehicle.")?;
                let config = if vehicle == "brz" && self.mixed_live.is_some() && self.round.is_none() {
                    crate::vehicle_tuning::regional_ride(base, home_ride)?
                } else { base };
                home_config = Some(config);
                origin = Some("regional_start");
                if let Some((pose, label)) = candidate {
                    if let Ok(body) = self.physics.spawn_vehicle_at_site(
                        id.into(), vehicle, team.as_str(), config, None, Some(pose),
                    ) {
                        home_spawn = Some(body);
                        origin = Some(label);
                    }
                }
                // Use local public pavement if the family bay is unavailable.
                // A moved-in player's other residence keeps its own fallback.
                if home_spawn.is_none() && !matches!(candidate, Some((_, "imperial_beach")))
                    && let Some(live) = self.mixed_live.as_mut()
                    && let Some(body) = live.logan_street(&mut self.physics, id, vehicle, team.as_str(), config)
                {
                    home_spawn = Some(body);
                    origin = Some("logan_street");
                }
            }
            match (home_spawn, home_config) {
                (Some(body), _) => body,
                (None, Some(config)) => self.physics.spawn_vehicle_with_config(id.into(), vehicle, team.as_str(), config)?,
                (None, None) => self.physics.spawn_vehicle_for_player(id.into(), [0.0; 3], vehicle, team.as_str())?,
            }
        };
        if newly_spawned {
            self.attach_spawned_vehicle(id, vehicle, handle);
        } else {
            self.game.attach_body(id, handle);
        }
        self.send_regional_state(id);
        let tx = self.game.clients.get(id).ok_or("The connection closed.")?;
        // Map arrives on join/restore or a real map edit; spawning does not reinstall it.
        let mut ready = json!({"type":"spawn_ready","player_id":id,"vehicle":vehicle,
            "map":self.physics.active_map_id(),"newly_spawned":newly_spawned});
        if let Some(label) = origin {
            ready["garage_origin"] = json!(label);
        }
        let _ = tx.send(ready.to_string());
        Ok(())
    }
    pub fn send_existing_configs(&self, viewer:&str, tx: &crate::outbox::Sender) {
        for (id, vehicle) in &self.physics.vehicles {
            if !self.game.can_receive_vehicle_identity(viewer,id){continue;}
            let _=tx.send(json!({"type":"vehicle_config","data":VehicleConfigPayload::new(id,vehicle.config)}).to_string());
        }
    }
    fn refresh_hub_characters(&mut self) -> bool {
        let Some(hub) = &mut self.hub else { return false; };
        let connected = self.game.entities.iter().filter(|(id, _)| self.game.clients.contains_key(*id))
            .filter_map(|(id, entity)| entity.character.as_ref().map(|character| (id.as_str(), character)));
        let frame = hub.character_frame(self.game.room_id, connected);
        let changed = self.game.hub_characters_frame.as_ref().is_none_or(|old| !Arc::ptr_eq(old, &frame));
        self.game.hub_characters_frame = Some(frame);
        changed
    }
    pub fn tick(&mut self, lock_ms: f64) -> usize {
        self.advance_team_race();
        self.service_transports();
        let characters_changed = self.refresh_hub_characters();
        if self.round.as_ref().is_some_and(|r|r.phase==crate::ctf::CtfPhase::Ended){
            self.physics.barrages.clear();self.game.clear_round_inputs();self.game.match_state=self.round_view();return self.game.publish_physics_frame(&self.physics);
        }
        if self.physics.vehicles.is_empty() || self.game.clients.is_empty() {
            self.physics.barrages.clear();
            self.advance_round();
            // The last walker can leave while a connected observer has no car.
            // Publish that removal once even though there is no physics to step.
            let motion = self.hub.as_mut().and_then(|hub|
                hub.frame(self.game.room_id, self.game.tick, |id| self.game.clients.contains_key(id)));
            let motion_changed = motion.is_some();
            if let Some(frame) = motion { self.game.hub_frame = Some(frame.into()); }
            return if characters_changed || motion_changed { self.game.publish_physics_frame(&self.physics) } else { 0 };
        }
        let started = std::time::Instant::now();
        self.game.collect_input_packets();
        self.service_kayak_bows();
        let mut debug = DebugFlags::NONE;
        // Resolve the two drivers together, after both input packets are applied.
        let paired = self.physics.vehicles.len() == 2 && self.physics.vehicles.values().any(|car| car.forks.is_some());
        let mut operator = None;
        let mut receiver = None;
        for entity in self.game.entities.values_mut() {
            let pickup = entity.vehicle_id.as_deref() == Some(work_equipment::CENTENNIAL);
            let forklift = entity.vehicle_id.as_deref() == Some(crate::physics::construction::FORKLIFT);
            let mut permitted = true;
            if entity.emergency.is_some() || pickup || forklift {
                let blocked = self.round.is_some() || !self.game.clients.contains_key(&entity.id)
                    || entity.awaiting_control_release || self.game.bus_rides.contains_key(&entity.id)
                    || self.game.kayak_bows.values().any(|bow| bow == &entity.id)
                    || self.hub.as_ref().is_some_and(|hub| hub.walking(&entity.id) || hub.in_taxi(&entity.id))
                    || self.physics.is_defeated(&entity.id)
                    || self.physics.vehicles.get(&entity.id).is_none_or(|v| v.body != entity.body_handle
                        || v.yard_custody || v.carried_by.is_some());
                if blocked {
                    permitted = false;
                    if forklift && let Some(forks) = self.physics.vehicles.get_mut(&entity.id).and_then(|car| car.forks.as_mut()) {
                        forks.interrupt();
                    }
                    if let Some(signal) = &mut entity.emergency {
                        signal.set(crate::emergency_vehicle::Mode::Off, self.game.tick);
                    }
                    if pickup && let Some(car) = self.physics.vehicles.get_mut(&entity.id) {
                        car.bed_load.cancel();
                    }
                }
            }
            if self.club.team_race.as_ref().is_some_and(|heat| heat.holds_grid(&entity.id)) {
                entity.last_packet = None;
                crate::hub::park(&mut self.physics, &entity.id);
                continue;
            }
            if self.game.kayak_bows.values().any(|bow| bow == &entity.id) { continue; }
            if self.game.bus_rides.contains_key(&entity.id) {
                entity.last_packet = None;
                crate::hub::park(&mut self.physics, &entity.id);
                continue;
            }
            if entity.awaiting_control_release {
                // A disconnect can return a passenger while a control is still held.
                // Require a fresh neutral sample before driving the parked vehicle.
                let neutral = entity.last_packet.take().is_some_and(|packet| {
                    packet.throttle.abs() < 0.02 && packet.steer.abs() < 0.05 &&
                        packet.playerMask & (1 << 5) == 0 && packet.combat.as_ref().is_none_or(|p| !p.fire && !p.ram)
                });
                entity.awaiting_control_release = !neutral;
                crate::hub::park(&mut self.physics, &entity.id);
                continue;
            }
            if self.physics.vehicles.get(&entity.id).is_some_and(|v| v.yard_custody || v.carried_by.is_some()) {
                entity.last_packet = None;
                if let Some(tool) = &mut entity.work { tool.reset(); }
                continue;
            }
            if self.hub.as_ref().is_some_and(|hub| hub.walking(&entity.id)) {
                entity.last_packet = None;
                crate::hub::park(&mut self.physics, &entity.id);
                continue;
            }
            // Consume dead inputs without caching them across respawn. A held
            // packet from before defeat must never restart driving or firing.
            if self.physics.is_defeated(&entity.id) {
                entity.last_packet = None;
                if let Some(tool) = &mut entity.work { tool.reset(); }
                continue;
            }
            if entity.body_handle == RigidBodyHandle::invalid() {
                continue;
            }
            if let Some(packet) = &entity.last_packet {
                debug |= DebugFlags::from_bits_truncate(packet.debug_mask.unwrap_or(0));
                self.physics
                    .apply_player_input_packet(&entity.id, packet);
                self.physics.combat_tick(&entity.id,packet.seq,packet.combat.as_ref());
            }
            if (entity.work.is_some() || forklift)
                && let Some(car) = self.physics.vehicles.get(&entity.id)
            {
                // Road inputs are cached across ticks. A lost release must not
                // drive a lift indefinitely or count as releasing a floor stop.
                let mask = entity.last_packet.as_ref()
                    .filter(|_| permitted && self.game.clients.contains_key(&entity.id)
                        && self.game.tick.saturating_sub(entity.last_input_tick) < 30)
                    .map(|input| input.playerMask);
                let supported = car.tires.request.is_none()
                    && self.physics.wheels.get(&car.body)
                        .is_some_and(|ws| ws.len() == car.config.wheels && ws.iter().all(|w| w.grounded))
                    && self.physics.bodies.get(car.body).is_some_and(|body| {
                        body.linvel().norm() < 0.5 && body.angvel().norm() < 0.5
                            && (body.rotation() * rapier3d::prelude::Vector::y()).y >= 0.9
                    });
                let parked = car.cockpit.parked();
                let ready = permitted && parked && supported
                    && car.body == entity.body_handle && car.throttle.abs() < 0.05
                    && self.round.is_none() && self.club.team_race.is_none()
                    && !self.club.trials.contains_key(&entity.id)
                    && !car.delivery_pallet && car.freight.is_none();
                let driver = fork_transfer::Driver { id: &entity.id, mask, parked, supported, ready };
                if car.forks.is_some() {
                    if paired {
                        operator = Some(driver);
                    } else {
                        fork_transfer::step(&mut self.physics, Some(driver), None);
                    }
                } else if let Some(tool) = &mut entity.work {
                    if pickup && paired {
                        receiver = Some((driver, tool));
                    } else {
                        fork_transfer::step_tool(&mut self.physics, driver, tool, pickup);
                    }
                }
            }
        }
        if operator.is_some() || receiver.is_some() {
            fork_transfer::step(&mut self.physics, operator, receiver);
        }
        if (self.game.tick+1)%crate::snapshot_wire::AUX_DIVISOR!=0 {debug=DebugFlags::NONE;}
        self.physics.set_debug_flags(debug);
        let physics_started = std::time::Instant::now();
        self.physics.move_drawbridges(self.game.tick as u64 + 1);
        // A live map replacement and a late join must see the same wave phase.
        self.physics.simulation_time_s = self.game.tick as f64 / crate::physics::SIMULATION_HZ;
        self.service_yard();
        self.regional_before_step();
        self.physics.drafting.inactive.clear();
        for (id, car) in &self.physics.vehicles {
            if !self.game.clients.contains_key(id) || self.hub_walking(id) || self.game.bus_rides.contains_key(id) {
                self.physics.drafting.inactive.insert(car.body);
            }
        }
        if let Some(live) = &mut self.strand_live {
            if !live.before_step(&mut self.physics) {
                return self.game.publish_physics_frame(&self.physics);
            }
        }
        if let Some(live) = &mut self.mixed_live && !live.before_step_with_walkers(
            &mut self.physics, self.hub.iter().flat_map(|hub| hub.walker_positions()),
        ) {
            return self.game.publish_physics_frame(&self.physics);
        }
        self.physics.step(SIMULATION_DT);
        if let Some(live) = &mut self.mixed_live { live.after_step(&mut self.physics); }
        self.service_bus_rides();
        if let Some(live) = &mut self.strand_live {
            if !live.after_step(&mut self.physics) {
                return self.game.publish_physics_frame(&self.physics);
            }
        }
        if self.game.tick % 6 == 0 { self.stream_regional_land(); self.update_horton(); }
        self.regional_after_step();
        self.step_career_trials();
        self.service_roadside();
        if self.game.tick % 4 == 0 && let Some(hub) = &mut self.hub {
            hub.refresh_shared_destinations(|id| self.yard.at_overflow(id));
        }
        self.service_player_rides();
        self.service_regional_delivery();
        if let Some(hub) = &mut self.hub {
            hub.service_taxis(&self.physics, self.game.tick, |id| self.yard.at_overflow(id));
            hub.step_with_readiness(&self.physics, self.game.tick,
                |id, from, to, radius| self.mixed_live.as_ref().is_none_or(|live| live.walker_ready(to))
                    && self.regional.check_walker(id, from, to, radius));
            if (self.game.tick % 4 == 0 || self.game.hub_frame.is_none())
                && let Some(frame) = hub.frame(self.game.room_id, self.game.tick, |id| self.game.clients.contains_key(id))
            {
                self.game.hub_frame = Some(frame.into());
            }
        }
        self.publish_regional_changes();
        self.harbor_intel.tick(&self.game,&self.physics);
        self.physics.advance_field_service(SIMULATION_DT, |id| self.game.clients.contains_key(id));
        self.physics.advance_guard_boosts(SIMULATION_DT, |id| self.game.clients.contains_key(id));
        // Award charge before advancing the effect so its final frame publishes exactly zero.
        self.physics.advance_health_packs(SIMULATION_DT, self.game.clients.keys().map(String::as_str));
        self.physics.advance_passive_ultimates(SIMULATION_DT, self.game.clients.keys().map(String::as_str));
        if self.round.as_ref().is_none_or(|r| r.phase==crate::ctf::CtfPhase::Running) {
            self.physics.advance_barrages(|id|self.game.clients.contains_key(id));
        } else { self.physics.barrages.clear(); }
        self.advance_round();
        self.game.server_timing = crate::state::ServerTiming {
            lock_ms,
            physics_ms: physics_started.elapsed().as_secs_f64() * 1000.0,
            work_ms: started.elapsed().as_secs_f64() * 1000.0,
        };
        self.game.tick += 1;
        self.game.publish_physics_frame(&self.physics)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn palm_bench_requires_the_installed_walking_room() {
        let mut room = WorldRuntime::new(7, "road_precision").unwrap();
        room.enable_hub();
        let (slot, feet, _) = crate::hub::Hub::test_bench_slots().next().unwrap();
        room.place_test_walker("a", feet, true);
        assert_eq!(room.authorize_hub_target("a", Some(&format!("bench:{slot}"))),
            Err("These benches are available at Palm Avenue station."));
        assert!(room.hub_interact("a", 8, Some("bench:stand")).is_err());
    }

    #[test]
    fn hub_characters_follow_walkers_equips_join_resume_and_last_leave() {
        fn socket() -> (crate::server::Connection, watch::Receiver<Option<Arc<crate::state::PhysicsFrame>>>, crate::outbox::Receiver) {
            let (tx, rx) = crate::outbox::channel();
            let (frame, frames) = watch::channel(None);
            let (social, _) = watch::channel(None);
            let (input_tx, input) = watch::channel(None);
            (crate::server::Connection { tx, frame: frame.into(), social, input_tx, input,
                profile_id: None, staging_session: None, world_id: Some(7), garage_departure: None, team: Team::Blue }, frames, rx)
        }
        fn admit(world: &mut WorldRuntime, id: &str, socket: &crate::server::Connection) {
            world.join(id, socket.tx.clone(), socket.frame.clone(), socket.input.clone(), None, 10);
        }
        fn choice(outfit: &str) -> Arc<crate::alpha::character::PublicCharacterChoice> {
            let saved: crate::alpha::character::CharacterChoice = serde_json::from_value(json!({"id":"mara-vega","outfit":outfit})).unwrap();
            Arc::new(saved.public_cosmetics().unwrap())
        }
        let mut world = WorldRuntime::new(7, "road_precision").unwrap();
        world.enable_hub();
        let (owner, frames, _owner_outbox) = socket();
        admit(&mut world, "owner", &owner);
        world.spawn("owner", "brz").unwrap();
        world.game.entities.get_mut("owner").unwrap().character = Some(choice("dockwear"));
        world.place_test_walker("owner", [2.0, 0.025, 0.0], true);
        world.tick(0.0);
        let initial = frames.borrow().as_ref().unwrap().hub_characters.clone().unwrap();
        let initial_json: serde_json::Value = serde_json::from_str(&initial).unwrap();
        assert_eq!(initial_json["world_id"], 7);
        assert_eq!(initial_json["characters"][0]["id"], "owner");
        assert_eq!(initial_json["characters"][0]["character"]["outfit"], "dockwear");
        for _ in 0..20 {
            world.tick(0.0);
            assert!(Arc::ptr_eq(&initial, frames.borrow().as_ref().unwrap().hub_characters.as_ref().unwrap()),
                "motion ticks reuse the identical serialized cosmetic table");
        }
        let (observer, observer_frames, _observer_outbox) = socket();
        admit(&mut world, "observer", &observer);
        world.tick(0.0);
        assert!(Arc::ptr_eq(&initial, observer_frames.borrow().as_ref().unwrap().hub_characters.as_ref().unwrap()),
            "a fresh connection receives the cached table even without another outfit change");
        world.game.entities.get_mut("owner").unwrap().character = Some(choice("shop-crew"));
        world.tick(0.0);
        let equipped = frames.borrow().as_ref().unwrap().hub_characters.clone().unwrap();
        assert!(!Arc::ptr_eq(&initial, &equipped));
        let equipped_json: serde_json::Value = serde_json::from_str(&equipped).unwrap();
        assert_eq!(equipped_json["revision"].as_u64().unwrap(), initial_json["revision"].as_u64().unwrap() + 1);
        assert_eq!(equipped_json["characters"][0]["character"]["outfit"], "shop-crew");
        world.tick(0.0);
        assert!(Arc::ptr_eq(&equipped, frames.borrow().as_ref().unwrap().hub_characters.as_ref().unwrap()));
        world.detach("owner");
        world.tick(0.0);
        let hidden: serde_json::Value = serde_json::from_str(observer_frames.borrow().as_ref().unwrap().hub_characters.as_ref().unwrap()).unwrap();
        assert_eq!(hidden["characters"], json!([]), "a leased disconnected walker is not a public actor");
        let (resumed, resumed_frames, _resumed_outbox) = socket();
        admit(&mut world, "resumed", &resumed);
        assert!(world.resume("owner", "resumed", &resumed));
        world.tick(0.0);
        let restored: serde_json::Value = serde_json::from_str(resumed_frames.borrow().as_ref().unwrap().hub_characters.as_ref().unwrap()).unwrap();
        assert_eq!(restored["characters"].as_array().unwrap().len(), 1);
        assert_eq!(restored["characters"][0]["id"], "resumed");
        assert_eq!(restored["characters"][0]["character"]["outfit"], "shop-crew");
        world.leave("resumed");
        assert!(world.physics.vehicles.is_empty());
        assert!(world.tick(0.0) > 0, "last-walker removal reaches the unspawned observer");
        let empty = observer_frames.borrow().clone().unwrap();
        let empty_characters: serde_json::Value = serde_json::from_str(empty.hub_characters.as_ref().unwrap()).unwrap();
        let empty_actors: serde_json::Value = serde_json::from_str(empty.hub.as_ref().unwrap()).unwrap();
        assert_eq!(empty_characters["characters"], json!([]));
        assert_eq!(empty_actors["actors"], json!([]));
        assert_eq!(world.tick(0.0), 0, "an idle empty world does not resend the table");
    }
    #[test]
    fn waiting_rounds_share_private_team_frames_and_reveal_configs_only_on_start() {
        let mut world=WorldRuntime::new(7,"streaming_endless_city").unwrap();
        world.game.hide_warmup_enemies=true;
        let mut receivers=Vec::new();
        for (id,team) in [("red-one",Team::Red),("red-two",Team::Red),("blue",Team::Blue)] {
            let(tx,rx)=crate::outbox::channel();let(frame,frames)=watch::channel(None);let(_input,inputs)=watch::channel(None);
            world.join(id,tx,frame,inputs,Some(team),10);receivers.push((id,rx,frames));
        }
        world.configure_round(crate::alpha::Mode::Quickplay,true).unwrap();
        world.spawn("red-one","tank").unwrap();world.spawn("red-two","brz").unwrap();world.spawn("blue","brz").unwrap();
        for (id,_,_) in &receivers {world.send_existing_configs(id,&world.game.clients[*id]);}
        for (id,rx,_) in &mut receivers {
            while let Ok(message)=rx.try_recv() {
                let message:serde_json::Value=serde_json::from_str(&message).unwrap();
                if message["type"]=="vehicle_config" {
                    let source=message["data"]["player_id"].as_str().unwrap();
                    assert_eq!(world.game.entities[source].team,world.game.entities[*id].team,"opposing configuration cannot reveal a warm-up chassis");
                }
            }
        }
        world.tick(0.0);
        let red=receivers[0].2.borrow().clone().unwrap();let ally=receivers[1].2.borrow().clone().unwrap();let blue=receivers[2].2.borrow().clone().unwrap();
        assert!(Arc::ptr_eq(&red,&ally),"same-team sockets share one serialized frame");assert!(red.debug.is_empty()&&blue.debug.is_empty());
        for (frame,team,count) in [(&red,"red",2),(&blue,"blue",1)] {
            let message:serde_json::Value=serde_json::from_str(&frame.snapshot).unwrap();
            let entities=message["data"]["entities"].as_array().unwrap();assert_eq!(entities.len(),count);assert!(entities.iter().all(|entity|entity["team"]==team));
            assert_eq!(message["data"]["match_state"]["phase"],"waiting");
        }
        world.game.hide_warmup_enemies=false;
        world.tick(0.0);
        let open_red=receivers[0].2.borrow().clone().unwrap();
        let open_blue=receivers[2].2.borrow().clone().unwrap();
        assert!(Arc::ptr_eq(&open_red,&open_blue));
        let open:serde_json::Value=serde_json::from_str(&open_red.snapshot).unwrap();
        assert_eq!(open["data"]["entities"].as_array().unwrap().len(),3);
        assert!(world.game.can_receive_vehicle_identity("blue","red-one"));
        world.start_round().unwrap();world.tick(0.0);
        for (_,rx,frames) in &mut receivers {
            let mut configs=std::collections::HashSet::new();
            while let Ok(message)=rx.try_recv(){let value:serde_json::Value=serde_json::from_str(&message).unwrap();if value["type"]=="vehicle_config"{configs.insert(value["data"]["player_id"].as_str().unwrap().to_owned());}}
            assert_eq!(configs.len(),3,"starting reveals every chassis config once");
            let frame=frames.borrow().clone().unwrap();let value:serde_json::Value=serde_json::from_str(&frame.snapshot).unwrap();
            assert_eq!(value["data"]["match_state"]["phase"],"running");assert_eq!(value["data"]["entities"].as_array().unwrap().len(),3);
        }
    }
    fn two_team_round() -> (WorldRuntime,watch::Sender<Option<InputPacket>>) {
        let mut world=WorldRuntime::new(1,"road_precision").unwrap();let mut control=None;
        for (id,team) in [("red",Team::Red),("blue",Team::Blue)]{
            let (tx,_rx)=crate::outbox::channel();let(frame,_frames)=watch::channel(None);let(input,inputs)=watch::channel(None);
            world.join(id,tx,frame,inputs,Some(team),10);world.spawn(id,"brz").unwrap();if id=="red"{control=Some(input);}
        }
        world.configure_round(crate::alpha::Mode::Quickplay,true).unwrap();(world,control.unwrap())
    }
    #[test]
    fn ultimate_is_zero_on_the_expiry_tick_then_resumes_passive_charge() {
        let (mut world, _input)=two_team_round();
        world.round=None;
        world.physics.vehicles.get_mut("red").unwrap().powertrain.ultimate_fraction=1.0;
        world.physics.start_barrage("red").unwrap();
        for _ in 0..150 { world.tick(0.0); }
        assert_eq!(world.physics.barrages["red"].fraction_remaining(),0.5);
        for _ in 0..150 { world.tick(0.0); }
        assert!(!world.physics.barrages.contains_key("red"));
        assert_eq!(world.physics.vehicles["red"].powertrain.ultimate_fraction,0.0);
        world.tick(0.0);
        assert!(world.physics.vehicles["red"].powertrain.ultimate_fraction>0.0);
    }

    #[test]
    fn passive_ultimate_advances_only_connected_living_simulation_and_ignores_packet_claims() {
        let (mut world, input) = two_team_round();
        input.send_replace(Some(serde_json::from_value(json!({"type":"input","seq":1,"dt":1000000.0,"throttle":0,"steer":0,"brake":1,"handbrake":0,"vehicleMask":1,"playerMask":0,"ultimate_fraction":1.0,"ultimate":1.0,"health":{"ultimate_fraction":1.0}})).unwrap()));
        for _ in 0..60 { world.tick(0.0); }
        let charge = world.physics.vehicles["red"].powertrain.ultimate_fraction;
        assert!((charge - 1.0/crate::powertrain::PASSIVE_ULTIMATE_SECONDS).abs() < 0.000001);
        assert_eq!(world.physics.vehicles["red"].throttle, 0.0);
        world.detach("red");
        let blue = world.physics.vehicles["blue"].powertrain.ultimate_fraction;
        for _ in 0..60 { world.tick(0.0); }
        assert_eq!(world.physics.vehicles["red"].powertrain.ultimate_fraction, charge);
        assert!(world.physics.vehicles["blue"].powertrain.ultimate_fraction > blue);
        world.physics.vehicle_health.get_mut("blue").unwrap().spawn_protection_s=0.0;
        world.physics.damage_vehicle("blue", None, 9999.0, "impact");
        let downed = world.physics.vehicles["blue"].powertrain.ultimate_fraction;
        for _ in 0..60 { world.tick(0.0); }
        assert_eq!(world.physics.vehicles["blue"].powertrain.ultimate_fraction, downed);
        world.detach("blue");
        world.tick(999999.0);
        assert_eq!(world.physics.vehicles["red"].powertrain.ultimate_fraction, charge);
        assert_eq!(world.physics.vehicles["blue"].powertrain.ultimate_fraction, downed);
    }
    #[test]
    fn ctf_first_entrant_can_collect_during_waiting_without_producing_result() {
        let(mut world,_input)=two_team_round();world.leave("blue");
        let flag=world.round.as_ref().unwrap().flags[1].base;
        let body=world.physics.vehicles["red"].body;
        world.physics.bodies[body].set_translation(rapier3d::prelude::Vector::new(flag[0],flag[1]+0.3,flag[2]),true);
        world.tick(0.0);
        let view=world.game.match_state.as_ref().unwrap();
        assert_eq!(view.phase,crate::ctf::CtfPhase::Waiting);assert_eq!(view.flags[1].carrier.as_deref(),Some("red"));
        assert_eq!(view.elapsed_s,0.0);assert_eq!(view.scores.red,0);assert!(world.take_round_completion().is_none());
        world.leave("red");world.tick(0.0);assert_eq!(world.game.match_state.as_ref().unwrap().flags[1].status,crate::ctf::FlagStatus::Dropped);
    }
    #[test]
    fn ctf_empty_fuel_disables_actual_carrier_and_drops_flag_at_last_grounded_point() {
        for scored in [false,true] {
            let(mut world,_input)=two_team_round();
            if scored{world.start_round().unwrap();}else{world.leave("blue");}
            let flag=world.round.as_ref().unwrap().flags[1].base;
            let body=world.physics.vehicles["red"].body;
            if let Some(blue)=world.physics.vehicles.get("blue") {
                world.physics.bodies[blue.body].set_translation(rapier3d::prelude::Vector::new(flag[0],flag[1]+0.3,flag[2]+20.0),true);
            }
            world.physics.bodies[body].set_translation(rapier3d::prelude::Vector::new(flag[0],flag[1]+0.3,flag[2]),true);
            // Let the actual suspension settle at the objective; the first
            // teleport step is deliberately rejected by the scored rules.
            for _ in 0..90{world.tick(0.0);}
            assert_eq!(world.round.as_ref().unwrap().flags[1].carrier.as_deref(),Some("red"));
            assert!(world.physics.wheels[&body].iter().any(|wheel|wheel.grounded));
            let point=*world.physics.bodies[body].translation();
            world.physics.vehicles.get_mut("red").unwrap().powertrain.fuel_liters=0.0;
            world.tick(0.0);
            let health=&world.physics.vehicle_health["red"];
            assert!(health.defeated);assert_eq!(health.disabled_reason,"fuel");assert_eq!(health.deaths,0);
            assert!(health.respawn_remaining_s>0.0);
            let flag=&world.game.match_state.as_ref().unwrap().flags[1];
            assert_eq!(flag.status,crate::ctf::FlagStatus::Dropped);assert!(flag.carrier.is_none());
            assert!(!world.physics.ctf_carriers.contains("red"));
            let drop=rapier3d::prelude::Vector::new(flag.position[0],flag.position[1],flag.position[2]);
            assert!((drop-point).norm()<0.05,"fuel recovery drops at the last grounded point");
            assert!(world.take_round_completion().is_none());
        }
    }
    #[test]
    fn ctf_actual_start_clears_warmup_scores_resources_and_held_controls() {
        let(mut world,input)=two_team_round();
        world.physics.vehicle_health.get_mut("red").unwrap().kills=9;
        world.physics.vehicles.get_mut("red").unwrap().powertrain.fuel_liters=1.0;
        world.physics.vehicles.get_mut("red").unwrap().powertrain.ultimate_fraction=0.8;
        input.send_replace(Some(serde_json::from_value(json!({"type":"input","seq":1,"dt":1.0/60.0,"throttle":1,"steer":1,"brake":0,"handbrake":0,"vehicleMask":1,"playerMask":0})).unwrap()));
        world.game.collect_input_packets();assert!(world.game.entities["red"].last_packet.is_some());
        world.start_round().unwrap();assert_eq!(world.physics.vehicles["red"].powertrain.ultimate_fraction,0.0);world.tick(0.0);
        assert!((world.physics.vehicles["red"].powertrain.ultimate_fraction-SIMULATION_DT/crate::powertrain::PASSIVE_ULTIMATE_SECONDS).abs()<0.000001);
        assert_eq!(world.physics.vehicle_health["red"].kills,0);assert!(world.physics.vehicles["red"].powertrain.fuel_liters>10.0);
        assert!(world.game.entities["red"].last_packet.is_none());assert_eq!(world.physics.vehicles["red"].throttle,0.0);
        assert_eq!(world.game.match_state.as_ref().unwrap().phase,crate::ctf::CtfPhase::Running);
    }
    #[test]
    fn ctf_one_frozen_completion_keeps_departed_participants_and_can_retry() {
        let(mut world,_input)=two_team_round();world.start_round().unwrap();
        world.physics.vehicle_health.get_mut("red").unwrap().kills=2;world.leave("red");
        world.round.as_mut().unwrap().duration_s=SIMULATION_DT;world.tick(0.0);
        let event=world.take_round_completion().unwrap();assert_eq!(event.result.winner,None);assert_eq!(event.players.len(),2);
        assert_eq!(event.players.iter().find(|p|p.player_id=="red").unwrap().health.kills,2);
        assert!(world.take_round_completion().is_none());world.restore_round_completion(event.clone());
        assert_eq!(world.take_round_completion().unwrap().result.match_id,event.result.match_id);
        world.physics.vehicle_health.get_mut("blue").unwrap().kills=100;world.tick(0.0);assert!(world.take_round_completion().is_none());
    }
    #[test]
    fn ctf_carrier_penalty_uses_validated_actual_damage_once() {
        let(mut world,_input)=two_team_round();world.start_round().unwrap();
        world.physics.ctf_carriers.insert("blue".into());world.physics.vehicle_health.get_mut("blue").unwrap().spawn_protection_s=0.0;
        assert!(!world.physics.damage_vehicle("blue",Some("red"),100.0,"cannon"));
        assert!((world.physics.vehicle_health["blue"].hp-380.0).abs()<0.001);
        assert!((world.physics.vehicle_health["red"].stats.damage_dealt-120.0).abs()<0.001);
        assert!(!world.physics.damage_vehicle("red",Some("red"),100.0,"cannon"));assert_eq!(world.physics.vehicle_health["red"].hp,500.0);
    }
    #[test]
    fn defeated_cached_input_never_replays_after_respawn() {
        let mut world=WorldRuntime::new(1,"road_precision").unwrap();
        let (tx,_rx)=crate::outbox::channel();
        let (frame,_frames)=watch::channel(None);let (input,inputs)=watch::channel(None);
        world.join("driver",tx,frame,inputs,None,10);world.spawn("driver","tank").unwrap();
        input.send_replace(Some(serde_json::from_value(json!({"type":"input","seq":1,"dt":1.0/60.0,"throttle":1,"steer":1,"brake":0,"handbrake":0,"vehicleMask":1,"playerMask":0,"combat":{"enabled":true,"fire":true,"ram":true,"yaw":3.14159}})).unwrap()));
        world.physics.vehicle_health.get_mut("driver").unwrap().spawn_protection_s=0.0;
        assert!(world.physics.damage_vehicle("driver",None,9999.0,"impact"));
        for _ in 0..((crate::vehicle_health::RESPAWN_SECONDS / SIMULATION_DT).ceil() as usize + 30) {world.tick(0.0);}
        assert!(!world.physics.vehicle_health["driver"].defeated);
        assert!(world.game.entities["driver"].last_packet.is_none());
        assert_eq!(world.physics.vehicles["driver"].throttle,0.0);
        assert_eq!(world.physics.vehicles["driver"].steer,0.0);
        assert_eq!(world.physics.vehicles["driver"].ram.cooldown,0.0);
        assert!(!world.physics.combat_poses.get("driver").is_some_and(|c|c.fire||c.shot>0));
        input.send_replace(Some(serde_json::from_value(json!({"type":"input","seq":2,"dt":1.0/60.0,"throttle":1,"steer":0,"brake":0,"handbrake":0,"vehicleMask":1,"playerMask":0})).unwrap()));
        world.tick(0.0);assert_eq!(world.physics.vehicles["driver"].throttle,1.0);
    }
    #[test]
    fn kickoff_reassigns_reused_warmup_pads_and_stops_every_car_once() {
        use rapier3d::prelude::Vector;
        let mut world = WorldRuntime::new(1, "streaming_endless_city").unwrap();
        world.configure_round(crate::alpha::Mode::Skirmish, true).unwrap();
        let mut first_pad = None;
        for (id, team) in [("red-one", Team::Red), ("red-two", Team::Red), ("blue", Team::Blue)] {
            let (tx, _rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (_input, inputs) = watch::channel(None);
            world.join(id, tx, frame, inputs, Some(team), 6);
            world.spawn(id, "brz").unwrap();
            let handle = world.physics.vehicles[id].body;
            let body = &mut world.physics.bodies[handle];
            let pad = *body.translation();
            if id == "red-one" { first_pad = Some(pad); }
            if id == "red-two" { assert_eq!(first_pad, Some(pad)); }
            body.set_translation(pad + Vector::new(50.0, 0.0, 0.0), true);
            body.set_linvel(Vector::new(13.0, 0.0, 1.0), true);
        }
        world.physics.vehicle_health.get_mut("blue").unwrap().defeated = true;
        let map = world.physics.map_snapshot().unwrap();
        assert_eq!(serde_json::to_value(&map).unwrap()["sky"], "starry_night");
        world.start_round().unwrap();
        for (id, pad) in [("red-one", &map.team_spawns.red[0]), ("red-two", &map.team_spawns.red[1]), ("blue", &map.team_spawns.blue[0])] {
            let body = &world.physics.bodies[world.physics.vehicles[id].body];
            assert_eq!([body.translation().x, body.translation().z], pad.world_xz(map.cell));
            assert_eq!(body.linvel().norm_squared(), 0.0);
            assert_eq!(body.angvel().norm_squared(), 0.0);
            assert!(!world.physics.is_defeated(id));
        }
        assert!(world.start_round().is_err());
    }

    #[test]
    fn coastal_map_sends_fog_to_every_joiner() {
        let world = WorldRuntime::new(1, "coastal_district").unwrap();
        assert_eq!(serde_json::to_value(world.physics.map_snapshot().unwrap()).unwrap()["sky"], "foggy_day");
    }
    #[test]
    fn staging_harbor_gate_arrivals_share_one_yard_without_stacking() {
        let mut data = crate::social::model::SocialData::default();
        data.ensure_garage_hub().unwrap();
        let next = data.next_world;
        data.ensure_garage_hub().unwrap();
        assert_eq!(data.next_world, next);
        let room = data.worlds.values().find(|world| world.is_garage_hub()).unwrap();
        let mut world = WorldRuntime::new(room.id, &room.map).unwrap();
        let mut bodies = Vec::<RigidBodyHandle>::new();
        for i in 0..room.max_players {
            let id = format!("harbor-{i}");
            let (tx, _rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (_input, inputs) = watch::channel(None);
            world.join(&id, tx, frame, inputs, None, room.max_players);
            world.spawn(&id, "brz").unwrap();
            let handle = world.physics.vehicles[&id].body;
            let pos = world.physics.bodies[handle].translation();
            assert!((-64.0..-44.0).contains(&pos.x) && (-278.0..-229.0).contains(&pos.z));
            for other in &bodies {
                let a = &world.physics.colliders[world.physics.bodies[handle].colliders()[0]];
                let b = &world.physics.colliders[world.physics.bodies[*other].colliders()[0]];
                assert!(!rapier3d::parry::query::intersection_test(a.position(),a.shape(),b.position(),b.shape()).unwrap());
            }
            bodies.push(handle);
        }
    }

    #[test]
    fn ten_city_players_can_spawn_without_waiting_for_parked_cars_to_move() {
        let mut world = WorldRuntime::new(1, "streaming_endless_city").unwrap();
        for index in 0..10 {
            let id = format!("city-{index}");
            let (tx, _rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (_input, inputs) = watch::channel(None);
            world.join(&id, tx, frame, inputs, None, 10);
            world.spawn(&id, "brz").unwrap();
        }
        assert_eq!(world.physics.vehicles.len(), 10);
    }
    #[test]
    fn each_world_has_independent_bodies_frames_and_cleanup() {
        let mut a = WorldRuntime::new(1, "road_precision").unwrap();
        let mut b = WorldRuntime::new(2, "road_jump_lab").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (fa, ra) = watch::channel(None);
        let (fb, rb) = watch::channel(None);
        let (_input, ri) = watch::channel(None);
        a.join("a", tx.clone(), fa, ri.clone(), None, 10);
        b.join("b", tx, fb, ri, None, 10);
        a.spawn("a", "brz").unwrap();
        b.spawn("b", "brz").unwrap();
        a.tick(0.0);
        b.tick(0.0);
        let one: serde_json::Value =
            serde_json::from_str(&ra.borrow().as_ref().unwrap().snapshot).unwrap();
        let two: serde_json::Value =
            serde_json::from_str(&rb.borrow().as_ref().unwrap().snapshot).unwrap();
        assert_eq!(one["world_id"], 1);
        assert_eq!(two["world_id"], 2);
        assert_eq!(one["data"]["entities"][0]["id"], "a");
        assert_eq!(two["data"]["entities"][0]["id"], "b");
        a.leave("a");
        assert!(a.physics.vehicles.is_empty());
        assert_eq!(b.physics.vehicles.len(), 1);
    }
}
