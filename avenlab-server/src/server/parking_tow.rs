//! City impounds are assigned only from an authoritative, timed violation.
//! A municipal call can never be created by naming somebody's car.
use super::*;
use super::parking_rules::Reason;
use crate::physics::SIMULATION_HZ;
use rapier3d::prelude::{RigidBodyHandle, Vector};

const SECOND: u64 = SIMULATION_HZ as u64;
const INTAKE: [f32; 3] = [-308., 0., -306.];
const MAX_HAUL: u64 = 8 * 60 * SECOND;

pub(super) struct Notice {
    pub(super) id: String,
    pub(super) reason: Reason,
    pub(super) body: RigidBodyHandle,
    pub(super) at: Vector<f32>,
    pub(super) deadline: u64,
}
impl Notice {
    pub(super) fn new(reason: Reason, body: RigidBodyHandle, at: Vector<f32>, tick: u64) -> Self {
        Self { id: id(), reason, body, at, deadline: tick + reason.seconds() * SECOND }
    }
}

#[derive(Clone)]
pub(super) struct Job {
    owner: String,
    driver: String,
    owner_name: String,
    driver_name: String,
    car: RigidBodyHandle,
    truck: RigidBodyHandle,
    model: String,
    reason: Reason,
    pickup: Vector<f32>,
    expires: u64,
}
impl Job {
    pub(super) fn resume(&mut self, old: &str, new: &str) {
        if self.owner == old { self.owner = new.into(); }
        if self.driver == old { self.driver = new.into(); }
    }
    fn involves(&self, id: &str) -> bool { self.owner == id || self.driver == id }
}

impl WorldRuntime {
    pub(crate) fn parking_tow_loaded(&self, player: &str) -> bool {
        self.yard.jobs.values().any(|j| j.involves(player))
    }

    fn city_truck(&self, id: &str) -> bool {
        self.game.clients.contains_key(id) && !self.hub_walking(id) && !self.physics.is_defeated(id)
            && self.game.entities.get(id).and_then(|e| e.vehicle_id.as_deref()) == Some("sierra")
            && self.physics.vehicles.get(id).is_some_and(|v| v.freight.is_none() && !v.delivery_pallet
                && v.tires.request.is_none() && self.physics.trailer_body(v.body).is_none())
            && !self.transport_busy(id) && !self.yard_held(id) && self.driver_job(id).is_none()
    }

    fn at_city_handoff(&self, job: &Job) -> bool {
        let Some(deck) = self.physics.trailer_body(job.truck) else { return false; };
        let truck = &self.physics.bodies[job.truck];
        let p = deck.translation();
        (p.x-INTAKE[0]).hypot(p.z-INTAKE[2]) <= 6. && (p.y-INTAKE[1]).abs() < 2.5
            && self.physics.friend_cargo(job.truck) == Some(job.car)
            && [truck, deck].iter().all(|b| b.linvel().norm() < 0.5 && b.angvel().norm() < 0.5)
    }

    pub(super) fn city_board(&self, player: &str, clients: &HashMap<String, Connection>, data: &SocialData) -> Value {
        let current = self.game.room_id;
        let name = |id: &str| clients.get(id).and_then(|c| c.profile_id.as_ref())
            .and_then(|p| data.profiles.get(p)).map_or("Driver", |p| p.display_name());
        let notice = self.yard.notices.get(player).map(|n| json!({"reason":n.reason,
            "remaining_s":n.deadline.saturating_sub(self.game.tick).div_ceil(SECOND)}));
        let active = self.yard.jobs.iter().find(|(_,j)| j.involves(player)).map(|(id,j)| {
            let driver = j.driver == player;
            json!({"id":id, "role":if driver {"driver"} else {"owner"}, "vehicle":j.model, "reason":j.reason,
                "name":if driver {&j.owner_name} else {&j.driver_name}, "x":INTAKE[0], "z":INTAKE[2],
                "can_deliver":driver && self.at_city_handoff(j)})
        });
        let mut calls = Vec::new();
        if self.city_truck(player) && friend_transport::profile(player, current, clients, data).is_some() {
            let here = self.physics.bodies[self.physics.vehicles[player].body].translation();
            for (owner,n) in &self.yard.notices {
                if owner == player || n.deadline > self.game.tick || !self.game.clients.contains_key(owner)
                    || !self.physics.friend_cargo_fits(n.body) { continue; }
                let distance = (n.at-here).norm();
                let model = self.game.entities.get(owner).and_then(|e| e.vehicle_id.as_deref());
                calls.push((n.reason.priority(), distance, &n.id, json!({"id":n.id,"name":name(owner),"vehicle":model,
                    "reason":n.reason,"x":n.at.x,"z":n.at.z,"distance_m":distance.round() as u32})));
            }
            calls.sort_by(|a,b| a.0.cmp(&b.0).then_with(|| a.1.total_cmp(&b.1)).then_with(|| a.2.cmp(b.2)));
        }
        json!({"warning":notice,"active":active,"calls":calls.into_iter().map(|t| t.3).collect::<Vec<_>>()})
    }

    pub(super) fn city_command(&mut self, player: &str, command: &str, ticket: &str,
        clients: &HashMap<String, Connection>, data: &SocialData) -> Result<&'static str, String> {
        let driver = friend_transport::profile(player, self.game.room_id, clients, data)
            .ok_or("Sign in to take municipal tow assignments.")?;
        if command == "parking_tow_claim" {
            if !self.city_truck(player) { return Err("Bring an available Sierra to the reported car.".into()); }
            let (owner,n) = self.yard.notices.iter().find(|(_,n)| n.id == ticket && n.deadline <= self.game.tick)
                .ok_or("This tow call is no longer available.")?;
            let owner = owner.clone();
            let owner_profile = clients.get(&owner).filter(|c| c.world_id == Some(self.game.room_id))
                .and_then(|c| c.profile_id.as_ref()).and_then(|id| data.profiles.get(id))
                .ok_or("The vehicle owner is no longer in this Harbor.")?;
            if owner_profile.id == driver.id || !self.can_tow(&owner) { return Err("The car is no longer available for recovery.".into()); }
            let (reason, car, at) = self.unattended_vehicle(&owner, Some(n), true)
                .ok_or("The owner has returned or the vehicle is no longer eligible.")?;
            if car != n.body || reason != n.reason || (at-n.at).norm() > 1. { return Err("This tow report has changed.".into()); }
            let truck = self.physics.vehicles[player].body;
            let feet = self.walker_positions();
            let model = self.game.entities[&owner].vehicle_id.clone().ok_or("Car unavailable.")?;
            self.physics.attach_friend_vehicle(truck, car, &feet)?;
            self.yard.cancel_countdown(&owner);
            self.yard.jobs.insert(ticket.into(), Job {owner, driver:player.into(), owner_name:owner_profile.display_name().into(),
                driver_name:driver.display_name().into(), truck, car, model, reason, pickup:at, expires:self.game.tick+MAX_HAUL});
            return Ok("Car secured. Bring the flatbed to the Harbor yard intake.");
        }
        let job = self.yard.jobs.get(ticket).filter(|j| j.driver == player && self.physics.vehicles.get(player).is_some_and(|v| v.body == j.truck))
            .cloned().ok_or("This is not your municipal assignment.")?;
        if self.physics.friend_cargo(job.truck) != Some(job.car) { return Err("The recovery rig has changed.".into()); }
        match command {
            "parking_tow_deliver" => {
                if !self.at_city_handoff(&job) { return Err("Stop with the flatbed at the Harbor yard intake.".into()); }
                let (bay, pose) = self.clear_yard_bay(&job.owner)?;
                let feet = self.walker_positions();
                self.physics.place_friend_vehicle_at(job.truck, pose, &feet)?;
                self.hold_in_yard(&job.owner, bay);
                self.yard.jobs.remove(ticket);
                Ok("Impound complete. The owner can reclaim this car free at the counter.")
            }
            "parking_tow_release" => {
                let p = self.physics.bodies[job.car].translation();
                if (p-job.pickup).norm() > 24. { return Err("Return to the pickup area to give up this tow, or finish at the yard.".into()); }
                self.physics.release_friend_vehicle(job.truck, &self.walker_positions())?;
                self.yard.jobs.remove(ticket);
                Ok("Vehicle unloaded. Municipal assignment ended.")
            }
            _ => Err("Unknown municipal tow command.".into()),
        }
    }

    // A missed lease or an abandoned job must never give the carrier a permanent hold.
    // If official bays are full, prefer an ordinary checked unload, then the existing
    // in-place physics teardown (the owner's own rigid body survives).
    fn end_city_job(&mut self, ticket: &str, owner_departing: bool) {
        let Some(job) = self.yard.jobs.remove(ticket) else { return; };
        if self.physics.friend_cargo(job.truck) != Some(job.car) { return; }
        if !owner_departing && self.physics.vehicles.get(&job.owner).is_some_and(|v| v.body == job.car) {
            if let Ok((bay,pose)) = self.clear_yard_bay(&job.owner) {
                self.physics.detach_trailer(job.truck);
                self.physics.relocate_vehicle(&job.owner, pose);
                self.hold_in_yard(&job.owner, bay);
                return;
            }
        }
        if self.physics.release_friend_vehicle(job.truck,&self.walker_positions()).is_err() {
            self.physics.detach_trailer(job.truck);
        }
    }

    pub(super) fn service_parking_jobs(&mut self) {
        let stale: Vec<_> = self.yard.jobs.iter().filter(|(_,j)| j.expires <= self.game.tick
            || self.physics.friend_cargo(j.truck) != Some(j.car)).map(|(k,_)| k.clone()).collect();
        for ticket in stale { self.end_city_job(&ticket, false); }
    }

    pub(crate) fn leave_parking_tow(&mut self, player: &str) {
        let job = self.yard.jobs.iter().find(|(_,j)| j.involves(player)).map(|(k,j)| (k.clone(),j.owner == player));
        if let Some((ticket,owner_departing)) = job { self.end_city_job(&ticket,owner_departing); }
    }
}
