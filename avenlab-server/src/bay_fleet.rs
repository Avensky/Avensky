//! Kinematic vessels on the regional bay. The ordinary authored bodies retain
//! every hull and deck collider. Only their rigid transform changes each step.
use rapier3d::prelude::*;
use serde::Deserialize;
use std::{collections::HashMap, sync::LazyLock};

#[derive(Deserialize)]
struct Course {
    center: [f64; 2],
    radii: [f64; 2],
    bearing: f64,
    period: f64,
}
#[derive(Deserialize)]
struct Voyage {
    id: String,
    piece: String,
    course: String,
    phase: f64,
}
#[derive(Deserialize)]
struct Chart {
    courses: HashMap<String, Course>,
    fleet: Vec<Voyage>,
}
static CHART: LazyLock<Chart> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/south-bay-fleet.json")).expect("valid South Bay vessel chart")
});

impl Voyage {
    fn sample(&self, seconds: f64) -> (f32, f32, f32) {
        let c = &CHART.courses[&self.course];
        let (st, ct) = (std::f64::consts::TAU * (seconds.rem_euclid(c.period) / c.period + self.phase)).sin_cos();
        let (s, a) = c.bearing.to_radians().sin_cos();
        let [u,v] = [c.radii[0]*ct, c.radii[1]*st];
        let [du,dv] = [-c.radii[0]*st, c.radii[1]*ct];
        ((c.center[0]+u*a+v*s) as f32, (c.center[1]-u*s+v*a) as f32,
         (du*a + dv*s).atan2(dv*a - du*s) as f32)
    }
}

pub(super) struct MovingHull {
    handle: RigidBodyHandle,
    voyage: &'static Voyage,
    berth: Isometry<Real>,
    start: (f32,f32,f32),
}
impl MovingHull {
    pub(super) fn bind(body: &mut RigidBody, handle: RigidBodyHandle, id: &str, piece: &str, seconds: f64) -> Option<Self> {
        let voyage = CHART.fleet.iter().find(|v| v.id == id && v.piece == piece)?;
        let hull = Self {handle, voyage, berth:*body.position(), start:voyage.sample(0.)};
        body.set_body_type(RigidBodyType::KinematicPositionBased, true);
        body.set_position(hull.pose(seconds), true);
        Some(hull)
    }
    fn pose(&self, seconds: f64) -> Isometry<Real> {
        let (x,z,yaw) = self.voyage.sample(seconds);
        let (x0,z0,yaw0) = self.start;
        let mut pose = self.berth;
        pose.translation.vector.x += x-x0;
        pose.translation.vector.z += z-z0;
        pose.rotation *= Isometry::<Real>::rotation(vector![0.,yaw-yaw0,0.]).rotation;
        pose
    }
    pub(super) fn advance(&self, bodies: &mut RigidBodySet, seconds: f64) -> bool {
        if let Some(body) = bodies.get_mut(self.handle) {
            body.set_next_kinematic_position(self.pose(seconds));
            return true;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn map_load_and_late_join_sample_the_same_hull_pose() {
        let mut bodies = RigidBodySet::new();
        let handle = bodies.insert(RigidBodyBuilder::fixed().translation(vector![218.09939,-1.326,939.85257]).build());
        let hull = MovingHull::bind(&mut bodies[handle], handle, "south-bay-fleet-fishing", "stage-fishing-boat-fbx", 22.5)
            .expect("installed fishing hull");
        assert!(bodies[handle].is_kinematic());
        let (x,z,_) = hull.voyage.sample(22.5);
        let pos = bodies[handle].translation();
        assert!((pos.x-x).abs()<0.001 && (pos.z-z).abs()<0.001);
        assert!((pos.y+1.326).abs()<0.0001);
        assert!(hull.advance(&mut bodies,45.));
        let (x,z,_) = hull.voyage.sample(45.);
        let next = bodies[handle].next_position().translation.vector;
        assert!((next.x-x).abs()<0.001 && (next.z-z).abs()<0.001);
    }

    #[test]
    fn shipping_lanes_close_without_overlapping_hulls() {
        let ships: Vec<_> = CHART.fleet.iter().filter(|v|v.course=="shipping").collect();
        assert_eq!(ships.len(),3);
        for n in 0..1000 {
            let t = n as f64 * CHART.courses["shipping"].period / 1000.;
            for (i,a) in ships.iter().enumerate() {
                let (x,z,_) = a.sample(t);
                for b in ships.iter().skip(i+1) {
                    let (u,v,_) = b.sample(t);
                    assert!((x-u).hypot(z-v) > 47.);
                }
            }
        }
        for ship in &CHART.fleet {
            let period = CHART.courses[&ship.course].period;
            assert_eq!(ship.sample(0.),ship.sample(period));
        }
    }
}
