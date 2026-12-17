//! Directed lanes for the installed Harbor Loop. Connected ground-level roads
//! stop before the raised bridge. Dispatch may turn into either overlook access
//! road. Every branch rejoins the patrol circuit, even if a caller cancels.
use std::f32::consts::{FRAC_PI_2 as EAST, PI};

const WEST: f32 = -EAST;
const NORTH: f32 = 0.; // positive Z
const SOUTH: f32 = PI;

struct Lane {
    x: f32, z: f32, yaw: f32,
    radius: f32, // signed. Zero means straight.
    length: f64,
}

const fn lane(x:f32, z:f32, yaw:f32, length:f64) -> Lane {
    Lane { x,z,yaw,radius:0.,length }
}

const fn bend(x:f32, z:f32, yaw:f32, radius:f32, angle:f32) -> Lane {
    Lane { x,z,yaw,radius,length:(radius.abs()*angle) as f64 }
}

// The two eastbound turnarounds use the full road width before the bridge.
// Both 50 m headland bends have a 5 m lane offset.
const LANES: [Lane; 26] = [
    lane(-490.,-265., EAST, 614.),
    bend(124.,-265., EAST, 5., PI),
    lane(124.,-275., WEST, 614.),
    bend(-490.,-275., WEST, 55., EAST),
    lane(-545.,-220., NORTH, 5.),
    lane(-545.,-215., NORTH, 26.),
    lane(-545.,-189., NORTH, 378.),
    lane(-545.,189., NORTH, 26.),
    lane(-545.,215., NORTH, 5.),
    bend(-545.,220., NORTH, 55., EAST),
    lane(-490.,275., EAST, 614.),
    bend(124.,275., EAST, 5., PI),
    lane(124.,265., WEST, 614.),
    bend(-490.,265., WEST, -45., EAST),
    lane(-535.,220., SOUTH, 440.),
    bend(-535.,-220., SOUTH, -45., EAST),
    // Exit through the south junction. Turn around before the steep ramp.
    bend(-545.,-215., NORTH, -8., EAST),
    lane(-553.,-207., WEST, 42.),
    bend(-595.,-207., WEST, 5., PI),
    lane(-595.,-197., EAST, 42.),
    bend(-553.,-197., EAST, -8., EAST),
    // North junction.
    bend(-545.,189., NORTH, -8., EAST),
    lane(-553.,197., WEST, 42.),
    bend(-595.,197., WEST, 5., PI),
    lane(-595.,207., EAST, 42.),
    bend(-553.,207., EAST, -8., EAST),
];

#[derive(Clone,Copy,PartialEq,Debug)]
pub enum Turn { Through, South, North }

impl Turn {
    pub fn for_call(x:f32,z:f32)->Self {
        if x < -568. && (z.abs() - 202.).abs() < 48. {
            if z < 0. { Self::South } else { Self::North }
        } else { Self::Through }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Cursor { lane: usize, distance: f64 }

const START: [Cursor; 5] = [
    Cursor { lane:0, distance:156. }, // beside the loose strips
    Cursor { lane:12, distance:60. },
    Cursor { lane:6, distance:175. },
    Cursor { lane:2, distance:180. },
    Cursor { lane:2, distance:590. },
];

pub const COUNT: usize = START.len();

impl Cursor {
    pub fn start(id: usize) -> Self { START[id] }

    pub fn pose(self) -> [f32;3] {
        let Lane{x,z,yaw,radius,..} = LANES[self.lane];
        let d = self.distance as f32;
        let (s,c) = yaw.sin_cos();
        if radius == 0. { return [x+d*s,z+d*c,yaw]; }
        let heading = yaw+d/radius;
        let (sn,cs) = heading.sin_cos();
        [x+radius*(c-cs),z+radius*(sn-s),heading]
    }

    // Plan, simulate and publish the half-second preview with the same speeds.
    // Tight U-turns always slow the truck, even during a response.
    pub fn advance(mut self, mut seconds:f64, response:Option<Turn>) -> Self {
        while seconds > 0. {
            let edge = &LANES[self.lane];
            let speed = if edge.radius != 0. && edge.radius.abs() < 10. { 5. }
                       else if response.is_some() { 14. } else { 7. };
            let remaining = (edge.length-self.distance)/speed;
            if seconds < remaining {
                self.distance += speed*seconds;
                break;
            }
            seconds -= remaining;
            self.distance = 0.;
            self.lane = match (self.lane,response) {
                (4,Some(Turn::South)) => 16,
                (6,Some(Turn::North)) => 21,
                (15,_) => 0, (20,_) => 6, (25,_) => 8,
                (l,_) => l+1,
            };
        }
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::PhysicsWorld;
    use rapier3d::prelude::*;

    #[test]
    fn junctions_and_loop_join_without_a_position_or_heading_jump() {
        assert_eq!(Cursor::start(0).pose(),[-334.,-265.,EAST]);
        for (lane,edge) in LANES.iter().enumerate() {
            for turn in [None, Some(Turn::South), Some(Turn::North)] {
                let point = Cursor {lane,distance:edge.length-0.001};
                let [x,z,yaw] = point.pose();
                let [nx,nz,nyaw] = point.advance(0.001,turn).pose();
                let advance = (nx-x)*yaw.sin() + (nz-z)*yaw.cos();
                assert!((0.004..0.015).contains(&advance), "seam {lane}: {advance}");
                assert!((nx-x).hypot(nz-z) < 0.016);
                assert!((yaw-nyaw).cos() > 0.99999);
            }
        }
    }

    #[test]
    fn every_patrol_follows_pavement_and_clears_the_tunnel() {
        let mut world = PhysicsWorld::new();
        world.select_map("harbor_loop").unwrap();
        world.query_pipeline.update(&world.colliders);
        let shape = SharedShape::cuboid(1.35, 1.5, 3.5);
        for (lane,edge) in LANES.iter().enumerate() {
            for sample in 0..edge.length.ceil() as usize {
                let point = Cursor {lane,distance:(sample as f64 + 0.125).min(edge.length)};
                let [x, z, yaw] = point.pose();
                let truck = Isometry::new(vector![x, 1.65, z], vector![0., yaw, 0.]);
                let obstruction = world.query_pipeline.intersection_with_shape(
                    &world.bodies, &world.colliders, &truck, &*shape, QueryFilter::only_fixed(),
                );
                assert!(obstruction.is_none(), "lane {lane} obstructed at {x}, {z}");
                let down = Ray::new(point![x, 1., z], -Vector::y());
                let (floor, distance) = world.query_pipeline.cast_ray(
                    &world.bodies, &world.colliders, &down, 1.1, true, QueryFilter::only_fixed(),
                ).unwrap_or_else(||panic!("lane {lane} left road at {x}, {z}"));
                assert_eq!(world.colliders[floor].user_data, crate::weather::pavement::PAVEMENT_TAG,
                    "lane {lane} left pavement at {x}, {z}");
                // Two graded access decks overlap the main roadway. The workshop
                // falls 1 cm per metre north from z -276. The helipad falls
                // 12 cm over 64 m north from z 238.
                let expected_y = if lane == 12 && (x + 450.).abs() < 11.3923 {
                    (0.06 - (z - 238.) * (0.12 / 64.)).max(0.)
                } else if lane == 2 && (x + 380.).abs() < 11.3923 {
                    (0.06 - (z + 276.) * 0.01).max(0.)
                } else { 0. };
                assert!((1. - distance - expected_y).abs() < 0.01,
                    "lane {lane} at {x}, {z}: expected deck {expected_y}, got {}", 1. - distance);
            }
        }
    }
}
