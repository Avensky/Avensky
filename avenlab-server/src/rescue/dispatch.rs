//! A request lives on the caller's vehicle. Its opaque ticket expires when
//! that request ends, so an old board cannot hook a new call by the same driver.
use super::*;
use crate::rescue_routes::Turn;

pub(super) const DRIVER_WINDOW: f64 = 12.;
pub(super) const DRIVER_WAIT: f64 = 120.;
const ROUTE_LIMIT: f64 = 75.;

pub(super) enum Response {
    Patrol { unit: usize, turn: Turn, remaining: f64 },
    Driver { player: String, body: RigidBodyHandle },
}

// The generated patrol has no physics body. Its furthest horizontal
// corner (rear bar at 3.90 m, half-width 0.97 m) fits a 4.1 m radius.
// Enclose the caller's chassis for any orientation about the body origin.
fn pass_radius(car: &Vehicle) -> f32 {
    let half = Vector::from(car.config.chassis_half_extents);
    let offset = Vector::from(car.config.chassis_com_offset);
    4.1 + half.norm() + offset.norm()
}

fn path_clear(mut cursor: Cursor, turn: Option<Turn>, mut seconds: f64, p: Vector<f32>, radius: f32) -> bool {
    // A half-second preview can cross the caller between endpoints.
    // Bound travel on curves too, refining only near the caller.
    while seconds > 0. {
        let [x, z, _] = cursor.pose();
        let distance = (x - p.x).hypot(z - p.z);
        if distance > radius + 14. * seconds as f32 {
            return true;
        }
        let step = seconds.min(f64::from(SIMULATION_DT));
        if distance <= radius + 14. * step as f32 {
            return false;
        }
        cursor = cursor.advance(step, turn);
        seconds -= step;
    }
    true
}

impl Request {
    pub(super) fn driver(&self) -> Option<&str> {
        match (&self.response, self.line.as_ref().map(|l| &l.source)) {
            (Some(Response::Driver { player, .. }), _) | (_, Some(Source::Driver(player, _))) => Some(player),
            _ => None,
        }
    }

    pub(super) fn assigned_unit(&self) -> Option<usize> {
        match self.response {
            Some(Response::Patrol { unit, .. }) => Some(unit),
            _ => self.patrol(),
        }
    }
}

impl WorldRuntime {
    pub(super) fn unit_available(&self, index: usize, caller: &str) -> bool {
        !self.physics.vehicles.iter().any(|(id, v)| {
            id != caller && v.tires.request.as_ref().and_then(Request::assigned_unit) == Some(index)
        })
    }

    pub(super) fn caller_blocks_patrol(&self, cursor: Cursor, turn: Option<Turn>, seconds: f64) -> bool {
        self.physics.vehicles.values().any(|car| {
            if car.tires.request.is_none() { return false; }
            let p = *self.physics.bodies[car.body].translation();
            p.y.abs() <= 4. && !path_clear(cursor, turn, seconds, p, pass_radius(car))
        })
    }

    /// Search the five directed routes only on a fresh call. The trajectory
    /// preview and actual driving use the same lane speeds and junctions.
    pub(super) fn plan_patrol(&self, caller: &str) -> Option<Response> {
        if !self.patrols_enabled() {
            return None;
        }
        let body = self.physics.vehicles[caller].body;
        let p = *self.physics.bodies[body].translation();
        if p.y.abs() > 4. {
            return None;
        }
        let radius = pass_radius(&self.physics.vehicles[caller]);
        let turn = Turn::for_call(p.x, p.z);
        let mut best = None;
        let mut limit = ROUTE_LIMIT;
        for (unit, rig) in self.physics.soil.fleet.iter().enumerate() {
            if rig.stopped.is_some() || !self.unit_available(unit, caller) {
                continue;
            }
            let mut cursor = rig.cursor(unit);
            let mut travel = 0.;
            while travel <= limit {
                let pose = cursor.pose();
                let end = rear(pose);
                if (12.0..=34.).contains(&(end - p).norm())
                    && patrol_pull_clear(pose, &self.physics.bodies[body], &self.physics.vehicles[caller])
                    && self.unobstructed(p, end, body, &Source::Patrol(unit))
                {
                    best = Some(Response::Patrol {
                        unit,
                        turn,
                        remaining: travel,
                    });
                    limit = travel;
                    break;
                }
                if !path_clear(cursor, Some(turn), 0.5, p, radius) {
                    break;
                }
                travel += 0.5;
                cursor = cursor.advance(0.5, Some(turn));
            }
        }
        best
    }

    pub(super) fn patrol_view(&self, player: &str) -> Option<Value> {
        let request = self.physics.vehicles.get(player)?.tires.request.as_ref()?;
        let Response::Patrol { unit, remaining, .. } = request.response.as_ref()? else {
            return None;
        };
        let [x, z, _] = self.physics.soil.fleet[*unit].cursor(*unit).pose();
        let grace = request.called + DRIVER_WINDOW - self.physics.simulation_time_s;
        Some(json!({"id":unit, "x":x,"z":z,"eta":remaining.max(grace).ceil() as u32}))
    }

    pub(crate) fn driver_job(&self, player: &str) -> Option<&str> {
        self.physics
            .vehicles
            .iter()
            .find_map(|(who, v)| (v.tires.request.as_ref()?.driver() == Some(player)).then_some(who.as_str()))
    }

    pub(super) fn capable(&self, player: &str) -> bool {
        self.driver_ready(player) && !self.rideshare_busy(player)
            && self.physics.vehicles.get(player).is_some_and(|v| {
                matches!(
                    v.config.differential,
                    crate::aven_tire::differential::Differential::AllWheel { .. }
                ) && v.tires.request.is_none()
                    && v.tires.depth <= 0.3
            })
    }

    pub(super) fn assist_distance(&self, helper: &str, caller: &str) -> Option<f32> {
        let rig = self.physics.vehicles.get(helper)?;
        let car = self.physics.vehicles.get(caller)?;
        let request = car.tires.request.as_ref()?;
        if caller == helper
            || request.line.is_some()
            || request.driver().is_some_and(|p| p != helper)
            || !self.driver_ready(caller)
        {
            return None;
        }
        let here = *self.physics.bodies[rig.body].translation();
        let there = *self.physics.bodies[car.body].translation();
        let distance = (there - here).norm();
        if !(8.0..=30.).contains(&distance) || (there.y - here.y).abs() >= 4. {
            return None;
        }
        self.unobstructed(there, here, car.body, &Source::Driver(helper.into(), rig.body))
            .then_some(distance)
    }

    pub(crate) fn rescue_board(&self, player: &str, identity: impl Fn(&str) -> (String, bool)) -> Value {
        let now = self.physics.simulation_time_s;
        let here = self
            .physics
            .vehicles
            .get(player)
            .map(|v| self.physics.bodies[v.body].translation());
        let request = self
            .physics
            .vehicles
            .get(player)
            .and_then(|v| v.tires.request.as_ref());
        let helper = request.and_then(Request::driver).map(|id| identity(id).0);
        let pulling = request.is_some_and(|r| r.pulling(now));
        let attaching = request.is_some_and(|r| r.line.is_some()) && !pulling;
        let mut calls = Vec::new();
        let can_rescue = self.patrols_enabled() && self.capable(player) && self.driver_job(player).is_none();
        if let Some(here) = here {
            for (caller, vehicle) in &self.physics.vehicles {
                let Some(request) = &vehicle.tires.request else {
                    continue;
                };
                let mine = request.driver() == Some(player);
                if caller == player
                    || !self.driver_ready(caller)
                    || (!mine && (!can_rescue || request.line.is_some() || request.driver().is_some()))
                {
                    continue;
                }
                let p = self.physics.bodies[vehicle.body].translation();
                let (name, friend) = identity(caller);
                let kind = self
                    .game
                    .entities
                    .get(caller)
                    .and_then(|e| e.vehicle_id.as_deref())
                    .unwrap_or("Car");
                let distance = (here - p).norm().round() as u32;
                let seconds = (request.fallback - now).max(0.).ceil() as u32;
                calls.push(((!mine,!friend,distance,&request.ticket), json!({
                    "id": request.ticket, "name":name, "vehicle":kind, "x":p.x, "z":p.z, "meters":distance,
                    "mine":mine,"friend":friend,"seconds":seconds,"attached":request.line.is_some()
                })));
            }
        }
        calls.sort_unstable_by_key(|(key, _)| *key);
        let calls: Vec<_> = calls.into_iter().map(|(_, call)| call).collect();
        let calling = request.is_some();
        let can_call = self.patrols_enabled()
            && !calling
            && self.driver_ready(player)
            && self.driver_job(player).is_none()
            && self.distress(player);
        json!({"calls":calls, "can_call":can_call, "calling":calling, "pulling":pulling,
            "attaching":attaching, "can_rescue":can_rescue, "helper":helper, "dispatch":self.patrol_view(player)})
    }

    pub(crate) fn rescue_command(&mut self, player: &str, command: &str, ticket: &str) -> Result<(), String> {
        if !self.patrols_enabled() {
            return Err("Dispatch requires Harbor Loop free drive.".into());
        }
        if command == "rescue_call" {
            return self.roadside(player, "call").map(|_| ());
        }
        if command == "rescue_cancel"
            && self
                .physics
                .vehicles
                .get(player)
                .is_some_and(|v| v.tires.request.is_some())
        {
            return self.roadside(player, "cancel").map(|_| ());
        }
        let (who, job) = self
            .physics
            .vehicles
            .iter()
            .find_map(|(who, v)| {
                let job = v.tires.request.as_ref()?;
                (job.ticket == ticket).then_some((who.clone(), job))
            })
            .ok_or("That rescue call has closed.")?;
        let mine = job.driver() == Some(player);
        if command == "rescue_release" && mine {
            self.release_helper(&who);
            return Ok(());
        }
        if who == player
            || !self.capable(player)
            || !self.driver_ready(&who)
            || !self.distress(&who)
            || self.physics.simulation_time_s >= job.fallback
            || job.line.is_some()
            || (!mine && (job.driver().is_some() || self.driver_job(player).is_some()))
        {
            return Err("This call needs an available 4WD driver.".into());
        }
        let rig = &self.physics.vehicles[player];
        match command {
            "rescue_accept" => {
                if mine {
                    return Ok(());
                }
                let body = rig.body;
                let now = self.physics.simulation_time_s;
                let job = self
                    .physics
                    .vehicles
                    .get_mut(&who)
                    .unwrap()
                    .tires
                    .request
                    .as_mut()
                    .unwrap();
                job.response = Some(Response::Driver {
                    player: player.into(),
                    body,
                });
                job.fallback = (now + DRIVER_WAIT).min(job.deadline - HOOKUP - MAX_PULL);
            }
            "rescue_assist" if mine => {
                if self.physics.bodies[rig.body].linvel().norm() > 0.6
                    || rig.throttle.abs() > 0.05
                    || self.assist_distance(player, &who).is_none()
                {
                    return Err("Stop 8–30 m away with a clear path and release the throttle.".into());
                }
                self.connect_line(&who, Source::Driver(player.into(), rig.body))?;
            }
            _ => return Err("Accept the call first.".into()),
        }
        Ok(())
    }
}
