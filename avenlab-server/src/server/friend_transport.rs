//! Time-limited, owner-approved carriage of an existing room vehicle. The
//! approval names both careers and both Rapier bodies, independently of socket IDs.
use super::*;
use rapier3d::prelude::{RigidBodyHandle, Vector};

const REACH: f32 = 16.;
const OFFER_TICKS: u64 = 60 * crate::physics::SIMULATION_HZ as u64;

struct Party {
    player: String,
    profile: String,
    career: String,
    name: String,
    body: RigidBodyHandle,
}

impl Party {
    fn new(room: &WorldRuntime, player: &str, profile: &Profile) -> Option<Self> {
        Some(Self {
            player: player.into(),
            profile: profile.id.clone(),
            career: profile.career_id().into(),
            name: profile.display_name().into(),
            body: room.physics.vehicles.get(player)?.body,
        })
    }

    fn matches(&self, room: &WorldRuntime, player: &str, profile: &Profile) -> bool {
        self.player == player && self.profile == profile.id && self.career == profile.career_id()
            && room.physics.vehicles.get(player).is_some_and(|v| v.body == self.body)
    }
}

struct Ticket {
    id: String,
    driver: Party,
    owner: Party,
    vehicle: String,
    // None after the owner's acceptance physically secures the car.
    expires: Option<u64>,
}

impl Ticket {
    fn involves(&self, player: &str) -> bool {
        self.driver.player == player || self.owner.player == player
    }
}

#[derive(Default)]
pub(crate) struct Service(Vec<Ticket>);

impl Service {
    pub(crate) fn disconnect(&mut self, player: &str) {
        self.0.retain(|job| job.expires.is_none() || !job.involves(player));
    }

    pub(crate) fn resume(&mut self, old: &str, new: &str) {
        for job in &mut self.0 {
            for party in [&mut job.driver, &mut job.owner] {
                if party.player == old { party.player = new.into(); }
            }
        }
    }
}

// Match the identity requirement of player-to-player roadside rewards. The
// command sender comes from the connection, never from the request body.
pub(super) fn profile<'a>(player: &str, world: usize, clients: &HashMap<String, Connection>, data: &'a SocialData) -> Option<&'a Profile> {
    let client = clients.get(player).filter(|c| c.world_id == Some(world))?;
    let record = data.profiles.get(client.profile_id.as_deref()?)?;
    (client.staging_session.is_some() || record.account.is_some()).then_some(record)
}

pub(super) fn free_drive(room: &WorldRuntime, data: &SocialData) -> bool {
    room.round.is_none() && room.physics.land_tornado && room.physics.active_map_id() == Some("harbor_loop")
        && data.worlds.get(&room.game.room_id).is_some_and(|w| matches!(w.mode, None | Some(crate::alpha::Mode::Sandbox)))
}

impl WorldRuntime {
    pub(crate) fn transport_loaded(&self, player: &str) -> bool {
        self.physics.vehicles.get(player).is_some_and(|v|
            self.physics.friend_carrier(v.body).is_some() || self.physics.friend_cargo(v.body).is_some())
    }

    pub(crate) fn transport_busy(&self, player: &str) -> bool {
        self.transport_loaded(player) || self.transport.0.iter().any(|job| job.involves(player))
    }

    fn clear_cargo_input(&mut self, player: &str) {
        // An owner may have sent a packet after the last simulation tick.
        // Consume it while they are cargo so it cannot replay after unloading.
        self.game.collect_input_packets();
        if let Some(entity) = self.game.entities.get_mut(player) {
            entity.last_packet = None;
        }
    }

    fn available_for_transport(&self, player: &str) -> bool {
        let Some(v) = self.physics.vehicles.get(player) else { return false };
        let Some(body) = self.physics.bodies.get(v.body) else { return false };
        self.game.clients.contains_key(player) && !self.physics.is_defeated(player) && !self.rideshare_busy(player)
            && !self.yard_held(player) && !self.parking_tow_loaded(player) && self.driver_job(player).is_none()
            && v.tires.request.is_none() && v.freight.is_none() && !v.delivery_pallet
            && self.physics.trailer_body(v.body).is_none() && self.physics.friend_carrier(v.body).is_none()
            && v.throttle.abs() < 0.05 && body.linvel().norm() < 0.5 && body.angvel().norm() < 0.5
    }

    fn transport_driver(&self, player: &str) -> bool {
        self.available_for_transport(player) && !self.hub_walking(player)
            && self.game.entities.get(player).and_then(|e| e.vehicle_id.as_deref()) == Some("sierra")
    }

    fn transport_target(&self, driver: &str, target: &str) -> bool {
        if driver == target || !self.available_for_transport(target) { return false; }
        let car = &self.physics.vehicles[target];
        let here = self.physics.bodies[self.physics.vehicles[driver].body].translation();
        let there = self.physics.bodies[car.body].translation();
        self.physics.friend_cargo_fits(car.body)
            && (there - here).norm() <= REACH
            && self.hub_feet(target).is_none_or(|feet|
                (Vector::from(feet) - there).norm() <= 5.
                    && self.validate_quest_reach(target, self.game.room_id, feet).is_ok())
    }

    pub(super) fn walker_positions(&self) -> Vec<[f32; 3]> {
        self.game.entities.keys().filter_map(|player| self.hub_feet(player)).collect()
    }

    // A leave/expired lease destroys the leaving player's own vehicle. Release
    // the other body first. If stopped placement isn't possible, the teardown
    // removes the equipment in place while retaining the surviving vehicle.
    pub(crate) fn leave_transport(&mut self, player: &str) {
        let loaded = self.transport.0.iter()
            .find(|j| j.involves(player) && j.expires.is_none())
            .map(|j| (j.driver.body, j.owner.player.clone()));
        if let Some((truck, owner)) = loaded {
            let feet = self.walker_positions();
            if self.physics.friend_cargo(truck).is_some()
                && self.physics.release_friend_vehicle(truck, &feet).is_err() {
                self.physics.detach_trailer(truck);
            }
            self.clear_cargo_input(&owner);
        }
        self.transport.0.retain(|j| !j.involves(player));
    }

    pub(crate) fn service_transports(&mut self) {
        let physics = &self.physics;
        let tick = self.game.tick;
        self.transport.0.retain(|job| {
            if let Some(deadline) = job.expires {
                return tick < deadline && [&job.driver,&job.owner].iter().all(|p|
                    physics.vehicles.get(&p.player).is_some_and(|v| v.body == p.body));
            }
            physics.friend_cargo(job.driver.body) == Some(job.owner.body)
        });
    }

    pub(super) fn transport_board(&self, player: &str, clients: &HashMap<String, Connection>, data: &SocialData) -> Value {
        let world = self.game.room_id;
        let actor = profile(player, world, clients, data);
        let eligible = actor.is_some() && free_drive(self, data) && self.transport_driver(player);
        let job = self.transport.0.iter().find(|j| j.involves(player));
        let active = job.and_then(|j| {
            let owner = j.owner.matches(self, player, actor?);
            if !owner && !j.driver.matches(self, player, actor?) { return None; }
            Some(json!({"id":j.id, "role":if owner {"owner"} else {"driver"},
                "stage":if j.expires.is_some() {"offered"} else {"loaded"}, "vehicle":j.vehicle,
                "other_name":if owner {&j.driver.name} else {&j.owner.name}}))
        });
        let mut candidates = Vec::new();
        if eligible && job.is_none() {
            for (candidate, e) in &self.game.entities {
                let Some(p) = profile(candidate, world, clients, data) else { continue };
                if Some(&p.id) != actor.map(|p| &p.id) && self.transport_target(player, candidate)
                    && !self.transport.0.iter().any(|j| j.involves(candidate)) {
                    candidates.push((p.display_name(), candidate, e.vehicle_id.as_deref()));
                }
            }
            candidates.sort_unstable();
        }
        let candidates: Vec<_> = candidates.into_iter().map(|(name,id,vehicle)| json!({ "id":id,"name":name,"vehicle":vehicle })).collect();
        json!({"eligible":eligible,"active":active,"candidates":candidates})
    }

    pub(super) fn transport_command(&mut self, player: &str, command: &str, id: &str,
        clients: &HashMap<String, Connection>, data: &SocialData) -> Result<&'static str,String> {
        let world = self.game.room_id;
        if !free_drive(self, data) { return Err("Flatbed transport requires Harbor Loop free drive.".into()); }
        let actor = profile(player, world, clients, data).ok_or("Sign in to arrange flatbed transport.")?;
        if command == "transport_offer" {
            if !self.transport_driver(player) || !self.transport_target(player, id) {
                return Err("Stop the Sierra beside an available road car within 16 m.".into());
            }
            let owner = profile(id, world, clients, data).filter(|p| p.id != actor.id)
                .ok_or("This owner is unavailable.")?;
            if self.transport.0.iter().any(|j| j.expires.is_some() &&
                j.driver.matches(self, player, actor) && j.owner.matches(self, id, owner)) {
                return Ok("Waiting for the vehicle owner's decision.");
            }
            if self.transport.0.iter().any(|j| j.involves(player) || j.involves(id)) {
                return Err("A driver already has an active transport offer.".into());
            }
            let vehicle = self.game.entities[id].vehicle_id.clone().ok_or("That vehicle is unavailable.")?;
            self.transport.0.push(Ticket {
                id: super::id(), driver: Party::new(self, player, actor).ok_or("The Sierra is unavailable.")?,
                owner: Party::new(self, id, owner).ok_or("The road car is unavailable.")?,
                vehicle, expires: Some(self.game.tick.saturating_add(OFFER_TICKS)),
            });
            return Ok("Transport offered. Waiting for the vehicle owner.");
        }
        let index = self.transport.0.iter().position(|j| j.id == id && j.involves(player))
            .ok_or("That transport offer is no longer active.")?;
        let job = &self.transport.0[index];
        let owner = job.owner.matches(self, player, actor);
        let driver = job.driver.matches(self, player, actor);
        if !owner && !driver { return Err("That transport belongs to another driver.".into()); }
        let loaded = job.expires.is_none();
        match command {
            "transport_accept" if owner && loaded => Ok("Your car is secured to the flatbed."),
            "transport_accept" if owner => {
                let rig = &job.driver.player;
                if !profile(rig, world, clients, data).is_some_and(|p| job.driver.matches(self, rig, p))
                    || !self.transport_driver(rig) || !self.transport_target(rig, player) {
                    return Err("Both drivers must be present with the same stopped vehicles.".into());
                }
                let feet = self.walker_positions();
                self.physics.attach_friend_vehicle(job.driver.body, job.owner.body, &feet)?;
                self.transport.0[index].expires = None;
                self.clear_cargo_input(player);
                Ok("Your car is secured to the flatbed.")
            }
            "transport_decline" if owner && !loaded => {
                self.transport.0.swap_remove(index);
                Ok("Transport offer declined.")
            }
            "transport_cancel" if driver && !loaded => {
                self.transport.0.swap_remove(index);
                Ok("Transport offer withdrawn.")
            }
            "transport_release" if loaded => {
                let feet = self.walker_positions();
                self.physics.release_friend_vehicle(job.driver.body, &feet)?;
                let finished = self.transport.0.swap_remove(index);
                self.clear_cargo_input(&finished.owner.player);
                Ok("The owner's car is back on the road.")
            }
            _ => Err("This transport action is unavailable.".into())
        }
    }
}
