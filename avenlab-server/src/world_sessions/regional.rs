//! Presentation admission for opted-in regional maps. Collision stays resident
//! in this one Rapier world; only a connection's verified presentation changes.
use super::WorldRuntime;
use crate::{physics::{PhysicsWorld, SIMULATION_DT}, vehicle_state::VehicleConfig,
    world::regional_manifest::RegionalManifest};
use rapier3d::{na::UnitQuaternion, prelude::*};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

#[cfg(test)]
mod tests;

const MAX_SAFE_SEQUENCE: u64 = 9_007_199_254_740_991;
const SKIN: f32 = 0.025;

#[derive(Clone, Copy, Debug)]
struct Bounds([f32; 4]);
impl Bounds {
    fn point(x: f32, z: f32) -> Self { Self([x, z, x, z]) }
    fn include(mut self, x: f32, z: f32) -> Self {
        self.0[0] = self.0[0].min(x); self.0[1] = self.0[1].min(z);
        self.0[2] = self.0[2].max(x); self.0[3] = self.0[3].max(z); self
    }
    fn union(self, other: Self) -> Self { self.include(other.0[0], other.0[1]).include(other.0[2], other.0[3]) }
    fn expand(self, by: f32) -> Self { Self([self.0[0] - by, self.0[1] - by, self.0[2] + by, self.0[3] + by]) }
    fn intersection_area(self, other: [f32; 4]) -> f64 {
        f64::from((self.0[2].min(other[2]) - self.0[0].max(other[0])).max(0.0))
            * f64::from((self.0[3].min(other[3]) - self.0[1].max(other[1])).max(0.0))
    }
    fn area(self) -> f64 { f64::from(self.0[2] - self.0[0]) * f64::from(self.0[3] - self.0[1]) }
}

struct Scope { revision: String, manifest: RegionalManifest }
impl Scope {
    fn required(&self, bounds: Bounds) -> BTreeSet<String> {
        self.manifest.sectors.iter().filter(|sector| bounds.intersection_area(sector.bounds) > 0.0)
            .map(|sector| sector.id.clone()).collect()
    }
    fn covered(&self, bounds: Bounds, ready: &BTreeSet<String>) -> bool {
        if bounds.0.iter().any(|value| !value.is_finite()) || bounds.area() <= 0.0 { return false; }
        // Admitted sector interiors never overlap. Area of their clipped union
        // proves complete coverage, including holes and narrow skipped sectors.
        let area: f64 = self.manifest.sectors.iter().filter(|sector| ready.contains(&sector.id))
            .map(|sector| bounds.intersection_area(sector.bounds)).sum();
        (bounds.area() - area).abs() <= bounds.area() * 1e-6 + 1e-7
    }
}

struct Client {
    epoch: String,
    seq: u64,
    ready: BTreeSet<String>,
    required: BTreeSet<String>,
    held: bool,
    safe: Option<Isometry<f32>>,
    before: Option<Isometry<f32>>,
    last_sent: Option<(u64, BTreeSet<String>, bool)>,
}
impl Client {
    fn new() -> Self { Self { epoch: crate::social::model::id(), seq: 0, ready: BTreeSet::new(),
        required: BTreeSet::new(), held: false, safe: None, before: None, last_sent: None } }
}

pub(super) struct Readiness { scope: Option<Scope>, clients: HashMap<String, Client> }
impl Readiness {
    pub(super) fn new(physics: &PhysicsWorld) -> Self {
        let scope = physics.active_map_definition().and_then(|map| map.regional_manifest.clone())
            .and_then(|manifest| Some(Scope { revision: physics.map_revision()?.into(), manifest }));
        Self { scope, clients: HashMap::new() }
    }
    pub(super) fn connect(&mut self, id: &str) {
        if self.scope.is_some() { self.clients.insert(id.into(), Client::new()); }
    }
    pub(super) fn remove(&mut self, id: &str) { self.clients.remove(id); }
    pub(super) fn enabled(&self) -> bool { self.scope.is_some() }
    pub(super) fn permits_walker(&self, id: &str, from: [f32; 3], to: [f32; 3], radius: f32) -> bool {
        let Some(scope) = &self.scope else { return true; };
        let Some(client) = self.clients.get(id) else { return false; };
        scope.covered(walker_sweep(from, to, radius), &client.ready)
    }
    pub(super) fn check_walker(&mut self, id: &str, from: [f32; 3], to: [f32; 3], radius: f32) -> bool {
        let Some(scope) = &self.scope else { return true; };
        let Some(client) = self.clients.get_mut(id) else { return false; };
        let swept = walker_sweep(from, to, radius);
        client.required.extend(scope.required(swept));
        let allowed = scope.covered(swept, &client.ready);
        client.held |= !allowed;
        allowed
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadySector { id: String, source_hash: String }
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadyRequest {
    #[serde(rename = "type")]
    kind: String,
    world_id: usize,
    map_revision: String,
    source_hash: String,
    epoch: String,
    seq: u64,
    ready: Vec<ReadySector>,
    #[serde(default)]
    suspended: bool,
}

fn wheel_travel(config: &VehicleConfig) -> [f32; 2] {
    let rest = config.suspension_rest_length;
    let droop = rest + config.suspension_max_length;
    // Admission must cover a change of pose or a hop within the tick.
    if config.hydraulic_preset.is_some() {
        [rest + crate::hydraulics::MIN_STROKE, droop + crate::hydraulics::MAX_STROKE]
    } else {
        [rest, droop]
    }
}

fn footprint(config: &VehicleConfig, pose: &Isometry<f32>) -> Bounds {
    let mut bounds = Bounds::point(pose.translation.x, pose.translation.z);
    let ([hx, hy, hz], [cx, cy, cz]) = config.clearance_box();
    for x in [-hx, hx] { for y in [-hy, hy] { for z in [-hz, hz] {
        let p = pose * point![cx + x, cy + y, cz + z];
        bounds = bounds.include(p.x, p.z);
    } } }
    if config.wheels > 0 {
        // Include the complete wheel sphere over all legal suspension travel;
        // sideways drift, steering, pitch and roll cannot expose a leading tire.
        let travel_limits = wheel_travel(config);
        for (track, axle) in [(config.front_track_width, config.front_axle_z), (config.rear_track_width, config.rear_axle_z)] {
            for side in [-0.5, 0.5] { for travel in travel_limits {
                let center = pose * point![side * track, config.wheel_y - travel, axle];
                bounds = bounds.union(Bounds::point(center.x, center.z).expand(config.wheel_radius));
            } }
        }
    }
    bounds.expand(SKIN)
}

fn swept(config: &VehicleConfig, from: &Isometry<f32>, to: &Isometry<f32>) -> Bounds {
    // The radius-times-angle padding bounds every intermediate orientation,
    // rather than checking only corners at the two endpoints.
    let (half, offset) = config.clearance_box();
    let mut radius = (Vector::from(half) + Vector::from(offset).abs()).norm();
    if config.wheels > 0 {
        let max_travel = wheel_travel(config)[1];
        for (track, axle) in [(config.front_track_width, config.front_axle_z), (config.rear_track_width, config.rear_axle_z)] {
            let wheel = vector![0.5 * track, config.wheel_y.abs() + max_travel, axle].norm() + config.wheel_radius;
            radius = radius.max(wheel);
        }
    }
    footprint(config, from).union(footprint(config, to)).expand(radius * from.rotation.angle_to(&to.rotation))
}

fn projected(physics: &PhysicsWorld, id: &str) -> Option<(Isometry<f32>, Bounds)> {
    let vehicle = physics.vehicles.get(id)?;
    let body = physics.bodies.get(vehicle.body)?;
    let pose = *body.position();
    let mut next = pose;
    next.translation.vector += body.linvel() * SIMULATION_DT;
    next.rotation = UnitQuaternion::from_scaled_axis(body.angvel() * SIMULATION_DT) * next.rotation;
    // Engine acceleration and solver rounding are covered before integration;
    // the post-step sweep also catches external impulses and changed poses.
    let padding = (vehicle.config.engine_force / vehicle.config.mass.max(1.0)).abs()
        * SIMULATION_DT * SIMULATION_DT + 0.01;
    Some((pose, swept(&vehicle.config, &pose, &next).expand(padding)))
}

fn walker_sweep(from: [f32; 3], to: [f32; 3], radius: f32) -> Bounds {
    Bounds::point(from[0], from[2]).include(to[0], to[2]).expand(radius + SKIN)
}

fn stop_horizontal(physics: &mut PhysicsWorld, id: &str) {
    crate::hub::park(physics, id);
    if let Some(vehicle) = physics.vehicles.get(id) && let Some(body) = physics.bodies.get_mut(vehicle.body) {
        body.set_linvel(vector![0.0, body.linvel().y, 0.0], true);
        body.set_angvel(vector![body.angvel().x, 0.0, body.angvel().z], true);
        body.reset_forces(true); body.reset_torques(true);
    }
}

impl WorldRuntime {
    pub(crate) fn regional_righting_ready(&self, id: &str, config: &VehicleConfig, pose: &Isometry<f32>) -> bool {
        self.regional.scope.as_ref().is_none_or(|scope| self.regional.clients.get(id)
            .is_some_and(|client| !client.held && scope.covered(footprint(config, pose), &client.ready)))
    }

    fn refresh_regional_actor(&mut self, id: &str) {
        let Some(scope) = &self.regional.scope else { return; };
        let Some(client) = self.regional.clients.get_mut(id) else { return; };
        client.required.clear(); client.held = false;
        if let Some((pose, bounds)) = projected(&self.physics, id) {
            client.required.extend(scope.required(bounds));
            client.held |= !scope.covered(bounds, &client.ready);
            if client.safe.is_none() { client.safe = Some(pose); }
        }
        if let Some(feet) = self.hub.as_ref().and_then(|hub| hub.feet(id)) {
            let bounds = walker_sweep(feet, feet, crate::hub::REGIONAL_RADIUS);
            client.required.extend(scope.required(bounds)); client.held |= !scope.covered(bounds, &client.ready);
            if let Some(anchor) = self.hub.as_ref().and_then(|hub| hub.regional_recovery(id)) {
                client.required.extend(scope.required(walker_sweep(feet, anchor, crate::hub::REGIONAL_RADIUS)));
            }
        }
    }

    fn regional_packet(&self, id: &str) -> Option<Value> {
        let scope = self.regional.scope.as_ref()?;
        let client = self.regional.clients.get(id)?;
        Some(json!({"type":"regional_state", "world_id":self.game.room_id,
            "map_revision":scope.revision, "source_hash":scope.manifest.source_hash,
            "epoch":client.epoch, "accepted_seq":client.seq, "ready":client.ready,
            "required":client.required, "held":client.held}))
    }

    fn publish_regional_state(&mut self, id: &str, force: bool) {
        let Some(client) = self.regional.clients.get(id) else { return; };
        let status = (client.seq, client.required.clone(), client.held);
        if !force && client.last_sent.as_ref() == Some(&status) { return; }
        if let Some(packet) = self.regional_packet(id) && let Some(tx) = self.game.clients.get(id) {
            let _ = tx.send(packet.to_string());
            self.regional.clients.get_mut(id).unwrap().last_sent = Some(status);
        }
    }

    /// Send after the shared map packet. Epochs are never part of its cache.
    pub fn send_regional_state(&mut self, id: &str) {
        self.refresh_regional_actor(id);
        self.publish_regional_state(id, true);
    }

    /// The socket chooses the actor. No request may name or grant another actor.
    pub fn regional_ready(&mut self, id: &str, value: &Value, rate_allowed: bool) {
        if !self.game.clients.contains_key(id) || !self.regional.enabled() { return; }
        self.refresh_regional_actor(id);
        let request = serde_json::from_value::<ReadyRequest>(value.clone());
        let error = if !rate_allowed { Some("Too many regional updates; retry shortly.") }
        else if let Ok(request) = &request {
            let scope = self.regional.scope.as_ref().unwrap();
            let client = &self.regional.clients[id];
            if request.kind != "regional_ready" || request.world_id != self.game.room_id
                || request.map_revision != scope.revision || request.source_hash != scope.manifest.source_hash
                || request.epoch != client.epoch {
                Some("Regional scope is stale; use the current room, map revision and epoch.")
            } else if request.seq == 0 || request.seq > MAX_SAFE_SEQUENCE || request.seq <= client.seq {
                Some("Regional sequence must increase within the current epoch.")
            } else if request.ready.len() > 64 || (request.suspended && !request.ready.is_empty()) {
                Some("Invalid regional readiness budget or suspension.")
            } else {
                let mut seen = BTreeSet::new();
                if request.ready.iter().any(|ready| !seen.insert(ready.id.as_str())
                    || !scope.manifest.sectors.iter().any(|sector| sector.id == ready.id && sector.source_hash == ready.source_hash)) {
                    Some("Regional readiness contains duplicate, unknown or stale sector inputs.")
                } else if !request.suspended && client.ready.intersection(&client.required)
                    .any(|needed| !seen.contains(needed.as_str())) {
                    Some("Keep the occupied or swept sectors ready until the actor has left them.")
                } else { None }
            }
        } else { Some("Malformed regional readiness update.") };
        if error.is_none() {
            let request = request.as_ref().unwrap();
            let client = self.regional.clients.get_mut(id).unwrap();
            client.seq = request.seq;
            client.ready = request.ready.iter().map(|ready| ready.id.clone()).collect();
            self.refresh_regional_actor(id);
            if self.regional.clients[id].held {
                stop_horizontal(&mut self.physics, id);
                if let Some(entity) = self.game.entities.get_mut(id) { entity.last_packet = None; }
                if let Some(hub) = &mut self.hub { hub.clear_regional_intent(id); }
            }
        }
        let Some(mut reply) = self.regional_packet(id) else { return; };
        reply["type"] = json!("regional_receipt");
        reply["request_epoch"] = value.get("epoch").filter(|v| v.as_str().is_some_and(|s| s.len() <= 128)).cloned().unwrap_or(Value::Null);
        reply["seq"] = value.get("seq").filter(|v| v.as_u64().is_some_and(|seq| seq <= MAX_SAFE_SEQUENCE)).cloned().unwrap_or(Value::Null);
        reply["ok"] = json!(error.is_none());
        if let Some(message) = error { reply["message"] = json!(message); }
        if let Some(tx) = self.game.clients.get(id) { let _ = tx.send(reply.to_string()); }
    }

    pub(super) fn regional_before_step(&mut self) {
        let Some(scope) = &self.regional.scope else { return; };
        let mut corrected = false;
        for (id, client) in &mut self.regional.clients {
            client.required.clear(); client.held = false; client.before = None;
            let Some((mut pose, bounds)) = projected(&self.physics, id) else { continue; };
            client.required.extend(scope.required(bounds));
            let vehicle = &self.physics.vehicles[id];
            let current = footprint(&vehicle.config, &pose);
            if scope.covered(current, &client.ready) { client.safe = Some(pose); }
            else if let Some(safe) = client.safe {
                // Lifecycle holds keep the last supported horizontal position.
                // Let gravity and pitch/roll continue settling the real wheels.
                if (pose.translation.x - safe.translation.x).abs() + (pose.translation.z - safe.translation.z).abs() > 0.001 {
                    pose = safe;
                }
                pose.translation.x = safe.translation.x; pose.translation.z = safe.translation.z;
                let candidate = footprint(&vehicle.config, &pose);
                if !scope.covered(candidate, &scope.required(footprint(&vehicle.config, &safe))) { pose.rotation = safe.rotation; }
                if *self.physics.bodies[vehicle.body].position() != pose {
                    self.physics.bodies[vehicle.body].set_position(pose, true); corrected = true;
                }
            } else { client.safe = Some(pose); }
            client.before = Some(pose);
            if !scope.covered(bounds, &client.ready) {
                client.held = true; stop_horizontal(&mut self.physics, id);
                if let Some(entity) = self.game.entities.get_mut(id) { entity.last_packet = None; }
            }
        }
        if corrected {
            self.physics.bodies.propagate_modified_body_positions_to_colliders(&mut self.physics.colliders);
            self.physics.query_pipeline.update(&self.physics.colliders);
        }
    }

    pub(super) fn regional_after_step(&mut self) {
        let Some(scope) = &self.regional.scope else { return; };
        let mut corrected = false;
        for (id, client) in &mut self.regional.clients {
            let Some(before) = client.before else { continue; };
            let Some(vehicle) = self.physics.vehicles.get(id) else { continue; };
            let handle = vehicle.body; let config = vehicle.config;
            let Some(body) = self.physics.bodies.get(handle) else { continue; };
            let after = *body.position();
            let bounds = swept(&config, &before, &after);
            client.required.extend(scope.required(bounds));
            let already_held = client.held;
            if already_held || !scope.covered(bounds, &client.ready) {
                client.held = true;
                let mut held = if already_held { after } else { before };
                held.translation.x = before.translation.x; held.translation.z = before.translation.z;
                // Permit suspension settling within the same admitted anchor
                // sectors, including before the first presentation is ready.
                let anchor_sectors = scope.required(footprint(&config, &before));
                if !scope.covered(swept(&config, &before, &held), &anchor_sectors) { held.rotation = before.rotation; }
                self.physics.bodies[handle].set_position(held, true);
                stop_horizontal(&mut self.physics, id);
                if let Some(entity) = self.game.entities.get_mut(id) { entity.last_packet = None; }
                client.safe = Some(held); corrected = true;
            } else { client.safe = Some(after); }
        }
        if corrected {
            self.physics.bodies.propagate_modified_body_positions_to_colliders(&mut self.physics.colliders);
            self.physics.query_pipeline.update(&self.physics.colliders);
            self.physics.refresh_vehicle_wheel_snapshots();
        }
    }

    pub(super) fn publish_regional_changes(&mut self) {
        let Some(scope) = &self.regional.scope else { return; };
        if let Some(hub) = &self.hub {
            for (id, client) in &mut self.regional.clients {
                if let (Some(feet), Some(anchor)) = (hub.feet(id), hub.regional_recovery(id)) {
                    client.required.extend(scope.required(walker_sweep(feet, anchor, crate::hub::REGIONAL_RADIUS)));
                }
            }
        }
        let ids: Vec<_> = self.game.clients.keys().filter(|id| self.regional.clients.contains_key(*id)).cloned().collect();
        for id in ids { self.publish_regional_state(&id, false); }
    }
}
