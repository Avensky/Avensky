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

const ABANDON_DISTANCE: f32 = 60.;
const SECOND: u64 = SIMULATION_HZ as u64;
const GRACE: u64 = 90 * SECOND;

struct Hold {
    bay: usize,
    locks: LockedAxes,
}

#[derive(Default)]
pub(crate) struct Service {
    deadlines: HashMap<String, u64>,
    holds: HashMap<String, Hold>,
}

impl Service {
    pub(crate) fn cancel_countdown(&mut self, player: &str) {
        self.deadlines.remove(player);
    }
    pub(crate) fn remove(&mut self, player: &str) {
        self.cancel_countdown(player);
        self.holds.remove(player);
    }
    pub(crate) fn resume(&mut self, old: &str, new: &str) {
        self.cancel_countdown(old);
        if let Some(hold) = self.holds.remove(old) {
            self.holds.insert(new.into(), hold);
        }
    }
}

impl WorldRuntime {
    fn yard_enabled(&self) -> bool {
        self.round.is_none()
            && self.physics.land_tornado
            && self.physics.active_map_id() == Some("harbor_loop")
    }

    pub(crate) fn yard_held(&self, player: &str) -> bool {
        self.yard.holds.contains_key(player)
    }

    fn can_tow(&self, player: &str) -> bool {
        if !self.yard_enabled() || self.yard_held(player) {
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
            && self
                .validate_quest_reach(player, self.game.room_id, feet)
                .is_ok()
    }

    fn can_reclaim(&self, player: &str) -> bool {
        let Some(hold) = self.yard.holds.get(player) else {
            return false;
        };
        self.yard_enabled()
            && [COUNTER, BAYS[hold.bay]].into_iter().any(|point| {
                self.validate_quest_reach(player, self.game.room_id, point)
                    .is_ok()
            })
    }

    pub(crate) fn yard_view(&self, player: &str) -> Value {
        let bay = self.yard.holds.get(player).map(|hold| hold.bay);
        let [x, _, z] = bay.map_or(COUNTER, |i| BAYS[i]);
        let remaining = self
            .yard
            .deadlines
            .get(player)
            .map(|&until| until.saturating_sub(self.game.tick).div_ceil(SECOND));
        json!({"held":bay.is_some(), "bay":bay.map(|i|i+1), "x":x, "z":z,
            "can_reclaim":self.can_reclaim(player), "can_tow":self.can_tow(player),
            "abandon_in":remaining})
    }

    pub(crate) fn yard_command(
        &mut self,
        player: &str,
        command: &str,
    ) -> Result<&'static str, String> {
        match command {
            "yard_tow" => {
                if !self.can_tow(player) {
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
                let v = self
                    .physics
                    .vehicles
                    .get(player)
                    .ok_or("Your vehicle is unavailable.")?;
                let hold = self.yard.holds.remove(player).unwrap();
                self.physics.bodies[v.body].set_locked_axes(hold.locks, true);
                Ok("Released at no charge. Walk to your car to get in.")
            }
            _ => Err("Unknown yard command.".into()),
        }
    }

    fn tow_to_bay(&mut self, player: &str) -> Result<(), String> {
        let config = self.physics.vehicles[player].config;
        // Synchronize once for all candidates, including cars which entered
        // since the last tick. Walkers have no rigid body in the query set.
        self.physics
            .bodies
            .propagate_modified_body_positions_to_colliders(&mut self.physics.colliders);
        self.physics.query_pipeline.update(&self.physics.colliders);
        let (bay, pose) = BAYS
            .iter()
            .enumerate()
            .find_map(|(i, &[x, y, z])| {
                let pose = Isometry::translation(x, config.nominal_chassis_y(y), z);
                if !self.physics.road_spawn_clear(config, pose, y) {
                    return None;
                }
                let occupied = self
                    .game
                    .entities
                    .keys()
                    .filter_map(|id| self.hub_feet(id))
                    .any(|[px, py, pz]| {
                        (px - x).abs() < 2. && (pz - z).abs() < 3.8 && (py - y).abs() < 2.5
                    });
                // Include disabled vehicles whose collision groups ignore active cars.
                let blocked = self
                    .physics
                    .query_pipeline
                    .intersection_with_shape(
                        &self.physics.bodies,
                        &self.physics.colliders,
                        &Isometry::translation(x, y + 1.9, z),
                        &Cuboid::new(vector![1.6, 1.8, 3.6]),
                        QueryFilter::default().exclude_sensors(),
                    )
                    .is_some();
                (!occupied && !blocked).then_some((i, pose))
            })
            .ok_or("All three recovery bays are blocked. Wait for a clear bay.")?;
        self.physics.relocate_vehicle(player, pose);
        crate::hub::park(&mut self.physics, player);
        let vehicle = self.physics.vehicles.get_mut(player).unwrap();
        vehicle.powertrain.engine_requested = false;
        vehicle
            .vehicle_flags
            .remove(crate::vehicle_state::VehicleStateFlags::ENGINE_ON);
        let body = &mut self.physics.bodies[vehicle.body];
        let locks = body.locked_axes();
        body.set_locked_axes(LockedAxes::all(), true);
        self.yard.cancel_countdown(player);
        self.yard.holds.insert(player.into(), Hold { bay, locks });
        Ok(())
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
        // Discover new absences once a second. Check active countdowns every
        // tick so even a brief return to the car cancels the old deadline.
        let poll = self.game.tick % SECOND == 0;
        if !poll && self.yard.deadlines.is_empty() {
            return;
        }
        let mut due = Vec::new();
        for id in self.game.clients.keys() {
            if !poll && !self.yard.deadlines.contains_key(id) {
                continue;
            }
            let away = self
                .hub_feet(id)
                .zip(self.physics.vehicles.get(id))
                .is_some_and(|([x, _, z], v)| {
                    let p = self.physics.bodies[v.body].translation();
                    (x - p.x).hypot(z - p.z) > ABANDON_DISTANCE
                });
            if !away || self.yard_held(id) || self.physics.is_defeated(id) {
                self.yard.cancel_countdown(id);
                continue;
            }
            if !poll {
                continue;
            }
            let deadline = self
                .yard
                .deadlines
                .entry(id.clone())
                .or_insert(self.game.tick + GRACE);
            if *deadline <= self.game.tick {
                due.push(id.clone());
            }
        }
        for id in due {
            if self.can_tow(&id) {
                // Occupied bays defer the tow. Returning to the car still cancels it.
                let _ = self.tow_to_bay(&id);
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
    fn yard_grace_resets_nearby_and_waits_for_an_unoccupied_bay() {
        let mut r = yard();
        let body = r.physics.vehicles["owner"].body;
        let original = *r.physics.bodies[body].translation();
        r.place_test_walker("owner", COUNTER, true);
        r.service_yard();
        assert_eq!(r.yard_view("owner")["abandon_in"], 90);
        r.game.tick += GRACE - SECOND;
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
        r.game.tick += GRACE;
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
