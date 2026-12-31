//! Presentation admission for opted-in regional maps. Collision stays resident
//! in this one Rapier world; only a connection's verified presentation changes.
use super::WorldRuntime;
use crate::{physics::{PhysicsWorld, SIMULATION_DT}, vehicle_state::VehicleConfig,
    world::{authored_layout::AuthoredLayout, block_colliders::{AuthoredActorSweep,
        AuthoredCollisionIndex, AuthoredInterestBounds, AuthoredLifecycleReader,
        AuthoredObjectResidency, AuthoredResidencyDelta, AuthoredResidencyPrepared},
        regional_manifest::RegionalManifest}};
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

struct Scope {
    revision: String,
    manifest: RegionalManifest,
    collision_index_digest: String,
}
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

#[derive(Debug, Clone, PartialEq, Eq)]
struct CollisionLifecycleReceipt {
    id: String,
    epoch: String,
    seq: u64,
}

/// Exact source and connection receipt for an isolated native lifecycle
/// fixture whose installed map does not yet carry a regional manifest. Object
/// IDs are resolved through the captured collision index before allocation.
/// This keeps the road handoff revision-bound without activating eviction in
/// the complete installed world.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct VersionedCollisionReader {
    pub id: String,
    pub epoch: String,
    pub seq: u64,
    pub object_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct VersionedCollisionSnapshot {
    pub release_id: String,
    pub world_revision: String,
    pub collision_revision: String,
    pub navigation_revision: String,
    pub collision_index_digest: [u8; 32],
    pub readers: Vec<VersionedCollisionReader>,
}

pub(crate) struct RegionalCollisionPrepared {
    readers: Vec<AuthoredLifecycleReader>,
    receipts: Vec<CollisionLifecycleReceipt>,
    versioned: Option<VersionedCollisionSnapshot>,
    native: AuthoredResidencyPrepared,
}

impl RegionalCollisionPrepared {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn abort(
        self,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) {
        self.native.abort(bodies, colliders, island_manager, joints,
            multibody_joints);
    }
}

/// Caller-owned storage for one unresolved native collision transition.
///
/// This stays outside `WorldRuntime` so production all-spawn behavior remains
/// unchanged. An opt-in caller keeps this holder beside its isolated residency
/// world, checks it when a connection epoch or authoritative reader changes,
/// and either commits the current receipt or rolls every prewarmed addition
/// back before preparing a replacement.
#[derive(Default)]
pub(crate) struct RegionalCollisionPending {
    prepared: Option<RegionalCollisionPrepared>,
}

impl RegionalCollisionPending {
    pub(crate) fn is_pending(&self) -> bool { self.prepared.is_some() }

    /// Bind one opt-in native preparation to the collision release advertised
    /// by the live readiness scope. Snapshot construction happens before the
    /// unresolved preparation is replaced: a stale wire release therefore
    /// keeps the existing prewarm intact, while an accepted replacement rolls
    /// its additions back before allocating the new union.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare_versioned_from_readiness(
        &mut self,
        world: &WorldRuntime,
        release_id: String,
        collision_revision: String,
        navigation_revision: String,
        readers: Vec<VersionedCollisionReader>,
        index: &AuthoredCollisionIndex,
        layout: &AuthoredLayout,
        residency: &AuthoredObjectResidency,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<VersionedCollisionSnapshot> {
        let snapshot = world.regional_versioned_collision_snapshot(release_id,
            collision_revision, navigation_revision, readers)?;
        self.prepare_versioned(snapshot.clone(), index, layout, residency,
            bodies, colliders, island_manager, joints, multibody_joints)?;
        Ok(snapshot)
    }

    /// Replace any unresolved preparation without allowing two prewarmed
    /// unions to coexist in the caller's native world.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare(
        &mut self,
        world: &WorldRuntime,
        residency: &AuthoredObjectResidency,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<()> {
        self.abort(bodies, colliders, island_manager, joints, multibody_joints);
        self.prepared = Some(world.prepare_regional_collision_lifecycle(residency,
            bodies, colliders, island_manager, joints, multibody_joints)?);
        Ok(())
    }

    /// Prewarm an explicit revision-bound source slice through the same
    /// one-pending-transition holder used by the regional runtime bridge.
    /// This is an opt-in fixture/adapter path for accepted releases that do not
    /// yet have an installed regional manifest.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare_versioned(
        &mut self,
        snapshot: VersionedCollisionSnapshot,
        index: &AuthoredCollisionIndex,
        layout: &AuthoredLayout,
        residency: &AuthoredObjectResidency,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<()> {
        self.abort(bodies, colliders, island_manager, joints, multibody_joints);
        anyhow::ensure!(!snapshot.release_id.is_empty(),
            "Versioned collision release ID is empty");
        anyhow::ensure!(!snapshot.world_revision.is_empty()
            && !snapshot.collision_revision.is_empty()
            && !snapshot.navigation_revision.is_empty(),
            "Versioned collision snapshot has an empty revision");
        anyhow::ensure!(snapshot.collision_index_digest == index.release_digest(),
            "Versioned collision snapshot does not match captured collision index");
        let mut seen = std::collections::HashSet::new();
        let mut readers = Vec::with_capacity(snapshot.readers.len());
        for reader in &snapshot.readers {
            anyhow::ensure!(!reader.id.is_empty() && !reader.epoch.is_empty(),
                "Versioned collision reader ID or epoch is empty");
            anyhow::ensure!(reader.seq <= MAX_SAFE_SEQUENCE,
                "Versioned collision reader sequence is unsafe");
            anyhow::ensure!(seen.insert(reader.id.as_str()),
                "Duplicate versioned collision reader {}", reader.id);
            let indices = index.select_object_ids(layout, reader.object_ids.iter()
                .map(String::as_str))?;
            readers.push((reader.id.clone(), indices));
        }
        let native = residency.prepare(layout, readers, bodies, colliders,
            island_manager, joints, multibody_joints, [0.0; 3],
            crate::physics::vehicle_collision_groups(false))?;
        self.prepared = Some(RegionalCollisionPrepared {
            readers: Vec::new(),
            receipts: Vec::new(),
            versioned: Some(snapshot),
            native,
        });
        Ok(())
    }

    /// Abort a preparation when reconnect, resume, or another authoritative
    /// update replaced the exact reader/receipt snapshot that produced it.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn abort_if_stale(
        &mut self,
        world: &WorldRuntime,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<bool> {
        let Some(prepared) = self.prepared.as_ref() else { return Ok(false) };
        anyhow::ensure!(prepared.versioned.is_none(),
            "Versioned collision preparation requires a versioned snapshot check");
        let readers = world.regional_collision_lifecycle_readers()?;
        let receipts = world.regional.collision_lifecycle_receipts(&readers)?;
        if readers == prepared.readers && receipts == prepared.receipts {
            return Ok(false);
        }
        self.abort(bodies, colliders, island_manager, joints, multibody_joints);
        Ok(true)
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn abort_if_versioned_stale(
        &mut self,
        snapshot: &VersionedCollisionSnapshot,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<bool> {
        let Some(prepared) = self.prepared.as_ref() else { return Ok(false) };
        let current = prepared.versioned.as_ref().ok_or_else(|| anyhow::anyhow!(
            "Regional collision preparation requires a runtime receipt check"))?;
        if current == snapshot { return Ok(false) }
        self.abort(bodies, colliders, island_manager, joints, multibody_joints);
        Ok(true)
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn abort(
        &mut self,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> bool {
        let Some(prepared) = self.prepared.take() else { return false };
        prepared.abort(bodies, colliders, island_manager, joints, multibody_joints);
        true
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn commit(
        &mut self,
        world: &WorldRuntime,
        residency: &mut AuthoredObjectResidency,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        queries: &mut QueryPipeline,
    ) -> anyhow::Result<AuthoredResidencyDelta> {
        let prepared = self.prepared.take().ok_or_else(|| anyhow::anyhow!(
            "Regional collision lifecycle has no pending preparation"))?;
        world.commit_regional_collision_lifecycle(residency, prepared, bodies,
            colliders, island_manager, joints, multibody_joints, queries)
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn commit_versioned(
        &mut self,
        snapshot: &VersionedCollisionSnapshot,
        residency: &mut AuthoredObjectResidency,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        queries: &mut QueryPipeline,
    ) -> anyhow::Result<AuthoredResidencyDelta> {
        let prepared = self.prepared.take().ok_or_else(|| anyhow::anyhow!(
            "Regional collision lifecycle has no pending preparation"))?;
        if prepared.versioned.as_ref() != Some(snapshot) {
            prepared.abort(bodies, colliders, island_manager, joints,
                multibody_joints);
            anyhow::bail!("Versioned collision preparation has a stale source or connection receipt");
        }
        let committed = residency.commit(prepared.native, bodies, colliders,
            island_manager, joints, multibody_joints)?;
        bodies.propagate_modified_body_positions_to_colliders(colliders);
        queries.update(colliders);
        Ok(committed)
    }
}

impl Readiness {
    pub(super) fn new(physics: &PhysicsWorld) -> Self {
        let scope = physics.active_map_definition().and_then(|map| {
            let manifest = map.regional_manifest.clone()?;
            let layout = map.authored_layout.as_ref()?;
            let digest = AuthoredCollisionIndex::release_digest_for_layout(layout).ok()?;
            let collision_index_digest = digest.iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<Vec<_>>().join("");
            Some(Scope {
                revision: physics.map_revision()?.into(),
                manifest,
                collision_index_digest,
            })
        });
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

    /// Adapt the current server-owned readiness union to the opt-in native
    /// collision lifecycle. Client-reported `ready` sectors are presentation
    /// evidence only: collision follows the authoritative required sectors and
    /// physical actor sweep. A detached connection keeps its leased vehicle as
    /// a bounds-only reader until resume or final leave removes that actor.
    fn collision_lifecycle_readers(
        &self,
        physics: &PhysicsWorld,
    ) -> anyhow::Result<Vec<AuthoredLifecycleReader>> {
        let mut ids: Vec<_> = self.clients.keys().map(String::as_str).collect();
        ids.sort_unstable();
        let mut readers = Vec::with_capacity(ids.len());
        for id in ids {
            let client = &self.clients[id];
            let actor_sweep = vehicle_collision_sweep(physics, id)?;
            if client.required.is_empty() && actor_sweep.is_none() {
                continue;
            }
            readers.push(AuthoredLifecycleReader {
                id: id.into(),
                sector_ids: client.required.iter().cloned().collect(),
                actor_sweep,
            });
        }
        Ok(readers)
    }

    fn collision_lifecycle_receipts(
        &self,
        readers: &[AuthoredLifecycleReader],
    ) -> anyhow::Result<Vec<CollisionLifecycleReceipt>> {
        readers.iter().map(|reader| {
            let client = self.clients.get(&reader.id).ok_or_else(|| anyhow::anyhow!(
                "Regional collision reader {} has no readiness receipt", reader.id))?;
            Ok(CollisionLifecycleReceipt {
                id: reader.id.clone(),
                epoch: client.epoch.clone(),
                seq: client.seq,
            })
        }).collect()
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
    collision_index_digest: String,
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

fn vehicle_interest_bounds(
    config: &VehicleConfig,
    pose: &Isometry<f32>,
) -> anyhow::Result<AuthoredInterestBounds> {
    let mut min = [f32::INFINITY; 3];
    let mut max = [f32::NEG_INFINITY; 3];
    let mut include = |point: Point<f32>, radius: f32| {
        for axis in 0..3 {
            min[axis] = min[axis].min(point[axis] - radius);
            max[axis] = max[axis].max(point[axis] + radius);
        }
    };
    let ([hx, hy, hz], [cx, cy, cz]) = config.clearance_box();
    for x in [-hx, hx] {
        for y in [-hy, hy] {
            for z in [-hz, hz] {
                include(pose * point![cx + x, cy + y, cz + z], 0.0);
            }
        }
    }
    if config.wheels > 0 {
        for (track, axle) in [(config.front_track_width, config.front_axle_z),
            (config.rear_track_width, config.rear_axle_z)] {
            for side in [-0.5, 0.5] {
                for travel in wheel_travel(config) {
                    include(pose * point![side * track, config.wheel_y - travel, axle],
                        config.wheel_radius);
                }
            }
        }
    }
    AuthoredInterestBounds::new(min, max)
}

fn vehicle_collision_sweep(
    physics: &PhysicsWorld,
    id: &str,
) -> anyhow::Result<Option<AuthoredActorSweep>> {
    let Some(vehicle) = physics.vehicles.get(id) else { return Ok(None) };
    let Some(body) = physics.bodies.get(vehicle.body) else {
        anyhow::bail!("Regional collision actor {id} has no native body");
    };
    let occupied_pose = *body.position();
    let mut projected_pose = occupied_pose;
    projected_pose.translation.vector += body.linvel() * SIMULATION_DT;
    projected_pose.rotation = UnitQuaternion::from_scaled_axis(body.angvel() * SIMULATION_DT)
        * projected_pose.rotation;
    let occupied = vehicle_interest_bounds(&vehicle.config, &occupied_pose)?;
    let projected = vehicle_interest_bounds(&vehicle.config, &projected_pose)?;

    let (half, offset) = vehicle.config.clearance_box();
    let mut radius = (Vector::from(half) + Vector::from(offset).abs()).norm();
    if vehicle.config.wheels > 0 {
        let max_travel = wheel_travel(&vehicle.config)[1];
        for (track, axle) in [(vehicle.config.front_track_width, vehicle.config.front_axle_z),
            (vehicle.config.rear_track_width, vehicle.config.rear_axle_z)] {
            radius = radius.max(vector![0.5 * track,
                vehicle.config.wheel_y.abs() + max_travel,
                axle].norm() + vehicle.config.wheel_radius);
        }
    }
    let angular = radius * occupied_pose.rotation.angle_to(&projected_pose.rotation);
    let uncertainty = (vehicle.config.engine_force / vehicle.config.mass.max(1.0)).abs()
        * SIMULATION_DT * SIMULATION_DT + 0.01;
    Ok(Some(AuthoredActorSweep {
        occupied,
        projected,
        padding: [uncertainty + angular, 0.01 + angular, uncertainty + angular],
    }))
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
    /// Source-only adapter for the IW1 opt-in path. Runtime callers continue
    /// using the complete installed collision world until the native lifecycle
    /// gate is accepted and explicitly activated.
    pub(crate) fn regional_collision_lifecycle_readers(
        &self,
    ) -> anyhow::Result<Vec<AuthoredLifecycleReader>> {
        self.regional.collision_lifecycle_readers(&self.physics)
    }

    /// Construct an opt-in versioned lifecycle receipt from the exact release
    /// identity already advertised by the live readiness scope. This prevents
    /// a caller from combining an accepted wire receipt with a collision index
    /// derived from another map revision before native prewarm allocation.
    pub(crate) fn regional_versioned_collision_snapshot(
        &self,
        release_id: String,
        collision_revision: String,
        navigation_revision: String,
        readers: Vec<VersionedCollisionReader>,
    ) -> anyhow::Result<VersionedCollisionSnapshot> {
        let scope = self.regional.scope.as_ref().ok_or_else(|| anyhow::anyhow!(
            "Versioned collision snapshot requires a regional readiness scope"))?;
        let map = self.physics.active_map_definition().ok_or_else(||
            anyhow::anyhow!("Versioned collision snapshot requires an active map"))?;
        let layout = map.authored_layout.as_ref().ok_or_else(||
            anyhow::anyhow!("Versioned collision snapshot requires an authored layout"))?;
        let world_revision = self.physics.map_revision().ok_or_else(||
            anyhow::anyhow!("Versioned collision snapshot requires a map revision"))?;
        anyhow::ensure!(scope.revision == world_revision,
            "Regional readiness scope does not match active map revision");
        let collision_index_digest =
            AuthoredCollisionIndex::release_digest_for_layout(layout)?;
        let digest_hex = collision_index_digest.iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<Vec<_>>().join("");
        anyhow::ensure!(scope.collision_index_digest == digest_hex,
            "Regional readiness scope does not match active collision index");
        Ok(VersionedCollisionSnapshot {
            release_id,
            world_revision: world_revision.into(),
            collision_revision,
            navigation_revision,
            collision_index_digest,
            readers,
        })
    }

    /// Bind the current server-owned readiness readers and vehicle sweeps to a
    /// versioned native collision snapshot. Stable object IDs are resolved
    /// from the captured collision index before the snapshot can prewarm any
    /// Rapier allocation. This remains an opt-in IW1 adapter and does not
    /// change the installed all-spawn collision world.
    pub(crate) fn regional_versioned_collision_snapshot_from_readiness(
        &self,
        release_id: String,
        collision_revision: String,
        navigation_revision: String,
    ) -> anyhow::Result<VersionedCollisionSnapshot> {
        let map = self.physics.active_map_definition().ok_or_else(||
            anyhow::anyhow!("Versioned collision snapshot requires an active map"))?;
        let layout = map.authored_layout.as_ref().ok_or_else(||
            anyhow::anyhow!("Versioned collision snapshot requires an authored layout"))?;
        let manifest = map.regional_manifest.as_ref().ok_or_else(||
            anyhow::anyhow!("Versioned collision snapshot requires a regional manifest"))?;
        let indexed_handles: Vec<_> = self.physics.bodies.iter().filter_map(|(handle, body)|
            (body.is_fixed() && body.user_data > 0
                && body.user_data <= layout.objects.len() as u128).then_some(handle)).collect();
        let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &self.physics.bodies, &self.physics.colliders)?;
        let readers = self.regional_collision_lifecycle_readers()?;
        let receipts = self.regional.collision_lifecycle_receipts(&readers)?;
        let mut receipts: HashMap<_, _> = receipts.into_iter()
            .map(|receipt| (receipt.id.clone(), receipt)).collect();
        let resolved = index.lifecycle_readers(manifest, readers)?;
        let mut versioned = Vec::with_capacity(resolved.len());
        for (id, indices) in resolved {
            let receipt = receipts.remove(&id).ok_or_else(|| anyhow::anyhow!(
                "Regional collision reader {id} has no versioned readiness receipt"))?;
            let object_ids = indices.into_iter().map(|object_index|
                layout.objects[object_index].id.clone()).collect();
            versioned.push(VersionedCollisionReader {
                id,
                epoch: receipt.epoch,
                seq: receipt.seq,
                object_ids,
            });
        }
        anyhow::ensure!(receipts.is_empty(),
            "Versioned readiness snapshot left unresolved collision receipts");
        self.regional_versioned_collision_snapshot(release_id,
            collision_revision, navigation_revision, versioned)
    }

    /// Prewarm the current authoritative readiness union in an explicitly
    /// supplied native residency world. This is the source-only IW1 bridge:
    /// it binds selections to the active map's measured collision index, but
    /// does not replace or remove any collision from the installed world.
    /// The caller must commit or abort the returned preparation after its
    /// delivery/readiness receipt has resolved.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare_regional_collision_lifecycle(
        &self,
        residency: &AuthoredObjectResidency,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<RegionalCollisionPrepared> {
        let map = self.physics.active_map_definition().ok_or_else(||
            anyhow::anyhow!("Regional collision lifecycle requires an active map"))?;
        let layout: &AuthoredLayout = map.authored_layout.as_ref().ok_or_else(||
            anyhow::anyhow!("Regional collision lifecycle requires an authored layout"))?;
        anyhow::ensure!(!layout.repeat,
            "Regional collision lifecycle requires one bounded authored layout");
        let manifest = map.regional_manifest.as_ref().ok_or_else(||
            anyhow::anyhow!("Regional collision lifecycle requires a regional manifest"))?;
        let indexed_handles: Vec<_> = self.physics.bodies.iter().filter_map(|(handle, body)|
            (body.is_fixed() && body.user_data > 0
                && body.user_data <= layout.objects.len() as u128).then_some(handle)).collect();
        let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &self.physics.bodies, &self.physics.colliders)?;
        let readers = self.regional_collision_lifecycle_readers()?;
        let receipts = self.regional.collision_lifecycle_receipts(&readers)?;
        let native = residency.prepare_lifecycle(&index, manifest, layout,
            readers.clone(), bodies, colliders,
            island_manager, joints, multibody_joints, [0.0; 3],
            crate::physics::vehicle_collision_groups(false))?;
        Ok(RegionalCollisionPrepared { readers, receipts, versioned: None, native })
    }

    /// Admit an opt-in preparation only while the exact authoritative reader
    /// snapshot and accepted readiness receipts that produced it are current.
    /// Query structures are synchronized before the caller can release actor
    /// movement into the newly admitted collision union.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn commit_regional_collision_lifecycle(
        &self,
        residency: &mut AuthoredObjectResidency,
        prepared: RegionalCollisionPrepared,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        queries: &mut QueryPipeline,
    ) -> anyhow::Result<AuthoredResidencyDelta> {
        if prepared.versioned.is_some() {
            prepared.abort(bodies, colliders, island_manager, joints,
                multibody_joints);
            anyhow::bail!("Versioned collision preparation requires a versioned commit");
        }
        let readers = self.regional_collision_lifecycle_readers()?;
        let receipts = self.regional.collision_lifecycle_receipts(&readers)?;
        if readers != prepared.readers || receipts != prepared.receipts {
            prepared.abort(bodies, colliders, island_manager, joints,
                multibody_joints);
            anyhow::bail!(
                "Regional collision preparation has a stale readiness receipt");
        }
        let committed = residency.commit(prepared.native, bodies, colliders,
            island_manager, joints, multibody_joints)?;
        bodies.propagate_modified_body_positions_to_colliders(colliders);
        queries.update(colliders);
        Ok(committed)
    }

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
            "collision_index_digest":scope.collision_index_digest,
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
                || request.collision_index_digest != scope.collision_index_digest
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
