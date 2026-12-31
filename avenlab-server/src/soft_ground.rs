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
    pub fleet: [crate::rescue::Unit; crate::rescue_routes::COUNT],
    pub completed_rescues: Vec<(String, String)>,
    // Drivers offered a player winch line on the last roadside update.
    pub(crate) cable_viewers: std::collections::HashSet<String>,
}

struct Rut {
    point: [f32; 3],
    depth: f32,
    last: f64,
}

#[derive(Default)]
pub struct Tires {
    // Server-selected copy on this body. Reconnects keep it, chassis swaps clear it.
    pub(crate) garage_copy: Option<u32>,
    pub aired_down: bool,
    pub depth: f32,
    pub sink: [f32; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    pub request: Option<crate::rescue::Request>,
    // Last proven pavement on this body. Never serialized or supplied by a client.
    pub(crate) road_return: Option<(rapier3d::prelude::Isometry<f32>, f64)>,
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
    pub fn is_empty(&self) -> bool { self.cells.is_empty() }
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

}
