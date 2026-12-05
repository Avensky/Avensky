//! Bounded room-local deformation. A tire reads last contact depth before
//! suspension support, then writes travel and excess drive after the tire solve.
use crate::loose_surface::Surface;
use std::collections::{BTreeMap, VecDeque};

type Key = (i32, i32, i32, u8);
const LIMIT: usize = 4096;
const LIFE: f64 = 240.;

#[derive(Default)]
pub struct Soil {
    cells: BTreeMap<Key, Rut>,
    order: VecDeque<Key>,
    pub patrol_time: f64,
}

struct Rut {
    point: [f32; 3],
    depth: f32,
    last: f64,
}

#[derive(Default)]
pub struct Tires {
    pub aired_down: bool,
    pub depth: f32,
    pub sink: [f32; 4],
    pub tow_at: Option<f64>,
    pub hailed: bool,
}

pub fn soft(s: Surface) -> bool { matches!(s, Surface::Mud | Surface::Sand) }

fn key(p: [f32; 3], s: Surface) -> Key {
    ((p[0]*2.).floor() as i32, (p[2]*2.).floor() as i32, p[1].round() as i32, s as u8)
}

impl Rut {
    fn remaining(&self, now: f64) -> f32 {
        (self.depth - ((now - self.last).max(0.) / LIFE) as f32).max(0.)
    }
}

impl Soil {
    pub fn read(&self, p: [f32; 3], s: Surface, now: f64) -> f32 {
        self.cells.get(&key(p,s)).map_or(0., |cell| cell.remaining(now))
    }

    pub fn cut(&mut self, p: [f32; 3], s: Surface, now: f64, amount: f32) {
        if amount <= 0. || !soft(s) { return; }
        let k = key(p,s);
        if !self.cells.contains_key(&k) {
            if self.order.len() >= LIMIT {
                if let Some(old) = self.order.pop_front() { self.cells.remove(&old); }
            }
            self.order.push_back(k);
        }
        let cell = self.cells.entry(k).or_insert(Rut { point: p, last: now, depth: 0. });
        cell.depth = (cell.remaining(now) + amount).min(1.);
        cell.last = now;
        cell.point = p;
    }

    pub fn nearby(&self, x: f32, y: f32, z: f32, now: f64) -> Vec<[f32; 5]> {
        let mut result = Vec::new();
        let ix = (x*2.) as i32;
        for (k, r) in self.cells.range((ix-60,i32::MIN,i32::MIN,0)..=(ix+60,i32::MAX,i32::MAX,255)) {
            let [a,b,c] = r.point;
            if (x-a).powi(2)+(y-b).powi(2)+(z-c).powi(2) > 900. { continue; }
            let d = r.remaining(now);
            if d > 0.008 { result.push([a,b,c,d,k.3 as f32]); }
        }
        if result.len() > 96 {
            result.select_nth_unstable_by_key(96, |p| (((x-p[0]).powi(2)+(z-p[2]).powi(2))*100.) as i32);
            result.truncate(96);
        }
        result
    }
}

// Normalized depth. A larger footprint helps on churned ground but cannot
// drive through a completely excavated hole. No effect on firm grip.
pub fn resistance(depth: f32, trail: bool, aired: bool) -> f32 {
    let float = (if trail { 0.12 } else { 0. }) + (if aired { 0.36 } else { 0. });
    depth * (1. - float * (1. - ((depth - 0.72)/0.28).clamp(0.,1.)))
}

pub fn digging(s: Surface, speed: f32, throttle: f32, excess: f32, load: f32, aired: bool, trail: bool) -> f32 {
    if !soft(s) || load < 100. { return 0.; }
    let churn = (1. - speed.abs()/4.).max(0.) * throttle.abs().powi(2) * excess.clamp(0.,1.);
    let rolling = speed.abs().min(12.) * 0.045;
    let footprint = (if aired { 0.55 } else { 1. }) * (if trail { 0.78 } else { 1. });
    let soil = if matches!(s, Surface::Mud) { 1. } else { 0.82 };
    footprint * soil * (load/5000.).clamp(0.35,1.7) * (rolling + 0.48*churn)
}

// Harbor South Avenue runs parallel to the two loose strips. The patrol
// follows a stadium loop with 5 m turns, staying inside the paved width.
pub fn patrol(time: f64) -> [f32; 3] {
    use std::f32::consts::PI;
    let arc = PI*5.;
    let d = (time*7.).rem_euclid((360.+2.*arc) as f64) as f32;
    if d < 180. { return [-334.+d,-265.,PI/2.]; }
    if d < 180.+arc {
        let t = (d-180.)/5.;
        return [-154.+5.*t.sin(),-270.+5.*t.cos(),PI/2.+t];
    }
    if d < 360.+arc { return [-154.-(d-180.-arc),-275.,-PI/2.]; }
    let t = (d-360.-arc)/5.;
    [-334.-5.*t.sin(),-270.-5.*t.cos(),-PI/2.+t]
}

use crate::world_sessions::WorldRuntime;
use serde_json::{Value, json};

impl WorldRuntime {
    fn patrol_distance(&self, p: &rapier3d::prelude::Vector<f32>) -> f32 {
        if self.physics.active_map_id() != Some("harbor_loop") { return f32::INFINITY; }
        let [x,z,_] = patrol(self.physics.soil.patrol_time);
        ((p.x-x).powi(2)+(p.z-z).powi(2)+p.y.powi(2)).sqrt()
    }

    pub fn roadside(&mut self, id: &str, command: &str) -> Result<Value, String> {
        if self.round.is_some() || self.physics.is_defeated(id) || self.hub_walking(id) {
            return Err("Use roadside assistance while driving in free roam.".into());
        }
        let car = self.physics.vehicles.get(id).ok_or("Enter a vehicle first.")?;
        if car.config.wheels != 4 || car.config.tracked { return Err("Road vehicles only.".into()); }
        let body = &self.physics.bodies[car.body];
        let near = self.patrol_distance(body.translation()) <= 42.;
        let speed = body.linvel().norm();
        let now = self.physics.simulation_time_s;
        let car = self.physics.vehicles.get_mut(id).unwrap();
        let tires = &mut car.tires;
        match command {
            "status" => {}
            "road" | "air_down" => {
                if speed > 0.6 || car.throttle.abs() > 0.05 { return Err("Stop and lift off the throttle first.".into()); }
                tires.aired_down = command == "air_down";
            }
            "call" | "hail" => {
                if tires.depth < 0.07 || speed > 1.5 { return Err("Stop in a sand or mud rut to request recovery.".into()); }
                if command == "hail" && !near { return Err("No patrol within 42 m. Call for a tow instead.".into()); }
                if tires.tow_at.is_none() || (command == "hail" && !tires.hailed) {
                    tires.hailed = command == "hail";
                    let due = now + if tires.hailed { 4. } else { 15. };
                    tires.tow_at = Some(tires.tow_at.unwrap_or(due).min(due));
                }
            }
            "cancel" => { tires.tow_at = None; tires.hailed = false; }
            _ => return Err("Unknown roadside control.".into()),
        }
        Ok(json!({"psi":if tires.aired_down {20} else {35}, "depth":tires.depth,
            "near":near,"eta":tires.tow_at.map(|t| (t-now).max(0.).ceil() as u32), "hailed":tires.hailed}))
    }

    pub fn service_roadside(&mut self) {
        let now = self.physics.simulation_time_s;
        let harbor = self.physics.active_map_id() == Some("harbor_loop");
        let mut busy = false;
        let mut due = Vec::new();
        for (id, car) in &self.physics.vehicles {
            let body = &self.physics.bodies[car.body];
            let near = harbor && self.patrol_distance(body.translation()) <= 42.;
            if near && (car.tires.hailed || self.physics.is_defeated(id)) { busy = true; }
            if let Some(end) = car.tires.tow_at {
                let cancel = self.round.is_some() || self.physics.is_defeated(id) || self.hub_walking(id)
                    || body.linvel().norm() > 2. || car.tires.depth < 0.03;
                if cancel || end <= now { due.push((id.clone(), cancel)); }
            }
        }
        if !busy { self.physics.soil.patrol_time += crate::physics::SIMULATION_DT as f64; }
        for (id, cancel) in due {
            // Use collision-checked placement without granting repairs or fuel.
            let blocked = !cancel && self.physics.place_vehicle_at_spawn(&id).is_err();
            let car = self.physics.vehicles.get_mut(&id).unwrap();
            if blocked {
                car.tires.tow_at = Some(now + 2.);
            } else {
                car.tires.tow_at = None;
                car.tires.hailed = false;
                car.tires.depth = 0.;
                car.rotors = Default::default();
            }
        }
        if self.game.tick % 30 != 0 || (!harbor && self.physics.soil.cells.is_empty()) { return; }
        for (id, tx) in &self.game.clients {
            let Some(car) = self.physics.vehicles.get(id) else { continue };
            let p = self.physics.bodies[car.body].translation();
            let close = harbor && self.patrol_distance(p) < 180.;
            let tracks = self.physics.soil.nearby(p.x,p.y,p.z,now);
            if close || !tracks.is_empty() {
                tx.send_optional(json!({"type":"soft_ground","world_id":self.game.room_id,
                    "tracks":tracks,"patrol":close.then_some(self.physics.soil.patrol_time),
                    "stopped":busy,"hailed":car.tires.hailed,"time":now}).to_string());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wheelspin_digs_under_load_and_pressure_helps_until_buried() {
        for s in [Surface::Sand, Surface::Mud] {
            let rate = |gas, slip, low| digging(s, 0., gas, slip, 6000., low, true);
            assert_eq!(rate(1., 0., false), 0.);
            assert_eq!(rate(0., 1., false), 0.);
            assert!(rate(1., 1., false) > 3.9 * rate(0.5, 1., false));
            assert!(rate(1., 1., true) < 0.6 * rate(1., 1., false));
            assert!(resistance(0.6, true, true) < resistance(0.6, true, false));
            assert!((resistance(1., true, true) - 1.).abs() < 0.001);
        }
        assert_eq!(digging(Surface::Firm, 5., 1., 1., 5000., false, false), 0.);
    }

    #[test]
    fn ruts_are_shared_spatially_bounded_and_fade() {
        let mut soil = Soil::default();
        let p = [-0.1,0.,0.1];
        soil.cut(p, Surface::Mud, 5., 0.5);
        soil.cut(p, Surface::Mud, 5., 0.4);
        assert!(soil.read(p, Surface::Mud, 6.) > 0.89);
        assert_eq!(soil.read(p, Surface::Sand, 6.), 0.);
        assert_eq!(soil.read([-0.1,4.,0.1], Surface::Mud, 6.), 0.);
        assert_eq!(soil.read(p, Surface::Mud, 250.), 0.);
        for i in 0..5000 { soil.cut([i as f32,0.,0.], Surface::Sand, 10., 0.1); }
        assert_eq!(soil.cells.len(), LIMIT);
        assert!(soil.nearby(0.,0.,0.,10.).is_empty());
    }

    #[test]
    fn hail_requires_a_passing_truck_and_a_stopped_vehicle() {
        let mut room = WorldRuntime::new(1, "harbor_loop").unwrap();
        let w = &mut room.physics;
        let h = w.spawn_vehicle_for_player("a".into(), [0.;3], "sierra", "red").unwrap();
        let spawn = *w.bodies[h].translation();
        let [x,z,_] = patrol(0.);
        w.bodies[h].set_translation(rapier3d::prelude::Vector::new(x,1.,z+16.),true);
        assert!(room.roadside("a","hail").is_err());
        room.physics.vehicles.get_mut("a").unwrap().tires.depth = 0.8;
        assert_eq!(room.roadside("a","call").unwrap()["eta"], 15);
        assert_eq!(room.roadside("a","hail").unwrap()["eta"], 4);
        room.service_roadside();
        assert_eq!(room.physics.soil.patrol_time, 0.);
        room.physics.simulation_time_s = 4.1;
        room.service_roadside();
        assert!((room.physics.bodies[h].translation().xz() - spawn.xz()).norm() < 0.1);
        assert!(room.physics.vehicles["a"].tires.tow_at.is_none());
        room.physics.vehicles.get_mut("a").unwrap().tires.depth = 0.7;
        assert!(room.roadside("a","hail").is_err());
    }
}
