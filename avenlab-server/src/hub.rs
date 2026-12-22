//! Staging free-drive rooms retain a parked road car and move its driver on foot.
pub(crate) mod taxi;
mod swimming;
mod climbing;
mod fall_damage;
mod surface_follow;
mod ledge_catch;
mod vaulting;
mod parkour;
mod greetings;
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use rapier3d::{control::KinematicCharacterController, prelude::*};
use rapier3d::na::{Quaternion, UnitQuaternion};
use rapier3d::parry::query::ShapeCastOptions;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use crate::alpha::character::PublicCharacterChoice;

const RADIUS: f32 = 0.29;
pub(crate) const REGIONAL_RADIUS: f32 = RADIUS;
const HALF_SEGMENT: f32 = 0.52;
const CENTER: f32 = RADIUS + HALF_SEGMENT;
const WALK: f32 = 2.45;
const RUN: f32 = 5.15;
// Slower backward steps are a deliberate human movement mode, not forward
// walking with a negative animation clock. They keep the body facing forward.
const BACK_WALK: f32 = 1.35;
const BACK_RUN: f32 = 2.80;
const INPUT_TICKS: u64 = 18;
const EXIT_TICKS: u64 = 348; // 3.75 s exit, 1.8 s exterior close, 0.25 s settle.
const ENTER_TICKS: u64 = 342; // 0.65 s approach, 4.85 s entry/close, 0.20 s settle.
pub const ANIMATED_VEHICLES: [&str; 2] = ["brz", "camaro"];

/// Advertised through social_state so controls and authority share one list.
pub const WALKING_VEHICLES: [&str; 14] = ["ae86", "brz", "camaro", "supra", "sierra", "fortuner", "landcruiser",
    "mini", "cx30", "enforcer", "interceptor", "charger70", "skyline34", "timecar"];
pub fn supports_vehicle(id: &str) -> bool { WALKING_VEHICLES.contains(&id) }

pub fn available(world: &crate::social::model::World) -> bool {
    world.mode.is_none() && world.listed && world.password_hash.is_none()
        && std::env::var("AVENLAB_ENV").as_deref() == Ok("staging")
        && (world.is_garage_hub() || std::env::var("AVENLAB_HUB_WORLD_ID").ok()
            .is_none_or(|value| value.parse::<usize>().ok() == Some(world.id)))
}

#[derive(Deserialize, Default)]
pub struct Motion {
    x: f32,
    z: f32,
    #[serde(default)]
    run: bool,
    #[serde(default)]
    jump: u32,
    #[serde(default)]
    climb: bool,
    /// Local stick forward/back while Jump is held: ascent / downclimb.
    #[serde(default)]
    climb_vertical: f32,
    /// Local stick left/right while Jump is held: wall-side shimmy.
    #[serde(default)]
    climb_lateral: f32,
    #[serde(default)]
    yaw: Option<f32>,
    #[serde(default)]
    greeting: Option<greetings::Request>,
}

#[derive(Clone, Serialize)]
struct VehicleTransition {
    id: u64,
    kind: &'static str,
    vehicle: String,
    side: i8,
    start_tick: u64,
    duration_ticks: u64,
    position: [f32; 3],
    rotation: [f32; 4],
    stance: [f32; 3],
    yaw: f32,
}

struct Walker {
    feet: Vector<f32>,
    grounded_at: Vector<f32>,
    yaw: f32,
    vertical: f32,
    speed: f32,
    grounded: bool,
    swimming: bool,
    grip: Option<climbing::Grip>,
    /// Short supported traversal over a physically low obstacle. Never
    /// entered on a client-supplied world position.
    vault: Option<vaulting::Vault>,
    parkour: Option<parkour::Action>,
    grip_reserve: f32,
    /// Consecutive early-fall frames, never a client-supplied value.
    fall_ticks: u16,
    caught_this_fall: bool,
    catch_grace_until: Option<u64>,
    catch_lockout_until: u64,
    health: u8,
    deaths: u32,
    dead_until: Option<u64>,
    checkpoint: Vector<f32>,
    safe_stand_ticks: u16,
    motion: Motion,
    last_input: Option<u64>,
    jump: u32,
    transition: Option<VehicleTransition>,
    taxi: Option<taxi::Ride>,
}

#[derive(Serialize)]
struct Actor<'a> {
    id: &'a str,
    feet: [f32; 3],
    yaw: f32,
    speed: f32,
    grounded: bool,
    /// Signed Y speed of a free airborne actor, in m/s. Zero during
    /// walking, swimming, wall climbing, vaulting, or vehicle transitions.
    vertical_speed: f32,
    swimming: bool,
    climbing: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    parkour: Option<parkour::Frame>,
    #[serde(skip_serializing_if = "Option::is_none")]
    greeting: Option<greetings::Frame<'a>>,
    vaulting: bool,
    vault_progress: f32,
    /// Real obstacle-top height above the initial feet; zero when not vaulting.
    vault_height: f32,
    /// Forward distance to the front collider face; zero when not vaulting.
    vault_front: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    climb_mode: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    climb_contact: Option<climbing::Handhold>,
    climb_shift: f32,
    health: u8,
    dead: bool,
    deaths: u32,
    grip_seconds: f32,
    /// After a real mid-fall catch, the player has under one second to hold Jump.
    catch_seconds: f32,
    #[serde(skip_serializing_if = "Option::is_none")]
    transition: Option<&'a VehicleTransition>,
    #[serde(skip_serializing_if = "Option::is_none")]
    taxi: Option<taxi::PassengerFrame<'a>>,
}

#[derive(Default)]
pub struct Hub {
    walkers: HashMap<String, Walker>,
    greetings: greetings::Greetings,
    sent_empty_frame: bool,
    characters: Vec<(String, Arc<PublicCharacterChoice>)>,
    characters_world: Option<usize>,
    characters_revision: u64,
    characters_frame: Option<Arc<str>>,
    transition_id: u64,
}

fn supported_exit(physics: &PhysicsWorld, player: &str, side: f32, animated: bool) -> Option<(Vector<f32>, f32)> {
    let vehicle = physics.vehicles.get(player)?;
    let body = physics.bodies.get(vehicle.body)?;
    if body.linvel().norm() > 1.0 || (body.rotation() * Vector::y()).y < 0.8 {
        return None;
    }
    let shape = Capsule::new_y(HALF_SEGMENT, RADIUS);
        let offset = body.rotation() * Vector::new(side * (vehicle.config.chassis_half_extents[0] + 0.55), 0.6, if animated { -0.65 } else { -0.18 });
        let origin = Point::from(*body.translation() + offset);
        let filter = QueryFilter::default().exclude_sensors().exclude_rigid_body(vehicle.body);
        let Some((_, hit)) = physics.query_pipeline.cast_ray_and_get_normal(&physics.bodies, &physics.colliders,
            &Ray::new(origin, -Vector::y()), 2.7, false, filter) else { return None; };
        if hit.normal.y < 0.68 || hit.time_of_impact < 0.1 { return None; }
        let feet = origin.coords - Vector::y() * (hit.time_of_impact - 0.025);
        let center = Isometry::translation(feet.x, feet.y + CENTER, feet.z);
        if physics.query_pipeline.intersection_with_shape(&physics.bodies, &physics.colliders, &center, &shape,
            QueryFilter::default().exclude_sensors()).is_none() {
            // These two separated-panel assets have an approximately one-metre
            // front door. Reserve its complete outward sweep, not only the
            // endpoint capsule. The parked car itself is the sole exclusion.
            if animated && !door_clear(physics, player, side, feet) { return None; }
            let forward = body.rotation() * Vector::z();
            return Some((feet, forward.x.atan2(forward.z)));
        }
    None
}

fn door_clear(physics: &PhysicsWorld, player: &str, side: f32, feet: Vector<f32>) -> bool {
    let Some(car) = physics.vehicles.get(player) else { return false; };
    let Some(body) = physics.bodies.get(car.body) else { return false; };
    let mut center = *body.translation() + body.rotation() * Vector::new(
        side * (car.config.chassis_half_extents[0] + 0.48), 0.0, 0.03);
    center.y = feet.y + 0.79;
    let position = Isometry::from_parts(Translation::from(center), *body.rotation());
    physics.query_pipeline.intersection_with_shape(&physics.bodies, &physics.colliders,
        &position, &Cuboid::new(Vector::new(0.64, 0.57, 0.96)),
        QueryFilter::default().exclude_sensors().exclude_rigid_body(car.body)).is_none()
}

fn transition_valid(physics: &PhysicsWorld, player: &str, transition: &VehicleTransition) -> bool {
    let Some(car) = physics.vehicles.get(player) else { return false; };
    let Some(body) = physics.bodies.get(car.body) else { return false; };
    let original = Quaternion::new(transition.rotation[3], transition.rotation[0], transition.rotation[1], transition.rotation[2]);
    (*body.translation() - Vector::from(transition.position)).norm() <= 0.16
        && body.rotation().angle_to(&UnitQuaternion::from_quaternion(original)) <= 0.10
        && body.linvel().norm() <= 0.65 && !physics.is_defeated(player)
        && supported_exit(physics, player, transition.side as f32, true)
            .is_some_and(|(feet, _)| (feet - Vector::from(transition.stance)).norm() <= 0.22)
}

impl Hub {
    pub fn walking(&self, id: &str) -> bool { self.walkers.contains_key(id) }
    pub(crate) fn standing_still(&self, id: &str) -> bool {
        self.walkers.get(id).is_some_and(|actor| actor.grounded && actor.speed <= 0.4
            && actor.transition.is_none() && actor.taxi.is_none())
    }
    pub(crate) fn ready_for_kayak(&self, id: &str) -> bool {
        self.walkers.get(id).is_none_or(|actor| actor.grounded && !actor.swimming &&
            actor.grip.is_none() && actor.vault.is_none() && actor.dead_until.is_none() &&
            actor.transition.is_none() && actor.taxi.is_none())
    }
    pub fn feet(&self, id: &str) -> Option<[f32; 3]> {
        self.walkers.get(id).map(|actor| [actor.feet.x, actor.feet.y, actor.feet.z])
    }
    pub(crate) fn regional_recovery(&self, id: &str) -> Option<[f32; 3]> {
        self.walkers.get(id).filter(|actor| !actor.grounded).map(|actor| actor.grounded_at.into())
    }
    /// Interactions use the simulated walker, including the vertical layer.
    /// A client's displayed marker, cached position or parked car is not proof.
    pub fn validate_reach(&self, id: &str, target: [f32; 3], physics: &PhysicsWorld, reach: f32) -> Result<(), &'static str> {
        let actor = self.walkers.get(id).ok_or("Step out of your car to interact.")?;
        if actor.transition.is_some() { return Err("Finish getting in or out of your car first."); }
        if !actor.grounded || actor.swimming || actor.grip.is_some() ||
            actor.vault.is_some() || actor.dead_until.is_some() ||
            physics.is_defeated(id) { return Err("Stand on safe ground to interact."); }
        Self::reach_from(actor.feet, id, target, physics, reach)
    }

    fn reach_from(feet: Vector<f32>, id: &str, target: [f32; 3], physics: &PhysicsWorld, reach: f32) -> Result<(), &'static str> {
        let target = Vector::from(target);
        let delta = feet - target;
        if delta.x.hypot(delta.z) > reach || delta.y.abs() > 1.0 {
            return Err("Move closer on the same level to interact.");
        }
        let mut filter = QueryFilter::default().exclude_sensors();
        if let Some(vehicle) = physics.vehicles.get(id) { filter = filter.exclude_rigid_body(vehicle.body); }
        let support = physics.query_pipeline.cast_ray_and_get_normal(&physics.bodies, &physics.colliders,
            &Ray::new(Point::from(target + Vector::y() * 0.55), -Vector::y()), 1.1, false, filter);
        if support.is_none_or(|(_, hit)| hit.normal.y < 0.68) {
            return Err("This delivery location is unavailable. Try after the route is restored.");
        }
        // Chest/head-height reach permits talking across the authored workshop
        // counter while retaining obstruction by full walls and parked bodies.
        let origin = feet + Vector::y() * 1.4;
        let direction = target + Vector::y() * 1.4 - origin;
        let length = direction.norm();
        if length > 0.1 && physics.query_pipeline.cast_ray(&physics.bodies, &physics.colliders,
            &Ray::new(Point::from(origin), direction / length), length - 0.07, true, filter).is_some() {
            return Err("The interaction is obstructed. Walk around to the clear side.");
        }
        Ok(())
    }

    /// Inactive GE02 fixture census. The physics character controller has no
    /// Rapier body for these walkers. Include every retained logical walker,
    /// even if disconnected, transitioning, airborne or riding a taxi.
    /// Over-inclusion is a conservative hold; this does not predict movement.
    #[cfg(test)]
    pub(crate) fn ge02_test_walker_capsules(&self) -> Vec<(&str, [f32; 3], f32, f32)> {
        let mut result: Vec<_> = self.walkers.iter().map(|(id, actor)| {
            (id.as_str(), [actor.feet.x, actor.feet.y + CENTER, actor.feet.z], HALF_SEGMENT, RADIUS)
        }).collect();
        result.sort_unstable_by(|a, b| a.0.cmp(&b.0));
        result
    }

    /// Frozen-scene logical walker envelope for the inactive GE02 fixture.
    /// Enumerate both readiness decisions at each of the two controller gates
    /// for supported ordinary dry ground walking and ordinary jump takeoff
    /// only. Reject the entire census for unproved movement (including
    /// prospective vault, wall run, active parkour or a respawn),
    /// rather than treating an unsupported actor as stationary.
    /// Valid only for the exact Hub state and immutable collision/query scene
    /// used here. A changed physics scene, new input, vehicle/taxi transition,
    /// or live tick ordering requires a new proof. Not a production tick bound.
    #[cfg(test)]
    pub(crate) fn ge02_test_frozen_walker_bounds(&self, physics: &PhysicsWorld,
        tick: u64) -> anyhow::Result<Vec<(&str, f32)>> {
        let controller = KinematicCharacterController::default();
        let shape = Capsule::new_y(HALF_SEGMENT, RADIUS);
        let dt = SIMULATION_DT;
        let mut result = Vec::with_capacity(self.walkers.len());
        for (id, walker) in &self.walkers {
            anyhow::ensure!(walker.transition.is_none() && walker.taxi.is_none(),
                "GE02 transition/taxi envelope unproven");
            anyhow::ensure!(walker.feet.iter().chain(walker.grounded_at.iter())
                .all(|v| v.is_finite()) && walker.vertical.is_finite()
                && walker.yaw.is_finite()
                && walker.speed.is_finite() && walker.grip_reserve.is_finite()
                && walker.motion.x.is_finite() && walker.motion.z.is_finite()
                && walker.motion.climb_vertical.is_finite() && walker.motion.climb_lateral.is_finite()
                && walker.motion.yaw.is_none_or(f32::is_finite)
                && walker.last_input.is_none_or(|last| last <= tick),
                "GE02 invalid frozen walker input");
            let fresh = walker.last_input.is_some_and(|last| tick - last <= INPUT_TICKS);
            // The current controller can enter a vault, ledge catch, mantle,
            // wall run, swim or checkpoint recovery before the ordinary
            // translation below. Do not certify these paths with its old
            // walking-only equation, even for a distant or disconnected actor.
            anyhow::ensure!(walker.grounded && !walker.swimming && walker.grip.is_none()
                && walker.vault.is_none() && walker.parkour.is_none()
                && walker.dead_until.is_none() && walker.health > 0
                && walker.catch_grace_until.is_none()
                && swimming::wet_surface(physics, walker.feet).is_none()
                && !(fresh && walker.motion.climb),
                "GE02 unsupported current-controller motion envelope");
            let direction = if fresh {
                let intent = Vector::new(walker.motion.x, 0.0, walker.motion.z);
                intent / intent.norm().max(1.0)
            } else { Vector::zeros() };
            let facing = Vector::new(walker.yaw.sin(), 0.0, walker.yaw.cos());
            let jump_edge = fresh && walker.motion.jump != walker.jump;
            // Match the actual vault-first, wall-run-second order without
            // mutating the walker. A sprint jump with neither special takeoff
            // is ordinary only in this frozen scene; airborne motion is held.
            if jump_edge {
                anyhow::ensure!(direction.dot(&facing) <= 0.65 ||
                    vaulting::preview(physics, id, &controller, &shape, walker.feet, direction).is_none(),
                    "GE02 prospective vault envelope unproven");
                anyhow::ensure!(parkour::takeoff_preview(walker, physics, id, direction).is_none(),
                    "GE02 prospective wall-run envelope unproven");
            }
            let initial_vertical = if jump_edge { 5.15 } else { walker.vertical };
            let vertical = (initial_vertical - parkour::GRAVITY * dt).max(-24.0);
            let backwards = direction.norm_squared() > 0.20 && direction.dot(&facing) < -0.65;
            let pace = if backwards {
                if walker.motion.run { BACK_RUN } else { BACK_WALK }
            } else if walker.motion.run { RUN } else { WALK };
            let request = (direction * pace + Vector::y() * vertical) * dt;
            anyhow::ensure!(request.iter().all(|v| v.is_finite()), "GE02 invalid requested translation");
            let prior = walker.feet;
            let pose = Isometry::translation(prior.x, prior.y + CENTER, prior.z);
            let mut travel = 0.0_f32;
            // The first readiness gate can remove horizontal input. The
            // second can remove horizontal controller output. Recovery can
            // subsequently publish the saved support point or the prior point.
            for requested in [request, Vector::new(0.0,request.y,0.0)] {
                let movement = controller.move_shape(dt, &physics.bodies, &physics.colliders,
                    &physics.query_pipeline, &shape, &pose, requested,
                    QueryFilter::default().exclude_sensors(), |_| {});
                let translation = movement.translation;
                anyhow::ensure!(translation.iter().all(|v| v.is_finite()), "GE02 invalid controller translation");
                for delta in [translation, Vector::new(0.0,translation.y,0.0)] {
                    let next = prior + delta;
                    let distance = (next - prior).norm();
                    anyhow::ensure!(distance.is_finite(), "GE02 invalid logical displacement");
                    travel = travel.max(distance);
                    if next.y < walker.grounded_at.y - 18.0 {
                        let recovery = (walker.grounded_at - prior).norm();
                        anyhow::ensure!(recovery.is_finite(), "GE02 invalid recovery displacement");
                        travel = travel.max(recovery);
                    }
                }
            }
            // Margin for floating-point subtraction of world-space positions.
            let bound = travel + 0.0001;
            anyhow::ensure!(bound.is_finite(), "GE02 invalid logical travel envelope");
            result.push((id.as_str(), bound));
        }
        result.sort_unstable_by(|a,b| a.0.cmp(b.0));
        Ok(result)
    }

    #[cfg(test)]
    pub(crate) fn place_test_walker(&mut self, id: &str, feet: [f32; 3], grounded: bool) {
        let feet = Vector::from(feet);
        self.walkers.insert(id.into(), Walker { feet, grounded_at: feet, yaw: 0.0, vertical: 0.0,
            speed: 0.0, grounded, swimming:false, grip:None, vault:None, parkour:None, grip_reserve:climbing::GRIP_SECONDS,
            fall_ticks:0,caught_this_fall:false,catch_grace_until:None,catch_lockout_until:0,
                health:fall_damage::HUMAN_MAX_HEALTH,
            deaths:0, dead_until:None, checkpoint:feet, safe_stand_ticks:0,
            motion: Motion::default(), last_input: None, jump: 0, transition: None, taxi: None });
    }
    #[cfg(test)]
    pub(crate) fn set_test_walker_recovery(&mut self, id: &str, feet: [f32; 3]) {
        self.walkers.get_mut(id).unwrap().grounded_at = feet.into();
    }
    pub fn remove(&mut self, id: &str) {
        self.greetings.clear_actor(id);
        self.walkers.remove(id);
    }
    pub fn suspend(&mut self, id: &str) {
        self.greetings.clear_actor(id);
        if let Some(walker) = self.walkers.get_mut(id) {
            walker.last_input = None;
            walker.motion = Motion::default();
            walker.parkour = None;
            if walker.vault.take().is_some() {
                walker.grounded=false;
                walker.vertical=-0.15;
            }
            walker.transition = None;
        }
    }
    pub(crate) fn clear_regional_intent(&mut self, id: &str) {
        if let Some(walker) = self.walkers.get_mut(id) {
            walker.last_input = None;
            walker.motion = Motion::default();
            walker.speed = 0.0;
        }
    }
    pub fn resume(&mut self, old: &str, new: &str) {
        self.greetings.clear_actor(old);
        self.greetings.clear_actor(new);
        if let Some(mut walker) = self.walkers.remove(old) {
            walker.last_input = None;
            walker.motion = Motion::default();
            walker.jump = 0;
            walker.parkour = None;
            if walker.vault.take().is_some() {
                walker.grounded=false;
                walker.vertical=-0.15;
            }
            walker.transition = None;
            self.walkers.insert(new.into(), walker);
        }
    }

    pub fn input(&mut self, id: &str, mut motion: Motion, tick: u64) {
        if !motion.x.is_finite() || !motion.z.is_finite() ||
            !motion.climb_vertical.is_finite() || !motion.climb_lateral.is_finite() ||
            motion.yaw.is_some_and(|yaw| !yaw.is_finite()) { return; }
        if let Some(actor) = self.walkers.get_mut(id) {
            if actor.vault.is_some() || actor.transition.is_some() || actor.dead_until.is_some() ||
                actor.taxi.as_ref().is_some_and(taxi::Ride::riding) { return; }
            motion.x = motion.x.clamp(-1.0, 1.0);
            motion.z = motion.z.clamp(-1.0, 1.0);
            // Holding Jump with no stick input is an intentional ledge hang.
            // The server, not these analog axes, chooses the actual wall normal.
            motion.climb_vertical=motion.climb_vertical.clamp(-1.0,1.0);
            motion.climb_lateral=motion.climb_lateral.clamp(-1.0,1.0);
            motion.yaw = motion.yaw.map(|yaw| yaw.sin().atan2(yaw.cos()));
            let greeting = motion.greeting.take();
            actor.motion = motion;
            actor.last_input = Some(tick);
            if let Some(request) = greeting {
                self.greetings.request(id, request, tick, &self.walkers);
            }
        }
    }

    #[cfg(test)]
    pub fn interact(&mut self, id: &str, target: Option<&str>, model: &str, tick: u64, physics: &mut PhysicsWorld) -> Result<(), &'static str> {
        self.interact_with_readiness(id, target, model, tick, physics, |_, _, _| true)
    }

    pub(crate) fn interact_with_readiness(&mut self, id: &str, target: Option<&str>, model: &str, tick: u64,
        physics: &mut PhysicsWorld, mut permitted: impl FnMut([f32; 3], [f32; 3], f32) -> bool) -> Result<(), &'static str> {
        if self.in_taxi(id) { return Err("Finish your taxi ride first."); }
        if physics.is_defeated(id) { return Err("Wait for your car to recover."); }
        let vehicle = physics.vehicles.get(id).ok_or("Spawn your car first.")?;
        let body = physics.bodies.get(vehicle.body).ok_or("The car is unavailable.")?;
        if body.linvel().norm() > 1.0 || (body.rotation() * Vector::y()).y < 0.8 {
            return Err("Stop your car on its wheels first.");
        }
        let animated = ANIMATED_VEHICLES.contains(&model);
        if animated && (body.linvel().norm() > 0.25 || body.angvel().norm() > 0.25) {
            return Err("Let your car settle before opening its door.");
        }
        if matches!(target, Some("hood_tie" | "hood_toss")) {
            // These requests name a procedure, never a client-selected vehicle,
            // hinge angle or position. Remain on foot after either operation.
            let actor = self.walkers.get(id).ok_or("Step out and approach the hood first.")?;
            if !actor.grounded || actor.transition.is_some() || actor.taxi.is_some() {
                return Err("Stand on the ground beside the hood first.");
            }
            if vehicle.config.road_hull.is_none() || vehicle.yard_custody || vehicle.carried_by.is_some()
                || !body.is_enabled() || body.linvel().norm() > 0.25 || body.angvel().norm() > 0.25 {
                return Err("Park your car on its wheels before handling the hood.");
            }
            let latch = *body.translation() + body.rotation() * Vector::new(0., 0., 1.8);
            let delta = actor.feet - latch;
            if delta.x.hypot(delta.z) > 1.7 || delta.y.abs() > 1.2 {
                return Err("Stand near the front of your car on the same level.");
            }
            if !permitted(actor.feet.into(), latch.into(), RADIUS) {
                return Err("Wait for this area to finish loading.");
            }
            let origin = actor.feet + Vector::y() * 1.05;
            let reach = latch + Vector::y() * 0.15 - origin;
            let length = reach.norm();
            if length > 0.1 && physics.query_pipeline.cast_ray(&physics.bodies, &physics.colliders,
                &Ray::new(Point::from(origin), reach / length), length - 0.05, true,
                QueryFilter::default().exclude_sensors().exclude_rigid_body(vehicle.body)).is_some() {
                return Err("Move around the obstruction to reach your hood.");
            }
            let health = physics.vehicle_health.get_mut(id).ok_or("Your car is unavailable.")?;
            return health.road_wear.hood.handle(&mut health.road_parts, target == Some("hood_tie"));
        }
        let entering = self.walkers.contains_key(id);
        let mut chosen = None;
        if let Some(actor) = self.walkers.get(id) {
            if actor.transition.is_some() { return Err("Finish getting in or out of your car first."); }
            if target != Some(id) { return Err("Select your parked car."); }
            let nearby = [1.0, -1.0].into_iter().any(|side| {
                let door = *body.translation() + body.rotation() * Vector::new(
                    side * (vehicle.config.chassis_half_extents[0] + 0.12), 0.0, -0.18);
                let delta = actor.feet - door;
                if delta.x.hypot(delta.z) >= 1.65 || delta.y.abs() >= 1.25 { return false; }
                let origin = actor.feet + Vector::y() * 0.68;
                let reach = door - origin;
                let distance = reach.norm();
                let reachable = distance < 0.1 || physics.query_pipeline.cast_ray(&physics.bodies, &physics.colliders,
                    &Ray::new(Point::from(origin), reach / distance), distance - 0.07, true,
                    QueryFilter::default().exclude_sensors().exclude_rigid_body(vehicle.body)).is_none();
                if !reachable { return false; }
                if animated {
                    let Some((feet, yaw)) = supported_exit(physics, id, side, true) else { return false; };
                    let path = feet - actor.feet;
                    // A short unobstructed approach keeps the choreography on
                    // the same supported side of the car and vertical layer.
                    if path.x.hypot(path.z) > 1.45 || path.y.abs() > 0.18 { return false; }
                    let capsule = Capsule::new_y(HALF_SEGMENT, RADIUS);
                    let at = actor.feet;
                    if physics.query_pipeline.cast_shape(&physics.bodies, &physics.colliders,
                        &Isometry::translation(at.x, at.y + CENTER, at.z), &path, &capsule,
                        ShapeCastOptions { max_time_of_impact: 1.0, stop_at_penetration: false, ..Default::default() },
                        QueryFilter::default().exclude_sensors()).is_some() { return false; }
                    chosen = Some((side, feet, yaw));
                }
                true
            });
            if !actor.grounded || actor.swimming || actor.grip.is_some() ||
            actor.vault.is_some() || actor.dead_until.is_some() ||
                !nearby { return Err("Stand beside your car door."); }
            let endpoint = chosen.as_ref().map(|(_, feet, _)| *feet).unwrap_or(*body.translation());
            if !permitted(actor.feet.into(), endpoint.into(), RADIUS) { return Err("Wait for this area to finish loading."); }
            if !animated { self.remove(id); }
        } else {
            chosen = [1.0, -1.0].into_iter().find_map(|side| supported_exit(physics, id, side, animated)
                .filter(|(feet, _)| self.walkers.iter().all(|(other, actor)| other == id
                    || (actor.feet - *feet).norm() > 0.75)
                    && permitted((*body.translation()).into(), (*feet).into(), RADIUS))
                .map(|(feet, yaw)| (side, feet, yaw)));
            let (side, feet, yaw) = chosen.ok_or("No clear ground beside your car door.")?;
            self.walkers.insert(id.into(), Walker { feet, grounded_at: feet, yaw, vertical: 0.0,
                speed: 0.0, grounded: true, swimming:false, grip:None, vault:None, parkour:None, grip_reserve:climbing::GRIP_SECONDS,
                fall_ticks:0,caught_this_fall:false,catch_grace_until:None,catch_lockout_until:0,
                health:fall_damage::HUMAN_MAX_HEALTH,
                deaths:0, dead_until:None, checkpoint:feet, safe_stand_ticks:0,
                motion: Motion::default(), last_input: None, jump: 0, transition: None, taxi: None });
            if animated { self.walkers.get_mut(id).unwrap().yaw = yaw - side * 0.59; }
        }
        if animated {
            let (side, stance, yaw) = chosen.ok_or("No clear ground beside your car door.")?;
            self.transition_id = self.transition_id.saturating_add(1);
            let rotation = body.rotation().quaternion();
            let transition = VehicleTransition {
                id: self.transition_id, kind: if entering { "enter" } else { "exit" }, vehicle: model.into(),
                side: side as i8, start_tick: tick, duration_ticks: if entering { ENTER_TICKS } else { EXIT_TICKS },
                position: [body.translation().x, body.translation().y, body.translation().z],
                rotation: [rotation.i, rotation.j, rotation.k, rotation.w],
                stance: [stance.x, stance.y, stance.z], yaw: yaw - side * 0.59,
            };
            let actor = self.walkers.get_mut(id).unwrap();
            actor.transition = Some(transition);
            actor.motion = Motion::default(); actor.last_input = None; actor.speed = 0.0; actor.vertical = 0.0;
        }
        if let Some(walker) = self.walkers.get_mut(id) { walker.taxi = None; }
        park(physics, id);
        Ok(())
    }

    #[cfg(test)]
    pub fn step(&mut self, physics: &PhysicsWorld, tick: u64) {
        self.step_with_readiness(physics, tick, |_, _, _, _| true);
    }

    pub(crate) fn step_with_readiness(&mut self, physics: &PhysicsWorld, tick: u64,
        mut permitted: impl FnMut(&str, [f32; 3], [f32; 3], f32) -> bool) {
        if self.walkers.is_empty() { return; }
        let controller = KinematicCharacterController::default();
        let shape = Capsule::new_y(HALF_SEGMENT, RADIUS);
        let dt = SIMULATION_DT;
        let mut entered = Vec::new();
        for (id, walker) in &mut self.walkers {
            if let Some(until)=walker.dead_until {
                walker.speed=0.0;
                walker.motion=Motion::default();
                if tick<until {continue}
                // Death is a real, bounded consequence; only a supported dry
                // checkpoint (or safe car-side stance) can end recovery.
                let home=if fall_damage::checkpoint_safe(physics,id,walker.checkpoint) {
                    Some(walker.checkpoint)
                } else {
                    [1.0,-1.0].into_iter().find_map(|side|
                        supported_exit(physics,id,side,false).map(|(feet,_)|feet))
                };
                let Some(home)=home else {
                    walker.dead_until=Some(tick.saturating_add(60));
                    continue;
                };
                if !permitted(id, walker.feet.into(), home.into(), RADIUS) {
                    walker.speed = 0.0;
                    continue;
                }
                // Checkpoints include a small clearance above the floor.
                // Settle it with the normal capsule sweep before publishing
                // grounded, so the next tick cannot synthesize a second fall.
                let settle = controller.move_shape(dt, &physics.bodies, &physics.colliders,
                    &physics.query_pipeline, &shape,
                    &Isometry::translation(home.x, home.y + CENTER, home.z),
                    -Vector::y() * 0.22, QueryFilter::default().exclude_sensors(), |_| {});
                if !settle.grounded {
                    walker.dead_until = Some(tick.saturating_add(60));
                    continue;
                }
                let home = home + settle.translation;
                walker.feet=home;
                walker.grounded_at=home;
                walker.checkpoint=home;
                walker.grounded=true;
                walker.swimming=false;
                walker.grip=None;
                walker.vault=None;
                walker.parkour=None;
                walker.grip_reserve=climbing::GRIP_SECONDS;
                walker.fall_ticks=0;
                walker.caught_this_fall=false;
                walker.catch_grace_until=None;
                walker.catch_lockout_until=tick;
                walker.health=fall_damage::HUMAN_MAX_HEALTH;
                walker.vertical=0.0;
                walker.dead_until=None;
                walker.safe_stand_ticks=0;
                walker.last_input=None;
                // Require fresh controls after respawn; held old buttons
                // cannot repeat the climb or walk back off the same ledge.
                continue;
            }
            if let Some(plan)=walker.vault {
                // No client input can skip or accelerate this scripted
                // obstacle crossing. Rapier still checks collisions each tick.
                let (step,updated)=vaulting::advance(physics,id,&controller,
                    &shape,walker.feet,plan);
                match step {
                    vaulting::VaultStep::Moving(feet)=>{
                        if !permitted(id, walker.feet.into(), feet.into(), RADIUS) {
                            walker.speed = 0.0;
                            continue;
                        }
                        walker.feet=feet;
                        walker.vault=Some(updated);
                        walker.grounded=false;
                        walker.vertical=0.0;
                        walker.speed=vaulting::VAULT_SPEED;
                        continue;
                    }
                    vaulting::VaultStep::Landed(feet)=>{
                        if !permitted(id, walker.feet.into(), feet.into(), RADIUS) {
                            walker.speed = 0.0;
                            continue;
                        }
                        walker.feet=feet;
                        walker.grounded_at=feet;
                        walker.vault=None;
                        walker.grounded=true;
                        walker.swimming=false;
                        walker.vertical=0.0;
                        walker.speed=0.0;
                        walker.safe_stand_ticks=0;
                        walker.fall_ticks=0;
                        walker.last_input=None;
                        // Real ground support has been rechecked, but the
                        // ordinary stable-checkpoint rule still applies.
                        continue;
                    }
                    vaulting::VaultStep::Blocked=>{
                        // A new obstruction or removed platform ends the
                        // vault in a real fall, not a position reset.
                        walker.vault=None;
                        walker.grounded=false;
                        walker.vertical=-0.15;
                        walker.speed=0.0;
                    }
                }
            }
            if walker.taxi.as_ref().is_some_and(taxi::Ride::riding) { continue; }
            if let Some(transition) = &walker.transition {
                if !transition_valid(physics, id, transition) {
                    walker.transition = None;
                    walker.motion = Motion::default(); walker.last_input = None;
                } else if tick.saturating_sub(transition.start_tick) >= transition.duration_ticks {
                    if transition.kind == "enter" { entered.push(id.clone()); }
                    walker.transition = None;
                } else { continue; }
            }
            let fresh = walker.last_input.is_some_and(|last| tick.saturating_sub(last) <= INPUT_TICKS);
            let direction = if fresh {
                let intent = Vector::new(walker.motion.x, 0.0, walker.motion.z);
                intent / intent.norm().max(1.0)
            } else { Vector::zeros() };
            // One short, automatic ledge assist is available during the first
            // moments of an actual fall. It requires a real static wall AND a
            // fully supported roof within hand reach. A cliff-height drop,
            // deliberate release, exhaustion, or recent respawn is not saved.
            if !walker.grounded && !walker.swimming && walker.grip.is_none() && walker.parkour.is_none() &&
                walker.vertical <= -ledge_catch::MIN_CATCH_SPEED {
                walker.fall_ticks=walker.fall_ticks.saturating_add(1);
                let falling_speed=-walker.vertical;
                let locked=tick<walker.catch_lockout_until;
                if ledge_catch::eligible(falling_speed,walker.fall_ticks,
                    walker.grip_reserve,walker.caught_this_fall,locked) {
                    let forward=if fresh && direction.norm_squared()>0.20 {
                        direction
                    } else {
                        Vector::new(walker.yaw.sin(),0.0,walker.yaw.cos())
                    };
                    if let Some((normal, handhold))=ledge_catch::nearby_ledge(physics,id,
                        walker.feet,forward,&shape) {
                        walker.grip_reserve=(walker.grip_reserve-
                            ledge_catch::CATCH_COST).max(0.0);
                        walker.grip=Some(climbing::Grip{
                            normal,remaining:walker.grip_reserve,
                            mode:climbing::GripMode::Hanging,
                            hang_ticks:0,lateral:0.0,corner:None,inner:None,
                            corner_retry:0,handhold:Some(handhold),
                        });
                        walker.catch_grace_until=Some(tick.saturating_add(
                            ledge_catch::REACTION_TICKS));
                        walker.caught_this_fall=true;
                        walker.fall_ticks=0;
                        walker.vertical=0.0;
                        walker.speed=0.0;
                        walker.jump=walker.motion.jump;
                        walker.yaw=(-normal.x).atan2(-normal.z);
                        // This is a genuine stationary grip, not a positional
                        // correction or escape from solid-ground fall damage.
                        continue;
                    }
                }
            } else if walker.grounded || walker.swimming {
                walker.fall_ticks=0;
            }
            // Grip is held independently of movement, so a player can hang
            // under a lip without drifting, and shimmy along the wall.
            if walker.grip.is_none() && walker.parkour.is_none() && fresh && walker.motion.climb &&
                // Older cached clients sent only world-space motion.
                // Preserve their forward wall grip without trusting a height.
                (walker.motion.climb_vertical>0.25 ||
                    (walker.motion.climb_vertical.abs()<0.05 &&
                        direction.norm_squared()>0.25)) &&
                walker.grip_reserve>0.0 &&
                // A deliberate drop or missed automatic catch cannot restart
                // an endless sequence of manual wall grabs mid-fall.
                (walker.swimming || (!walker.caught_this_fall &&
                    tick>=walker.catch_lockout_until)) &&
                (walker.vertical> -5.0 || walker.swimming) &&
                direction.norm_squared()>0.25 {
                if let Some(normal)=climbing::contact(physics,id,walker.feet,direction) {
                    walker.grip=Some(climbing::Grip {
                        normal, remaining:walker.grip_reserve,
                        mode:climbing::GripMode::Ascending,hang_ticks:0,lateral:0.0,
                        corner:None,inner:None,corner_retry:0,handhold:None,
                    });
                    walker.swimming=false;
                    walker.grounded=false;
                    walker.vertical=0.0;
                    walker.jump=walker.motion.jump;
                    walker.yaw=(-normal.x).atan2(-normal.z);
                }
            }
            // An approved corner is a short series of collision-swept
            // movements, not an instant position/rotation change. A released
            // grip or a blocked new wall returns to ordinary fall physics.
            if let Some(mut grip)=walker.grip.filter(|grip|grip.corner.is_some()) {
                let corner=grip.corner.unwrap();
                let held=fresh && walker.motion.climb &&
                    walker.motion.climb_lateral*corner.sign()>0.35 &&
                    grip.remaining>0.0;
                if held {
                    let (motion,next_corner)=climbing::advance_corner(physics,id,
                        &controller,&shape,walker.feet,corner);
                    match motion {
                        climbing::CornerStep::Moving(next,facing) => {
                            grip.corner=Some(next_corner);
                            grip.lateral=corner.sign()*climbing::SHIMMY_SPEED;
                            grip.remaining=(grip.remaining-dt*1.5).max(0.0);
                            walker.grip_reserve=grip.remaining;
                            if grip.remaining>0.0 {
                                if !permitted(id, walker.feet.into(), next.into(), RADIUS) {
                                    walker.speed = 0.0;
                                    continue;
                                }
                                walker.feet=next;
                                walker.grip=Some(grip);
                                walker.grounded=false;
                                walker.swimming=false;
                                walker.vertical=0.0;
                                walker.speed=climbing::SHIMMY_SPEED;
                                walker.yaw=(-facing.x).atan2(-facing.z);
                                continue;
                            }
                        }
                        climbing::CornerStep::Finished(next,normal,mode) => {
                            grip.corner=None;
                            grip.mode=mode;
                            grip.normal=normal;
                            grip.hang_ticks=0;
                            grip.lateral=0.0;
                            if !permitted(id, walker.feet.into(), next.into(), RADIUS) {
                                walker.speed = 0.0;
                                continue;
                            }
                            walker.feet=next;
                            walker.grip=Some(grip);
                            walker.grounded=false;
                            walker.swimming=false;
                            walker.vertical=0.0;
                            walker.speed=0.0;
                            walker.yaw=(-normal.x).atan2(-normal.z);
                            continue;
                        }
                        climbing::CornerStep::Blocked => {}
                    }
                }
                walker.grip=None;
                walker.catch_grace_until=None;
                walker.caught_this_fall=true;
                walker.catch_lockout_until=tick.saturating_add(ledge_catch::RELEASE_LOCKOUT_TICKS);
                walker.vertical=-0.15;
            }
            // A concave corner remains supported by *two* colliding wall
            // faces. The character rotates in place over verified ticks,
            // rather than cutting through the inner wall to turn 90°.
            if let Some(mut grip)=walker.grip.filter(|grip|grip.inner.is_some()) {
                let turn=grip.inner.unwrap();
                let held=fresh && walker.motion.climb &&
                    walker.motion.climb_lateral*turn.direction()>0.35 &&
                    grip.remaining>0.0;
                if held {
                    let (motion,updated)=surface_follow::advance_inner(physics,id,&shape,
                        walker.feet,turn);
                    match motion {
                        surface_follow::InnerStep::Turning(normal)=>{
                            grip.inner=Some(updated);
                            grip.remaining=(grip.remaining-dt*1.35).max(0.0);
                            walker.grip_reserve=grip.remaining;
                            if grip.remaining>0.0 {
                                walker.grip=Some(grip);
                                walker.grounded=false;
                                walker.swimming=false;
                                walker.vertical=0.0;
                                walker.speed=0.0;
                                walker.yaw=(-normal.x).atan2(-normal.z);
                                continue;
                            }
                        }
                        surface_follow::InnerStep::Complete(normal,mode)=>{
                            grip.inner=None;
                            grip.mode=mode;
                            grip.normal=normal;
                            grip.hang_ticks=0;
                            grip.lateral=0.0;
                            walker.grip=Some(grip);
                            walker.grounded=false;
                            walker.swimming=false;
                            walker.vertical=0.0;
                            walker.speed=0.0;
                            walker.yaw=(-normal.x).atan2(-normal.z);
                            continue;
                        }
                        surface_follow::InnerStep::Broken=>{}
                    }
                }
                // An interrupted pivot ends the grip. The human really
                // falls; the fall-damage and swimming pipelines still decide
                // what happens at the bottom.
                walker.grip=None;
                walker.catch_grace_until=None;
                walker.caught_this_fall=true;
                walker.catch_lockout_until=tick.saturating_add(ledge_catch::RELEASE_LOCKOUT_TICKS);
                walker.vertical=-0.15;
            }
            if fresh && walker.grip.is_some() && tick % 3 == 0 {
                parkour::try_leap(walker, physics, id, &shape, &controller);
            }
            if let Some(mut grip)=walker.grip {
                grip.corner_retry=grip.corner_retry.saturating_sub(1);
                let held=fresh && walker.motion.climb;
                if held {walker.catch_grace_until=None;}
                let assisted=walker.catch_grace_until.is_some_and(|until|tick<=until);
                if (held || assisted) && grip.remaining>0.0 &&
                    let Some(front) = climbing::hand_distance(physics, id, walker.feet, grip.normal) {
                    let prior_feet = walker.feet;
                    let prior_normal = grip.normal;
                    let forward=-grip.normal;
                    let legacy=direction.dot(&forward);
                    let up=if walker.motion.climb_vertical.abs()>0.05 {
                        walker.motion.climb_vertical
                    } else if legacy.abs()>0.50 {legacy} else {0.0};
                    let sideways=walker.motion.climb_lateral;
                    let top=climbing::mantle(physics,id,walker.feet,forward,&shape);
                    // Reaching the top first enters a deliberate hanging pose;
                    // sustained forward input may pull up after ~0.37 seconds.
                    if grip.mode==climbing::GripMode::Ascending && top.is_some() && up>0.1 {
                        grip.mode=climbing::GripMode::Hanging;
                        grip.hang_ticks=0;
                    }
                    grip.hang_ticks=grip.hang_ticks.saturating_add(1);
                    grip.remaining=(grip.remaining-dt*
                        if walker.motion.run {1.65} else if grip.mode==climbing::GripMode::Hanging {0.75} else {1.0})
                        .max(0.0);
                    walker.grip_reserve=grip.remaining;
                    if held && climbing::can_pull_up(grip.mode,grip.hang_ticks,up) {
                        if let Some(landing)=top {
                            if !permitted(id, walker.feet.into(), landing.into(), RADIUS) {
                                walker.speed = 0.0;
                                continue;
                            }
                            walker.feet=landing;
                            walker.grounded_at=landing;
                            walker.grounded=true;
                            walker.swimming=false;
                            walker.grip=None;
                            walker.vertical=0.0;
                            walker.speed=0.0;
                            walker.safe_stand_ticks=0;
                            continue;
                        }
                    }
                    if up < -0.2 {
                        // Downclimb uses the same collision capsule, never a
                        // free-standing downward teleport.
                        let next=climbing::descend(physics,id,&controller,&shape,
                            walker.feet,dt,walker.motion.run);
                        if !permitted(id, walker.feet.into(), next.into(), RADIUS) {
                            walker.speed = 0.0;
                            continue;
                        }
                        walker.feet=next;
                        if swimming::wet_surface(physics,next).is_some() {
                            walker.grip=None;
                            walker.swimming=true;
                            walker.grounded=false;
                            walker.vertical=0.0;
                            walker.speed=0.0;
                            continue;
                        }
                        if climbing::walkable_contact(physics,id,next) {
                            walker.grip=None;
                            walker.grounded=true;
                            walker.grounded_at=next;
                            walker.vertical=0.0;
                            walker.speed=0.0;
                            walker.safe_stand_ticks=0;
                            continue;
                        }
                        grip.mode=climbing::GripMode::Ascending;
                        grip.hang_ticks=0;
                        grip.lateral=0.0;
                    } else if sideways.abs()>0.12 {
                        // In a narrow inner corner the capsule will hit the
                        // perpendicular wall *before* its hands lose the old
                        // wall. Start a dual-handhold pivot while both faces
                        // remain reachable, not after the body is too close.
                        let inside=if grip.corner_retry==0 {
                            surface_follow::plan_inner(physics,id,&shape,walker.feet,
                                grip.normal,sideways,grip.mode)
                        } else {None};
                        if let Some(inner)=inside {
                            grip.inner=Some(inner);
                            grip.mode=climbing::GripMode::Cornering;
                            grip.hang_ticks=0;
                            grip.lateral=sideways.signum()*climbing::SHIMMY_SPEED;
                            grip.corner_retry=20;
                        } else {
                        // Gradual normals on a curved facade can change at
                        // every contact point. Prefer real small-angle face
                        // following before trying a hard right-angle corner.
                        let (next,normal,velocity)=
                            if let Some((next,normal,velocity))=
                                surface_follow::follow_curve(physics,id,&controller,
                                    &shape,walker.feet,grip.normal,sideways,dt) {
                                (next,normal,velocity)
                            } else {
                                let (next,velocity)=climbing::shimmy(physics,id,
                                    &controller,&shape,walker.feet,grip.normal,
                                    sideways,dt);
                                (next,grip.normal,velocity)
                            };
                        if !permitted(id, walker.feet.into(), next.into(), RADIUS) {
                            walker.speed = 0.0;
                            continue;
                        }
                        walker.feet=next;
                        grip.normal=normal;
                        grip.lateral=velocity;
                        walker.speed=velocity.abs();
                        if velocity.abs()<0.05 && grip.corner_retry==0 {
                            grip.corner_retry=20;
                            if let Some(inner)=surface_follow::plan_inner(physics,id,&shape,
                                walker.feet,grip.normal,sideways,grip.mode) {
                                grip.inner=Some(inner);
                                grip.mode=climbing::GripMode::Cornering;
                                grip.hang_ticks=0;
                                grip.lateral=sideways.signum()*climbing::SHIMMY_SPEED;
                            } else if let Some(corner)=climbing::plan_corner(
                                physics,id,&controller,&shape,walker.feet,
                                grip.normal,sideways,grip.mode) {
                                grip.corner=Some(corner);
                                grip.mode=climbing::GripMode::Cornering;
                                grip.hang_ticks=0;
                                grip.lateral=sideways.signum()*climbing::SHIMMY_SPEED;
                            }
                        }
                        }
                    } else if up>0.2 && grip.mode==climbing::GripMode::Ascending {
                        if climbing::contact(physics,id,walker.feet,forward).is_some() {
                            let next=climbing::ascend(physics,id,&controller,&shape,
                                walker.feet,grip.normal,dt,walker.motion.run);
                            if !permitted(id, walker.feet.into(), next.into(), RADIUS) {
                                walker.speed = 0.0;
                                continue;
                            }
                            walker.feet=next;
                        } else if top.is_some() {
                            grip.mode=climbing::GripMode::Hanging;
                            grip.hang_ticks=0;
                        } else {
                            // A wall ends with no supported ledge: release
                            // into actual gravity rather than hovering.
                            grip.remaining=0.0;
                        }
                        grip.lateral=0.0;
                        walker.speed=0.0;
                    } else {
                        grip.lateral=0.0;
                        walker.speed=0.0;
                    }
                    if grip.remaining>0.0 {
                        grip.handhold = match grip.mode {
                            climbing::GripMode::Cornering => None,
                            _ => {
                                // Reuse the measured plane during this tick's tiny swept step.
                                let distance = front + (walker.feet - prior_feet).dot(&prior_normal);
                                let landing = top.filter(|_| grip.mode == climbing::GripMode::Hanging);
                                Some(climbing::Handhold::measured(distance.clamp(0.0, 0.85), landing, walker.feet))
                            }
                        };
                        walker.grip=Some(grip);
                        walker.grounded=false;
                        walker.vertical=0.0;
                        walker.swimming=false;
                        // Shimming turns the *hands*, not the character's
                        // torso away from the wall.
                        walker.yaw=forward.x.atan2(forward.z);
                        continue;
                    }
                }
                // Releasing Jump, exhausting grip, or losing the real wall
                // resumes gravity. The next dry impact can cause fall damage.
                walker.grip=None;
                walker.catch_grace_until=None;
                walker.caught_this_fall=true;
                walker.catch_lockout_until=tick.saturating_add(ledge_catch::RELEASE_LOCKOUT_TICKS);
                walker.vertical=-0.15;
            }
            // Water is an authored, non-solid region. If the capsule reaches
            // it, switch to buoyant human movement instead of the 18 m fall
            // reset that would repeatedly drop the player from the same edge.
            if walker.swimming {
                if let Some(surface)=swimming::wet_surface(physics,walker.feet) {
                    if let Some(land)=swimming::shore_exit(physics,id,walker.feet,direction,surface,&shape) {
                        if !permitted(id, walker.feet.into(), land.into(), RADIUS) {
                            walker.speed = 0.0;
                            continue;
                        }
                        walker.feet=land;
                        walker.grounded_at=land;
                        walker.swimming=false;
                        walker.grounded=true;
                        walker.vertical=0.;
                        walker.speed=0.;
                        if fresh && let Some(yaw)=walker.motion.yaw { walker.yaw=yaw; }
                        else if direction.norm_squared()>0.01 {walker.yaw=direction.x.atan2(direction.z);}
                        continue;
                    }
                    // Treading water rests the arms, so a tired swimmer
                    // can try the canal wall again instead of being trapped.
                    // A climber cannot refill stamina by releasing mid-air.
                    if direction.norm_squared()<0.02 {
                        walker.grip_reserve=(walker.grip_reserve+dt*2.5)
                            .min(climbing::GRIP_SECONDS);
                    }
                    let (feet,speed)=swimming::paddle(physics,id,&controller,&shape,
                        walker.feet,surface,direction,walker.motion.run,dt);
                    if !permitted(id, walker.feet.into(), feet.into(), RADIUS) {
                        walker.speed = 0.0;
                        continue;
                    }
                    walker.feet=feet;
                    walker.grounded=false;
                    walker.vertical=0.;
                    walker.speed=speed;
                    if fresh && let Some(yaw)=walker.motion.yaw { walker.yaw=yaw; }
                    else if direction.norm_squared()>0.01 {walker.yaw=direction.x.atan2(direction.z);}
                    continue;
                }
                walker.swimming=false;
                walker.vertical=0.;
            }
            let jump_edge = fresh && walker.motion.jump != walker.jump;
            if walker.motion.jump != walker.jump {
                walker.jump=walker.motion.jump;
                if fresh && walker.grounded && !walker.swimming {
                    // Normal Jump remains unchanged when there is no real
                    // low rail/fence and supported landing.
                    let facing=Vector::new(walker.yaw.sin(),0.0,walker.yaw.cos());
                    if direction.dot(&facing)>0.65 {
                        if let Some(plan)=vaulting::preview(physics,id,&controller,
                            &shape,walker.feet,direction) {
                            walker.vault=Some(plan);
                            walker.grounded=false;
                            walker.vertical=0.0;
                            walker.speed=0.0;
                            walker.catch_grace_until=None;
                            continue;
                        }
                    }
                    parkour::takeoff(walker, physics, id, direction);
                    walker.vertical=5.15;
                    walker.grounded=false;
                }
            }

            let facing=Vector::new(walker.yaw.sin(),0.0,walker.yaw.cos());
            let backwards=direction.norm_squared()>0.20 &&
                direction.dot(&facing) < -0.65;
            let pace=if backwards {
                if walker.motion.run {BACK_RUN} else {BACK_WALK}
            } else if walker.motion.run {RUN} else {WALK};
            let (velocity, gravity) = parkour::advance(walker, physics, id, fresh,
                jump_edge, direction).unwrap_or((direction * pace, parkour::GRAVITY));
            walker.vertical = (walker.vertical - gravity * dt).max(-24.0);
            let wanted = (velocity + Vector::y() * walker.vertical) * dt;
            let prior = walker.feet;
            let fall_speed=(-walker.vertical).max(0.0);
            let was_grounded=walker.grounded;
            let mut requested = wanted;
            if !permitted(id, prior.into(), (prior + requested).into(), RADIUS) {
                requested.x = 0.0; requested.z = 0.0;
            }
            let position = Isometry::translation(prior.x, prior.y + CENTER, prior.z);
            let movement = controller.move_shape(dt, &physics.bodies, &physics.colliders, &physics.query_pipeline,
                &shape, &position, requested,
                QueryFilter::default().exclude_sensors(), |_| {});
            let mut translation = movement.translation;
            if !permitted(id, prior.into(), (prior + translation).into(), RADIUS) {
                translation.x = 0.0; translation.z = 0.0;
            }
            walker.feet += translation;
            // The controller can briefly lose contact on level ground or at
            // vault touchdown. Its default skin is 1% of capsule height.
            // Confirm support at the soles without moving the actor or
            // granting a new ground contact to an airborne player.
            let soles = walker.feet - Vector::y() * (0.01 * 2.0 * CENTER);
            walker.grounded = movement.grounded || (was_grounded && walker.vertical <= 0.0 &&
                climbing::walkable_contact(physics, id, soles));
            let in_water=swimming::wet_surface(physics,walker.feet).is_some();
            if in_water {
                walker.swimming=true;
                walker.grounded=false;
                walker.fall_ticks=0;
                walker.catch_grace_until=None;
                walker.vertical=0.0; // water is never a solid-ground fall impact
                walker.safe_stand_ticks=0;
            } else if walker.grounded {
                if !was_grounded {
                    let impact=fall_damage::fall_damage(fall_speed);
                    if impact>0 {
                        walker.health=walker.health.saturating_sub(impact);
                        if walker.health==0 {
                            walker.deaths=walker.deaths.saturating_add(1);
                            walker.dead_until=Some(tick.saturating_add(fall_damage::HUMAN_DEATH_TICKS));
                            walker.motion=Motion::default();
                            walker.last_input=None;
                            walker.grip=None;
                        }
                    }
                }
                walker.grounded_at=walker.feet;
                if walker.vertical < 0.0 { walker.vertical = 0.0; }
                if walker.dead_until.is_none() &&
                    fall_damage::checkpoint_safe(physics,id,walker.feet) {
                    walker.safe_stand_ticks=walker.safe_stand_ticks.saturating_add(1);
                    if walker.safe_stand_ticks>=20 {
                        // Restore catch eligibility only after genuine, stable
                        // dry footing, never by tapping a collision edge.
                        walker.caught_this_fall=false;
                        walker.fall_ticks=0;
                        walker.catch_grace_until=None;
                    }
                    if walker.safe_stand_ticks>=fall_damage::SAFE_CHECKPOINT_TICKS {
                        walker.checkpoint=walker.feet;
                        // Gripping a new wall does not magically restore
                        // stamina; only sustained, safe ground rest does.
                        walker.grip_reserve=climbing::GRIP_SECONDS;
                    }
                } else {
                    walker.safe_stand_ticks=0;
                }
            } else if walker.vertical > 0.0 && movement.translation.y < walker.vertical * dt * 0.55 {
                walker.vertical = 0.0;
                walker.safe_stand_ticks=0;
            } else {
                walker.safe_stand_ticks=0;
            }
            walker.speed=translation.x.hypot(translation.z)/dt;
            if fresh && let Some(yaw) = walker.motion.yaw { walker.yaw = yaw; }
            else if direction.norm_squared() > 0.01 { walker.yaw = direction.x.atan2(direction.z); }
            parkour::finish_step(walker, physics, id, &shape, translation, wanted);
            if walker.feet.y < walker.grounded_at.y - 18.0 &&
                !swimming::water_below(physics,walker.feet) &&
                !fall_damage::ground_below(physics,id,walker.feet) {
                // Only true world falls use the existing neutral recovery.
                // Open water never sends a person back to the same cliff edge.
                walker.parkour = None;
                if permitted(id, walker.feet.into(), walker.grounded_at.into(), RADIUS) {
                    walker.feet = walker.grounded_at;
                } else {
                    // A fresh connection or suspended scene can withdraw the
                    // old recovery sector. Hold here until it is prepared;
                    // never publish a teleport into unavailable presentation.
                    walker.feet = prior;
                    walker.speed = 0.0;
                }
                walker.vertical = 0.0;
            }
        }
        for id in entered { self.walkers.remove(&id); }
        self.greetings.advance(&self.walkers, physics, tick);
    }

    pub fn frame(&mut self, world: usize, tick: u64, connected: impl Fn(&str) -> bool) -> Option<String> {
        let actors: Vec<_> = self.walkers.iter().filter(|(id, _)| connected(id)).map(|(id, actor)| Actor {
            id, feet: [actor.feet.x, actor.feet.y, actor.feet.z], yaw: actor.yaw, speed: actor.speed, grounded: actor.grounded,
            vertical_speed: if actor.grounded || actor.swimming || actor.grip.is_some() ||
                actor.vault.is_some() || actor.dead_until.is_some() ||
                actor.transition.is_some() || actor.taxi.as_ref().is_some_and(taxi::Ride::riding) {
                0.0
            } else {
                actor.vertical.clamp(-24.0, 5.15)
            },
            swimming: actor.swimming, climbing: actor.grip.is_some(),
            parkour:actor.parkour.map(parkour::Action::frame),
            greeting:self.greetings.frame(id,tick).filter(|g|connected(g.peer)),
            vaulting:actor.vault.is_some(),
            vault_progress:actor.vault.as_ref().map_or(0.0,|v|v.progress()),
            vault_height:actor.vault.as_ref().map_or(0.0,|v|v.height),
            vault_front:actor.vault.as_ref().map_or(0.0,|v|v.front),
            catch_seconds:actor.catch_grace_until.map_or(0.0,|until|
                until.saturating_sub(tick) as f32*SIMULATION_DT),
            climb_contact: actor.grip.and_then(|g| g.handhold),
            climb_mode: actor.grip.map(|g| match g.mode {
                climbing::GripMode::Ascending => "ascending",
                climbing::GripMode::Hanging => "hanging",
                climbing::GripMode::Cornering => "cornering",
            }),
            climb_shift: actor.grip.map_or(0.0,|g| g.lateral),
            health: actor.health,
            dead: actor.dead_until.is_some(), deaths: actor.deaths,
            grip_seconds: actor.grip.as_ref().map_or(actor.grip_reserve,|grip|grip.remaining),
            transition: actor.transition.as_ref(), taxi: actor.taxi.as_ref().and_then(taxi::Ride::cab_view),
        }).collect();
        if actors.is_empty() && self.sent_empty_frame { return None; }
        self.sent_empty_frame = actors.is_empty();
        Some(serde_json::json!({"type":"hub_actors","world_id":world,"tick":tick,"actors":actors}).to_string())
    }

    /// One cached identity snapshot accompanies the motion lane. Changes to
    /// feet/yaw never serialize outfits again, and the socket deduplicates the
    /// same Arc. Callers supply only connected entities in this room.
    pub fn character_frame<'a>(&mut self, world: usize,
        connected: impl Iterator<Item = (&'a str, &'a Arc<PublicCharacterChoice>)>) -> Arc<str>
    {
        let mut visible: Vec<_> = connected.filter(|(id, _)| self.walking(id)).collect();
        visible.sort_unstable_by_key(|(id, _)| *id);
        let unchanged = self.characters_world == Some(world) && visible.len() == self.characters.len()
            && visible.iter().zip(&self.characters).all(|((id, choice), (old_id, old_choice))|
                *id == old_id && (Arc::ptr_eq(choice, old_choice) || *choice == old_choice));
        if unchanged && let Some(frame) = &self.characters_frame { return frame.clone(); }
        self.characters = visible.into_iter().map(|(id, choice)| (id.to_owned(), choice.clone())).collect();
        self.characters_world = Some(world);
        self.characters_revision = self.characters_revision.saturating_add(1);
        let characters: Vec<_> = self.characters.iter().map(|(id, character)|
            serde_json::json!({"id":id,"character":character.as_ref()})).collect();
        let frame: Arc<str> = serde_json::json!({"type":"hub_characters", "world_id":world,
            "revision":self.characters_revision,"characters":characters}).to_string().into();
        self.characters_frame = Some(frame.clone());
        frame
    }
}

pub fn park(physics: &mut PhysicsWorld, id: &str) {
    if let Some(car) = physics.vehicles.get_mut(id) {
        car.throttle = 0.0;
        car.steer = 0.0;
        car.brake = 1.0;
        car.handbrake = 1.0;
        car.powertrain.boost_requested = false;
        car.ram.cancel();
    }
    if let Some(combat) = physics.combat_poses.get_mut(id) { combat.fire = false; combat.ram = false; }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ge02_door_frozen_hub_bounds_cover_readiness_and_hold_unproved_motion() {
        let mut physics = PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(20.0, 0.2, 20.0)
            .translation(Vector::new(0.0, -0.2, 0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(0.1, 2.0, 2.0)
            .translation(Vector::new(0.5, 1.5, 0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        // Each combination uses a fresh state and the same immutable query
        // scene for prediction and the real Hub controller step.
        for (run, jump, tick, z) in [(false,0,10,0.8),(true,0,10,0.8),
            (false,0,10,-1.0),(true,0,10,-1.0),(true,1,40,0.8)] {
            for allowed in 0..8 {
                let mut hub = Hub::default();
                hub.place_test_walker("walker", [0.0,0.025,0.0], true);
                hub.input("walker", Motion { x: if z < 0.0 { 0.0 } else { 1.0 }, z, run, jump, yaw: None, ..Motion::default() },10);
                let before = hub.walkers["walker"].feet;
                let bound = hub.ge02_test_frozen_walker_bounds(&physics,tick).unwrap()[0].1;
                let mut calls = 0;
                hub.step_with_readiness(&physics,tick,|_,_,_,_| {
                    let yes = allowed & (1 << calls) != 0;
                    calls += 1;
                    yes
                });
                assert!((hub.walkers["walker"].feet-before).norm() <= bound);
            }
        }
        // A second retained actor invalidates the entire census. In
        // particular, an airborne actor can catch a ledge or recover to a
        // checkpoint; a fresh jump can initiate a vault before translation.
        let mut hold = Hub::default();
        hold.place_test_walker("requester", [0.0,0.025,0.0], true);
        hold.place_test_walker("peer", [30.0,0.025,0.0], true);
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_ok());
        hold.input("peer", Motion { jump:1, run:true, ..Motion::default() },10);
        // Standing sprint input cannot initiate a wall run.
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_ok());
        hold.input("peer", Motion { climb:true, climb_vertical:1.0, ..Motion::default() },10);
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_err());
        hold.input("peer", Motion::default(),10);
        hold.walkers.get_mut("peer").unwrap().grounded = false;
        hold.set_test_walker_recovery("peer", [0.0,0.025,0.0]);
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_err());
        hold.walkers.get_mut("peer").unwrap().grounded = true;
        hold.walkers.get_mut("peer").unwrap().swimming = true;
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_err());
        hold.walkers.get_mut("peer").unwrap().swimming = false;
        hold.walkers.get_mut("peer").unwrap().dead_until = Some(10);
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_err());
        hold.walkers.get_mut("peer").unwrap().dead_until = None;
        hold.walkers.get_mut("peer").unwrap().catch_grace_until = Some(20);
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_err());
        hold.walkers.get_mut("peer").unwrap().catch_grace_until = None;
        assert!(hold.ge02_test_frozen_walker_bounds(&physics,10).is_ok());
        let mut hub = Hub::default();
        hub.place_test_walker("z", [3.0,0.025,0.0], true);
        hub.place_test_walker("a", [4.0,0.025,0.0], true);
        let bounds = hub.ge02_test_frozen_walker_bounds(&physics,0).unwrap();
        assert_eq!(bounds.iter().map(|x| x.0).collect::<Vec<_>>(), vec!["a","z"]);
        hub.walkers.get_mut("a").unwrap().vertical = f32::NAN;
        assert!(hub.ge02_test_frozen_walker_bounds(&physics,0).is_err());
        hub.walkers.get_mut("a").unwrap().vertical = 0.0;
        hub.walkers.get_mut("a").unwrap().speed = f32::NAN;
        assert!(hub.ge02_test_frozen_walker_bounds(&physics,0).is_err());
        hub.walkers.get_mut("a").unwrap().speed = 0.0;
        hub.walkers.get_mut("a").unwrap().grip_reserve = f32::NAN;
        assert!(hub.ge02_test_frozen_walker_bounds(&physics,0).is_err());
        hub.walkers.get_mut("a").unwrap().grip_reserve = climbing::GRIP_SECONDS;
        hub.walkers.get_mut("a").unwrap().last_input = Some(1);
        assert!(hub.ge02_test_frozen_walker_bounds(&physics,0).is_err());
        hub.walkers.get_mut("a").unwrap().last_input = None;
        hub.walkers.get_mut("a").unwrap().transition = Some(VehicleTransition {
            id:1,kind:"enter",vehicle:"brz".into(),side:1,start_tick:0,duration_ticks:ENTER_TICKS,
            position:[0.0;3],rotation:[0.0,0.0,0.0,1.0],stance:[0.0;3],yaw:0.0,
        });
        assert!(hub.ge02_test_frozen_walker_bounds(&physics,0).is_err());
    }

    #[test]
    fn walks_runs_jumps_and_expires_unrefreshed_input() {
        let mut physics = PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(20.0, 0.2, 20.0)
            .translation(Vector::new(0.0, -0.2, 0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub = Hub::default();
        let feet = Vector::new(0.0, 0.025, 0.0);
        hub.walkers.insert("avatar".into(), Walker { feet, grounded_at: feet, yaw: 0.0, vertical: 0.0,
            speed: 0.0, grounded: true, swimming:false, grip:None, vault:None, parkour:None, grip_reserve:climbing::GRIP_SECONDS,
                fall_ticks:0,caught_this_fall:false,catch_grace_until:None,catch_lockout_until:0,
                health:fall_damage::HUMAN_MAX_HEALTH,
                deaths:0, dead_until:None, checkpoint:feet, safe_stand_ticks:0,
                motion: Motion::default(), last_input: None, jump: 0, transition: None, taxi: None });
        for tick in 0..60 {
            hub.input("avatar", Motion { z: 1.0, ..Motion::default() }, tick);
            hub.step(&physics, tick);
        }
        let walked = hub.walkers["avatar"].feet.z;
        assert!(walked > 2.2 && walked < 2.6, "{walked}");
        for tick in 60..120 {
            hub.input("avatar", Motion { z: 1.0, run: true, ..Motion::default() }, tick);
            hub.step(&physics, tick);
        }
        assert!(hub.walkers["avatar"].feet.z - walked > 4.7);
        let mut max_jump: f32 = 0.0;
        for tick in 120..205 {
            hub.input("avatar", Motion { jump: 1, ..Motion::default() }, tick);
            hub.step(&physics, tick);
            max_jump = max_jump.max(hub.walkers["avatar"].feet.y);
        }
        assert!(max_jump > 0.7 && hub.walkers["avatar"].grounded);
        hub.input("avatar", Motion { x: 1.0, ..Motion::default() }, 205);
        for tick in 205..245 { hub.step(&physics, tick); }
        assert!(hub.walkers["avatar"].feet.x > 0.3);
        assert!(hub.walkers["avatar"].speed < 0.001);
    }

    #[test]
    fn leaving_parks_the_brz_and_reentry_requires_the_selected_own_car() {
        let mut physics = PhysicsWorld::new();
        physics.select_map("road_precision").unwrap();
        physics.spawn_vehicle_for_player("owner".into(), [0.0; 3], "brz", "blue").unwrap();
        for _ in 0..60 { park(&mut physics, "owner"); physics.step(SIMULATION_DT); }
        let mut hub = Hub::default();
        hub.interact("owner", None, "brz", 0, &mut physics).unwrap();
        assert_eq!(physics.vehicles["owner"].throttle, 0.0);
        assert!(hub.walking("owner"));
        let enter_at = EXIT_TICKS + 12;
        for tick in EXIT_TICKS..=enter_at { hub.step(&physics, tick); }
        assert!(hub.walkers["owner"].grounded, "normal ground settling completes before re-entry");
        assert!(hub.interact("owner", Some("another-car"), "brz", enter_at, &mut physics).is_err());
        let beside = hub.walkers["owner"].feet;
        hub.walkers.get_mut("owner").unwrap().feet.x += 12.0;
        assert!(hub.interact("owner", Some("owner"), "brz", enter_at, &mut physics).is_err());
        hub.walkers.get_mut("owner").unwrap().feet = beside;
        hub.interact("owner", Some("owner"), "brz", enter_at, &mut physics).unwrap();
        assert!(hub.walking("owner"), "entry keeps the actor until the door closes");
        hub.step(&physics, enter_at + ENTER_TICKS);
        assert!(!hub.walking("owner"));
        assert!(physics.vehicles.contains_key("owner"));
    }

    fn parked(model: &str) -> PhysicsWorld {
        let mut physics = PhysicsWorld::new();
        physics.select_map("road_precision").unwrap();
        physics.spawn_vehicle_for_player("owner".into(), [0.0; 3], model, "blue").unwrap();
        for _ in 0..120 { park(&mut physics, "owner"); physics.step(SIMULATION_DT); }
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    #[test]
    fn facing_can_turn_in_place_and_remains_forward_while_backing() {
        let mut physics = PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(20.0, 0.2, 20.0)
            .translation(Vector::new(0.0, -0.2, 0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub = Hub::default(); hub.place_test_walker("walker", [0.0, 0.025, 0.0], true);
        let yaw = 0.7_f32;
        hub.input("walker", Motion { yaw: Some(yaw), ..Motion::default() }, 0);
        hub.step(&physics, 0);
        assert!((hub.walkers["walker"].yaw - yaw).abs() < 0.001);
        for tick in 1..61 {
            hub.input("walker", Motion { x: -yaw.sin(), z: -yaw.cos(), yaw: Some(yaw), ..Motion::default() }, tick);
            hub.step(&physics, tick);
        }
        let actor = &hub.walkers["walker"];
        assert!((actor.yaw - yaw).abs() < 0.001);
        assert!(actor.feet.x < -0.70 && actor.feet.z < -0.85,
            "short backward steps retain the forward-facing body");
        assert!(BACK_WALK<WALK && BACK_RUN<RUN,
            "backpedaling must be slower than traveling forward");
        hub.input("walker", Motion { yaw: Some(f32::NAN), x: 1.0, ..Motion::default() }, 61);
        assert_eq!(hub.walkers["walker"].last_input, Some(60), "invalid yaw rejects the whole input");
        hub.input("walker", Motion { x: 1.0, ..Motion::default() }, 62);
        hub.step(&physics, 62);
        assert!((hub.walkers["walker"].yaw - std::f32::consts::FRAC_PI_2).abs() < 0.001, "legacy direction still sets yaw");
    }

    #[test]
    fn animated_transition_locks_motion_and_reach_until_the_server_completes_it() {
        for model in ANIMATED_VEHICLES {
            let mut physics = parked(model); let mut hub = Hub::default();
            let body = *physics.bodies[physics.vehicles["owner"].body].position();
            hub.interact("owner", None, model, 7, &mut physics).unwrap();
            let feet = hub.walkers["owner"].feet;
            hub.input("owner", Motion { x: 1.0, run: true, jump: 1, yaw: Some(2.0), ..Motion::default() }, 8);
            hub.step(&physics, 8);
            assert_eq!(hub.walkers["owner"].feet, feet);
            assert_eq!(hub.walkers["owner"].last_input, None);
            assert!(hub.validate_reach("owner", feet.into(), &physics, 3.0).unwrap_err().contains("Finish"));
            assert!(hub.interact("owner", Some("owner"), model, 9, &mut physics).is_err());
            let frame: serde_json::Value = serde_json::from_str(&hub.frame(3, 8, |_| true).unwrap()).unwrap();
            let published = &frame["actors"][0]["transition"];
            assert_eq!(published["vehicle"], model); assert_eq!(published["kind"], "exit");
            assert_eq!(published["start_tick"], 7); assert_eq!(published["duration_ticks"], EXIT_TICKS);
            hub.step(&physics, 7 + EXIT_TICKS - 1);
            assert!(hub.walkers["owner"].transition.is_some());
            hub.step(&physics, 7 + EXIT_TICKS);
            assert!(hub.walkers["owner"].transition.is_none());
            assert_eq!(*physics.bodies[physics.vehicles["owner"].body].position(), body, "presentation never rewrites the car body");
            for tick in 7 + EXIT_TICKS + 1..=7 + EXIT_TICKS + 12 { hub.step(&physics, tick); }
            assert!(hub.walkers["owner"].grounded, "ground settle is a separate authority step");
            hub.interact("owner", Some("owner"), model, 400, &mut physics).unwrap();
            assert_eq!(hub.walkers["owner"].transition.as_ref().unwrap().kind, "enter");
            hub.step(&physics, 400 + ENTER_TICKS - 1); assert!(hub.walking("owner"));
            hub.step(&physics, 400 + ENTER_TICKS); assert!(!hub.walking("owner"));
        }
    }

    #[test]
    fn blocked_door_sweep_uses_the_clear_side_and_rejects_two_blocked_sides() {
        let mut physics = parked("brz");
        let body = &physics.bodies[physics.vehicles["owner"].body];
        let center = *body.translation(); let rotation = *body.rotation();
        let mut blockers = Vec::new();
        for side in [1.0, -1.0] {
            let at = center + rotation * Vector::new(side * 1.7, 0.35, 0.2);
            blockers.push(physics.colliders.insert(ColliderBuilder::cuboid(0.12, 0.8, 1.1).translation(at).build()));
            physics.query_pipeline.update(&physics.colliders);
            let mut hub = Hub::default();
            let result = hub.interact("owner", None, "brz", 0, &mut physics);
            if side > 0.0 {
                result.unwrap();
                assert_eq!(hub.walkers["owner"].transition.as_ref().unwrap().side, -1);
            } else {
                assert!(result.is_err()); assert!(!hub.walking("owner"));
            }
        }
        assert_eq!(blockers.len(), 2);
    }

    #[test]
    fn transition_cancels_to_standing_on_drift_suspend_and_reconnect() {
        let mut physics = parked("brz"); let mut hub = Hub::default();
        hub.interact("owner", None, "brz", 0, &mut physics).unwrap();
        let expected = hub.walkers["owner"].feet;
        hub.suspend("owner");
        assert!(hub.walkers["owner"].transition.is_none());
        hub.resume("owner", "new-owner");
        assert_eq!(hub.walkers["new-owner"].feet, expected);
        assert!(hub.walkers["new-owner"].transition.is_none());
        hub.resume("new-owner", "owner");
        hub.interact("owner", Some("owner"), "brz", 400, &mut physics).unwrap();
        let handle = physics.vehicles["owner"].body;
        let body = physics.bodies.get_mut(handle).unwrap();
        body.set_translation(*body.translation() + Vector::new(0.5, 0.0, 0.0), true);
        physics.query_pipeline.update(&physics.colliders);
        hub.step(&physics, 401);
        assert!(hub.walking("owner"), "a moved car must not swallow the actor");
        assert!(hub.walkers["owner"].transition.is_none());
        assert!((hub.walkers["owner"].feet - expected).norm() < 0.05);
        hub.remove("owner");
        assert!(!hub.walking("owner"));
        let frame: serde_json::Value = serde_json::from_str(&hub.frame(1, 402, |_| true).unwrap()).unwrap();
        assert!(frame["actors"].as_array().unwrap().is_empty());
    }
}

#[cfg(test)]
mod swimming_tests {
    use super::*;
    use crate::world::block_colliders::{BlockColliderFile, MapLayout};

    /// A tiny water rectangle in the existing server-owned map schema.
    /// Neither the installed map nor any of its saved objects is changed.
    fn open_water(half_width: f32) -> PhysicsWorld {
        let mut map: BlockColliderFile =
            serde_json::from_str(include_str!("assets/blocks/harbor_loop_colliders.json")).unwrap();
        let origin=match map.layout {
            MapLayout::FixedGrid {origin,..} => origin,
            _ => panic!("expected a fixed-grid water lab"),
        };
        let layout=map.authored_layout.as_mut().unwrap();
        let mut water=layout.objects.iter().find(|o|
            o.piece=="coastal-water-visual").unwrap().clone();
        water.position=[-origin[0] as f32*map.cell[0],-1.,
            -origin[1] as f32*map.cell[1]];
        water.size=[half_width*2.,1.,30.];
        water.yaw=0.;
        water.solid=false;
        water.destruction=None;
        layout.repeat=false;
        layout.objects=vec![water];
        let mut physics=PhysicsWorld::new();
        physics.coast=crate::harbor::Coast::from_map(&map);
        assert_eq!(physics.coast.as_ref().unwrap().water_surface_at(0.,0.),Some(0.));
        physics
    }

    #[test]
    fn falling_from_a_high_pier_enters_open_water_without_repeating_respawn() {
        let physics=open_water(80.);
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.,22.,0.],true);
        let mut min_y=22_f32;
        for tick in 0..650 {
            hub.step(&physics,tick);
            min_y=min_y.min(hub.walkers["human"].feet.y);
            assert!(hub.walkers["human"].feet.y<23.,
                "water fall must not teleport back onto the pier");
        }
        let avatar=&hub.walkers["human"];
        assert!(avatar.swimming);
        assert!(!avatar.grounded);
        assert!(avatar.feet.y> -1.9 && avatar.feet.y < -0.4,
            "water must support the human near the surface, not at the seabed");
        assert!(min_y> -2.0,"the swimmer cannot loop through a deep fall reset");
        assert_eq!(avatar.grounded_at.y,22.,"water does not invent a dry spawn");
        let frame:serde_json::Value=serde_json::from_str(&hub.frame(5,650,|_|true).unwrap()).unwrap();
        assert_eq!(frame["actors"][0]["swimming"],true);
        assert_eq!(frame["actors"][0]["grounded"],false);
        assert!(hub.validate_reach("human",[0.,0.,0.],&physics,3.).is_err());
    }

    #[test]
    fn swimmer_waits_for_destination_readiness_before_moving() {
        let physics = open_water(10.);
        let mut hub = Hub::default();
        hub.place_test_walker("human", [0., -0.79, 0.], false);
        hub.walkers.get_mut("human").unwrap().swimming = true;
        let start = hub.walkers["human"].feet;
        hub.input("human", Motion { x: 1., ..Motion::default() }, 1);
        let mut checked = false;
        hub.step_with_readiness(&physics, 1, |_, _, _, _| { checked = true; false });
        assert!(checked);
        assert_eq!(hub.walkers["human"].feet, start);
        assert_eq!(hub.walkers["human"].speed, 0.);
        hub.input("human", Motion { x: 1., ..Motion::default() }, 2);
        hub.step(&physics, 2);
        assert!(hub.walkers["human"].feet.x > start.x);
    }

    #[test]
    fn swimmer_moves_to_shore_and_exits_on_real_collision_supported_bank() {
        let mut physics=open_water(10.);
        physics.colliders.insert(ColliderBuilder::cuboid(3.,0.25,16.)
            .translation(Vector::new(13.3,-0.25,0.)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub=Hub::default();
        hub.place_test_walker("human",[8.4,-0.79,0.],false);
        hub.walkers.get_mut("human").unwrap().swimming=true;
        let mut dry=false;
        for tick in 0..250 {
            hub.input("human",Motion{x:1.,run:true,..Motion::default()},tick);
            hub.step(&physics,tick);
            if !hub.walkers["human"].swimming {dry=true;break}
        }
        let human=&hub.walkers["human"];
        assert!(dry,"swimming toward a safe bank should not trap the player");
        assert!(human.grounded && human.feet.x>9.5);
        assert!(human.feet.y>=0.);
        assert!(human.grounded_at.x>9.5);
    }

    #[test]
    fn sheer_wall_cannot_be_climbed_and_open_water_never_resets_to_car() {
        let mut physics=open_water(10.);
        physics.colliders.insert(ColliderBuilder::cuboid(3.,0.3,16.)
            .translation(Vector::new(13.3,2.7,0.)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub=Hub::default();
        hub.place_test_walker("human",[8.4,-0.79,0.],false);
        hub.walkers.get_mut("human").unwrap().swimming=true;
        for tick in 0..450 {
            hub.input("human",Motion{x:1.,z:0.,run:true,..Motion::default()},tick);
            hub.step(&physics,tick);
        }
        let person=&hub.walkers["human"];
        assert!(person.swimming);
        assert!(person.feet.y<0.2);
        assert!(person.feet.x<10.5,"cannot swim off the finite water surface into void");
    }

    #[test]
    fn canal_swimmer_can_grip_a_real_vertical_wall_and_climb_to_its_top() {
        let mut physics=open_water(10.0);
        // The wall is 3.4 m above water, well beyond the ordinary short
        // 1.05 m shore step; it requires several seconds of deliberate grip.
        physics.colliders.insert(ColliderBuilder::cuboid(0.5,2.5,8.0)
            .translation(Vector::new(11.05,0.9,0.0)).build());
        // A connected, solid walkway on the far side is required. An
        // unsupported canal-wall lip alone must never become a landing.
        physics.colliders.insert(ColliderBuilder::cuboid(2.0,0.15,8.0)
            .translation(Vector::new(13.5,3.25,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub=Hub::default();
        hub.place_test_walker("human",[9.85,-0.79,0.0],false);
        hub.walkers.get_mut("human").unwrap().swimming=true;
        let mut climbed=false;
        for tick in 0..600 {
            hub.input("human",Motion{
                x:1.0,climb:true,climb_vertical:1.0,..Motion::default()},tick);
            hub.step(&physics,tick);
            climbed|=hub.walkers["human"].grip.is_some();
            if hub.walkers["human"].grounded && !hub.walkers["human"].swimming {break}
        }
        let walker=&hub.walkers["human"];
        assert!(climbed,"climbing is a deliberate real-wall grip");
        assert!(walker.grounded && !walker.swimming);
        assert!(walker.feet.y>3.35,"a high canal wall must be climbed, not teleported");
        assert_eq!(walker.health,100);
    }

    #[test]
    fn dry_ground_is_continuous_in_both_directions_but_never_invented() {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(36.0,0.25,36.0)
            .translation(Vector::new(0.0,-0.25,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let void=PhysicsWorld::new();
        for (z,run) in [(1.0,false),(1.0,true),(-1.0,false),(-1.0,true)] {
            let mut hub=Hub::default();
            hub.place_test_walker("walker",[0.0,0.025,0.0],true);
            for tick in 0..165 {
                hub.input("walker",Motion{z,run,yaw:Some(0.0),..Motion::default()},tick);
                hub.step(&physics,tick);
                let person=&hub.walkers["walker"];
                assert!(person.grounded, "lost floor at {tick}, z={z}, run={run}, feet={:?}",person.feet);
                assert_eq!(person.vertical,0.0);
            }
            hub.step(&void,165);
            let person=&hub.walkers["walker"];
            assert!(!person.grounded && person.vertical<0.0, "lost support must start a real fall");
        }
    }

    #[test]
    fn climbing_a_high_building_then_losing_grip_can_kill_and_respawn() {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(45.0,0.2,45.0)
            .translation(Vector::new(0.0,-0.2,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(0.30,20.0,8.0)
            .translation(Vector::new(0.90,20.0,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub=Hub::default();
        hub.place_test_walker("climber",[0.0,0.025,0.0],true);
        let mut high=0.0_f32;
        // Release while the 17-second grip is still active. Waiting 1120
        // ticks at 60 Hz would already have exhausted the climber.
        let release_tick = (14.0 / SIMULATION_DT) as u64;
        for tick in 0..release_tick {
            hub.input("climber",Motion{x:1.0,climb:true,climb_vertical:1.0,..Motion::default()},tick);
            hub.step(&physics,tick);
            high=high.max(hub.walkers["climber"].feet.y);
        }
        assert!(high>13.0,"climbing builds real risky height");
        assert!(hub.walkers["climber"].grip.is_some());
        let mut fatal=None;
        for tick in release_tick..release_tick + 370 {
            hub.input("climber",Motion::default(),tick);
            hub.step(&physics,tick);
            if hub.walkers["climber"].dead_until.is_some(){fatal=Some(tick);break}
        }
        assert!(fatal.is_some(),"a fatal fall must land on the ground and cause death");
        assert_eq!(hub.walkers["climber"].health,0);
        assert_eq!(hub.walkers["climber"].deaths,1);
        assert!(hub.validate_reach("climber",[0.0,0.0,0.0],&physics,3.0).is_err());
        let until=fatal.unwrap()+fall_damage::HUMAN_DEATH_TICKS+1;
        for tick in fatal.unwrap()+1..=until {
            hub.step(&physics,tick);
        }
        let actor=&hub.walkers["climber"];
        assert!(actor.dead_until.is_none());
        assert_eq!(actor.health,100);
        assert_eq!(actor.deaths,1);
        assert!(actor.grounded && actor.feet.y>=0.0 && actor.feet.y<0.5,
            "respawn must stay grounded at the checkpoint: {:?}, {}", actor.feet, actor.grounded);
    }

    #[test]
    fn lethal_human_ground_fall_does_not_damage_the_vehicle_or_award_a_safe_water_reset() {
        let physics=open_water(30.0);
        let mut hub=Hub::default();
        hub.place_test_walker("diver",[0.0,25.0,0.0],true);
        for tick in 0..550 {hub.step(&physics,tick);}
        let swimmer=&hub.walkers["diver"];
        assert!(swimmer.swimming);
        assert_eq!(swimmer.health,100);
        assert_eq!(swimmer.deaths,0);
        assert!(swimmer.dead_until.is_none());
    }

    #[test]
    fn dry_world_without_authored_water_retains_original_ground_fall_behavior() {
        let physics=PhysicsWorld::new();
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.,0.,0.],true);
        for tick in 0..200 { hub.step(&physics,tick); }
        let person=&hub.walkers["human"];
        assert!(!person.swimming);
        assert!(person.feet.y> -18.5,"ordinary out-of-bounds fall retains recovery behavior");
    }
}


#[cfg(test)]
mod ledge_traversal_tests {
    use super::*;

    fn ledge_world() -> PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.3)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(2.0,0.15,2.3)
            .translation(Vector::new(3.0,7.65,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(5.0,0.2,5.0)
            .translation(Vector::new(0.0,-0.2,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    #[test]
    fn human_hangs_at_real_ledge_shimmies_and_pulls_up_only_after_visible_hold() {
        let physics=ledge_world();
        let mut hub=Hub::default();
        hub.place_test_walker("climber",[0.0,6.45,0.0],false);
        hub.input("climber",Motion{x:1.0,climb:true,climb_vertical:1.0,
            ..Motion::default()},0);
        hub.step(&physics,0);
        assert_eq!(hub.walkers["climber"].grip.unwrap().mode,
            climbing::GripMode::Hanging);
        assert!(!hub.walkers["climber"].grounded);
        let initial=hub.walkers["climber"].feet;
        for tick in 1..40 {
            hub.input("climber",Motion{climb:true,..Motion::default()},tick);
            hub.step(&physics,tick);
        }
        let hanging=&hub.walkers["climber"];
        assert_eq!(hanging.grip.unwrap().mode,climbing::GripMode::Hanging);
        assert!((hanging.feet-initial).norm()<0.04,
            "holding Jump alone hangs in place without client-controlled flight");
        assert!(hanging.grip.unwrap().remaining<climbing::GRIP_SECONDS);
        for tick in 40..88 {
            hub.input("climber",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
        }
        assert!(hub.walkers["climber"].feet.z<initial.z-0.1);
        assert!(hub.walkers["climber"].grip.is_some());
        for tick in 88..140 {
            hub.input("climber",Motion{x:1.0,climb:true,climb_vertical:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            if hub.walkers["climber"].grounded {break}
        }
        let landed=&hub.walkers["climber"];
        assert!(landed.grip.is_none());
        assert!(landed.grounded);
        assert!(landed.feet.y>7.5 && landed.feet.y<8.1);
        assert_eq!(landed.health,100);
    }

    #[test]
    fn controlled_downclimb_reaches_a_real_floor_without_fall_damage() {
        let physics=ledge_world();
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,3.6,0.0],false);
        hub.input("human",Motion{x:1.0,climb:true,climb_vertical:1.0,
            ..Motion::default()},0);
        hub.step(&physics,0);
        assert!(hub.walkers["human"].grip.is_some());
        for tick in 1..500 {
            hub.input("human",Motion{climb:true,climb_vertical:-1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            if hub.walkers["human"].grounded {break}
        }
        let actor=&hub.walkers["human"];
        assert!(actor.grounded);
        assert!(actor.grip.is_none());
        assert!(actor.feet.y>=-0.01 && actor.feet.y<0.15);
        assert_eq!(actor.health,100);
        assert!(actor.dead_until.is_none());
    }

    #[test]
    fn releasing_hang_above_a_floor_starts_a_genuine_dangerous_fall() {
        let physics=ledge_world();
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,6.45,0.0],false);
        hub.input("human",Motion{x:1.0,climb:true,climb_vertical:1.0,
            ..Motion::default()},0);
        hub.step(&physics,0);
        assert!(hub.walkers["human"].grip.is_some());
        hub.input("human",Motion::default(),1);
        hub.step(&physics,1);
        assert!(hub.walkers["human"].grip.is_none());
        assert!(!hub.walkers["human"].grounded);
        assert!(hub.walkers["human"].vertical<0.0);
        assert!(hub.walkers["human"].feet.y<6.5);
    }
}


#[cfg(test)]
mod corner_transfer_tests {
    use super::*;

    fn corner_world() -> PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.3)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(2.0,4.0,0.25)
            .translation(Vector::new(2.70,3.8,-2.55)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    fn holding_at_corner(physics:&PhysicsWorld) -> Hub {
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,2.0,-2.65],false);
        let normal=climbing::contact(physics,"human",
            hub.walkers["human"].feet,Vector::x()).unwrap();
        let person=hub.walkers.get_mut("human").unwrap();
        person.grip=Some(climbing::Grip{
            normal,remaining:climbing::GRIP_SECONDS,
            mode:climbing::GripMode::Hanging,hang_ticks:30,
            lateral:0.0,corner:None,inner:None,corner_retry:0,handhold:None,
        });
        hub
    }

    #[test]
    fn confirmed_corner_turns_a_hanging_human_and_retains_grip_without_position_snap() {
        let physics=corner_world();
        let mut hub=holding_at_corner(&physics);
        let mut saw_corner=false;
        let mut prior=hub.walkers["human"].feet;
        let mut largest=0.0_f32;
        for tick in 0..230 {
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            let person=&hub.walkers["human"];
            largest=largest.max((person.feet-prior).norm());
            prior=person.feet;
            if person.grip.as_ref().is_some_and(|g|g.mode==climbing::GripMode::Cornering) {
                saw_corner=true;
            }
            if saw_corner && person.grip.as_ref().is_some_and(|g|
                g.mode==climbing::GripMode::Hanging && g.normal.z< -0.92) {
                break;
            }
        }
        let person=&hub.walkers["human"];
        assert!(saw_corner,"player should enter a real corner transfer state");
        assert!(person.grip.as_ref().is_some_and(|g|
            g.mode==climbing::GripMode::Hanging && g.normal.z< -0.92));
        assert!(person.feet.x>0.7 && person.feet.z < -3.10);
        assert!(largest<0.13,"no single tick may teleport a human around a wall");
        assert_eq!(person.health,100);
        assert!(!person.grounded);
        let frame:serde_json::Value=serde_json::from_str(
            &hub.frame(5,230,|_|true).unwrap()).unwrap();
        assert_eq!(frame["actors"][0]["climbing"],true);
        assert_eq!(frame["actors"][0]["climb_mode"],"hanging");
    }

    #[test]
    fn releasing_the_grip_mid_corner_immediately_resumes_real_fall_rules() {
        let physics=corner_world();
        let mut hub=holding_at_corner(&physics);
        let mut triggered=None;
        for tick in 0..130 {
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            if hub.walkers["human"].grip.as_ref().is_some_and(|g|
                g.corner.as_ref().is_some_and(|c|c.sign()>0.0)) {
                triggered=Some(tick);
                break;
            }
        }
        let tick=triggered.expect("must reach an approved corner");
        let before=hub.walkers["human"].feet;
        hub.input("human",Motion::default(),tick+1);
        hub.step(&physics,tick+1);
        let person=&hub.walkers["human"];
        assert!(person.grip.is_none());
        assert!(person.vertical<0.0);
        assert!(person.feet.y<before.y);
        assert!(!person.grounded);
    }

    #[test]
    fn disconnected_wall_does_not_let_player_cross_an_empty_corner() {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.3)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(2.0,4.0,0.25)
            .translation(Vector::new(3.70,3.8,-2.55)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,2.0,-2.19],false);
        let normal=climbing::contact(&physics,"human",
            hub.walkers["human"].feet,Vector::x()).unwrap();
        hub.walkers.get_mut("human").unwrap().grip=Some(climbing::Grip{
            normal,remaining:climbing::GRIP_SECONDS,
            mode:climbing::GripMode::Hanging,hang_ticks:30,lateral:0.0,corner:None,inner:None,corner_retry:0,handhold:None,
        });
        for tick in 0..100 {
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            let person=&hub.walkers["human"];
            assert!(!person.grip.as_ref().is_some_and(|g|g.corner.is_some()));
            assert!(person.feet.x<0.1 &&
                person.feet.z> -2.4,"must not shimmy across an empty gap");
        }
    }
}


#[cfg(test)]
mod curved_inside_traversal_tests {
    use super::*;

    fn inner_world(gap:f32) -> PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.5)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.colliders.insert(ColliderBuilder::cuboid(2.6,4.0,0.25)
            .translation(Vector::new(-1.75-gap,3.8,-2.65)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    fn gripped(physics:&PhysicsWorld) -> Hub {
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,2.0,-1.95],false);
        let normal=climbing::contact(physics,"human",
            hub.walkers["human"].feet,Vector::x()).unwrap();
        hub.walkers.get_mut("human").unwrap().grip=Some(climbing::Grip {
            normal,remaining:climbing::GRIP_SECONDS,
            mode:climbing::GripMode::Hanging,hang_ticks:25,lateral:0.0,
            corner:None,inner:None,corner_retry:0,handhold:None,
        });
        hub
    }

    #[test]
    fn real_inside_corner_rotates_hands_and_body_without_cutting_through_both_walls() {
        let physics=inner_world(0.0);
        let mut hub=gripped(&physics);
        let start=hub.walkers["human"].feet;
        let mut saw_pivot=false;
        let mut finished=false;
        for tick in 0..80 {
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            let actor=&hub.walkers["human"];
            saw_pivot|=actor.grip.as_ref().is_some_and(|g|
                g.mode==climbing::GripMode::Cornering && g.inner.is_some());
            if saw_pivot && actor.grip.as_ref().is_some_and(|g|
                g.mode==climbing::GripMode::Hanging &&
                g.normal.z>0.95 && g.inner.is_none()) {
                finished=true;
                break
            }
            assert!((actor.feet-start).norm()<0.10,
                "a dual-wall inner handoff must never teleport through concrete");
            assert!(actor.health==100 && actor.dead_until.is_none());
        }
        assert!(saw_pivot,"both real faces should form a supported inward corner");
        assert!(finished,"the server should switch to the adjoining wall");
        let actor=&hub.walkers["human"];
        assert!(actor.grip.as_ref().is_some_and(|g|g.remaining>0.0));
        assert!(!actor.grounded && !actor.swimming);
        let frame:serde_json::Value=serde_json::from_str(
            &hub.frame(5,80,|_|true).unwrap()).unwrap();
        assert_eq!(frame["actors"][0]["climb_mode"],"hanging");
        assert_eq!(frame["actors"][0]["health"],100);
    }

    #[test]
    fn letting_go_during_inside_wall_pivot_returns_to_real_gravity() {
        let physics=inner_world(0.0);
        let mut hub=gripped(&physics);
        for tick in 0..7 {
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
        }
        assert!(hub.walkers["human"].grip.as_ref().is_some_and(|g|g.inner.is_some()));
        let old=hub.walkers["human"].feet;
        hub.input("human",Motion::default(),7);
        hub.step(&physics,7);
        let actor=&hub.walkers["human"];
        assert!(actor.grip.is_none());
        assert!(actor.vertical<0.0 && actor.feet.y<old.y);
    }

    #[test]
    fn detached_inside_corner_cannot_be_misread_as_a_connected_handhold() {
        let physics=inner_world(3.0);
        let mut hub=gripped(&physics);
        for tick in 0..65 {
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            assert!(!hub.walkers["human"].grip.as_ref().is_some_and(|g|g.inner.is_some()));
        }
    }

    #[test]
    fn curved_round_canal_facade_follows_actual_static_normals_incrementally() {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cylinder(4.0,5.0)
            .translation(Vector::new(5.70,3.8,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,2.0,0.0],false);
        let initial=climbing::contact(&physics,"human",
            hub.walkers["human"].feet,Vector::x()).unwrap();
        hub.walkers.get_mut("human").unwrap().grip=Some(climbing::Grip {
            normal:initial,remaining:climbing::GRIP_SECONDS,
            mode:climbing::GripMode::Hanging,hang_ticks:25,lateral:0.0,
            corner:None,inner:None,corner_retry:0,handhold:None,
        });
        let mut previous=initial;
        let mut largest=0.0_f32;
        for tick in 0..145 {
            let before=hub.walkers["human"].feet;
            hub.input("human",Motion{climb:true,climb_lateral:1.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
            let actor=&hub.walkers["human"];
            largest=largest.max((actor.feet-before).norm());
            if let Some(grip)=actor.grip {
                assert!(grip.normal.dot(&previous)>0.92,
                    "one tick cannot rotate a hand 90 degrees around a curved wall");
                previous=grip.normal;
            }
        }
        let actor=&hub.walkers["human"];
        assert!(actor.grip.is_some());
        assert!(actor.feet.z< -0.7);
        assert!(previous.dot(&initial)<0.997);
        assert!(largest<0.09,"curved facade traversal must not teleport");
        assert_eq!(actor.health,100);
    }
}


#[cfg(test)]
mod ledge_catch_tests {
    use super::*;

    fn ledge(roof:bool,ground:bool)->PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,3.0)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        if roof {
            physics.colliders.insert(ColliderBuilder::cuboid(2.0,0.15,3.0)
                .translation(Vector::new(3.0,7.65,0.0)).build());
        }
        if ground {
            physics.colliders.insert(ColliderBuilder::cuboid(15.0,0.2,15.0)
                .translation(Vector::new(0.0,-0.2,0.0)).build());
        }
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    fn falling()->Hub {
        let mut hub=Hub::default();
        hub.place_test_walker("human",[0.0,6.45,0.0],false);
        let walker=hub.walkers.get_mut("human").unwrap();
        walker.yaw=std::f32::consts::FRAC_PI_2; // face the real wall (+X)
        walker.vertical=-3.7;
        walker.fall_ticks=7;
        hub
    }

    #[test]
    fn assisted_catch_stops_early_fall_only_at_authored_walkable_ledge() {
        let physics=ledge(true,true);
        let mut hub=falling();
        let original=hub.walkers["human"].feet;
        hub.step(&physics,0);
        let person=&hub.walkers["human"];
        assert!(person.grip.is_some(),"supported real ledge triggers catch");
        assert_eq!(person.grip.unwrap().mode,climbing::GripMode::Hanging);
        assert_eq!(person.feet,original,"no position teleport upon catching");
        assert_eq!(person.vertical,0.0);
        assert!(person.caught_this_fall);
        assert_eq!(person.grip_reserve,climbing::GRIP_SECONDS-ledge_catch::CATCH_COST);
        assert_eq!(person.catch_grace_until,Some(ledge_catch::REACTION_TICKS));
        let frame:serde_json::Value=serde_json::from_str(
            &hub.frame(7,0,|_|true).unwrap()).unwrap();
        assert_eq!(frame["actors"][0]["climb_mode"],"hanging");
        let contact = &frame["actors"][0]["climb_contact"];
        assert!((contact["front"].as_f64().unwrap() - 0.70).abs() < 0.001);
        assert!((contact["height"].as_f64().unwrap() - 1.35).abs() < 0.001);
        assert!(frame["actors"][0]["catch_seconds"].as_f64().unwrap()>0.50);
        assert_eq!(frame["actors"][0]["health"],100);
    }

    #[test]
    fn holding_jump_during_grace_keeps_hang_and_uses_existing_pull_up_physics() {
        let physics=ledge(true,true);
        let mut hub=falling();
        hub.step(&physics,0);
        hub.input("human",Motion{climb:true,climb_vertical:0.0,
            ..Motion::default()},1);
        for tick in 1..ledge_catch::REACTION_TICKS+15 {
            hub.input("human",Motion{climb:true,climb_vertical:0.0,
                ..Motion::default()},tick);
            hub.step(&physics,tick);
        }
        let person=&hub.walkers["human"];
        assert!(person.grip.is_some(),"a timely held Jump secures the catch");
        assert_eq!(person.grip.unwrap().mode,climbing::GripMode::Hanging);
        assert!(person.catch_grace_until.is_none());
        assert!(!person.grounded);
        assert!(person.grip_reserve>0.0);
        assert!(person.grip_reserve<climbing::GRIP_SECONDS-ledge_catch::CATCH_COST);
        assert_eq!(person.deaths,0);
    }

    #[test]
    fn no_grab_input_within_reaction_window_results_in_a_fall_not_a_free_rescue() {
        let physics=ledge(true,true);
        let mut hub=falling();
        hub.step(&physics,0);
        for tick in 1..ledge_catch::REACTION_TICKS+5 {
            hub.step(&physics,tick);
        }
        let person=&hub.walkers["human"];
        assert!(person.grip.is_none(),"assisted catch is time-limited");
        assert!(person.caught_this_fall,"only one automatic catch is allowed per fall");
        assert_eq!(person.catch_grace_until,None);
        assert!(person.vertical<0.0);
        assert!(person.feet.y<6.45);
        let frame: serde_json::Value = serde_json::from_str(
            &hub.frame(7, ledge_catch::REACTION_TICKS + 5, |_| true).unwrap()).unwrap();
        assert!(frame["actors"][0].get("climb_contact").is_none());
    }

    #[test]
    fn deliberate_grip_release_cannot_be_recaught_in_the_same_airborne_fall() {
        let physics=ledge(true,true);
        let mut hub=falling();
        hub.step(&physics,0);
        hub.input("human",Motion{climb:true,..Motion::default()},1);
        hub.step(&physics,1);
        hub.input("human",Motion::default(),2);
        hub.step(&physics,2);
        assert!(hub.walkers["human"].grip.is_none());
        for tick in 3..24 {
            // Even an attempt to grab again manually with forward + Jump
            // cannot extend the missed reaction window indefinitely.
            hub.input("human",Motion{
                x:1.0,climb:true,climb_vertical:1.0,..Motion::default()
            },tick);
            hub.step(&physics,tick);
            assert!(hub.walkers["human"].grip.is_none(),
                "released grip cannot be automatically or manually recaught in this fall");
            assert!(hub.walkers["human"].caught_this_fall);
        }
    }

    #[test]
    fn long_or_high_speed_roof_fall_and_missing_roof_are_not_saved() {
        let mut too_fast=falling();
        too_fast.walkers.get_mut("human").unwrap().vertical=-18.0;
        too_fast.step(&ledge(true,true),0);
        assert!(too_fast.walkers["human"].grip.is_none());
        let mut too_late=falling();
        too_late.walkers.get_mut("human").unwrap().fall_ticks=
            ledge_catch::MAX_FALL_TICKS;
        too_late.step(&ledge(true,true),0);
        assert!(too_late.walkers["human"].grip.is_none());
        let mut unsupported=falling();
        unsupported.step(&ledge(false,true),0);
        assert!(unsupported.walkers["human"].grip.is_none());
        let mut exhausted=falling();
        exhausted.walkers.get_mut("human").unwrap().grip_reserve=2.0;
        exhausted.step(&ledge(true,true),0);
        assert!(exhausted.walkers["human"].grip.is_none());
    }

    #[test]
    fn stable_safe_ground_is_required_before_another_fall_can_get_assistance() {
        let physics=ledge(true,true);
        let mut hub=falling();
        hub.step(&physics,0);
        let person=hub.walkers.get_mut("human").unwrap();
        person.grip=None;
        person.catch_grace_until=None;
        person.feet=Vector::new(-4.0,0.025,0.0);
        person.grounded=true;
        person.vertical=0.0;
        for tick in 1..25 {
            hub.step(&physics,tick);
        }
        assert!(!hub.walkers["human"].caught_this_fall,
            "safe grounded rest resets the one-catch-per-airborne-spell budget");
        assert_eq!(hub.walkers["human"].fall_ticks,0);
    }
}


#[cfg(test)]
mod human_vault_tests {
    use super::*;

    fn fenced_floor(height:f32,landing:bool)->PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        if landing {
            physics.colliders.insert(ColliderBuilder::cuboid(8.0,0.25,8.0)
                .translation(Vector::new(0.0,-0.25,0.0)).build());
        } else {
            physics.colliders.insert(ColliderBuilder::cuboid(8.0,0.25,0.70)
                .translation(Vector::new(0.0,-0.25,-0.50)).build());
        }
        physics.colliders.insert(ColliderBuilder::cuboid(1.8,height*0.5,0.09)
            .translation(Vector::new(0.0,height*0.5,0.65)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    #[test]
    fn ge02_door_frozen_normal_jump_takeoff_and_vault_hold() {
        // Tall wall or missing landing retains the real ordinary-jump path.
        // Test both readiness gates for stationary, forward and backward
        // non-running takeoff. The next airborne tick remains unsupported.
        for (height, landing) in [(1.65,true),(0.86,false)] {
            let physics = fenced_floor(height,landing);
            for z in [0.0,1.0,-1.0] {
                for allowed in 0..4 {
                    let mut hub = Hub::default();
                    hub.place_test_walker("walker",[0.0,0.025,0.0],true);
                    hub.input("walker",Motion { z, jump:1, ..Motion::default() },10);
                    let before = hub.walkers["walker"].feet;
                    let bound = hub.ge02_test_frozen_walker_bounds(&physics,10).unwrap()[0].1;
                    let mut calls=0;
                    hub.step_with_readiness(&physics,10,|_,_,_,_| {
                        let yes=allowed & (1 << calls) != 0;
                        calls+=1;
                        yes
                    });
                    let actor=&hub.walkers["walker"];
                    assert!(actor.vault.is_none() && actor.parkour.is_none());
                    assert!(actor.vertical>4.0 && !actor.grounded);
                    assert!((actor.feet-before).norm() <= bound);
                    assert!(hub.ge02_test_frozen_walker_bounds(&physics,11).is_err());
                }
            }
        }
        let physics = fenced_floor(0.86,true);
        let mut hub = Hub::default();
        hub.place_test_walker("walker",[0.0,0.025,0.0],true);
        hub.input("walker",Motion { z:1.0,jump:1,..Motion::default() },10);
        assert!(hub.ge02_test_frozen_walker_bounds(&physics,10).is_err());
        hub.step(&physics,10);
        assert!(hub.walkers["walker"].vault.is_some());
    }

    #[test]
    fn human_jump_vaults_low_rail_and_finishes_on_supported_ground() {
        let physics=fenced_floor(0.86,true);
        let mut hub=Hub::default();
        hub.place_test_walker("walker",[0.0,0.025,0.0],true);
        hub.input("walker",Motion{z:1.0,jump:1,..Motion::default()},0);
        hub.step(&physics,0);
        assert!(hub.walkers["walker"].vault.is_some(),
            "a grounded forward Jump should vault the real waist-height rail");
        assert!(!hub.walkers["walker"].grounded);
        let first=hub.walkers["walker"].feet;
        let frame:serde_json::Value=serde_json::from_str(
            &hub.frame(9,0,|_|true).unwrap()).unwrap();
        assert_eq!(frame["actors"][0]["vaulting"],true);
        assert!(frame["actors"][0]["vault_progress"].as_f64().unwrap()<=0.01);
        let height=frame["actors"][0]["vault_height"].as_f64().unwrap();
        let front=frame["actors"][0]["vault_front"].as_f64().unwrap();
        assert!((height-0.835).abs()<0.02,
            "rail height is measured above the initial feet, not the world origin");
        assert!((0.34..=0.83).contains(&front),"front face must be a real collision hit");
        let mut peak=first.y;
        let mut largest=0.0_f32;
        for tick in 1..=vaulting::VAULT_TICKS as u64 {
            // A second Jump edge or movement packet cannot accelerate this
            // server-authored vault once it has started.
            hub.input("walker",Motion{z:1.0,jump:2,..Motion::default()},tick);
            hub.step(&physics,tick);
            let p=&hub.walkers["walker"];
            largest=largest.max((p.feet-first).norm());
            peak=peak.max(p.feet.y);
        }
        let person=&hub.walkers["walker"];
        assert!(person.vault.is_none());
        assert!(person.grounded);
        assert!(person.feet.z>1.55 && person.feet.z<1.72);
        assert!(person.feet.y>=0.0 && person.feet.y<0.12);
        assert!(peak>0.95,"vault must physically lift the capsule over the railing");
        assert_eq!(person.health,100);
        assert_eq!(person.deaths,0);
        assert!(largest>1.5,"vault crossed a real ground distance");
        assert_eq!(person.jump,1,"queued Jump does not start a new vault");
        let landed:serde_json::Value=serde_json::from_str(
            &hub.frame(9,vaulting::VAULT_TICKS as u64,|_|true).unwrap()).unwrap();
        assert_eq!(landed["actors"][0]["vault_height"],0.0);
        assert_eq!(landed["actors"][0]["vault_front"],0.0);
        assert_eq!(landed["actors"][0]["vault_progress"],0.0);
        for tick in 1..=12 {
            hub.step(&physics,vaulting::VAULT_TICKS as u64+tick);
            assert!(hub.walkers["walker"].grounded, "lost floor after landing at +{tick}");
        }
    }

    #[test]
    fn tall_wall_and_missing_far_side_ground_keep_normal_jumping() {
        for (height,landing) in [(1.65,true),(0.86,false)] {
            let physics=fenced_floor(height,landing);
            let mut hub=Hub::default();
            hub.place_test_walker("walker",[0.0,0.025,0.0],true);
            hub.input("walker",Motion{z:1.0,jump:1,..Motion::default()},0);
            hub.step(&physics,0);
            let avatar=&hub.walkers["walker"];
            assert!(avatar.vault.is_none(),
                "unsupported barrier or missing far-side floor does not enable a teleport vault");
            assert!(avatar.vertical>4.0,"normal Jump stays functional");
        }
    }

    #[test]
    fn ordinary_jump_reports_signed_server_velocity_and_clears_it_on_landing() {
        let physics=fenced_floor(1.65,true);
        let mut hub=Hub::default();
        hub.place_test_walker("walker",[0.0,0.025,-1.2],true);
        hub.input("walker",Motion{jump:1,..Motion::default()},0);
        hub.step(&physics,0);
        let takeoff:serde_json::Value=serde_json::from_str(
            &hub.frame(9,0,|_|true).unwrap()).unwrap();
        assert_eq!(takeoff["actors"][0]["grounded"],false);
        assert!(takeoff["actors"][0]["vertical_speed"].as_f64().unwrap()>4.7,
            "normal jumping exposes upward server Y motion");
        assert_eq!(takeoff["actors"][0]["vaulting"],false);
        let mut falling=false;
        let mut landed=false;
        for tick in 1..100 {
            hub.step(&physics,tick);
            let status:serde_json::Value=serde_json::from_str(
                &hub.frame(9,tick,|_|true).unwrap()).unwrap();
            let row=&status["actors"][0];
            if !row["grounded"].as_bool().unwrap() &&
                row["vertical_speed"].as_f64().unwrap() < -1.0 {
                falling=true;
            }
            if row["grounded"].as_bool().unwrap() {
                assert_eq!(row["vertical_speed"],0.0,
                    "the landing animation must not inherit stale falling velocity");
                landed=true;
                break;
            }
        }
        assert!(falling,"the jumping arc must pass through a descending phase");
        assert!(landed,"the server must report a supported landing");
    }

    #[test]
    fn backwards_movement_preserves_forward_facing_without_fence_vaults() {
        let physics=fenced_floor(0.86,true);
        let mut hub=Hub::default();
        hub.place_test_walker("walker",[0.0,0.025,0.0],true);
        for tick in 0..45 {
            hub.input("walker",Motion{z:-1.0,yaw:Some(0.0),..Motion::default()},tick);
            hub.step(&physics,tick);
        }
        let person=&hub.walkers["walker"];
        assert!(person.feet.z< -0.85);
        assert!(person.yaw.abs()<0.02,"backpedal does not turn the human around");
        assert!(person.grounded);
        assert!(person.vault.is_none());
    }
}
