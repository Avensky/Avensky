//! First, inactive mall-door native fixture. The installed mall never calls this
//! module. A trusted content binding is required before any geometry is created.
//! Room admission, all-actor swept clearance, snapshots and durable state are
//! subsequent gates; a successful fixture cannot activate commercial content.
use anyhow::{ensure, Context};
use rapier3d::prelude::*;
use serde::Deserialize;
use sha2::{Digest, Sha256};

const MAX_MANIFEST: usize = 64 * 1024;
const MAX_LEAF: usize = 256 * 1024;
const MAX_ASSET: usize = 64 * 1024 * 1024;
const MAX_ANGLE_STEP: f32 = 0.025;
const OPEN_ANGLE: f32 = -std::f32::consts::FRAC_PI_2;
// Stable identity from the frozen private candidate manifest, not its shop label.
const GE02_STABLE_DOOR_ID: &str = "sd-plaza-bonita/GE02/entry-01";

fn digest(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    format: String,
    version: u32,
    door_id: String,
    candidate_id: String,
    registered: bool,
    active: bool,
    original_source_preserved: bool,
    frame: Frame,
    source_inputs: Vec<Source>,
    artifacts: Vec<Artifact>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Frame {
    hinge: [f32; 3],
    axis: [f32; 3],
    closed_angle_radians: f32,
    open_angle_radians: f32,
}
#[derive(Deserialize)]
struct Source { path: String, sha256: String }
#[derive(Deserialize)]
struct Artifact { file: String, sha256: String, bytes: usize }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Leaf {
    format: String,
    door_id: String,
    hinge_source_position: [f32; 3],
    axis: [f32; 3],
    closed_angle_radians: f32,
    open_angle_radians: f32,
    role: String,
    vertices: Vec<[f32; 3]>,
    indices: Vec<[u32; 3]>,
}

/// Values from a server-selected, immutable release receipt, never from a
/// client or the unverified incoming manifest.
struct Expected<'a> {
    candidate: &'a str,
    door: &'a str,
    manifest_sha: &'a str,
}
struct Bundle<'a> {
    manifest: &'a [u8],
    original_unit: &'a [u8],
    original_collision: &'a [u8],
    static_collision: &'a [u8],
    leaf_collision: &'a [u8],
    static_art: &'a [u8],
    leaf_art: &'a [u8],
}

struct VerifiedLeaf {
    hinge: [f32; 3],
    shape: SharedShape,
}
fn axis_and_angles(axis: [f32; 3], closed: f32, open: f32) -> bool {
    axis == [0.0, 1.0, 0.0] && closed == 0.0
        && (open - OPEN_ANGLE).abs() < 1e-6
}
fn source_matches(manifest: &Manifest, suffix: &str, bytes: &[u8]) -> bool {
    if bytes.is_empty() || bytes.len() > MAX_ASSET { return false; }
    let mut found = manifest.source_inputs.iter().filter(|r| r.path.ends_with(suffix));
    found.next().is_some_and(|r| r.sha256 == digest(bytes)) && found.next().is_none()
}
fn artifact_matches(manifest: &Manifest, name: &str, bytes: &[u8]) -> bool {
    if bytes.is_empty() || bytes.len() > MAX_ASSET { return false; }
    let mut found = manifest.artifacts.iter().filter(|r| r.file == name);
    found.next().is_some_and(|r| r.bytes == bytes.len() && r.sha256 == digest(bytes))
        && found.next().is_none()
}
impl VerifiedLeaf {
    /// Verify original + replacement collision, original GE02 chunk and both
    /// rendered pieces against the trusted manifest. This checks identity, not
    /// the semantic correctness of the remaining static triangle mesh. The
    /// existing static-mall decoder must also validate that mesh before a room
    /// can install a replacement. No registry or physics world is mutated.
    fn verify(expected: &Expected<'_>, bundle: &Bundle<'_>) -> anyhow::Result<Self> {
        ensure!(!bundle.manifest.is_empty() && bundle.manifest.len() <= MAX_MANIFEST
            && digest(bundle.manifest) == expected.manifest_sha, "door manifest revision mismatch");
        let m: Manifest = serde_json::from_slice(bundle.manifest).context("invalid door manifest")?;
        ensure!(m.format == "avensky-private-ge02-door-preparation" && m.version == 1
            && m.candidate_id == expected.candidate && m.door_id == expected.door
            && !m.registered && !m.active && m.original_source_preserved, "invalid inactive door identity");
        ensure!(m.frame.hinge.iter().all(|v| v.is_finite() && v.abs() <= 512.0)
            && axis_and_angles(m.frame.axis, m.frame.closed_angle_radians, m.frame.open_angle_radians),
            "unsupported hinge frame");
        ensure!(source_matches(&m, "/unit-ge02.v1.glb", bundle.original_unit)
            && source_matches(&m, "/shopping-mall-colliders.v1.bin", bundle.original_collision),
            "original mall source mismatch");
        for (name, bytes) in [
            ("Mall-Static-Without-GE02-Leaf.bin", bundle.static_collision),
            ("GE02-Hinged-Leaf-Collision.json", bundle.leaf_collision),
            ("GE02-Static.v1.glb", bundle.static_art),
            ("GE02-Hinged-Leaf.v1.glb", bundle.leaf_art),
        ] {
            ensure!(artifact_matches(&m, name, bytes), "door artifact mismatch: {name}");
        }
        ensure!(bundle.leaf_collision.len() <= MAX_LEAF, "oversized leaf");
        let leaf: Leaf = serde_json::from_slice(bundle.leaf_collision).context("invalid leaf collision")?;
        ensure!(leaf.format == "avensky-private-door-collision" && leaf.role == "walls"
            && leaf.door_id == expected.door && leaf.hinge_source_position == m.frame.hinge
            && axis_and_angles(leaf.axis, leaf.closed_angle_radians, leaf.open_angle_radians),
            "leaf identity or hinge mismatch");
        ensure!((3..=4096).contains(&leaf.vertices.len()) && (1..=8192).contains(&leaf.indices.len())
            && leaf.vertices.iter().flatten().all(|v| v.is_finite() && v.abs() <= 8.0),
            "invalid leaf bounds or counts");
        let points: Vec<Point<Real>> = leaf.vertices.iter().map(|v| point![v[0], v[1], v[2]]).collect();
        for [a,b,c] in &leaf.indices {
            let (a,b,c) = (*a as usize,*b as usize,*c as usize);
            ensure!(a < points.len() && b < points.len() && c < points.len()
                && a != b && b != c && a != c, "invalid leaf triangle index");
            ensure!((points[b]-points[a]).cross(&(points[c]-points[a])).norm_squared() > 1e-14,
                "degenerate leaf triangle");
        }
        Ok(Self { hinge: m.frame.hinge,
            shape: SharedShape::trimesh_with_flags(points, leaf.indices, TriMeshFlags::FIX_INTERNAL_EDGES) })
    }

    /// Inactive candidate preflight: bind all original/replacement files,
    /// reuse the production static decoder, and reject any closed-state
    /// collision difference other than the faces transferred to this leaf.
    /// Return uncached source geometry only; installation remains a later gate.
    fn verify_partition(expected: &Expected<'_>, bundle: &Bundle<'_>,
        descriptor: &[u8]) -> anyhow::Result<(Self, super::road_colliders::RoadAsset)> {
        let verified = Self::verify(expected, bundle)?;
        let leaf: Leaf = serde_json::from_slice(bundle.leaf_collision)?;
        let closed_faces: Vec<[[f32; 3]; 3]> = leaf.indices.iter().map(|tri| {
            tri.map(|i| {
                let v = leaf.vertices[i as usize];
                std::array::from_fn(|axis| v[axis] + verified.hinge[axis])
            })
        }).collect();
        let candidate = super::shopping_mall::decode_door_partition(
            descriptor, bundle.original_collision, bundle.static_collision,
            &digest(bundle.static_collision), &closed_faces)?;
        Ok((verified, candidate))
    }

    /// Rigid, unit-scale placement only. A nonuniformly scaled mall needs a
    /// separate cooked leaf/hinge contract; do not silently distort the swing.
    fn hinge_pose(&self, mall: &Isometry<Real>) -> Isometry<Real> {
        *mall * Isometry::translation(self.hinge[0],self.hinge[1],self.hinge[2])
    }
    fn spawn(&self, mall: &Isometry<Real>, bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet, groups: InteractionGroups) -> RigidBodyHandle {
        let body = bodies.insert(RigidBodyBuilder::kinematic_position_based()
            .position(self.hinge_pose(mall)).build());
        colliders.insert_with_parent(ColliderBuilder::new(self.shape.clone())
            .collision_groups(groups).build(), body, bodies);
        body
    }
}

/// An inactive, revision-bound prepared installation. Owns candidate shapes
/// rather than looking them up in the legacy asset-id/size cache. The complete
/// original/replacement partition is validated before any world mutation.
struct PreparedInstallation {
    manifest_sha: String,
    static_sha: String,
    door_id: String,
    original_model_sha: String,
    canonical_size: [Real; 3],
    leaf: VerifiedLeaf,
    static_shapes: Vec<(String, SharedShape)>,
}
struct InstalledFixture {
    static_body: RigidBodyHandle,
    leaf_body: RigidBodyHandle,
    leaf_collider: ColliderHandle,
    transaction: FixtureTransaction,
}

/// Inactive fixture-owned queue fence. The allocation token distinguishes
/// independent installations even if synthetic physics sets reuse handles.
/// This is not a WorldRuntime physics-generation or an actual tick receipt.
#[derive(Default)]
struct FixtureTransaction {
    identity: std::sync::Arc<()>,
    serial: std::cell::Cell<u64>,
    generation: std::cell::Cell<Option<u64>>,
    retired: std::cell::Cell<bool>,
    pending: std::cell::RefCell<Option<std::sync::Arc<()>>>,
    confirmed: std::cell::RefCell<Option<ConfirmedDoorSnapshot>>,
}

impl InstalledFixture {
    fn require_active(&self) -> anyhow::Result<()> {
        ensure!(!self.transaction.retired.get(), "fixture installation retired");
        Ok(())
    }

    // Legacy synthetic fixtures use generation 1. An explicitly reserved
    // generation must be bound before any transaction, and cannot be rebound.
    fn fixture_generation(&self) -> u64 {
        self.transaction.generation.get().unwrap_or(1)
    }
    fn bind_reserved_generation(&self, binding: &RoomBinding<'_>,
        reservation: ReservedFixtureGeneration) -> anyhow::Result<()> {
        self.require_active()?;
        let generation = reservation.0.installation_generation;
        ensure!(valid_fixture_generation(generation)
            && reservation.0 == ConfirmedDoorScope::from_binding(binding, generation)
            && self.transaction.generation.get().is_none()
            && self.transaction.serial.get() == 0
            && self.transaction.pending.borrow().is_none()
            && self.transaction.confirmed.borrow().is_none(),
            "invalid or already started fixture generation");
        self.transaction.generation.set(Some(generation));
        Ok(())
    }

    /// Inactive fixture only. Resolve the exact collider allowed to be excluded
    /// from the obstruction census. A valid-looking unrelated handle, stale
    /// pose, detached collider, sensor, disabled body or substituted mesh
    /// must never authorize a sweep. No live room admission is implied.
    fn motion_collider(&self, leaf: &VerifiedLeaf, motion: &Motion<'_>,
        hinge: &Isometry<Real>, bodies: &RigidBodySet, colliders: &ColliderSet)
        -> anyhow::Result<ColliderHandle> {
        self.require_active()?;
        ensure!(self.static_body != self.leaf_body, "aliased door bodies");
        let frame = bodies.get(self.static_body).context("missing static fixture body")?;
        ensure!(frame.is_fixed() && frame.is_enabled(), "invalid static fixture body");
        let body = bodies.get(self.leaf_body).context("missing leaf body")?;
        ensure!(body.body_type() == RigidBodyType::KinematicPositionBased && body.is_enabled()
            && body.colliders() == &[self.leaf_collider], "invalid leaf body ownership");
        let collider = colliders.get(self.leaf_collider).context("missing leaf collider")?;
        ensure!(collider.parent() == Some(self.leaf_body) && collider.is_enabled()
            && !collider.is_sensor(), "invalid leaf collider ownership");
        // PreparedInstallation clones the immutable SharedShape. Compare the
        // underlying concrete mesh allocation, not merely its AABB or counts.
        let expected_mesh = leaf.shape.as_trimesh().context("missing verified leaf mesh")?;
        let actual_mesh = collider.shape().as_trimesh().context("missing installed leaf mesh")?;
        ensure!(std::ptr::eq(expected_mesh, actual_mesh), "substituted leaf mesh");
        let expected_pose = motion.pose(hinge);
        let matches_pose = |pose: &Isometry<Real>| {
            let distance = (pose.translation.vector - expected_pose.translation.vector).norm();
            let angle = pose.rotation.angle_to(&expected_pose.rotation);
            distance.is_finite() && distance <= 1e-4 && angle.is_finite() && angle <= 1e-4
        };
        ensure!(matches_pose(body.position()) && matches_pose(collider.position()),
            "leaf pose not synchronized");
        Ok(self.leaf_collider)
    }
}

impl PreparedInstallation {
    fn prepare(expected: &Expected<'_>, bundle: &Bundle<'_>, descriptor: &[u8])
        -> anyhow::Result<Self> {
        let (leaf, candidate) = VerifiedLeaf::verify_partition(expected, bundle, descriptor)?;
        // Cook only validated candidate faces. Do not populate or consult
        // road_colliders::prepared_shapes (original id/size cache).
        let original_model_sha = candidate.lods.first().context("missing original model identity")?.sha256.clone();
        let canonical_size = candidate.size;
        let mut static_shapes = Vec::with_capacity(candidate.colliders.len());
        for mesh in candidate.colliders {
            let points = mesh.vertices.iter().map(|v| point![v[0], v[1], v[2]]).collect();
            let shape = SharedShape::trimesh_with_flags(points, mesh.indices, TriMeshFlags::FIX_INTERNAL_EDGES);
            static_shapes.push((mesh.role, shape));
        }
        Ok(Self { manifest_sha: expected.manifest_sha.to_owned(),
            static_sha: digest(bundle.static_collision), door_id: expected.door.to_owned(),
            original_model_sha, canonical_size, leaf, static_shapes })
    }

    /// Fresh fixture placement only. No removal of the registered original,
    /// no live room admission, no production registry/cache mutation.
    /// Both static and moving geometry have completed preparation before
    /// allocation; the caller supplies server-selected identity and transform.
    fn install(&self, manifest_sha: &str, static_sha: &str, mall: &Isometry<Real>,
        bodies: &mut RigidBodySet, colliders: &mut ColliderSet,
        groups: InteractionGroups) -> anyhow::Result<InstalledFixture> {
        ensure!(manifest_sha == self.manifest_sha && static_sha == self.static_sha,
            "prepared door installation revision mismatch");
        ensure!(mall.translation.vector.iter().all(|v| v.is_finite())
            && mall.rotation.coords.iter().all(|v| v.is_finite()), "invalid mall placement");
        let static_body = bodies.insert(RigidBodyBuilder::fixed().position(*mall).build());
        for (_, shape) in &self.static_shapes {
            colliders.insert_with_parent(ColliderBuilder::new(shape.clone())
                .collision_groups(groups).build(), static_body, bodies);
        }
        let leaf_body = self.leaf.spawn(mall, bodies, colliders, groups);
        let leaf_collider = bodies[leaf_body].colliders()[0];
        Ok(InstalledFixture { static_body, leaf_body, leaf_collider,
            transaction: FixtureTransaction::default() })
    }
}

/// A server-selected receipt for one placement in one effective room revision.
/// This is NOT a wire type: the client may not supply the source binding,
/// interaction stations, owner transform or room membership. The measured
/// station receipt and actual candidate residency still need activation gates.
#[derive(Clone, Copy)]
struct RoomBinding<'a> {
    room_id: usize,
    map_id: &'a str,
    map_revision: &'a str,
    owner_id: &'a str,
    door_id: &'a str,
    manifest_sha: &'a str,
    static_sha: &'a str,
    stations: [[Real; 3]; 2],
}

impl PreparedInstallation {
    /// Resolve only the original registered placement. The candidate must
    /// agree with that placement's model revision and canonical dimensions.
    /// This checks source identity and transform, not installed candidate
    /// collider ownership. Never spawn or remove a body in this preflight.
    fn resolve_placement(&self, map: &super::block_colliders::BlockColliderFile,
        binding: &RoomBinding<'_>) -> anyhow::Result<Isometry<Real>> {
        ensure!(binding.map_id == map.map_id && !binding.owner_id.is_empty()
            && self.door_id == binding.door_id && self.manifest_sha == binding.manifest_sha
            && self.static_sha == binding.static_sha, "door content binding mismatch");
        let layout = map.authored_layout.as_ref().context("missing authored room")?;
        ensure!(layout.map_id == map.map_id && !layout.repeat, "ambiguous authored placement");
        let mut matches = layout.objects.iter().filter(|o| o.id == binding.owner_id);
        let owner = matches.next().context("missing door placement owner")?;
        ensure!(matches.next().is_none(), "duplicate placement owner");
        let model = owner.model.as_ref().context("missing mall model")?;
        ensure!(owner.piece == "prefab-shopping-mall-galleria"
            && model.asset == "shopping-mall-galleria"
            && model.source_sha256 == self.original_model_sha
            && owner.solid && model.collision.floor && model.collision.walls && model.collision.roof,
            "owner model or collision mismatch");
        // The candidate is cooked in canonical coordinates. Scaling the leaf
        // without its frame invalidates the sweep. Reject even uniform resize.
        ensure!(owner.size == self.canonical_size
            && owner.size.iter().all(|v| v.is_finite() && *v > 0.0)
            && owner.position.iter().all(|v| v.is_finite()) && owner.yaw.is_finite(),
            "unsupported owner transform");
        let [x,z] = map.authored_anchor();
        let translation = vector![owner.position[0] + x as Real * map.cell[0],
            owner.position[1], owner.position[2] + z as Real * map.cell[1]];
        ensure!(translation.iter().all(|v| v.is_finite()), "invalid authored origin");
        let pose = Isometry::new(translation, vector![0.0,owner.yaw.to_radians(),0.0]);
        Ok(self.leaf.hinge_pose(&pose))
    }

    /// Reserve an existing stable row only after checking the current room's
    /// effective map and original source-bound placement. A single caller-owned
    /// admission registry fences reservations across transient room IDs before
    /// touching the database. The trusted room-to-saved-world mapping and live
    /// collider lifecycle still need integration. No bootstrap or socket path.
    fn reserve_existing_room_fixture_generation(&self,
        admissions: &mut ExclusiveFixtureAdmissions,
        room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>,
        connection: &mut rusqlite::Connection,
        data: &crate::social::model::SocialData, world_id: usize,
        expected: &ConfirmedDoorScope) -> anyhow::Result<ReservedFixtureGeneration> {
        ensure!(room.game.room_id == binding.room_id
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "stale effective fixture room");
        self.resolve_placement(
            room.physics.active_map_definition().context("missing effective map")?, binding)?;
        let key = StableFixtureDoorKey::regional(data, world_id, binding)?.storage_key()?;
        ensure!(!admissions.owners.contains_key(&key), "stable fixture already admitted");
        let reservation = reserve_stable_fixture_generation_sqlite(
            connection, data, world_id, expected, binding)?;
        // The transaction committed. Retain ownership even if a subsequent
        // install fails: dropping a reservation cannot authorize a new leaf.
        admissions.owners.insert(key, reservation.0.clone());
        Ok(reservation)
    }

    /// Inactive, isolated physics fixture only. Never insert this candidate
    /// beside the registered original mall in the room's own physics sets.
    /// Resolve the admitted room's transform again before any allocation.
    /// A consumed reservation remains fenced even if an installation fails.
    fn install_reserved_fixture(&self, admissions: &mut ExclusiveFixtureAdmissions,
        room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        data: &crate::social::model::SocialData, world_id: usize,
        reservation: ReservedFixtureGeneration,
        physics: &mut IsolatedFixturePhysics,
        groups: InteractionGroups) -> anyhow::Result<InstalledFixture> {
        let key = StableFixtureDoorKey::regional(data, world_id, binding)?.storage_key()?;
        let generation = reservation.0.installation_generation;
        ensure!(valid_fixture_generation(generation)
            && reservation.0 == ConfirmedDoorScope::from_binding(binding, generation)
            && admissions.owners.get(&key) == Some(&reservation.0),
            "wrong fixture reservation");
        ensure!(!admissions.allocations.contains_key(&key), "fixture already allocated");
        ensure!(room.game.room_id == binding.room_id
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "stale effective fixture room");
        let hinge = self.resolve_placement(
            room.physics.active_map_definition().context("missing effective map")?, binding)?;
        let mall = hinge * Isometry::translation(-self.leaf.hinge[0],-self.leaf.hinge[1],-self.leaf.hinge[2]);
        // All fallible scope checks precede allocation. A freshly allocated
        // fixture has no pending transactions and cannot have a prior generation.
        let installed = self.install(binding.manifest_sha, binding.static_sha, &mall,
            &mut physics.bodies, &mut physics.colliders, groups)?;
        installed.transaction.generation.set(Some(generation));
        admissions.allocations.insert(key, OwnedFixtureAllocation {
            identity: installed.transaction.identity.clone(),
            physics_identity: physics.identity.clone(),
            static_children: physics.bodies[installed.static_body].colliders().to_vec(),
            static_body: installed.static_body, leaf_body: installed.leaf_body,
            leaf_collider: installed.leaf_collider,
        });
        Ok(installed)
    }

    /// Inactive room-scoped clearance adapter. The future trusted tick planner
    /// must supply conservative full-step travel for every walker and solid.
    /// Read all inputs from the same borrowed room; never accept a second
    /// caller-supplied collider set or hinge transform. No body or motion is
    /// mutated here, and this is NOT permission to schedule a real step.
    fn room_swept_clear(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &Motion<'_>,
        expected_tick: u64, to: Real, walker_bounds: &[(&str, Real)],
        solid_bounds: &[(ColliderHandle, Real)]) -> anyhow::Result<bool> {
        let room_label = binding.room_id.to_string();
        ensure!(room.game.room_id == binding.room_id && room.game.tick == expected_tick
            && motion.address.room == room_label.as_str()
            && motion.address.owner == binding.owner_id && motion.address.door == binding.door_id
            && motion.address.revision == binding.manifest_sha, "stale room sweep address");
        ensure!(room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "effective room sweep revision mismatch");
        let hinge = self.resolve_placement(
            room.physics.active_map_definition().context("missing effective map")?, binding)?;
        let bodies = &room.physics.bodies;
        let colliders = &room.physics.colliders;
        let handle = installed.motion_collider(&self.leaf, motion, &hinge, bodies, colliders)?;
        let frame = bodies.get(installed.static_body).context("missing fixture frame")?;
        let mall = hinge * Isometry::translation(-self.leaf.hinge[0],-self.leaf.hinge[1],-self.leaf.hinge[2]);
        let translation_error = (frame.position().translation.vector-mall.translation.vector).norm();
        let rotation_error = frame.position().rotation.angle_to(&mall.rotation);
        ensure!(translation_error.is_finite() && translation_error <= 1e-4
            && rotation_error.is_finite() && rotation_error <= 1e-4
            && frame.colliders().len() == self.static_shapes.len(), "stale fixture frame");
        // Check the whole exact prepared frame, not just a fixed body handle.
        for (h, (_, shape)) in frame.colliders().iter().zip(self.static_shapes.iter()) {
            let c = colliders.get(*h).context("missing fixture frame collider")?;
            let a = c.shape().as_trimesh().context("wrong frame collider type")?;
            let b = shape.as_trimesh().context("wrong prepared frame type")?;
            let distance = (c.position().translation.vector-mall.translation.vector).norm();
            let angle = c.position().rotation.angle_to(&mall.rotation);
            ensure!(c.parent() == Some(installed.static_body) && c.is_enabled()
                && !c.is_sensor() && std::ptr::eq(a,b)
                && distance.is_finite() && distance <= 1e-4
                && angle.is_finite() && angle <= 1e-4, "invalid fixture frame collider");
        }
        let walkers = collect_room_walkers(room, expected_tick, walker_bounds)?;
        Ok(self.leaf.swept_clear_with_motion(&hinge, motion.angle, to, handle, colliders,
            expected_tick, TickMotion { tick: expected_tick, walkers: &walkers, solids: solid_bounds }))
    }

    /// Derive a frozen fixture census directly from the room. The owned
    /// actor IDs allow the queue boundary to mutably borrow this same room
    /// without accepting a second externally supplied obstacle census.
    /// A changed scene or free dynamics is not certified by this helper.
    fn frozen_fixture_census(&self, room: &mut crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture,
        expected_tick: u64) -> anyhow::Result<(Vec<(String, Real)>, Vec<(ColliderHandle, Real)>)> {
        ensure!(room.game.tick == expected_tick && room.game.room_id == binding.room_id
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "stale frozen fixture room");
        let solids = frozen_solid_bounds(&room.physics.bodies, &room.physics.colliders,
            installed.leaf_collider)?;
        // Synthetic fixture only. Reject inconsistent parent/collider poses
        // rather than propagating them (which would change the swept scene).
        room.physics.query_pipeline.update(&room.physics.colliders);
        let walkers = room.hub.as_ref().context("missing room hub")?
            .ge02_test_frozen_walker_bounds(&room.physics, expected_tick)?
            .into_iter().map(|(id, travel)| (id.to_owned(), travel)).collect();
        Ok((walkers, solids))
    }

    fn room_frozen_fixture_clear(&self, room: &mut crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &Motion<'_>,
        expected_tick: u64, to: Real) -> anyhow::Result<bool> {
        let (owned, solids) = self.frozen_fixture_census(room, binding, installed, expected_tick)?;
        let walkers: Vec<_> = owned.iter().map(|(id, travel)| (id.as_str(), *travel)).collect();
        self.room_swept_clear(room, binding, installed, motion,
            expected_tick, to, &walkers, &solids)
    }

    /// Use the same fixed simulation interval as the Hub predictor. The
    /// frozen census is independently regenerated at plan AND queue, so a
    /// newly scheduled target cannot inherit an older clearance decision.
    /// No live tick, free-dynamic envelope or snapshot approval is implied.
    fn plan_frozen_room_fixture_step<'a>(&self, room: &mut crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &Motion<'a>,
        expected_tick: u64) -> anyhow::Result<PlannedRoomStep<'a>> {
        let (owned, solids) = self.frozen_fixture_census(room, binding, installed, expected_tick)?;
        let walkers: Vec<_> = owned.iter().map(|(id, travel)| (id.as_str(), *travel)).collect();
        self.plan_room_fixture_step(room, binding, installed, motion,
            expected_tick, crate::physics::SIMULATION_DT, &walkers, &solids)
    }

    fn queue_frozen_room_fixture_step(&self, room: &mut crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &Motion<'_>,
        plan: &PlannedRoomStep<'_>) -> anyhow::Result<()> {
        let (owned, solids) = self.frozen_fixture_census(room, binding, installed, plan.tick)?;
        let walkers: Vec<_> = owned.iter().map(|(id, travel)| (id.as_str(), *travel)).collect();
        self.queue_room_fixture_step(room, binding, installed, motion,
            plan, crate::physics::SIMULATION_DT, &walkers, &solids)
    }

    /// Prepare a single inactive fixture step without mutating the body,
    /// authoritative motion or published state. The caller's complete
    /// whole-step obstacle bounds are still an unproven planner input.
    /// This deliberately cannot schedule a live WorldRuntime tick.
    fn plan_room_fixture_step<'a>(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &Motion<'a>,
        expected_tick: u64, dt: Real, walker_bounds: &[(&str, Real)],
        solid_bounds: &[(ColliderHandle, Real)]) -> anyhow::Result<PlannedRoomStep<'a>> {
        installed.require_active()?;
        ensure!(dt.is_finite() && dt > 0.0, "invalid fixture step duration");
        ensure!(installed.transaction.pending.borrow().is_none(), "fixture step already queued");
        let mut after = *motion;
        // Compute a proposed angle on a copy only; the actual sweep must
        // succeed before this proposal can move even the fixture leaf.
        let moves = after.advance(dt, |_,_| true);
        let clear = self.room_swept_clear(room, binding, installed, motion,
            expected_tick, after.angle, walker_bounds, solid_bounds)?;
        if moves && !clear {
            after.angle = motion.angle;
            after.blocked = true;
        }
        Ok(PlannedRoomStep { before: *motion, after, tick: expected_tick,
            map_id: binding.map_id.to_owned(), map_revision: binding.map_revision.to_owned(),
            static_sha: binding.static_sha.to_owned(), static_body: installed.static_body,
            leaf_body: installed.leaf_body, leaf_collider: installed.leaf_collider,
            installation: installed.transaction.identity.clone(),
            serial: installed.transaction.serial.get(), receipt: std::sync::Arc::new(()) })
    }

    /// Queue a synthetic kinematic target only after refreshing the complete
    /// obstruction census at the point of mutation. A caller cannot queue a
    /// stale plan merely because the room tick has not advanced. Bounds still
    /// require a trusted whole-step planner; this is not the production tick.
    fn queue_room_fixture_step(&self, room: &mut crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &Motion<'_>,
        plan: &PlannedRoomStep<'_>, dt: Real, walker_bounds: &[(&str, Real)],
        solid_bounds: &[(ColliderHandle, Real)]) -> anyhow::Result<()> {
        ensure!(plan.matches_installation(binding, installed) && *motion == plan.before
            && installed.transaction.pending.borrow().is_none()
            && installed.transaction.serial.get() == plan.serial,
            "fixture queue identity or transaction changed");
        let next_serial = plan.serial.checked_add(1).context("fixture transaction exhausted")?;
        let fresh = self.plan_room_fixture_step(room, binding, installed, motion,
            plan.tick, dt, walker_bounds, solid_bounds)?;
        ensure!(fresh.after == plan.after, "fixture queue clearance changed");
        let hinge = self.resolve_placement(
            room.physics.active_map_definition().context("missing effective map")?, binding)?;
        let body = room.physics.bodies.get_mut(installed.leaf_body).context("missing fixture leaf")?;
        body.set_next_kinematic_position(fresh.after.pose(&hinge));
        installed.transaction.serial.set(next_serial);
        *installed.transaction.pending.borrow_mut() = Some(plan.receipt.clone());
        Ok(())
    }

    /// Confirm an isolated Rapier fixture step against the actual leaf pose.
    /// The synthetic step does not advance game.tick. Production must define
    /// its own pre/post tick and snapshot transaction before using this path.
    /// A stale plan or a merely queued kinematic target is not committed.
    fn confirm_room_fixture_step(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, motion: &mut Motion<'_>,
        plan: &PlannedRoomStep<'_>) -> anyhow::Result<()> {
        ensure!(plan.matches_installation(binding, installed)
            && room.game.tick == plan.tick && room.game.room_id == binding.room_id
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "fixture commit room revision mismatch");
        ensure!(plan.serial.checked_add(1) == Some(installed.transaction.serial.get())
            && installed.transaction.pending.borrow().as_ref()
                .is_some_and(|receipt| std::sync::Arc::ptr_eq(receipt, &plan.receipt)),
            "fixture commit missing or stale queue receipt");
        let room_label = binding.room_id.to_string();
        ensure!(*motion == plan.before && motion.address.room == room_label.as_str()
            && motion.address.owner == binding.owner_id && motion.address.door == binding.door_id
            && motion.address.revision == binding.manifest_sha,
            "fixture commit motion changed");
        let hinge = self.resolve_placement(
            room.physics.active_map_definition().context("missing effective map")?, binding)?;
        installed.motion_collider(&self.leaf, &plan.after, &hinge,
            &room.physics.bodies, &room.physics.colliders)?;
        // Keep the original address/lifetime, changing only confirmed fields.
        motion.angle = plan.after.angle;
        motion.target_open = plan.after.target_open;
        motion.blocked = plan.after.blocked;
        // A stationary confirmation records a verified hold, not proof that
        // a physics step elapsed. Even holds consume their exact receipt.
        let snapshot = ConfirmedDoorSnapshot {
            scope: ConfirmedDoorScope::from_binding(binding, installed.fixture_generation()),
            state: ConfirmedDoorState { sequence: installed.transaction.serial.get(),
                tick: plan.tick, angle: motion.angle, target_open: motion.target_open,
                blocked: motion.blocked },
        };
        *installed.transaction.confirmed.borrow_mut() = Some(snapshot);
        installed.transaction.pending.borrow_mut().take();
        Ok(())
    }

    /// Fixture-only snapshot source. Never publish a queued or unconfirmed
    /// target, even if the requested desired state already changed. An actual
    /// body/collider pose mismatch or a pending transaction suppresses output.
    fn confirmed_fixture_snapshot(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture)
        -> anyhow::Result<ConfirmedDoorSnapshot> {
        installed.require_active()?;
        ensure!(installed.transaction.pending.borrow().is_none(), "door transaction pending");
        let snapshot = installed.transaction.confirmed.borrow().as_ref()
            .context("no confirmed fixture state")?.clone();
        ensure!(snapshot.scope == ConfirmedDoorScope::from_binding(binding, installed.fixture_generation())
            && snapshot.state.sequence == installed.transaction.serial.get()
            && room.game.room_id == binding.room_id && room.game.tick >= snapshot.state.tick
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "stale confirmed snapshot scope");
        let hinge = self.resolve_placement(
            room.physics.active_map_definition().context("missing effective map")?, binding)?;
        let room_label = binding.room_id.to_string();
        let motion = Motion { address: Address { room: &room_label, owner: binding.owner_id,
            door: binding.door_id, revision: binding.manifest_sha }, angle: snapshot.state.angle,
            target_open: snapshot.state.target_open, blocked: snapshot.state.blocked };
        installed.motion_collider(&self.leaf, &motion, &hinge,
            &room.physics.bodies, &room.physics.colliders)?;
        Ok(snapshot)
    }

    /// Test-only reliable room delivery boundary. The dispatcher must already
    /// have resolved the live connection identity; no recipient identity or
    /// sender is accepted from a network payload. Always send a full confirmed
    /// baseline so a replacement socket cannot inherit an old compact cursor.
    /// This is not registered in the production socket protocol.
    fn send_fixture_full(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, recipient: &str)
        -> anyhow::Result<()> {
        ensure!(!recipient.is_empty(), "empty fixture recipient");
        let tx = room.game.clients.get(recipient).context("recipient not connected in room")?;
        let snapshot = self.confirmed_fixture_snapshot(room, binding, installed)?;
        let text = serde_json::to_string(&serde_json::json!({
            "type": "ge02_fixture_full",
            "snapshot": snapshot
        }))?;
        tx.send(text).map_err(|_| anyhow::anyhow!("fixture outbox unavailable"))
    }

    /// Inactive adapter for a connection selected by the server, not by a
    /// network payload. A matching room ID alone is not sufficient: the
    /// current member must still own this exact reliable outbox. Its failure
    /// watch channel is unique per outbox and shared by Sender clones.
    /// A populated profile is a precondition, NOT an authentication check;
    /// the real dispatcher must resolve the authenticated current connection.
    fn send_fixture_full_for_connection(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, player: &str,
        connection: &crate::server::Connection) -> anyhow::Result<FixtureConnectionBaseline> {
        Self::require_fixture_connection(room, binding, player, connection)?;
        let snapshot = self.confirmed_fixture_snapshot(room, binding, installed)?;
        connection.tx.send(serde_json::to_string(&FixtureDoorWire::Full { snapshot: snapshot.clone() })?)
            .map_err(|_| anyhow::anyhow!("fixture baseline outbox unavailable"))?;
        FixtureConnectionBaseline::new(installed, player, connection, snapshot)
    }

    // Only a successfully queued full snapshot can seed a compact cursor.
    // Queue delivery is not a remote ACK. Failed sends leave the cursor intact.
    fn send_fixture_compact_for_connection(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, player: &str,
        connection: &crate::server::Connection, baseline: &mut FixtureConnectionBaseline)
        -> anyhow::Result<()> {
        let snapshot = self.confirmed_fixture_snapshot(room, binding, installed)?;
        baseline.require_current(room, binding, installed, player, connection, &snapshot)?;
        connection.tx.send(serde_json::to_string(&FixtureDoorWire::Compact { snapshot: snapshot.compact()? })?)
            .map_err(|_| anyhow::anyhow!("fixture compact outbox unavailable"))?;
        baseline.snapshot = snapshot;
        Ok(())
    }

    fn require_fixture_connection(room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, player: &str, connection: &crate::server::Connection)
        -> anyhow::Result<()> {
        ensure!(room.game.room_id == binding.room_id
            && connection.world_id == Some(binding.room_id)
            && connection.profile_id.as_ref().is_some_and(|id| !id.is_empty())
            && room.game.entities.contains_key(player), "fixture connection not admitted");
        let current = room.game.clients.get(player).context("fixture connection detached")?;
        ensure!(current.failure().same_channel(&connection.tx.failure())
            && connection.tx.failure().borrow().is_none(),
            "stale, failed or unrelated fixture outbox");
        Ok(())
    }

    /// Inactive inbound gate. Only an already authenticated, server-selected
    /// connection can be supplied by a future dispatcher. The command names
    /// the exact confirmed installation and sequence; it supplies no actor
    /// position, identity or reach. Reject an unconfirmed prior target rather
    /// than let two conflicting commands overwrite each other at one sequence.
    fn validate_fixture_command(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, player: &str,
        connection: &crate::server::Connection, baseline: &FixtureConnectionBaseline,
        motion: &Motion<'_>, command: &FixtureDoorCommand) -> anyhow::Result<()> {
        let confirmed = self.confirmed_fixture_snapshot(room, binding, installed)?;
        baseline.require_current(room, binding, installed, player, connection, &confirmed)?;
        ensure!(baseline.snapshot == confirmed, "fixture command requires delivered current baseline");
        ensure!(command.scope == confirmed.scope && command.sequence == confirmed.state.sequence,
            "stale fixture command baseline");
        ensure!(motion.address.room == binding.room_id.to_string()
            && motion.address.owner == binding.owner_id && motion.address.door == binding.door_id
            && motion.address.revision == binding.manifest_sha
            && motion.angle == confirmed.state.angle
            && motion.target_open == confirmed.state.target_open
            && motion.blocked == confirmed.state.blocked, "unconfirmed fixture motion");
        Ok(())
    }

    fn request_from_fixture_connection(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, player: &str,
        connection: &crate::server::Connection, baseline: &FixtureConnectionBaseline,
        motion: &mut Motion<'_>, command: &FixtureDoorCommand) -> bool {
        if self.validate_fixture_command(room, binding, installed, player, connection,
            baseline, motion, command).is_err() { return false; }
        let room_label = binding.room_id.to_string();
        let address = Address { room: &room_label, owner: binding.owner_id,
            door: binding.door_id, revision: binding.manifest_sha };
        self.request_from_room_walker(room, binding, player, motion, address, command.desired_open)
    }

    /// Test-only room preflight. The transport must already have authenticated
    /// actor_id for this connection. A stale member, taxi passenger, wrong map
    /// or replaced effective layout fails before any reach or motion mutation.
    /// Original map collision is still present; this is not activation.
    fn resolve_room_walker(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, actor_id: &str) -> anyhow::Result<Isometry<Real>> {
        ensure!(room.game.room_id == binding.room_id && !actor_id.is_empty()
            && room.game.clients.contains_key(actor_id) && !room.in_taxi(actor_id)
            && room.hub_walking(actor_id), "actor not admitted as room walker");
        ensure!(room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision), "effective room revision mismatch");
        self.resolve_placement(room.physics.active_map_definition().context("missing effective map")?, binding)
    }

    /// Connect the existing native reach path to the resolved effective room
    /// pose and member guard, while keeping the entire adapter test-only.
    fn request_from_room_walker(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, actor_id: &str, motion: &mut Motion<'_>,
        address: Address<'_>, desired_open: bool) -> bool {
        let room_label = binding.room_id.to_string();
        if address.room != room_label.as_str() || address.owner != binding.owner_id
            || address.door != binding.door_id || address.revision != binding.manifest_sha {
            return false;
        }
        let Ok(hinge) = self.resolve_room_walker(room, binding, actor_id) else { return false; };
        let Some(hub) = room.hub.as_ref() else { return false; };
        motion.request_from_walker(address, desired_open, hub, &room.physics, actor_id,
            &hinge, binding.stations)
    }
}

/// A desired state, not a toggle. Only a room owner may call request after
/// resolving the authenticated walking actor and authoritative reach.
/// This is not a network message and none of these checks accepts client reach.
#[derive(Clone, Copy, PartialEq, Eq)]
struct Address<'a> { room: &'a str, owner: &'a str, door: &'a str, revision: &'a str }
#[derive(Clone, Copy, PartialEq)]
struct Motion<'a> {
    address: Address<'a>,
    angle: f32,
    target_open: bool,
    blocked: bool,
}
/// Inactive snapshot codec fixture, not a production transport type. Full
/// snapshots carry the exact room/content scope; compact snapshots carry a
/// digest of that same scope and the complete confirmed state, not a delta.
/// The fixture generation is included in full and compact scope. A real
/// durable storage transaction must reserve it before installing any leaf.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, Deserialize)]
struct ConfirmedDoorScope {
    room_id: usize,
    map_id: String,
    map_revision: String,
    owner_id: String,
    door_id: String,
    manifest_sha: String,
    static_sha: String,
    installation_generation: u64,
}
impl ConfirmedDoorScope {
    fn from_binding(binding: &RoomBinding<'_>, installation_generation: u64) -> Self {
        Self { room_id: binding.room_id, map_id: binding.map_id.into(),
            map_revision: binding.map_revision.into(), owner_id: binding.owner_id.into(),
            door_id: binding.door_id.into(), manifest_sha: binding.manifest_sha.into(),
            static_sha: binding.static_sha.into(), installation_generation }
    }
    fn key(&self) -> anyhow::Result<String> {
        Ok(digest(&serde_json::to_vec(self)?))
    }
}
// Restrict generation to the exact JS integer range used by the fixture codec.
// This is a serialized high-water record and in-memory CAS model only.
// Storage must atomically persist the increment before allocating/advertising
// a new installation. Never use an untrusted client or old backup as authority.
const MAX_FIXTURE_GENERATION: u64 = (1u64 << 53) - 1;
fn valid_fixture_generation(n: u64) -> bool {
    (1..=MAX_FIXTURE_GENERATION).contains(&n)
}
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct FixtureGenerationRecord {
    last: ConfirmedDoorScope,
}
// Non-cloneable, consumed by the installation binder. Not a storage lock.
struct ReservedFixtureGeneration(ConfirmedDoorScope);
impl FixtureGenerationRecord {
    fn reserve_next(&mut self, expected: &ConfirmedDoorScope)
        -> anyhow::Result<ReservedFixtureGeneration> {
        ensure!(&self.last == expected && valid_fixture_generation(expected.installation_generation),
            "stale or invalid fixture generation record");
        let generation = expected.installation_generation.checked_add(1)
            .filter(|n| valid_fixture_generation(*n)).context("fixture generation exhausted")?;
        self.last.installation_generation = generation;
        Ok(ReservedFixtureGeneration(self.last.clone()))
    }
}

// Inactive storage fixture: use a caller-owned connection to the existing
// social SQLite database, not a second save file. The test explicitly creates
// its table and initial record; reservation never creates a missing record.
// Exact scope only: no claim about durable room identity or content migration.
fn reserve_fixture_generation_sqlite(connection: &mut rusqlite::Connection,
    expected: &ConfirmedDoorScope) -> anyhow::Result<ReservedFixtureGeneration> {
    use rusqlite::{OptionalExtension, TransactionBehavior, params};
    ensure!(valid_fixture_generation(expected.installation_generation),
        "invalid expected generation");
    let scope_key = ConfirmedDoorScope { installation_generation: 1, ..expected.clone() }.key()?;
    // Follow the existing social database durability setting. Do not return
    // a reservation before the SQLite transaction has successfully committed.
    connection.execute_batch("PRAGMA synchronous = FULL;")?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let raw: String = tx.query_row(
        "SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
        [&scope_key], |row| row.get(0)).optional()?
        .context("missing fixture generation record")?;
    let mut record: FixtureGenerationRecord = serde_json::from_str(&raw)?;
    let reservation = record.reserve_next(expected)?;
    let next = serde_json::to_string(&record)?;
    ensure!(tx.execute(
        "UPDATE ge02_fixture_generations SET document = ?1 WHERE scope_key = ?2 AND document = ?3",
        params![next, scope_key, raw])? == 1, "fixture generation CAS failed");
    tx.commit()?;
    Ok(reservation)
}

// The persisted world record and authored object identity are distinct from
// the process-local room address used by the wire fence. This remains an
// inactive GE02 fixture; only trusted server admission may supply binding.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StableFixtureDoorKey {
    server_id: String,
    world_id: usize,
    map_id: String,
    placement_id: String,
    door_id: String,
}
impl StableFixtureDoorKey {
    fn regional(data: &crate::social::model::SocialData, world_id: usize,
        binding: &RoomBinding<'_>) -> anyhow::Result<Self> {
        let world = data.worlds.get(&world_id).context("missing saved world")?;
        ensure!(data.regional_entry() == Some(world_id) && world.id == world_id
            && world.map == binding.map_id && binding.map_id == "binational_practice"
            && !data.server_id.is_empty() && !binding.owner_id.is_empty()
            && binding.door_id == GE02_STABLE_DOOR_ID, "wrong saved regional placement scope");
        Ok(Self { server_id: data.server_id.clone(), world_id,
            map_id: binding.map_id.into(), placement_id: binding.owner_id.into(),
            door_id: binding.door_id.into() })
    }
    fn storage_key(&self) -> anyhow::Result<String> {
        // Domain separate from the older exact transient-scope fixture rows.
        Ok(format!("stable-v1:{}", digest(&serde_json::to_vec(self)?)))
    }
    fn matches_scope(&self, scope: &ConfirmedDoorScope) -> bool {
        self.map_id == scope.map_id && self.placement_id == scope.owner_id
            && self.door_id == scope.door_id
    }
}
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StableFixtureGenerationRecord {
    key: StableFixtureDoorKey,
    last: ConfirmedDoorScope,
}

/// Inactive, process-local reservation fence. The fixture coordinator must
/// share one instance across all room allocations for the same saved world.
/// Retirement is limited to explicitly owned, never-stepped fixture sets.
/// Not a distributed lock or evidence of live-world eviction or activation.
#[derive(Default)]
struct ExclusiveFixtureAdmissions {
    owners: std::collections::HashMap<String, ConfirmedDoorScope>,
    allocations: std::collections::HashMap<String, OwnedFixtureAllocation>,
}

// Reserved allocation never takes arbitrary caller-owned sets. Keep all
// native removal dependencies together, with an identity independent of handles.
// No live query pipeline, joint creation or simulation step is exposed here.
struct IsolatedFixturePhysics {
    identity: std::sync::Arc<()>,
    bodies: RigidBodySet,
    colliders: ColliderSet,
    islands: IslandManager,
    joints: ImpulseJointSet,
    multibody_joints: MultibodyJointSet,
}
impl IsolatedFixturePhysics {
    fn new() -> Self {
        Self { identity: std::sync::Arc::new(()), bodies: RigidBodySet::new(),
            colliders: ColliderSet::new(), islands: IslandManager::new(),
            joints: ImpulseJointSet::new(), multibody_joints: MultibodyJointSet::new() }
    }
}

// Retain actual allocation and physics-set identities, not merely handles
// (which can be reused by independent physics sets).
struct OwnedFixtureAllocation {
    identity: std::sync::Arc<()>,
    physics_identity: std::sync::Arc<()>,
    static_children: Vec<ColliderHandle>,
    static_body: RigidBodyHandle,
    leaf_body: RigidBodyHandle,
    leaf_collider: ColliderHandle,
}
impl ExclusiveFixtureAdmissions {
    fn owns_fixture(&self, key: &StableFixtureDoorKey, scope: &ConfirmedDoorScope,
        installed: &InstalledFixture) -> anyhow::Result<()> {
        installed.require_active()?;
        let key = key.storage_key()?;
        ensure!(self.owners.get(&key) == Some(scope)
            && installed.fixture_generation() == scope.installation_generation,
            "wrong fixture reservation");
        let allocation = self.allocations.get(&key).context("fixture not allocated")?;
        ensure!(std::sync::Arc::ptr_eq(&allocation.identity, &installed.transaction.identity)
            && allocation.static_body == installed.static_body
            && allocation.leaf_body == installed.leaf_body
            && allocation.leaf_collider == installed.leaf_collider,
            "wrong fixture allocation");
        Ok(())
    }

    /// Retire only in the isolated, never-stepped fixture. All fallible
    /// preflight checks precede removal; ownership is retained on failure.
    /// This is not permission to evict occupied live-world geometry.
    fn retire_fixture(&mut self, key: &StableFixtureDoorKey, scope: &ConfirmedDoorScope,
        room: &crate::world_sessions::WorldRuntime, installed: &InstalledFixture,
        physics: &mut IsolatedFixturePhysics) -> anyhow::Result<FixtureRetirementReceipt> {
        self.owns_fixture(key, scope, installed)?;
        // Conservative test-only hold: the current server room must be empty.
        // A disconnected/leased entity or retained logical walker is still a
        // reader, even with no socket. This does not implement spatial IW1
        // residency; it intentionally over-retains rather than evict live support.
        ensure!(room.game.room_id == scope.room_id
            && room.physics.active_map_id() == Some(scope.map_id.as_str())
            && room.physics.map_revision() == Some(scope.map_revision.as_str()),
            "stale fixture retirement room");
        let hub = room.hub.as_ref().context("missing retirement walker census")?;
        ensure!(room.game.clients.is_empty() && room.game.entities.is_empty()
            && room.physics.vehicles.is_empty() && hub.ge02_test_walker_capsules().is_empty(),
            "fixture retirement held by room readers");
        let storage_key = key.storage_key()?;
        let allocation = self.allocations.get(&storage_key).context("fixture not allocated")?;
        ensure!(std::sync::Arc::ptr_eq(&allocation.physics_identity, &physics.identity),
            "wrong fixture physics set");
        ensure!(installed.transaction.pending.borrow().is_none(), "fixture transaction pending");
        let frame = physics.bodies.get(allocation.static_body).context("missing fixture frame")?;
        let leaf = physics.bodies.get(allocation.leaf_body).context("missing fixture leaf")?;
        ensure!(allocation.static_body != allocation.leaf_body
            && frame.is_fixed() && frame.colliders() == allocation.static_children.as_slice()
            && leaf.body_type() == RigidBodyType::KinematicPositionBased
            && leaf.colliders() == &[allocation.leaf_collider], "fixture body attachments changed");
        for (parent, children) in [
            (allocation.static_body, allocation.static_children.as_slice()),
            (allocation.leaf_body, std::slice::from_ref(&allocation.leaf_collider)),
        ] {
            for child in children {
                ensure!(physics.colliders.get(*child).is_some_and(|c| c.parent() == Some(parent)),
                    "fixture collider attachment changed");
            }
        }
        for handle in [allocation.leaf_body, allocation.static_body] {
            ensure!(physics.bodies.remove(handle, &mut physics.islands, &mut physics.colliders,
                &mut physics.joints, &mut physics.multibody_joints, true).is_some(),
                "fixture body removal failed");
        }
        ensure!(physics.bodies.get(allocation.static_body).is_none()
            && physics.bodies.get(allocation.leaf_body).is_none()
            && physics.colliders.get(allocation.leaf_collider).is_none()
            && allocation.static_children.iter().all(|h| physics.colliders.get(*h).is_none()),
            "fixture geometry remains after removal");
        // Invalidate the old token before releasing ownership. Even if a
        // different physics set contains the same handles, this installation
        // cannot authorize a plan, motion query or new confirmed snapshot.
        installed.transaction.retired.set(true);
        installed.transaction.confirmed.borrow_mut().take();
        // Do not delete or rewind the SQLite high-water record. A replacement
        // needs a new reservation and advances the existing generation.
        self.allocations.remove(&storage_key);
        self.owners.remove(&storage_key);
        Ok(FixtureRetirementReceipt { scope: scope.clone() })
    }
}

// Reserve across room reallocation, but not content changes: an explicit
// validated content-migration path must handle any changed revision. The
// caller still owes actual placement/room admission and exclusive live leaf
// ownership. Never bootstrap a missing high-water row or reuse legacy rows.
fn reserve_stable_fixture_generation_sqlite(connection: &mut rusqlite::Connection,
    data: &crate::social::model::SocialData, world_id: usize,
    expected: &ConfirmedDoorScope, binding: &RoomBinding<'_>)
    -> anyhow::Result<ReservedFixtureGeneration> {
    use rusqlite::{OptionalExtension, TransactionBehavior, params};
    let key = StableFixtureDoorKey::regional(data, world_id, binding)?;
    ensure!(key.matches_scope(expected) && valid_fixture_generation(expected.installation_generation),
        "invalid stable fixture expectation");
    let mut next = ConfirmedDoorScope::from_binding(binding, expected.installation_generation);
    // Room IDs may change; placement and all admitted content hashes may not.
    let mut prior_at_new_room = expected.clone();
    prior_at_new_room.room_id = binding.room_id;
    ensure!(next == prior_at_new_room, "stable fixture content migration required");
    next.installation_generation = next.installation_generation.checked_add(1)
        .filter(|n| valid_fixture_generation(*n)).context("stable fixture generation exhausted")?;
    let storage_key = key.storage_key()?;
    connection.execute_batch("PRAGMA synchronous = FULL;")?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    // Bind the caller's saved-world namespace to the actual persisted DB,
    // not only an in-memory SocialData from another server or old save.
    let social: String = tx.query_row(
        "SELECT document FROM social_state WHERE singleton = 1", [], |row| row.get(0))?;
    let saved: crate::social::model::SocialData = serde_json::from_str(&social)?;
    ensure!(StableFixtureDoorKey::regional(&saved, world_id, binding)? == key,
        "stable fixture database namespace mismatch");
    let raw: String = tx.query_row(
        "SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
        [&storage_key], |row| row.get(0)).optional()?
        .context("missing stable fixture generation record")?;
    let record: StableFixtureGenerationRecord = serde_json::from_str(&raw)?;
    ensure!(record.key == key && &record.last == expected, "stale stable fixture generation record");
    let document = serde_json::to_string(&StableFixtureGenerationRecord {
        key, last: next.clone() })?;
    ensure!(tx.execute(
        "UPDATE ge02_fixture_generations SET document = ?1 WHERE scope_key = ?2 AND document = ?3",
        params![document, storage_key, raw])? == 1, "stable fixture generation CAS failed");
    tx.commit()?;
    Ok(ReservedFixtureGeneration(next))
}

// Fixture input only: do not register this in the socket protocol.
#[derive(Clone, Debug, serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct FixtureDoorCommand {
    scope: ConfirmedDoorScope,
    sequence: u64,
    desired_open: bool,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize, Deserialize)]
struct ConfirmedDoorState {
    sequence: u64,
    tick: u64,
    angle: Real,
    target_open: bool,
    blocked: bool,
}
impl ConfirmedDoorState {
    fn valid(&self) -> bool {
        self.sequence > 0 && self.angle.is_finite()
            && (OPEN_ANGLE..=0.0).contains(&self.angle)
    }
}
#[derive(Clone, Debug, PartialEq, serde::Serialize, Deserialize)]
struct ConfirmedDoorSnapshot {
    scope: ConfirmedDoorScope,
    state: ConfirmedDoorState,
}
#[derive(serde::Serialize, Deserialize)]
struct CompactDoorSnapshot(String, u64, u64, Real, bool, bool);
impl ConfirmedDoorSnapshot {
    fn compact(&self) -> anyhow::Result<CompactDoorSnapshot> {
        let s = &self.state;
        Ok(CompactDoorSnapshot(self.scope.key()?, s.sequence, s.tick, s.angle,
            s.target_open, s.blocked))
    }
}

/// Independent receiver fixture: no shared mutable visual leaf or state
/// between clients. An authenticated full snapshot seeds a newly connected
/// replica; compact packets alone cannot establish an installation scope.
/// This is not a network admission or reconnect implementation.
// Issued only after the isolated coordinator has removed its exact
// allocation. Never accepted as client-supplied authorization.
struct FixtureRetirementReceipt {
    scope: ConfirmedDoorScope,
}
/// Inactive reliable-stream control envelope. Only a trusted server-selected
/// outbox may carry this packet; JSON parsing does not authenticate a sender.
#[derive(serde::Serialize, Deserialize)]
#[serde(tag = "type", deny_unknown_fields)]
enum FixtureDoorWire {
    #[serde(rename = "ge02_fixture_full")]
    Full { snapshot: ConfirmedDoorSnapshot },
    #[serde(rename = "ge02_fixture_compact")]
    Compact { snapshot: CompactDoorSnapshot },
    #[serde(rename = "ge02_fixture_retired")]
    Retired { scope: ConfirmedDoorScope },
}
impl FixtureRetirementReceipt {
    fn wire(&self) -> FixtureDoorWire {
        FixtureDoorWire::Retired { scope: self.scope.clone() }
    }
}
// Inactive transport receipt: an ACK is a client protocol fence, not proof
// of rendering, permission to remove native collision, or a new admission.
#[derive(serde::Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct FixtureRetirementAck {
    scope: ConfirmedDoorScope,
}
struct FixtureRetirementDelivery {
    scope: ConfirmedDoorScope,
    player: String,
    profile: String,
    outbox: crate::outbox::Sender,
    acknowledged: bool,
}
impl FixtureRetirementDelivery {
    fn send(room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        player: &str, connection: &crate::server::Connection,
        receipt: &FixtureRetirementReceipt) -> anyhow::Result<Self> {
        PreparedInstallation::require_fixture_connection(room,binding,player,connection)?;
        ensure!(valid_fixture_generation(receipt.scope.installation_generation)
            && receipt.scope == ConfirmedDoorScope::from_binding(binding,receipt.scope.installation_generation)
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision),
            "wrong fixture retirement delivery scope");
        let profile = connection.profile_id.as_ref().context("missing fixture profile")?.clone();
        connection.tx.send(serde_json::to_string(&receipt.wire())?)
            .map_err(|_| anyhow::anyhow!("fixture retirement outbox unavailable"))?;
        Ok(Self { scope: receipt.scope.clone(), player: player.into(), profile,
            outbox: connection.tx.clone(), acknowledged: false })
    }

    fn require_current(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, player: &str, connection: &crate::server::Connection)
        -> anyhow::Result<()> {
        PreparedInstallation::require_fixture_connection(room,binding,player,connection)?;
        ensure!(self.scope == ConfirmedDoorScope::from_binding(binding,self.scope.installation_generation)
            && room.physics.active_map_id() == Some(binding.map_id)
            && room.physics.map_revision() == Some(binding.map_revision)
            && self.player == player && connection.profile_id.as_deref() == Some(self.profile.as_str())
            && self.outbox.failure().same_channel(&connection.tx.failure())
            && connection.tx.failure().borrow().is_none(),
            "stale fixture retirement delivery");
        Ok(())
    }

    fn acknowledge(&mut self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, player: &str, connection: &crate::server::Connection,
        text: &str) -> anyhow::Result<()> {
        self.require_current(room,binding,player,connection)?;
        let ack: FixtureRetirementAck = serde_json::from_str(text)?;
        ensure!(ack.scope == self.scope, "wrong fixture retirement acknowledgement");
        self.acknowledged = true;
        Ok(())
    }

    // Derive the replacement baseline from the actual current installed
    // fixture, never from a client ACK or a caller-supplied snapshot. The
    // confirmed-state accessor checks pending transactions, map revision,
    // generation, placement and the native leaf pose before publication.
    fn send_confirmed_replacement_full(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, player: &str, connection: &crate::server::Connection,
        prepared: &PreparedInstallation, installed: &InstalledFixture) -> anyhow::Result<FixtureConnectionBaseline> {
        self.require_current(room,binding,player,connection)?;
        let snapshot = prepared.confirmed_fixture_snapshot(room,binding,installed)?;
        self.send_replacement_full(room,binding,player,connection,snapshot.clone())?;
        FixtureConnectionBaseline::new(installed,player,connection,snapshot)
    }

    // Synthetic transport helper, kept separate for codec-only regression.
    // A replaced connection must independently obtain a fresh admitted full
    // snapshot; an ACK never supplies the state.
    fn send_replacement_full(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, player: &str, connection: &crate::server::Connection,
        snapshot: ConfirmedDoorSnapshot) -> anyhow::Result<()> {
        self.require_current(room,binding,player,connection)?;
        ensure!(self.acknowledged, "fixture retirement not acknowledged");
        let next = self.scope.installation_generation.checked_add(1)
            .filter(|n| valid_fixture_generation(*n)).context("fixture generation exhausted")?;
        ensure!(snapshot.scope == ConfirmedDoorScope::from_binding(binding,next)
            && snapshot.state.valid(), "wrong fixture replacement baseline");
        connection.tx.send(serde_json::to_string(&FixtureDoorWire::Full { snapshot })?)
            .map_err(|_| anyhow::anyhow!("fixture replacement outbox unavailable"))
    }
}
// Server-owned, non-serializable cursor; scoped to one native allocation and
// one reliable connection. Dropping it cannot grant another connection access.
struct FixtureConnectionBaseline {
    installation: std::sync::Arc<()>,
    player: String,
    profile: String,
    outbox: crate::outbox::Sender,
    snapshot: ConfirmedDoorSnapshot,
}
impl FixtureConnectionBaseline {
    fn new(installed: &InstalledFixture, player: &str, connection: &crate::server::Connection,
        snapshot: ConfirmedDoorSnapshot) -> anyhow::Result<Self> {
        Ok(Self { installation: installed.transaction.identity.clone(), player: player.into(),
            profile: connection.profile_id.as_ref().context("missing fixture profile")?.clone(),
            outbox: connection.tx.clone(), snapshot })
    }
    fn require_current(&self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, installed: &InstalledFixture, player: &str,
        connection: &crate::server::Connection, confirmed: &ConfirmedDoorSnapshot)
        -> anyhow::Result<()> {
        PreparedInstallation::require_fixture_connection(room,binding,player,connection)?;
        ensure!(!installed.transaction.retired.get()
            && std::sync::Arc::ptr_eq(&self.installation,&installed.transaction.identity)
            && self.player == player && connection.profile_id.as_deref() == Some(self.profile.as_str())
            && self.outbox.failure().same_channel(&connection.tx.failure())
            && self.snapshot.scope == confirmed.scope
            && confirmed.state.sequence >= self.snapshot.state.sequence
            && confirmed.state.tick >= self.snapshot.state.tick
            && (confirmed.state.sequence != self.snapshot.state.sequence || confirmed == &self.snapshot),
            "stale or unrelated fixture connection baseline");
        Ok(())
    }
}

// Inactive single-door dispatcher. The server must supply its current
// connection registry and the transport-owned actor ID while holding the
// room/connection lifecycle boundary. No identity is decoded from packets.
// One entry per current connection; retirement replaces the command cursor.
enum FixtureSession {
    Active(FixtureConnectionBaseline),
    Retiring(FixtureRetirementDelivery),
}
#[derive(Default)]
struct FixtureSessions {
    peers: std::collections::HashMap<String, FixtureSession>,
}
type FixtureConnectionRegistry = std::collections::HashMap<String, crate::server::Connection>;
impl FixtureSession {
    fn matches_connection(&self, player: &str, connection: &crate::server::Connection) -> bool {
        let (owner, profile, outbox) = match self {
            Self::Active(b) => (&b.player, &b.profile, &b.outbox),
            Self::Retiring(d) => (&d.player, &d.profile, &d.outbox),
        };
        owner == player && connection.profile_id.as_deref() == Some(profile.as_str())
            && outbox.failure().same_channel(&connection.tx.failure())
    }
}
impl FixtureSessions {
    // The transport must supply the connection that actually received the
    // frame, not look it up again using only the actor ID. A queued callback
    // from a replaced socket can otherwise borrow the new socket's baseline.
    // Compare the unique outbox channel even when the profile and room match.
    fn require_inbound_origin<'a>(room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, registry: &'a FixtureConnectionRegistry,
        player: &str, origin: &crate::server::Connection)
        -> anyhow::Result<&'a crate::server::Connection> {
        let current = registry.get(player).context("fixture socket not registered")?;
        PreparedInstallation::require_fixture_connection(room,binding,player,current)?;
        PreparedInstallation::require_fixture_connection(room,binding,player,origin)?;
        ensure!(current.profile_id == origin.profile_id
            && current.tx.failure().same_channel(&origin.tx.failure()),
            "fixture inbound frame from stale or unrelated socket");
        Ok(current)
    }

    fn prune(&mut self, room: &crate::world_sessions::WorldRuntime,
        binding: &RoomBinding<'_>, registry: &FixtureConnectionRegistry) {
        self.peers.retain(|player, state| registry.get(player).is_some_and(|connection|
            PreparedInstallation::require_fixture_connection(room,binding,player,connection).is_ok()
            && state.matches_connection(player,connection)));
    }
    fn admit(&mut self, room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        registry: &FixtureConnectionRegistry, player: &str, prepared: &PreparedInstallation,
        installed: &InstalledFixture) -> anyhow::Result<()> {
        self.prune(room,binding,registry);
        ensure!(!self.peers.contains_key(player), "fixture session already admitted");
        let connection = registry.get(player).context("fixture socket not registered")?;
        let baseline = prepared.send_fixture_full_for_connection(room,binding,installed,player,connection)?;
        self.peers.insert(player.into(), FixtureSession::Active(baseline));
        Ok(())
    }
    fn command(&mut self, room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        registry: &FixtureConnectionRegistry, player: &str, origin: &crate::server::Connection,
        prepared: &PreparedInstallation, installed: &InstalledFixture,
        motion: &mut Motion<'_>, text: &str) -> anyhow::Result<bool> {
        let connection = Self::require_inbound_origin(room,binding,registry,player,origin)?;
        self.prune(room,binding,registry);
        ensure!(text.len() <= 16 * 1024, "oversized fixture command");
        let Some(FixtureSession::Active(baseline)) = self.peers.get(player) else {
            anyhow::bail!("no active fixture session");
        };
        let command: FixtureDoorCommand = serde_json::from_str(text)?;
        Ok(prepared.request_from_fixture_connection(room,binding,installed,player,connection,
            baseline,motion,&command))
    }
    fn compact(&mut self, room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        registry: &FixtureConnectionRegistry, player: &str, prepared: &PreparedInstallation,
        installed: &InstalledFixture) -> anyhow::Result<()> {
        self.prune(room,binding,registry);
        let connection = registry.get(player).context("fixture socket not registered")?;
        let Some(FixtureSession::Active(baseline)) = self.peers.get_mut(player) else {
            anyhow::bail!("no active fixture session");
        };
        prepared.send_fixture_compact_for_connection(room,binding,installed,player,connection,baseline)
    }
    fn retire(&mut self, room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        registry: &FixtureConnectionRegistry, player: &str, receipt: &FixtureRetirementReceipt)
        -> anyhow::Result<()> {
        self.prune(room,binding,registry);
        let connection = registry.get(player).context("fixture socket not registered")?;
        let Some(FixtureSession::Active(baseline)) = self.peers.get(player) else {
            anyhow::bail!("no active fixture session");
        };
        ensure!(baseline.snapshot.scope == receipt.scope, "retirement does not match admitted baseline");
        let delivery = FixtureRetirementDelivery::send(room,binding,player,connection,receipt)?;
        self.peers.insert(player.into(),FixtureSession::Retiring(delivery));
        Ok(())
    }
    fn acknowledge(&mut self, room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        registry: &FixtureConnectionRegistry, player: &str, origin: &crate::server::Connection,
        text: &str) -> anyhow::Result<()> {
        let connection = Self::require_inbound_origin(room,binding,registry,player,origin)?;
        self.prune(room,binding,registry);
        ensure!(text.len() <= 16 * 1024, "oversized fixture acknowledgement");
        let Some(FixtureSession::Retiring(delivery)) = self.peers.get_mut(player) else {
            anyhow::bail!("no retiring fixture session");
        };
        delivery.acknowledge(room,binding,player,connection,text)
    }
    fn replace(&mut self, room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
        registry: &FixtureConnectionRegistry, player: &str, prepared: &PreparedInstallation,
        installed: &InstalledFixture) -> anyhow::Result<()> {
        self.prune(room,binding,registry);
        let connection = registry.get(player).context("fixture socket not registered")?;
        let Some(FixtureSession::Retiring(delivery)) = self.peers.get(player) else {
            anyhow::bail!("no retiring fixture session");
        };
        let baseline = delivery.send_confirmed_replacement_full(room,binding,player,connection,prepared,installed)?;
        self.peers.insert(player.into(),FixtureSession::Active(baseline));
        Ok(())
    }
}

struct DoorReplica {
    scope: ConfirmedDoorScope,
    state: Option<ConfirmedDoorState>,
    retired: bool,
}
impl DoorReplica {
    fn new(scope: ConfirmedDoorScope) -> Self { Self { scope, state: None, retired: false } }
    // A trusted coordinator must deliver this boundary before any delayed
    // frames are processed. Retirement is terminal for this replica, even
    // if it never received a full baseline. A new admitted generation gets
    // a fresh replica, never a reset of this one.
    fn retire(&mut self, receipt: &FixtureRetirementReceipt) -> anyhow::Result<()> {
        ensure!(valid_fixture_generation(self.scope.installation_generation)
            && self.scope == receipt.scope, "wrong fixture retirement scope");
        self.retired = true;
        self.state = None;
        Ok(())
    }
    // Ordered fixture delivery only. Caller owns the admitted connection
    // and must never dispatch client-originated packets through this adapter.
    fn apply_trusted_wire(&mut self, text: &str) -> anyhow::Result<()> {
        match serde_json::from_str::<FixtureDoorWire>(text)? {
            FixtureDoorWire::Full { snapshot } => self.apply_full(snapshot),
            FixtureDoorWire::Compact { snapshot } => self.apply_compact(snapshot),
            FixtureDoorWire::Retired { scope } => self.retire(&FixtureRetirementReceipt { scope }),
        }
    }
    fn retirement_ack(&self) -> anyhow::Result<FixtureRetirementAck> {
        ensure!(self.retired && self.state.is_none(), "fixture replica not retired");
        Ok(FixtureRetirementAck { scope: self.scope.clone() })
    }
    fn apply_full(&mut self, snapshot: ConfirmedDoorSnapshot) -> anyhow::Result<()> {
        ensure!(!self.retired, "fixture replica retired");
        ensure!(valid_fixture_generation(self.scope.installation_generation)
            && self.scope == snapshot.scope, "wrong full door snapshot scope");
        self.apply_state(snapshot.state)
    }
    fn apply_compact(&mut self, compact: CompactDoorSnapshot) -> anyhow::Result<()> {
        ensure!(!self.retired, "fixture replica retired");
        ensure!(self.state.is_some() && compact.0 == self.scope.key()?,
            "compact snapshot requires matching full baseline");
        self.apply_state(ConfirmedDoorState { sequence: compact.1, tick: compact.2,
            angle: compact.3, target_open: compact.4, blocked: compact.5 })
    }
    fn apply_state(&mut self, next: ConfirmedDoorState) -> anyhow::Result<()> {
        ensure!(!self.retired, "fixture replica retired");
        ensure!(next.valid(), "invalid door snapshot state");
        if let Some(previous) = &self.state {
            ensure!(next.sequence >= previous.sequence && next.tick >= previous.tick,
                "stale door snapshot");
            if next.sequence == previous.sequence {
                ensure!(*previous == next, "conflicting door snapshot sequence");
                return Ok(());
            }
        }
        self.state = Some(next);
        Ok(())
    }
}

/// One synthetic step proposal, not a serializable or reusable room permit.
struct PlannedRoomStep<'a> {
    before: Motion<'a>,
    after: Motion<'a>,
    tick: u64,
    map_id: String,
    map_revision: String,
    static_sha: String,
    static_body: RigidBodyHandle,
    leaf_body: RigidBodyHandle,
    leaf_collider: ColliderHandle,
    installation: std::sync::Arc<()>,
    serial: u64,
    receipt: std::sync::Arc<()>,
}
impl PlannedRoomStep<'_> {
    fn matches_installation(&self, binding: &RoomBinding<'_>, installed: &InstalledFixture) -> bool {
        !installed.transaction.retired.get()
            && std::sync::Arc::ptr_eq(&self.installation, &installed.transaction.identity)
            && self.map_id == binding.map_id && self.map_revision == binding.map_revision
            && self.static_sha == binding.static_sha
            && self.static_body == installed.static_body && self.leaf_body == installed.leaf_body
            && self.leaf_collider == installed.leaf_collider
    }
}
impl<'a> Motion<'a> {
    fn closed(address: Address<'a>) -> Self {
        Self { address, angle: 0.0, target_open: false, blocked: false }
    }
    fn request(&mut self, address: Address<'_>, desired_open: bool, authoritative_reach: bool) -> bool {
        if address != self.address || !authoritative_reach { return false; }
        self.target_open = desired_open;
        true
    }
    /// Inactive walking-reach adapter: the room layer must supply the authenticated
    /// actor ID and resolve the address against the installed placement. The two
    /// floor points are trusted, hinge-local interaction stations on each side;
    /// they are not client positions or inferred commercial model dimensions.
    /// This fixture does not establish real GE02 station clearance or room admission.
    fn request_from_walker(
        &mut self, address: Address<'_>, desired_open: bool,
        hub: &crate::hub::Hub, physics: &crate::physics::PhysicsWorld,
        actor_id: &str, hinge: &Isometry<Real>, local_stations: [[Real; 3]; 2],
    ) -> bool {
        if address != self.address || actor_id.is_empty()
            || !hinge.translation.vector.iter().chain(hinge.rotation.coords.iter()).all(|v| v.is_finite()) {
            return false;
        }
        let Some(feet) = hub.feet(actor_id) else { return false; };
        if !feet.iter().all(|v| v.is_finite()) { return false; }
        // Fixture-only limits. Real stations must be independently measured,
        // bound to the exact content revision and admitted before use.
        if local_stations.iter().any(|s| !s.iter().all(|v| v.is_finite())
            || vector![s[0], s[1], s[2]].norm() > 2.5)
            || local_stations[0] == local_stations[1] {
            return false;
        }
        let targets = local_stations.map(|s| *hinge * point![s[0], s[1], s[2]]);
        if targets.iter().any(|p| !p.coords.iter().all(|v| v.is_finite())) { return false; }
        // Choose the nearest station rather than allowing a blocked interaction
        // to fall back to a more distant station on the far side of the door.
        let feet = point![feet[0], feet[1], feet[2]];
        let d0 = (feet - targets[0]).norm_squared();
        let d1 = (feet - targets[1]).norm_squared();
        if !d0.is_finite() || !d1.is_finite() { return false; }
        let target = if d0 <= d1 { targets[0] } else { targets[1] };
        let reachable = hub.validate_reach(actor_id, [target.x, target.y, target.z], physics, 1.25).is_ok();
        self.request(address, desired_open, reachable)
    }
    /// Bound the angular change per simulation step. Caller must test the
    /// ENTIRE swept interval, including all logical room walkers, static
    /// solids and vehicles (excluding this leaf only). An absent/failed
    /// clearance check must return false. Hold current pose on obstruction.
    /// The fixture caller is the only caller in this patch.
    fn advance(&mut self, dt: f32, mut swept_clear: impl FnMut(f32,f32)->bool) -> bool {
        if !dt.is_finite() || dt <= 0.0 { return false; }
        let goal = if self.target_open { OPEN_ANGLE } else { 0.0 };
        let limit = (dt * 1.5).min(MAX_ANGLE_STEP);
        let next = self.angle + (goal-self.angle).clamp(-limit,limit);
        if next == self.angle { self.blocked = false; return false; }
        if !swept_clear(self.angle,next) { self.blocked = true; return false; }
        self.angle = next;
        self.blocked = false;
        true
    }
    fn pose(&self, hinge: &Isometry<Real>) -> Isometry<Real> {
        *hinge * Isometry::rotation(vector![0.0,self.angle,0.0])
    }
}


/// A server-supplied logical walking capsule at a fixture tick boundary.
/// These are not client coordinates or a substitute for room admission.
#[derive(Clone, Copy)]
struct WalkerCapsule {
    center: Point<Real>,
    half_segment: Real,
    radius: Real,
}

/// Collect the actual Hub census, not a client list, and bind a complete
/// externally proven whole-step travel envelope to each stable actor ID.
/// Retained disconnected walkers are deliberately not filtered. A future
/// tick planner must prove these bounds (including recovery/seat changes);
/// this fixture checks coverage only, and never authorizes room motion.
fn collect_room_walkers(
    room: &crate::world_sessions::WorldRuntime, expected_tick: u64,
    bounds: &[(&str, Real)],
) -> anyhow::Result<Vec<(WalkerCapsule, Real)>> {
    ensure!(room.game.tick == expected_tick, "stale walker census");
    let hub = room.hub.as_ref().context("missing room hub")?;
    let mut by_id = std::collections::HashMap::new();
    for &(id, travel) in bounds {
        ensure!(!id.is_empty() && travel.is_finite() && travel >= 0.0
            && by_id.insert(id, travel).is_none(), "invalid walker travel bound");
    }
    let mut result = Vec::new();
    for (id, center, half_segment, radius) in hub.ge02_test_walker_capsules() {
        let travel = by_id.remove(id).context("missing logical walker travel bound")?;
        ensure!(center.iter().all(|v| v.is_finite()), "invalid logical walker position");
        result.push((WalkerCapsule { center: point![center[0],center[1],center[2]],
            half_segment, radius }, travel));
    }
    ensure!(by_id.is_empty(), "unexpected logical walker travel bound");
    Ok(result)
}

/// Inactive fixture obstacle envelope for a frozen set of rigid poses and
/// already scheduled position-based kinematic targets. A bound encloses any
/// point of each collider throughout shortest-arc rigid interpolation. It
/// includes offset colliders and accounts for both the body origin and the
/// center-of-mass pivot. It does NOT bound free dynamics, vehicle forces,
/// contacts, recovery teleports, new targets or a changed scene.
fn frozen_solid_bounds(bodies: &RigidBodySet, colliders: &ColliderSet,
    leaf: ColliderHandle) -> anyhow::Result<Vec<(ColliderHandle, Real)>> {
    ensure!(colliders.get(leaf).is_some(), "missing fixture leaf");
    let mut result = Vec::new();
    for (handle, collider) in colliders.iter() {
        if handle == leaf || collider.is_sensor() { continue; }
        ensure!(collider.is_enabled(), "disabled frozen fixture solid");
        let pose = collider.position();
        let aabb = collider.shape().compute_aabb(pose);
        ensure!(pose.translation.vector.iter().chain(pose.rotation.coords.iter())
            .chain(aabb.mins.coords.iter()).chain(aabb.maxs.coords.iter())
            .all(|v| v.is_finite()), "invalid frozen solid geometry");
        let Some(parent) = collider.parent() else {
            // Unparented colliders cannot move in this isolated step.
            result.push((handle, 0.0));
            continue;
        };
        let body = bodies.get(parent).context("missing frozen solid parent")?;
        ensure!(body.is_enabled(), "disabled frozen solid parent");
        let current = body.position();
        let relative = collider.position_wrt_parent().context("missing frozen solid local pose")?;
        let expected = *current * *relative;
        let offset = (expected.translation.vector - pose.translation.vector).norm();
        let rotation = expected.rotation.angle_to(&pose.rotation);
        ensure!(offset.is_finite() && offset <= 1e-4 && rotation.is_finite()
            && rotation <= 1e-4, "stale frozen solid pose");
        if body.is_fixed() {
            result.push((handle, 0.0));
            continue;
        }
        ensure!(body.body_type() == RigidBodyType::KinematicPositionBased,
            "dynamic or velocity-based solid envelope unproven");
        let next = body.next_position();
        ensure!(next.translation.vector.iter().chain(next.rotation.coords.iter())
            .all(|v| v.is_finite()), "invalid frozen kinematic target");
        let angle = current.rotation.angle_to(&next.rotation);
        let origin = Point::from(current.translation.vector);
        let com = *body.center_of_mass();
        let local_com = current.inverse_transform_point(&com);
        let next_com = *next * local_com;
        // World AABB corners bound every point, including offsets from
        // either possible interpolation pivot. Arc length is conservative
        // for every intermediate orientation, not only endpoint chord length.
        let radius = |pivot: &Point<Real>| {
            vector![
                (aabb.mins.x-pivot.x).abs().max((aabb.maxs.x-pivot.x).abs()),
                (aabb.mins.y-pivot.y).abs().max((aabb.maxs.y-pivot.y).abs()),
                (aabb.mins.z-pivot.z).abs().max((aabb.maxs.z-pivot.z).abs())
            ].norm()
        };
        let origin_travel = (next.translation.vector - current.translation.vector).norm()
            + angle * radius(&origin);
        let com_travel = (next_com - com).norm() + angle * radius(&com);
        ensure!(origin_travel.is_finite() && com_travel.is_finite(),
            "invalid frozen solid travel");
        let bound = origin_travel.max(com_travel) + 0.0002;
        ensure!(bound.is_finite(), "invalid frozen solid bound");
        result.push((handle, bound));
    }
    Ok(result)
}

/// Trusted server tick coverage. Each bound encloses the maximum motion of
/// ANY point of that obstacle over the entire proposed step, including
/// angular movement for vehicles. A walker keeps its capsule dimensions.
/// Bounds must come from authoritative motion planning (not client input or
/// endpoint distance alone). Actual room collection remains a later gate.
struct TickMotion<'a> {
    tick: u64,
    walkers: &'a [(WalkerCapsule, Real)],
    solids: &'a [(ColliderHandle, Real)],
}

/// For a rigid panel rotating around Y, the distance to a stationary solid
/// can decrease by at most radius * angular displacement. Use that bound
/// around each interval midpoint, rather than testing only endpoint poses.
/// Subdivide uncertain intervals; an unsupported query, near contact or
/// exhausted refinement is a HOLD, never proof of clearance.
const SWEEP_SKIN: Real = 0.0001;
const SWEEP_DEPTH: u8 = 8;
fn interval_clear(
    shape: &dyn Shape, radius: Real, hinge: &Isometry<Real>,
    from: Real, to: Real, other: &dyn Shape, other_pose: &Isometry<Real>,
    depth: u8, other_travel: Real,
) -> bool {
    let mid = (from + to) * 0.5;
    // Keep the full obstacle envelope at every subdivision. It is a bound
    // relative to its initial pose, not a velocity or a per-interval bound.
    let travel = radius * (to - from).abs() * 0.5 + SWEEP_SKIN + other_travel;
    if !travel.is_finite() { return false; }
    let pose = *hinge * Isometry::rotation(vector![0.0, mid, 0.0]);
    let a = shape.compute_aabb(&pose);
    let b = other.compute_aabb(other_pose);
    if !a.mins.coords.iter().chain(a.maxs.coords.iter())
        .chain(b.mins.coords.iter()).chain(b.maxs.coords.iter()).all(|v| v.is_finite()) {
        return false;
    }
    // Cheap rejection for distant solids, including large compound fixtures.
    if (0..3).any(|i| a.maxs[i] + travel < b.mins[i] || b.maxs[i] + travel < a.mins[i]) {
        return true;
    }
    match rapier3d::parry::query::distance(&pose, shape, other_pose, other) {
        Ok(d) if d.is_finite() && d > travel => true,
        Ok(d) if d.is_finite() && d > SWEEP_SKIN + other_travel && depth > 0 && mid != from && mid != to => {
            interval_clear(shape, radius, hinge, from, mid, other, other_pose, depth - 1, other_travel)
                && interval_clear(shape, radius, hinge, mid, to, other, other_pose, depth - 1, other_travel)
        }
        _ => false,
    }
}

impl VerifiedLeaf {
    /// Inactive fixture only: include every supplied logical walker and every
    /// nonsensor collider except this exact moving leaf. Static frame contact
    /// is not whitelisted. A false positive holds the door, pending a measured
    /// frame/clearance fixture. No room code invokes this yet.
    /// Stationary synthetic fixture convenience only. Never use this zero-
    /// motion wrapper for a live room tick.
    fn swept_clear(
        &self, hinge: &Isometry<Real>, from: Real, to: Real,
        leaf_collider: ColliderHandle, colliders: &ColliderSet,
        walkers: &[WalkerCapsule],
    ) -> bool {
        let walker_bounds: Vec<_> = walkers.iter().map(|w| (*w, 0.0)).collect();
        let solid_bounds: Vec<_> = colliders.iter()
            .filter(|(handle, c)| *handle != leaf_collider && !c.is_sensor())
            .map(|(handle, _)| (handle, 0.0)).collect();
        self.swept_clear_with_motion(hinge, from, to, leaf_collider, colliders, 0,
            TickMotion { tick: 0, walkers: &walker_bounds, solids: &solid_bounds })
    }

    /// Same-step conservative obstruction fixture. Require an explicit finite
    /// bound for every nonsensor collider except this exact leaf, including
    /// immobile solids (zero). No implicit static fallback for missing actors.
    /// The caller must collect all logical room walkers and provide a valid
    /// bound for their entire movement. This is not yet a room caller.
    fn swept_clear_with_motion(
        &self, hinge: &Isometry<Real>, from: Real, to: Real,
        leaf_collider: ColliderHandle, colliders: &ColliderSet,
        expected_tick: u64, motion: TickMotion<'_>,
    ) -> bool {
        if motion.tick != expected_tick { return false; }
        if !from.is_finite() || !to.is_finite()
            || !(OPEN_ANGLE..=0.0).contains(&from) || !(OPEN_ANGLE..=0.0).contains(&to)
            || (from-to).abs() > MAX_ANGLE_STEP + 1e-6
            || !hinge.translation.vector.iter().chain(hinge.rotation.coords.iter()).all(|v| v.is_finite())
            || colliders.get(leaf_collider).is_none() {
            return false;
        }
        // A local AABB corner gives a conservative upper bound on every
        // point's horizontal distance from the hinge. No licensed dimensions.
        let bounds = self.shape.compute_aabb(&Isometry::identity());
        let x = bounds.mins.x.abs().max(bounds.maxs.x.abs());
        let z = bounds.mins.z.abs().max(bounds.maxs.z.abs());
        let radius = x.hypot(z);
        if !radius.is_finite() || radius <= 0.0 { return false; }
        let valid_bound = |travel: Real| travel.is_finite() && travel >= 0.0;
        let mut bounds_by_handle = std::collections::HashMap::new();
        for &(handle, travel) in motion.solids {
            let Some(collider) = colliders.get(handle) else { return false; };
            if handle == leaf_collider || collider.is_sensor() || !valid_bound(travel)
                || bounds_by_handle.insert(handle, travel).is_some() { return false; }
        }
        let clear = |other: &dyn Shape, pose: &Isometry<Real>, travel: Real| {
            interval_clear(&*self.shape, radius, hinge, from, to, other, pose, SWEEP_DEPTH, travel)
        };
        for (w, travel) in motion.walkers {
            if !valid_bound(*travel) { return false; }
            if !w.center.coords.iter().all(|v| v.is_finite())
                || !w.radius.is_finite() || w.radius <= 0.0 || w.radius > 8.0
                || !w.half_segment.is_finite() || w.half_segment < 0.0 || w.half_segment > 8.0 {
                return false;
            }
            let capsule = SharedShape::capsule_y(w.half_segment, w.radius);
            let pose = Isometry::translation(w.center.x, w.center.y, w.center.z);
            if !clear(&*capsule, &pose, *travel) { return false; }
        }
        for (handle, c) in colliders.iter() {
            if handle == leaf_collider || c.is_sensor() { continue; }
            let Some(&travel) = bounds_by_handle.get(&handle) else { return false; };
            if !clear(c.shape(), c.position(), travel) { return false; }
        }
        true
    }
}


#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    const CANDIDATE: &str = "synthetic-ge02-contract-only";
    const DOOR: &str = "synthetic-door";
    const ORIGINAL: &[u8] = b"synthetic original unit";
    const OLD_COLLISION: &[u8] = b"synthetic original collision";
    const STATIC: &[u8] = b"synthetic replacement collision";
    const STATIC_ART: &[u8] = b"synthetic static art";
    const LEAF_ART: &[u8] = b"synthetic leaf art";

    fn fixture() -> (Vec<u8>, Vec<u8>) { fixture_for_door(DOOR) }
    fn fixture_for_door(door: &str) -> (Vec<u8>, Vec<u8>) {
        // Generic test panel: not commercial coordinates or triangles.
        let leaf = serde_json::to_vec(&json!({
            "format":"avensky-private-door-collision","doorId":door,"role":"walls",
            "hingeSourcePosition":[1.0,0.0,2.0],"axis":[0.0,1.0,0.0],
            "closedAngleRadians":0.0,"openAngleRadians":OPEN_ANGLE,
            "vertices":[[0.0,0.1,0.0],[0.0,2.0,0.0],[0.0,2.0,-1.0],[0.0,0.1,-1.0]],
            "indices":[[0,1,2],[0,2,3]]
        })).unwrap();
        (manifest_for_door(&leaf,door),leaf)
    }
    fn manifest(leaf: &[u8]) -> Vec<u8> { manifest_for_door(leaf,DOOR) }
    fn manifest_for_door(leaf: &[u8], door: &str) -> Vec<u8> {
        let artifact = |name: &str, bytes: &[u8]| json!({"file":name,"bytes":bytes.len(),"sha256":digest(bytes)});
        serde_json::to_vec(&json!({
            "format":"avensky-private-ge02-door-preparation","version":1,
            "doorId":door,"candidateId":CANDIDATE,"registered":false,"active":false,"originalSourcePreserved":true,
            "frame":{"hinge":[1.0,0.0,2.0],"axis":[0.0,1.0,0.0],"closedAngleRadians":0.0,"openAngleRadians":OPEN_ANGLE},
            "sourceInputs":[{"path":"fixture/unit-ge02.v1.glb","sha256":digest(ORIGINAL)},
                {"path":"fixture/shopping-mall-colliders.v1.bin","sha256":digest(OLD_COLLISION)}],
            "artifacts":[artifact("Mall-Static-Without-GE02-Leaf.bin",STATIC),
                artifact("GE02-Hinged-Leaf-Collision.json",leaf),artifact("GE02-Static.v1.glb",STATIC_ART),
                artifact("GE02-Hinged-Leaf.v1.glb",LEAF_ART)]
        })).unwrap()
    }
    fn bundle<'a>(m: &'a [u8], l: &'a [u8]) -> Bundle<'a> {
        Bundle { manifest:m, original_unit:ORIGINAL, original_collision:OLD_COLLISION,
            static_collision:STATIC, leaf_collision:l, static_art:STATIC_ART, leaf_art:LEAF_ART }
    }
    fn verified(m: &[u8], l: &[u8]) -> anyhow::Result<VerifiedLeaf> {
        VerifiedLeaf::verify(&Expected { candidate:CANDIDATE, door:DOOR, manifest_sha:&digest(m) }, &bundle(m,l))
    }
    fn address() -> Address<'static> {
        Address { room:"fixture-room", owner:"fixture-placement",door:DOOR,revision:"fixture-revision" }
    }
    #[test]
    fn ge02_door_room_preflight_binds_effective_owner_and_rejects_stale_members() {
        // Use the existing public synthetic mall variant, never private art.
        // This test resolves the original placement but does not install a leaf.
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        room.enable_hub();
        let map = room.physics.active_map_definition().unwrap().clone();
        let owner_id = "south-bay-plaza-bonita-mall";
        let owner = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == owner_id).unwrap();
        let model = owner.model.as_ref().unwrap();
        let (m,l) = fixture();
        let prepared = PreparedInstallation {
            manifest_sha: digest(&m), static_sha: digest(STATIC), door_id: DOOR.into(),
            original_model_sha: model.source_sha256.clone(), canonical_size: owner.size,
            leaf: verified(&m,&l).unwrap(), static_shapes: vec![],
        };
        let revision = room.physics.map_revision().unwrap().to_owned();
        let binding = RoomBinding { room_id: 7, map_id: &map.map_id, map_revision: &revision,
            owner_id, door_id: DOOR, manifest_sha: &prepared.manifest_sha, static_sha: &prepared.static_sha,
            stations: [[-0.7,0.025,-0.5],[0.7,0.025,-0.5]] };
        let baseline = prepared.resolve_placement(&map,&binding).unwrap();
        let [ax,az] = map.authored_anchor();
        let pose = Isometry::new(vector![owner.position[0]+ax as Real*map.cell[0],owner.position[1],
            owner.position[2]+az as Real*map.cell[1]],vector![0.0,owner.yaw.to_radians(),0.0]);
        assert!((baseline.translation.vector-prepared.leaf.hinge_pose(&pose).translation.vector).norm()<1e-4);
        for (position,yaw) in [([12.0,3.2,-9.0],40.0),([-20.0,5.5,14.0],-80.0)] {
            let mut changed = map.clone();
            let o = changed.authored_layout.as_mut().unwrap().objects.iter_mut().find(|o|o.id==owner_id).unwrap();
            o.position=position; o.yaw=yaw;
            let hinge = prepared.resolve_placement(&changed,&binding).unwrap();
            let expected=Isometry::new(vector![position[0]+ax as Real*map.cell[0],position[1],
                position[2]+az as Real*map.cell[1]],vector![0.0,yaw.to_radians(),0.0]);
            let expected=prepared.leaf.hinge_pose(&expected);
            assert!((hinge.translation.vector-expected.translation.vector).norm()<1e-4);
            assert!(hinge.rotation.angle_to(&expected.rotation)<1e-4);
        }
        for change in 0..5 {
            let mut changed=map.clone();
            let layout=changed.authored_layout.as_mut().unwrap();
            let index=layout.objects.iter().position(|o|o.id==owner_id).unwrap();
            match change {
                0=>layout.objects[index].size[0]*=1.01,
                1=>layout.objects[index].model.as_mut().unwrap().source_sha256="stale".into(),
                2=>layout.objects[index].model.as_mut().unwrap().collision.walls=false,
                3=>{let duplicate=layout.objects[index].clone();layout.objects.push(duplicate);},
                _=>layout.repeat=true,
            }
            assert!(prepared.resolve_placement(&changed,&binding).is_err());
        }
        assert!(prepared.resolve_placement(&map,&RoomBinding{static_sha:"wrong",..binding}).is_err());
        assert!(prepared.resolve_placement(&map,&RoomBinding{manifest_sha:"wrong",..binding}).is_err());
        assert!(prepared.resolve_placement(&map,&RoomBinding{owner_id:"missing",..binding}).is_err());

        let (tx,_rx)=crate::outbox::channel();
        let position=baseline.translation.vector;
        room.hub.as_mut().unwrap().place_test_walker("walker",[position.x,position.y,position.z],true);
        assert!(prepared.resolve_room_walker(&room,&binding,"walker").is_err());
        room.game.clients.insert("walker".into(),tx);
        assert!(prepared.resolve_room_walker(&room,&binding,"walker").is_ok());
        assert!(prepared.resolve_room_walker(&room,&RoomBinding{room_id:8,..binding},"walker").is_err());
        assert!(prepared.resolve_room_walker(&room,&RoomBinding{map_revision:"stale",..binding},"walker").is_err());
        assert!(prepared.resolve_room_walker(&room,&RoomBinding{map_id:"wrong",..binding},"walker").is_err());
        assert!(prepared.resolve_room_walker(&room,&binding,"other").is_err());
        let a=Address{room:"7",owner:owner_id,door:DOOR,revision:&prepared.manifest_sha};
        let mut motion=Motion::closed(a);
        assert!(!prepared.request_from_room_walker(&room,&binding,"walker",&mut motion,
            Address{room:"8",..a},true));
        assert!(!motion.target_open);
        room.game.clients.remove("walker");
        assert!(!prepared.request_from_room_walker(&room,&binding,"walker",&mut motion,a,true));
        assert!(!motion.target_open);
    }
    #[test]
    fn ge02_door_room_census_covers_retained_walkers_and_rejects_incomplete_bounds() {
        let (m,l) = fixture();
        let leaf = verified(&m,&l).unwrap();
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        let tick = room.game.tick;
        assert!(collect_room_walkers(&room,tick,&[]).is_err());
        room.enable_hub();
        assert!(collect_room_walkers(&room,tick,&[]).unwrap().is_empty());
        for yaw in [0.0,0.71,-1.2] {
            let mall = Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
            let hinge = leaf.hinge_pose(&mall);
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let body = leaf.spawn(&mall,&mut bodies,&mut colliders,InteractionGroups::all());
            let handle = bodies[body].colliders()[0];
            let far = hinge * point![4.0,0.0,4.0];
            let near = hinge * point![0.0,0.0,-0.5];
            let (tx,_rx) = crate::outbox::channel();
            room.game.clients.insert("requester".into(),tx);
            room.place_test_walker("requester",[far.x,far.y,far.z],true);
            // Retained, unconnected and airborne: still a logical obstacle.
            room.place_test_walker("peer",[near.x,near.y,near.z],false);
            let bounds = [("requester",0.0),("peer",0.0)];
            let census = collect_room_walkers(&room,tick,&bounds).unwrap();
            assert_eq!(census.len(),2);
            assert!((census[0].0.center.y-near.y-0.81).abs()<1e-5);
            assert_eq!(census[0].0.radius,0.29);
            assert_eq!(census[0].0.half_segment,0.52);
            assert!(!leaf.swept_clear_with_motion(&hinge,0.0,-MAX_ANGLE_STEP,handle,
                &colliders,tick,TickMotion{tick,walkers:&census,solids:&[]}));
            assert!(collect_room_walkers(&room,tick+1,&bounds).is_err());
            assert!(collect_room_walkers(&room,tick,&bounds[..1]).is_err());
            assert!(collect_room_walkers(&room,tick,&[bounds[0],bounds[1],bounds[1]]).is_err());
            assert!(collect_room_walkers(&room,tick,&[bounds[0],bounds[1],("other",0.0)]).is_err());
            assert!(collect_room_walkers(&room,tick,&[bounds[0],("peer",Real::NAN)]).is_err());
            assert!(collect_room_walkers(&room,tick,&[bounds[0],("peer",-0.1)]).is_err());
            room.place_test_walker("peer",[Real::NAN,near.y,near.z],false);
            assert!(collect_room_walkers(&room,tick,&bounds).is_err());
            room.hub.as_mut().unwrap().remove("peer");
            assert!(collect_room_walkers(&room,tick,&bounds).is_err());
            let remaining = collect_room_walkers(&room,tick,&bounds[..1]).unwrap();
            assert!(leaf.swept_clear_with_motion(&hinge,0.0,-MAX_ANGLE_STEP,handle,
                &colliders,tick,TickMotion{tick,walkers:&remaining,solids:&[]}));
        }
    }

    #[tokio::test]
    async fn ge02_door_connected_walkers_command_confirmed_motion_from_both_sides() {
        use tokio::sync::watch;
        use crate::spawn::Team;
        fn socket(profile: Option<&str>, world: usize)
            -> (crate::server::Connection, crate::outbox::Receiver) {
            let (tx, rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (social, _) = watch::channel(None);
            let (input_tx, input) = watch::channel(None);
            (crate::server::Connection { tx, frame: frame.into(), social, input_tx, input,
                profile_id: profile.map(str::to_owned), staging_session: None,
                world_id: Some(world), garage_departure: None, team: Team::Blue }, rx)
        }
        fn admit(room: &mut crate::world_sessions::WorldRuntime, id: &str,
            socket: &crate::server::Connection) {
            room.join(id, socket.tx.clone(), socket.frame.clone(), socket.input.clone(), None, 10);
        }
        fn packets(rx: &mut crate::outbox::Receiver) -> Vec<ConfirmedDoorSnapshot> {
            let mut result = Vec::new();
            while let Ok(message) = rx.try_recv() {
                let packet: serde_json::Value = serde_json::from_str(&message).unwrap();
                if packet["type"] == "ge02_fixture_full" {
                    result.push(serde_json::from_value(packet["snapshot"].clone()).unwrap());
                }
            }
            result
        }
        let (m,l) = fixture();
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        room.enable_hub();
        let map = room.physics.active_map_definition().unwrap().clone();
        let owner_id = "south-bay-plaza-bonita-mall";
        let owner = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == owner_id).unwrap();
        let frame_shape = SharedShape::trimesh_with_flags(
            vec![point![8.0,0.0,8.0],point![8.0,2.0,8.0],point![9.0,0.0,8.0]],
            vec![[0,1,2]], TriMeshFlags::FIX_INTERNAL_EDGES);
        let prepared = PreparedInstallation {
            manifest_sha: digest(&m), static_sha: digest(STATIC), door_id: DOOR.into(),
            original_model_sha: owner.model.as_ref().unwrap().source_sha256.clone(),
            canonical_size: owner.size, leaf: verified(&m,&l).unwrap(),
            static_shapes: vec![("walls".into(),frame_shape)],
        };
        let revision = room.physics.map_revision().unwrap().to_owned();
        let binding = RoomBinding { room_id:7,map_id:&map.map_id,map_revision:&revision,
            owner_id,door_id:DOOR,manifest_sha:&prepared.manifest_sha,static_sha:&prepared.static_sha,
            stations:[[-0.7,0.025,-0.5],[0.7,0.025,-0.5]] };
        let hinge = prepared.resolve_placement(&map,&binding).unwrap();
        let mall = hinge * Isometry::translation(-prepared.leaf.hinge[0],-prepared.leaf.hinge[1],-prepared.leaf.hinge[2]);
        // Isolate synthetic geometry before admitting actors. Keep the effective
        // map and source placement identity for the scope check; no real mall
        // collision is altered outside this test and no live world tick runs.
        room.physics.bodies = RigidBodySet::new();
        room.physics.colliders = ColliderSet::new();
        let installed = prepared.install(&prepared.manifest_sha,&prepared.static_sha,&mall,
            &mut room.physics.bodies,&mut room.physics.colliders,InteractionGroups::all()).unwrap();
        let floor = room.physics.colliders.insert(ColliderBuilder::cuboid(5.0,0.2,5.0)
            .position(hinge * Isometry::translation(0.0,-0.2,0.0)).build());
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        room.physics.query_pipeline.update(&room.physics.colliders);
        let tick = room.game.tick;
        let mut motion = Motion::closed(Address{room:"7",owner:owner_id,door:DOOR,revision:&prepared.manifest_sha});
        let (left,mut left_rx) = socket(Some("fixture-left"),7);
        let (right,mut right_rx) = socket(Some("fixture-right"),7);
        admit(&mut room,"left",&left);
        admit(&mut room,"right",&right);
        let feet = |side: Real, height: Real| {
            let p = hinge * point![side*1.5,height,-0.5];
            [p.x,p.y,p.z]
        };
        room.place_test_walker("left",feet(-1.0,0.025),true);
        room.place_test_walker("right",feet(1.0,0.025),true);
        let frame = room.physics.bodies[installed.static_body].colliders()[0];
        let solids = [(frame,0.0),(floor,0.0)];
        // This fixture holds walkers and all non-leaf solids fixed, so the
        // explicit zero travel bounds are exact for the isolated step only.
        let walkers = [("left",0.0),("right",0.0)];
        let dt = 1.0/60.0;
        let initial = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&solids).unwrap();
        prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&initial,
            dt,&walkers,&solids).unwrap();
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&initial).unwrap();
        let baseline = prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap();
        assert_eq!(baseline.state.sequence,1);
        assert_eq!(baseline.state.angle,0.0);
        let mut pipeline=PhysicsPipeline::new();
        let mut islands=IslandManager::new();
        let mut broad=DefaultBroadPhase::new();
        let mut narrow=NarrowPhase::new();
        let mut joints=ImpulseJointSet::new();
        let mut multi=MultibodyJointSet::new();
        let mut ccd=CCDSolver::new();
        // Route both positive interactions through the same registry-owned
        // dispatcher used by the stale-origin and retirement regressions.
        // The synthetic sockets are admitted room members, not actual WS clients.
        let registry = FixtureConnectionRegistry::from([
            ("left".to_owned(),left.clone()),("right".to_owned(),right.clone())]);
        let mut sessions = FixtureSessions::default();
        sessions.admit(&room,&binding,&registry,"left",&prepared,&installed).unwrap();
        sessions.admit(&room,&binding,&registry,"right",&prepared,&installed).unwrap();
        assert_eq!(packets(&mut left_rx),vec![baseline.clone()]);
        assert_eq!(packets(&mut right_rx),vec![baseline.clone()]);
        let mut left_replica = DoorReplica::new(baseline.scope.clone());
        let mut right_replica = DoorReplica::new(baseline.scope.clone());
        left_replica.apply_full(baseline.clone()).unwrap();
        right_replica.apply_full(baseline.clone()).unwrap();
        let mut previous = baseline.clone();
        for (id, conn, desired) in [("left",&left,true),("right",&right,false)] {
            let command = FixtureDoorCommand { scope:previous.scope.clone(),
                sequence:previous.state.sequence, desired_open:desired };
            let wire = serde_json::to_string(&command).unwrap();
            let (peer,peer_conn) = if desired {("right",&right)} else {("left",&left)};
            // Reject the same otherwise-valid command from a different floor
            // or airborne actor, preserving the actual confirmed target.
            room.place_test_walker(id,feet(if desired {-1.0} else {1.0},5.025),true);
            assert!(!sessions.command(&room,&binding,&registry,id,conn,
                &prepared,&installed,&mut motion,&wire).unwrap());
            room.place_test_walker(id,feet(if desired {-1.0} else {1.0},0.025),false);
            assert!(!sessions.command(&room,&binding,&registry,id,conn,
                &prepared,&installed,&mut motion,&wire).unwrap());
            room.place_test_walker(id,feet(if desired {-1.0} else {1.0},0.025),true);
            assert_ne!(motion.target_open,desired);
            assert!(sessions.command(&room,&binding,&registry,id,peer_conn,
                &prepared,&installed,&mut motion,&wire).is_err());
            assert_ne!(motion.target_open,desired);
            assert!(sessions.command(&room,&binding,&registry,id,conn,
                &prepared,&installed,&mut motion,&wire).unwrap());
            assert_eq!(motion.target_open,desired);
            assert_eq!(motion.angle,previous.state.angle);
            // A conflicting second request at this sequence cannot change the
            // unconfirmed desired state before a physical transaction.
            let conflicting = FixtureDoorCommand {desired_open:!desired,..command.clone()};
            let conflicting_wire = serde_json::to_string(&conflicting).unwrap();
            assert!(!sessions.command(&room,&binding,&registry,peer,peer_conn,
                &prepared,&installed,&mut motion,&conflicting_wire).unwrap());
            assert_eq!(motion.target_open,desired);
            let plan = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
                tick,dt,&walkers,&solids).unwrap();
            assert!(!plan.after.blocked);
            assert_ne!(plan.after.angle,previous.state.angle);
            prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
                dt,&walkers,&solids).unwrap();
            assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).is_err());
            assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).is_err());
            pipeline.step(&vector![0.0,-9.81,0.0],&IntegrationParameters{dt,..Default::default()},
                &mut islands,&mut broad,&mut narrow,&mut room.physics.bodies,&mut room.physics.colliders,
                &mut joints,&mut multi,&mut ccd,Some(&mut room.physics.query_pipeline),&(),&());
            prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).unwrap();
            let now = prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap();
            assert_eq!(now.state.sequence,previous.state.sequence+1);
            assert_eq!(now.state.target_open,desired);
            assert!(!sessions.command(&room,&binding,&registry,id,conn,
                &prepared,&installed,&mut motion,&wire).unwrap());
            let fresh_command = FixtureDoorCommand {scope:now.scope.clone(),sequence:now.state.sequence,desired_open:!desired};
            let fresh_wire = serde_json::to_string(&fresh_command).unwrap();
            assert!(!sessions.command(&room,&binding,&registry,id,conn,
                &prepared,&installed,&mut motion,&fresh_wire).unwrap());
            // A current command is still fenced until this connection has
            // been sent its new confirmed state; peer cursors are independent.
            let Some(FixtureSession::Active(right_cursor)) = sessions.peers.get_mut("right") else {
                panic!("missing admitted right cursor");
            };
            assert!(prepared.send_fixture_compact_for_connection(&room,&binding,&installed,"left",&left,right_cursor).is_err());
            assert_eq!(right_cursor.snapshot,previous);
            sessions.compact(&room,&binding,&registry,"left",&prepared,&installed).unwrap();
            assert!(matches!(sessions.peers.get("left"),Some(FixtureSession::Active(cursor)) if cursor.snapshot == now));
            assert!(matches!(sessions.peers.get("right"),Some(FixtureSession::Active(cursor)) if cursor.snapshot == previous));
            sessions.compact(&room,&binding,&registry,"right",&prepared,&installed).unwrap();
            assert!(matches!(sessions.peers.get("right"),Some(FixtureSession::Active(cursor)) if cursor.snapshot == now));
            // The room may have other messages; only the compact fixture wire updates this replica.
            for (rx, replica) in [(&mut left_rx,&mut left_replica),(&mut right_rx,&mut right_replica)] {
                let mut count = 0;
                while let Ok(message) = rx.try_recv() {
                    let packet: serde_json::Value = serde_json::from_str(&message).unwrap();
                    if packet["type"] == "ge02_fixture_compact" {
                        replica.apply_trusted_wire(&message).unwrap();
                        count += 1;
                    }
                }
                assert_eq!(count,1);
                assert_eq!(replica.state.as_ref(),Some(&now.state));
            }
            // Delivering a current baseline cannot resurrect a stale
            // sequence from the same connection.
            assert!(!sessions.command(&room,&binding,&registry,id,conn,
                &prepared,&installed,&mut motion,&wire).unwrap());
            assert_eq!(motion.target_open,desired);
            previous = now;
        }
        assert_eq!(motion.angle,0.0);
        assert!(!motion.target_open);
        assert_eq!(room.game.tick,tick);
        assert_eq!(room.physics.bodies.len(),2);
        assert_eq!(room.physics.colliders.len(),3);

        // Repeat positive command admission through the actual Server
        // registry and room locks, not the hand-built registry above.
        // Identity and room admission are still synthetic; no WebSocket
        // action is registered, and the test owns these disposable sets.
        let server = crate::server::Server::ge02_fixture_server();
        server.register("left".into(),left.clone()).await.unwrap();
        server.register("right".into(),right.clone()).await.unwrap();
        server.runtimes.lock().await.insert(7,
            std::sync::Arc::new(tokio::sync::Mutex::new(room)));
        let wire = serde_json::to_string(&FixtureDoorCommand {
            scope:previous.scope.clone(), sequence:previous.state.sequence, desired_open:true
        }).unwrap();
        let unexpected = |_: &crate::world_sessions::WorldRuntime,
            _: &FixtureConnectionRegistry, _: &crate::server::Connection|
            -> anyhow::Result<bool> { panic!("rejected transport reached door dispatch") };
        assert!(server.with_ge02_fixture_dispatch("left",&right,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("left",&left,8,unexpected).await.is_err());
        assert!(!motion.target_open);
        assert!(server.with_ge02_fixture_dispatch("left",&left,7,|room,registry,origin|
            sessions.command(room,&binding,registry,"left",origin,
                &prepared,&installed,&mut motion,&wire)).await.unwrap());
        assert!(motion.target_open);
        assert_eq!(motion.angle,previous.state.angle);
        // Simulate a registry replacement before its room membership is
        // attached. Neither old nor new transport may borrow the prior cursor.
        let (replacement,_replacement_rx) = socket(Some("fixture-left"),7);
        server.connections.lock().await.insert("left".into(),replacement.clone());
        assert!(server.with_ge02_fixture_dispatch("left",&left,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("left",&replacement,7,unexpected).await.is_err());
        assert!(motion.target_open);
        let runtime = server.runtimes.lock().await.remove(&7).unwrap();
        let room = runtime.lock().await;
        assert_eq!(room.game.tick,tick);
        assert_eq!(room.physics.bodies.len(),2);
        assert_eq!(room.physics.colliders.len(),3);
    }

    #[test]
    fn ge02_door_retirement_ack_is_bound_to_current_connection() {
        use tokio::sync::watch;
        use crate::spawn::Team;
        fn socket() -> (crate::server::Connection, crate::outbox::Receiver) {
            let (tx, rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (social, _) = watch::channel(None);
            let (input_tx, input) = watch::channel(None);
            (crate::server::Connection { tx, frame: frame.into(), social, input_tx, input,
                profile_id: Some("fixture-profile".into()), staging_session: None,
                world_id: Some(7), garage_departure: None, team: Team::Blue }, rx)
        }
        let mut room = crate::world_sessions::WorldRuntime::new(7,"binational_practice").unwrap();
        room.enable_hub();
        let revision = room.physics.map_revision().unwrap().to_owned();
        let binding = RoomBinding { room_id:7, map_id:"binational_practice",
            map_revision:&revision, owner_id:"south-bay-plaza-bonita-mall",
            door_id:GE02_STABLE_DOOR_ID, manifest_sha:"fixture-manifest", static_sha:"fixture-static",
            stations:[[0.0;3];2] };
        let (conn,mut rx) = socket();
        room.join("peer",conn.tx.clone(),conn.frame.clone(),conn.input.clone(),None,10);
        while rx.try_recv().is_ok() {}
        let scope = ConfirmedDoorScope::from_binding(&binding,2);
        // A synthetic receipt exercises delivery only, not permission to
        // retire geometry while this connected reader remains present.
        let receipt = FixtureRetirementReceipt { scope:scope.clone() };
        let mut replica = DoorReplica::new(scope.clone());
        let first = ConfirmedDoorSnapshot { scope:scope.clone(),
            state:ConfirmedDoorState { sequence:1,tick:room.game.tick,angle:0.0,
                target_open:false,blocked:false } };
        replica.apply_full(first.clone()).unwrap();
        assert!(replica.retirement_ack().is_err());
        let next = ConfirmedDoorSnapshot { scope:ConfirmedDoorScope::from_binding(&binding,3),
            state:first.state.clone() };
        let (unrelated,_unrelated_rx) = socket();
        assert!(FixtureRetirementDelivery::send(&room,&binding,"peer",&unrelated,&receipt).is_err());
        let mut delivery = FixtureRetirementDelivery::send(&room,&binding,"peer",&conn,&receipt).unwrap();
        assert!(delivery.send_replacement_full(&room,&binding,"peer",&conn,next.clone()).is_err());
        assert!(!delivery.acknowledged);
        replica.apply_trusted_wire(&rx.try_recv().unwrap()).unwrap();
        let ack = serde_json::to_string(&replica.retirement_ack().unwrap()).unwrap();
        let wrong = serde_json::to_string(&FixtureRetirementAck { scope:next.scope.clone() }).unwrap();
        assert!(delivery.acknowledge(&room,&binding,"peer",&conn,&wrong).is_err());
        assert!(delivery.acknowledge(&room,&binding,"peer",&conn,"{}").is_err());
        assert!(delivery.acknowledge(&room,&binding,"peer",&unrelated,&ack).is_err());
        assert!(!delivery.acknowledged);
        delivery.acknowledge(&room,&binding,"peer",&conn,&ack).unwrap();
        delivery.acknowledge(&room,&binding,"peer",&conn,&ack).unwrap();
        assert!(delivery.send_replacement_full(&room,&binding,"peer",&conn,first.clone()).is_err());
        assert!(rx.try_recv().is_err());
        delivery.send_replacement_full(&room,&binding,"peer",&conn,next.clone()).unwrap();
        let mut fresh = DoorReplica::new(next.scope.clone());
        assert!(fresh.apply_compact(next.compact().unwrap()).is_err());
        fresh.apply_trusted_wire(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(fresh.state.as_ref(),Some(&next.state));
        assert!(replica.apply_full(first).is_err());
        // Same player/profile/room with a new outbox is a different connection.
        let (replacement,mut replacement_rx) = socket();
        room.game.clients.insert("peer".into(),replacement.tx.clone());
        assert!(delivery.acknowledge(&room,&binding,"peer",&conn,&ack).is_err());
        assert!(delivery.acknowledge(&room,&binding,"peer",&replacement,&ack).is_err());
        assert!(delivery.send_replacement_full(&room,&binding,"peer",&replacement,next.clone()).is_err());
        assert!(replacement_rx.try_recv().is_err());
        // Failed reliable delivery cannot create a usable ACK tracker.
        drop(replacement_rx);
        assert!(FixtureRetirementDelivery::send(&room,&binding,"peer",&replacement,&receipt).is_err());
    }

    #[test]
    fn ge02_door_real_room_resume_requires_current_connection_outbox() {
        use tokio::sync::watch;
        use crate::spawn::Team;
        fn socket(profile: Option<&str>, world: usize)
            -> (crate::server::Connection, crate::outbox::Receiver) {
            let (tx, rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (social, _) = watch::channel(None);
            let (input_tx, input) = watch::channel(None);
            (crate::server::Connection { tx, frame: frame.into(), social, input_tx, input,
                profile_id: profile.map(str::to_owned), staging_session: None,
                world_id: Some(world), garage_departure: None, team: Team::Blue }, rx)
        }
        fn admit(room: &mut crate::world_sessions::WorldRuntime, id: &str,
            socket: &crate::server::Connection) {
            room.join(id, socket.tx.clone(), socket.frame.clone(), socket.input.clone(), None, 10);
        }
        fn packets(rx: &mut crate::outbox::Receiver) -> Vec<ConfirmedDoorSnapshot> {
            let mut result = Vec::new();
            while let Ok(message) = rx.try_recv() {
                let packet: serde_json::Value = serde_json::from_str(&message).unwrap();
                if packet["type"] == "ge02_fixture_full" {
                    result.push(serde_json::from_value(packet["snapshot"].clone()).unwrap());
                }
            }
            result
        }
        let (m,l) = fixture();
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        room.enable_hub();
        let map = room.physics.active_map_definition().unwrap().clone();
        let owner_id = "south-bay-plaza-bonita-mall";
        let owner = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == owner_id).unwrap();
        let frame_shape = SharedShape::trimesh_with_flags(
            vec![point![8.0,0.0,8.0],point![8.0,2.0,8.0],point![9.0,0.0,8.0]],
            vec![[0,1,2]], TriMeshFlags::FIX_INTERNAL_EDGES);
        let prepared = PreparedInstallation {
            manifest_sha: digest(&m), static_sha: digest(STATIC), door_id: DOOR.into(),
            original_model_sha: owner.model.as_ref().unwrap().source_sha256.clone(),
            canonical_size: owner.size, leaf: verified(&m,&l).unwrap(),
            static_shapes: vec![("walls".into(),frame_shape)],
        };
        let revision = room.physics.map_revision().unwrap().to_owned();
        let binding = RoomBinding { room_id:7,map_id:&map.map_id,map_revision:&revision,
            owner_id,door_id:DOOR,manifest_sha:&prepared.manifest_sha,static_sha:&prepared.static_sha,
            stations:[[-0.7,0.025,-0.5],[0.7,0.025,-0.5]] };
        let hinge = prepared.resolve_placement(&map,&binding).unwrap();
        let mall = hinge * Isometry::translation(-prepared.leaf.hinge[0],-prepared.leaf.hinge[1],-prepared.leaf.hinge[2]);
        // Do not reset the real room physics sets: resume needs the actual
        // leased vehicle. The synthetic leaf stays closed for this test;
        // no map collision is removed and no world tick is executed.
        let installed = prepared.install(&prepared.manifest_sha,&prepared.static_sha,&mall,
            &mut room.physics.bodies,&mut room.physics.colliders,InteractionGroups::all()).unwrap();
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        let tick = room.game.tick;
        let mut motion = Motion::closed(Address{room:"7",owner:owner_id,door:DOOR,revision:&prepared.manifest_sha});
        let previous_scope = ConfirmedDoorScope::from_binding(&binding,1);
        let mut persisted = FixtureGenerationRecord { last:previous_scope.clone() };
        let reserved = persisted.reserve_next(&previous_scope).unwrap();
        installed.bind_reserved_generation(&binding,reserved).unwrap();
        // The next reservation must not rebind an existing installation.
        let current = persisted.last.clone();
        assert!(installed.bind_reserved_generation(&binding,persisted.reserve_next(&current).unwrap()).is_err());
        assert_eq!(installed.fixture_generation(),2);
        // Stationary baseline only, before any player/vehicle admission.
        // Zero travel here does not certify any future dynamic motion.
        let solids: Vec<_> = room.physics.colliders.iter()
            .filter(|(h,c)| *h != installed.leaf_collider && !c.is_sensor())
            .map(|(h,_)| (h,0.0)).collect();
        let dt = 1.0/60.0;
        let plan = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&[],&solids).unwrap();
        assert_eq!(plan.after.angle,0.0);
        prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&[],&solids).unwrap();
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).unwrap();
        let baseline = prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap();
        assert_eq!(baseline.scope.installation_generation,2);
        let (old,mut old_rx) = socket(Some("fixture-profile"),7);
        let (observer,mut observer_rx) = socket(Some("fixture-observer"),7);
        admit(&mut room,"old",&old);
        room.spawn("old","brz").unwrap();
        admit(&mut room,"observer",&observer);
        let body = room.physics.vehicles["old"].body;
        let mut old_baseline = prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&old).unwrap();
        prepared.send_fixture_full_for_connection(&room,&binding,&installed,"observer",&observer).unwrap();
        assert_eq!(packets(&mut old_rx),vec![baseline.clone()]);
        assert_eq!(packets(&mut observer_rx),vec![baseline.clone()]);
        let mut wrong_room = old.clone();
        wrong_room.world_id = Some(8);
        let mut anonymous = old.clone();
        anonymous.profile_id = None;
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&wrong_room).is_err());
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&anonymous).is_err());
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&observer).is_err());
        assert!(packets(&mut old_rx).is_empty());
        assert!(packets(&mut observer_rx).is_empty());

        // Actual current connection may pass the scope fence but cannot
        // request a door while seated in the retained vehicle. Old generation,
        // sequence, wrong owner, wrong connection and unconfirmed target all
        // reject before the walking reach path can mutate the motion.
        let command = FixtureDoorCommand { scope:baseline.scope.clone(),
            sequence:baseline.state.sequence, desired_open:true };
        let command = serde_json::from_str::<FixtureDoorCommand>(
            &serde_json::to_string(&command).unwrap()).unwrap();
        let validate = |room: &crate::world_sessions::WorldRuntime,
            player: &str, conn: &crate::server::Connection, state: &Motion<'_>,
            cmd: &FixtureDoorCommand| {
            prepared.validate_fixture_command(room,&binding,&installed,player,conn,&old_baseline,state,cmd)
        };
        assert!(validate(&room,"old",&old,&motion,&command).is_ok());
        assert!(validate(&room,"old",&observer,&motion,&command).is_err());
        assert!(validate(&room,"old",&anonymous,&motion,&command).is_err());
        assert!(validate(&room,"old",&wrong_room,&motion,&command).is_err());
        let mut stale = command.clone();
        stale.scope = previous_scope.clone();
        assert!(validate(&room,"old",&old,&motion,&stale).is_err());
        stale = command.clone();
        stale.sequence += 1;
        assert!(validate(&room,"old",&old,&motion,&stale).is_err());
        stale = command.clone();
        stale.scope.owner_id = "another-mall".into();
        assert!(validate(&room,"old",&old,&motion,&stale).is_err());
        let mut unconfirmed = motion;
        unconfirmed.target_open = true;
        assert!(validate(&room,"old",&old,&unconfirmed,&command).is_err());
        assert!(!prepared.request_from_fixture_connection(&room,&binding,&installed,
            "old",&old,&old_baseline,&mut motion,&command));
        assert!(!motion.target_open);

        // Exercise a previous-generation retirement fence against the
        // actual confirmed native installation, rather than a fabricated
        // replacement state. The old receipt is synthetic; no geometry is
        // unloaded with connected players.
        let receipt = FixtureRetirementReceipt { scope:previous_scope.clone() };
        let mut delivery = FixtureRetirementDelivery::send(&room,&binding,"old",&old,&receipt).unwrap();
        let mut retired_replica = DoorReplica::new(previous_scope.clone());
        retired_replica.apply_trusted_wire(&old_rx.try_recv().unwrap()).unwrap();
        let ack = serde_json::to_string(&retired_replica.retirement_ack().unwrap()).unwrap();
        assert!(delivery.send_confirmed_replacement_full(&room,&binding,"old",&old,
            &prepared,&installed).is_err());
        delivery.acknowledge(&room,&binding,"old",&old,&ack).unwrap();
        delivery.send_confirmed_replacement_full(&room,&binding,"old",&old,
            &prepared,&installed).unwrap();
        assert_eq!(packets(&mut old_rx),vec![baseline.clone()]);
        // An ACK for the currently installed generation cannot authorize
        // that same generation as its own replacement.
        let current_receipt = FixtureRetirementReceipt { scope:baseline.scope.clone() };
        let mut wrong_delivery = FixtureRetirementDelivery::send(&room,&binding,"observer",
            &observer,&current_receipt).unwrap();
        let mut wrong_replica = DoorReplica::new(baseline.scope.clone());
        wrong_replica.apply_trusted_wire(&observer_rx.try_recv().unwrap()).unwrap();
        let wrong_ack = serde_json::to_string(&wrong_replica.retirement_ack().unwrap()).unwrap();
        wrong_delivery.acknowledge(&room,&binding,"observer",&observer,&wrong_ack).unwrap();
        assert!(wrong_delivery.send_confirmed_replacement_full(&room,&binding,"observer",&observer,
            &prepared,&installed).is_err());
        assert!(packets(&mut observer_rx).is_empty());

        // Failure is terminal even before the server detaches the member.
        old.tx.close(crate::outbox::CloseReason::Transport);
        assert!(validate(&room,"old",&old,&motion,&command).is_err());
        assert!(delivery.send_confirmed_replacement_full(&room,&binding,"old",&old,
            &prepared,&installed).is_err());
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&old).is_err());
        assert!(!prepared.request_from_fixture_connection(&room,&binding,&installed,
            "old",&old,&old_baseline,&mut motion,&command));
        assert!(!motion.target_open);
        assert!(packets(&mut old_rx).is_empty());

        room.detach("old");
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&old).is_err());
        let (replacement,mut replacement_rx) = socket(Some("fixture-profile"),7);
        admit(&mut room,"replacement",&replacement);
        assert!(room.resume("old","replacement",&replacement));
        assert!(!room.physics.vehicles.contains_key("old"));
        assert_eq!(room.physics.vehicles["replacement"].body,body);
        assert!(!room.game.entities.contains_key("old"));
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"replacement",&old).is_err());
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"old",&replacement).is_err());
        assert!(validate(&room,"replacement",&old,&motion,&command).is_err());
        assert!(validate(&room,"old",&replacement,&motion,&command).is_err());
        assert!(validate(&room,"replacement",&replacement,&motion,&command).is_err());
        assert!(delivery.acknowledge(&room,&binding,"replacement",&replacement,&ack).is_err());
        assert!(delivery.send_confirmed_replacement_full(&room,&binding,"replacement",&replacement,
            &prepared,&installed).is_err());
        assert!(!prepared.request_from_fixture_connection(&room,&binding,&installed,
            "replacement",&old,&old_baseline,&mut motion,&command));
        assert!(!motion.target_open);
        assert!(packets(&mut replacement_rx).is_empty());
        let replacement_baseline = prepared.send_fixture_full_for_connection(&room,&binding,&installed,"replacement",&replacement).unwrap();
        assert!(prepared.validate_fixture_command(&room,&binding,&installed,"replacement",&replacement,
            &replacement_baseline,&motion,&command).is_ok());
        assert!(prepared.send_fixture_compact_for_connection(&room,&binding,&installed,"replacement",&replacement,&mut old_baseline).is_err());
        assert_eq!(old_baseline.snapshot,baseline);
        prepared.send_fixture_full_for_connection(&room,&binding,&installed,"observer",&observer).unwrap();
        let mut replica = DoorReplica::new(baseline.scope.clone());
        assert!(replica.apply_compact(baseline.compact().unwrap()).is_err());
        let replacement_packets = packets(&mut replacement_rx);
        assert_eq!(replacement_packets,vec![baseline.clone()]);
        replica.apply_full(replacement_packets.into_iter().next().unwrap()).unwrap();
        let old_installation = ConfirmedDoorSnapshot { scope:previous_scope,state:baseline.state.clone() };
        assert!(replica.apply_full(old_installation.clone()).is_err());
        assert!(replica.apply_compact(old_installation.compact().unwrap()).is_err());
        assert_eq!(replica.state.as_ref(),Some(&baseline.state));
        assert_eq!(packets(&mut observer_rx),vec![baseline.clone()]);
        assert!(packets(&mut old_rx).is_empty());
        assert_eq!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap(),baseline);
        room.leave("replacement");
        assert!(prepared.send_fixture_full_for_connection(&room,&binding,&installed,"replacement",&replacement).is_err());
        assert!(packets(&mut replacement_rx).is_empty());

        // Registry-selected dispatch owns the cursor, rather than handing
        // callers a reusable baseline. Retiring a peer must immediately
        // fence commands, compact frames and ordinary full admission.
        let mut registry = FixtureConnectionRegistry::from([("observer".to_owned(),observer.clone())]);
        let mut sessions = FixtureSessions::default();
        let command_text = serde_json::to_string(&command).unwrap();
        sessions.admit(&room,&binding,&registry,"observer",&prepared,&installed).unwrap();
        assert_eq!(packets(&mut observer_rx),vec![baseline.clone()]);
        assert!(sessions.admit(&room,&binding,&registry,"observer",&prepared,&installed).is_err());
        assert!(sessions.command(&room,&binding,&registry,"observer",&observer,&prepared,&installed,&mut motion,"{}").is_err());
        assert!(sessions.command(&room,&binding,&registry,"observer",&observer,&prepared,&installed,&mut motion,&" ".repeat(16385)).is_err());
        assert!(sessions.command(&room,&binding,&registry,"unknown",&observer,&prepared,&installed,&mut motion,&command_text).is_err());
        assert!(sessions.retire(&room,&binding,&registry,"observer",&receipt).is_err());
        sessions.compact(&room,&binding,&registry,"observer",&prepared,&installed).unwrap();
        let compact = observer_rx.try_recv().unwrap();
        assert_eq!(serde_json::from_str::<serde_json::Value>(&compact).unwrap()["type"],"ge02_fixture_compact");
        // Synthetic receipt, no live collider removal here.
        sessions.retire(&room,&binding,&registry,"observer",&current_receipt).unwrap();
        assert!(sessions.admit(&room,&binding,&registry,"observer",&prepared,&installed).is_err());
        assert!(sessions.command(&room,&binding,&registry,"observer",&observer,&prepared,&installed,&mut motion,&command_text).is_err());
        assert!(sessions.compact(&room,&binding,&registry,"observer",&prepared,&installed).is_err());
        assert!(sessions.replace(&room,&binding,&registry,"observer",&prepared,&installed).is_err());
        assert!(sessions.acknowledge(&room,&binding,&registry,"observer",&observer,&ack).is_err());
        let mut retirement_replica = DoorReplica::new(baseline.scope.clone());
        retirement_replica.apply_trusted_wire(&observer_rx.try_recv().unwrap()).unwrap();
        let current_ack = serde_json::to_string(&retirement_replica.retirement_ack().unwrap()).unwrap();
        // Same profile and room are insufficient: an unrelated still-open
        // transport cannot acknowledge a retirement for the admitted peer.
        let (unrelated, _unrelated_rx) = socket(Some("fixture-observer"),7);
        assert!(sessions.acknowledge(&room,&binding,&registry,"observer",&unrelated,&current_ack).is_err());
        assert!(matches!(sessions.peers.get("observer"),
            Some(FixtureSession::Retiring(delivery)) if !delivery.acknowledged));
        sessions.acknowledge(&room,&binding,&registry,"observer",&observer,&current_ack).unwrap();
        assert!(sessions.replace(&room,&binding,&registry,"observer",&prepared,&installed).is_err());
        assert_eq!(sessions.peers.len(),1);
        assert!(packets(&mut observer_rx).is_empty());
        // A socket failure removes its cursor even if the room still has a
        // retained actor. The cursor cannot authorize a replacement socket.
        observer.tx.close(crate::outbox::CloseReason::Transport);
        sessions.prune(&room,&binding,&registry);
        assert!(sessions.peers.is_empty());
        assert!(sessions.admit(&room,&binding,&registry,"observer",&prepared,&installed).is_err());
        room.detach("observer");
        let (new_observer,mut new_rx) = socket(Some("fixture-observer"),7);
        admit(&mut room,"new-observer",&new_observer);
        registry.clear();
        registry.insert("new-observer".into(),new_observer.clone());
        assert!(sessions.acknowledge(&room,&binding,&registry,"new-observer",&new_observer,&current_ack).is_err());
        sessions.admit(&room,&binding,&registry,"new-observer",&prepared,&installed).unwrap();
        assert_eq!(packets(&mut new_rx),vec![baseline.clone()]);
        // The old transport must not borrow the newly admitted session,
        // even with the exact current installation and sequence in the frame.
        let fresh_command = FixtureDoorCommand { scope:baseline.scope.clone(),
            sequence:baseline.state.sequence, desired_open:true };
        let fresh_text = serde_json::to_string(&fresh_command).unwrap();
        let before = (motion.angle,motion.target_open,motion.blocked);
        assert!(sessions.command(&room,&binding,&registry,"new-observer",&observer,
            &prepared,&installed,&mut motion,&fresh_text).is_err());
        assert!(sessions.command(&room,&binding,&registry,"new-observer",&unrelated,
            &prepared,&installed,&mut motion,&fresh_text).is_err());
        assert_eq!((motion.angle,motion.target_open,motion.blocked),before);
        assert!(FixtureSessions::require_inbound_origin(&room,&binding,&registry,
            "new-observer",&new_observer.clone()).is_ok());
        assert!(matches!(sessions.peers.get("new-observer"),
            Some(FixtureSession::Active(cursor)) if cursor.snapshot == baseline));
        assert!(packets(&mut new_rx).is_empty());
        registry.clear();
        sessions.prune(&room,&binding,&registry);
        assert!(sessions.peers.is_empty());
    }

    #[tokio::test]
    async fn ge02_door_registry_replacement_requires_ack_and_fresh_native_baseline() {
        use tokio::sync::watch;
        use crate::spawn::Team;
        fn socket(profile: Option<&str>, world: usize)
            -> (crate::server::Connection, crate::outbox::Receiver) {
            let (tx, rx) = crate::outbox::channel();
            let (frame, _frames) = watch::channel(None);
            let (social, _) = watch::channel(None);
            let (input_tx, input) = watch::channel(None);
            (crate::server::Connection { tx, frame: frame.into(), social, input_tx, input,
                profile_id: profile.map(str::to_owned), staging_session: None,
                world_id: Some(world), garage_departure: None, team: Team::Blue }, rx)
        }
        fn admit(room: &mut crate::world_sessions::WorldRuntime, id: &str,
            socket: &crate::server::Connection) {
            room.join(id, socket.tx.clone(), socket.frame.clone(), socket.input.clone(), None, 10);
        }
        fn packets(rx: &mut crate::outbox::Receiver) -> Vec<ConfirmedDoorSnapshot> {
            let mut result = Vec::new();
            while let Ok(message) = rx.try_recv() {
                let packet: serde_json::Value = serde_json::from_str(&message).unwrap();
                if packet["type"] == "ge02_fixture_full" {
                    result.push(serde_json::from_value(packet["snapshot"].clone()).unwrap());
                }
            }
            result
        }
        let (m,l) = fixture();
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        room.enable_hub();
        let map = room.physics.active_map_definition().unwrap().clone();
        let owner_id = "south-bay-plaza-bonita-mall";
        let owner = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == owner_id).unwrap();
        let frame_shape = SharedShape::trimesh_with_flags(
            vec![point![8.0,0.0,8.0],point![8.0,2.0,8.0],point![9.0,0.0,8.0]],
            vec![[0,1,2]], TriMeshFlags::FIX_INTERNAL_EDGES);
        let prepared = PreparedInstallation {
            manifest_sha: digest(&m), static_sha: digest(STATIC), door_id: DOOR.into(),
            original_model_sha: owner.model.as_ref().unwrap().source_sha256.clone(),
            canonical_size: owner.size, leaf: verified(&m,&l).unwrap(),
            static_shapes: vec![("walls".into(),frame_shape)],
        };
        let revision = room.physics.map_revision().unwrap().to_owned();
        let binding = RoomBinding { room_id:7,map_id:&map.map_id,map_revision:&revision,
            owner_id,door_id:DOOR,manifest_sha:&prepared.manifest_sha,static_sha:&prepared.static_sha,
            stations:[[-0.7,0.025,-0.5],[0.7,0.025,-0.5]] };
        let hinge = prepared.resolve_placement(&map,&binding).unwrap();
        let mall = hinge * Isometry::translation(-prepared.leaf.hinge[0],-prepared.leaf.hinge[1],-prepared.leaf.hinge[2]);
        // This test owns disposable physics sets. No installed world is stepped.
        room.physics.bodies = RigidBodySet::new();
        room.physics.colliders = ColliderSet::new();
        let installed = prepared.install(&prepared.manifest_sha,&prepared.static_sha,&mall,
            &mut room.physics.bodies,&mut room.physics.colliders,InteractionGroups::all()).unwrap();
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        let tick = room.game.tick;
        let mut motion = Motion::closed(Address{room:"7",owner:owner_id,door:DOOR,revision:&prepared.manifest_sha});
        let previous_scope = ConfirmedDoorScope::from_binding(&binding,1);
        let mut persisted = FixtureGenerationRecord { last:previous_scope.clone() };
        let reserved = persisted.reserve_next(&previous_scope).unwrap();
        installed.bind_reserved_generation(&binding,reserved).unwrap();
        assert_eq!(installed.fixture_generation(),2);
        // Stationary baseline only, before any player/vehicle admission.
        // Zero travel here does not certify any future dynamic motion.
        let solids: Vec<_> = room.physics.colliders.iter()
            .filter(|(h,c)| *h != installed.leaf_collider && !c.is_sensor())
            .map(|(h,_)| (h,0.0)).collect();
        let dt = 1.0/60.0;
        let plan = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&[],&solids).unwrap();
        assert_eq!(plan.after.angle,0.0);
        prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&[],&solids).unwrap();
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).unwrap();
        let baseline = prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap();
        assert_eq!(baseline.scope.installation_generation,2);
        let (peer,mut rx) = socket(Some("fixture-profile"),7);
        admit(&mut room,"peer",&peer);
        let registry = FixtureConnectionRegistry::from([("peer".to_owned(),peer.clone())]);
        let mut sessions = FixtureSessions::default();
        sessions.admit(&room,&binding,&registry,"peer",&prepared,&installed).unwrap();
        let mut old_replica = DoorReplica::new(baseline.scope.clone());
        old_replica.apply_full(packets(&mut rx).pop().unwrap()).unwrap();
        let receipt = FixtureRetirementReceipt { scope:baseline.scope.clone() };
        sessions.retire(&room,&binding,&registry,"peer",&receipt).unwrap();
        old_replica.apply_trusted_wire(&rx.try_recv().unwrap()).unwrap();
        let ack = serde_json::to_string(&old_replica.retirement_ack().unwrap()).unwrap();

        // Synthetic retirement boundary, not live geometry eviction. Reset
        // only the test-owned sets before allocating a fresh native fixture;
        // no vehicle, logical walker or world step is admitted in this test.
        room.physics.bodies = RigidBodySet::new();
        room.physics.colliders = ColliderSet::new();
        let replacement = prepared.install(&prepared.manifest_sha,&prepared.static_sha,&mall,
            &mut room.physics.bodies,&mut room.physics.colliders,InteractionGroups::all()).unwrap();
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        replacement.bind_reserved_generation(&binding,persisted.reserve_next(&baseline.scope).unwrap()).unwrap();
        let solids: Vec<_> = room.physics.colliders.iter()
            .filter(|(h,c)| *h != replacement.leaf_collider && !c.is_sensor())
            .map(|(h,_)| (h,0.0)).collect();
        let mut replacement_motion = Motion::closed(Address{room:"7",owner:owner_id,door:DOOR,revision:&prepared.manifest_sha});
        assert!(sessions.replace(&room,&binding,&registry,"peer",&prepared,&replacement).is_err());
        assert!(packets(&mut rx).is_empty());
        // Move this disposable room under the real Server locks before
        // accepting any inbound acknowledgement. The peer is synthetic:
        // this is not a live WebSocket action or permission to evict geometry.
        let server = crate::server::Server::ge02_fixture_server();
        server.register("peer".into(),peer.clone()).await.unwrap();
        let runtime = std::sync::Arc::new(tokio::sync::Mutex::new(room));
        server.runtimes.lock().await.insert(7,runtime.clone());
        let (unrelated,mut unrelated_rx) = socket(Some("fixture-profile"),7);
        let unexpected = |_: &crate::world_sessions::WorldRuntime,
            _: &FixtureConnectionRegistry, _: &crate::server::Connection|
            -> anyhow::Result<()> { panic!("rejected transport reached retirement dispatch") };
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,8,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,_|
            sessions.replace(room,&binding,registry,"peer",&prepared,&replacement)).await.is_err());
        let wrong = serde_json::to_string(&FixtureRetirementAck {
            scope:ConfirmedDoorScope::from_binding(&binding,3)
        }).unwrap();
        for invalid in ["{}",wrong.as_str()] {
            assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,origin|
                sessions.acknowledge(room,&binding,registry,"peer",origin,invalid)).await.is_err());
        }
        assert!(matches!(sessions.peers.get("peer"),
            Some(FixtureSession::Retiring(delivery)) if !delivery.acknowledged));
        assert!(packets(&mut rx).is_empty());
        for _ in 0..2 {
            server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,origin|
                sessions.acknowledge(room,&binding,registry,"peer",origin,&ack)).await.unwrap();
        }
        // Acknowledgement alone cannot publish an unconfirmed installation.
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,_|
            sessions.replace(room,&binding,registry,"peer",&prepared,&replacement)).await.is_err());
        assert!(matches!(sessions.peers.get("peer"),
            Some(FixtureSession::Retiring(delivery)) if delivery.acknowledged));
        assert!(packets(&mut rx).is_empty());
        let fresh = {
            let mut room = runtime.lock().await;
            let plan = prepared.plan_room_fixture_step(&room,&binding,&replacement,&replacement_motion,
                tick,dt,&[],&solids).unwrap();
            prepared.queue_room_fixture_step(&mut room,&binding,&replacement,&replacement_motion,&plan,
                dt,&[],&solids).unwrap();
            prepared.confirm_room_fixture_step(&room,&binding,&replacement,&mut replacement_motion,&plan).unwrap();
            prepared.confirmed_fixture_snapshot(&room,&binding,&replacement).unwrap()
        };
        assert_eq!(fresh.scope.installation_generation,3);
        assert_eq!(fresh.state.angle,0.0);
        server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,_|
            sessions.replace(room,&binding,registry,"peer",&prepared,&replacement)).await.unwrap();
        assert_eq!(packets(&mut rx),vec![fresh.clone()]);
        assert!(matches!(sessions.peers.get("peer"),
            Some(FixtureSession::Active(cursor)) if cursor.snapshot == fresh));
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,_|
            sessions.replace(room,&binding,registry,"peer",&prepared,&replacement)).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,origin|
            sessions.acknowledge(room,&binding,registry,"peer",origin,&ack)).await.is_err());
        let stale = FixtureDoorCommand { scope:baseline.scope.clone(), sequence:baseline.state.sequence, desired_open:true };
        let stale_text = serde_json::to_string(&stale).unwrap();
        let before = (replacement_motion.angle,replacement_motion.target_open,replacement_motion.blocked);
        assert!(!server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,origin|
            sessions.command(room,&binding,registry,"peer",origin,&prepared,&replacement,
                &mut replacement_motion,&stale_text)).await.unwrap());
        assert_eq!((replacement_motion.angle,replacement_motion.target_open,replacement_motion.blocked),before);
        assert!(old_replica.apply_full(fresh.clone()).is_err());
        let mut new_replica = DoorReplica::new(fresh.scope.clone());
        new_replica.apply_full(fresh.clone()).unwrap();
        assert!(new_replica.apply_full(baseline.clone()).is_err());
        assert!(new_replica.apply_compact(baseline.compact().unwrap()).is_err());
        server.with_ge02_fixture_dispatch("peer",&peer,7,|room,registry,_|
            sessions.compact(room,&binding,registry,"peer",&prepared,&replacement)).await.unwrap();
        new_replica.apply_trusted_wire(&rx.try_recv().unwrap()).unwrap();
        assert_eq!(new_replica.state.as_ref(),Some(&fresh.state));
        // Keep an independently admitted reader across the socket rejoin.
        // It must retain its cursor and never receive the other peer's full
        // baseline or retirement acknowledgement.
        let (observer,mut observer_rx) = socket(Some("fixture-observer"),7);
        server.register("observer".into(),observer.clone()).await.unwrap();
        {
            let mut room = runtime.lock().await;
            admit(&mut room,"observer",&observer);
        }
        server.with_ge02_fixture_dispatch("observer",&observer,7,|room,registry,_|
            sessions.admit(room,&binding,registry,"observer",&prepared,&replacement)).await.unwrap();
        let mut observer_replica = DoorReplica::new(fresh.scope.clone());
        let observer_packets = packets(&mut observer_rx);
        assert_eq!(observer_packets,vec![fresh.clone()]);
        observer_replica.apply_full(observer_packets.into_iter().next().unwrap()).unwrap();
        // A registry replacement not attached to this runtime cannot
        // replay the old receipt or borrow the admitted replacement cursor.
        server.connections.lock().await.insert("peer".into(),unrelated.clone());
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,unexpected).await.is_err());
        assert!(matches!(sessions.peers.get("peer"),
            Some(FixtureSession::Active(cursor)) if cursor.snapshot == fresh));
        // A correctly attached replacement must establish its own baseline
        // even when the registry key, profile and installed generation match.
        // No vehicle or walker is admitted here: this models socket rejoin,
        // not a persisted career/leased-body reconnect or live map eviction.
        peer.tx.close(crate::outbox::CloseReason::Transport);
        {
            let mut room = runtime.lock().await;
            room.leave("peer");
            admit(&mut room,"peer",&unrelated);
        }
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,_|
            sessions.compact(room,&binding,registry,"peer",&prepared,&replacement)).await.is_err());
        assert!(!sessions.peers.contains_key("peer"));
        assert_eq!(sessions.peers.len(),1);
        assert!(matches!(sessions.peers.get("observer"),
            Some(FixtureSession::Active(cursor)) if cursor.snapshot == fresh));
        assert!(packets(&mut unrelated_rx).is_empty());
        let current_command = FixtureDoorCommand { scope:fresh.scope.clone(),
            sequence:fresh.state.sequence, desired_open:true };
        let current_text = serde_json::to_string(&current_command).unwrap();
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,origin|
            sessions.command(room,&binding,registry,"peer",origin,&prepared,&replacement,
                &mut replacement_motion,&current_text)).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,origin|
            sessions.acknowledge(room,&binding,registry,"peer",origin,&ack)).await.is_err());
        assert_eq!((replacement_motion.angle,replacement_motion.target_open,replacement_motion.blocked),before);
        server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,_|
            sessions.admit(room,&binding,registry,"peer",&prepared,&replacement)).await.unwrap();
        assert_eq!(packets(&mut unrelated_rx),vec![fresh.clone()]);
        assert!(matches!(sessions.peers.get("peer"),
            Some(FixtureSession::Active(cursor)) if cursor.snapshot == fresh));
        let mut rejoined_replica = DoorReplica::new(fresh.scope.clone());
        assert!(rejoined_replica.apply_compact(fresh.compact().unwrap()).is_err());
        rejoined_replica.apply_full(fresh.clone()).unwrap();
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,_|
            sessions.admit(room,&binding,registry,"peer",&prepared,&replacement)).await.is_err());
        server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,_|
            sessions.compact(room,&binding,registry,"peer",&prepared,&replacement)).await.unwrap();
        rejoined_replica.apply_trusted_wire(&unrelated_rx.try_recv().unwrap()).unwrap();
        assert_eq!(rejoined_replica.state.as_ref(),Some(&fresh.state));
        assert!(packets(&mut rx).is_empty());
        assert!(packets(&mut observer_rx).is_empty());
        // First prove the rejoin itself preserved native state. Then admit
        // two grounded test walkers on opposite sides of a synthetic floor.
        // Only the disposable Rapier sets are stepped, not WorldRuntime::tick.
        let floor = {
            let mut room = runtime.lock().await;
            assert_eq!(prepared.confirmed_fixture_snapshot(&room,&binding,&replacement).unwrap(),fresh);
            assert_eq!(room.physics.bodies.len(),2);
            assert_eq!(room.physics.colliders.len(),2);
            assert_eq!(room.game.tick,tick);
            let floor = room.physics.colliders.insert(ColliderBuilder::cuboid(5.0,0.2,5.0)
                .position(hinge * Isometry::translation(0.0,-0.2,0.0)).build());
            // Borrow the physics struct once, not separate fields through the mutex guard.
            {
                let physics = &mut room.physics;
                physics.bodies.propagate_modified_body_positions_to_colliders(&mut physics.colliders);
                physics.query_pipeline.update(&physics.colliders);
            }
            for (id,side) in [("peer",-1.0),("observer",1.0)] {
                let p = hinge * point![side*1.5,0.025,-0.5];
                room.place_test_walker(id,[p.x,p.y,p.z],true);
            }
            floor
        };
        // A fresh snapshot must be usable for positive input, not just
        // accepted by a replica. The old socket is still fenced.
        assert!(server.with_ge02_fixture_dispatch("peer",&peer,7,unexpected).await.is_err());
        assert!(server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,origin|
            sessions.command(room,&binding,registry,"peer",origin,&prepared,&replacement,
                &mut replacement_motion,&current_text)).await.unwrap());
        assert!(replacement_motion.target_open);
        assert_eq!(replacement_motion.angle,fresh.state.angle);
        let now = {
            let mut room = runtime.lock().await;
            let frame = room.physics.bodies[replacement.static_body].colliders()[0];
            let solids = [(frame,0.0),(floor,0.0)];
            let walkers = [("peer",0.0),("observer",0.0)];
            let plan = prepared.plan_room_fixture_step(&room,&binding,&replacement,&replacement_motion,
                tick,dt,&walkers,&solids).unwrap();
            assert!(!plan.after.blocked);
            assert_ne!(plan.after.angle,fresh.state.angle);
            prepared.queue_room_fixture_step(&mut room,&binding,&replacement,&replacement_motion,&plan,
                dt,&walkers,&solids).unwrap();
            assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&replacement).is_err());
            let mut pipeline=PhysicsPipeline::new();
            let mut islands=IslandManager::new();
            let mut broad=DefaultBroadPhase::new();
            let mut narrow=NarrowPhase::new();
            let mut joints=ImpulseJointSet::new();
            let mut multi=MultibodyJointSet::new();
            let mut ccd=CCDSolver::new();
            // Split the guard's borrow before borrowing independent physics fields.
            let physics = &mut room.physics;
            pipeline.step(&vector![0.0,-9.81,0.0],&IntegrationParameters{dt,..Default::default()},
                &mut islands,&mut broad,&mut narrow,&mut physics.bodies,&mut physics.colliders,
                &mut joints,&mut multi,&mut ccd,Some(&mut physics.query_pipeline),&(),&());
            prepared.confirm_room_fixture_step(&room,&binding,&replacement,&mut replacement_motion,&plan).unwrap();
            prepared.confirmed_fixture_snapshot(&room,&binding,&replacement).unwrap()
        };
        assert_eq!(now.scope,fresh.scope);
        assert_eq!(now.state.sequence,fresh.state.sequence+1);
        assert!(now.state.target_open);
        assert_ne!(now.state.angle,fresh.state.angle);
        // Send the new authoritative state to each peer independently.
        server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,_|
            sessions.compact(room,&binding,registry,"peer",&prepared,&replacement)).await.unwrap();
        assert!(matches!(sessions.peers.get("observer"),
            Some(FixtureSession::Active(cursor)) if cursor.snapshot == fresh));
        server.with_ge02_fixture_dispatch("observer",&observer,7,|room,registry,_|
            sessions.compact(room,&binding,registry,"observer",&prepared,&replacement)).await.unwrap();
        for (rx, replica) in [(&mut unrelated_rx,&mut rejoined_replica),(&mut observer_rx,&mut observer_replica)] {
            let mut count = 0;
            while let Ok(message) = rx.try_recv() {
                let packet: serde_json::Value = serde_json::from_str(&message).unwrap();
                if packet["type"] == "ge02_fixture_compact" {
                    replica.apply_trusted_wire(&message).unwrap();
                    count += 1;
                }
            }
            assert_eq!(count,1);
            assert_eq!(replica.state.as_ref(),Some(&now.state));
        }
        assert!(!server.with_ge02_fixture_dispatch("peer",&unrelated,7,|room,registry,origin|
            sessions.command(room,&binding,registry,"peer",origin,&prepared,&replacement,
                &mut replacement_motion,&current_text)).await.unwrap());
        let room = runtime.lock().await;
        assert_eq!(prepared.confirmed_fixture_snapshot(&room,&binding,&replacement).unwrap(),now);
        assert_eq!(room.physics.bodies.len(),2);
        assert_eq!(room.physics.colliders.len(),3);
        assert_eq!(room.game.tick,tick);
    }

    #[test]
    fn ge02_door_room_sweep_binds_same_room_tick_leaf_and_all_obstacles() {
        let (m,l) = fixture();
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        room.enable_hub();
        let map = room.physics.active_map_definition().unwrap().clone();
        let owner_id = "south-bay-plaza-bonita-mall";
        let owner = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == owner_id).unwrap();
        // Generic synthetic panel and distant triangle frame; no private asset.
        let frame_shape = SharedShape::trimesh_with_flags(
            vec![point![8.0,0.0,8.0],point![8.0,2.0,8.0],point![9.0,0.0,8.0]],
            vec![[0,1,2]], TriMeshFlags::FIX_INTERNAL_EDGES);
        let prepared = PreparedInstallation {
            manifest_sha: digest(&m), static_sha: digest(STATIC), door_id: DOOR.into(),
            original_model_sha: owner.model.as_ref().unwrap().source_sha256.clone(),
            canonical_size: owner.size, leaf: verified(&m,&l).unwrap(),
            static_shapes: vec![("walls".into(),frame_shape)],
        };
        let revision = room.physics.map_revision().unwrap().to_owned();
        let binding = RoomBinding { room_id:7,map_id:&map.map_id,map_revision:&revision,
            owner_id,door_id:DOOR,manifest_sha:&prepared.manifest_sha,static_sha:&prepared.static_sha,
            stations:[[-0.7,0.025,-0.5],[0.7,0.025,-0.5]] };
        let hinge = prepared.resolve_placement(&map,&binding).unwrap();
        let mall = hinge * Isometry::translation(-prepared.leaf.hinge[0],-prepared.leaf.hinge[1],-prepared.leaf.hinge[2]);
        // This test deliberately isolates a synthetic physics set; never tick
        // this room or remove the original registered mall in production.
        room.physics.bodies = RigidBodySet::new();
        room.physics.colliders = ColliderSet::new();
        let installed = prepared.install(&prepared.manifest_sha,&prepared.static_sha,&mall,
            &mut room.physics.bodies,&mut room.physics.colliders,InteractionGroups::all()).unwrap();
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        let tick = room.game.tick;
        let a = Address{room:"7",owner:owner_id,door:DOOR,revision:&prepared.manifest_sha};
        let motion = Motion::closed(a);
        assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).is_err());
        let frame_handle = room.physics.bodies[installed.static_body].colliders()[0];
        let solid = room.physics.colliders.insert(ColliderBuilder::cuboid(0.1,0.1,0.1)
            .position(Isometry::translation(hinge.translation.x+10.0,hinge.translation.y,hinge.translation.z)).build());
        let solids = [(frame_handle,0.0),(solid,0.0)];
        let far = hinge * point![5.0,0.0,5.0];
        room.place_test_walker("walker",[far.x,far.y,far.z],true);
        let walkers = [("walker",0.0)];
        let clear = |room: &crate::world_sessions::WorldRuntime, binding: &RoomBinding<'_>,
            installed: &InstalledFixture, tick, walkers: &[(&str,Real)], solids: &[(ColliderHandle,Real)]| {
            prepared.room_swept_clear(room,binding,installed,&motion,tick,-MAX_ANGLE_STEP,walkers,solids)
        };
        assert!(clear(&room,&binding,&installed,tick,&walkers,&solids).unwrap());
        assert!(clear(&room,&binding,&installed,tick+1,&walkers,&solids).is_err());
        assert!(clear(&room,&RoomBinding{room_id:8,..binding},&installed,tick,&walkers,&solids).is_err());
        assert!(clear(&room,&RoomBinding{map_revision:"stale",..binding},&installed,tick,&walkers,&solids).is_err());
        assert!(clear(&room,&RoomBinding{manifest_sha:"stale",..binding},&installed,tick,&walkers,&solids).is_err());
        assert!(clear(&room,&binding,&installed,tick,&[],&solids).is_err());
        assert!(!clear(&room,&binding,&installed,tick,&walkers,&solids[..1]).unwrap());
        assert!(!clear(&room,&binding,&installed,tick,&walkers,&[(frame_handle,0.0),(solid,20.0)]).unwrap());
        let near = hinge * point![0.0,0.0,-0.5];
        room.place_test_walker("retained-peer",[near.x,near.y,near.z],false);
        assert!(clear(&room,&binding,&installed,tick,&walkers,&solids).is_err());
        assert!(!clear(&room,&binding,&installed,tick,&[walkers[0],("retained-peer",0.0)],&solids).unwrap());
        room.hub.as_mut().unwrap().remove("retained-peer");
        let wrong = InstalledFixture{static_body:installed.static_body,
            leaf_body:installed.leaf_body,leaf_collider:solid,transaction:FixtureTransaction::default()};
        assert!(clear(&room,&binding,&wrong,tick,&walkers,&solids).is_err());
        room.physics.colliders[frame_handle].set_sensor(true);
        assert!(clear(&room,&binding,&installed,tick,&walkers,&solids).is_err());
        room.physics.colliders[frame_handle].set_sensor(false);
        assert!(clear(&room,&binding,&installed,tick,&walkers,&solids).unwrap());
        assert_eq!(motion.angle,0.0);
        // Plan/commit boundary: a rejected or blocked sweep never moves the
        // authoritative motion. The isolated physics sets below are the only
        // ones stepped; WorldRuntime::tick is intentionally not invoked.
        let mut motion = motion;
        assert!(motion.request(a,true,true));
        let dt = 1.0/60.0;
        assert!(prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick+1,dt,&walkers,&solids).is_err());
        assert!(prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,Real::NAN,&walkers,&solids).is_err());
        assert!(prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&[],&solids).is_err());
        let held = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&[(frame_handle,0.0),(solid,20.0)]).unwrap();
        assert_eq!(held.after.angle,0.0);
        assert!(held.after.blocked);
        assert!(!motion.blocked);
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&held).is_err());
        prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&held,
            dt,&walkers,&[(frame_handle,0.0),(solid,20.0)]).unwrap();
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&held).unwrap();
        assert!(motion.blocked);
        let first_snapshot = prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap();
        assert_eq!(first_snapshot.state.angle,0.0);
        assert!(first_snapshot.state.blocked);
        assert_eq!(first_snapshot.state.sequence,1);
        // Synthetic witness points read from the actual collider, not a
        // reconstruction from the published angle. Export only on the CI
        // fixture path; no production or private asset bytes are involved.
        let witness = |pose: &Isometry<Real>| -> [[Real; 3]; 3] {
            [point![0.0,0.0,0.0], point![0.0,1.0,-0.5], point![0.1,0.0,-1.0]]
                .map(|p| { let w = pose * p; [w.x,w.y,w.z] })
        };
        let held_witness = witness(room.physics.colliders[installed.leaf_collider].position());

        // Use the actual bounded reliable outbox, not a second in-memory
        // snapshot codec. Membership is synthetic here, not websocket auth.
        let (tx_a, mut rx_a) = crate::outbox::channel();
        let (tx_b, mut rx_b) = crate::outbox::channel();
        room.game.clients.insert("door-peer-a".into(), tx_a);
        room.game.clients.insert("door-peer-b".into(), tx_b);
        let mut replica_a = DoorReplica::new(first_snapshot.scope.clone());
        let mut replica_b = DoorReplica::new(first_snapshot.scope.clone());
        let receive = |rx: &mut crate::outbox::Receiver, replica: &mut DoorReplica| {
            let packet: serde_json::Value = serde_json::from_str(&rx.try_recv().unwrap()).unwrap();
            assert_eq!(packet["type"], "ge02_fixture_full");
            replica.apply_full(serde_json::from_value(packet["snapshot"].clone()).unwrap()).unwrap();
        };
        assert!(prepared.send_fixture_full(&room,&binding,&installed,"unknown-peer").is_err());
        assert!(prepared.send_fixture_full(&room,&RoomBinding{room_id:8,..binding},
            &installed,"door-peer-a").is_err());
        assert!(rx_a.try_recv().is_err());
        prepared.send_fixture_full(&room,&binding,&installed,"door-peer-a").unwrap();
        assert!(rx_b.try_recv().is_err());
        prepared.send_fixture_full(&room,&binding,&installed,"door-peer-b").unwrap();
        receive(&mut rx_a,&mut replica_a);
        receive(&mut rx_b,&mut replica_b);
        assert_eq!(replica_a.state.as_ref(),Some(&first_snapshot.state));
        assert_eq!(replica_a.state,replica_b.state);
        // A no-motion receipt is also single-use, including when the blocked
        // flag was already true and before/after would otherwise be equal.
        let repeated_hold = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&[(frame_handle,0.0),(solid,20.0)]).unwrap();
        assert!(repeated_hold.before == repeated_hold.after);
        prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&repeated_hold,
            dt,&walkers,&[(frame_handle,0.0),(solid,20.0)]).unwrap();
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&repeated_hold).unwrap();
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&repeated_hold).is_err());
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&repeated_hold,
            dt,&walkers,&[(frame_handle,0.0),(solid,20.0)]).is_err());
        let plan = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&solids).unwrap();
        let competing = prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&solids).unwrap();
        let different_installation = InstalledFixture { static_body:installed.static_body,
            leaf_body:installed.leaf_body, leaf_collider:installed.leaf_collider,
            transaction:FixtureTransaction::default() };
        assert!(!plan.matches_installation(&binding,&different_installation));
        assert!(plan.after.angle < 0.0 && !plan.after.blocked);
        assert_eq!(motion.angle,0.0);
        // A queued target is not a physical step. Confirm must fail until
        // the actual rigid-body and collider poses match the proposal.
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).is_err());
        let mut changed = motion;
        assert!(changed.request(a,false,true));
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut changed,&plan).is_err());
        // Room membership can change within the same tick. A plan made
        // before a new walker arrives must not queue the old clear target.
        room.place_test_walker("late-peer",[near.x,near.y,near.z],false);
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&walkers,&solids).is_err());
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&[walkers[0],("late-peer",0.0)],&solids).is_err());
        room.hub.as_mut().unwrap().remove("late-peer");
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&walkers,&[(frame_handle,0.0),(solid,20.0)]).is_err());
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&wrong,&motion,&plan,
            dt,&walkers,&solids).is_err());
        assert!(prepared.queue_room_fixture_step(&mut room,&RoomBinding{map_revision:"stale",..binding},
            &installed,&motion,&plan,dt,&walkers,&solids).is_err());
        prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&walkers,&solids).unwrap();
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&plan,
            dt,&walkers,&solids).is_err());
        assert!(prepared.queue_room_fixture_step(&mut room,&binding,&installed,&motion,&competing,
            dt,&walkers,&solids).is_err());
        assert!(prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&solids).is_err());
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).is_err());
        assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).is_err());
        assert!(prepared.send_fixture_full(&room,&binding,&installed,"door-peer-a").is_err());
        assert!(rx_a.try_recv().is_err());
        assert!(rx_b.try_recv().is_err());
        let mut pipeline=PhysicsPipeline::new();
        let mut islands=IslandManager::new();
        let mut broad=DefaultBroadPhase::new();
        let mut narrow=NarrowPhase::new();
        let mut joints=ImpulseJointSet::new();
        let mut multi=MultibodyJointSet::new();
        let mut ccd=CCDSolver::new();
        let mut queries=QueryPipeline::new();
        pipeline.step(&vector![0.0,-9.81,0.0],&IntegrationParameters{dt,..Default::default()},
            &mut islands,&mut broad,&mut narrow,&mut room.physics.bodies,&mut room.physics.colliders,
            &mut joints,&mut multi,&mut ccd,Some(&mut queries),&(),&());
        assert_eq!(motion.angle,0.0);
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&wrong,&mut motion,&plan).is_err());
        assert!(prepared.confirm_room_fixture_step(&room,&RoomBinding{map_revision:"stale",..binding},
            &installed,&mut motion,&plan).is_err());
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&competing).is_err());
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&different_installation,&mut motion,&plan).is_err());
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).unwrap();
        assert_eq!(motion.angle,plan.after.angle);
        assert!(!motion.blocked);
        assert_eq!(room.game.tick,tick);
        assert_eq!(room.physics.bodies.len(),2);
        assert_eq!(room.physics.colliders.len(),3);
        assert!(installed.transaction.pending.borrow().is_none());
        let snapshot = prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap();
        assert_eq!(snapshot.state.angle,motion.angle);
        assert_eq!(snapshot.state.sequence,3);
        assert!(!snapshot.state.blocked);
        // Detach the original recipient and rebind with a different socket ID.
        // The old outbox receives nothing; the new one requires a full baseline.
        room.game.clients.remove("door-peer-b");
        assert!(prepared.send_fixture_full(&room,&binding,&installed,"door-peer-b").is_err());
        assert!(rx_b.try_recv().is_err());
        let (tx_new, mut rx_new) = crate::outbox::channel();
        room.game.clients.insert("door-peer-b-reconnected".into(), tx_new);
        let mut reconnected = DoorReplica::new(snapshot.scope.clone());
        assert!(reconnected.apply_compact(snapshot.compact().unwrap()).is_err());
        prepared.send_fixture_full(&room,&binding,&installed,"door-peer-a").unwrap();
        prepared.send_fixture_full(&room,&binding,&installed,"door-peer-b-reconnected").unwrap();
        receive(&mut rx_a,&mut replica_a);
        receive(&mut rx_new,&mut reconnected);
        assert_eq!(replica_a.state.as_ref(),Some(&snapshot.state));
        assert_eq!(replica_a.state,reconnected.state);
        assert_eq!(replica_b.state.as_ref(),Some(&first_snapshot.state));
        assert!(reconnected.apply_full(first_snapshot.clone()).is_err());
        // A lost receiver is a failed reliable delivery, never a success.
        let (dead_tx,dead_rx) = crate::outbox::channel();
        drop(dead_rx);
        room.game.clients.insert("door-dead".into(),dead_tx);
        assert!(prepared.send_fixture_full(&room,&binding,&installed,"door-dead").is_err());
        assert_eq!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap(),snapshot);
        for id in ["door-peer-a","door-peer-b-reconnected","door-dead"] {
            room.game.clients.remove(id);
        }
        assert!(prepared.confirmed_fixture_snapshot(&room,&RoomBinding{map_revision:"stale",..binding},
            &installed).is_err());
        assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&different_installation).is_err());
        if let Some(path) = std::env::var_os("GE02_NATIVE_WIRE_RECEIPT") {
            let moved_witness = witness(room.physics.colliders[installed.leaf_collider].position());
            let q = &hinge.rotation.coords;
            let t = &hinge.translation.vector;
            let receipt = serde_json::json!({
                "schema": "ge02-native-wire-fixture-v1",
                "held_full": &first_snapshot,
                "moved_compact": snapshot.compact().unwrap(),
                "moved_full": &snapshot,
                "hinge_position": [t.x,t.y,t.z],
                "hinge_quaternion_xyzw": [q[0],q[1],q[2],q[3]],
                "held_world_points": held_witness,
                "moved_world_points": moved_witness
            });
            std::fs::write(path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        }
        // No requested state leaks into published physical state before confirmation.
        assert!(motion.request(a,false,true));
        assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).unwrap().state.target_open);
        assert!(motion.request(a,true,true));
        assert!(prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&plan).is_err());
        assert!(prepared.plan_room_fixture_step(&room,&binding,&installed,&motion,
            tick,dt,&walkers,&solids).is_ok());

        // Derive fresh walker and solid bounds from the frozen room rather
        // than trusting the explicit distances used by the earlier tests.
        let to = motion.angle - MAX_ANGLE_STEP;
        assert!(prepared.room_frozen_fixture_clear(&mut room,&binding,&installed,
            &motion,tick,to).unwrap());
        assert!(prepared.room_frozen_fixture_clear(&mut room,&binding,&installed,
            &motion,tick+1,to).is_err());
        // Scheduled solid target starts far away, but its complete envelope
        // reaches the door. No endpoint-only or zero-motion fallback.
        let start = hinge * point![10.0,0.0,0.0];
        let body = room.physics.bodies.insert(RigidBodyBuilder::kinematic_position_based()
            .position(Isometry::translation(start.x,start.y,start.z)).build());
        let mover = room.physics.colliders.insert_with_parent(
            ColliderBuilder::cuboid(0.1,0.1,0.1).build(),body,&mut room.physics.bodies);
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        assert!(prepared.room_frozen_fixture_clear(&mut room,&binding,&installed,
            &motion,tick,to).unwrap());
        room.physics.bodies[body].set_next_kinematic_position(Isometry::translation(
            hinge.translation.x,hinge.translation.y,hinge.translation.z));
        let bounds = frozen_solid_bounds(&room.physics.bodies,&room.physics.colliders,
            installed.leaf_collider).unwrap();
        assert!(bounds.iter().any(|(h,v)| *h == mover && *v >= 9.99));
        assert!(!prepared.room_frozen_fixture_clear(&mut room,&binding,&installed,
            &motion,tick,to).unwrap());
        // Freeze a clear proposal, then alter the scheduled solid target
        // within the very same game tick. The queue must derive new bounds
        // rather than accept the previous clearance or caller-supplied zeros.
        let rest = Isometry::translation(start.x,start.y,start.z);
        room.physics.bodies[body].set_next_kinematic_position(rest);
        let frozen = prepared.plan_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,tick).unwrap();
        assert!(frozen.after.angle < motion.angle && !frozen.after.blocked);
        let serial = installed.transaction.serial.get();
        // A new unsupported actor state after planning must reject queueing
        // the old clear proposal, even well beyond the leaf's current sweep.
        room.place_test_walker("late-airborne-peer",[far.x,far.y+10.0,far.z],false);
        assert!(prepared.room_frozen_fixture_clear(&mut room,&binding,&installed,
            &motion,tick,to).is_err());
        assert!(prepared.queue_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,&frozen).is_err());
        assert_eq!(installed.transaction.serial.get(),serial);
        assert!(installed.transaction.pending.borrow().is_none());
        room.hub.as_mut().unwrap().remove("late-airborne-peer");
        room.physics.bodies[body].set_next_kinematic_position(Isometry::translation(
            hinge.translation.x,hinge.translation.y,hinge.translation.z));
        assert!(prepared.queue_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,&frozen).is_err());
        assert_eq!(installed.transaction.serial.get(),serial);
        assert!(installed.transaction.pending.borrow().is_none());
        let held = prepared.plan_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,tick).unwrap();
        assert_eq!(held.after.angle,motion.angle);
        assert!(held.after.blocked);
        prepared.queue_frozen_room_fixture_step(&mut room,&binding,&installed,&motion,&held).unwrap();
        prepared.confirm_room_fixture_step(&room,&binding,&installed,&mut motion,&held).unwrap();
        assert!(motion.blocked);
        room.physics.bodies[body].set_next_kinematic_position(rest);
        let resume = prepared.plan_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,tick).unwrap();
        assert!(resume.after.angle < motion.angle && !resume.after.blocked);

        // A free dynamic vehicle cannot be certified by velocity or a
        // guessed stopping distance. Keep the fixture closed on unknown motion.
        let dynamic = room.physics.bodies.insert(RigidBodyBuilder::dynamic()
            .translation(vector![start.x,start.y,start.z]).build());
        room.physics.colliders.insert_with_parent(ColliderBuilder::cuboid(1.0,0.5,2.0).build(),
            dynamic,&mut room.physics.bodies);
        room.physics.bodies.propagate_modified_body_positions_to_colliders(&mut room.physics.colliders);
        assert!(prepared.room_frozen_fixture_clear(&mut room,&binding,&installed,
            &motion,tick,to).is_err());
        assert!(prepared.plan_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,tick).is_err());
        assert!(prepared.queue_frozen_room_fixture_step(&mut room,&binding,&installed,
            &motion,&resume).is_err());
        assert_eq!(installed.transaction.serial.get(),serial+1);
        assert!(installed.transaction.pending.borrow().is_none());
        assert_eq!(motion.angle,held.after.angle);
    }

    #[test]
    fn ge02_door_confirmed_full_compact_replica_fixture() {
        let scope = ConfirmedDoorScope { room_id:7,map_id:"binational_practice".into(),
            map_revision:"map-v1".into(),owner_id:"mall-a".into(),door_id:"GE02".into(),
            manifest_sha:"manifest-v1".into(),static_sha:"static-v1".into(),installation_generation:1 };
        let closed = ConfirmedDoorSnapshot { scope:scope.clone(),
            state:ConfirmedDoorState { sequence:1,tick:17,angle:0.0,
                target_open:true,blocked:true } };
        let open = ConfirmedDoorSnapshot { scope:scope.clone(),
            state:ConfirmedDoorState { sequence:2,tick:18,angle:OPEN_ANGLE,
                target_open:true,blocked:false } };
        let mut a = DoorReplica::new(scope.clone());
        let mut b = DoorReplica::new(scope.clone());
        let full = serde_json::to_vec(&closed).unwrap();
        let compact = serde_json::to_vec(&open.compact().unwrap()).unwrap();
        assert!(b.apply_compact(serde_json::from_slice(&compact).unwrap()).is_err());
        a.apply_full(serde_json::from_slice(&full).unwrap()).unwrap();
        b.apply_full(serde_json::from_slice(&full).unwrap()).unwrap();
        a.apply_compact(serde_json::from_slice(&compact).unwrap()).unwrap();
        assert_eq!(a.state.as_ref(),Some(&open.state));
        assert_eq!(b.state.as_ref(),Some(&closed.state));
        b.apply_full(open.clone()).unwrap();
        assert_eq!(a.state,b.state);
        // Idempotent delivery, stale replay, conflicting same-sequence data.
        a.apply_compact(serde_json::from_slice(&compact).unwrap()).unwrap();
        assert!(a.apply_full(closed.clone()).is_err());
        let mut bad = open.clone();
        bad.state.angle = 0.0;
        assert!(a.apply_full(bad).is_err());
        let mut bad = open.clone();
        bad.state.sequence = 3;
        bad.state.tick = 16;
        assert!(a.apply_full(bad).is_err());
        let mut bad = open.clone();
        bad.state.sequence = 3;
        bad.state.angle = Real::NAN;
        assert!(a.apply_full(bad).is_err());
        let mut bad = open.clone();
        bad.state.sequence = 3;
        bad.state.angle = 0.1;
        assert!(a.apply_full(bad).is_err());
        for other in [
            ConfirmedDoorScope { room_id:8,..scope.clone() },
            ConfirmedDoorScope { owner_id:"mall-b".into(),..scope.clone() },
            ConfirmedDoorScope { static_sha:"static-v2".into(),..scope.clone() },
            ConfirmedDoorScope { map_revision:"map-v2".into(),..scope.clone() },
            ConfirmedDoorScope { manifest_sha:"manifest-v2".into(),..scope.clone() },
            ConfirmedDoorScope { installation_generation:2,..scope.clone() },
        ] {
            let wrong = ConfirmedDoorSnapshot { scope:other,state:open.state.clone() };
            assert!(a.apply_compact(wrong.compact().unwrap()).is_err());
            assert!(a.apply_full(wrong).is_err());
        }
        assert_eq!(a.state.as_ref(),Some(&open.state));
        // A late receiver can seed directly from the complete current state.
        let mut late = DoorReplica::new(scope);
        late.apply_full(open.clone()).unwrap();
        assert_eq!(late.state.as_ref(),Some(&open.state));
        assert!(late.apply_full(closed).is_err());
    }

    #[test]
    fn ge02_door_generation_record_roundtrip_rejects_old_installation_packets() {
        let first = ConfirmedDoorScope { room_id:7,map_id:"binational_practice".into(),
            map_revision:"map-v1".into(),owner_id:"mall-a".into(),door_id:"GE02".into(),
            manifest_sha:"manifest-v1".into(),static_sha:"static-v1".into(),installation_generation:1 };
        let mut record = FixtureGenerationRecord { last:first.clone() };
        // Model a restored durable high-water record; no storage IO or CAS
        // across processes is exercised by this unit test.
        record = serde_json::from_slice(&serde_json::to_vec(&record).unwrap()).unwrap();
        let reserved = record.reserve_next(&first).unwrap();
        assert_eq!(reserved.0.installation_generation,2);
        assert!(record.reserve_next(&first).is_err());
        let second = reserved.0.clone();
        assert_eq!(record.last,second);
        let state = ConfirmedDoorState { sequence:1,tick:0,angle:0.0,target_open:false,blocked:false };
        let old = ConfirmedDoorSnapshot { scope:first.clone(),state:state.clone() };
        let new = ConfirmedDoorSnapshot { scope:second.clone(),state:state.clone() };
        let mut replica = DoorReplica::new(second.clone());
        assert!(replica.apply_full(old.clone()).is_err());
        assert!(replica.apply_compact(new.compact().unwrap()).is_err());
        replica.apply_full(new.clone()).unwrap();
        assert!(replica.apply_compact(old.compact().unwrap()).is_err());
        assert!(replica.apply_full(old).is_err());
        assert_eq!(replica.state,Some(state));
        let mut wrong = second.clone(); wrong.owner_id = "mall-b".into();
        assert!(record.reserve_next(&wrong).is_err());
        assert_eq!(record.last,second);
        for generation in [0, MAX_FIXTURE_GENERATION, MAX_FIXTURE_GENERATION+1] {
            let bad = ConfirmedDoorScope { installation_generation:generation,..first.clone() };
            let mut exhausted = FixtureGenerationRecord { last:bad.clone() };
            assert!(exhausted.reserve_next(&bad).is_err());
            assert_eq!(exhausted.last,bad);
        }
    }


    #[test]
    fn ge02_door_sqlite_generation_reopen_stale_and_failed_write() {
        use rusqlite::{Connection, OpenFlags, params};
        // The actual social persistence function creates the test database.
        // No installed database or production migration is touched.
        let dir = std::env::temp_dir().join(format!("ge02-generation-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&dir).unwrap();
        struct Cleanup(std::path::PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
        }
        let _cleanup = Cleanup(dir.clone());
        let db = dir.join("social.sqlite3");
        let data = crate::social::model::SocialData::default();
        crate::social::database::save(&db, &data).unwrap();
        let open = || {
            let connection = Connection::open_with_flags(&db, OpenFlags::SQLITE_OPEN_READ_WRITE).unwrap();
            connection.busy_timeout(std::time::Duration::from_secs(3)).unwrap();
            connection
        };
        let first = ConfirmedDoorScope { room_id:7, map_id:"binational_practice".into(),
            map_revision:"map-v1".into(), owner_id:"mall-a".into(), door_id:"GE02".into(),
            manifest_sha:"manifest-v1".into(), static_sha:"static-v1".into(), installation_generation:1 };
        let mut a = open();
        a.execute_batch("CREATE TABLE ge02_fixture_generations (
            scope_key TEXT PRIMARY KEY NOT NULL, document TEXT NOT NULL
        );").unwrap();
        assert!(reserve_fixture_generation_sqlite(&mut a, &first).is_err());
        let key = first.key().unwrap();
        a.execute("INSERT INTO ge02_fixture_generations VALUES (?1, ?2)",
            params![key, serde_json::to_string(&FixtureGenerationRecord { last:first.clone() }).unwrap()]).unwrap();
        let mut b = open();
        let second = reserve_fixture_generation_sqlite(&mut a, &first).unwrap().0;
        assert_eq!(second.installation_generation, 2);
        assert!(reserve_fixture_generation_sqlite(&mut b, &first).is_err());
        let mut wrong = second.clone();
        wrong.owner_id = "mall-b".into();
        assert!(reserve_fixture_generation_sqlite(&mut b, &wrong).is_err());
        // Simulate a failed storage write; no token may escape, and the
        // subsequent successful retry must reserve exactly the next number.
        b.execute_batch("CREATE TRIGGER reject_ge02_update BEFORE UPDATE ON ge02_fixture_generations
            BEGIN SELECT RAISE(ABORT, 'injected failure'); END;").unwrap();
        assert!(reserve_fixture_generation_sqlite(&mut b, &second).is_err());
        b.execute_batch("DROP TRIGGER reject_ge02_update;").unwrap();
        drop(a);
        drop(b);
        // Existing social saves must preserve the fixture high-water row.
        crate::social::database::save(&db, &data).unwrap();
        let mut reopened = open();
        assert!(reserve_fixture_generation_sqlite(&mut reopened, &first).is_err());
        let third = reserve_fixture_generation_sqlite(&mut reopened, &second).unwrap().0;
        assert_eq!(third.installation_generation, 3);
        let state = ConfirmedDoorState { sequence:1, tick:0, angle:0.0, target_open:false, blocked:false };
        let old = ConfirmedDoorSnapshot { scope:second, state:state.clone() };
        let current = ConfirmedDoorSnapshot { scope:third.clone(), state:state.clone() };
        let mut replica = DoorReplica::new(third);
        replica.apply_full(current).unwrap();
        assert!(replica.apply_full(old.clone()).is_err());
        assert!(replica.apply_compact(old.compact().unwrap()).is_err());
        assert_eq!(replica.state, Some(state));
    }

    #[test]
    fn ge02_door_stable_generation_survives_saved_world_reload_and_room_reallocation() {
        use rusqlite::{Connection, params};
        let dir = std::env::temp_dir().join(format!("ge02-stable-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&dir).unwrap();
        struct Cleanup(std::path::PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
        }
        let _cleanup = Cleanup(dir.clone());
        let db = dir.join("social.sqlite3");
        let mut data = crate::social::model::SocialData::default();
        data.ensure_regional_entry().unwrap();
        let world = data.regional_entry().unwrap();
        crate::social::database::save(&db, &data).unwrap();
        let first_binding = RoomBinding { room_id:7, map_id:"binational_practice",
            map_revision:"fixture-map-v1", owner_id:"south-bay-plaza-bonita-mall",
            door_id:GE02_STABLE_DOOR_ID, manifest_sha:"fixture-manifest", static_sha:"fixture-static",
            stations:[[0.0;3];2] };
        let first = ConfirmedDoorScope::from_binding(&first_binding, 1);
        let key = StableFixtureDoorKey::regional(&data,world,&first_binding).unwrap();
        assert!(StableFixtureDoorKey::regional(&data,world,
            &RoomBinding{door_id:"GE02",..first_binding}).is_err());
        assert!(StableFixtureDoorKey::regional(&data,world,
            &RoomBinding{door_id:DOOR,..first_binding}).is_err());
        let mut a = Connection::open(&db).unwrap();
        a.execute_batch("CREATE TABLE ge02_fixture_generations (
            scope_key TEXT PRIMARY KEY NOT NULL, document TEXT NOT NULL
        );").unwrap();
        assert!(reserve_stable_fixture_generation_sqlite(&mut a,&data,world,&first,&first_binding).is_err());
        a.execute("INSERT INTO ge02_fixture_generations VALUES (?1, ?2)",
            params![key.storage_key().unwrap(), serde_json::to_string(&StableFixtureGenerationRecord {
                key:key.clone(), last:first.clone() }).unwrap()]).unwrap();
        let second_binding = RoomBinding { room_id:99,..first_binding };
        assert_eq!(StableFixtureDoorKey::regional(&data,world,&second_binding).unwrap(),key);
        let second = reserve_stable_fixture_generation_sqlite(&mut a,&data,world,&first,&second_binding).unwrap().0;
        assert_eq!(second.installation_generation,2);
        assert_eq!(second.room_id,99);
        assert!(reserve_stable_fixture_generation_sqlite(&mut a,&data,world,&first,&second_binding).is_err());
        assert!(reserve_stable_fixture_generation_sqlite(&mut a,&data,world,&second,
            &RoomBinding{map_revision:"different-map",..second_binding}).is_err());
        assert!(reserve_stable_fixture_generation_sqlite(&mut a,&data,world,&second,
            &RoomBinding{owner_id:"another-mall",..second_binding}).is_err());
        assert!(reserve_stable_fixture_generation_sqlite(&mut a,&data,world+100,&second,&second_binding).is_err());
        let mut foreign = data.clone();
        foreign.server_id = "different-server".into();
        assert!(reserve_stable_fixture_generation_sqlite(&mut a,&foreign,world,&second,&second_binding).is_err());
        drop(a);
        crate::social::database::save(&db,&data).unwrap();
        let restored = crate::social::database::load_or_import(&db,&dir.join("unused.json")).unwrap();
        assert_eq!(restored.server_id,data.server_id);
        assert_eq!(restored.regional_entry(),Some(world));
        let mut b = Connection::open(&db).unwrap();
        // Reuse even the original numeric room ID: old full and compact
        // messages must still fail because the high-water mark never resets.
        b.execute_batch("CREATE TRIGGER reject_stable_update BEFORE UPDATE ON ge02_fixture_generations
            BEGIN SELECT RAISE(ABORT, 'injected failure'); END;").unwrap();
        assert!(reserve_stable_fixture_generation_sqlite(&mut b,&restored,world,&second,&first_binding).is_err());
        b.execute_batch("DROP TRIGGER reject_stable_update;").unwrap();
        let third = reserve_stable_fixture_generation_sqlite(&mut b,&restored,world,&second,&first_binding).unwrap().0;
        assert_eq!(third.installation_generation,3);
        assert_eq!(third.room_id,first.room_id);
        let state = ConfirmedDoorState { sequence:1,tick:0,angle:0.0,target_open:false,blocked:false };
        let old = ConfirmedDoorSnapshot { scope:first,state:state.clone() };
        let current = ConfirmedDoorSnapshot { scope:third.clone(),state:state.clone() };
        let mut replica = DoorReplica::new(third);
        replica.apply_full(current).unwrap();
        assert!(replica.apply_full(old.clone()).is_err());
        assert!(replica.apply_compact(old.compact().unwrap()).is_err());
        assert_eq!(replica.state,Some(state));
    }

    #[test]
    fn ge02_door_stable_reservation_checks_effective_room_before_database_write() {
        use rusqlite::{Connection, params};
        let mut room = crate::world_sessions::WorldRuntime::new(7, "binational_practice").unwrap();
        let map = room.physics.active_map_definition().unwrap().clone();
        let revision = room.physics.map_revision().unwrap().to_owned();
        let owner_id = "south-bay-plaza-bonita-mall";
        let owner = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == owner_id).unwrap();
        let (m,l) = fixture_for_door(GE02_STABLE_DOOR_ID);
        let leaf = VerifiedLeaf::verify(&Expected { candidate:CANDIDATE,
            door:GE02_STABLE_DOOR_ID, manifest_sha:&digest(&m) }, &bundle(&m,&l)).unwrap();
        let prepared = PreparedInstallation {
            manifest_sha: digest(&m), static_sha: digest(STATIC), door_id: GE02_STABLE_DOOR_ID.into(),
            original_model_sha: owner.model.as_ref().unwrap().source_sha256.clone(),
            canonical_size: owner.size, leaf, static_shapes: vec![("fixture-wall".into(), SharedShape::cuboid(0.1,0.2,0.3))],
        };
        let binding = RoomBinding { room_id:7, map_id:&map.map_id,
            map_revision:&revision, owner_id,
            door_id:GE02_STABLE_DOOR_ID, manifest_sha:&prepared.manifest_sha, static_sha:&prepared.static_sha,
            stations:[[0.0;3];2] };
        let dir = std::env::temp_dir().join(format!("ge02-admission-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&dir).unwrap();
        struct Cleanup(std::path::PathBuf);
        impl Drop for Cleanup {
            fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); }
        }
        let _cleanup = Cleanup(dir.clone());
        let db = dir.join("social.sqlite3");
        let mut data = crate::social::model::SocialData::default();
        data.ensure_regional_entry().unwrap();
        let world = data.regional_entry().unwrap();
        crate::social::database::save(&db,&data).unwrap();
        let mut sql = Connection::open(&db).unwrap();
        sql.execute_batch("CREATE TABLE ge02_fixture_generations (
            scope_key TEXT PRIMARY KEY NOT NULL, document TEXT NOT NULL
        );").unwrap();
        // Seed an explicitly authored synthetic previous installation; the
        // adapter must never silently seed a missing high-water record.
        let prior = ConfirmedDoorScope::from_binding(&RoomBinding{room_id:99,..binding},1);
        let mut admissions = ExclusiveFixtureAdmissions::default();
        let key = StableFixtureDoorKey::regional(&data,world,&binding).unwrap();
        let storage_key = key.storage_key().unwrap();
        let raw = serde_json::to_string(&StableFixtureGenerationRecord {
            key, last:prior.clone() }).unwrap();
        assert!(prepared.reserve_existing_room_fixture_generation(
            &mut admissions,&room,&binding,&mut sql,&data,world,&prior).is_err());
        assert!(admissions.owners.is_empty());
        sql.execute("INSERT INTO ge02_fixture_generations VALUES (?1, ?2)",
            params![&storage_key,&raw]).unwrap();
        for wrong in [
            RoomBinding{room_id:99,..binding},
            RoomBinding{map_revision:"stale",..binding},
            RoomBinding{map_id:"wrong",..binding},
            RoomBinding{owner_id:"missing",..binding},
            RoomBinding{manifest_sha:"wrong",..binding},
            RoomBinding{static_sha:"wrong",..binding},
            RoomBinding{door_id:"GE02",..binding},
            RoomBinding{door_id:DOOR,..binding},
        ] {
            assert!(prepared.reserve_existing_room_fixture_generation(
                &mut admissions,&room,&wrong,&mut sql,&data,world,&prior).is_err());
            assert!(admissions.owners.is_empty());
            let stored:String = sql.query_row(
                "SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
                [&storage_key], |r| r.get(0)).unwrap();
            assert_eq!(stored,raw);
        }
        let reserved = prepared.reserve_existing_room_fixture_generation(
            &mut admissions,&room,&binding,&mut sql,&data,world,&prior).unwrap();
        assert_eq!(reserved.0,ConfirmedDoorScope::from_binding(&binding,2));
        assert_eq!(admissions.owners.get(&storage_key),Some(&reserved.0));
        let after_reserve:String = sql.query_row(
            "SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
            [&storage_key], |r| r.get(0)).unwrap();
        // Even a fresh expected scope cannot reserve again while the same
        // stable placement is owned. A transient room ID is not a new door.
        let other_room = crate::world_sessions::WorldRuntime::new(8, "binational_practice").unwrap();
        let other_binding = RoomBinding { room_id:8,
            map_revision:other_room.physics.map_revision().unwrap(), ..binding };
        assert_eq!(other_binding.map_revision,binding.map_revision);
        for (candidate_room, candidate_binding, expected) in [
            (&room,&binding,&prior),
            (&room,&binding,&reserved.0),
            (&other_room,&other_binding,&reserved.0),
        ] {
            let error = prepared.reserve_existing_room_fixture_generation(
                &mut admissions,candidate_room,candidate_binding,&mut sql,&data,world,expected)
                .err().expect("duplicate stable fixture admission must reject");
            assert_eq!(error.to_string(),"stable fixture already admitted");
            let unchanged:String = sql.query_row(
                "SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
                [&storage_key], |r| r.get(0)).unwrap();
            assert_eq!(unchanged,after_reserve);
            assert_eq!(admissions.owners.get(&storage_key),Some(&reserved.0));
        }
        let stored:String = sql.query_row(
            "SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
            [&storage_key], |r| r.get(0)).unwrap();
        let record:StableFixtureGenerationRecord = serde_json::from_str(&stored).unwrap();
        assert_eq!(record.last,reserved.0);

        // The original effective room is read-only. Native allocations below
        // belong to separate fixture physics sets, not the installed mall.
        let scope = reserved.0.clone();
        let mut physics = IsolatedFixturePhysics::new();
        let sentinel = physics.bodies.insert(RigidBodyBuilder::fixed().build());
        physics.colliders.insert_with_parent(ColliderBuilder::ball(0.1).build(),sentinel,&mut physics.bodies);
        let stable_key = StableFixtureDoorKey::regional(&data,world,&binding).unwrap();
        let mut forged = scope.clone();
        forged.installation_generation += 1;
        assert!(prepared.install_reserved_fixture(&mut admissions,&room,&binding,&data,world,
            ReservedFixtureGeneration(forged),&mut physics,InteractionGroups::all()).is_err());
        assert!(prepared.install_reserved_fixture(&mut admissions,&other_room,&binding,&data,world,
            ReservedFixtureGeneration(scope.clone()),&mut physics,InteractionGroups::all()).is_err());
        assert!(admissions.allocations.is_empty());
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(1,1));
        let installed = prepared.install_reserved_fixture(&mut admissions,&room,&binding,&data,world,
            reserved,&mut physics,InteractionGroups::all()).unwrap();
        assert_eq!(installed.fixture_generation(),2);
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(3,3));
        assert_eq!(physics.bodies[installed.leaf_body].colliders(), &[installed.leaf_collider]);
        admissions.owns_fixture(&stable_key,&scope,&installed).unwrap();
        let impostor = InstalledFixture { static_body: installed.static_body,
            leaf_body: installed.leaf_body, leaf_collider: installed.leaf_collider,
            transaction: FixtureTransaction::default() };
        impostor.transaction.generation.set(Some(2));
        assert!(admissions.owns_fixture(&stable_key,&scope,&impostor).is_err());
        // Even exact copied scope and a fresh empty physics set cannot create
        // another allocation. Matching handles alone are never ownership.
        let mut other_physics = IsolatedFixturePhysics::new();
        assert!(prepared.install_reserved_fixture(&mut admissions,&room,&binding,&data,world,
            ReservedFixtureGeneration(scope.clone()),&mut other_physics,
            InteractionGroups::all()).is_err());
        assert_eq!((other_physics.bodies.len(),other_physics.colliders.len()),(0,0));
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(3,3));
        assert_eq!(physics.bodies[sentinel].colliders().len(),1);
        // Another physics set may have the very same numeric handles.
        let other_sentinel = other_physics.bodies.insert(RigidBodyBuilder::fixed().build());
        other_physics.colliders.insert_with_parent(ColliderBuilder::ball(0.1).build(),
            other_sentinel,&mut other_physics.bodies);
        let decoy = prepared.install(binding.manifest_sha,binding.static_sha,&Isometry::identity(),
            &mut other_physics.bodies,&mut other_physics.colliders,InteractionGroups::all()).unwrap();
        assert_eq!((decoy.static_body,decoy.leaf_body,decoy.leaf_collider),
            (installed.static_body,installed.leaf_body,installed.leaf_collider));
        // No census or a different room must not release the fixture.
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        room.enable_hub();
        assert!(admissions.retire_fixture(&stable_key,&scope,&other_room,&installed,&mut physics).is_err());
        let (reader_tx,_reader_rx) = crate::outbox::channel();
        room.game.clients.insert("pending-reader".into(),reader_tx);
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        room.game.clients.remove("pending-reader");
        room.place_test_walker("retained-walker",[0.0,0.0,0.0],false);
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        room.hub.as_mut().unwrap().remove("retained-walker");
        // An actual room member can lose its socket while retaining its entity.
        let (tx,_rx) = crate::outbox::channel();
        let (frame,_frames) = tokio::sync::watch::channel(None);
        let (_input_tx,input) = tokio::sync::watch::channel(None);
        room.join("leased-actor",tx,frame,input,None,10);
        room.detach("leased-actor");
        assert!(room.game.clients.is_empty() && room.game.entities.contains_key("leased-actor"));
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        room.leave("leased-actor");
        assert!(!installed.transaction.retired.get());
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(3,3));
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut other_physics).is_err());
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&impostor,&mut physics).is_err());
        *installed.transaction.pending.borrow_mut() = Some(std::sync::Arc::new(()));
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(3,3));
        assert_eq!((other_physics.bodies.len(),other_physics.colliders.len()),(3,3));
        assert_eq!(admissions.owners.get(&storage_key),Some(&scope));
        *installed.transaction.pending.borrow_mut() = None;
        let extra = physics.colliders.insert_with_parent(ColliderBuilder::ball(0.2).build(),
            installed.static_body,&mut physics.bodies);
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(3,4));
        assert_eq!(admissions.owners.get(&storage_key),Some(&scope));
        physics.colliders.remove(extra,&mut physics.islands,&mut physics.bodies,true).unwrap();
        let motion = Motion::closed(Address { room:"7", owner:owner_id,
            door:GE02_STABLE_DOOR_ID, revision:&prepared.manifest_sha });
        let stale_plan = PlannedRoomStep { before:motion, after:motion, tick:room.game.tick,
            map_id:binding.map_id.into(), map_revision:binding.map_revision.into(),
            static_sha:binding.static_sha.into(), static_body:installed.static_body,
            leaf_body:installed.leaf_body, leaf_collider:installed.leaf_collider,
            installation:installed.transaction.identity.clone(), serial:installed.transaction.serial.get(),
            receipt:std::sync::Arc::new(()) };
        let old_frame = ConfirmedDoorSnapshot {
            scope:scope.clone(), state:ConfirmedDoorState { sequence:1,tick:room.game.tick,
                angle:0.0,target_open:false,blocked:false } };
        *installed.transaction.confirmed.borrow_mut() = Some(old_frame.clone());
        let mut prior_replica = DoorReplica::new(scope.clone());
        prior_replica.apply_full(old_frame.clone()).unwrap();
        let mut late_replica = DoorReplica::new(scope.clone());
        let mut wrong_receipt_scope = scope.clone();
        wrong_receipt_scope.installation_generation += 1;
        assert!(prior_replica.retire(&FixtureRetirementReceipt {
            scope:wrong_receipt_scope }).is_err());
        assert_eq!(prior_replica.state.as_ref(),Some(&old_frame.state));
        // Delay real reliable outbox frames across isolated retirement.
        // The trusted receipt is a direct coordinator boundary, not an
        // ordered websocket retirement message or acknowledgement.
        let (queued_tx,mut queued_rx) = crate::outbox::channel();
        let mut delayed = old_frame.clone();
        delayed.state.sequence += 1;
        delayed.state.tick += 1;
        queued_tx.send(serde_json::to_string(&delayed).unwrap()).unwrap();
        queued_tx.send(serde_json::to_string(&delayed.compact().unwrap()).unwrap()).unwrap();
        assert!(stale_plan.matches_installation(&binding,&installed));
        let retirement = admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).unwrap();
        // A separate retained reliable stream exercises FIFO state/control
        // ordering. Frames before the control are allowed; frames after it
        // cannot resurrect this generation, even with newer sequence numbers.
        let (ordered_tx, mut ordered_rx) = crate::outbox::channel();
        let mut ordered_replica = DoorReplica::new(scope.clone());
        let full_wire = serde_json::to_string(&FixtureDoorWire::Full {
            snapshot: old_frame.clone() }).unwrap();
        let compact_wire = serde_json::to_string(&FixtureDoorWire::Compact {
            snapshot: delayed.compact().unwrap() }).unwrap();
        let retired_wire = serde_json::to_string(&retirement.wire()).unwrap();
        for packet in [&full_wire, &compact_wire, &retired_wire, &full_wire, &compact_wire, &retired_wire] {
            ordered_tx.send(packet.clone()).unwrap();
        }
        ordered_replica.apply_trusted_wire(&ordered_rx.try_recv().unwrap()).unwrap();
        assert_eq!(ordered_replica.state.as_ref(), Some(&old_frame.state));
        ordered_replica.apply_trusted_wire(&ordered_rx.try_recv().unwrap()).unwrap();
        assert_eq!(ordered_replica.state.as_ref(), Some(&delayed.state));
        let forged = serde_json::to_string(&FixtureDoorWire::Retired {
            scope: ConfirmedDoorScope { installation_generation: scope.installation_generation + 1,
                ..scope.clone() } }).unwrap();
        assert!(ordered_replica.apply_trusted_wire(&forged).is_err());
        assert!(ordered_replica.apply_trusted_wire(r#"{"type":"ge02_fixture_retired"}"#).is_err());
        assert_eq!(ordered_replica.state.as_ref(), Some(&delayed.state));
        ordered_replica.apply_trusted_wire(&ordered_rx.try_recv().unwrap()).unwrap();
        assert!(ordered_replica.state.is_none());
        assert!(ordered_replica.apply_trusted_wire(&ordered_rx.try_recv().unwrap()).is_err());
        assert!(ordered_replica.apply_trusted_wire(&ordered_rx.try_recv().unwrap()).is_err());
        ordered_replica.apply_trusted_wire(&ordered_rx.try_recv().unwrap()).unwrap();
        assert!(ordered_replica.retired && ordered_replica.state.is_none());
        assert!(ordered_rx.try_recv().is_err());
        prior_replica.retire(&retirement).unwrap();
        prior_replica.retire(&retirement).unwrap(); // idempotent exact boundary
        late_replica.retire(&retirement).unwrap();
        let delayed_full: ConfirmedDoorSnapshot =
            serde_json::from_str(&queued_rx.try_recv().unwrap()).unwrap();
        let delayed_compact: CompactDoorSnapshot =
            serde_json::from_str(&queued_rx.try_recv().unwrap()).unwrap();
        assert!(prior_replica.apply_full(delayed_full.clone()).is_err());
        assert!(prior_replica.apply_compact(delayed_compact).is_err());
        assert!(late_replica.apply_full(delayed_full).is_err());
        assert!(late_replica.apply_compact(delayed.compact().unwrap()).is_err());
        assert!(prior_replica.apply_state(delayed.state.clone()).is_err());
        assert!(prior_replica.state.is_none() && late_replica.state.is_none());
        assert!(installed.transaction.retired.get());
        assert!(installed.transaction.confirmed.borrow().is_none());
        assert!(!stale_plan.matches_installation(&binding,&installed));
        assert_eq!(installed.require_active().unwrap_err().to_string(),"fixture installation retired");
        assert!(prepared.confirmed_fixture_snapshot(&room,&binding,&installed).is_err());
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(1,1));
        assert_eq!(physics.bodies[sentinel].colliders().len(),1);
        assert!(admissions.owners.is_empty() && admissions.allocations.is_empty());
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        let persisted:String = sql.query_row("SELECT document FROM ge02_fixture_generations WHERE scope_key = ?1",
            [&storage_key], |r| r.get(0)).unwrap();
        assert_eq!(persisted,after_reserve);
        let next = prepared.reserve_existing_room_fixture_generation(&mut admissions,&other_room,
            &other_binding,&mut sql,&data,world,&scope).unwrap();
        let next_scope = next.0.clone();
        assert_eq!(next_scope.installation_generation,3);
        let replacement = prepared.install_reserved_fixture(&mut admissions,&other_room,&other_binding,
            &data,world,next,&mut physics,InteractionGroups::all()).unwrap();
        assert!(admissions.owns_fixture(&stable_key,&scope,&installed).is_err());
        assert!(admissions.retire_fixture(&stable_key,&scope,&room,&installed,&mut physics).is_err());
        admissions.owns_fixture(&stable_key,&next_scope,&replacement).unwrap();
        assert!(replacement.require_active().is_ok());
        let mut replacement_replica = DoorReplica::new(next_scope.clone());
        assert!(replacement_replica.retire(&retirement).is_err());
        assert!(replacement_replica.apply_trusted_wire(&retired_wire).is_err());
        assert!(replacement_replica.apply_trusted_wire(&full_wire).is_err());
        assert!(replacement_replica.apply_full(old_frame.clone()).is_err());
        let new_frame = ConfirmedDoorSnapshot { scope:next_scope.clone(), state:old_frame.state.clone() };
        assert!(replacement_replica.apply_compact(new_frame.compact().unwrap()).is_err());
        replacement_replica.apply_full(new_frame.clone()).unwrap();
        assert!(replacement_replica.apply_compact(delayed.compact().unwrap()).is_err());
        assert!(prior_replica.apply_full(new_frame.clone()).is_err());
        assert_eq!(replacement_replica.state.as_ref(),Some(&new_frame.state));
        assert!(!stale_plan.matches_installation(&other_binding,&replacement));
        assert_eq!((physics.bodies.len(),physics.colliders.len()),(3,3));
        drop(replacement);
        assert!(admissions.allocations.contains_key(&storage_key));
        assert_eq!(admissions.owners.get(&storage_key),Some(&next_scope));
    }

    #[test]
    fn ge02_door_frozen_solid_rotation_covers_offset_points() {
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let leaf = colliders.insert(ColliderBuilder::cuboid(0.1,0.1,0.1).build());
        let body = bodies.insert(RigidBodyBuilder::kinematic_position_based().build());
        let mover = colliders.insert_with_parent(ColliderBuilder::cuboid(0.1,0.2,0.3)
            .translation(vector![3.0,0.0,0.0]).build(),body,&mut bodies);
        bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
        let stationary = frozen_solid_bounds(&bodies,&colliders,leaf).unwrap();
        assert!(stationary[0].1 < 0.001);
        bodies[body].set_next_kinematic_position(Isometry::rotation(vector![0.0,1.2,0.0]));
        let bound = frozen_solid_bounds(&bodies,&colliders,leaf).unwrap()
            .into_iter().find(|(h,_)| *h == mover).unwrap().1;
        assert!(bound > 3.6);
        // Verify intermediate corners of the actual offset solid, not just
        // center translation. The proposed target has zero origin displacement.
        for step in 0..=24 {
            let yaw = 1.2 * step as Real / 24.0;
            let pose = Isometry::rotation(vector![0.0,yaw,0.0]);
            for x in [-0.1,0.1] { for y in [-0.2,0.2] { for z in [-0.3,0.3] {
                let p = point![3.0+x,y,z];
                assert!((pose*p-p).norm() <= bound);
            }}}
        }
        // A stale parent/child transform cannot supply a valid census.
        colliders[mover].set_position(Isometry::translation(30.0,0.0,0.0));
        assert!(frozen_solid_bounds(&bodies,&colliders,leaf).is_err());
    }
    #[test]
    fn ge02_door_bundle_binds_every_piece_before_native_allocation() {
        let (m,l)=fixture();
        let expected=Expected{candidate:CANDIDATE,door:DOOR,manifest_sha:&digest(&m)};
        assert!(VerifiedLeaf::verify(&expected,&bundle(&m,&l)).is_ok());
        for n in 0..6 {
            let mut b=bundle(&m,&l);
            match n {
                0=>b.original_unit=b"changed",
                1=>b.original_collision=b"changed",
                2=>b.static_collision=b"changed",
                3=>b.leaf_collision=b"changed",
                4=>b.static_art=b"changed",
                _=>b.leaf_art=b"changed",
            }
            assert!(VerifiedLeaf::verify(&expected,&b).is_err());
        }
        let mut altered:serde_json::Value=serde_json::from_slice(&m).unwrap();
        altered["active"]=json!(true);
        let altered=serde_json::to_vec(&altered).unwrap();
        assert!(VerifiedLeaf::verify(&expected,&bundle(&altered,&l)).is_err());
        assert!(verified(&altered,&l).is_err());
    }
    #[test]
    fn ge02_door_bad_geometry_rejected_even_with_matching_artifact_hash() {
        let (_,l)=fixture();
        for n in 0..4 {
            let mut v:serde_json::Value=serde_json::from_slice(&l).unwrap();
            match n {
                0=>v["indices"][0][0]=json!(999),
                1=>v["indices"][0][0]=json!(1),
                2=>v["hingeSourcePosition"][0]=json!(50),
                _=>v["vertices"][1]=json!([0.0,0.1,0.0]),
            }
            let bad=serde_json::to_vec(&v).unwrap();
            assert!(verified(&manifest(&bad),&bad).is_err());
        }
    }
    #[test]
    fn ge02_door_desired_state_rejects_wrong_scope_and_holds_on_blockage() {
        let a=address();
        let mut motion=Motion::closed(a);
        for wrong in [Address{room:"wrong",..a},Address{owner:"wrong",..a},
            Address{door:"wrong",..a},Address{revision:"wrong",..a}] {
            assert!(!motion.request(wrong,true,true));
        }
        assert!(!motion.request(a,true,false));
        assert!(!motion.target_open);
        assert!(motion.request(a,true,true));
        assert!(motion.request(a,true,true));
        assert!(!motion.advance(f32::NAN,|_,_| true));
        assert!(!motion.advance(1.0,|_,_| false));
        assert!(motion.blocked);
        assert_eq!(motion.angle,0.0);
        assert!(motion.advance(1.0,|_,_| true));
        assert!(motion.angle.abs()<=MAX_ANGLE_STEP);
        let before=motion.angle;
        assert!(motion.request(a,false,true));
        assert!(!motion.advance(0.02,|_,_| false));
        assert_eq!(motion.angle,before);
        assert!(motion.blocked);
        assert!(motion.advance(1.0,|_,_| true));
        assert_eq!(motion.angle,0.0);
    }
    #[test]
    fn ge02_door_walking_reach_uses_current_hub_and_transformed_floor_stations() {
        for (x, y, z, yaw) in [(0.0, 0.0, 0.0, 0.0), (12.0, 3.2, -9.0, 0.7), (-20.0, 5.5, 14.0, -1.4)] {
            let hinge = Isometry::translation(x, y, z) * Isometry::rotation(vector![0.0, yaw, 0.0]);
            let stations = [[-0.7, 0.025, -0.5], [0.7, 0.025, -0.5]];
            let mut physics = crate::physics::PhysicsWorld::new();
            physics.colliders.insert(ColliderBuilder::cuboid(5.0, 0.2, 5.0)
                .translation(vector![x, y - 0.2, z]).build());
            physics.query_pipeline.update(&physics.colliders);
            let mut hub = crate::hub::Hub::default();
            let a = address();
            let mut motion = Motion::closed(a);
            let pos = |lx, ly, lz| {
                let p = hinge * point![lx, ly, lz];
                [p.x, p.y, p.z]
            };
            assert!(!motion.request_from_walker(a,true,&hub,&physics,"walker",&hinge,stations));
            for side in [-1.0, 1.0] {
                hub.place_test_walker("walker",pos(side*1.5,0.025,-0.5),true);
                assert!(motion.request_from_walker(a,true,&hub,&physics,"walker",&hinge,stations));
                assert!(motion.target_open);
                assert!(motion.request_from_walker(a,false,&hub,&physics,"walker",&hinge,stations));
                assert!(!motion.target_open);
            }
            for (feet, grounded) in [(pos(3.0,0.025,-0.5),true),
                (pos(0.7,5.525,-0.5),true), (pos(0.7,0.025,-0.5),false)] {
                hub.place_test_walker("walker",feet,grounded);
                assert!(!motion.request_from_walker(a,true,&hub,&physics,"walker",&hinge,stations));
                assert!(!motion.target_open);
            }
            hub.place_test_walker("walker",pos(-1.5,0.025,-0.5),true);
            assert!(!motion.request_from_walker(Address{revision:"stale",..a},true,&hub,&physics,"walker",&hinge,stations));
            assert!(!motion.request_from_walker(a,true,&hub,&physics,"walker",&hinge,[[f32::NAN,0.0,0.0],stations[1]]));
            assert!(!motion.request_from_walker(a,true,&hub,&physics,"walker",&hinge,[stations[0];2]));
            let wall = hinge * Isometry::translation(-1.1,1.3,-0.5);
            physics.colliders.insert(ColliderBuilder::cuboid(0.05,1.0,0.5).position(wall).build());
            physics.query_pipeline.update(&physics.colliders);
            assert!(!motion.request_from_walker(a,true,&hub,&physics,"walker",&hinge,stations));
            assert!(!motion.target_open);
        }
    }
    #[test]
    fn ge02_door_partition_conserves_closed_faces_and_rejects_rebound_corruption() {
        let (_, leaf) = fixture();
        let floor = |role| json!({"role":role,"vertices":[[0,0,0],[0,0,1],[1,0,0]],"indices":[[0,1,2]]});
        let old = json!({"format":"avensky-shopping-mall-collision","version":1,"assets":[{
            "id":"shopping-mall-galleria","size":[10,10,10],"lods":[{"sha256":"a".repeat(64)}],
            "colliders":[floor("floor"),{"role":"walls",
                "vertices":[[1,0.1,2],[1,2,2],[1,2,1],[1,0.1,1],[4,0,0],[4,2,0],[4,2,1]],
                "indices":[[0,1,2],[4,5,6],[0,2,3]]},floor("roof")]}]});
        let old_bytes = serde_json::to_vec(&old).unwrap();
        let descriptor = serde_json::to_vec(&json!({
            "format":"avensky-shopping-mall-catalog","version":1,"ready":false,
            "collision":{"url":"/models/world/shopping-mall/shopping-mall-colliders.v1.bin",
                "sha256":digest(&old_bytes),"size":old_bytes.len()},
            "assets":[{"id":"shopping-mall-galleria","size":[10,10,10],
                "bounds":{"min":[-5,0,-5],"max":[5,10,5]},"lods":[{"sha256":"a".repeat(64)}]}]
        })).unwrap();
        let mut candidate = old.clone();
        candidate["assets"][0]["colliders"][1]["indices"] = json!([[4,5,6]]);
        let check = |replacement: &serde_json::Value, leaf_bytes: &[u8], desc: &[u8]| {
            let replacement = serde_json::to_vec(replacement).unwrap();
            let mut m: serde_json::Value = serde_json::from_slice(&manifest(leaf_bytes)).unwrap();
            // Rebind mutated bytes too, proving semantics rather than merely
            // detecting transport corruption.
            m["sourceInputs"][1]["sha256"] = json!(digest(&old_bytes));
            m["artifacts"][0]["sha256"] = json!(digest(&replacement));
            m["artifacts"][0]["bytes"] = json!(replacement.len());
            let m = serde_json::to_vec(&m).unwrap();
            let mut b = bundle(&m, leaf_bytes);
            b.original_collision = &old_bytes;
            b.static_collision = &replacement;
            VerifiedLeaf::verify_partition(
                &Expected{candidate:CANDIDATE,door:DOOR,manifest_sha:&digest(&m)}, &b, desc)
        };
        let (_, accepted) = check(&candidate, &leaf, &descriptor).unwrap();
        assert_eq!(accepted.colliders.iter().map(|m|m.indices.len()).sum::<usize>(), 3);
        // Prepare a real native synthetic candidate, using the exact same
        // checked source and replacement bytes as above.
        let replacement = serde_json::to_vec(&candidate).unwrap();
        let mut m: serde_json::Value = serde_json::from_slice(&manifest(&leaf)).unwrap();
        m["sourceInputs"][1]["sha256"] = json!(digest(&old_bytes));
        m["artifacts"][0]["sha256"] = json!(digest(&replacement));
        m["artifacts"][0]["bytes"] = json!(replacement.len());
        let m = serde_json::to_vec(&m).unwrap();
        let manifest_sha = digest(&m);
        let static_sha = digest(&replacement);
        let mut b = bundle(&m,&leaf);
        b.original_collision = &old_bytes;
        b.static_collision = &replacement;
        let prepared = PreparedInstallation::prepare(
            &Expected{candidate:CANDIDATE,door:DOOR,manifest_sha:&manifest_sha}, &b, &descriptor).unwrap();
        assert_eq!(prepared.static_shapes.len(),3);
        for yaw in [0.0,0.71,-1.2] {
            let mall = Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let sentinel = bodies.insert(RigidBodyBuilder::fixed().build());
            colliders.insert_with_parent(ColliderBuilder::ball(0.1).build(),sentinel,&mut bodies);
            for (ms,ss) in [("wrong",static_sha.as_str()),(manifest_sha.as_str(),"wrong")] {
                assert!(prepared.install(ms,ss,&mall,&mut bodies,&mut colliders,InteractionGroups::all()).is_err());
                assert_eq!(bodies.len(),1);
                assert_eq!(colliders.len(),1);
            }
            let installed = prepared.install(&manifest_sha,&static_sha,&mall,&mut bodies,&mut colliders,InteractionGroups::all()).unwrap();
            assert_eq!(bodies.len(),3);
            assert_eq!(colliders.len(),5);
            assert_eq!(bodies[installed.static_body].colliders().len(),3);
            assert_eq!(bodies[installed.leaf_body].colliders().len(),1);
            bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
            let hinge = prepared.leaf.hinge_pose(&mall);
            let ray = Ray::new(hinge*point![-1.0,1.0,-0.5], hinge.rotation*vector![1.0,0.0,0.0]);
            let hits = |body: RigidBodyHandle, set: &ColliderSet, bs: &RigidBodySet| bs[body].colliders().iter()
                .any(|h| { let c = &set[*h]; c.shape().cast_ray(c.position(),&ray,1.5,true).is_some() });
            assert!(!hits(installed.static_body,&colliders,&bodies), "removed leaf must not survive in the static mesh");
            assert!(hits(installed.leaf_body,&colliders,&bodies));
            let mut motion = Motion::closed(address());
            let handle = installed.leaf_collider;
            assert_eq!(installed.motion_collider(&prepared.leaf,&motion,&hinge,&bodies,&colliders).unwrap(),handle);
            let wrong = InstalledFixture { static_body: installed.static_body,
                leaf_body: installed.leaf_body, leaf_collider: bodies[sentinel].colliders()[0],
                transaction: FixtureTransaction::default() };
            assert!(wrong.motion_collider(&prepared.leaf,&motion,&hinge,&bodies,&colliders).is_err());
            colliders[handle].set_sensor(true);
            assert!(installed.motion_collider(&prepared.leaf,&motion,&hinge,&bodies,&colliders).is_err());
            colliders[handle].set_sensor(false);
            let other_leaf = verified(&fixture().0,&fixture().1).unwrap();
            assert!(installed.motion_collider(&other_leaf,&motion,&hinge,&bodies,&colliders).is_err());
            assert!(motion.request(address(),true,true));
            for _ in 0..100 { motion.advance(1.0/60.0,|_,_| true); }
            assert!(installed.motion_collider(&prepared.leaf,&motion,&hinge,&bodies,&colliders).is_err());
            bodies[installed.leaf_body].set_position(motion.pose(&hinge),true);
            bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
            assert!(!hits(installed.static_body,&colliders,&bodies));
            assert!(!hits(installed.leaf_body,&colliders,&bodies));
            assert_eq!(installed.motion_collider(&prepared.leaf,&motion,&hinge,&bodies,&colliders).unwrap(),handle);
            // The exclusion identity must still be exact after a move.
            assert_eq!(bodies[sentinel].colliders().len(),1);
        }
        for change in 0..6 {
            let mut invalid = candidate.clone();
            let meshes = invalid["assets"][0]["colliders"].as_array_mut().unwrap();
            match change {
                0 => meshes[0]["indices"][0] = json!([0,2,1]),
                1 => meshes[1]["vertices"][4][0] = json!(4.1),
                2 => meshes[1]["indices"] = json!([[4,5,6],[0,1,2]]),
                3 => meshes[1]["indices"] = json!([[4,5,99]]),
                4 => meshes[2]["indices"][0] = json!([0,2,1]),
                _ => meshes.swap(0,2),
            }
            assert!(check(&invalid,&leaf,&descriptor).is_err(), "accepted mutation {change}");
        }
        let mut wrong_leaf: serde_json::Value = serde_json::from_slice(&leaf).unwrap();
        wrong_leaf["vertices"][2][2] = json!(-0.9);
        assert!(check(&candidate,&serde_json::to_vec(&wrong_leaf).unwrap(),&descriptor).is_err());
        let mut wrong_desc: serde_json::Value = serde_json::from_slice(&descriptor).unwrap();
        wrong_desc["collision"]["sha256"] = json!("b".repeat(64));
        assert!(check(&candidate,&leaf,&serde_json::to_vec(&wrong_desc).unwrap()).is_err());
        assert!(super::super::shopping_mall::definition("shopping-mall-galleria").is_none());
    }
    #[test]
    fn ge02_door_native_kinematic_panel_blocks_and_clears_both_directions() {
        let (m,l)=fixture();
        let leaf=verified(&m,&l).unwrap();
        for yaw in [0.0,0.71,-1.2] {
            let mall=Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
            let hinge=leaf.hinge_pose(&mall);
            let mut bodies=RigidBodySet::new();
            let mut colliders=ColliderSet::new();
            let body=leaf.spawn(&mall,&mut bodies,&mut colliders,InteractionGroups::all());
            assert_eq!(bodies.len(),1);
            assert_eq!(colliders.len(),1);
            let collider=bodies[body].colliders()[0];
            let ray_hit=|set:&ColliderSet, side:f32| {
                let ray=Ray::new(hinge*point![side,1.0,-0.5],hinge.rotation*vector![-side,0.0,0.0]);
                let c=&set[collider];
                c.shape().cast_ray(c.position(),&ray,2.0,true).is_some()
            };
            bodies.propagate_modified_body_positions_to_colliders(&mut colliders);
            for side in [-1.0,1.0] { assert!(ray_hit(&colliders,side)); }
            let mut motion=Motion::closed(address());
            let mut pipeline=PhysicsPipeline::new();
            let mut islands=IslandManager::new();
            let mut broad=DefaultBroadPhase::new();
            let mut narrow=NarrowPhase::new();
            let mut joints=ImpulseJointSet::new();
            let mut multi=MultibodyJointSet::new();
            let mut ccd=CCDSolver::new();
            let mut queries=QueryPipeline::new();
            for desired in [true,false] {
                assert!(motion.request(address(),desired,true));
                for _ in 0..100 {
                    motion.advance(1.0/60.0,|_,_| true); // empty synthetic fixture only
                    bodies[body].set_next_kinematic_position(motion.pose(&hinge));
                    pipeline.step(&vector![0.0,-9.81,0.0],&IntegrationParameters{dt:1.0/60.0,..Default::default()},
                        &mut islands,&mut broad,&mut narrow,&mut bodies,&mut colliders,&mut joints,
                        &mut multi,&mut ccd,Some(&mut queries),&(),&());
                }
                assert!((motion.angle-if desired {OPEN_ANGLE}else{0.0}).abs()<1e-5);
                for side in [-1.0,1.0] { assert_eq!(ray_hit(&colliders,side),!desired); }
                assert_eq!(colliders.len(),1);
                assert_eq!(bodies.len(),1);
            }
        }
    }

    #[test]
    fn ge02_door_continuous_sweep_checks_every_logical_walker_and_solid() {
        let (m,l) = fixture();
        let leaf = verified(&m,&l).unwrap();
        for yaw in [0.0,0.71,-1.2] {
            let mall = Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
            let hinge = leaf.hinge_pose(&mall);
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let body = leaf.spawn(&mall,&mut bodies,&mut colliders,InteractionGroups::all());
            let handle = bodies[body].colliders()[0];
            let far = WalkerCapsule { center: hinge * point![4.0,1.0,4.0],
                half_segment:0.5, radius:0.2 };
            let near = WalkerCapsule { center: hinge * point![0.0,1.0,-0.8],
                half_segment:0.5, radius:0.2 };
            let invalid = WalkerCapsule { center: hinge * point![4.0,1.0,4.0],
                half_segment:0.5, radius:Real::NAN };
            let from = 0.0;
            let to = -MAX_ANGLE_STEP;
            assert!(leaf.swept_clear(&hinge,from,to,handle,&colliders,&[]));
            assert!(!leaf.swept_clear(&hinge,from,to,handle,&colliders,&[invalid]));
            assert!(!leaf.swept_clear(&hinge,from,to,handle,&colliders,&[far,near]));
            // A tiny solid lies in the interior of the swept interval, but
            // neither endpoint touches it. Reject both sweep directions.
            let middle = hinge * Isometry::rotation(vector![0.0,(from+to)*0.5,0.0]);
            let center = middle * point![0.0,1.0,-0.9];
            let obstacle = colliders.insert(ColliderBuilder::ball(0.001)
                .translation(center.coords).build());
            let c = &colliders[obstacle];
            for angle in [from,to] {
                let pose = hinge * Isometry::rotation(vector![0.0,angle,0.0]);
                assert!(rapier3d::parry::query::distance(&pose,&*leaf.shape,c.position(),c.shape())
                    .unwrap() > SWEEP_SKIN);
            }
            for (a,b) in [(from,to),(to,from)] {
                assert!(!leaf.swept_clear(&hinge,a,b,handle,&colliders,&[]));
            }
            let mut motion = Motion::closed(address());
            assert!(motion.request(address(),true,true));
            assert!(!motion.advance(1.0,|a,b| leaf.swept_clear(&hinge,a,b,handle,&colliders,&[])));
            assert!(motion.blocked);
            assert_eq!(motion.angle,0.0);
            // A sensor represents no solid obstruction.
            colliders[obstacle].set_sensor(true);
            assert!(motion.advance(1.0,|a,b| leaf.swept_clear(&hinge,a,b,handle,&colliders,&[])));
            assert!(!motion.blocked);
            // Vehicle-sized solid: no special bypass for a second actor.
            let vehicle_center = hinge * point![0.25,1.0,-0.8];
            colliders.insert(ColliderBuilder::cuboid(0.6,0.5,0.6)
                .translation(vehicle_center.coords).build());
            assert!(!leaf.swept_clear(&hinge,to,from,handle,&colliders,&[]));
        }
    }

    #[test]
    fn ge02_door_tick_motion_envelope_rejects_crossing_and_missing_coverage() {
        let (m,l) = fixture();
        let leaf = verified(&m,&l).unwrap();
        for yaw in [0.0,0.71,-1.2] {
            let mall = Isometry::new(vector![24.0,5.0,-36.0],vector![0.0,yaw,0.0]);
            let hinge = leaf.hinge_pose(&mall);
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let body = leaf.spawn(&mall,&mut bodies,&mut colliders,InteractionGroups::all());
            let handle = bodies[body].colliders()[0];
            let before = WalkerCapsule { center: hinge * point![-0.8,1.0,-0.5],
                half_segment:0.5, radius:0.1 };
            let after = WalkerCapsule { center: hinge * point![0.8,1.0,-0.5],
                ..before };
            let far = WalkerCapsule { center: hinge * point![4.0,1.0,4.0],
                ..before };
            let from = 0.0;
            let to = -MAX_ANGLE_STEP;
            let tick = 17;
            let vehicle_center = hinge * point![-1.4,1.0,-0.5];
            let vehicle = colliders.insert(ColliderBuilder::cuboid(0.3,0.4,0.3)
                .translation(vehicle_center.coords).build());
            let far_center = hinge * point![6.0,1.0,6.0];
            let wall = colliders.insert(ColliderBuilder::cuboid(0.3,1.0,0.3)
                .translation(far_center.coords).build());
            let clear = |stamp, walkers: &[(WalkerCapsule, Real)], solids: &[(ColliderHandle,Real)]| {
                leaf.swept_clear_with_motion(&hinge,from,to,handle,&colliders,tick,
                    TickMotion { tick:stamp, walkers, solids })
            };
            let stationary = [(vehicle,0.0),(wall,0.0)];
            // Endpoints alone are clear, but a traversing walker is not.
            assert!(clear(tick,&[(before,0.0)],&stationary));
            assert!(clear(tick,&[(after,0.0)],&stationary));
            assert!(!clear(tick,&[(far,0.1),(before,1.6)],&stationary));
            // A moving solid's bound includes both translation and any rotation.
            assert!(!clear(tick,&[],&[(vehicle,2.8),(wall,0.0)]));
            assert!(clear(tick,&[(far,0.2)],&[(vehicle,0.1),(wall,0.0)]));
            assert!(!clear(tick-1,&[],&stationary));
            assert!(!clear(tick,&[],&[(wall,0.0)]));
            assert!(!clear(tick,&[],&[(vehicle,0.0),(vehicle,0.0),(wall,0.0)]));
            assert!(!clear(tick,&[],&[(vehicle,Real::NAN),(wall,0.0)]));
            assert!(!clear(tick,&[],&[(vehicle,0.0),(wall,-0.1)]));
            assert!(!clear(tick,&[],&[(vehicle,0.0),(wall,0.0),(handle,0.0)]));
            assert!(!clear(tick,&[(before,Real::INFINITY)],&stationary));
            let mut motion = Motion::closed(address());
            assert!(motion.request(address(),true,true));
            assert!(!motion.advance(1.0,|a,b| leaf.swept_clear_with_motion(
                &hinge,a,b,handle,&colliders,tick,
                TickMotion { tick, walkers:&[(before,1.6)], solids:&stationary })));
            assert!(motion.blocked);
            assert_eq!(motion.angle,0.0);
            assert!(motion.advance(1.0,|a,b| leaf.swept_clear_with_motion(
                &hinge,a,b,handle,&colliders,tick+1,
                TickMotion { tick:tick+1, walkers:&[(far,0.1)], solids:&stationary })));
            assert!(!motion.blocked);
        }
    }
}

#[cfg(test)]
#[path = "shopping_mall_door_routes.rs"]
mod furnished_route_tests;
