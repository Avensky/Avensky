//! Free-roam dispatch and short winch pulls. Only a driver's explicit call
//! opens a job. The server chooses the closest eligible vehicle and endpoints.
use crate::{physics::SIMULATION_DT, rescue_routes::{COUNT,Cursor}, vehicle_state::Vehicle,
    world_sessions::WorldRuntime};
use rapier3d::prelude::*;
use serde::Serialize;
use serde_json::{Value,json};

mod dispatch;
mod delivery;
mod rejoin;
mod righting;
use dispatch::{DRIVER_WAIT, DRIVER_WINDOW, Response};

pub(crate) const MAX_REWARDS: usize = 32;
const HOOKUP: f64 = 4.;
const CALL_WAIT: f64 = 15.;
const MAX_PULL: f64 = 14.;

#[derive(Default)]
pub struct Unit {
    cursor: Option<Cursor>,
    stopped: Option<f64>,
}

impl Unit {
    fn cursor(&self, id:usize) -> Cursor { self.cursor.unwrap_or_else(||Cursor::start(id)) }
}

enum Source {
    Patrol(usize),
    Driver(String, RigidBodyHandle),
}

struct Line {
    source: Source,
    since: f64,
    origin: Vector<f32>,
    direction: Vector<f32>,
    tension_time: f32,
    clear_time: f32,
    eligible: bool,
}

pub struct Request {
    ticket: String,
    response: Option<Response>,
    deadline: f64,
    fallback: f64,
    called: f64,
    next_righting: f64,
    line: Option<Line>,
}

impl Request {
    fn pulling(&self, now: f64) -> bool {
        self.line.as_ref().is_some_and(|l| now - l.since >= HOOKUP)
    }

    fn patrol(&self) -> Option<usize> {
        match &self.line.as_ref()?.source { Source::Patrol(i) => Some(*i), _ => None }
    }
}

#[derive(Serialize)]
struct Patrol {
    id: usize,
    pose: [f32; 3],
    next: [f32; 3],
    stopped: bool,
    since: Option<f64>,
    target: Option<[f32; 3]>,
    pulling: bool,
}

#[derive(Serialize)]
struct Cable {
    from: [f32; 3],
    to: [f32; 3],
    pulling: bool,
}

fn anchor(index: usize, unit: &Unit) -> Vector<f32> {
    rear(unit.cursor(index).pose())
}

fn rear([x,z,yaw]:[f32;3]) -> Vector<f32> {
    vector![x - 3.1*yaw.sin(), 1.1, z - 3.1*yaw.cos()]
}

// Patrols have no Rapier body for the obstruction ray to hit. Keep the
// cable outside a 45-degree cone around forward from the rear pulley.
// The visual pulley is 0.38 m aft of the physics anchor. Side pulls remain valid.
fn patrol_lead_clear(pose: [f32; 3], caller: Vector<f32>) -> bool {
    let delta = caller - rear(pose);
    let (sin, cos) = pose[2].sin_cos();
    let forward = delta.x * sin + delta.z * cos + 0.38;
    let lateral = delta.x * cos - delta.z * sin;
    forward <= lateral.abs()
}

// A short off-axis lead can clear the cone at the body origin but cross
// the truck at the packet hitch. Keep the original force-direction check.
fn patrol_pull_clear(pose: [f32; 3], body: &RigidBody, car: &Vehicle) -> bool {
    patrol_lead_clear(pose, *body.translation()) && patrol_lead_clear(pose, hitch(body, car, rear(pose)))
}

fn hitch(body: &RigidBody, car: &Vehicle, toward: Vector<f32>) -> Vector<f32> {
    let local = body.rotation().inverse() * (toward - body.translation());
    let [w,_,l] = car.config.chassis_half_extents;
    let scale = (local.x.abs()/w).max(local.z.abs()/l).max(1.);
    (body.position() * point![local.x/scale, -0.12, local.z/scale]).coords
}

impl WorldRuntime {
    pub(crate) fn reassign_roadside_helper(&mut self, old: &str, new: &str) {
        for vehicle in self.physics.vehicles.values_mut() {
            let Some(Line { source: Source::Driver(owner, _), .. }) =
                vehicle.tires.request.as_mut().and_then(|request| request.line.as_mut())
            else {
                continue;
            };
            if owner.as_str() == old {
                *owner = new.into();
            }
        }
    }

    fn patrols_enabled(&self) -> bool {
        self.round.is_none() && self.physics.land_tornado && self.physics.active_map_id() == Some("harbor_loop")
    }

    fn driver_ready(&self, id: &str) -> bool {
        !self.hub_walking(id) && self.road_car_ready(id)
    }

    fn road_car_ready(&self, id: &str) -> bool {
        self.round.is_none() && !self.game.bus_rides.contains_key(id) && !self.transport_loaded(id) && self.game.clients.contains_key(id) && !self.physics.is_defeated(id)
            && self.physics.vehicles.get(id).is_some_and(|v| v.config.wheels == 4 && !v.config.tracked)
    }

    fn helping(&self, helper: &str) -> Option<&str> {
        self.physics.vehicles.iter().find_map(|(id,v)| {
            match &v.tires.request.as_ref()?.line.as_ref()?.source {
                Source::Driver(owner, _) if owner == helper => Some(id.as_str()),
                _ => None,
            }
        })
    }

    fn distress(&self, id: &str) -> bool {
        if self.overturned(id) { return self.ready_to_right(id); }
        let v = &self.physics.vehicles[id];
        let b = &self.physics.bodies[v.body];
        let damaged = self.physics.vehicle_health.get(id).is_some_and(|h| h.hp < h.max_hp * 0.45);
        let storm = self.physics.works.site.as_ref().is_some_and(|s|
            (b.translation() - Vector::from(s.center)).norm() < 55.);
        b.linvel().norm() <= 1.5 && (v.tires.depth >= 0.07 || damaged || storm)
    }

    fn nearest_patrol(&self, id: &str) -> Option<usize> {
        if !self.patrols_enabled() { return None; }
        let p = self.physics.bodies[self.physics.vehicles[id].body].translation();
        self.physics.soil.fleet.iter().enumerate().filter_map(|(i,u)| {
            let d = (anchor(i,u) - p).norm();
            if !(7.0..=42.).contains(&d) || p.y.abs() > 4. ||
                !self.unit_available(i,id) {
                return None;
            }
            self.clear_line(&self.physics.vehicles[id],anchor(i,u),&Source::Patrol(i)).then_some((i,d))
        }).min_by(|a,b| a.1.total_cmp(&b.1)).map(|x| x.0)
    }

    fn nearest_request(&self, id: &str) -> Option<(&str, f32)> {
        if !self.capable(id) || self.helping(id).is_some() { return None; }
        if let Some(who) = self.driver_job(id) {
            return self.assist_distance(id,who).map(|d|(who,d));
        }
        self.physics.vehicles.keys().filter_map(|who| {
            self.assist_distance(id,who).map(|d|(who.as_str(),d))
        }).min_by(|a,b| a.1.total_cmp(&b.1).then_with(||a.0.cmp(b.0)))
    }

    fn endpoint(&self, source: &Source) -> Option<Vector<f32>> {
        match source {
            Source::Patrol(i) => self.patrols_enabled().then(|| anchor(*i,&self.physics.soil.fleet[*i])),
            Source::Driver(id,h) => {
                let v = self.physics.vehicles.get(id)?;
                (self.driver_ready(id) && v.body == *h && v.tires.request.is_none() &&
                    matches!(v.config.differential, crate::aven_tire::differential::Differential::AllWheel { .. }))
                    .then(|| *self.physics.bodies[*h].translation())
            }
        }
    }

    fn clear_line(&self, car: &Vehicle, end: Vector<f32>, source: &Source) -> bool {
        let body = &self.physics.bodies[car.body];
        if let Source::Patrol(i) = source {
            let pose = self.physics.soil.fleet[*i].cursor(*i).pose();
            if !patrol_pull_clear(pose, body, car) { return false; }
        }
        self.unobstructed(*body.translation(), end, car.body, source)
    }

    fn unobstructed(&self, start: Vector<f32>, end: Vector<f32>, target: RigidBodyHandle, source: &Source) -> bool {
        let other = match source { Source::Driver(_,h) => Some(*h), _ => None };
        let except = |_: ColliderHandle, c: &Collider| other.is_none() || c.parent() != other;
        let delta = end - start;
        self.physics.query_pipeline.cast_ray(&self.physics.bodies, &self.physics.colliders,
            &Ray::new(Point::from(start),delta), 1., true,
            QueryFilter::default().exclude_sensors().exclude_rigid_body(target).predicate(&except)).is_none()
    }

    fn connect_line(&mut self, id: &str, source: Source) -> Result<(),String> {
        let now = self.physics.simulation_time_s;
        let end = self.endpoint(&source).ok_or("Recovery vehicle unavailable.")?;
        let v = &self.physics.vehicles[id];
        let body = &self.physics.bodies[v.body];
        let origin = *body.translation();
        if body.linvel().norm() > 1.5 || !self.clear_line(v,end,&source) {
            return Err("Stop with a clear path to the recovery vehicle.".into());
        }
        let direction = (end-origin).normalize();
        let eligible = v.tires.depth >= 0.07 || self.physics.vehicle_health.get(id)
            .is_some_and(|h| h.hp < h.max_hp * 0.45);
        let job = self.physics.vehicles.get_mut(id).unwrap().tires.request.as_mut().ok_or("Call for recovery first.")?;
        job.response = None;
        job.line = Some(Line { source, since: now, origin, direction, tension_time:0., clear_time:0., eligible });
        job.fallback = (now + HOOKUP + MAX_PULL).min(job.deadline);
        Ok(())
    }

    pub fn roadside(&mut self, id: &str, command: &str) -> Result<Value, String> {
        if !self.driver_ready(id) { return Err("Use roadside assistance in a road vehicle in free roam.".into()); }
        let now = self.physics.simulation_time_s;
        let car = &self.physics.vehicles[id];
        let speed = self.physics.bodies[car.body].linvel().norm();
        match command {
            "status" => {}
            "rejoin" => return self.rejoin_pavement(id),
            "road" | "air_down" => {
                if speed > 0.6 || car.throttle.abs() > 0.05 { return Err("Stop and lift off the throttle first.".into()); }
                self.physics.vehicles.get_mut(id).unwrap().tires.aired_down = command == "air_down";
            }
            "call" | "hail" => {
                if !self.distress(id) || self.driver_job(id).is_some() {
                    return Err("Stop after a rollover, in a rut, near storm damage or with major damage to call.".into());
                }
                if car.tires.request.as_ref().is_some_and(|r|r.line.is_some()) {
                    return Err("A recovery crew is already attached.".into());
                }
                let patrol = if command == "hail" {
                    Some(self.nearest_patrol(id).ok_or("No available patrol within 42 m. Call a tow instead.")?)
                } else { None };
                let fresh = car.tires.request.is_none();
                if fresh {
                    let response = if patrol.is_none() { self.plan_patrol(id) } else { None };
                    let wait = match response {
                        Some(Response::Patrol{remaining,..}) => remaining.max(DRIVER_WINDOW)+6.,
                        _ => CALL_WAIT,
                    };
                    self.physics.vehicles.get_mut(id).unwrap().tires.request = Some(Request {
                        ticket: uuid::Uuid::new_v4().to_string(), response,
                        deadline: now+wait+DRIVER_WAIT+HOOKUP+MAX_PULL, fallback: now+wait, called: now, next_righting: now, line: None,
                    });
                }
                if let Some(i) = patrol {
                    if let Err(e) = self.connect_line(id, Source::Patrol(i)) {
                        if fresh { self.physics.vehicles.get_mut(id).unwrap().tires.request = None; }
                        return Err(e);
                    }
                }
            }
            "assist" => {
                if speed > 0.6 || car.throttle.abs() > 0.05 { return Err("Stop and release the throttle first.".into()); }
                let (who,_) = self.nearest_request(id).ok_or("Park a 4WD vehicle 8–30 m from an open call.")?;
                self.connect_line(&who.to_owned(),Source::Driver(id.into(),car.body))?;
            }
            "cancel" => {
                if let Some(who) = self.helping(id).map(str::to_owned) {
                    self.release_helper(&who);
                } else { self.physics.vehicles.get_mut(id).unwrap().tires.request = None; }
            }
            _ => return Err("Unknown roadside control.".into()),
        }
        let car = &self.physics.vehicles[id];
        let help = self.helping(id);
        let request = self.physics.vehicles[help.unwrap_or(id)].tires.request.as_ref();
        let distance = self.nearest_request(id).map(|(_,d)|d.round());
        let phase = if help.is_some() { "helping" }
            else if request.is_some_and(|j|j.pulling(now)) { "pulling" }
            else if request.is_some_and(|j|j.line.is_some()) { "attaching" }
            else if request.is_some() { "waiting" } else { "idle" };
        // Keep the legacy 20/35 mode discriminator for older clients. A
        // retained car can have a different fit from the latest garage save.
        let c = &car.config;
        let bump = (c.suspension_max_length - c.suspension_sag).max(0.);
        Ok(json!({"psi":if car.tires.aired_down {20} else {35}, "depth":car.tires.depth,
            "fitted":{
                "compound":c.tire_setup.fitted_compound(c.all_terrain_tires),
                "cold_percent":c.tire_setup.cold_pressure_percent(),
                "bump_mm":(1000. * bump).round() as u32
            },
            "near":self.nearest_patrol(id).is_some(),"dispatch":self.patrol_view(id),"eta":request.map(|j| (j.fallback-now).max(0.).ceil() as u32),
            "hailed":request.and_then(Request::patrol).is_some(), "phase":phase,
            "overturned":self.overturned(id), "righting":self.righting_offer(id, None),
            "can_assist":distance.is_some() && speed <= 0.6 && car.throttle.abs() <= 0.05,
            "rescue_distance":distance, "can_call":self.distress(id) && self.driver_job(id).is_none() && car.tires.request.is_none()}))
    }

    fn release_helper(&mut self,id:&str) {
        let now = self.physics.simulation_time_s;
        if let Some(j) = self.physics.vehicles.get_mut(id).unwrap().tires.request.as_mut() {
            j.line = None;
            j.response = None;
            j.called = now;
            j.fallback = j.deadline.min(now+CALL_WAIT);
        }
    }

    fn service_request(&mut self, id: &str) {
        let now = self.physics.simulation_time_s;
        let v = &self.physics.vehicles[id];
        let h = v.body;
        let b = &self.physics.bodies[h];
        let job = v.tires.request.as_ref().unwrap();
        let age = now - job.called;
        if !self.driver_ready(id) || b.linvel().norm() > 5. ||
            (!job.pulling(now) && (b.linvel().norm() > 2. || !self.distress(id))) {
            self.physics.vehicles.get_mut(id).unwrap().tires.request = None;
            return;
        }
        if now >= job.fallback {
            // Never relocate someone who is already free. An occupied spawn is
            // retried without refilling the tank or changing damage or cargo.
            let stuck = self.distress(id);
            if stuck && self.overturned(id) && self.right_in_place(id).is_ok() { return; }
            if stuck && self.physics.place_vehicle_at_spawn(id).is_err() {
                let retry = self.physics.vehicles.get_mut(id).unwrap().tires.request.as_mut().unwrap();
                retry.line = None;
                retry.response = None;
                retry.fallback = now + 2.;
                retry.called = now;
                return;
            }
            let v = self.physics.vehicles.get_mut(id).unwrap();
            v.tires.request = None;
            if stuck {
                v.tires.depth = 0.;
                v.rotors = Default::default();
            }
            return;
        }
        let Some(line) = &job.line else {
            match &job.response {
                Some(Response::Driver {player,body}) => {
                    if !self.capable(player) || self.physics.vehicles[player].body != *body {
                        self.release_helper(id);
                    }
                }
                Some(Response::Patrol {unit,remaining,..}) => {
                    if *remaining <= 0. && age >= DRIVER_WINDOW && self.game.tick % 15 == 0 {
                        let end = anchor(*unit,&self.physics.soil.fleet[*unit]);
                        if (7.0..=42.).contains(&(end-b.translation()).norm()) {
                            let _ = self.connect_line(id,Source::Patrol(*unit));
                        }
                    }
                }
                None if age >= DRIVER_WINDOW && self.game.tick % 15 == 0 => {
                    if let Some(i) = self.nearest_patrol(id) {
                        let _ = self.connect_line(id, Source::Patrol(i));
                    }
                }
                None => {}
            }
            return;
        };
        let Some(end) = self.endpoint(&line.source) else { self.release_helper(id); return; };
        let delta = end - b.translation();
        let length = delta.norm();
        let travelled = (b.translation() - line.origin).dot(&line.direction);
        let helper = match &line.source { Source::Driver(_,h) => Some(*h), _ => None };
        if length > 45. || delta.y.abs() > 5. ||
            helper.is_some_and(|h| self.physics.bodies[h].linvel().norm() > 3.) ||
            !self.clear_line(v,end,&line.source) {
            self.release_helper(id);
            return;
        }
        if !job.pulling(now) { return; }
        // Never drag an overturned car by its roof. If space is blocked,
        // release the line and leave the existing tow fallback in charge.
        if self.overturned(id) {
            if self.right_in_place(id).is_err() { self.release_helper(id); }
            return;
        }
        // Require real extraction, distance toward the anchor and sustained
        // time out of the rut. Crossing one half-metre cell is insufficient.
        let out = v.tires.depth < 0.03 && travelled >= 2.5;
        if length < 6. && !out { self.release_helper(id); return; }
        if (out && line.clear_time >= 0.6) || length < 6. {
            let reward = out && line.clear_time >= 0.6 && line.eligible && line.tension_time >= 0.5;
            let finished = self.physics.vehicles.get_mut(id).unwrap().tires.request.take().unwrap();
            if reward && self.physics.soil.completed_rescues.len() < MAX_REWARDS {
                if let Some(Line {source:Source::Driver(helper,_),..}) = finished.line {
                    self.physics.soil.completed_rescues.push((helper,id.to_owned()));
                }
            }
            return;
        }
        // Tension only. A bounded motor reels in at walking speed, unloaded
        // when already closing faster. A player's tow rig takes the reaction.
        let dir = delta / length;
        let anchor_speed = helper.map_or(0., |other| self.physics.bodies[other].linvel().dot(&dir));
        let closing = b.linvel().dot(&dir) - anchor_speed;
        let force = (b.mass() * (2.25 - closing).clamp(0., 3.) * 4.).min(24000.);
        let impulse = dir * (force * SIMULATION_DT);
        self.physics.bodies[h].apply_impulse(impulse,true);
        if let Some(other) = helper { self.physics.bodies[other].apply_impulse(-impulse,true); }
        let v = self.physics.vehicles.get_mut(id).unwrap();
        let l = v.tires.request.as_mut().unwrap().line.as_mut().unwrap();
        if v.throttle.abs() > 0.15 { l.eligible = false; }
        if force > 500. { l.tension_time += SIMULATION_DT; }
        l.clear_time = if out { l.clear_time + SIMULATION_DT } else { 0. };
    }

    fn advance_patrols(&mut self) {
        let now = self.physics.simulation_time_s;
        for i in 0..COUNT {
            let unit = &self.physics.soil.fleet[i];
            let here = anchor(i,unit);
            let job = self.physics.vehicles.values().find_map(|v| {
                let r = v.tires.request.as_ref()?;
                if r.patrol() == Some(i) { r.line.as_ref().map(|l|l.since) } else { None }
            });
            let accident = self.physics.vehicles.iter().any(|(id,v)| {
                let b = &self.physics.bodies[v.body];
                (b.translation()-here).norm_squared() < 22.*22. &&
                    (self.physics.is_defeated(id) || (b.rotation()*Vector::y()).y < 0.2)
            });
            // Hold at the approach, before the tornado cleanup barriers.
            let storm = self.physics.works.site.as_ref()
                .is_some_and(|site| (here-Vector::from(site.center)).norm_squared() < 30.*30.);
            // A rejected unit still follows its regular lane. Hold that
            // patrol too, without spending any of its dispatch travel time.
            let blocked = self.caller_blocks_patrol(unit.cursor(i), None, f64::from(SIMULATION_DT));
            let response = self.physics.vehicles.values_mut().find_map(|v| {
                match v.tires.request.as_mut()?.response.as_mut()? {
                    Response::Patrol {unit,turn,remaining} if *unit == i => Some((*turn,remaining)),
                    _ => None,
                }
            });
            let unit = &mut self.physics.soil.fleet[i];
            if let Some(start) = job { unit.stopped = Some(start); }
            else if blocked || accident || storm || response.as_ref().is_some_and(|(_,r)| **r <= 0.) {
                unit.stopped.get_or_insert(now);
            } else {
                unit.stopped = None;
                let mut dt = f64::from(SIMULATION_DT);
                let turn = response.map(|(turn,remaining)| {
                    dt = dt.min(*remaining);
                    *remaining -= dt;
                    turn
                });
                unit.cursor = Some(unit.cursor(i).advance(dt,turn));
            }
        }
    }

    pub fn service_roadside(&mut self) {
        if self.mixed_live.is_some() && self.game.tick % 6 == 0 {
            self.remember_pavement();
        }
        let requests: Vec<_> = self.physics.vehicles.iter()
            .filter(|(_,v)|v.tires.request.is_some()).map(|(id,_)|id.clone()).collect();
        for id in &requests { self.service_request(id); }
        let harbor = self.patrols_enabled();
        if harbor { self.advance_patrols(); }
        if self.game.tick % 30 != 0 { return; }
        // A viewer outside patrol coverage needs a final empty snapshot when
        // the last winch line goes away, even on clean pavement.
        let previous = std::mem::take(&mut self.physics.soil.cable_viewers);
        if !harbor && requests.is_empty() && self.physics.soil.is_empty() && previous.is_empty() {
            return;
        }
        let now = self.physics.simulation_time_s;
        let mut patrols = Vec::new();
        if harbor {
            for (i,unit) in self.physics.soil.fleet.iter().enumerate() {
                let cursor = unit.cursor(i);
                let pos = cursor.pose();
                let stop = unit.stopped.is_some();
                let response = requests.iter().find_map(|id|{
                    match self.physics.vehicles[id].tires.request.as_ref()?.response.as_ref()? {
                        Response::Patrol {unit,turn,remaining} if *unit == i => Some((*turn,*remaining)),
                        _ => None,
                    }
                });
                let seconds = response.map_or(0.5,|(_,r)| r.min(0.5));
                let turn = response.map(|(turn,_)| turn);
                let next = if stop || self.caller_blocks_patrol(cursor, turn, seconds) {
                    pos
                } else {
                    cursor.advance(seconds, turn).pose()
                };
                patrols.push(Patrol {id:i,pose:pos,next,
                    stopped:stop,since:unit.stopped,target:None,pulling:false});
            }
        }
        let mut cables = Vec::new();
        for id in &requests {
            let v = &self.physics.vehicles[id];
            let Some(job) = &v.tires.request else { continue };
            let Some(line) = &job.line else { continue };
            let Some(from) = self.endpoint(&line.source) else { continue };
            let body = &self.physics.bodies[v.body];
            let to = hitch(body,v,from);
            match &line.source {
                Source::Patrol(i) => {
                    patrols[*i].target = Some(to.into());
                    patrols[*i].pulling = job.pulling(now);
                }
                Source::Driver(owner,h) => {
                    let from = hitch(&self.physics.bodies[*h],&self.physics.vehicles[owner],*body.translation());
                    cables.push(Cable{from:from.into(),to:to.into(),pulling:job.pulling(now)});
                }
            }
        }
        for (id,tx) in &self.game.clients {
            let Some(v) = self.physics.vehicles.get(id) else { continue };
            let p = self.physics.bodies[v.body].translation();
            let tracks = self.physics.soil.nearby(p.x,p.y,p.z,now);
            let local: Vec<_> = patrols.iter().filter(|u|
                (p.x-u.pose[0]).powi(2)+p.y.powi(2)+(p.z-u.pose[1]).powi(2) < 180.*180.).collect();
            let lines: Vec<_> = cables.iter().filter(|c| (p-Vector::from(c.to)).norm_squared() < 100.*100.).take(8).collect();
            if !lines.is_empty() {
                self.physics.soil.cable_viewers.insert(id.clone());
            }
            if !local.is_empty() || !tracks.is_empty() || !lines.is_empty() || previous.contains(id) {
                tx.send_optional(json!({"type":"soft_ground","world_id":self.game.room_id,"tracks":tracks,
                    "patrols":local,"cables":lines,"time":now}).to_string());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    mod dispatch_tests;
    mod rejoin;
    mod righting;
    mod cable_visibility;

    fn course() -> (WorldRuntime,RigidBodyHandle,RigidBodyHandle) {
        let mut room = WorldRuntime::new(1,"harbor_loop").unwrap();
        for (id,kind) in [("target","brz"),("helper","sierra")] {
            let (tx,_) = crate::outbox::channel();
            let (frame,_) = tokio::sync::watch::channel(None);
            let (_,inputs) = tokio::sync::watch::channel(None);
            room.join(id,tx,frame,inputs,None,10);
            room.game.set_vehicle_id(id,kind);
        }
        let w = &mut room.physics;
        let car = w.spawn_vehicle_for_player("target".into(),[0.;3],"brz","red").unwrap();
        let rig = w.spawn_vehicle_for_player("helper".into(),[0.;3],"sierra","blue").unwrap();
        for (h,z) in [(car,-248.),(rig,-268.)] {
            w.bodies[h].set_position(Isometry::translation(-322.,1.,z),true);
        }
        w.vehicles.get_mut("target").unwrap().tires.depth = 0.8;
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.query_pipeline.update(&w.colliders);
        (room,car,rig)
    }

    #[test]
    fn regional_work_fleet_roadside_reads_the_fitted_body_through_air_down() {
        let (mut room, _, _) = course();
        let stock = room.roadside("target", "status").unwrap();
        assert_eq!(stock["fitted"], json!({"compound":"road","cold_percent":100,"bump_mm":55}));
        assert_eq!(room.roadside("helper", "status").unwrap()["fitted"]["compound"], "all-terrain");
        let setup = json!({"height":2,"compression":1,"rebound":1,"front":-1,"rear":-1,
            "tire_setup":{"compound":"mud","pressure":-1}});
        let car = room.physics.vehicles.get_mut("target").unwrap();
        car.config = crate::vehicle_tuning::regional_ride(car.config, Some(&setup)).unwrap();
        for (action, psi) in [("status",35), ("air_down",20), ("road",35)] {
            let reply = room.roadside("target",action).unwrap();
            assert_eq!(reply["psi"],psi);
            assert_eq!(reply["fitted"],json!({"compound":"mud","cold_percent":90,"bump_mm":75}));
        }
    }

    // Diagnostics only. Use the same chassis offset as the vehicle snapshot.
    fn trace_sierra_hitch(room: &WorldRuntime, local: Point<f32>) {
        if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
            let config = &room.physics.vehicles["helper"].config;
            println!("SIERRA_HITCH {}", json!({
                "chassis_offset": config.chassis_com_offset,
                "endpoint": [local.x, local.y, local.z],
            }));
        }
    }

    #[test]
    fn last_sierra_cable_clears_without_nearby_patrols_or_tracks() {
        let (mut room, _, rig) = course();
        room.physics.land_tornado = false;
        let w = &mut room.physics;
        w.bodies[rig].set_rotation(Rotation::from_axis_angle(&Vector::y_axis(), std::f32::consts::PI), true);
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.query_pipeline.update(&w.colliders);
        let mut viewers = ["target", "helper"].map(|id| {
            let (tx, rx) = crate::outbox::channel();
            room.game.clients.insert(id.into(), tx);
            rx
        });
        room.roadside("target", "call").unwrap();
        room.roadside("helper", "assist").unwrap();
        room.service_roadside();
        for rx in &mut viewers {
            let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
            assert_eq!(packet["cables"].as_array().unwrap().len(), 1);
            let xyz: [f32; 3] = serde_json::from_value(packet["cables"][0]["from"].clone()).unwrap();
            let local = room.physics.bodies[rig].position().inverse() * Point::from(xyz);
            let rear = -room.physics.vehicles["helper"].config.chassis_half_extents[2];
            assert!((local.z - rear).abs() < 0.001);
            trace_sierra_hitch(&room, local);
        }
        room.roadside("target", "cancel").unwrap();
        for tick in [30, 60] {
            room.game.tick = tick;
            room.physics.simulation_time_s = tick as f64 / crate::physics::SIMULATION_HZ;
            room.service_roadside();
            for rx in &mut viewers {
                if tick == 30 {
                    let clear = rx.try_recv().expect("last cable needs one empty update");
                    let packet: Value = serde_json::from_str(&clear).unwrap();
                    assert_eq!(packet["cables"], json!([]));
                    assert_eq!(packet["patrols"], json!([]));
                    assert_eq!(packet["tracks"], json!([]));
                } else {
                    assert!(rx.try_recv().is_err(), "idle room must stop broadcasting");
                }
            }
        }
    }

    #[test]
    fn recovery_packets_track_both_hitches_and_clear_after_cancel() {
        for patrol in [true, false] {
            let (mut room, car, rig) = course();
            let (tx, mut rx) = crate::outbox::channel();
            room.game.clients.insert("target".into(), tx);
            if patrol {
                room.roadside("target", "hail").unwrap();
            } else {
                room.roadside("target", "call").unwrap();
                room.roadside("helper", "assist").unwrap();
            }
            let mut frames = Vec::new();
            for (tick, time) in [(0, 0.), (210, 3.5), (270, 4.5), (300, 5.)] {
                room.game.tick = tick;
                room.physics.simulation_time_s = time;
                let released = tick == 300;
                if released {
                    let owner = if patrol { "target" } else { "helper" };
                    room.roadside(owner, "cancel").unwrap();
                }
                let before = *room.physics.bodies[car].linvel();
                room.service_roadside();
                let packet: Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
                assert_eq!(packet["type"], "soft_ground");
                assert_eq!(packet["time"], time);
                let pulling = tick == 270;
                if pulling {
                    assert!(room.physics.bodies[car].linvel().z < before.z);
                } else {
                    assert_eq!(*room.physics.bodies[car].linvel(), before);
                }
                let lines = packet["cables"].as_array().unwrap();
                let unit = packet["patrols"].as_array().unwrap().iter()
                    .find(|p| p["id"] == 0).unwrap();
                assert_eq!(unit["pulling"], patrol && pulling);
                assert_eq!(unit["stopped"], patrol && !released);
                assert_eq!(unit["target"].is_null(), !patrol || released);
                assert_eq!(lines.len(), usize::from(!patrol && !released));
                // Validate the transmitted attachment in chassis space independently
                // of the server's hitch calculation. The fixture faces +Z.
                let check_hitch = |id: &str, handle: RigidBodyHandle, point: &Value| {
                    let xyz: [f32; 3] = serde_json::from_value(point.clone()).unwrap();
                    let local = room.physics.bodies[handle].position().inverse() * Point::from(xyz);
                    let [width, _, length] = room.physics.vehicles[id].config.chassis_half_extents;
                    assert!((local.y + 0.12).abs() < 0.001);
                    assert!(((local.x.abs()/width).max(local.z.abs()/length) - 1.).abs() < 0.001);
                    assert!(if id == "target" { local.z < 0. } else { local.z > 0. });
                    if id == "helper" { trace_sierra_hitch(&room, local); }
                };
                if !released {
                    if patrol {
                        check_hitch("target", car, &unit["target"]);
                    } else {
                        assert_eq!(lines[0]["pulling"], pulling);
                        check_hitch("target", car, &lines[0]["to"]);
                        check_hitch("helper", rig, &lines[0]["from"]);
                    }
                }
                frames.push(packet);
            }
            if std::env::var_os("AVENSKY_TOW_TRACE").is_some() {
                println!("TOW_TRACE {}", json!({"patrol": patrol, "frames": frames}));
            }
        }
    }

    #[test]
    fn patrol_hail_stops_one_truck_and_reels_instead_of_resetting() {
        let (mut room,h,_) = course();
        assert_eq!(room.roadside("target","hail").unwrap()["phase"],"attaching");
        room.service_roadside();
        assert!(room.physics.soil.fleet[0].cursor.is_none());
        assert!(room.physics.soil.fleet[1].cursor.is_some());
        assert!(room.roadside("helper","assist").is_err());
        let start = *room.physics.bodies[h].translation();
        room.physics.simulation_time_s = 4.1;
        room.service_roadside();
        assert_eq!(room.roadside("target","status").unwrap()["phase"],"pulling");
        assert_eq!(*room.physics.bodies[h].translation(),start);
        assert!(room.physics.bodies[h].linvel().z < 0.);
        room.roadside("target","cancel").unwrap();
        room.service_roadside();
        assert!(room.physics.soil.fleet[0].cursor.is_some());
        assert!(room.physics.soil.completed_rescues.is_empty());
    }

    #[test]
    fn player_pull_needs_consent_and_reacts_on_both_bodies() {
        let (mut room,h,rig) = course();
        assert!(room.roadside("helper","assist").is_err());
        room.roadside("target","call").unwrap();
        assert_eq!(room.roadside("helper","assist").unwrap()["phase"],"helping");
        assert!(room.roadside("helper","assist").is_err());
        room.physics.simulation_time_s = 4.1;
        room.service_roadside();
        let a = &room.physics.bodies[h];
        let b = &room.physics.bodies[rig];
        assert!(a.linvel().z < 0. && b.linvel().z > 0.);
        assert!((a.linvel()*a.mass() + b.linvel()*b.mass()).norm() < 0.1);
        room.roadside("helper","cancel").unwrap();
        assert_eq!(room.roadside("target","status").unwrap()["phase"],"waiting");
        room.roadside("target","cancel").unwrap();
        assert!(room.physics.soil.completed_rescues.is_empty());
    }

    #[test]
    fn actual_winch_pull_clears_the_rut_and_queues_one_reward() {
        let (mut room,h,_) = course();
        let start = *room.physics.bodies[h].translation();
        let w = &mut room.physics;
        for x in -4..=4 {
            for z in -6..=6 {
                w.soil.cut([start.x+x as f32*0.5,0.,start.z+z as f32*0.5],
                    crate::loose_surface::Surface::Sand,0.,0.93);
            }
        }
        w.vehicles.get_mut("helper").unwrap().brake = 1.;
        room.roadside("target","call").unwrap();
        room.roadside("helper","assist").unwrap();
        room.physics.simulation_time_s = 4.1;
        for _ in 0..600 {
            room.service_roadside();
            room.physics.step(SIMULATION_DT);
            if !room.physics.soil.completed_rescues.is_empty() { break; }
        }
        let distance = start.z - room.physics.bodies[h].translation().z;
        println!("Winch extracted BRZ {distance:.2} m after {:.2} s",room.physics.simulation_time_s);
        assert!(distance >= 2.5 && distance < 16.);
        assert!(room.physics.vehicles["target"].tires.request.is_none());
        room.service_roadside();
        assert_eq!(room.physics.soil.completed_rescues, vec![("helper".to_owned(),"target".to_owned())]);
    }

    #[test]
    fn blocked_or_disconnected_helper_cannot_claim_extraction() {
        let (mut room,_,_) = course();
        room.roadside("target","call").unwrap();
        room.roadside("helper","assist").unwrap();
        room.physics.despawn_vehicle_for_player("helper");
        room.service_roadside();
        assert_eq!(room.roadside("target","status").unwrap()["phase"],"waiting");
        room.physics.colliders.insert(ColliderBuilder::cuboid(24.,3.,0.25)
            .translation(vector![-322.,1.,-257.]).build());
        room.physics.query_pipeline.update(&room.physics.colliders);
        assert!(room.roadside("target","hail").is_err());
        assert!(room.physics.soil.completed_rescues.is_empty());
    }
}
