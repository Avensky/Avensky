//! Server-only driving evidence. The client can register and read progress,
//! but cannot submit a position, stopwatch, sheltered state or completion.
use crate::physics::{PhysicsWorld, SIMULATION_HZ};
use crate::weather::episode::{BAYS, Event, HOLD, Outcome, RADIUS};
use std::collections::BTreeMap;

const REQUIRED: u32 = HOLD * SIMULATION_HZ as u32;

#[derive(Default)]
pub(crate) struct Trial {
    pub idle_since: Option<std::time::Instant>,
    pub event_id: String,
    pub attempts: BTreeMap<String, Attempt>,
}

pub(crate) struct Attempt {
    player: String,
    bay: Option<usize>,
    ticks: u32,
    pub escaped: bool,
    pub result: Option<Outcome>,
}

impl Trial {
    pub fn attach(&mut self, event: &Event, career: &str, player: &str) {
        if event.refuge.is_none() && event.escape.is_none() { return; }
        if self.event_id != event.event_id {
            self.event_id.clone_from(&event.event_id);
            self.attempts.clear();
        }
        let entry = self.attempts.entry(career.to_owned()).or_insert_with(|| Attempt {
            player: player.to_owned(), bay: None, ticks: 0, escaped: false, result: None,
        });
        if entry.player != player {
            entry.player = player.to_owned();
            entry.reset();
        }
    }

    pub fn detach(&mut self, player: &str) {
        for attempt in self.attempts.values_mut().filter(|a| a.player == player) {
            attempt.reset();
        }
    }

    pub fn quit(&mut self, player: &str) {
        for attempt in self.attempts.values_mut().filter(|a| a.player == player) {
            attempt.result.get_or_insert(Outcome::Left);
        }
    }
}

impl Attempt {
    fn reset(&mut self) { self.bay = None; self.ticks = 0; self.escaped = false; }
    pub fn held_ms(&self) -> u32 { self.ticks * 1000 / SIMULATION_HZ as u32 }

    fn step(&mut self, current: Option<usize>, locked: bool, clear: bool) {
        if self.result.is_some() { return; }
        if current.is_none() || self.bay != current {
            self.reset();
            self.bay = current;
        }
        if locked {
            if self.ticks < REQUIRED {
                self.result = Some(Outcome::Missed);
            } else if clear {
                self.result = Some(Outcome::Survived);
            }
        } else if current.is_some() {
            self.ticks = (self.ticks + 1).min(REQUIRED);
        }
    }
}

pub(crate) fn active_vehicle(physics: &PhysicsWorld, player: &str) -> bool {
    !physics.is_defeated(player) && physics.vehicles.get(player).is_some_and(|v|
        !v.config.is_aircraft() && !v.config.is_vessel() && !v.yard_custody && v.carried_by.is_none())
}

pub(crate) fn grounded(physics: &PhysicsWorld, player: &str) -> bool {
    physics.vehicles.get(player).and_then(|v| physics.wheels.get(&v.body))
        .is_some_and(|wheels| wheels.len() >= 4 && wheels.iter().all(|wheel| wheel.grounded))
}

fn stopped_bay(physics: &PhysicsWorld, player: &str) -> Option<usize> {
    let vehicle = physics.vehicles.get(player)?;
    let body = physics.bodies.get(vehicle.body)?;
    let wheels = physics.wheels.get(&vehicle.body)?;
    if wheels.len() < 4 || !wheels.iter().all(|wheel| wheel.grounded)
        || body.linvel().norm_squared() > 0.25 || body.angvel().norm_squared() > 0.09
        || (body.rotation() * rapier3d::prelude::Vector::y()).y < 0.9 {
        return None;
    }
    let p = body.translation();
    BAYS.iter().position(|[x, y, z]| (0.05..=1.8).contains(&(p.y - y))
        && (p.x - x).hypot(p.z - z) <= RADIUS)
}

impl super::WorldRuntime {
    // The scheduler deliberately skips empty rooms and retained practice
    // bodies. Keep the storm running without replaying idle driving inputs.
    pub(super) fn suspend_storm_clock(&mut self) {
        if self.game.storm_clock.is_some() {
            self.storm_trial.idle_since.get_or_insert_with(std::time::Instant::now);
        }
    }

    pub(super) fn resume_storm_clock(&mut self) {
        if let Some(idle) = self.storm_trial.idle_since.take()
            && let Some(clock) = self.game.storm_clock.as_mut() {
            clock.offset_s += idle.elapsed().as_secs_f64();
            self.physics.simulation_time_s = self.game.simulation_seconds();
        }
    }

    pub(super) fn advance_storm(&mut self) {
        if self.storm_trial.attempts.values().all(|a| a.result.is_some()) { return; }
        let Some(event) = self.game.storm_event(&self.physics) else { return };
        if event.event_id != self.storm_trial.event_id { return; }
        let locked = event.refuge.as_ref().is_some_and(|r| self.game.simulation_seconds() >= r.secure_by);
        let deadline = matches!(event.phase, "lifting" | "all_clear");
        for attempt in self.storm_trial.attempts.values_mut() {
            if attempt.result.is_some() { continue; }
            let player = &attempt.player;
            if !self.game.clients.contains_key(player) || !self.physics.vehicles.contains_key(player) {
                attempt.step(None, locked || (event.escape.is_some() && deadline), false);
            } else if !active_vehicle(&self.physics, player) || self.hub.as_ref().is_some_and(|hub| hub.walking(player)) {
                attempt.result = Some(Outcome::Disabled);
            } else if let Some(track) = event.escape {
                let vehicle = &self.physics.vehicles[player];
                let body = &self.physics.bodies[vehicle.body];
                if vehicle.config.tracked || self.physics.trailers.contains_key(&vehicle.body)
                    || self.hub.as_ref().is_some_and(|hub| hub.in_taxi(player)) {
                    attempt.result = Some(Outcome::Disabled);
                    continue;
                }
                // Pass either gate under wheel contact. Never reward parking
                // in a live lane. Re-entering the sweep cancels that pass.
                if track.in_sweep(body.translation()) {
                    attempt.escaped = false;
                } else if !deadline && track.through_gate(body) && grounded(&self.physics, player) {
                    attempt.escaped = true;
                }
                if deadline && !attempt.escaped {
                    attempt.result = Some(Outcome::Missed);
                } else if event.phase == "all_clear" {
                    attempt.result = Some(Outcome::Survived);
                }
            } else {
                let bay = stopped_bay(&self.physics, player);
                attempt.step(bay, locked, event.phase == "all_clear");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn attempt() -> Attempt { Attempt { player: "a".into(), bay: None, ticks: 0, escaped: false, result: None } }

    #[test]
    fn barrio_refuge_rejects_other_levels_motion_and_lost_contact() {
        use rapier3d::prelude::*;
        let mut world = PhysicsWorld::new();
        world.select_map("road_precision").unwrap();
        let h = world.spawn_vehicle_for_player("test".into(), [0.; 3], "frs", "red").unwrap();
        let [x, y, z] = BAYS[1];
        for wheel in world.wheels.get_mut(&h).unwrap() { wheel.grounded = true; }
        world.bodies[h].set_angvel(Vector::zeros(), true);
        world.bodies[h].set_linvel(Vector::zeros(), true);
        for offset in [-6., 6.] {
            world.bodies[h].set_position(Isometry::translation(x, y + offset, z), true);
            assert_eq!(stopped_bay(&world, "test"), None);
        }
        world.bodies[h].set_position(Isometry::translation(x, y + 0.75, z), true);
        assert_eq!(stopped_bay(&world, "test"), Some(1));
        world.bodies[h].set_linvel(Vector::x(), true);
        assert_eq!(stopped_bay(&world, "test"), None);
        world.bodies[h].set_linvel(Vector::zeros(), true);
        world.wheels.get_mut(&h).unwrap()[0].grounded = false;
        assert_eq!(stopped_bay(&world, "test"), None);
    }

    #[test]
    fn two_unbroken_seconds_in_one_bay_before_the_second_wall() {
        let mut a = attempt();
        for _ in 0..REQUIRED - 1 { a.step(Some(0), false, false); }
        a.step(Some(1), false, false);
        assert_eq!(a.ticks, 1);
        a.step(None, false, false);
        assert_eq!(a.held_ms(), 0);
        for _ in 0..REQUIRED - 1 { a.step(Some(1), false, false); }
        a.step(Some(1), true, false);
        assert_eq!(a.result, Some(Outcome::Missed));
        a.step(Some(1), true, true);
        assert_eq!(a.result, Some(Outcome::Missed));

        for leave in [true, false] {
            let mut a = attempt();
            for _ in 0..REQUIRED { a.step(Some(0), false, false); }
            assert_eq!(a.held_ms(), 2000);
            a.step(Some(0), true, false);
            assert!(a.result.is_none());
            a.step((!leave).then_some(0), true, false);
            a.step(Some(0), true, true);
            assert_eq!(a.result, Some(if leave { Outcome::Missed } else { Outcome::Survived }));
        }
    }
}
