//! Map setup, streaming chunk instances and static collision ownership.
//!
//! Legacy schema-2 road/building boxes store Blender XYZ; conversion helpers
//! below change them to runtime X/Y/Z once. Authored layouts, road catalogs,
//! model catalogs and spawn points already use runtime metres and Y-up.
//! This module loads map JSON and builds setup snapshots. Physics owns dynamic
//! vehicles; visual detail and editor colors never alter these collision bodies.
//! See README.md for asset generators, validation and editing recipes.

use rapier3d::prelude::*;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::time::{Duration, Instant};
use serde::Serialize;
use super::authored_layout::{AuthoredLayout, LayoutObject};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CoordinateSystem {
    pub units: String,
    pub up_axis: String,
    pub forward_axis: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct MapSurface {
    pub road_y: f32,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct MapSpawnPoint {
    /// Chunk coordinate inside this map.
    pub chunk: [i32; 2],

    /// Runtime X/Z offset from that chunk's center/origin.
    pub local: [f32; 2],

    /// Vehicle heading in radians.
    #[serde(default)]
    pub yaw: f32,
    /// Optional support surface elevation in runtime metres. Old maps use
    /// surface.road_y; authored rooftop / garage spawns can choose their floor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surface_y: Option<f32>,
}

impl MapSpawnPoint {
    pub fn world_xz(&self, cell: [f32; 2]) -> [f32; 2] {
        [self.chunk[0] as f32 * cell[0] + self.local[0],
         self.chunk[1] as f32 * cell[1] + self.local[1]]
    }
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct TeamSpawnPoints {
    #[serde(default)]
    pub red: Vec<MapSpawnPoint>,

    #[serde(default)]
    pub blue: Vec<MapSpawnPoint>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct VisualTransform {
    pub position: [f32; 3],
    pub rotation: [f32; 4],
    pub scale: [f32; 3],
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct VisualAsset {
    pub id: String,
    pub asset: String,

    #[serde(flatten)]
    pub transform: VisualTransform,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum MapLayout {
    FixedGrid {
        origin: [i32; 2],
        size: [u32; 2],
    },

    Streamed {
        radius: i32,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct DebugAabbBox {
    pub id: String,
    pub center: [f32; 3],
    pub half_extents: [f32; 3],
    pub kind: String, // "building" | "road"
    pub visual: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WorldSky {
    #[default]
    StarryNight,
    FoggyDay,
}

/// Opt-in playlist metadata. The existing match engine currently supports
/// capture-the-flag; other objectives remain private until their rules exist.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct QuickplayEligibility { pub objective: String }

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BlockColliderFile {
    /// Optional regional derivation contract. Legacy maps keep their serialized
    /// shape and revision; a present contract is checked before installation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub regional_manifest: Option<super::regional_manifest::RegionalManifest>,
    /// Recomputed on validation. Never trusted from a document or saved with it.
    #[serde(skip)]
    pub(crate) tornado_route: Option<crate::weather::TornadoRoute>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub quickplay: Option<QuickplayEligibility>,
    #[serde(default)]
    pub sky: WorldSky,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authored_layout: Option<AuthoredLayout>,
    pub schema_version: u32,
    pub map_id: String,

    pub coordinate_system: CoordinateSystem,

    pub cell: [f32; 2],

    pub surface: MapSurface,

    pub layout: MapLayout,

    #[serde(default)]
    pub team_spawns: TeamSpawnPoints,

    pub visuals: Vec<VisualAsset>,

    #[serde(default)]
    pub roads: Vec<BlockObject>,

    #[serde(default)]
    pub buildings: Vec<BlockObject>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct BlockObject {
    pub id: String,
    pub kind: BlockObjectKind,
    pub visual: String,
    pub pos: [f32; 3],
    pub rot: [f32; 4],
    pub half_extents: [f32; 3],
    pub collider: ColliderKind,

    #[serde(default)]
    pub destructible: bool,

    #[serde(default = "default_state")]
    pub state: StructureState,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BlockObjectKind {
    Road,
    Intersection,
    Building,
    Block,
    Prop,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ColliderKind {
    Box,
}

#[derive(Debug, Clone, Serialize)]
pub struct LoadedChunkInstance {
    pub x: i32,
    pub z: i32,

    pub origin: [f32; 3],
}

#[derive(Debug, Clone, Serialize)]
pub struct ChunkColliderSnapshot {
    pub x: i32,
    pub z: i32,
    pub boxes: Vec<DebugAabbBox>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MapSnapshot {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub regional_manifest: Option<super::regional_manifest::RegionalManifest>,
    /// Runtime admission capability; authored map files cannot grant it.
    pub combat_allowed: bool,
    /// Runtime-only capability. An editor copy may have the installed map's ID.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub land_tornado: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) tornado_route: Option<crate::weather::TornadoRoute>,
    /// Admitted definition hash shared with authoritative spatial objectives.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map_revision: Option<String>,
    pub sky: WorldSky,
    pub team_spawns: TeamSpawnPoints,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub authored_layout: Option<AuthoredLayout>,
    // Static setup data: collider previews do not request BLOCKS every tick.
    pub collider_chunks: Vec<ChunkColliderSnapshot>,
    pub schema_version: u32,
    pub map_id: String,

    pub coordinate_system: CoordinateSystem,

    pub cell: [f32; 2],

    pub surface: MapSurface,

    pub layout: MapLayout,

    pub visuals: Vec<VisualAsset>,

    pub chunks: Vec<LoadedChunkInstance>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum StructureState {
    Intact,
    Damaged,
    Destroyed,
    Removed,
}

fn default_state() -> StructureState {
    StructureState::Intact
}


impl BlockColliderFile {
    pub fn authored_anchor(&self) -> [i32; 2] {
        match self.layout { MapLayout::FixedGrid { origin, .. } => origin, MapLayout::Streamed { .. } => [0, 0] }
    }

    pub fn dock_flag(&self, team: &str) -> Option<&super::authored_layout::LayoutObject> {
        let id = match team { "red" => "home-flag-red", "blue" => "home-flag-blue", _ => return None };
        self.authored_layout.as_ref().filter(|layout| !layout.repeat)?
            .objects.iter().find(|o| o.id == id && o.piece == "ctf-home")
    }

    /// Non-repeating overlays are authored once relative to the grid origin.
    pub fn includes_authored_tile(&self, x:i32, z:i32) -> bool {
        let anchor=self.authored_anchor();
        self.authored_layout.as_ref().is_some_and(|layout|layout.repeat || [x,z]==anchor)
    }

     pub fn tile_size(&self) -> [f32; 2] {
        self.cell
    }

    
    pub fn initial_chunks(&self) -> Vec<(i32, i32)> {
        match self.layout {
            MapLayout::FixedGrid { origin, size } => {
                let mut chunks = Vec::new();

                for z in 0..size[1] as i32 {
                    for x in 0..size[0] as i32 {
                        chunks.push((
                            origin[0] + x,
                            origin[1] + z,
                        ));
                    }
                }
                chunks
            }

            MapLayout::Streamed { radius } => {
                let mut chunks = Vec::new();

                for z in -radius..=radius {
                    for x in -radius..=radius {
                        chunks.push((x, z));
                    }
                }
                chunks
            }
        }
    }

    pub fn snapshot(
        &self,
        world: &BlockColliderWorld,
    ) -> MapSnapshot {
        self.snapshot_with_layout(world, self.authored_layout.clone())
    }

    pub(crate) fn snapshot_with_layout(
        &self,
        world: &BlockColliderWorld,
        authored_layout: Option<AuthoredLayout>,
    ) -> MapSnapshot {
        let mut collider_chunks: Vec<_> = world.debug_boxes.iter().map(|(&(x, z), boxes)|
            ChunkColliderSnapshot { x, z, boxes: boxes.clone() }
        ).collect();
        collider_chunks.sort_by_key(|chunk| (chunk.z, chunk.x));
        MapSnapshot {
            regional_manifest: self.regional_manifest.clone(),
            combat_allowed: true,
            land_tornado: None,
            tornado_route: self.tornado_route,
            map_revision: None,
            sky: self.sky,
            team_spawns: self.team_spawns.clone(),
            authored_layout,
            collider_chunks,
            schema_version: self.schema_version,
            map_id: self.map_id.clone(),
            coordinate_system: self.coordinate_system.clone(),
            cell: self.cell,
            surface: self.surface.clone(),
            layout: self.layout.clone(),
            visuals: if self.authored_layout.as_ref().is_some_and(|layout| layout.replaces_base()) { Vec::new() } else { self.visuals.clone() },
            chunks: world.chunk_instances(self.cell),
        }
    }
}

#[derive(Default)]
pub struct BlockColliderWorld {
    // (bx, by) -> rigid bodies spawned for that block
    pub loaded: HashMap<(i32, i32), Vec<RigidBodyHandle>>,
    pub debug_boxes: HashMap<(i32, i32), Vec<DebugAabbBox>>,
    pub tile_size: Option<[f32; 2]>,
}

/// Opt-in ownership for a bounded set of authored collision bodies. Readers
/// name original source indices, so one shared bridge body can serve several
/// players without filtering or reindexing the authored layout. The installed
/// map path does not use this yet.
#[derive(Default)]
pub(crate) struct AuthoredObjectResidency {
    readers: HashMap<String, HashSet<usize>>,
    handles: HashMap<usize, RigidBodyHandle>,
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct AuthoredResidencyDelta {
    pub added: Vec<usize>,
    pub removed: Vec<usize>,
    pub retained: Vec<usize>,
    pub peak_bodies: usize,
    pub peak_colliders: usize,
    pub final_bodies: usize,
    pub final_colliders: usize,
    pub prepare_elapsed: Duration,
    pub commit_elapsed: Duration,
}

/// A prewarmed native transition that has not changed admitted ownership yet.
/// New collision bodies already exist in the shared Rapier world, while the
/// previously admitted bodies and reader references remain authoritative.
/// The caller can hold this value while delivery is late, then commit it or
/// abort it without exposing a collision gap.
pub(crate) struct AuthoredResidencyPrepared {
    base_readers: HashMap<String, HashSet<usize>>,
    base_handles: HashMap<usize, RigidBodyHandle>,
    next_readers: HashMap<String, HashSet<usize>>,
    prepared_handles: HashMap<usize, RigidBodyHandle>,
    added: Vec<usize>,
    removed: Vec<usize>,
    retained: Vec<usize>,
    peak_bodies: usize,
    peak_colliders: usize,
    prepare_elapsed: Duration,
}

impl AuthoredResidencyPrepared {
    fn rollback(
        &mut self,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) {
        for (_, handle) in self.prepared_handles.drain() {
            bodies.remove(handle, island_manager, colliders, joints,
                multibody_joints, true);
        }
    }

    pub(crate) fn abort(
        mut self,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) {
        self.rollback(bodies, colliders, island_manager, joints, multibody_joints);
    }
}

fn authored_resident_body_matches(
    object_index: usize,
    handle: RigidBodyHandle,
    bodies: &RigidBodySet,
    colliders: &ColliderSet,
) -> bool {
    bodies.get(handle).is_some_and(|body| {
        body.user_data == (object_index + 1) as u128
            && !body.colliders().is_empty()
            && body.colliders().iter().all(|&collider_handle|
                colliders.get(collider_handle).is_some_and(|collider|
                    collider.parent() == Some(handle)))
    })
}

/// A validated world-space volume owned by one authoritative player or active
/// entity. Callers include occupied and approach/swept coverage here; camera
/// visibility is deliberately not an input to native collision residency.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct AuthoredInterestBounds {
    pub min: [f32; 3],
    pub max: [f32; 3],
}

/// One authoritative entity's occupied and projected native bounds. The
/// uncertainty padding comes from server movement and delivery measurements,
/// never from camera visibility.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct AuthoredActorSweep {
    pub occupied: AuthoredInterestBounds,
    pub projected: AuthoredInterestBounds,
    pub padding: [f32; 3],
}

/// Opt-in lifecycle input for one stable reader. A reader can retain declared
/// sector ownership and borrowed features while its authoritative actor sweep
/// prewarms collision beyond that sector. Empty sector lists support active
/// entities whose coverage is entirely derived from native bounds.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct AuthoredLifecycleReader {
    pub id: String,
    pub sector_ids: Vec<String>,
    pub actor_sweep: Option<AuthoredActorSweep>,
}

impl AuthoredInterestBounds {
    pub(crate) fn new(min: [f32; 3], max: [f32; 3]) -> anyhow::Result<Self> {
        anyhow::ensure!(min.iter().chain(max.iter()).all(|value| value.is_finite()),
            "Authored collision interest bounds must be finite");
        anyhow::ensure!((0..3).all(|axis| min[axis] <= max[axis]),
            "Authored collision interest bounds are inverted");
        Ok(Self { min, max })
    }

    /// Join an entity's current native bounds to its authoritative projected
    /// bounds, then add measured uncertainty per axis. Callers derive the
    /// projected endpoint from server motion and delivery latency. This helper
    /// deliberately accepts no camera or render distance.
    pub(crate) fn swept(
        occupied: Self,
        projected: Self,
        padding: [f32; 3],
    ) -> anyhow::Result<Self> {
        let occupied = Self::new(occupied.min, occupied.max)?;
        let projected = Self::new(projected.min, projected.max)?;
        anyhow::ensure!(padding.iter().all(|value| value.is_finite() && *value >= 0.0),
            "Authored collision interest padding must be finite and nonnegative");
        Self::new(
            std::array::from_fn(|axis| occupied.min[axis]
                .min(projected.min[axis]) - padding[axis]),
            std::array::from_fn(|axis| occupied.max[axis]
                .max(projected.max[axis]) + padding[axis]),
        )
    }

    fn intersects(self, other: Self) -> bool {
        (0..3).all(|axis| self.min[axis] <= other.max[axis]
            && self.max[axis] >= other.min[axis])
    }
}

/// Cached native bounds keyed by the original authored object index. This is
/// captured from Rapier collision, not editor transforms or camera distance,
/// so stacked roads/floors remain independent and long shared features can be
/// retained by every reader that actually overlaps them.
pub(crate) struct AuthoredCollisionIndex {
    bounds: HashMap<usize, AuthoredInterestBounds>,
    object_indices: HashMap<String, usize>,
    collision_digests: HashMap<usize, [u8; 32]>,
    release_digest: [u8; 32],
    solid_objects: HashSet<usize>,
}

fn authored_collision_digest(object: &LayoutObject) -> anyhow::Result<[u8; 32]> {
    let source = (
        object.piece.as_str(),
        object.position,
        object.size,
        object.yaw,
        object.color.as_str(),
        object.solid,
        &object.parts,
        &object.terrain,
        &object.road,
        &object.model,
    );
    Ok(Sha256::digest(serde_json::to_vec(&source)?).into())
}

fn authored_collision_release_digest(layout: &AuthoredLayout) -> anyhow::Result<[u8; 32]> {
    let mut entries = Vec::with_capacity(layout.objects.len());
    for (object_index, object) in layout.objects.iter().enumerate() {
        if object.solid && object.vehicle.is_none() {
            entries.push((object_index, object.id.as_str(), authored_collision_digest(object)?));
        }
    }
    Ok(Sha256::digest(serde_json::to_vec(&entries)?).into())
}

impl AuthoredCollisionIndex {
    pub(crate) fn capture(
        layout: &AuthoredLayout,
        spawned: &[RigidBodyHandle],
        bodies: &RigidBodySet,
        colliders: &ColliderSet,
    ) -> anyhow::Result<Self> {
        let mut bounds = HashMap::with_capacity(spawned.len());
        let mut object_indices = HashMap::with_capacity(layout.objects.len());
        let mut collision_digests = HashMap::with_capacity(layout.objects.len());
        let mut solid_objects = HashSet::new();
        for (object_index, object) in layout.objects.iter().enumerate() {
            anyhow::ensure!(object_indices.insert(object.id.clone(), object_index).is_none(),
                "Authored collision index has duplicate object ID {}", object.id);
            if object.solid && object.vehicle.is_none() {
                solid_objects.insert(object_index);
                let digest = authored_collision_digest(object)?;
                collision_digests.insert(object_index, digest);
            }
        }
        let release_digest = authored_collision_release_digest(layout)?;
        for &handle in spawned {
            let body = bodies.get(handle).ok_or_else(|| anyhow::anyhow!(
                "Authored collision index body is missing"))?;
            anyhow::ensure!(body.user_data > 0 && body.user_data <= usize::MAX as u128,
                "Authored collision index body lacks a source index");
            let object_index = body.user_data as usize - 1;
            anyhow::ensure!(object_index < layout.objects.len(),
                "Authored collision index source is out of range");
            anyhow::ensure!(!body.colliders().is_empty(),
                "Authored collision index body has no collider");

            let mut object_bounds: Option<AuthoredInterestBounds> = None;
            for &collider_handle in body.colliders() {
                let collider = colliders.get(collider_handle).ok_or_else(|| anyhow::anyhow!(
                    "Authored collision index collider is missing"))?;
                let aabb = collider.compute_aabb();
                let collider_bounds = AuthoredInterestBounds::new(
                    [aabb.mins.x, aabb.mins.y, aabb.mins.z],
                    [aabb.maxs.x, aabb.maxs.y, aabb.maxs.z],
                )?;
                object_bounds = Some(match object_bounds {
                    Some(existing) => AuthoredInterestBounds {
                        min: std::array::from_fn(|axis| existing.min[axis]
                            .min(collider_bounds.min[axis])),
                        max: std::array::from_fn(|axis| existing.max[axis]
                            .max(collider_bounds.max[axis])),
                    },
                    None => collider_bounds,
                });
            }
            anyhow::ensure!(bounds.insert(object_index, object_bounds.unwrap()).is_none(),
                "Authored collision index has duplicate source bodies");
        }
        Ok(Self { bounds, object_indices, collision_digests, release_digest,
            solid_objects })
    }

    /// Deterministic identity of every solid, non-vehicle collision entry in
    /// the captured authored layout. Versioned release receipts carry this
    /// value so a stale whole-layout collision source is rejected before any
    /// requested object is resolved or a Rapier body is allocated.
    pub(crate) fn release_digest(&self) -> [u8; 32] { self.release_digest }

    /// Source identity sent with opt-in regional readiness. The native index
    /// capture uses the same digest, allowing a client receipt to be bound to
    /// the exact collision release before lifecycle activation is enabled.
    pub(crate) fn release_digest_for_layout(
        layout: &AuthoredLayout,
    ) -> anyhow::Result<[u8; 32]> {
        authored_collision_release_digest(layout)
    }

    /// Resolve durable authored IDs to their original source indices. Sector
    /// manifests, road releases and saved anchors name objects by ID; the
    /// indices remain an internal Rapier attribution detail. Every requested
    /// ID is checked before a caller can allocate or reconcile native bodies.
    pub(crate) fn select_object_ids<'a>(
        &self,
        layout: &AuthoredLayout,
        object_ids: impl IntoIterator<Item = &'a str>,
    ) -> anyhow::Result<Vec<usize>> {
        let mut seen = HashSet::new();
        let mut selected = Vec::new();
        for object_id in object_ids {
            anyhow::ensure!(!object_id.is_empty(), "Authored collision object ID is empty");
            anyhow::ensure!(seen.insert(object_id),
                "Duplicate authored collision object ID {object_id}");
            let object_index = *self.object_indices.get(object_id).ok_or_else(||
                anyhow::anyhow!("Unknown authored collision object ID {object_id}"))?;
            anyhow::ensure!(
                layout.objects.get(object_index).map(|object| object.id.as_str()) == Some(object_id),
                "Authored collision index no longer matches layout slot {object_index} for {object_id}"
            );
            let object = &layout.objects[object_index];
            let digest = authored_collision_digest(object)?;
            anyhow::ensure!(self.collision_digests.get(&object_index) == Some(&digest),
                "Authored collision geometry no longer matches layout slot {object_index} for {object_id}");
            anyhow::ensure!(self.bounds.contains_key(&object_index),
                "Authored object {object_id} has no indexed native collision body");
            selected.push(object_index);
        }
        selected.sort_unstable();
        Ok(selected)
    }

    /// Resolve authoritative regional sector ownership and borrowed-feature
    /// dependencies into one source-index set per reader. Non-solid visual
    /// members do not enter Rapier residency. A missing solid body rejects the
    /// entire request, preventing a partial collision index from masquerading
    /// as a complete sector working set.
    pub(crate) fn sector_readers(
        &self,
        manifest: &super::regional_manifest::RegionalManifest,
        readers: impl IntoIterator<Item = (String, Vec<String>)>,
    ) -> anyhow::Result<Vec<(String, Vec<usize>)>> {
        let sectors: HashMap<_, _> = manifest.sectors.iter()
            .map(|sector| (sector.id.as_str(), sector)).collect();
        let mut seen_readers = HashSet::new();
        let mut resolved = Vec::new();
        for (reader, sector_ids) in readers {
            anyhow::ensure!(!reader.is_empty(), "Authored sector reader ID is empty");
            anyhow::ensure!(seen_readers.insert(reader.clone()),
                "Duplicate authored sector reader {reader}");
            let mut seen_sectors = HashSet::new();
            let mut selected = HashSet::new();
            for sector_id in sector_ids {
                anyhow::ensure!(seen_sectors.insert(sector_id.clone()),
                    "Duplicate authored sector {sector_id} for reader {reader}");
                let sector = sectors.get(sector_id.as_str()).ok_or_else(||
                    anyhow::anyhow!("Unknown authored sector {sector_id}"))?;
                for object_id in sector.object_ids.iter().chain(&sector.dependencies) {
                    let object_index = *self.object_indices.get(object_id).ok_or_else(||
                        anyhow::anyhow!("Unknown authored collision object ID {object_id}"))?;
                    if self.bounds.contains_key(&object_index) {
                        selected.insert(object_index);
                    } else {
                        anyhow::ensure!(!self.solid_objects.contains(&object_index),
                            "Authored sector {sector_id} solid object {object_id} has no indexed native collision body");
                    }
                }
            }
            let mut selected: Vec<_> = selected.into_iter().collect();
            selected.sort_unstable();
            resolved.push((reader, selected));
        }
        Ok(resolved)
    }

    /// Convert each authoritative player/entity volume into stable source
    /// indices. The full request is validated before a caller can reconcile it
    /// into the live physics world.
    pub(crate) fn readers(
        &self,
        interests: impl IntoIterator<Item = (String, AuthoredInterestBounds)>,
    ) -> anyhow::Result<Vec<(String, Vec<usize>)>> {
        let mut seen = HashSet::new();
        let mut readers = Vec::new();
        for (reader, interest) in interests {
            anyhow::ensure!(!reader.is_empty(), "Authored collision interest reader ID is empty");
            anyhow::ensure!(seen.insert(reader.clone()),
                "Duplicate authored collision interest reader {reader}");
            let interest = AuthoredInterestBounds::new(interest.min, interest.max)?;
            let mut selected: Vec<_> = self.bounds.iter()
                .filter_map(|(&object_index, &bounds)| bounds.intersects(interest)
                    .then_some(object_index))
                .collect();
            selected.sort_unstable();
            readers.push((reader, selected));
        }
        Ok(readers)
    }

    /// Resolve stable sector references and authoritative swept bounds into a
    /// single reader union before native allocation begins. This is the opt-in
    /// bridge between the U4 manifest contract and authored collision
    /// residency. Installed all-spawn callers remain unchanged.
    pub(crate) fn lifecycle_readers(
        &self,
        manifest: &super::regional_manifest::RegionalManifest,
        readers: impl IntoIterator<Item = AuthoredLifecycleReader>,
    ) -> anyhow::Result<Vec<(String, Vec<usize>)>> {
        let readers: Vec<_> = readers.into_iter().collect();
        let mut seen = HashSet::new();
        let mut swept = Vec::with_capacity(readers.len());
        for reader in &readers {
            anyhow::ensure!(!reader.id.is_empty(),
                "Authored lifecycle reader ID is empty");
            anyhow::ensure!(seen.insert(reader.id.as_str()),
                "Duplicate authored lifecycle reader {}", reader.id);
            swept.push(match reader.actor_sweep {
                Some(actor) => Some(AuthoredInterestBounds::swept(actor.occupied,
                    actor.projected, actor.padding)?),
                None => None,
            });
        }

        let mut resolved = self.sector_readers(manifest, readers.iter().map(|reader|
            (reader.id.clone(), reader.sector_ids.clone())))?;
        for ((_, selected), interest) in resolved.iter_mut().zip(swept) {
            let Some(interest) = interest else { continue };
            selected.extend(self.bounds.iter().filter_map(|(&object_index, &bounds)|
                bounds.intersects(interest).then_some(object_index)));
            selected.sort_unstable();
            selected.dedup();
        }
        Ok(resolved)
    }
}

impl AuthoredObjectResidency {
    pub(crate) fn handle(&self, object_index: usize) -> Option<RigidBodyHandle> {
        self.handles.get(&object_index).copied()
    }

    pub(crate) fn references(&self, object_index: usize) -> usize {
        self.readers.values().filter(|indices| indices.contains(&object_index)).count()
    }

    /// Validate and prewarm a new authoritative union without changing the
    /// admitted reader set. Old support stays owned while the new bodies are
    /// created. The returned transition can remain pending across a late load,
    /// then be committed or aborted explicitly.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare(
        &self,
        layout: &AuthoredLayout,
        readers: impl IntoIterator<Item = (String, Vec<usize>)>,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        origin: [f32; 3],
        groups: InteractionGroups,
    ) -> anyhow::Result<AuthoredResidencyPrepared> {
        let prepare_started = Instant::now();
        let mut next_readers = HashMap::new();
        for (reader, indices) in readers {
            anyhow::ensure!(!reader.is_empty(), "Authored residency reader ID is empty");
            let mut selected = HashSet::with_capacity(indices.len());
            for object_index in indices {
                anyhow::ensure!(object_index < layout.objects.len(),
                    "Selected authored object index {object_index} is out of range");
                anyhow::ensure!(selected.insert(object_index),
                    "Duplicate selected authored object index {object_index} for reader {reader}");
            }
            anyhow::ensure!(next_readers.insert(reader.clone(), selected).is_none(),
                "Duplicate authored residency reader {reader}");
        }

        let current: HashSet<_> = self.handles.keys().copied().collect();
        let claimed: HashSet<_> = self.readers.values().flatten().copied().collect();
        anyhow::ensure!(current == claimed, "Authored residency ownership is inconsistent");
        for (&object_index, &handle) in &self.handles {
            anyhow::ensure!(authored_resident_body_matches(object_index, handle,
                bodies, colliders),
                "Authored residency body identity is stale");
        }

        let next: HashSet<_> = next_readers.values().flatten().copied().collect();
        let mut added: Vec<_> = next.difference(&current).copied().collect();
        let mut removed: Vec<_> = current.difference(&next).copied().collect();
        let mut retained: Vec<_> = current.intersection(&next).copied().collect();
        added.sort_unstable();
        removed.sort_unstable();
        retained.sort_unstable();

        let spawned = layout.spawn_selected(&added, bodies, colliders, origin, groups)?;
        let prepared = (|| -> anyhow::Result<HashMap<usize, RigidBodyHandle>> {
            let mut prepared = HashMap::with_capacity(spawned.len());
            for &handle in &spawned {
                let body = bodies.get(handle).ok_or_else(|| anyhow::anyhow!(
                    "Selected authored collision body disappeared during preparation"))?;
                anyhow::ensure!(body.user_data > 0 && body.user_data <= usize::MAX as u128,
                    "Selected authored collision body lacks a source index");
                let object_index = body.user_data as usize - 1;
                anyhow::ensure!(added.binary_search(&object_index).is_ok()
                    && prepared.insert(object_index, handle).is_none(),
                    "Selected authored collision body has unexpected source index {object_index}");
            }
            anyhow::ensure!(prepared.len() == added.len(),
                "Selected authored residency includes an object without one collision body");
            Ok(prepared)
        })();
        let prepared = match prepared {
            Ok(prepared) => prepared,
            Err(error) => {
                for handle in spawned {
                    bodies.remove(handle, island_manager, colliders, joints,
                        multibody_joints, true);
                }
                return Err(error);
            }
        };

        Ok(AuthoredResidencyPrepared {
            base_readers: self.readers.clone(),
            base_handles: self.handles.clone(),
            next_readers,
            prepared_handles: prepared,
            added,
            removed,
            retained,
            peak_bodies: bodies.len(),
            peak_colliders: colliders.len(),
            prepare_elapsed: prepare_started.elapsed(),
        })
    }

    /// Resolve and prewarm one complete manifest-plus-actor lifecycle update.
    /// Reader validation finishes before `prepare` can allocate a native body,
    /// so invalid sector IDs, duplicate readers and malformed sweeps preserve
    /// the currently admitted physics world.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare_lifecycle(
        &self,
        index: &AuthoredCollisionIndex,
        manifest: &super::regional_manifest::RegionalManifest,
        layout: &AuthoredLayout,
        readers: impl IntoIterator<Item = AuthoredLifecycleReader>,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        origin: [f32; 3],
        groups: InteractionGroups,
    ) -> anyhow::Result<AuthoredResidencyPrepared> {
        let readers = index.lifecycle_readers(manifest, readers)?;
        self.prepare(layout, readers, bodies, colliders, island_manager, joints,
            multibody_joints, origin, groups)
    }

    /// Admit a fully prepared union, then evict bodies after their final
    /// reference leaves. A stale or damaged preparation is rolled back before
    /// any previously admitted support is touched.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn commit(
        &mut self,
        mut prepared: AuthoredResidencyPrepared,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
    ) -> anyhow::Result<AuthoredResidencyDelta> {
        let commit_started = Instant::now();
        let valid = self.readers == prepared.base_readers
            && self.handles == prepared.base_handles
            && self.handles.iter().all(|(&object_index, &handle)|
                authored_resident_body_matches(object_index, handle, bodies, colliders))
            && prepared.prepared_handles.iter().all(|(&object_index, &handle)|
                authored_resident_body_matches(object_index, handle, bodies, colliders));
        if !valid {
            prepared.rollback(bodies, colliders, island_manager, joints,
                multibody_joints);
            anyhow::bail!("Authored residency preparation is stale or damaged");
        }

        self.handles.extend(prepared.prepared_handles.drain());
        for object_index in &prepared.removed {
            let handle = self.handles.remove(object_index).expect("validated resident handle");
            let removed_body = bodies.remove(handle, island_manager, colliders, joints,
                multibody_joints, true);
            debug_assert!(removed_body.is_some());
        }
        self.readers = prepared.next_readers;
        Ok(AuthoredResidencyDelta {
            added: prepared.added,
            removed: prepared.removed,
            retained: prepared.retained,
            peak_bodies: prepared.peak_bodies,
            peak_colliders: prepared.peak_colliders,
            final_bodies: bodies.len(),
            final_colliders: colliders.len(),
            prepare_elapsed: prepared.prepare_elapsed,
            commit_elapsed: commit_started.elapsed(),
        })
    }

    /// Synchronous compatibility wrapper for the existing opt-in tests. The
    /// installed map path still uses its unchanged all-spawn lifecycle.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn reconcile(
        &mut self,
        layout: &AuthoredLayout,
        readers: impl IntoIterator<Item = (String, Vec<usize>)>,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        origin: [f32; 3],
        groups: InteractionGroups,
    ) -> anyhow::Result<AuthoredResidencyDelta> {
        let prepared = self.prepare(layout, readers, bodies, colliders,
            island_manager, joints, multibody_joints, origin, groups)?;
        self.commit(prepared, bodies, colliders, island_manager, joints,
            multibody_joints)
    }
}



impl BlockColliderWorld {

    pub fn chunk_instances(
        &self,
        tile_size: [f32; 2],
    ) -> Vec<LoadedChunkInstance> {
        let [tile_x, tile_z] = tile_size;

        let mut chunks: Vec<LoadedChunkInstance> = self.loaded
            .keys()
            .map(|&(x, z)| LoadedChunkInstance {
                x,
                z,
                origin: [
                    x as f32 * tile_x,
                    0.0,
                    z as f32 * tile_z,
                ],
            })
            .collect();

        chunks.sort_by_key(|chunk| (chunk.z, chunk.x));

        chunks
    }


    pub fn new() -> Self {
        Self { loaded: HashMap::new(), debug_boxes: HashMap::new(), tile_size: None }
    }

    pub fn unload(
        &mut self,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        island_manager: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody_joints: &mut MultibodyJointSet,
        bx: i32,
        by: i32,
    ) {
        let Some(handles) = self.loaded.remove(&(bx, by)) else { return; };
        self.debug_boxes.remove(&(bx, by));

        for bh in handles {
            bodies.remove(
                bh,
                island_manager,
                colliders,
                joints,
                multibody_joints,
                true, // remove attached colliders
            );
        }

        println!("🧱 Unloaded block ({}, {})", bx, by);
    }
}

pub fn load_block_collider_file(
    path: String
) -> anyhow::Result<BlockColliderFile> {
    let bytes = fs::read(&path)?;
    let mut file: BlockColliderFile = serde_json::from_slice(&bytes)?;
    if file.map_id == "harbor_loop" {
        crate::tow_yard::install(&mut file)?;
    }
    validate_block_collider_file(file)
}

/// Shared validation for disk maps and bounded live-editor documents.
pub fn validate_block_collider_file(mut file: BlockColliderFile) -> anyhow::Result<BlockColliderFile> {
    #[cfg(any(test, feature = "public-integration-server"))]
    super::shopping_mall::public_fixture::prepare_stock_map(&mut file);
    if let Some(layout) = &file.authored_layout {
        layout.validate(&file.map_id)?;
        if layout.replaces_base() && !layout.repeat {
            anyhow::ensure!(matches!(file.layout, MapLayout::FixedGrid { origin: [0,0], size: [1,1] }), "A single authored district must use one fixed map tile");
        }
    }

    for points in [&file.team_spawns.red, &file.team_spawns.blue] {
        anyhow::ensure!(points.len() <= 256, "Too many team spawn points");
        for point in points {
            anyhow::ensure!(point.local.iter().all(|v| v.is_finite() && v.abs() <= 100000.0)
                && point.yaw.is_finite() && point.yaw.abs() <= 1000000.0
                && point.surface_y.is_none_or(|v| v.is_finite() && v.abs() <= 100000.0), "Invalid spawn transform");
        }
    }

    if file.map_id.trim().is_empty() {
        anyhow::bail!("Map definition has an empty map_id");
    }

    if file.cell[0] <= 0.0 || file.cell[1] <= 0.0 {
        anyhow::bail!(
            "Map '{}' has invalid cell size {:?}",
            file.map_id,
            file.cell,
        );
    }

    if file.coordinate_system.units != "meters" {
        anyhow::bail!(
            "Map '{}' must use meters, got '{}'",
            file.map_id,
            file.coordinate_system.units,
        );
    }

    if file.coordinate_system.up_axis != "y" {
        anyhow::bail!(
            "Map '{}' must use Y-up",
            file.map_id,
        );
    }

    if file.visuals.is_empty() && !file.authored_layout.as_ref().is_some_and(|layout| layout.replaces_base()) {
        anyhow::bail!(
            "Map '{}' has no visual assets",
            file.map_id,
        );
    }

    file.tornado_route = crate::weather::TornadoRoute::validate(&file)?;
    if let Some(manifest) = &file.regional_manifest {
        manifest.validate(&file)?;
    }
    Ok(file)
}


#[inline]
fn blender_local_to_world(
    bx: i32,
    by: i32,
    tile_x: f32,
    tile_z: f32,
    p: [f32; 3],
) -> [f32; 3] {
    let base_x = bx as f32 * tile_x;
    let base_z = by as f32 * tile_z;

    // Blender [x, y_depth, z_up] -> Rapier [x, y_up, z_depth]
    let wx = base_x + p[0];
    let wy = p[2];
    let wz = base_z - p[1]; // flip Blender Y/depth

    [wx, wy, wz]
}

#[inline]
fn blender_half_extents_to_rapier(he: [f32; 3]) -> [f32; 3] {
    let hx = he[0].max(0.01);
    let hy = he[2].max(0.01); // vertical
    let hz = he[1].max(0.01); // depth
    [hx, hy, hz]
}



pub fn spawn_block_building_colliders(
    bodies: &mut RigidBodySet,
    colliders: &mut ColliderSet,
    file: &BlockColliderFile,
    bx: i32,
    by: i32,
    groups: InteractionGroups,
) -> (Vec<RigidBodyHandle>, Vec<DebugAabbBox>) {

    // let mut handles = Vec::with_capacity(file.buildings.len());
    // let mut boxes = Vec::with_capacity(file.buildings.len());

    let mut handles = Vec::new();
    let mut boxes = Vec::new();

    let [tile_x, tile_z] = file.tile_size();
    if let Some(layout) = file.authored_layout.as_ref().filter(|_|file.includes_authored_tile(bx,by)) {
        // Standalone layouts need an explicit support surface: the physics
        // world intentionally has no hidden global fallback plane.
        if layout.replaces_base() && layout.ground {
            let center = [bx as f32 * tile_x, file.surface.road_y - 0.25, by as f32 * tile_z];
            let body = bodies.insert(RigidBodyBuilder::fixed().translation(vector![center[0], center[1], center[2]]).build());
            colliders.insert_with_parent(ColliderBuilder::cuboid(tile_x / 2.0, 0.25, tile_z / 2.0).friction(1.2).collision_groups(groups).build(), body, bodies);
            handles.push(body);
            boxes.push(DebugAabbBox { id: "authored_ground".into(), center, half_extents: [tile_x / 2.0, 0.25, tile_z / 2.0], kind: "road".into(), visual: "Authored ground".into() });
        }
        handles.extend(layout.spawn(bodies, colliders, [bx as f32 * tile_x, 0.0, by as f32 * tile_z], groups));
        if layout.replaces_base() { return (handles, boxes); }
    }

    // ---- spawn buildings ----
    for b in &file.buildings {
        // ------------------------------------------------------------
        // Blender (Z-up) -> Engine/Rapier (Y-up)
        //
        // blender pos: [x, y, z]  where z is vertical
        // engine  pos: [x, y, z]  where y is vertical
        //
        // So:
        //   engine_x = blender_x
        //   engine_y = blender_z
        //   engine_z = blender_y
        // ------------------------------------------------------------

        let [wx, wy, wz] = blender_local_to_world(bx, by, tile_x, tile_z, b.pos);
        let [hx, hy, hz] = blender_half_extents_to_rapier(b.half_extents);

        let rb = RigidBodyBuilder::fixed()
            .translation(vector![wx, wy, wz])
            .build();
        let rb_handle = bodies.insert(rb);

        let col = ColliderBuilder::cuboid(hx, hy, hz)
            .collision_groups(groups)
            .friction(1.0)
            .restitution(0.0)
            .build();

        colliders.insert_with_parent(col, rb_handle, bodies);
        handles.push(rb_handle);

        boxes.push(DebugAabbBox {
            id: b.id.clone(),
            center: [wx, wy, wz], 
            half_extents: [hx, hy, hz], 
            kind: "building".to_string(),
            visual: b.visual.clone(),
        });
   
    }


    // ---- spawn roads/intersections ----
    for road in &file.roads {
        // Road boxes carry their own exported Blender-local positions.
        let local = road.pos;

        // Use measured/exported half extents without resizing the road.
        let he_blender = road.half_extents;

        let [wx, wy, wz] = blender_local_to_world(bx, by,  tile_x, tile_z, local);
        let [hx, hy, hz] = blender_half_extents_to_rapier(he_blender);
        
        let rb = RigidBodyBuilder::fixed()
            .translation(vector![wx, wy, wz])
            .build();

        let rb_handle = bodies.insert(rb);

        let col = ColliderBuilder::cuboid(hx, hy, hz)
            .collision_groups(groups)
            .friction(1.2)
            .restitution(0.0)
            .build();

        colliders.insert_with_parent(col, rb_handle, bodies);
        handles.push(rb_handle);

        let kind = match &road.kind {
            BlockObjectKind::Road => "road",
            BlockObjectKind::Intersection => "intersection",
            _ => "road",
        };

        boxes.push(DebugAabbBox {
            id: road.id.clone(),
            center: [wx, wy, wz], 
            half_extents: [hx, hy, hz], 
            kind: kind.to_string(),
            visual: road.visual.clone(),
        });
    }

    (handles, boxes)
}

#[cfg(test)]
mod authored_map_tests {
    use super::*;

    fn regional_residency_sets() -> (RigidBodySet, ColliderSet, IslandManager,
        ImpulseJointSet, MultibodyJointSet) {
        (RigidBodySet::new(), ColliderSet::new(), IslandManager::new(),
            ImpulseJointSet::new(), MultibodyJointSet::new())
    }

    fn fixture_support(bodies: &RigidBodySet, colliders: &ColliderSet,
        x: f32, z: f32) -> (f32, u128) {
        let ray = Ray::new(point![x, 40.0, z], -Vector::y());
        let (handle, distance) = colliders.iter().filter_map(|(handle, collider)| {
            collider.shape().cast_ray(collider.position(), &ray, 80.0, true)
                .map(|distance| (handle, distance))
        }).min_by(|a, b| a.1.total_cmp(&b.1)).expect("fixture support");
        let parent = colliders[handle].parent().expect("fixture collider parent");
        (40.0 - distance, bodies[parent].user_data)
    }

    fn authored_terrain_triangle_centers(layout: &AuthoredLayout,
        object_index: usize) -> Vec<[f32; 3]> {
        let object = &layout.objects[object_index];
        let terrain = object.terrain.as_ref().expect("road release terrain grid");
        let yaw = object.yaw.to_radians();
        let (sin, cos) = yaw.sin_cos();
        terrain.triangles().into_iter().map(|triangle| {
            let vertices = triangle.map(|point_index| {
                let point = terrain.points[point_index as usize];
                let local = [point[0] * object.size[0], point[1] * object.size[1],
                    point[2] * object.size[2]];
                [object.position[0] + local[0] * cos - local[2] * sin,
                    object.position[1] + local[1],
                    object.position[2] + local[0] * sin + local[2] * cos]
            });
            std::array::from_fn(|axis|
                vertices.iter().map(|point| point[axis]).sum::<f32>() / 3.0)
        }).collect()
    }

    fn authored_terrain_direct_contact(layout: &AuthoredLayout, object_index: usize,
        bodies: &RigidBodySet, colliders: &ColliderSet) -> ([f32; 2], f32) {
        let (_, body) = bodies.iter().find(|(_, body)|
            body.user_data == (object_index + 1) as u128)
            .expect("resident road release body");
        for center in authored_terrain_triangle_centers(layout, object_index) {
            let ray = Ray::new(point![center[0], 40.0, center[2]], -Vector::y());
            let distance = body.colliders().iter().filter_map(|handle|
                colliders[*handle].shape().cast_ray(colliders[*handle].position(),
                    &ray, 80.0, true)).min_by(f32::total_cmp);
            if let Some(distance) = distance {
                let height = 40.0 - distance;
                if (height - center[1]).abs() < 0.001 {
                    return ([center[0], center[2]], height);
                }
            }
        }
        panic!("road release source {object_index} has no direct terrain contact");
    }

    fn authored_terrain_support_sample(layout: &AuthoredLayout, object_index: usize,
        bodies: &RigidBodySet, colliders: &ColliderSet) -> ([f32; 2], f32) {
        for center in authored_terrain_triangle_centers(layout, object_index) {
            let (height, source) = fixture_support(bodies, colliders, center[0], center[2]);
            if source == (object_index + 1) as u128 && (height - center[1]).abs() < 0.001 {
                return ([center[0], center[2]], height);
            }
        }
        panic!("road release source {object_index} has no attributable terrain contact");
    }

    fn update_fixture_residency(
        residency: &mut AuthoredObjectResidency,
        layout: &AuthoredLayout,
        readers: Vec<(String, Vec<usize>)>,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        islands: &mut IslandManager,
        joints: &mut ImpulseJointSet,
        multibody: &mut MultibodyJointSet,
    ) -> anyhow::Result<AuthoredResidencyDelta> {
        residency.reconcile(layout, readers, bodies, colliders, islands, joints,
            multibody, [0.0; 3], InteractionGroups::all())
    }

    fn interest(min: [f32; 3], max: [f32; 3]) -> AuthoredInterestBounds {
        AuthoredInterestBounds::new(min, max).unwrap()
    }

    #[test]
    fn regional_authored_interest_uses_native_bounds_and_preserves_vertical_levels() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let handles = layout.spawn(&mut bodies, &mut colliders, [0.0; 3],
            InteractionGroups::all());
        let index = AuthoredCollisionIndex::capture(layout, &handles, &bodies,
            &colliders).unwrap();

        assert_eq!((handles.len(), bodies.len(), colliders.len()), (6, 6, 6),
            "fixture records actual native working-set counts");
        let readers = index.readers(vec![
            ("west-player".into(), interest([-12.0, 0.0, -2.0], [-6.0, 8.0, 2.0])),
            ("east-player".into(), interest([6.0, 3.0, -2.0], [12.0, 10.0, 2.0])),
            ("approaching-truck".into(), interest([-20.0, 13.0, -10.0],
                [20.0, 15.0, 10.0])),
        ]).unwrap();
        assert_eq!(readers, vec![
            ("west-player".into(), vec![0, 1]),
            ("east-player".into(), vec![3, 4]),
            ("approaching-truck".into(), vec![6]),
        ]);

        let stacked_low = index.readers(vec![("low-road".into(),
            interest([-10.0, 0.0, -2.0], [-6.0, 8.0, 2.0]))]).unwrap();
        let stacked_high = index.readers(vec![("upper-deck".into(),
            interest([-10.0, 13.0, -2.0], [-6.0, 15.0, 2.0]))]).unwrap();
        assert!(!stacked_low[0].1.contains(&6),
            "XZ overlap cannot pull an upper deck into a lower-road reader");
        assert_eq!(stacked_high[0].1, vec![6],
            "upper-deck support comes from measured 3D collision bounds");
    }

    #[test]
    fn regional_authored_interest_sweeps_authoritative_entity_bounds_without_camera_distance() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let handles = layout.spawn(&mut bodies, &mut colliders, [0.0; 3],
            InteractionGroups::all());
        let index = AuthoredCollisionIndex::capture(layout, &handles, &bodies,
            &colliders).unwrap();

        let west_occupied = interest([-14.0, 0.0, -3.0], [-10.0, 7.0, 3.0]);
        let east_projected = interest([8.0, 2.0, -3.0], [14.0, 10.0, 3.0]);
        let road_sweep = AuthoredInterestBounds::swept(west_occupied,
            east_projected, [1.5, 0.5, 1.0]).unwrap();
        assert_eq!(road_sweep, interest([-15.5, -0.5, -4.0], [15.5, 10.5, 4.0]));

        let upper_occupied = interest([-10.0, 13.25, -2.0], [-6.0, 14.75, 2.0]);
        let upper_projected = interest([-6.0, 13.25, -2.0], [-2.0, 14.75, 2.0]);
        let upper_sweep = AuthoredInterestBounds::swept(upper_occupied,
            upper_projected, [0.5, 0.1, 0.5]).unwrap();
        let readers = index.readers(vec![
            ("approaching-road-vehicle".into(), road_sweep),
            ("occupied-upper-entity".into(), upper_sweep),
        ]).unwrap();
        assert_eq!(readers, vec![
            ("approaching-road-vehicle".into(), vec![0, 1, 3, 4]),
            ("occupied-upper-entity".into(), vec![6]),
        ], "each authoritative entity keeps its own vertical collision support");
    }

    #[test]
    fn regional_authored_interest_rejects_invalid_swept_inputs() {
        let valid = interest([0.0; 3], [1.0; 3]);
        for (occupied, projected, padding, message) in [
            (AuthoredInterestBounds { min: [f32::NAN, 0.0, 0.0], max: [1.0; 3] },
                valid, [0.0; 3], "must be finite"),
            (valid, AuthoredInterestBounds { min: [2.0; 3], max: [1.0; 3] },
                [0.0; 3], "inverted"),
            (valid, valid, [-0.1, 0.0, 0.0], "finite and nonnegative"),
            (valid, valid, [0.0, f32::INFINITY, 0.0], "finite and nonnegative"),
        ] {
            let error = AuthoredInterestBounds::swept(occupied, projected, padding)
                .unwrap_err().to_string();
            assert!(error.contains(message), "unexpected error: {error}");
        }
    }

    #[test]
    fn regional_authored_interest_rejects_invalid_union_before_residency_changes() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        update_fixture_residency(&mut residency, layout,
            vec![("bridge-driver".into(), vec![6])], &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        let bridge = residency.handle(6).unwrap();
        let before = fixture_support(&bodies, &colliders, -8.0, -8.0);

        let mut full_bodies = RigidBodySet::new();
        let mut full_colliders = ColliderSet::new();
        let full_handles = layout.spawn(&mut full_bodies, &mut full_colliders,
            [0.0; 3], InteractionGroups::all());
        let index = AuthoredCollisionIndex::capture(layout, &full_handles,
            &full_bodies, &full_colliders).unwrap();
        for (interests, message) in [
            (vec![("".into(), interest([0.0; 3], [1.0; 3]))], "reader ID is empty"),
            (vec![("same".into(), interest([0.0; 3], [1.0; 3])),
                  ("same".into(), interest([2.0; 3], [3.0; 3]))], "Duplicate"),
            (vec![("nan".into(), AuthoredInterestBounds {
                min: [f32::NAN, 0.0, 0.0], max: [1.0; 3],
            })], "must be finite"),
            (vec![("inverted".into(), AuthoredInterestBounds {
                min: [2.0; 3], max: [1.0; 3],
            })], "inverted"),
        ] {
            let error = index.readers(interests).unwrap_err().to_string();
            assert!(error.contains(message), "unexpected error: {error}");
            assert_eq!((bodies.len(), colliders.len()), (1, 1));
            assert_eq!(residency.handle(6), Some(bridge));
            assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), before);
        }
    }

    #[test]
    fn regional_selected_spawn_south_bay_release_resolves_stable_ids_and_holds_shared_ramp_support() {
        use sha2::{Digest, Sha256};

        const COLLISION: &[u8] = include_bytes!(
            "../assets/blocks/binational_practice_colliders.json");
        const NAVIGATION: &[u8] = include_bytes!(
            "../assets/navigation/binational_practice.json");
        assert_eq!(format!("{:x}", Sha256::digest(COLLISION)),
            "afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9");
        assert_eq!(format!("{:x}", Sha256::digest(NAVIGATION)),
            "361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f");

        let file: BlockColliderFile = serde_json::from_slice(COLLISION).unwrap();
        let layout = file.authored_layout.as_ref().unwrap();
        let release_ids = [
            "bi-i5-0-1",
            "bi-i5-1-0",
            "bi-sr905-west-0",
            "bi-sr905-0",
            "bi-i5-905-ramp-0",
        ];
        let release_indices: Vec<_> = release_ids.iter().map(|id|
            layout.objects.iter().position(|object| object.id == *id).unwrap()).collect();
        assert_eq!(release_indices, vec![192, 193, 208, 209, 214],
            "named south-bay-i5-sr905-control-v1 sources stay revision-bound");

        let mut indexed_bodies = RigidBodySet::new();
        let mut indexed_colliders = ColliderSet::new();
        let indexed_handles = layout.spawn_selected(&release_indices,
            &mut indexed_bodies, &mut indexed_colliders, [0.0; 3],
            InteractionGroups::all()).unwrap();
        let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &indexed_bodies, &indexed_colliders).unwrap();
        assert_eq!(index.select_object_ids(layout, release_ids).unwrap(), release_indices);
        for (ids, message) in [
            (vec!["bi-i5-905-ramp-0", "bi-i5-905-ramp-0"], "Duplicate"),
            (vec!["missing-road-release-object"], "Unknown"),
            (vec!["bi-i5-0-0"], "no indexed native collision body"),
        ] {
            let error = index.select_object_ids(layout, ids).unwrap_err().to_string();
            assert!(error.contains(message), "unexpected error: {error}");
            assert_eq!((indexed_bodies.len(), indexed_colliders.len()), (5, 5),
                "stable-ID rejection cannot mutate the measured native set");
        }

        let select = |ids: &[&str]| index.select_object_ids(layout, ids.iter().copied()).unwrap();
        let ramp_index = select(&["bi-i5-905-ramp-0"])[0];
        let sr905_west_index = select(&["bi-sr905-west-0"])[0];
        let sr905_index = select(&["bi-sr905-0"])[0];
        let i5_return_index = select(&["bi-i5-1-0"])[0];
        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();

        let joined = update_fixture_residency(&mut residency, layout, vec![
            ("i5-driver".into(), select(&["bi-i5-0-1", "bi-i5-905-ramp-0"])),
            ("sr905-driver".into(), select(&["bi-i5-905-ramp-0", "bi-sr905-west-0"])),
        ], &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((joined.added, joined.removed, joined.final_bodies,
            joined.final_colliders), (vec![192, 208, 214], vec![], 3, 3));
        let ramp = residency.handle(ramp_index).unwrap();
        assert_eq!(residency.references(ramp_index), 2,
            "the directed connector is one native body shared by both readers");
        assert_eq!(bodies[ramp].user_data, (ramp_index + 1) as u128,
            "the shared connector retains exact authored collider identity");

        let separated = update_fixture_residency(&mut residency, layout, vec![
            ("sr905-driver".into(), select(&["bi-i5-905-ramp-0", "bi-sr905-west-0"])),
        ], &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((separated.added, separated.removed, separated.retained),
            (vec![], vec![192], vec![208, 214]));
        assert_eq!(residency.handle(ramp_index), Some(ramp));
        assert_eq!(residency.references(ramp_index), 1,
            "disconnecting one player cannot evict another player's ramp support");

        let pending = residency.prepare(layout, vec![
            ("sr905-driver".into(), select(&["bi-sr905-west-0", "bi-sr905-0"])),
        ], &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody, [0.0; 3], InteractionGroups::all()).unwrap();
        assert_eq!((pending.added.as_slice(), pending.removed.as_slice(),
            pending.retained.as_slice(), pending.peak_bodies, pending.peak_colliders),
            ([sr905_index].as_slice(), [ramp_index].as_slice(),
                [sr905_west_index].as_slice(), 3, 3));
        assert_eq!(residency.handle(ramp_index), Some(ramp),
            "old connector support remains admitted while SR-905 is prewarmed");
        let advanced = residency.commit(pending, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((advanced.final_bodies, advanced.final_colliders), (2, 2));
        assert_eq!(residency.handle(ramp_index), None);

        let returned = update_fixture_residency(&mut residency, layout, vec![
            ("i5-driver-return".into(), select(&["bi-i5-905-ramp-0", "bi-i5-1-0"])),
        ], &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((returned.added, returned.removed, returned.peak_bodies,
            returned.final_bodies),
            (vec![i5_return_index, ramp_index], vec![sr905_west_index, sr905_index], 4, 2));
        assert_eq!(bodies[residency.handle(ramp_index).unwrap()].user_data,
            (ramp_index + 1) as u128,
            "return recreates the same stable connector attribution");
    }

    #[test]
    fn regional_south_bay_release_source_bound_sweep_prewarms_exact_native_support() {
        use sha2::{Digest, Sha256};

        const COLLISION: &[u8] = include_bytes!(
            "../assets/blocks/binational_practice_colliders.json");
        const NAVIGATION: &[u8] = include_bytes!(
            "../assets/navigation/binational_practice.json");
        assert_eq!(format!("{:x}", Sha256::digest(COLLISION)),
            "afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9");
        assert_eq!(format!("{:x}", Sha256::digest(NAVIGATION)),
            "361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f");

        let file: BlockColliderFile = serde_json::from_slice(COLLISION).unwrap();
        let layout = file.authored_layout.as_ref().unwrap();
        let release_ids = [
            "bi-i5-0-1",
            "bi-i5-1-0",
            "bi-sr905-west-0",
            "bi-sr905-0",
            "bi-i5-905-ramp-0",
        ];
        let release_indices = [192, 193, 208, 209, 214];
        assert_eq!(release_ids.map(|id| layout.objects.iter()
            .position(|object| object.id == id).unwrap()), release_indices,
            "south-bay-i5-sr905-control-v1 keeps its stable collider identity");

        let mut indexed_bodies = RigidBodySet::new();
        let mut indexed_colliders = ColliderSet::new();
        let indexed_handles = layout.spawn_selected(&release_indices,
            &mut indexed_bodies, &mut indexed_colliders, [0.0; 3],
            InteractionGroups::all()).unwrap();
        let collision_index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &indexed_bodies, &indexed_colliders).unwrap();
        assert_eq!(collision_index.select_object_ids(layout, release_ids).unwrap(), release_indices);

        let union = |indices: &[usize]| {
            let mut bounds = indices.iter().map(|index| collision_index.bounds[index]);
            let first = bounds.next().expect("road release bounds");
            bounds.fold(first, |union, bounds| AuthoredInterestBounds {
                min: std::array::from_fn(|axis| union.min[axis].min(bounds.min[axis])),
                max: std::array::from_fn(|axis| union.max[axis].max(bounds.max[axis])),
            })
        };
        let sweep = AuthoredActorSweep {
            occupied: union(&[192, 193, 214]),
            projected: union(&[208, 209, 214]),
            padding: [0.5, 0.25, 0.5],
        };
        let swept = AuthoredInterestBounds::swept(sweep.occupied,
            sweep.projected, sweep.padding).unwrap();
        let readers = collision_index.readers(vec![(
            "south-bay-i5-sr905-control-v1-source-sweep".into(), swept,
        )]).unwrap();
        assert_eq!(readers, vec![(
            "south-bay-i5-sr905-control-v1-source-sweep".into(),
            release_indices.to_vec(),
        )], "the synthetic source-bound sweep selects all five release colliders");

        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        let pending = residency.prepare(layout, readers, &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody,
            [0.0; 3], InteractionGroups::all()).unwrap();
        assert_eq!((pending.added.as_slice(), pending.removed.as_slice(),
            pending.peak_bodies, pending.peak_colliders),
            (release_indices.as_slice(), &[] as &[usize], 5, 5));
        assert!(release_indices.iter().all(|index| residency.handle(*index).is_none()),
            "prewarm cannot admit the new road union before its receipt commits");
        let mut prewarmed_indices: Vec<_> = bodies.iter().map(|(_, body)|
            body.user_data as usize - 1).collect();
        prewarmed_indices.sort_unstable();
        assert_eq!(prewarmed_indices, release_indices,
            "prewarmed native bodies keep exact installed source attribution");
        assert_eq!((indexed_bodies.len(), indexed_colliders.len()), (5, 5),
            "the isolated residency preparation cannot mutate indexed source collision");

        let committed = residency.commit(pending, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((committed.added, committed.removed, committed.retained,
            committed.final_bodies, committed.final_colliders),
            (release_indices.to_vec(), vec![], vec![], 5, 5));
        for object_index in release_indices {
            let handle = residency.handle(object_index).unwrap();
            assert_eq!(bodies[handle].user_data, (object_index + 1) as u128);
            assert_eq!(residency.references(object_index), 1);
        }
        let direct_contacts: HashMap<_, _> = release_indices.into_iter().map(|object_index|
            (object_index, authored_terrain_direct_contact(layout, object_index,
                &bodies, &colliders))).collect();
        let topmost_contacts: HashMap<_, _> = [192, 193, 208, 209].into_iter()
            .map(|object_index| (object_index, authored_terrain_support_sample(layout,
                object_index, &bodies, &colliders))).collect();
        let ([ramp_x, ramp_z], ramp_height) = direct_contacts[&214];
        let (cover_height, cover_source) = fixture_support(&bodies, &colliders,
            ramp_x, ramp_z);
        assert!([209, 210].contains(&(cover_source as usize)),
            "the joined receivers, not an unrelated object, cover the ramp contact");
        assert!(cover_height >= ramp_height,
            "the topmost receiver contact cannot be below the retained ramp collider");

        let first_handles = residency.handles.clone();
        let west_reader = ("south-bay-west-driver".into(), vec![192, 193, 214]);
        let east_reader = ("south-bay-east-driver".into(), vec![208, 209, 214]);
        let joined = residency.prepare(layout,
            vec![west_reader.clone(), east_reader.clone()], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody,
            [0.0; 3], InteractionGroups::all()).unwrap();
        assert_eq!((joined.added.as_slice(), joined.removed.as_slice(),
            joined.retained.as_slice(), joined.peak_bodies, joined.peak_colliders),
            (&[] as &[usize], &[] as &[usize], release_indices.as_slice(), 5, 5));
        let joined = residency.commit(joined, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((joined.final_bodies, joined.final_colliders), (5, 5));
        assert_eq!(residency.handles, first_handles,
            "adding a second road reader reuses every admitted collision body");
        assert_eq!(residency.references(214), 2,
            "both directional readers share the ramp collision body");
        for object_index in [192, 193, 208, 209] {
            assert_eq!(residency.references(object_index), 1);
        }

        let late = residency.prepare(layout, vec![east_reader.clone()],
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody, [0.0; 3], InteractionGroups::all()).unwrap();
        assert_eq!((late.added.as_slice(), late.removed.as_slice(),
            late.retained.as_slice(), bodies.len(), colliders.len()),
            (&[] as &[usize], [192, 193].as_slice(), [208, 209, 214].as_slice(), 5, 5));
        late.abort(&mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody);
        assert_eq!(residency.handles, first_handles);
        assert_eq!((bodies.len(), colliders.len(), residency.references(214)), (5, 5, 2),
            "aborting a late reader update leaves the admitted road support unchanged");

        let separated = residency.prepare(layout, vec![east_reader.clone()],
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody, [0.0; 3], InteractionGroups::all()).unwrap();
        let separated = residency.commit(separated, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((separated.added, separated.removed, separated.retained,
            separated.final_bodies, separated.final_colliders),
            (vec![], vec![192, 193], vec![208, 209, 214], 3, 3));
        assert_eq!(residency.handle(214), first_handles.get(&214).copied(),
            "the remaining directional reader retains the shared ramp body");
        assert_eq!(residency.references(214), 1);
        for object_index in [208, 209] {
            let ([x, z], expected_height) = topmost_contacts[&object_index];
            let (height, source) = fixture_support(&bodies, &colliders, x, z);
            assert!((height - expected_height).abs() < 0.001);
            assert_eq!(source, (object_index + 1) as u128,
                "east reader keeps the same installed terrain contact attribution");
        }
        let ([x, z], expected_height) = direct_contacts[&214];
        let direct = authored_terrain_direct_contact(layout, 214, &bodies, &colliders);
        assert_eq!(direct.0, [x, z]);
        assert!((direct.1 - expected_height).abs() < 0.001,
            "shared ramp collider remains directly queryable beneath the receiver");

        let disconnected = residency.prepare(layout, Vec::<(String, Vec<usize>)>::new(),
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody, [0.0; 3], InteractionGroups::all()).unwrap();
        let disconnected = residency.commit(disconnected, &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((disconnected.removed, disconnected.final_bodies,
            disconnected.final_colliders), (vec![208, 209, 214], 0, 0));
        assert_eq!(residency.references(214), 0,
            "the final reader releases the shared ramp support");

        let returned = residency.prepare(layout, vec![west_reader], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody,
            [0.0; 3], InteractionGroups::all()).unwrap();
        let returned = residency.commit(returned, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((returned.added, returned.final_bodies, returned.final_colliders),
            (vec![192, 193, 214], 3, 3));
        for object_index in [192, 193, 214] {
            let handle = residency.handle(object_index).unwrap();
            assert_eq!(bodies[handle].user_data, (object_index + 1) as u128,
                "return recreates the same installed source attribution");
            let ([x, z], expected_height) = direct_contacts[&object_index];
            let direct = authored_terrain_direct_contact(layout, object_index,
                &bodies, &colliders);
            assert_eq!(direct.0, [x, z]);
            assert!((direct.1 - expected_height).abs() < 0.001,
                "return recreates the same installed terrain contact height");
        }
        let ([x, z], expected_height) = authored_terrain_support_sample(layout, 214,
            &bodies, &colliders);
        assert_eq!(fixture_support(&bodies, &colliders, x, z),
            (expected_height, 215),
            "after the receiver readers leave, the returned ramp is topmost again");
    }

    #[test]
    fn regional_sector_readers_retain_owned_and_borrowed_collision_across_rejoin() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let manifest = file.regional_manifest.as_ref().unwrap();
        let mut indexed_bodies = RigidBodySet::new();
        let mut indexed_colliders = ColliderSet::new();
        let indexed_handles = layout.spawn(&mut indexed_bodies,
            &mut indexed_colliders, [0.0; 3], InteractionGroups::all());
        let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &indexed_bodies, &indexed_colliders).unwrap();

        let both = index.sector_readers(manifest, vec![
            ("west-player".into(), vec!["u4-west".into()]),
            ("east-player".into(), vec!["u4-east".into()]),
        ]).unwrap();
        assert_eq!(both, vec![
            ("west-player".into(), vec![0, 1, 6, 7]),
            ("east-player".into(), vec![3, 4, 6]),
        ], "sector ownership includes solid objects, skips water visuals and borrows the shared deck");

        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        let joined = update_fixture_residency(&mut residency, layout, both,
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((joined.final_bodies, joined.final_colliders), (6, 6));
        let bridge = residency.handle(6).unwrap();
        assert_eq!(residency.references(6), 2);

        let east_only = index.sector_readers(manifest, vec![
            ("east-player".into(), vec!["u4-east".into()]),
        ]).unwrap();
        let separated = update_fixture_residency(&mut residency, layout, east_only,
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((separated.added, separated.removed, separated.retained),
            (vec![], vec![0, 1, 7], vec![3, 4, 6]));
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(residency.references(6), 1,
            "the east dependency keeps the west-owned deck resident");

        let rejoined = index.sector_readers(manifest, vec![
            ("east-player".into(), vec!["u4-east".into()]),
            ("west-player-return".into(), vec!["u4-west".into()]),
        ]).unwrap();
        let returned = update_fixture_residency(&mut residency, layout, rejoined,
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((returned.added, returned.removed, returned.peak_bodies,
            returned.final_bodies), (vec![0, 1, 7], vec![], 6, 6));
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(residency.references(6), 2,
            "rejoin adds a reader reference without duplicating the shared body");

        for (readers, message) in [
            (vec![("player".into(), vec!["missing-sector".into()])], "Unknown"),
            (vec![("player".into(), vec!["u4-west".into(), "u4-west".into()])],
                "Duplicate authored sector"),
            (vec![("same".into(), vec!["u4-west".into()]),
                  ("same".into(), vec!["u4-east".into()])],
                "Duplicate authored sector reader"),
        ] {
            let error = index.sector_readers(manifest, readers).unwrap_err().to_string();
            assert!(error.contains(message), "unexpected error: {error}");
            assert_eq!((bodies.len(), colliders.len()), (6, 6));
            assert_eq!(residency.handle(6), Some(bridge));
            assert_eq!(residency.references(6), 2);
        }

        let mut partial_bodies = RigidBodySet::new();
        let mut partial_colliders = ColliderSet::new();
        let partial_handles = layout.spawn_selected(&[1, 6], &mut partial_bodies,
            &mut partial_colliders, [0.0; 3], InteractionGroups::all()).unwrap();
        let partial = AuthoredCollisionIndex::capture(layout, &partial_handles,
            &partial_bodies, &partial_colliders).unwrap();
        let error = partial.sector_readers(manifest, vec![
            ("west-player".into(), vec!["u4-west".into()]),
        ]).unwrap_err().to_string();
        assert!(error.contains("solid object u4-land-west has no indexed native collision body"),
            "partial indices cannot claim complete sector support: {error}");
        assert_eq!((partial_bodies.len(), partial_colliders.len()), (2, 2));
    }

    #[test]
    fn regional_authored_lifecycle_unions_sector_and_actor_support_across_rejoin() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let manifest = file.regional_manifest.as_ref().unwrap();
        let mut indexed_bodies = RigidBodySet::new();
        let mut indexed_colliders = ColliderSet::new();
        let indexed_handles = layout.spawn(&mut indexed_bodies,
            &mut indexed_colliders, [0.0; 3], InteractionGroups::all());
        let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &indexed_bodies, &indexed_colliders).unwrap();

        let actor_sweep = AuthoredActorSweep {
            occupied: interest([-14.0, 0.0, -3.0], [-10.0, 7.0, 3.0]),
            projected: interest([8.0, 2.0, -3.0], [14.0, 10.0, 3.0]),
            padding: [1.5, 0.5, 1.0],
        };
        let west = || AuthoredLifecycleReader {
            id: "west-player".into(),
            sector_ids: vec!["u4-west".into()],
            actor_sweep: Some(actor_sweep),
        };
        let east = || AuthoredLifecycleReader {
            id: "east-player".into(),
            sector_ids: vec!["u4-east".into()],
            actor_sweep: None,
        };
        assert_eq!(index.lifecycle_readers(manifest, vec![west(), east()]).unwrap(),
            vec![
                ("west-player".into(), vec![0, 1, 3, 4, 6, 7]),
                ("east-player".into(), vec![3, 4, 6]),
            ], "one stable reader unions manifest dependencies with its authoritative sweep");

        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        let joined = residency.prepare_lifecycle(&index, manifest, layout,
            vec![west(), east()], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .and_then(|prepared| residency.commit(prepared, &mut bodies,
                &mut colliders, &mut islands, &mut joints, &mut multibody))
            .unwrap();
        assert_eq!((joined.added, joined.removed, joined.final_bodies,
            joined.final_colliders), (vec![0, 1, 3, 4, 6, 7], vec![], 6, 6));
        let bridge = residency.handle(6).unwrap();
        assert_eq!(residency.references(6), 2);

        let separated = residency.prepare_lifecycle(&index, manifest, layout,
            vec![east()], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .and_then(|prepared| residency.commit(prepared, &mut bodies,
                &mut colliders, &mut islands, &mut joints, &mut multibody))
            .unwrap();
        assert_eq!((separated.added, separated.removed, separated.retained,
            separated.final_bodies, separated.final_colliders),
            (vec![], vec![0, 1, 7], vec![3, 4, 6], 3, 3));
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(residency.references(6), 1,
            "the remaining sector reader retains the shared bridge body");

        let returned = residency.prepare_lifecycle(&index, manifest, layout,
            vec![east(), west()], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .and_then(|prepared| residency.commit(prepared, &mut bodies,
                &mut colliders, &mut islands, &mut joints, &mut multibody))
            .unwrap();
        assert_eq!((returned.added, returned.removed, returned.peak_bodies,
            returned.peak_colliders, returned.final_bodies, returned.final_colliders),
            (vec![0, 1, 7], vec![], 6, 6, 6, 6));
        assert_eq!(residency.handle(6), Some(bridge),
            "rejoin reuses the existing shared bridge body");
        assert_eq!(residency.references(6), 2);

        let before_handles = residency.handles.clone();
        let before_counts = (bodies.len(), colliders.len());
        let invalid = AuthoredLifecycleReader {
            id: "invalid-player".into(),
            sector_ids: vec!["u4-west".into()],
            actor_sweep: Some(AuthoredActorSweep {
                occupied: AuthoredInterestBounds {
                    min: [f32::NAN, 0.0, 0.0], max: [1.0; 3],
                },
                projected: interest([0.0; 3], [1.0; 3]),
                padding: [0.0; 3],
            }),
        };
        let error = match residency.prepare_lifecycle(&index, manifest, layout,
            vec![invalid], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all()) {
            Ok(_) => panic!("invalid lifecycle input was accepted"),
            Err(error) => error.to_string(),
        };
        assert!(error.contains("must be finite"), "unexpected error: {error}");
        assert_eq!(residency.handles, before_handles);
        assert_eq!((bodies.len(), colliders.len()), before_counts,
            "invalid lifecycle input is rejected before native allocation");

        let mut pipeline = PhysicsPipeline::new();
        let mut broad_phase = DefaultBroadPhase::new();
        let mut narrow_phase = NarrowPhase::new();
        let mut ccd = CCDSolver::new();
        let mut query_pipeline = QueryPipeline::new();
        let gravity = vector![0.0, -9.81, 0.0];
        let tick_started = Instant::now();
        for _ in 0..32 {
            pipeline.step(&gravity, &IntegrationParameters::default(),
                &mut islands, &mut broad_phase, &mut narrow_phase, &mut bodies,
                &mut colliders, &mut joints, &mut multibody, &mut ccd,
                Some(&mut query_pipeline), &mut (), &());
        }
        let tick_elapsed = tick_started.elapsed();
        assert!(joined.prepare_elapsed < Duration::from_secs(5)
            && joined.commit_elapsed < Duration::from_secs(5)
            && separated.prepare_elapsed < Duration::from_secs(5)
            && separated.commit_elapsed < Duration::from_secs(5)
            && returned.prepare_elapsed < Duration::from_secs(5)
            && returned.commit_elapsed < Duration::from_secs(5)
            && tick_elapsed < Duration::from_secs(5),
            "bounded fixture lifecycle or native ticks exceeded the safety ceiling");
        assert_eq!((bodies.len(), colliders.len()), (6, 6));
        eprintln!("IW1_NATIVE_LIFECYCLE bodies=6 colliders=6 joined_prepare_ns={} joined_commit_ns={} separated_prepare_ns={} separated_commit_ns={} returned_prepare_ns={} returned_commit_ns={} ticks=32 tick_total_ns={} tick_mean_ns={}",
            joined.prepare_elapsed.as_nanos(), joined.commit_elapsed.as_nanos(),
            separated.prepare_elapsed.as_nanos(), separated.commit_elapsed.as_nanos(),
            returned.prepare_elapsed.as_nanos(), returned.commit_elapsed.as_nanos(),
            tick_elapsed.as_nanos(), tick_elapsed.as_nanos() / 32);
    }

    #[test]
    fn regional_authored_lifecycle_rejects_late_transition_after_retry() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let manifest = file.regional_manifest.as_ref().unwrap();
        let mut indexed_bodies = RigidBodySet::new();
        let mut indexed_colliders = ColliderSet::new();
        let indexed_handles = layout.spawn(&mut indexed_bodies,
            &mut indexed_colliders, [0.0; 3], InteractionGroups::all());
        let index = AuthoredCollisionIndex::capture(layout, &indexed_handles,
            &indexed_bodies, &indexed_colliders).unwrap();
        let reader = |sector: &str| AuthoredLifecycleReader {
            id: "same-player".into(),
            sector_ids: vec![sector.into()],
            actor_sweep: None,
        };

        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        let admitted = residency.prepare_lifecycle(&index, manifest, layout,
            vec![reader("u4-west")], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .and_then(|prepared| residency.commit(prepared, &mut bodies,
                &mut colliders, &mut islands, &mut joints, &mut multibody))
            .unwrap();
        assert_eq!((admitted.added, admitted.final_bodies,
            admitted.final_colliders), (vec![0, 1, 6, 7], 4, 4));
        let bridge = residency.handle(6).unwrap();
        let west = residency.handle(1).unwrap();
        let west_support = fixture_support(&bodies, &colliders, -48.0, 0.0);
        let bridge_support = fixture_support(&bodies, &colliders, -8.0, -8.0);

        let failed = residency.prepare_lifecycle(&index, manifest, layout,
            vec![reader("u4-east")], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .unwrap();
        assert_eq!((failed.added.as_slice(), failed.removed.as_slice(),
            failed.retained.as_slice()),
            ([3, 4].as_slice(), [0, 1, 7].as_slice(), [6].as_slice()));
        assert_eq!((bodies.len(), colliders.len()), (6, 6),
            "a failed payload may leave its collision prewarmed until abort");
        assert_eq!(residency.handle(1), Some(west));
        assert_eq!(residency.handle(6), Some(bridge));
        failed.abort(&mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody);
        assert_eq!((bodies.len(), colliders.len()), (4, 4));
        assert_eq!(fixture_support(&bodies, &colliders, -48.0, 0.0), west_support);
        assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), bridge_support,
            "payload failure keeps the same admitted actor support");

        let late = residency.prepare_lifecycle(&index, manifest, layout,
            vec![reader("u4-east")], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .unwrap();
        let retry = residency.prepare_lifecycle(&index, manifest, layout,
            vec![reader("u4-east")], &mut bodies, &mut colliders, &mut islands,
            &mut joints, &mut multibody, [0.0; 3], InteractionGroups::all())
            .unwrap();
        assert_eq!((bodies.len(), colliders.len()), (8, 8),
            "late and retried preparations remain distinct until one commits");
        let committed = residency.commit(retry, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((committed.added, committed.removed, committed.retained,
            committed.final_bodies, committed.final_colliders),
            (vec![3, 4], vec![0, 1, 7], vec![6], 5, 5));
        let east = residency.handle(4).unwrap();
        assert_eq!(residency.handle(6), Some(bridge));

        let error = residency.commit(late, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap_err().to_string();
        assert!(error.contains("stale or damaged"), "unexpected error: {error}");
        assert_eq!((bodies.len(), colliders.len()), (3, 3));
        assert_eq!(residency.handle(4), Some(east),
            "a late completion cannot replace the retried native body");
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(residency.references(6), 1);
        assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), bridge_support,
            "the shared bridge survives failure, retry and late completion");
    }

    #[test]
    fn regional_authored_residency_retains_shared_bridge_until_the_final_reader_leaves() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();

        let west = update_fixture_residency(&mut residency, layout,
            vec![("west".into(), vec![1, 6])], &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((west.added, west.removed, west.peak_bodies, west.final_bodies,
            west.peak_colliders, west.final_colliders),
            (vec![1, 6], vec![], 2, 2, 2, 2));
        let bridge = residency.handle(6).unwrap();
        assert_eq!(residency.references(6), 1);
        assert_eq!(bodies[bridge].user_data, 7);

        let joined = update_fixture_residency(&mut residency, layout,
            vec![("west".into(), vec![1, 6]), ("east".into(), vec![4, 6])],
            &mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody).unwrap();
        assert_eq!((joined.added, joined.removed, joined.retained,
            joined.peak_bodies, joined.final_bodies),
            (vec![4], vec![], vec![1, 6], 3, 3));
        assert_eq!(residency.references(6), 2);
        assert_eq!(residency.handle(6), Some(bridge));

        let separated = update_fixture_residency(&mut residency, layout,
            vec![("east".into(), vec![4, 6])], &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((separated.added, separated.removed, separated.retained,
            separated.peak_bodies, separated.final_bodies),
            (vec![], vec![1], vec![4, 6], 3, 2));
        assert_eq!(residency.references(6), 1);
        assert_eq!(residency.handle(6), Some(bridge));

        let reconnect = update_fixture_residency(&mut residency, layout,
            vec![("east-reconnected".into(), vec![4, 6])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((reconnect.added, reconnect.removed, reconnect.retained),
            (vec![], vec![], vec![4, 6]));
        assert_eq!(residency.handle(6), Some(bridge));

        let departed = update_fixture_residency(&mut residency, layout,
            vec![("east-reconnected".into(), vec![4])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((departed.added, departed.removed, departed.final_bodies),
            (vec![], vec![6], 1));
        assert_eq!(residency.handle(6), None);

        let returned = update_fixture_residency(&mut residency, layout,
            vec![("west-return".into(), vec![1, 6])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((returned.added, returned.removed, returned.peak_bodies,
            returned.final_bodies), (vec![1, 6], vec![4], 3, 2));
        assert_eq!(residency.references(6), 1);
        let support = fixture_support(&bodies, &colliders, -8.0, -8.0);
        assert!((support.0 - 14.0).abs() < 0.0001);
        assert_eq!(support.1, 7, "returned bridge keeps original source identity");
    }

    #[test]
    fn regional_authored_residency_holds_old_support_during_delayed_prepare_and_abort() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        update_fixture_residency(&mut residency, layout,
            vec![("west-driver".into(), vec![1, 6])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody).unwrap();
        let west = residency.handle(1).unwrap();
        let bridge = residency.handle(6).unwrap();
        let west_support = fixture_support(&bodies, &colliders, -48.0, 0.0);
        let bridge_support = fixture_support(&bodies, &colliders, -8.0, -8.0);

        let pending = residency.prepare(layout,
            vec![("east-driver".into(), vec![4, 6])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody,
            [0.0; 3], InteractionGroups::all()).unwrap();
        assert_eq!((pending.added.as_slice(), pending.removed.as_slice(),
            pending.retained.as_slice(),
            pending.peak_bodies, pending.peak_colliders),
            ([4].as_slice(), [1].as_slice(), [6].as_slice(), 3, 3));
        assert_eq!((bodies.len(), colliders.len()), (3, 3),
            "new support is prewarmed beside the admitted working set");
        assert!(bodies.iter().any(|(_, body)| body.user_data == 5),
            "east road keeps original source identity while pending");
        assert_eq!(residency.handle(1), Some(west));
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(residency.handle(4), None,
            "pending collision is not admitted ownership");
        assert_eq!(residency.references(6), 1,
            "reader ownership changes only at commit");
        assert_eq!(fixture_support(&bodies, &colliders, -48.0, 0.0), west_support);
        assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), bridge_support);

        pending.abort(&mut bodies, &mut colliders, &mut islands, &mut joints,
            &mut multibody);
        assert_eq!((bodies.len(), colliders.len()), (2, 2));
        assert_eq!(residency.handle(1), Some(west));
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(fixture_support(&bodies, &colliders, -48.0, 0.0), west_support);
        assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), bridge_support,
            "abandoning a late load leaves the same bridge support admitted");

        let damaged = residency.prepare(layout,
            vec![("east-driver".into(), vec![4, 6])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody,
            [0.0; 3], InteractionGroups::all()).unwrap();
        let damaged_east = damaged.prepared_handles[&4];
        bodies.remove(damaged_east, &mut islands, &mut colliders, &mut joints,
            &mut multibody, true);
        let error = residency.commit(damaged, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap_err();
        assert!(error.to_string().contains("stale or damaged"));
        assert_eq!((bodies.len(), colliders.len()), (2, 2));
        assert_eq!(residency.handle(1), Some(west));
        assert_eq!(residency.handle(6), Some(bridge));
        assert_eq!(fixture_support(&bodies, &colliders, -48.0, 0.0), west_support);
        assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), bridge_support,
            "failed prewarm validation keeps the previously admitted support");

        let pending = residency.prepare(layout,
            vec![("east-driver".into(), vec![4, 6])], &mut bodies,
            &mut colliders, &mut islands, &mut joints, &mut multibody,
            [0.0; 3], InteractionGroups::all()).unwrap();
        let committed = residency.commit(pending, &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        assert_eq!((committed.added, committed.removed, committed.retained,
            committed.peak_bodies, committed.final_bodies,
            committed.peak_colliders, committed.final_colliders),
            (vec![4], vec![1], vec![6], 3, 2, 3, 2));
        assert_eq!(residency.handle(1), None);
        assert!(residency.handle(4).is_some());
        assert_eq!(residency.handle(6), Some(bridge),
            "shared bridge body survives the west-to-east handoff");
        assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), bridge_support);
    }

    #[test]
    fn regional_authored_residency_failed_updates_hold_existing_support() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.as_ref().unwrap();
        let (mut bodies, mut colliders, mut islands, mut joints, mut multibody) =
            regional_residency_sets();
        let mut residency = AuthoredObjectResidency::default();
        update_fixture_residency(&mut residency, layout,
            vec![("west".into(), vec![1, 6])], &mut bodies, &mut colliders,
            &mut islands, &mut joints, &mut multibody).unwrap();
        let bridge = residency.handle(6).unwrap();
        let before = fixture_support(&bodies, &colliders, -8.0, -8.0);

        for (readers, message) in [
            (vec![("west".into(), vec![6, 6])], "Duplicate selected"),
            (vec![("west".into(), vec![layout.objects.len()])], "out of range"),
            (vec![("west".into(), vec![2])], "without one collision body"),
            (vec![("west".into(), vec![2, 4])], "without one collision body"),
            (vec![("same".into(), vec![1]), ("same".into(), vec![6])],
                "Duplicate authored residency reader"),
        ] {
            let error = update_fixture_residency(&mut residency, layout, readers,
                &mut bodies, &mut colliders, &mut islands, &mut joints,
                &mut multibody).unwrap_err().to_string();
            assert!(error.contains(message), "unexpected error: {error}");
            assert_eq!((bodies.len(), colliders.len()), (2, 2));
            assert_eq!(residency.handle(6), Some(bridge));
            assert_eq!(residency.references(6), 1);
            assert_eq!(fixture_support(&bodies, &colliders, -8.0, -8.0), before);
        }
    }

    #[test]
    fn three_cities_spawns_connect_to_both_districts_and_the_civic_garage() {
        let file = load_block_collider_file(concat!(env!("CARGO_MANIFEST_DIR"),
            "/src/assets/blocks/american_three_cities_colliders.json").to_string()).unwrap();
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        spawn_block_building_colliders(&mut bodies, &mut colliders, &file, 0, 0, InteractionGroups::all());
        let mut queries = QueryPipeline::new();
        queries.update(&colliders);
        let check_road = |x: f32, z: f32, from: f32, expected: f32| {
            let ray = Ray::new(point![x, from, z], -Vector::y());
            let (_, hit) = queries.cast_ray_and_get_normal(&bodies, &colliders,
                &ray, 9.0, true, QueryFilter::only_fixed()).expect("missing road or garage floor");
            let height = from - hit.time_of_impact;
            assert!(hit.normal.y > 0.8 && (expected - height).abs() < 0.12,
                "unexpected surface at ({x}, {z}): got {height}, expected {expected}");
        };
        for marker in [&file.team_spawns.red[0], &file.team_spawns.blue[0]] {
            let [x, z] = marker.world_xz(file.cell);
            let y = marker.surface_y.unwrap();
            for dx in [-1.15, 1.15] {
                for dz in [-0.8, 0.8] { check_road(x + dx, z + dz, y + 0.8, y); }
            }
        }
        for [x, y, z] in [
            [-872.5, 5.5304, 45.0], [957.5, 12.2557, 2.0], // district approaches
            [577.9485, 18.5796, -432.6587], [-580.3391, 1.3732, 4.0555], // bridge and bore
            [1.0, 0.02, -693.7285], [-25.0, 14.4668, -730.0], // lower road and upper viaduct
            [-663.2321, 12.0328, 444.4688], [318.929, 15.7982, -654.1924], // hillside and merge
            [-1480.09, 0.06, -177.1], [1700.09, 0.06, -189.1], // corner approaches
        ] { check_road(x, z, y + 0.8, y); }

        // Cast from above street level throughout the entrance to catch accidental
        // caps over the descending ramp. At P1 the roof and floor are separate.
        for [x, y] in [[1583.0, 0.0692], [1590.0, -0.9108], [1603.0, -2.9225],
            [1616.0, -4.9342], [1623.0, -5.9142]] {
            for z in [-26.5, -24.5, -22.5] { check_road(x, z, 1.2, y); }
        }
        check_road(1642.0, -24.5, -2.3, -5.94);

        let indexed: std::collections::HashSet<_> = bodies.iter().map(|(_, body)| body.user_data).collect();
        let mut buildings = 0;
        for (index, object) in file.authored_layout.as_ref().unwrap().objects.iter().enumerate() {
            if object.model.is_some() && object.destruction.as_ref().is_some_and(|d| d.enabled) {
                assert!(indexed.contains(&((index + 1) as u128)), "missing building health ID for {}", object.id);
                buildings += 1;
            }
        }
        assert!(buildings >= 765);
    }

    #[test]
    fn endless_city_has_one_solid_carrier_and_no_water_floor() {
        let file:BlockColliderFile=serde_json::from_str(include_str!("../assets/blocks/streaming_endless_city_colliders.json")).unwrap();
        let file=validate_block_collider_file(file).unwrap();
        let layout=file.authored_layout.as_ref().unwrap();
        assert_eq!(file.initial_chunks().into_iter().filter(|&(x,z)|file.includes_authored_tile(x,z)).count(),1);
        let water:Vec<_>=layout.objects.iter().filter(|o|o.piece=="coastal-water-visual").collect();
        assert!(!water.is_empty() && water.iter().all(|o|!o.solid && o.parts.iter().all(|p|!p.solid)));
        assert!(layout.objects.iter().any(|o|o.piece=="big-e-docked" && o.solid));
        assert!(layout.objects.iter().any(|o|o.piece=="service-center"));
    }
    #[test]
    fn standalone_map_supplies_ground_and_omits_legacy_city_while_overlay_preserves_it() {
        let mut file: BlockColliderFile = serde_json::from_str(include_str!("../assets/blocks/streaming_endless_city_colliders.json")).unwrap();
        file.authored_layout = Some(serde_json::from_str(include_str!("../../../docs/examples/world-builder.layout.json")).unwrap());
        file.authored_layout.as_ref().unwrap().validate(&file.map_id).unwrap();
        let mut bodies = RigidBodySet::new(); let mut colliders = ColliderSet::new();
        let (handles, boxes) = spawn_block_building_colliders(&mut bodies, &mut colliders, &file, 1, 2, InteractionGroups::all());
        assert_eq!(handles.len(), 1 + file.authored_layout.as_ref().unwrap().objects.iter().filter(|o| o.solid).count());
        assert_eq!(boxes.len(), 1); assert_eq!(boxes[0].id, "authored_ground");
        assert!((boxes[0].center[1] + boxes[0].half_extents[1] - file.surface.road_y).abs() < 0.00001);
        assert_eq!(boxes[0].center[0], file.cell[0]); assert_eq!(boxes[0].center[2], file.cell[1] * 2.0);
        let snapshot = file.snapshot(&BlockColliderWorld::new());
        assert!(snapshot.visuals.is_empty()); assert!(snapshot.authored_layout.is_some());
        file.authored_layout.as_mut().unwrap().base = super::super::authored_layout::LayoutBase::Overlay;
        assert_eq!(file.snapshot(&BlockColliderWorld::new()).visuals.len(), file.visuals.len());
    }
}
