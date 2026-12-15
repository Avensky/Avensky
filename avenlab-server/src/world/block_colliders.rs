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
use std::collections::HashMap;
use std::fs;
use serde::Serialize;
use super::authored_layout::AuthoredLayout;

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
            authored_layout: self.authored_layout.clone(),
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
    validate_block_collider_source(file, true)
}

/// Shared validation for disk maps and bounded live-editor documents.
pub fn validate_block_collider_file(file: BlockColliderFile) -> anyhow::Result<BlockColliderFile> {
    validate_block_collider_source(file, false)
}

/// An installed base is either loaded from disk or resolved against the compiled world digest.
pub(crate) fn validate_block_collider_source(mut file: BlockColliderFile, installed_base: bool) -> anyhow::Result<BlockColliderFile> {
    #[cfg(any(test, feature = "public-integration-server"))]
    super::shopping_mall::public_fixture::prepare_stock_map(&mut file);
    if let Some(layout) = &file.authored_layout {
        if installed_base {
            layout.validate_source(&file.map_id, true)?;
        } else {
            layout.validate(&file.map_id)?;
        }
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
    fn larger_regional_shape_budget_requires_an_installed_source() {
        let bytes = include_bytes!("../assets/blocks/binational_practice_colliders.json");
        let doc: BlockColliderFile = serde_json::from_slice(bytes).unwrap();
        let ordinary = validate_block_collider_file(doc.clone()).err().expect("direct submissions remain bounded");
        assert!(ordinary.to_string().contains("shape budget") || ordinary.to_string().contains("20480 shapes"));
        validate_block_collider_source(doc, true).expect("installed regional world fits its own limit");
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
