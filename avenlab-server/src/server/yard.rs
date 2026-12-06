//! A tow is an in-room relocation of the owner's existing car. No account,
//! wallet, garage, cargo or spawn record changes hands. A reconnect lease
//! retains custody with the body and expires when the body is removed.
use crate::{
    physics::{SIMULATION_DT, SIMULATION_HZ},
    tow_yard::{BAYS, COUNTER},
    world_sessions::WorldRuntime,
};
use rapier3d::prelude::*;
use serde_json::{Value, json};
use std::collections::HashMap;

const SECOND: u64 = SIMULATION_HZ as u64;
const CITY_BACKUP: u64 = 180 * SECOND;

pub(super) use crate::tow_yard::OVERFLOW;

enum Location {
    Bay(usize),
    Waiting {
        ticket: String, vehicle: String, reason: super::parking_rules::Reason, since: u64,
        overflow: bool,
    },
}

struct Hold {
    body: RigidBodyHandle,
    location: Location,
    locks: LockedAxes,
    enabled: bool,
}

#[derive(Default)]
pub(crate) struct Service {
    pub(super) notices: HashMap<String, super::parking_tow::Notice>,
    pub(super) jobs: HashMap<String, super::parking_tow::Job>,
    zones: std::sync::OnceLock<super::parking_rules::Zones>,
    holds: HashMap<String, Hold>,
}

impl Service {
    pub(crate) fn at_overflow(&self, player: &str) -> bool {
        self.holds.get(player).is_some_and(|hold| matches!(hold.location, Location::Waiting { overflow: true, .. }))
    }
    pub(crate) fn cancel_countdown(&mut self, player: &str) {
        self.notices.remove(player);
    }
    pub(crate) fn remove(&mut self, player: &str) {
        self.cancel_countdown(player);
        self.holds.remove(player);
    }
    pub(crate) fn resume(&mut self, old: &str, new: &str) {
        self.cancel_countdown(old);
        for job in self.jobs.values_mut() { job.resume(old, new); }
        if let Some(hold) = self.holds.remove(old) {
            self.holds.insert(new.into(), hold);
        }
    }
}

impl WorldRuntime {
    pub(super) fn yard_enabled(&self) -> bool {
        self.round.is_none()
            && self.physics.land_tornado
            && self.physics.active_map_id() == Some("harbor_loop")
    }

    pub(crate) fn yard_held(&self, player: &str) -> bool {
        self.yard.holds.contains_key(player)
    }

    pub(super) fn can_tow(&self, player: &str) -> bool {
        if !self.yard_enabled() || self.yard_held(player) || self.transport_busy(player) {
            return false;
        }
        let Some(feet) = self.hub_feet(player) else {
            return false;
        };
        let Some(v) = self.physics.vehicles.get(player) else {
            return false;
        };
        let body = &self.physics.bodies[v.body];
        v.config.wheels == 4
            && !v.config.tracked
            && v.tires.request.is_none()
            && body.linvel().norm() < 0.5
            && body.angvel().norm() < 0.5
            && self.walker_has_support(player, feet)
    }

    fn can_reclaim(&self, player: &str) -> bool {
        let Some(hold) = self.yard.holds.get(player) else {
            return false;
        };
        if !self.yard_enabled() || !self.physics.vehicles.get(player).is_some_and(|v| v.body == hold.body) { return false; }
        let point = match hold.location {
            Location::Bay(bay) => BAYS[bay],
            Location::Waiting { overflow: true, .. } => OVERFLOW,
            Location::Waiting { .. } => return false,
        };
        [COUNTER, point].into_iter().any(|target| self.validate_quest_reach(player, self.game.room_id, target).is_ok())
    }

    pub(super) fn pending_city_view(&self, player: &str) -> Option<Value> {
        let hold = self.yard.holds.get(player)?;
        let Location::Waiting {ticket,vehicle,reason,overflow,..} = &hold.location else {return None};
        let p = self.physics.bodies.get(hold.body)?.translation();
        Some(json!({"id":ticket,"role":"owner","stage":"awaiting_bay","vehicle":vehicle,
            "reason":reason,"name":"Harbor Recovery","x":p.x,"y":p.y,"z":p.z,"overflow":overflow,
            "can_deliver":false,"can_reclaim":self.can_reclaim(player)}))
    }

    pub(crate) fn yard_view(&self, player: &str) -> Value {
        let bay = self.yard.holds.get(player).and_then(|hold| match hold.location { Location::Bay(i) => Some(i), _ => None });
        let [x, _, z] = bay.map_or(COUNTER, |i| BAYS[i]);
        let remaining = self
            .yard
            .notices
            .get(player)
            .map(|n| n.deadline.saturating_sub(self.game.tick).div_ceil(SECOND));
        json!({"held":bay.is_some(), "bay":bay.map(|i|i+1), "x":x, "z":z,
            "can_reclaim":self.can_reclaim(player), "can_tow":!self.in_taxi(player) && self.can_tow(player),
            "abandon_in":remaining})
    }

    pub(crate) fn yard_command(
        &mut self,
        player: &str,
        command: &str,
    ) -> Result<&'static str, String> {
        match command {
            "yard_tow" => {
                if self.in_taxi(player) || !self.can_tow(player) {
                    return Err(
                        "Step out of your stopped road car and stand on clear ground first.".into(),
                    );
                }
                self.tow_to_bay(player)?;
                Ok("Your vehicle is at the Harbor tow yard. Reclaim it for free.")
            }
            "yard_reclaim" => {
                if !self.can_reclaim(player) {
                    return Err(
                        "Stand at the release counter or beside your own car in its bay.".into(),
                    );
                }
                let hold = self.yard.holds.remove(player).unwrap();
                self.physics.vehicles.get_mut(player).unwrap().yard_custody = false;
                self.physics.bodies[hold.body].set_locked_axes(hold.locks, true);
                self.physics.bodies[hold.body].set_enabled(hold.enabled);
                Ok("Released at no charge. Walk to your car to get in.")
            }
            _ => Err("Unknown yard command.".into()),
        }
    }

    pub(super) fn clear_yard_bay(&mut self, player: &str) -> Result<(usize, Isometry<f32>), String> {
        self.physics.bodies.propagate_modified_body_positions_to_colliders(&mut self.physics.colliders);
        self.physics.query_pipeline.update(&self.physics.colliders);
        BAYS.iter().enumerate().find_map(|(i, &p)| {
            if self.yard.holds.values().any(|h| matches!(h.location, Location::Bay(b) if b == i)) { return None; }
            self.checked_yard_space(player,p).map(|pose|(i,pose))
        })
            .ok_or_else(|| "All three recovery bays are blocked. Wait for a clear bay.".to_owned())
    }

    fn checked_yard_space(&self, player: &str, [x,y,z]: [f32;3]) -> Option<Isometry<f32>> {
        let config = self.physics.vehicles.get(player)?.config;
        let pose = Isometry::translation(x, config.nominal_chassis_y(y), z);
        if !self.physics.road_spawn_clear(config, pose, y) { return None; }
        let occupied = self.game.entities.keys().filter_map(|id| self.hub_feet(id))
            .any(|[px,py,pz]| (px-x).abs()<2. && (pz-z).abs()<3.8 && (py-y).abs()<2.5);
        // Include disabled wrecks as well as ordinary collision groups.
        let blocked = self.physics.query_pipeline.intersection_with_shape(&self.physics.bodies, &self.physics.colliders,
            &Isometry::translation(x, y+1.9, z), &Cuboid::new(vector![1.6,1.8,3.6]),
            QueryFilter::default().exclude_sensors()).is_some();
        (!occupied && !blocked).then_some(pose)
    }

    pub(super) fn tow_to_bay(&mut self, player: &str) -> Result<(), String> {
        let (bay, pose) = self.clear_yard_bay(player)?;
        self.physics.relocate_vehicle(player, pose);
        self.hold_in_yard(player, bay);
        Ok(())
    }

    fn take_custody(&mut self, player: &str, location: Location) {
        crate::hub::park(&mut self.physics, player);
        let vehicle = self.physics.vehicles.get_mut(player).unwrap();
        vehicle.yard_custody = true;
        vehicle.powertrain.engine_requested = false;
        vehicle.vehicle_flags.remove(crate::vehicle_state::VehicleStateFlags::ENGINE_ON);
        let body = &mut self.physics.bodies[vehicle.body];
        // Capture the original state exactly once. Transferring from temporary
        // storage to a bay must not record the custody locks as the owner's.
        let locks = body.locked_axes();
        let enabled = body.is_enabled();
        body.set_linvel(Vector::zeros(), true);
        body.set_angvel(Vector::zeros(), true);
        body.reset_forces(true);
        body.reset_torques(true);
        body.set_locked_axes(LockedAxes::all(), true);
        body.set_enabled(!matches!(location, Location::Waiting {overflow:false,..}) && enabled);
        let handle = vehicle.body;
        self.yard.cancel_countdown(player);
        self.yard.holds.insert(player.into(), Hold {body:handle,location,locks,enabled});
    }

    pub(super) fn hold_in_yard(&mut self, player: &str, bay: usize) {
        self.take_custody(player, Location::Bay(bay));
    }

    pub(super) fn await_city_bay(&mut self, player: &str, ticket: &str, model: String, reason: super::parking_rules::Reason) {
        self.take_custody(player, Location::Waiting {
            ticket:ticket.into(), vehicle:model, reason, since:self.game.tick, overflow:false,
        });
    }

    pub(super) fn advance_waiting_bays(&mut self) {
        let mut waiting: Vec<_> = self.yard.holds.iter().filter_map(|(owner,h)| match h.location {
            Location::Waiting {since,..} => Some((since,owner.clone())), _ => None,
        }).collect();
        waiting.sort_unstable();
        for (_,owner) in waiting { self.advance_waiting_bay(&owner); }
    }

    pub(super) fn advance_waiting_bay(&mut self, owner:&str) {
        let Some(hold) = self.yard.holds.get(owner) else {return};
        let Location::Waiting {overflow,..} = hold.location else {return};
        let body = hold.body;
        let enabled = hold.enabled;
        if !self.physics.vehicles.get(owner).is_some_and(|v| v.body == body) {
            self.yard.holds.remove(owner);
            return;
        }
        let bay = self.clear_yard_bay(owner).ok();
        let at = match bay {
            Some((_,at)) => at,
            None if !overflow && !self.yard.holds.values().any(|h| matches!(h.location, Location::Waiting {overflow:true,..})) =>
                match self.checked_yard_space(owner, OVERFLOW) {Some(at) => at, None => return},
            None => return,
        };
        self.physics.relocate_vehicle(owner, at);
        self.physics.bodies[body].set_enabled(enabled);
        // Synchronize after re-enabling so another waiting car in this same
        // service tick cannot claim the newly occupied space.
        self.physics.bodies.propagate_modified_body_positions_to_colliders(&mut self.physics.colliders);
        self.physics.query_pipeline.update(&self.physics.colliders);
        let h = self.yard.holds.get_mut(owner).unwrap();
        if let Some((i,_)) = bay { h.location = Location::Bay(i); }
        else if let Location::Waiting {overflow,..} = &mut h.location { *overflow = true; }
    }

    pub(super) fn unattended_vehicle(&self, owner: &str, notice: Option<&super::parking_tow::Notice>, survey: bool)
        -> Option<(super::parking_rules::Reason, RigidBodyHandle, Vector<f32>)> {
        let feet = self.hub_feet(owner)?;
        let vehicle = self.physics.vehicles.get(owner)?;
        let body = self.physics.bodies.get(vehicle.body)?;
        let at = *body.translation();
        let distance = (feet[0]-at.x).hypot(feet[2]-at.z);
        if distance <= 8. || self.yard_held(owner)
            || self.transport_busy(owner) || self.physics.is_defeated(owner) || vehicle.freight.is_some()
            || vehicle.delivery_pallet || vehicle.tires.request.is_some() || self.driver_job(owner).is_some()
            || vehicle.config.wheels != 4 || vehicle.config.tracked
            || body.linvel().norm() >= 0.35 || body.angvel().norm() >= 0.35 { return None; }
        if !survey {
            let n = notice?;
            return (n.body == vehicle.body && distance > n.reason.unattended_distance() && (at-n.at).norm() <= 1.)
                .then_some((n.reason, vehicle.body, at));
        }
        let map = self.physics.active_map_definition()?;
        let zones = self.yard.zones.get_or_init(|| super::parking_rules::Zones::from_map(map));
        let broken = vehicle.powertrain.condition <= 0.20
            || self.physics.vehicle_health.get(owner).is_some_and(|h| h.hp <= h.max_hp*0.20);
        let reason = zones.reason(body.position(), vehicle.config, broken)?;
        (distance > reason.unattended_distance()).then_some((reason, vehicle.body, at))
    }

    pub(crate) fn service_yard(&mut self) {
        if !self.yard_enabled() {
            return;
        }
        // A stored car cannot be knocked out of its bay or farmed for damage.
        for id in self.yard.holds.keys() {
            if let Some(h) = self.physics.vehicle_health.get_mut(id) {
                h.spawn_protection_s = h.spawn_protection_s.max(2. * SIMULATION_DT);
            }
        }
        let poll = self.game.tick % SECOND == 0;
        if poll || !self.yard.jobs.is_empty() { self.service_parking_jobs(); }
        if poll { self.advance_waiting_bays(); }
        if !poll && self.yard.notices.is_empty() { return; }
        let mut changed = Vec::new();
        for id in self.game.clients.keys() {
            let notice = self.yard.notices.get(id);
            if !poll && notice.is_none() { continue; }
            let reason = self.unattended_vehicle(id, notice, poll);
            if reason.is_none() || poll { changed.push((id.clone(), reason)); }
        }
        for (owner, evidence) in changed {
            let Some((reason, body, at)) = evidence else {
                self.yard.cancel_countdown(&owner);
                continue;
            };
            let tick = self.game.tick;
            let n = self.yard.notices.entry(owner.clone()).or_insert_with(||
                super::parking_tow::Notice::new(reason, body, at, tick));
            if n.body != body || n.reason != reason || (n.at - at).norm() > 1. {
                *n = super::parking_tow::Notice::new(reason, body, at, tick);
            }
            if tick >= n.deadline + CITY_BACKUP && self.can_tow(&owner) {
                let _ = self.tow_to_bay(&owner);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{server::Connection, spawn::Team};
    use std::sync::Arc;
    use tokio::sync::watch;

    fn socket() -> Connection {
        let (tx, _) = crate::outbox::channel();
        let (frame, _) = watch::channel::<Option<Arc<crate::state::PhysicsFrame>>>(None);
        let (input_tx, input) = watch::channel(None);
        Connection {
            tx,
            frame: frame.into(),
            social: watch::channel(None).0,
            input_tx,
            input,
            profile_id: None,
            staging_session: None,
            world_id: Some(1),
            garage_departure: None,
            team: Team::Blue,
        }
    }

    fn admit(room: &mut WorldRuntime, id: &str) {
        let c = socket();
        room.join(id, c.tx, c.frame, c.input, None, 10);
    }

    fn yard() -> WorldRuntime {
        let mut room = WorldRuntime::new(1, "harbor_loop").unwrap();
        room.enable_hub();
        admit(&mut room, "owner");
        room.spawn("owner", "sierra").unwrap();
        let y = room.physics.vehicles["owner"].config.nominal_chassis_y(0.);
        room.physics
            .relocate_vehicle("owner", Isometry::translation(108., y, -289.));
        room
    }

    #[test]
    fn yard_custody_follows_the_same_body_and_only_a_grounded_owner_can_release_it() {
        let mut r = yard();
        let body = r.physics.vehicles["owner"].body;
        let locks = r.physics.bodies[body].locked_axes();
        let fuel = r.physics.vehicles["owner"].powertrain.fuel_liters;
        assert!(r.yard_command("owner", "yard_tow").is_err());
        r.place_test_walker("owner", [110., 0.02, -289.], false);
        assert!(r.yard_command("owner", "yard_tow").is_err());
        r.place_test_walker("owner", [110., 0.02, -289.], true);
        assert_eq!(r.yard_view("owner")["can_tow"], true);
        r.yard_command("owner", "yard_tow").unwrap();
        assert_eq!(r.yard_view("owner")["bay"], 1);
        assert!(r.yard_command("owner", "yard_tow").is_err());
        assert!(r.yard_command("owner", "yard_reclaim").is_err());
        assert_eq!(r.physics.vehicles["owner"].powertrain.fuel_liters, fuel);
        for _ in 0..15 {
            r.tick(0.);
        }
        let p = r.physics.bodies[body].translation();
        assert!((p.x - BAYS[0][0]).hypot(p.z - BAYS[0][2]) < 0.01);
        assert!(r.physics.wheels[&body].iter().all(|w| w.grounded));
        admit(&mut r, "visitor");
        r.place_test_walker("visitor", COUNTER, true);
        assert!(r.yard_command("visitor", "yard_reclaim").is_err());
        assert!(!r.yard_held("visitor"));
        r.detach("owner");
        assert!(r.resume("owner", "reconnected", &socket()));
        assert!(r.yard_held("reconnected"));
        assert!(!r.yard_held("owner"));
        assert_eq!(r.physics.vehicles["reconnected"].body, body);
        let door = [BAYS[0][0] + 1.7, 0.02, BAYS[0][2]];
        r.place_test_walker("reconnected", door, true);
        assert!(
            r.hub_interact("reconnected", 1, Some("reconnected"))
                .is_err()
        );
        assert_eq!(r.yard_view("reconnected")["can_reclaim"], true);
        r.place_test_walker("reconnected", COUNTER, false);
        assert!(r.yard_command("reconnected", "yard_reclaim").is_err());
        r.place_test_walker("reconnected", COUNTER, true);
        r.yard_command("reconnected", "yard_reclaim").unwrap();
        assert_eq!(r.physics.bodies[body].locked_axes(), locks);
        assert!(!r.yard_held("reconnected"));
        r.place_test_walker("reconnected", door, true);
        assert!(
            !r.hub_interact("reconnected", 1, Some("reconnected"))
                .unwrap()
        );
    }

    #[test]
    fn parking_tow_uses_real_vehicle_condition_and_exempts_the_marked_workshop_lot() {
        let mut r = yard();
        let owner = "owner";
        r.place_test_walker(owner, COUNTER, true);
        let vehicle = r.physics.vehicles.get_mut(owner).unwrap();
        let config = vehicle.config;
        vehicle.powertrain.condition = 0.15;
        r.service_yard();
        let n = &r.yard.notices[owner];
        assert_eq!(n.reason, super::super::parking_rules::Reason::Breakdown);
        assert_eq!(n.deadline - r.game.tick, 60 * SECOND);

        // A damaged car in a legal lot is still its owner's parked car.
        r.physics.relocate_vehicle(owner, Isometry::translation(-393., config.nominal_chassis_y(0.12), -299.));
        r.game.tick += SECOND;
        r.service_yard();
        assert!(!r.yard.notices.contains_key(owner));
        r.game.tick += 300 * SECOND;
        r.service_yard();
        assert!(!r.yard_held(owner));
        assert!(!r.yard.notices.contains_key(owner));
    }

    #[test]
    fn yard_grace_resets_nearby_and_waits_for_an_unoccupied_bay() {
        let mut r = yard();
        let body = r.physics.vehicles["owner"].body;
        let original = *r.physics.bodies[body].translation();
        r.place_test_walker("owner", COUNTER, true);
        r.service_yard();
        assert_eq!(r.yard_view("owner")["abandon_in"], 90);
        r.game.tick += 89 * SECOND;
        r.service_yard();
        assert_eq!(r.yard_view("owner")["abandon_in"], 1);
        r.place_test_walker("owner", [110., 0.02, -289.], true);
        r.game.tick += 1;
        r.service_yard();
        assert!(r.yard_view("owner")["abandon_in"].is_null());
        r.place_test_walker("owner", COUNTER, true);
        r.game.tick += SECOND - 1;
        r.service_yard();
        for (i, bay) in BAYS.iter().enumerate() {
            let id = format!("walker-{i}");
            admit(&mut r, &id);
            r.place_test_walker(&id, *bay, true);
        }
        r.game.tick += 90 * SECOND + CITY_BACKUP;
        r.service_yard();
        assert_eq!(r.yard_view("owner")["abandon_in"], 0);
        assert_eq!(*r.physics.bodies[body].translation(), original);
        r.leave("walker-1");
        r.game.tick += SECOND;
        r.service_yard();
        assert_eq!(r.yard_view("owner")["bay"], 2);
        assert!(r.yard_view("owner")["abandon_in"].is_null());
        r.leave("owner");
        assert!(r.yard.holds.is_empty());
    }
}
