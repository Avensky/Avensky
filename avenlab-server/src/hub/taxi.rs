//! A Harbor taxi moves a grounded pedestrian between surveyed stops. The trip
//! belongs to the walker, so a reconnect follows the same lease as their car.
use super::*;
use crate::physics::SIMULATION_HZ;
use crate::tow_yard::{COUNTER, OVERFLOW};
use crate::vehicle_setup::BRZ;
use serde_json::{Value, json};

const SECOND: u64 = SIMULATION_HZ as u64;
const HOME: [f32; 3] = [-380., 0.12, -305.];
const BOARD_REACH: f32 = 4.0;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Stop { Yard, Overflow, Home }

impl Stop {
    fn position(self) -> [f32; 3] {
        match self { Self::Yard => COUNTER, Self::Overflow => OVERFLOW, Self::Home => HOME }
    }

    fn for_destination(self, overflow: bool) -> Self {
        if self == Self::Yard && overflow { Self::Overflow } else { self }
    }
}

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Stage { Waiting, Ready, Riding, Arrived }

#[derive(Clone, Copy, Serialize)]
pub(super) struct CabView {
    stage: Stage,
    pickup: [f32; 3],
    dropoff: [f32; 3],
    cab: [f32; 3],
    yaw: f32,
    start_tick: u64,
    end_tick: u64,
}

pub(super) struct Ride {
    id: uuid::Uuid,
    retry_after: u64,
    destination: Stop,
    stop: Stop,
    cab: CabView,
}

impl Ride {
    pub(super) fn riding(&self) -> bool { self.cab.stage == Stage::Riding }
    pub(super) fn cab_view(&self) -> Option<CabView> {
        (self.cab.stage != Stage::Arrived).then_some(self.cab)
    }
    fn change_stage(&mut self, stage: Stage, tick: u64, duration: u64) {
        self.cab.stage = stage;
        self.cab.start_tick = tick;
        self.cab.end_tick = tick.saturating_add(duration);
    }
}

// Resolve the requested vertical layer, including bridges over lower streets.
// Cast against fixed support; a car parked on the stop must not become a floor.
fn ground(physics: &PhysicsWorld, [x, y, z]: [f32; 3]) -> Option<[f32; 3]> {
    let origin = point![x, y + 0.65, z];
    let (_, hit) = physics.query_pipeline.cast_ray_and_get_normal(
        &physics.bodies, &physics.colliders, &Ray::new(origin, -Vector::y()), 1.3, true,
        QueryFilter::only_fixed().exclude_sensors())?;
    (hit.normal.y >= 0.72 && hit.time_of_impact > 0.05).then_some([x, origin.y - hit.time_of_impact, z])
}

impl Hub {
    pub(crate) fn in_taxi(&self, id: &str) -> bool {
        self.walkers.get(id).and_then(|w| w.taxi.as_ref()).is_some_and(Ride::riding)
    }

    fn taxi_available(&self, id: &str, physics: &PhysicsWorld) -> bool {
        self.feet(id).is_some_and(|feet| !self.in_taxi(id) && self.validate_reach(id, feet, physics, 1.).is_ok())
    }

    fn cab_clear(&self, id: &str, physics: &PhysicsWorld, cab: [f32; 3], yaw: f32) -> bool {
        let [x, y, z] = cab;
        let rotation = UnitQuaternion::from_axis_angle(&Vector::y_axis(), yaw);
        let pose = Isometry::from_parts(Translation::new(x, BRZ.nominal_chassis_y(y), z), rotation);
        if !physics.road_spawn_clear(BRZ, pose, y) { return false; }
        !self.walkers.iter().any(|(other, walker)| {
            if other == id { return false; }
            let delta = rotation.inverse() * (walker.feet - Vector::from(cab));
            let overlaps_walker = delta.x.abs() < 1.35 && delta.y.abs() < 2.0 && delta.z.abs() < 2.65;
            let other_cab = walker.taxi.as_ref().filter(|job| matches!(job.cab.stage, Stage::Waiting | Stage::Ready));
            overlaps_walker || other_cab.is_some_and(|job| {
                let delta = Vector::from(job.cab.cab) - Vector::from(cab);
                delta.y.abs() < 1.8 && delta.x.hypot(delta.z) < 5.2
            })
        })
    }

    fn pickup_cab(&self, id: &str, physics: &PhysicsWorld, [x,y,z]: [f32;3]) -> Option<([f32;3], f32)> {
        let along_x = std::f32::consts::FRAC_PI_2;
        [(2.6, 0., 0.), (-2.6, 0., 0.), (0., 2.6, along_x), (0., -2.6, along_x)]
            .into_iter().find_map(|(dx,dz,yaw)| {
                let cab = ground(physics, [x+dx, y, z+dz])?;
                (self.validate_reach(id, cab, physics, BOARD_REACH).is_ok() && self.cab_clear(id, physics, cab, yaw))
                    .then_some((cab,yaw))
            })
    }

    fn can_board(&self, id: &str, physics: &PhysicsWorld, cab: &CabView) -> bool {
        cab.stage == Stage::Ready
            && self.walkers.get(id).is_some_and(|w| (w.feet - Vector::from(cab.pickup)).norm() <= BOARD_REACH)
            && self.validate_reach(id, cab.cab, physics, BOARD_REACH).is_ok()
            && self.cab_clear(id, physics, cab.cab, cab.yaw)
    }

    pub(crate) fn taxi_view(&self, id: &str, physics: &PhysicsWorld, tick: u64) -> Value {
        let ride = self.walkers.get(id).and_then(|w| w.taxi.as_ref());
        let active = ride.map(|ride| {
            let cab = &ride.cab;
            json!({"id":ride.id.to_string(), "stage":cab.stage,"destination":ride.destination,"stop":ride.stop,
                "remaining_s":cab.end_tick.saturating_sub(tick).div_ceil(SECOND),
                "can_board":self.can_board(id,physics,cab),"pickup":cab.pickup,"dropoff":cab.dropoff})
        });
        let available = self.taxi_available(id, physics);
        let at_home = available && ride.is_none_or(|r| r.cab.stage == Stage::Arrived)
            && self.validate_reach(id, HOME, physics, 3.5).is_ok();
        json!({"active":active,"available":available,"can_enter_home":at_home})
    }

    pub(crate) fn taxi_command(&mut self, id: &str, command: &str, choice: &str, physics: &PhysicsWorld,
        tick: u64, overflow: bool) -> Result<&'static str, &'static str> {
        if command == "taxi_request" {
            let destination = match choice { "yard" => Stop::Yard, "home" => Stop::Home, _ => return Err("Choose the tow yard or home.") };
            let stop = destination.for_destination(overflow);
            let walker = self.walkers.get(id).ok_or("Step out on foot to call Harbor Taxi.")?;
            if walker.taxi.as_ref().is_some_and(|r| r.cab.stage != Stage::Arrived) {
                return Err("You already have a taxi booking.");
            }
            if !self.taxi_available(id, physics) { return Err("Stand on clear ground to call a taxi."); }
            let pickup = walker.feet.into();
            let (cab, yaw) = self.pickup_cab(id, physics, pickup).ok_or("Walk to a clear, level pickup spot beside the road and try again.")?;
            self.walkers.get_mut(id).unwrap().taxi = Some(Ride {
                id: uuid::Uuid::new_v4(), retry_after: 0, destination, stop,
                cab: CabView { stage: Stage::Waiting, pickup, dropoff: stop.position(), cab, yaw,
                    start_tick: tick, end_tick: tick + 5 * SECOND },
            });
            return Ok("Taxi requested. Wait at your pickup spot.");
        }
        let ride = self.walkers.get(id).and_then(|w| w.taxi.as_ref())
            .filter(|r| uuid::Uuid::parse_str(choice).ok() == Some(r.id)).ok_or("This taxi booking is no longer active.")?;
        match command {
            "taxi_cancel" => {
                let can_cancel = matches!(ride.cab.stage, Stage::Waiting | Stage::Ready) ||
                    (ride.riding() && tick >= ride.cab.end_tick);
                if !can_cancel { return Err("This ride cannot be cancelled now."); }
                let returning = if ride.riding() {
                    Some(self.clear_dropoff(id, physics, ride.cab.pickup)
                        .ok_or("The pickup is blocked too. The driver will wait for a clear stop.")?)
                } else { None };
                let walker = self.walkers.get_mut(id).unwrap();
                if let Some(feet) = returning {
                    walker.feet = feet;
                    walker.grounded_at = feet;
                    walker.grounded = true;
                }
                walker.taxi = None;
                Ok("Taxi booking cancelled.")
            }
            "taxi_board" => {
                if !self.can_board(id, physics, &ride.cab) || tick >= ride.cab.end_tick {
                    return Err("Stand beside your waiting taxi with the pickup spot clear.");
                }
                let distance = (Vector::from(ride.cab.cab) - Vector::from(ride.stop.position())).norm();
                let seconds = (distance / 16.).ceil().clamp(4., 30.) as u64;
                let walker = self.walkers.get_mut(id).unwrap();
                walker.last_input = None;
                walker.motion = Motion::default();
                walker.jump = 0;
                walker.speed = 0.;
                walker.vertical = 0.;
                walker.taxi.as_mut().unwrap().change_stage(Stage::Riding, tick, seconds * SECOND);
                Ok("You're on board.")
            }
            _ => Err("Unknown taxi action."),
        }
    }

    fn clear_dropoff(&self, id: &str, physics: &PhysicsWorld, stop: [f32;3]) -> Option<Vector<f32>> {
        let [x,y,z] = stop;
        let capsule = Capsule::new_y(HALF_SEGMENT, RADIUS);
        [(0.,0.), (-1.9,0.), (1.9,0.), (0.,-1.9), (0.,1.9), (-1.5,-1.5), (1.5,-1.5)]
            .into_iter().find_map(|(dx,dz)| {
                let [x, top, z] = ground(physics, [x+dx,y,z+dz])?;
                let feet = vector![x,top+0.025,z];
                let pose = Isometry::translation(x, feet.y+CENTER, z);
                let free = physics.query_pipeline.intersection_with_shape(&physics.bodies, &physics.colliders, &pose,
                    &capsule, QueryFilter::default().exclude_sensors()).is_none();
                let occupied = self.walkers.iter().any(|(other,w)| other != id && (w.feet-feet).norm() < 0.85);
                // Verify the counter, held car or garage door can actually be reached
                // from this clear spot, even if a parked body divides the two.
                (free && !occupied && Self::reach_from(feet, id, stop, physics,
                    crate::harbor_delivery::REACH).is_ok()).then_some(feet)
            })
    }

    pub(crate) fn service_taxis(&mut self, physics: &PhysicsWorld, tick: u64, overflow: impl Fn(&str) -> bool) {
        // Deadlines use the caller's exact simulation tick. Retry a blocked landing once a second.
        let due: Vec<_> = self.walkers.iter().filter_map(|(id,w)| w.taxi.as_ref()
            .filter(|r| r.cab.stage != Stage::Arrived && tick >= r.cab.end_tick && tick >= r.retry_after).map(|_| id.clone())).collect();
        for id in due {
            let ride = self.walkers[&id].taxi.as_ref().unwrap();
            match ride.cab.stage {
                Stage::Waiting => {
                    let deadline = ride.cab.end_tick;
                    let walker = self.walkers.get_mut(&id).unwrap();
                    if tick >= deadline + 90*SECOND { walker.taxi = None; }
                    else { walker.taxi.as_mut().unwrap().change_stage(Stage::Ready, deadline, 90*SECOND); }
                }
                Stage::Ready => self.walkers.get_mut(&id).unwrap().taxi = None,
                Stage::Riding => {
                    // A delayed municipal recovery may move the car out of overflow during the ride.
                    let stop = ride.destination.for_destination(overflow(&id));
                    let landing = self.clear_dropoff(&id, physics, stop.position());
                    let walker = self.walkers.get_mut(&id).unwrap();
                    let ride = walker.taxi.as_mut().unwrap();
                    ride.stop = stop;
                    ride.cab.dropoff = stop.position();
                    if let Some(feet) = landing {
                        walker.feet = feet;
                        walker.grounded_at = feet;
                        walker.grounded = true;
                        ride.change_stage(Stage::Arrived, tick, 0);
                    } else { ride.retry_after = tick + SECOND; }
                }
                Stage::Arrived => {}
            }
        }
    }
}
