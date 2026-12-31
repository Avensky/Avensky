//! A wake only removes some of the car's existing air resistance. Holding a
//! wake, clearing the other car and recovering a drift earn separate session
//! bonuses. Only server physics can advance the counters.
use crate::physics::PhysicsWorld;
use crate::vehicle_state::{MotionClass, VehicleStateFlags};
use crate::weather::pavement::PAVEMENT_TAG;
use rapier3d::prelude::*;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

#[path = "drafting_drift.rs"]
mod drift;

type Handle = RigidBodyHandle;
pub(crate) const MIN_SPEED: f32 = 45.0 * 0.44704;
pub(crate) const DRIFT_MIN_SPEED: f32 = 20.0 * 0.44704;
const MAX_GAP: f32 = 35.;
const WAKE_WIDTH: f32 = 2.5;
const CHARGE: f64 = 2.;
const WINDOW: f64 = 5.;
const BONUS: u32 = 100;
const SLIPSTREAM: u32 = 25;
const MAX_RELIEF: f32 = 0.84;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub(crate) struct Telemetry {
    pub strength: f32,
    pub progress: f32,
    pub ready: bool,
    pub points: u32, // Legacy clean-pass total.
    #[serde(skip_serializing_if = "Skills::empty")]
    pub skills: Skills,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub(crate) struct Skills {
    pub slipstream: u32,
    pub drift: u32,
    pub tenths: u8, // Current qualifying slide, capped at two seconds.
    pub pending: u8, // Banked only after a clean recovery.
}

impl Skills {
    fn empty(&self) -> bool {
        *self == Self::default()
    }
}

#[derive(Clone, Copy)]
struct Attempt {
    leader: Handle,
    seconds: f64,
    outside: f64,
    alongside: bool,
}

#[derive(Default)]
struct Driver {
    strength: f32,
    attempt: Option<Attempt>,
    points: u32,
    slipstream: u32,
    drift_points: u32,
    slide: drift::Slide,
    previous: Option<Vector<f32>>,
    source: Option<Handle>,
}

#[derive(Default)]
pub(crate) struct Drafting {
    drivers: HashMap<Handle, Driver>,
    paid: HashSet<(Handle, Handle)>,
    charged: HashSet<(Handle, Handle)>,
    pub(crate) drift_road: HashSet<Handle>,
    // Contacts from the most recent tire solve. Never infer a road from Y alone.
    pub(crate) paved: HashSet<Handle>,
    pub(crate) inactive: HashSet<Handle>,
    cars: Vec<Car>,
}

fn pair(a: Handle, b: Handle) -> (Handle, Handle) {
    if a.into_raw_parts() < b.into_raw_parts() {
        (a, b)
    } else {
        (b, a)
    }
}

#[derive(Clone, Copy)]
struct Car {
    handle: Handle,
    pos: Vector<f32>,
    forward: Vector<f32>,
    right: Vector<f32>,
    up: Vector<f32>,
    half: f32,
    width: f32,
    road: Vector<f32>,
}

impl Car {
    fn read(
        world: &PhysicsWorld,
        handle: Handle,
        previous: Option<Vector<f32>>,
        dt: f32,
    ) -> Option<Self> {
        let id = world.body_to_player.get(&handle)?;
        let v = world.vehicles.get(id)?;
        if v.config.motion != MotionClass::Ground
            || v.config.tracked
            || v.yard_custody
            || v.carried_by.is_some()
            || world.is_defeated(id)
            || v.vehicle_flags.contains(VehicleStateFlags::DECK_HOLD)
        {
            return None;
        }
        let body = world.bodies.get(handle)?;
        let forward = body.rotation() * Vector::z();
        let up = body.rotation() * Vector::y();
        let velocity = *body.linvel();
        let speed = velocity.dot(&forward);
        let pos = *body.translation();
        if !body.is_enabled()
            || !speed.is_finite()
            || speed < MIN_SPEED
            || up.y < 0.85
            || !pos.iter().all(|x| x.is_finite())
            || velocity.dot(&(body.rotation() * Vector::x())).abs() > speed * 0.32
            || previous.is_some_and(|old| (pos - old - velocity * dt).norm() > 0.65)
            || !world
                .wheels
                .get(&handle)
                .is_some_and(|w| w.iter().filter(|t| t.grounded).count() >= 2)
            || body.colliders().iter().any(|h| {
                world
                    .narrow_phase
                    .contact_pairs_with(*h)
                    .any(|p| p.has_any_active_contact)
            })
        {
            return None;
        }
        Some(Self {
            handle,
            pos,
            forward,
            right: body.rotation() * Vector::x(),
            up,
            half: v.config.chassis_half_extents[2],
            width: v.config.chassis_half_extents[0],
            road: pos - up * v.config.nominal_chassis_y(0.),
        })
    }

    fn relative_to(self, lead: Self) -> Option<(f32, f32, f32)> {
        let delta = self.road - lead.road;
        let alignment = self.forward.dot(&lead.forward);
        if alignment <= 0.95 || delta.norm_squared() > 45. * 45. || delta.dot(&lead.up).abs() > 0.85
        {
            return None;
        }
        Some((
            delta.dot(&lead.forward),
            delta.dot(&lead.right).abs(),
            alignment,
        ))
    }

    // The same check remains in force alongside the other car, so a divided
    // carriageway cannot be used to cash out a previously charged pass.
    fn connected(self, lead: Self, world: &PhysicsWorld) -> bool {
        let mid = (self.road + lead.road) * 0.5;
        let filter = QueryFilter::only_fixed().exclude_sensors();
        let down = Ray::new(Point::from(mid + Vector::y() * 0.75), -Vector::y());
        if !world
            .query_pipeline
            .cast_ray(&world.bodies, &world.colliders, &down, 1.5, true, filter)
            .is_some_and(|(h, _)| world.colliders[h].user_data == PAVEMENT_TAG)
        {
            return false;
        }
        let ignore_cars = |_: ColliderHandle, c: &Collider| {
            c.parent() != Some(self.handle) && c.parent() != Some(lead.handle)
        };
        [0.32, 0.95].into_iter().all(|height| {
            let from = self.road + self.up * height;
            let vector = lead.road + lead.up * height - from;
            let length = vector.norm();
            length > 0.01
                && world
                    .query_pipeline
                    .cast_ray(
                        &world.bodies,
                        &world.colliders,
                        &Ray::new(Point::from(from), vector / length),
                        length,
                        true,
                        QueryFilter::default()
                            .exclude_sensors()
                            .predicate(&ignore_cars),
                    )
                    .is_none()
        })
    }
}

fn wake(gap: f32, side: f32, alignment: f32) -> f32 {
    if !(1.0..MAX_GAP).contains(&gap) || !(0.0..WAKE_WIDTH).contains(&side) || alignment <= 0.95 {
        return 0.;
    }
    ((gap - 1.) / 3.).min(1.)
        * ((MAX_GAP - gap) / 25.).min(1.)
        * (1. - side / WAKE_WIDTH)
        * ((alignment - 0.95) / 0.05).clamp(0., 1.)
}

impl Drafting {
    pub(crate) fn telemetry(&self, handle: Handle) -> Option<Telemetry> {
        let d = self.drivers.get(&handle)?;
        let skills = Skills {
            slipstream: d.slipstream,
            drift: d.drift_points,
            tenths: d.slide.tenths(),
            pending: d.slide.pending(),
        };
        if d.strength == 0. && d.attempt.is_none() && d.points == 0 && skills.empty() {
            return None;
        }
        let mut t = Telemetry {
            strength: d.strength,
            points: d.points,
            skills,
            ..Telemetry::default()
        };
        if let Some(a) = d.attempt {
            t.ready = a.seconds >= CHARGE;
            if a.outside == 0. {
                t.progress = (a.seconds / CHARGE).min(1.) as f32;
            }
        }
        Some(t)
    }

    pub(crate) fn relief(&self, handle: Handle) -> f32 {
        self.drivers
            .get(&handle)
            .map_or(0., |d| d.strength * MAX_RELIEF)
    }

    pub(crate) fn cancel(&mut self, h: Handle) {
        self.paved.remove(&h);
        self.drift_road.remove(&h);
        if let Some(d) = self.drivers.get_mut(&h) {
            d.slide = Default::default();
        }
        for (id, d) in &mut self.drivers {
            if *id == h || d.source == Some(h) || d.attempt.is_some_and(|a| a.leader == h) {
                d.attempt = None;
                d.strength = 0.;
                d.previous = None;
                d.source = None;
            }
        }
    }

    pub(crate) fn remove(&mut self, h: Handle) {
        self.cancel(h);
        self.inactive.remove(&h);
        self.drivers.remove(&h);
        self.paid.retain(|&(x, y)| x != h && y != h);
        self.charged.retain(|&(x, y)| x != h && y != h);
    }

    fn advance(&mut self, world: &PhysicsWorld, dt: f32) {
        self.cars.clear();
        if world.vehicles.len() > 1 {
            for &handle in &self.paved {
                if self.inactive.contains(&handle) {
                    continue;
                }
                let previous = self.drivers.get(&handle).and_then(|d| d.previous);
                if let Some(car) = Car::read(world, handle, previous, dt) {
                    self.cars.push(car);
                }
            }
        }
        for d in self.drivers.values_mut() {
            d.previous = None;
        }
        for &car in &self.cars {
            let d = self.drivers.entry(car.handle).or_default();
            d.previous = Some(car.pos);
            let mut best = None;
            let mut strength = 0.;
            for &lead in &self.cars {
                if lead.handle == car.handle {
                    continue;
                }
                let Some((along, side, alignment)) = car.relative_to(lead) else {
                    continue;
                };
                let value = wake(-along - car.half - lead.half, side, alignment);
                if value <= 0. || value < strength {
                    continue;
                }
                if value == strength
                    && best
                        .is_some_and(|h: Handle| h.into_raw_parts() < lead.handle.into_raw_parts())
                {
                    continue;
                }
                if car.connected(lead, world) {
                    best = Some(lead.handle);
                    strength = value;
                }
            }
            // Carry speed when pulling out, but do not carry a wake through
            // a barrier, a reset or the disappearance of the leading car.
            if best.is_some() {
                d.source = best;
            } else if let Some(h) = d.source
                && !self.cars.iter().any(|&lead| {
                    lead.handle == h
                        && car.relative_to(lead).is_some()
                        && car.connected(lead, world)
                })
            {
                d.strength = 0.;
                d.source = None;
            }
            // Linear ramps apply only to drag. The two-second timer has no grace.
            d.strength += (strength - d.strength).clamp(-dt / 0.4, dt / 0.3);
            if d.strength == 0. {
                d.source = None;
            }
            let step = f64::from(dt);
            if let Some(mut a) = d.attempt.take() {
                let key = pair(car.handle, a.leader);
                if !self.paid.contains(&key) && best == Some(a.leader) && a.outside == 0. {
                    a.seconds = (a.seconds + step).min(CHARGE);
                    // Once per pair, even if the pass expires or the cars swap.
                    if a.seconds >= CHARGE && self.charged.insert(key) {
                        d.slipstream = d.slipstream.saturating_add(SLIPSTREAM);
                    }
                    d.attempt = Some(a);
                    continue;
                }
                if a.seconds >= CHARGE
                    && !self.paid.contains(&key)
                    && let Some(&lead) = self.cars.iter().find(|l| l.handle == a.leader)
                    && let Some((along, side, _)) = car.relative_to(lead)
                    && side < 7.0
                    && car.connected(lead, world)
                {
                    a.outside += step;
                    if a.outside <= WINDOW + 1e-6 {
                        let clear = car.half + lead.half;
                        if along.abs() < clear && side >= car.width + lead.width {
                            a.alongside = true;
                        }
                        if a.alongside && along >= clear + 0.5 {
                            self.paid.insert(key);
                            d.points = d.points.saturating_add(BONUS);
                        } else {
                            d.attempt = Some(a);
                        }
                        continue;
                    }
                }
            }
            if let Some(leader) = best
                && !self.paid.contains(&pair(car.handle, leader))
            {
                d.attempt = Some(Attempt {
                    leader,
                    seconds: step,
                    outside: 0.,
                    alongside: false,
                });
            }
        }
        // A solo driver can drift below the 45 mph drafting threshold.
        for &h in &self.drift_road {
            if !self.inactive.contains(&h) {
                let d = self.drivers.entry(h).or_default();
                let earned = d.slide.sample(world, h, dt);
                d.drift_points = d.drift_points.saturating_add(u32::from(earned));
            }
        }
        self.drivers.retain(|h, d| {
            if !self.drift_road.contains(h) || self.inactive.contains(h) {
                d.slide = Default::default();
            }
            if d.previous.is_none() {
                d.attempt = None;
                d.strength = 0.;
                d.source = None;
            }
            d.previous.is_some() || d.points != 0 || d.slipstream != 0
                || d.drift_points != 0 || d.slide.active()
        });
    }
}

impl PhysicsWorld {
    // Sample the last completed frame, after streaming holds and all impact
    // callbacks. Apply the resulting resistance in the upcoming tire solves.
    pub(crate) fn advance_drafting(&mut self, dt: f32) {
        let mut drafts = std::mem::take(&mut self.drafting);
        drafts.advance(self, dt);
        self.drafting = drafts;
    }
}

#[cfg(test)]
#[path = "drafting_tests.rs"]
mod tests;
