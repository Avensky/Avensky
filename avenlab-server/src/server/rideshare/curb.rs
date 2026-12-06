//! One NPC party per Harbor curb. A driver claims an offer, then the simulation
//! moves its existing members from the curb to their seats and on to the exit.
use super::*;
use curb_stops::{CurbStop, STOPS};
use rapier3d::{
    na::UnitQuaternion,
    parry::query::ShapeCastOptions,
    prelude::{Capsule, Isometry, Point, QueryFilter, Ray},
};

const SECOND: u64 = crate::physics::SIMULATION_HZ as u64;
const WALK: u64 = 4 * SECOND;
const RESERVATION: u64 = 180 * SECOND;
const VISIBLE_AFTER_DROPOFF: u64 = 10 * SECOND;
const REPLACEMENT: u64 = 30 * SECOND;

pub(super) struct Path {
    doors: Vec<[f32; 3]>,
    via: Vec<[f32; 3]>,
    seats: &'static [&'static str],
}

impl Path {
    fn clear(&self, physics: &crate::physics::PhysicsWorld, stop: CurbStop, exiting: bool) -> bool {
        let solid = QueryFilter::default().exclude_sensors();
        let person = Capsule::new_y(0.50, 0.29);
        let clear_segment = |from: [f32; 3], to: [f32; 3]| {
            let pose = |p: [f32; 3]| Isometry::translation(p[0], p[1] + 0.84, p[2]);
            let delta = Vector::from(to) - Vector::from(from);
            physics
                .query_pipeline
                .intersection_with_shape(&physics.bodies, &physics.colliders, &pose(to), &person, solid)
                .is_none()
                && physics
                    .query_pipeline
                    .cast_shape(
                        &physics.bodies,
                        &physics.colliders,
                        &pose(from),
                        &delta,
                        &person,
                        ShapeCastOptions {
                            max_time_of_impact: 1.,
                            stop_at_penetration: true,
                            ..Default::default()
                        },
                        solid,
                    )
                    .is_none()
        };
        let count = self.seats.len();
        self.doors.iter().zip(&self.via).enumerate().all(|(i, (door, via))| {
            let curb = if exiting { stop.exit(i, count) } else { stop.feet(i, count) };
            clear_segment(curb, *via) && clear_segment(*via, *door)
        })
    }
}

struct Walk {
    start: u64,
    path: Path,
}

impl Walk {
    fn progress(&self, now: u64) -> f32 {
        (now.saturating_sub(self.start) as f32 / WALK as f32).min(1.)
    }

    fn describe(&self, out: &mut Value, now: u64) {
        out["doors"] = json!(self.path.doors);
        out["via"] = json!(self.path.via);
        out["seats"] = json!(self.path.seats);
        out["progress"] = json!(self.progress(now));
        out["duration_s"] = json!(WALK / SECOND);
    }
}

enum Journey {
    Reserved,
    Boarding { walk: Walk, position: Vector<f32>, rotation: UnitQuaternion<f32> },
    Riding,
}

enum Stage {
    Waiting,
    Claimed { driver: String, expires: u64, journey: Journey },
    Alighting { driver: String, walk: Walk },
    Away { replace_at: u64 },
}

struct Slot {
    pickup: usize,
    destination: usize,
    offer: Offer,
    stage: Stage,
}

impl Slot {
    fn new(pickup: usize, destination: usize) -> Self {
        let stop = |i: usize| Stop { label: STOPS[i].name.into(), position: STOPS[i].vehicle };
        let from = stop(pickup);
        let to = stop(destination);
        let distance = (to.position[0] - from.position[0]).hypot(to.position[2] - from.position[2]);
        let party_size = pickup + 1;
        Self {
            pickup,
            destination,
            offer: Offer {
                id: id(),
                party: Some(id()),
                party_size,
                live: false,
                members: Vec::new(),
                pickup: from,
                dropoff: to,
                fare: 12 + (distance / 25.).ceil() as u64 + 5 * party_size as u64,
            },
            stage: Stage::Waiting,
        }
    }

    fn scene(&self, now: u64) -> Option<Value> {
        let (phase, driver, walk, stop) = match &self.stage {
            Stage::Waiting => ("waiting", None, None, STOPS[self.pickup]),
            Stage::Claimed { driver, journey, .. } => match journey {
                Journey::Reserved => ("reserved", Some(driver), None, STOPS[self.pickup]),
                Journey::Boarding { walk, .. } => ("boarding", Some(driver), Some(walk), STOPS[self.pickup]),
                Journey::Riding => return None,
            },
            Stage::Alighting { driver, walk } => {
                ("alighting", Some(driver), Some(walk), STOPS[self.destination])
            }
            Stage::Away { .. } => return None,
        };
        let n = self.offer.party_size;
        let positions: Vec<_> =
            (0..n).map(|i| if phase == "alighting" { stop.exit(i, n) } else { stop.feet(i, n) }).collect();
        let mut out =
            json!({"id": self.offer.party, "phase": phase, "positions": positions, "yaw": stop.facing_yaw()});
        if let Some(driver) = driver {
            out["driver"] = json!(driver);
        }
        if let Some(walk) = walk {
            walk.describe(&mut out, now);
        }
        Some(out)
    }

    fn release(&mut self, now: u64) {
        if matches!(self.stage, Stage::Claimed { journey: Journey::Riding, .. }) {
            self.stage = Stage::Away { replace_at: now + REPLACEMENT };
        } else {
            // Keep the people on the curb, while invalidating old dispatch boards.
            self.offer.id = id();
            self.stage = Stage::Waiting;
        }
    }
}

#[derive(Default)]
pub(crate) struct Curbside {
    slots: Vec<Slot>,
    revision: u64,
    idle_ticks: u64,
}

impl Curbside {
    pub(crate) fn open(&mut self) {
        if self.slots.is_empty() {
            self.slots =
                (0..STOPS.len()).map(|i| Slot::new(i, (i + STOPS.len() - 1) % STOPS.len())).collect();
            self.revision += 1;
        }
    }

    pub(super) fn offers(&self, capacity: usize) -> impl Iterator<Item = Offer> + '_ {
        self.slots
            .iter()
            .take(capacity)
            .filter(|s| matches!(s.stage, Stage::Waiting))
            .map(|s| s.offer.clone())
    }

    pub(crate) fn scene(&self, now: u64) -> Value {
        Value::Array(self.slots.iter().filter_map(|s| s.scene(now)).collect())
    }

    fn slot(&self, offer: &Offer) -> Option<&Slot> {
        self.slots.get(offer.party_size.checked_sub(1)?).filter(|s| s.offer.id == offer.id)
    }

    pub(super) fn held(&self, who: &str, offer: &Offer) -> bool {
        self.slot(offer).is_some_and(|s| matches!(&s.stage, Stage::Claimed { driver,.. } if driver == who))
    }

    pub(super) fn claim(&mut self, who: &str, offer: &Offer, now: u64) -> Result<(), String> {
        let slot = self
            .slot(offer)
            .filter(|s| matches!(s.stage, Stage::Waiting))
            .ok_or("Another driver took that pickup.")?
            .pickup;
        self.slots[slot].stage =
            Stage::Claimed { driver: who.into(), journey: Journey::Reserved, expires: now + RESERVATION };
        self.revision += 1;
        Ok(())
    }

    pub(super) fn release(&mut self, offer: &Offer, now: u64) {
        if let Some(slot) =
            self.slot(offer).filter(|s| matches!(s.stage, Stage::Claimed { .. })).map(|s| s.pickup)
        {
            self.slots[slot].release(now);
            self.revision += 1;
        }
    }

    pub(super) fn boarding_progress(&self, offer: &Offer, now: u64) -> Option<f32> {
        match &self.slot(offer)?.stage {
            Stage::Claimed { journey: Journey::Boarding { walk, .. }, .. } => Some(walk.progress(now)),
            _ => None,
        }
    }

    pub(crate) fn resume(&mut self, old: &str, new: &str) {
        for slot in &mut self.slots {
            if let Stage::Claimed { driver, .. } = &mut slot.stage
                && driver == old
            {
                *driver = new.into();
                self.revision += 1;
            }
        }
    }
}

impl WorldRuntime {
    pub(crate) fn curbside_clock(&self) -> u64 {
        self.game.tick + self.curbside.idle_ticks
    }

    // Carless spectators still see completed parties walk away and the next pickup arrive.
    pub(crate) fn tick_idle_curbside(&mut self) {
        if !self.curbside.slots.is_empty() && !self.game.clients.is_empty() {
            self.curbside.idle_ticks += 1;
            self.service_curbside();
        }
    }

    pub(crate) fn curbside_revision(&self) -> u64 {
        self.curbside.revision
    }

    pub(super) fn curb_pickup_path(&self, driver: &str, offer: &Offer) -> Option<Path> {
        self.curb_path(driver, offer, STOPS[self.curbside.slot(offer)?.pickup], false)
    }

    pub(super) fn curb_exit_path(&self, driver: &str, offer: &Offer) -> Option<Path> {
        self.curb_path(driver, offer, STOPS[self.curbside.slot(offer)?.destination], true)
    }

    fn curb_path(&self, driver: &str, offer: &Offer, stop: CurbStop, exiting: bool) -> Option<Path> {
        let car = self.physics.vehicles.get(driver)?;
        if !at(self, car, stop.vehicle) {
            return None;
        }
        let body = &self.physics.bodies[car.body];
        let vehicle = model(self, driver);
        let seats = seats::assign(vehicle, offer.party_size)?;
        let [half_width, _, half_length] = car.config.chassis_half_extents;
        let mut doors = Vec::with_capacity(seats.len());
        let mut via = Vec::with_capacity(seats.len());
        let support = QueryFilter::only_fixed().exclude_sensors();
        let ground_y = |point: Vector<f32>| {
            let y = stop.vehicle[1];
            let ray = Ray::new(Point::new(point.x, y + 0.55, point.z), -Vector::y());
            let (_, hit) = self.physics.query_pipeline.cast_ray_and_get_normal(
                &self.physics.bodies,
                &self.physics.colliders,
                &ray,
                1.1,
                false,
                support,
            )?;
            (hit.normal.y >= 0.68).then_some(y + 0.55 - hit.time_of_impact)
        };
        let local_front_z = occupant_xz(vehicle, "front_passenger")?[1];
        let local_rear_z = occupant_xz(vehicle, "rear_right").map(|p| p[1]).unwrap_or(local_front_z);
        for (index, seat) in seats.iter().enumerate() {
            let feet = Vector::from(if exiting {
                stop.exit(index, seats.len())
            } else {
                stop.feet(index, seats.len())
            });
            let local = body.rotation().inverse() * (feet - body.translation());
            let side = if local.x < 0. { -1. } else { 1. };
            let outer_x = side * (half_width + 0.48);
            let door_z = if *seat == "front_passenger" || seats::layout(vehicle).len() <= 3 {
                local_front_z
            } else {
                local_rear_z
            };
            let mut door = body.translation() + body.rotation() * Vector::new(outer_x, 0., door_z);
            door.y = ground_y(door)?;
            let mut corner = if local.x.abs() >= half_width + 0.28 {
                (feet + door) / 2.
            } else {
                // Someone beyond the bumper walks around it before approaching the flank.
                if local.z.abs() < half_length + 0.25 {
                    return None;
                }
                body.translation() + body.rotation() * Vector::new(outer_x, 0., local.z)
            };
            corner.y = ground_y(corner)?;
            doors.push(door.into());
            via.push(corner.into());
        }
        let path = Path { doors, via, seats };
        path.clear(&self.physics, stop, exiting).then_some(path)
    }

    pub(super) fn start_curb_boarding(&mut self, driver: &str, offer: &Offer) -> Result<(), String> {
        let slot = self.curbside.slot(offer).ok_or("That group is no longer assigned.")?;
        let Stage::Claimed { driver: owner, journey, .. } = &slot.stage else {
            return Err("That group is no longer assigned.".into());
        };
        if owner != driver {
            return Err("That group is no longer assigned.".into());
        }
        if !matches!(journey, Journey::Reserved) {
            return Ok(());
        }
        let index = slot.pickup;
        let path = self
            .curb_pickup_path(driver, offer)
            .ok_or("Stop at the pickup with a clear path between the curb and your doors.")?;
        let body = &self.physics.bodies[self.physics.vehicles[driver].body];
        let boarding = Journey::Boarding {
            walk: Walk { start: self.curbside_clock(), path },
            position: *body.translation(),
            rotation: *body.rotation(),
        };
        if let Stage::Claimed { journey, .. } = &mut self.curbside.slots[index].stage {
            *journey = boarding;
        }
        self.curbside.revision += 1;
        Ok(())
    }

    pub(super) fn finish_curb_dropoff(&mut self, driver: &str, offer: &Offer, path: Path) {
        let index = offer.party_size - 1;
        self.curbside.slots[index].stage =
            Stage::Alighting { driver: driver.into(), walk: Walk { start: self.curbside_clock(), path } };
        self.curbside.revision += 1;
    }

    // The six stable slots have no per-frame standing geometry. Only active
    // walks check vehicle motion, and visible state revisions change at transitions.
    pub(crate) fn service_curbside(&mut self) {
        enum Action {
            Release,
            Interrupted,
            Seat,
            Hide(u64),
            Replace,
        }
        let now = self.curbside_clock();
        for index in 0..self.curbside.slots.len() {
            let slot = &self.curbside.slots[index];
            let action = match &slot.stage {
                Stage::Waiting => continue,
                Stage::Away { replace_at } if now >= *replace_at => Action::Replace,
                Stage::Alighting { walk, .. } if now >= walk.start + REPLACEMENT => Action::Replace,
                Stage::Alighting { walk, .. } if now >= walk.start + VISIBLE_AFTER_DROPOFF => {
                    Action::Hide(walk.start + REPLACEMENT)
                }
                Stage::Away { .. } | Stage::Alighting { .. } => continue,
                Stage::Claimed { driver, expires, journey } => {
                    let car = self.physics.vehicles.get(driver);
                    let matches = car
                        .and_then(|c| c.rideshare.as_ref()?.active.as_ref())
                        .is_some_and(|t| t.offer.id == slot.offer.id);
                    if !matches
                        || self.physics.is_defeated(driver)
                        || (!matches!(journey, Journey::Riding)
                            && (now >= *expires || !self.game.clients.contains_key(driver)))
                    {
                        Action::Release
                    } else if let Journey::Boarding { walk, position, rotation } = journey {
                        let car = car.unwrap();
                        let body = &self.physics.bodies[car.body];
                        if !stopped(self, car)
                            || (body.translation() - position).norm() > 0.35
                            || body.rotation().angle_to(rotation) > 0.12
                            || ((now.is_multiple_of(SECOND / 2) || now >= walk.start + WALK)
                                && !walk.path.clear(&self.physics, STOPS[index], false))
                        {
                            Action::Interrupted
                        } else if now >= walk.start + WALK {
                            Action::Seat
                        } else {
                            continue;
                        }
                    } else {
                        continue;
                    }
                }
            };
            match action {
                Action::Release => {
                    if let Stage::Claimed { driver, .. } = &slot.stage
                        && let Some(shift) =
                            self.physics.vehicles.get_mut(driver).and_then(|v| v.rideshare.as_mut())
                        && shift.active.as_ref().is_some_and(|t| t.offer.id == slot.offer.id)
                    {
                        shift.finish();
                    }
                    self.curbside.slots[index].release(now);
                }
                Action::Interrupted | Action::Seat => {
                    let Stage::Claimed { driver, .. } = &slot.stage else { unreachable!() };
                    let boarded = if matches!(action, Action::Seat) {
                        let driver = driver.clone();
                        let booking = slot.offer.id.clone();
                        board(self, &driver, &booking, false).is_ok()
                    } else {
                        false
                    };
                    if let Stage::Claimed { journey, .. } = &mut self.curbside.slots[index].stage {
                        *journey = if boarded { Journey::Riding } else { Journey::Reserved };
                    }
                }
                Action::Hide(replace_at) => self.curbside.slots[index].stage = Stage::Away { replace_at },
                Action::Replace => {
                    let mut next = (slot.destination + 1) % STOPS.len();
                    if next == index {
                        next = (next + 1) % STOPS.len();
                    }
                    self.curbside.slots[index] = Slot::new(index, next);
                }
            }
            self.curbside.revision += 1;
        }
    }
}
