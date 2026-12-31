//! Explicit runtime-space shapes authored by World workshop. Positions are Y-up
//! metres, yaw is degrees around +Y, and object origins are at their base.
use std::collections::{HashMap, HashSet};
use rapier3d::prelude::*;
use serde::{Deserialize, Serialize};
use super::road_colliders::RoadPlacement;
use super::model_colliders::ModelPlacement;
use super::background_vehicles::VehiclePlacement;

pub(super) const MAX_LAYOUT_SHAPES: usize = 20_480;

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AuthoredLayout {
    pub format: String,
    pub version: u32,
    pub map_id: String,
    pub title: String,
    pub base: LayoutBase,
    pub objects: Vec<LayoutObject>,
    #[serde(default, rename = "tornadoRoute", skip_serializing_if = "Option::is_none")]
    pub tornado_route: Option<TornadoAnchor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spawns: Option<Vec<LayoutSpawn>>,
    /// Geographic editor ownership only. Physics still uses the flat objects.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub groups: Option<Vec<LayoutGroup>>,
    #[serde(default = "default_solid")]
    pub ground: bool,
    #[serde(default = "default_solid")]
    pub repeat: bool,
}
/// Only a strip reference and direction are editable. Rebuild the swept area
/// against the current geometry and spawns each time the server admits a map.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TornadoAnchor {
    pub object_id: String,
    pub reverse: bool,
}

/// Editor marker only; the exported team_spawns table owns runtime spawning.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LayoutSpawn {
    pub id: String,
    pub team: String,
    pub position: [f32; 3],
    pub yaw: f32,
}
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct LayoutGroup {
    pub id: String,
    pub name: String,
    pub kind: LayoutGroupKind,
    #[serde(rename = "parentId", deserialize_with = "required_parent")]
    pub parent_id: Option<String>,
    #[serde(rename = "objectIds")]
    pub object_ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bounds: Option<LayoutScopeBounds>,
}
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum LayoutGroupKind { District, Block, Building }
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct LayoutScopeBounds { pub min: [f32; 3], pub max: [f32; 3] }
// Null explicitly denotes the world; a missing field is a malformed group.
fn required_parent<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Option<String>, D::Error> {
    Option::<String>::deserialize(deserializer)
}
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum LayoutBase { Replace, Overlay }
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct DestructionSettings { pub enabled: bool, pub hp:f32, #[serde(rename="smallArms")] pub small_arms:f32, pub cannon:f32, pub bomb:f32, pub rubble:String }
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TrolleyLivery { pub paint: String, pub wrap: String }
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LayoutObject {
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub finishes: Option<std::collections::BTreeMap<String, RoomFinish>>,
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub trolley: Option<TrolleyLivery>,
    #[serde(default, skip_serializing_if="Option::is_none")] pub destruction: Option<DestructionSettings>,
    pub id: String,
    pub name: String,
    pub piece: String,
    pub position: [f32; 3],
    pub size: [f32; 3],
    pub yaw: f32,
    pub color: String,
    pub locked: bool,
    pub solid: bool,
    pub parts: Vec<LayoutPart>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub terrain: Option<TerrainGrid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub road: Option<RoadPlacement>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<ModelPlacement>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vehicle: Option<VehiclePlacement>,
}
/// Match terrainGrid.ts including the diagonal on non-planar quads.
/// Row-major cross sections never accept arbitrary triangle indices.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct TerrainGrid {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    surface: Option<GridSurface>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    trail: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    traffic: Option<StreetTraffic>,
    columns: usize,
    pub(crate) points: Vec<[f32; 3]>,
}
#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum GridSurface { Grass, Dirt, Sand, Firm }

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
enum StreetTraffic { TwoWay, StreetApproach, OneWay, Yield, Apron }

impl TerrainGrid {
    pub(crate) fn triangles(&self) -> Vec<[u32; 3]> {
        let cols = self.columns as u32;
        let mut indices = Vec::new();
        for a in 0..(self.points.len() as u32 - cols) {
            if (a + 1) % cols != 0 {
                let b = a + cols;
                indices.extend([[a, b, a+1], [a+1, b, b+1]]);
            }
        }
        indices
    }

    fn validate(&self) -> anyhow::Result<usize> {
        if matches!(self.traffic, Some(StreetTraffic::StreetApproach)) {
            anyhow::ensure!(self.points.len() == 4, "A socket approach needs one mouth and one fork");
        }
        if self.traffic.is_some() {
            anyhow::ensure!(self.columns == 2 && matches!(self.surface, Some(GridSurface::Firm)),
                "Street ribbons require a pair of firm edges per cross section");
        }
        let n = self.points.len();
        anyhow::ensure!((2..=64).contains(&self.columns) && (2*self.columns..=4096).contains(&n)
            && n % self.columns == 0, "Invalid terrain dimensions");
        for &[x,y,z] in &self.points {
            anyhow::ensure!(x.abs() <= 0.500001 && (y-0.5).abs() <= 0.500001 && z.abs() <= 0.500001,
                "Invalid terrain point");
        }
        let indices = self.triangles();
        for &[a,b,c] in &indices {
            let vertex = |i: u32| {
                let [x,y,z] = self.points[i as usize];
                vector![x,y,z]
            };
            let u = vertex(b) - vertex(a);
            let v = vertex(c) - vertex(a);
            anyhow::ensure!(u.cross(&v).norm() >= 1.0e-9, "Collapsed terrain triangle");
        }
        Ok(indices.len())
    }
}
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LayoutPart {
    pub shape: PartShape,
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub rise: Option<f32>,
    pub position: [f32; 3],
    pub size: [f32; 3],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default = "default_solid")]
    pub solid: bool,
}
fn default_solid() -> bool { true }
#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PartShape { Box, Wedge, Deck }
fn vector_ok(value: &[f32; 3], min: f32, max: f32) -> bool {
    value.iter().all(|v| v.is_finite() && *v >= min && *v <= max)
}
fn identifier(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && value.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RoomFinish {
    pub material: String, pub tint: String, pub scale: f32, pub angle: f32, pub roughness: f32,
}
fn color_ok(value: &str) -> bool {
    value.len() == 7 && value.starts_with('#') && value.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
}
impl LayoutObject {
    // Ground-to-handrail envelopes in normalized hinge space. These are
    // intrinsic to the moving steelwork, including on legacy slab-only maps.
    fn bascule_rails(&self) -> &[LayoutPart] {
        if self.piece != "canal-lift" || !self.solid || !self.parts.iter().any(|p| p.solid) {
            return &[];
        }
        static RAILS: std::sync::LazyLock<Vec<LayoutPart>> = std::sync::LazyLock::new(||
            serde_json::from_str(include_str!("../assets/models/bascule-rails.json")).expect("valid bascule rails"));
        &RAILS
    }
}
impl AuthoredLayout {
    /// Build a reader's layout without cloning the omitted objects and their mesh data.
    pub(crate) fn with_objects(&self, objects: Vec<LayoutObject>) -> Self {
        Self {
            format: self.format.clone(),
            version: self.version,
            map_id: self.map_id.clone(),
            title: self.title.clone(),
            base: self.base,
            objects,
            tornado_route: self.tornado_route.clone(),
            spawns: self.spawns.clone(),
            groups: self.groups.clone(),
            ground: self.ground,
            repeat: self.repeat,
        }
    }

    pub fn replaces_base(&self) -> bool { self.base == LayoutBase::Replace }
    pub fn validate(&self, map_id: &str) -> anyhow::Result<()> {
        anyhow::ensure!(self.format == "avenlab-world-layout" && self.version == 1, "Unsupported authored layout format");
        anyhow::ensure!(self.map_id == map_id && identifier(&self.map_id, 96), "Authored layout map ID mismatch");
        anyhow::ensure!(!self.title.trim().is_empty() && self.title.chars().count() <= 80, "Invalid layout title");
        // Match the editor budget, including independent destructible rail panels.
        anyhow::ensure!(self.objects.len() <= 3584, "Authored layout exceeds 3584 pieces");
        if let Some(spawns) = &self.spawns {
            let mut ids = HashSet::new();
            for team in ["red", "blue"] {
                anyhow::ensure!(spawns.iter().filter(|p| p.team == team).count() <= 256, "Too many team spawns");
            }
            for point in spawns {
                anyhow::ensure!(identifier(&point.id, 86) && point.id.starts_with("spawn-") && ids.insert(&point.id), "Invalid spawn ID");
                anyhow::ensure!(["red", "blue"].contains(&point.team.as_str()) && vector_ok(&point.position, -100000.0, 100000.0) && point.yaw.is_finite() && point.yaw.abs() <= 36000.0, "Invalid authored spawn");
            }
        }
        let mut ids = HashSet::new();
        let mut count = 0;
        for object in &self.objects {
            let kit = super::map_kit::piece(&object.piece);
            anyhow::ensure!(!object.piece.starts_with("kit-") || kit.is_some(), "Unknown map kit piece");
            if let Some(d)=&object.destruction {
                anyhow::ensure!(d.hp.is_finite() && d.hp>=1.0 && d.hp<=1000000.0 && [d.small_arms,d.cannon,d.bomb].iter().all(|n|n.is_finite()&&*n>=0.0&&*n<=10.0) && ["clear","cover"].contains(&d.rubble.as_str()), "Invalid destruction profile");
                anyhow::ensure!(!d.enabled || (!kit.is_some_and(|p| p.permanent) && !["coastal-land","coastal-land-bridge"].contains(&object.piece.as_str())), "Permanent land cannot be destructible");
            }
            anyhow::ensure!(identifier(&object.id, 96) && ids.insert(object.id.clone()), "Invalid or duplicate authored piece ID");
            anyhow::ensure!(identifier(&object.piece, 64) && !object.name.trim().is_empty() && object.name.chars().count() <= 80, "Invalid piece name");
            anyhow::ensure!(vector_ok(&object.position, -100000.0, 100000.0) && vector_ok(&object.size, 0.02, 512.0) && object.yaw.is_finite() && object.yaw.abs() <= 36000.0, "Invalid authored piece transform");
            if let Some(faces) = &object.finishes {
                anyhow::ensure!(matches!(object.piece.as_str(), "wall" | "floor" | "ceiling")
                    && object.model.is_none() && object.road.is_none() && object.vehicle.is_none()
                    && object.terrain.is_none() && object.parts.len() == 1
                    && matches!(object.parts[0].shape, PartShape::Box)
                    && object.parts[0].rise.unwrap_or(0.0) == 0.0, "Invalid paint surface");
                for (side, f) in faces {
                    anyhow::ensure!(matches!(side.as_str(), "front" | "back")
                        && matches!(f.material.as_str(), "paint" | "wood" | "tile" | "marble" | "plaster" | "planks" | "brick")
                        && color_ok(&f.tint) && (0.25..=8.0).contains(&f.scale)
                        && (0.0..=360.0).contains(&f.angle) && (0.0..=1.0).contains(&f.roughness), "Invalid paint finish");
                }
            }
            if let Some(t) = &object.trolley {
                anyhow::ensure!(object.piece == "sidewalk" && color_ok(&t.paint)
                    && matches!(t.wrap.as_str(), "plain" | "stripe" | "coast"), "Invalid trolley livery");
            }
            anyhow::ensure!(color_ok(&object.color), "Invalid authored piece color");
            anyhow::ensure!([kit.is_some(),object.model.is_some(),object.road.is_some(),object.vehicle.is_some(),object.terrain.is_some()].iter().filter(|v| **v).count() <= 1, "A piece has one asset type");
            if let Some(grid) = &object.terrain {
                if grid.trail == Some(true) {
                    anyhow::ensure!(object.piece == "terrain-grid" && grid.columns == 3
                        && matches!(grid.surface, Some(GridSurface::Dirt | GridSurface::Sand)), "Invalid trail");
                }
                anyhow::ensure!(matches!(object.piece.as_str(), "terrain-grid" | "tunnel-lining")
                    && object.parts.is_empty(), "Invalid terrain piece");
                count += grid.validate()?;
                anyhow::ensure!(count <= MAX_LAYOUT_SHAPES, "Terrain exceeds layout shape budget");
                continue;
            }
            if kit.is_some() {
                anyhow::ensure!(object.parts.is_empty(), "Map kit pieces use their measured triangle surfaces");
                count += 1 + super::highway_lamps::fixtures(&object.piece).len();
                continue;
            }
            if let Some(vehicle) = &object.vehicle {
                anyhow::ensure!(object.piece == format!("vehicle-{}",vehicle.asset.id()) && object.parts.is_empty() && !object.solid, "Background vehicles must be decorative approved assets");
                continue;
            }
            if let Some(model) = &object.model {
                model.validate()?;
                anyhow::ensure!((object.piece == format!("prefab-{}",model.asset) || matches!(object.piece.as_str(),"fuel-station"|"repair-shop"|"service-center")) && object.parts.is_empty(), "Prefab requires its measured structural surfaces");
                count += model.shape_count(); continue;
            }
            if let Some(road) = &object.road {
                road.validate()?;
                anyhow::ensure!(object.piece == format!("glb-{}",road.asset) && object.parts.is_empty(), "Road must use its measured catalog, without extra guessed shapes");
                count += road.shape_count();
                continue;
            }
            anyhow::ensure!(!object.parts.is_empty() && object.parts.len() <= 512, "Piece must have 1-512 shapes");
            count += object.parts.len() + object.bascule_rails().len();
            for part in &object.parts {
                anyhow::ensure!(vector_ok(&part.position, -2.0, 2.0) && vector_ok(&part.size, 0.001, 4.0), "Invalid authored shape transform");
                anyhow::ensure!(part.rise.is_none_or(|rise| matches!(part.shape, PartShape::Box) && rise.is_finite() && rise.abs() <= 4.0), "Invalid box incline");
                anyhow::ensure!(part.color.as_ref().is_none_or(|c| color_ok(c)), "Invalid authored shape color");
                anyhow::ensure!(part.collider(object).is_some(), "Degenerate authored collision shape");
            }
        }
        let panels = super::rails::count(self);
        anyhow::ensure!(panels <= 4096, "Layout exceeds 4096 fitted guardrail panels");
        count += panels;
        anyhow::ensure!(count <= MAX_LAYOUT_SHAPES, "Authored layout exceeds {MAX_LAYOUT_SHAPES} shapes");
        self.validate_groups(&ids)?;
        Ok(())
    }
    fn validate_groups(&self, object_ids: &HashSet<String>) -> anyhow::Result<()> {
        let Some(groups) = &self.groups else { return Ok(()); };
        anyhow::ensure!(groups.len() <= 512, "Authored layout exceeds 512 geographic groups");
        let mut lookup = HashMap::new();
        let mut members = HashSet::new();
        for group in groups {
            anyhow::ensure!(identifier(&group.id, 96) && lookup.insert(group.id.as_str(), group).is_none(), "Invalid or duplicate geographic group ID");
            anyhow::ensure!(!group.name.trim().is_empty() && group.name.encode_utf16().count() <= 80, "Invalid geographic group name");
            anyhow::ensure!(group.parent_id.as_ref().is_none_or(|id| identifier(id, 96)), "Invalid geographic group parent");
            anyhow::ensure!(group.object_ids.len() <= object_ids.len(), "Invalid geographic group members");
            for id in &group.object_ids {
                anyhow::ensure!(object_ids.contains(id), "Geographic group references a missing object");
                anyhow::ensure!(members.insert(id), "An object can belong to only one geographic group");
            }
            if let Some(bounds) = &group.bounds {
                anyhow::ensure!(vector_ok(&bounds.min, -100000.0, 100000.0) && vector_ok(&bounds.max, -100000.0, 100000.0)
                    && (0..3).all(|i| bounds.min[i] <= bounds.max[i]) && bounds.min[0] < bounds.max[0] && bounds.min[2] < bounds.max[2],
                    "Invalid geographic group bounds");
            }
        }
        for group in groups {
            let mut visited = HashSet::from([group.id.as_str()]);
            let mut ancestor = group.parent_id.as_deref();
            while let Some(id) = ancestor {
                anyhow::ensure!(visited.insert(id), "Geographic groups cannot form a cycle");
                let parent = lookup.get(id).ok_or_else(|| anyhow::anyhow!("Geographic group references a missing parent"))?;
                ancestor = parent.parent_id.as_deref();
            }
            let parent_kind = group.parent_id.as_deref().and_then(|id| lookup.get(id)).map(|parent| parent.kind);
            let expected = match group.kind {
                LayoutGroupKind::District => None,
                LayoutGroupKind::Block => Some(LayoutGroupKind::District),
                LayoutGroupKind::Building => Some(LayoutGroupKind::Block),
            };
            anyhow::ensure!(parent_kind == expected, "Geographic hierarchy must be world, district, block, building");
        }
        Ok(())
    }
    pub fn spawn(&self, bodies: &mut RigidBodySet, colliders: &mut ColliderSet, origin: [f32; 3], groups: InteractionGroups) -> Vec<RigidBodyHandle> {
        self.spawn_indices(0..self.objects.len(), bodies, colliders, origin, groups)
    }

    /// Opt-in native spawning for a validated subset of the original source.
    /// The caller supplies source indices, not a filtered layout, so body
    /// `user_data` continues to identify `objects[index]` for surfaces,
    /// destruction and saved anchor support. Validate every index before
    /// allocating a Rapier body or collider so a rejected selection cannot
    /// partially mutate the existing physics world.
    pub(crate) fn spawn_selected(
        &self,
        object_indices: &[usize],
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        origin: [f32; 3],
        groups: InteractionGroups,
    ) -> anyhow::Result<Vec<RigidBodyHandle>> {
        let mut selected = HashSet::with_capacity(object_indices.len());
        for &object_index in object_indices {
            anyhow::ensure!(object_index < self.objects.len(),
                "Selected authored object index {object_index} is out of range");
            anyhow::ensure!(selected.insert(object_index),
                "Duplicate selected authored object index {object_index}");
        }
        Ok(self.spawn_indices(object_indices.iter().copied(), bodies, colliders, origin, groups))
    }

    fn spawn_indices(
        &self,
        object_indices: impl IntoIterator<Item = usize>,
        bodies: &mut RigidBodySet,
        colliders: &mut ColliderSet,
        origin: [f32; 3],
        groups: InteractionGroups,
    ) -> Vec<RigidBodyHandle> {
        let mut handles = Vec::new();
        for object_index in object_indices {
            let object = &self.objects[object_index];
            if let Some(kit) = super::map_kit::piece(&object.piece) {
                if let Some(handle) = kit.spawn(object,object_index,bodies,colliders,origin,groups) { handles.push(handle); }
                continue;
            }
            if object.vehicle.is_some() { continue; }
            if let Some(model) = &object.model {
                if let Some(handle) = model.spawn(object, bodies, colliders, origin, groups) {
                    bodies[handle].user_data = (object_index + 1) as u128;
                    handles.push(handle);
                }
                continue;
            }
            if let Some(road) = &object.road {
                if let Some(handle) = road.spawn(object,bodies,colliders,origin,groups) {
                    bodies[handle].user_data = (object_index + 1) as u128;
                    handles.push(handle);
                }
                continue;
            }
            if !object.solid || (object.terrain.is_none() && !object.parts.iter().any(|p| p.solid)) { continue; }
            let builder = if object.piece=="canal-lift" {RigidBodyBuilder::kinematic_position_based()} else {RigidBodyBuilder::fixed()};
            let root = builder.user_data((object_index+1) as u128)
                .translation(vector![origin[0] + object.position[0], origin[1] + object.position[1], origin[2] + object.position[2]])
                .rotation(vector![0.0, object.yaw.to_radians(), 0.0]).build();
            let handle = bodies.insert(root);
            let surface = crate::loose_surface::Surface::for_piece(&object.piece);
            if let Some(grid) = &object.terrain {
                use crate::loose_surface::Surface;
                let surface = match (object.piece.as_str(), grid.surface) {
                    ("terrain-grid", Some(GridSurface::Grass)) => Surface::Grass,
                    ("terrain-grid", Some(GridSurface::Dirt)) => Surface::Dirt,
                    ("terrain-grid", Some(GridSurface::Sand)) => Surface::Sand,
                    _ => Surface::Firm,
                };
                let [w,h,d] = object.size;
                let vertices = grid.points.iter().map(|&[x,y,z]| point![x*w,y*h,z*d]).collect();
                let mesh = SharedShape::trimesh_with_flags(vertices, grid.triangles(), TriMeshFlags::FIX_INTERNAL_EDGES);
                let city_ribbon = matches!(grid.surface, Some(GridSurface::Firm)) && grid.columns == 2
                    && object.id.strip_prefix("drivable-city-").and_then(|id| id.split_once('-'))
                        .is_some_and(|(city, route)| matches!(city, "2" | "3") &&
                            ["avenue-", "street-", "gateway-"].iter().any(|prefix| route.starts_with(prefix)));
                let racing_deck = matches!(grid.surface, Some(GridSurface::Firm)) && grid.columns == 4
                    && object.id.strip_prefix("inner-viaduct-").is_some_and(|road| matches!(road,
                        "ring-0" | "ring-1" | "ring-2" | "ring-3" | "ring-4" | "ring-5" | "ring-6" | "ring-7" |
                        "chord-0" | "chord-1" | "chord-2" | "west-approach" | "east-approach-0" |
                        "east-approach-1" | "gardens-approach"));
                let tag = if grid.traffic.is_some() || city_ribbon || racing_deck { crate::weather::pavement::PAVEMENT_TAG } else { surface as u128 };
                let collider = ColliderBuilder::new(mesh).collision_groups(groups).friction(1.2)
                    .user_data(tag).build();
                colliders.insert_with_parent(collider, handle, bodies);
            }
            for (i, part) in object.parts.iter().chain(object.bascule_rails()).enumerate().filter(|(_,p)| p.solid) {
                // Imported Downtown blocks group perpendicular streets with their sidewalks.
                let downtown_slab = object.piece == "road"
                    && ["pavement-", "city-paving-"].iter().any(|prefix| object.id.strip_prefix(prefix)
                        .is_some_and(|suffix| suffix.parse::<usize>().is_ok()))
                    && part.color.as_deref().unwrap_or(&object.color) == "#505457";
                let pavement = (i == 0 || downtown_slab) && part.is_pavement(&object.piece);
                let tag = if pavement { crate::weather::pavement::PAVEMENT_TAG } else { surface as u128 };
                let shape = part.collider(object).expect("authored layout validated before spawning")
                    .translation(vector![part.position[0] * object.size[0], part.position[1] * object.size[1], part.position[2] * object.size[2]])
                    .user_data(tag).collision_groups(groups).friction(1.2).restitution(0.0).build();
                colliders.insert_with_parent(shape, handle, bodies);
            }
            handles.push(handle);
        }
        handles
    }
}
impl LayoutPart {
    fn is_pavement(&self, piece: &str) -> bool {
        match self.shape {
            PartShape::Box => matches!(piece,
                "road" | "intersection" | "excavated-road" | "exchange-ramp" |
                "harbor-forecourt" | "coastal-road" | "coastal-bridge" |
                "coastal-land-bridge" | "coastal-broken-bridge" | "coastal-landing" |
                "bridge-span" | "canal-breakable" | "canal-lift" |
                "garage-apron" | "garage-turn" | "garage-ramp-turn"),
            PartShape::Wedge | PartShape::Deck => matches!(piece, "ramp" | "coastal-ramp"),
        }
    }

    fn collider(&self, object: &LayoutObject) -> Option<ColliderBuilder> {
        let h = [self.size[0] * object.size[0] / 2.0, self.size[1] * object.size[1] / 2.0, self.size[2] * object.size[2] / 2.0];
        match self.shape {
            PartShape::Box if self.rise.is_some() => {
                let dy = self.rise.unwrap_or_default() * object.size[1] * 0.5;
                let corners: Vec<_> = [-1.0, 1.0].into_iter().flat_map(|side|
                    [-h[1], h[1]].into_iter().flat_map(move |y| [-h[2], h[2]].map(|z|
                        point![side * h[0], y + side * dy, z]))).collect();
                ColliderBuilder::convex_hull(&corners)
            }
            PartShape::Box => Some(ColliderBuilder::cuboid(h[0], h[1], h[2])),
            PartShape::Deck => {
                let points: Vec<_> = [-h[0],h[0]].into_iter().flat_map(|x|
                    [-1.,1.].into_iter().flat_map(move |z| [0.,0.2*h[1]].map(|t|
                        point![x, -z*h[1]-t, z*h[2]]))).collect();
                ColliderBuilder::convex_hull(&points)
            }
            PartShape::Wedge => ColliderBuilder::convex_hull(&[
                point![-h[0], -h[1], h[2]], point![h[0], -h[1], h[2]],
                point![-h[0], -h[1], -h[2]], point![h[0], -h[1], -h[2]],
                point![-h[0], h[1], -h[2]], point![h[0], h[1], -h[2]],
            ]),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn regional_silver_strand_clean_map_native_terrain() {
        use super::super::block_colliders::BlockColliderFile;
        let file: BlockColliderFile = serde_json::from_str(include_str!("../../../frontend/public/terrain-tests/silver-strand-1to1-test.json")).unwrap();
        assert_eq!(file.map_id, "binational_practice");
        assert!(file.visuals.is_empty() && file.roads.is_empty() && file.buildings.is_empty());
        let doc = file.authored_layout.as_ref().unwrap();
        doc.validate(&file.map_id).unwrap();
        assert!(doc.replaces_base() && !doc.repeat && !doc.ground);
        assert_eq!(doc.objects.len(), 8);
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        doc.spawn(&mut bodies, &mut colliders, [0.0; 3], InteractionGroups::all());
        assert_eq!(colliders.len(), 8);
        let meshes: Vec<_> = colliders.iter().map(|(_, c)| c).filter(|c| c.shape().as_trimesh().is_some()).collect();
        assert_eq!(meshes.len(), 4);
        let check_surface = |p: [f32; 3]| {
            let ray = Ray::new(point![p[0], p[1] + 5.0, p[2]], vector![0.0, -1.0, 0.0]);
            let hit = meshes.iter().filter_map(|c| c.shape().cast_ray(c.position(), &ray, 10.0, true)).fold(f32::INFINITY, f32::min);
            assert!((hit - 5.0).abs() < 0.01, "surface mismatch at {:?}: {}", p, hit);
        };
        let mut triangles = 0;
        for object in &doc.objects {
            let Some(grid) = &object.terrain else { continue };
            assert_eq!(grid.columns, 51);
            assert_eq!(grid.points.len(), 2601);
            let indices = grid.triangles();
            triangles += indices.len();
            for [a,b,c] in indices {
                let p = std::array::from_fn(|axis| {
                    let local = (grid.points[a as usize][axis] + grid.points[b as usize][axis] + grid.points[c as usize][axis]) / 3.0;
                    object.position[axis] + local * object.size[axis]
                });
                check_surface(p);
            }
        }
        assert_eq!(triangles, 20000);
        let spawns = doc.spawns.as_ref().unwrap();
        assert_eq!(spawns.len(), 2);
        for spawn in spawns { check_surface(spawn.position); }
    }
    #[test]
    fn geographic_groups_survive_snapshot_without_changing_physics() {
        let plain = sample();
        assert!(serde_json::to_value(&plain).unwrap().get("groups").is_none());
        let mut value = serde_json::to_value(&plain).unwrap();
        value["groups"] = serde_json::json!([
            {"id":"harbor","name":"Harbor","kind":"district","parentId":null,"objectIds":[]},
            {"id":"quay","name":"Quay","kind":"block","parentId":"harbor","objectIds":[],"bounds":{"min":[0.0,0.0,0.0],"max":[40.0,0.0,40.0]}},
            {"id":"workshop","name":"Workshop","kind":"building","parentId":"quay","objectIds":["ramp-1"]}
        ]);
        let doc: AuthoredLayout = serde_json::from_value(value).unwrap();
        doc.validate("test").unwrap();
        let snapshot = serde_json::to_value(&doc).unwrap();
        assert_eq!(snapshot["groups"][0]["parentId"], serde_json::Value::Null);
        let restored: AuthoredLayout = serde_json::from_value(snapshot).unwrap();
        assert_eq!(restored.groups, doc.groups);
        let mut plain_bodies = RigidBodySet::new(); let mut plain_colliders = ColliderSet::new();
        plain.spawn(&mut plain_bodies, &mut plain_colliders, [0.0; 3], InteractionGroups::all());
        let mut bodies = RigidBodySet::new(); let mut colliders = ColliderSet::new();
        doc.spawn(&mut bodies, &mut colliders, [0.0; 3], InteractionGroups::all());
        assert_eq!((bodies.len(), colliders.len()), (plain_bodies.len(), plain_colliders.len()));
        assert_eq!(colliders.iter().next().unwrap().1.position(), plain_colliders.iter().next().unwrap().1.position());
    }
    #[test]
    fn geographic_groups_reject_cycles_orphans_duplicates_and_invalid_extents() {
        let mut value = serde_json::to_value(sample()).unwrap();
        value["groups"] = serde_json::json!([
            {"id":"harbor","name":"Harbor","kind":"district","parentId":null,"objectIds":[]},
            {"id":"quay","name":"Quay","kind":"block","parentId":"harbor","objectIds":["ramp-1"]}
        ]);
        let original: AuthoredLayout = serde_json::from_value(value).unwrap();
        original.validate("test").unwrap();
        let mut missing_parent = serde_json::to_value(&original).unwrap();
        missing_parent["groups"][0].as_object_mut().unwrap().remove("parentId");
        assert!(serde_json::from_value::<AuthoredLayout>(missing_parent).is_err());
        let mut doc = original.clone(); doc.groups.as_mut().unwrap()[0].parent_id = Some("quay".into());
        assert!(doc.validate("test").is_err());
        let mut doc = original.clone(); doc.groups.as_mut().unwrap()[1].parent_id = Some("missing".into());
        assert!(doc.validate("test").is_err());
        let mut doc = original.clone(); doc.groups.as_mut().unwrap()[0].object_ids.push("ramp-1".into());
        assert!(doc.validate("test").is_err());
        let mut doc = original.clone(); doc.groups.as_mut().unwrap()[1].object_ids = vec!["missing".into()];
        assert!(doc.validate("test").is_err());
        let mut doc = original.clone(); doc.groups.as_mut().unwrap()[1].kind = LayoutGroupKind::Building;
        assert!(doc.validate("test").is_err());
        let mut doc = original.clone(); doc.groups.as_mut().unwrap()[1].bounds = Some(LayoutScopeBounds { min: [2.0, 0.0, 0.0], max: [1.0, 0.0, 1.0] });
        assert!(doc.validate("test").is_err());
        let mut doc = original.clone(); let duplicate = doc.groups.as_ref().unwrap()[0].clone(); doc.groups.as_mut().unwrap().push(duplicate);
        assert!(doc.validate("test").is_err());
        let mut doc = original; let group = doc.groups.as_ref().unwrap()[0].clone(); doc.groups = Some(vec![group; 513]);
        assert!(doc.validate("test").is_err());
    }
    #[test]
    fn background_vehicle_survives_snapshot_without_a_physics_body() {
        let mut value=serde_json::to_value(sample()).unwrap();
        let vehicle=serde_json::json!({"id":"parked-brz","name":"Parked BRZ","piece":"vehicle-brz","position":[4,2,7],"size":[1.9,1.35,4.3],"yaw":90,"color":"#5f9fd8","solid":false,"locked":false,"parts":[],"vehicle":{"asset":"brz","lod":"auto"}});
        value["objects"].as_array_mut().unwrap().push(vehicle.clone());
        let doc:AuthoredLayout=serde_json::from_value(value.clone()).unwrap();doc.validate("test").unwrap();
        let snapshot=serde_json::to_value(&doc).unwrap();assert_eq!(snapshot["objects"][1]["vehicle"],vehicle["vehicle"]);
        let mut bodies=RigidBodySet::new();let mut colliders=ColliderSet::new();
        assert_eq!(doc.spawn(&mut bodies,&mut colliders,[0.0;3],InteractionGroups::all()).len(),1);
        assert_eq!(bodies.len(),1);assert_eq!(colliders.len(),1);
        value["objects"][1]["solid"]=serde_json::json!(true);
        assert!(serde_json::from_value::<AuthoredLayout>(value.clone()).unwrap().validate("test").is_err());
        value["objects"][1]["solid"]=serde_json::json!(false);value["objects"][1]["vehicle"]["asset"]=serde_json::json!("unknown");
        assert!(serde_json::from_value::<AuthoredLayout>(value).is_err());
    }
    #[test]
    fn terrain_grid_matches_loose_trail_contact() {
        use crate::loose_surface::Surface;
        for (surface, tag) in [("sand", Surface::Sand), ("dirt", Surface::Dirt)] {
            let mut value = serde_json::to_value(sample()).unwrap();
            let o = &mut value["objects"][0];
            o["piece"] = serde_json::json!("terrain-grid");
            o["parts"] = serde_json::json!([]);
            o["terrain"] = serde_json::json!({"trail":true,"surface":surface,"columns":3,"points":[
                [-0.5,0,-0.5],[0,0,-0.5],[0.5,0,-0.5],[-0.5,1,0.5],[0,1,0.5],[0.5,1,0.5]
            ]});
            let mut doc: AuthoredLayout = serde_json::from_value(value).unwrap();
            doc.validate("test").unwrap();
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            doc.spawn(&mut bodies,&mut colliders,[0.0;3],InteractionGroups::all());
            let collider = colliders.iter().next().unwrap().1;
            assert_eq!(collider.user_data, tag as u128);
            assert!(collider.shape().as_trimesh().is_some());
            assert_eq!(serde_json::to_value(&doc).unwrap()["objects"][0]["terrain"]["trail"], true);
            doc.objects[0].terrain.as_mut().unwrap().columns = 2;
            assert!(doc.validate("test").is_err());
        }
    }
    #[test]
    fn authored_street_ribbons_preserve_direction_and_wet_grip() {
        let mut value = serde_json::to_value(sample()).unwrap();
        let object = &mut value["objects"][0];
        object["piece"] = serde_json::json!("terrain-grid");
        object["parts"] = serde_json::json!([]);
        object["terrain"] = serde_json::json!({"surface":"firm","columns":2,"points":[
            [-0.5,0,-0.5],[0.5,0,-0.5],[-0.5,0,0.5],[0.5,0,0.5]
        ]});
        for flow in ["two-way", "street-approach", "one-way", "yield", "apron"] {
            value["objects"][0]["terrain"]["traffic"] = flow.into();
            let doc: AuthoredLayout = serde_json::from_value(value.clone()).unwrap();
            doc.validate("test").unwrap();
            assert_eq!(serde_json::to_value(&doc).unwrap()["objects"][0]["terrain"]["traffic"], flow);
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let handles = doc.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
            let contact = bodies[handles[0]].colliders()[0];
            assert_eq!(colliders[contact].user_data, crate::weather::pavement::PAVEMENT_TAG);
        }
        value["objects"][0]["terrain"]["surface"] = "grass".into();
        assert!(serde_json::from_value::<AuthoredLayout>(value).unwrap().validate("test").is_err());
    }
    #[test]
    fn terrain_grid_matches_rendered_grade_and_rejects_bad_rows() {
        let mut value = serde_json::to_value(sample()).unwrap();
        let o = &mut value["objects"][0];
        o["piece"] = serde_json::json!("terrain-grid");
        o["parts"] = serde_json::json!([]);
        o["terrain"] = serde_json::json!({"surface":"grass","columns":2,"points":[
            [-0.5,0,-0.5],[0.5,1,-0.5],[-0.5,0,0.5],[0.5,1,0.5]
        ]});
        let mut doc: AuthoredLayout = serde_json::from_value(value).unwrap();
        doc.validate("test").unwrap();
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        doc.spawn(&mut bodies,&mut colliders,[0.0;3],InteractionGroups::all());
        let collider = colliders.iter().next().unwrap().1;
        assert!(collider.shape().as_trimesh().is_some());
        assert_eq!(collider.user_data, crate::loose_surface::Surface::Grass as u128);
        let ray = Ray::new(point![11.0,12.0,18.0],vector![0.0,-1.0,0.0]);
        let hit = collider.shape().cast_ray(collider.position(), &ray, 20.0, true).unwrap();
        assert!((hit-7.0).abs() < 0.001);
        doc.objects[0].terrain.as_mut().unwrap().columns = 0;
        assert!(doc.validate("test").is_err());
        let grid = doc.objects[0].terrain.as_mut().unwrap();
        grid.columns = 2;
        grid.points[1] = grid.points[0];
        assert!(doc.validate("test").is_err());
    }
    fn sample() -> AuthoredLayout {
        serde_json::from_value(serde_json::json!({"format":"avenlab-world-layout","version":1,"map_id":"test","title":"Test","base":"replace","objects":[
            {"id":"ramp-1","name":"Ramp","piece":"ramp","position":[10,2,20],"size":[8,4,16],"yaw":90,"color":"#c2a879","solid":true,"locked":false,"parts":[{"shape":"wedge","position":[0,0.5,0],"size":[1,1,1]}]}
        ]})).unwrap()
    }

    fn selected_spawn_surface(
        bodies: &RigidBodySet,
        colliders: &ColliderSet,
        x: f32,
        z: f32,
    ) -> (f32, u128, u128) {
        let ray = Ray::new(point![x, 40.0, z], -Vector::y());
        let (handle, distance) = colliders.iter().filter_map(|(handle, collider)| {
            collider.shape().cast_ray(collider.position(), &ray, 80.0, true)
                .map(|distance| (handle, distance))
        }).min_by(|a, b| a.1.total_cmp(&b.1)).expect("fixture surface support");
        let collider = &colliders[handle];
        let body = &bodies[collider.parent().expect("fixture collider parent")];
        (40.0 - distance, body.user_data, collider.user_data)
    }

    #[test]
    fn regional_selected_spawn_preserves_source_indices_support_and_surface_attribution() {
        use crate::weather::pavement::PAVEMENT_TAG;

        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.unwrap();
        let mut full_bodies = RigidBodySet::new();
        let mut full_colliders = ColliderSet::new();
        let full_handles = layout.spawn(
            &mut full_bodies,
            &mut full_colliders,
            [0.0; 3],
            InteractionGroups::all(),
        );
        assert_eq!((full_handles.len(), full_bodies.len(), full_colliders.len()), (6, 6, 6));

        let mut selected_bodies = RigidBodySet::new();
        let mut selected_colliders = ColliderSet::new();
        let selected_handles = layout.spawn_selected(
            &[1, 6],
            &mut selected_bodies,
            &mut selected_colliders,
            [0.0; 3],
            InteractionGroups::all(),
        ).unwrap();
        assert_eq!((selected_handles.len(), selected_bodies.len(), selected_colliders.len()), (2, 2, 2));
        assert_eq!(selected_bodies[selected_handles[0]].user_data, 2, "west road retains source index 1");
        assert_eq!(selected_bodies[selected_handles[1]].user_data, 7, "shared bridge retains source index 6");

        for (x, z, source_index) in [(-48.0, 0.0, 1usize), (-8.0, -8.0, 6usize)] {
            let full = selected_spawn_surface(&full_bodies, &full_colliders, x, z);
            let selected = selected_spawn_surface(&selected_bodies, &selected_colliders, x, z);
            assert!((selected.0 - full.0).abs() < 0.0001, "subset height matches full spawn");
            assert_eq!(selected.1, (source_index + 1) as u128);
            assert_eq!(selected.1, full.1, "subset support retains full-spawn source attribution");
            assert_eq!(selected.2, full.2, "subset support retains full-spawn surface attribution");
            assert_eq!(selected.2, PAVEMENT_TAG);
        }
        assert!((selected_spawn_surface(&selected_bodies, &selected_colliders, -8.0, -8.0).0 - 14.0).abs() < 0.0001,
            "selected shared bridge keeps the U4 deck height");
    }

    #[test]
    fn regional_selected_spawn_rejects_invalid_indices_before_mutating_physics() {
        let file = super::super::regional_manifest::fixture();
        let layout = file.authored_layout.unwrap();
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let existing = layout.spawn_selected(
            &[1],
            &mut bodies,
            &mut colliders,
            [0.0; 3],
            InteractionGroups::all(),
        ).unwrap();
        let before: Vec<_> = bodies.iter().map(|(handle, body)|
            (handle, body.user_data, body.colliders().to_vec())).collect();
        assert_eq!((existing.len(), bodies.len(), colliders.len()), (1, 1, 1));

        let duplicate = layout.spawn_selected(
            &[6, 6],
            &mut bodies,
            &mut colliders,
            [0.0; 3],
            InteractionGroups::all(),
        ).unwrap_err();
        assert!(duplicate.to_string().contains("Duplicate selected authored object index 6"));
        assert_eq!(bodies.iter().map(|(handle, body)|
            (handle, body.user_data, body.colliders().to_vec())).collect::<Vec<_>>(), before);
        assert_eq!((bodies.len(), colliders.len()), (1, 1));

        let out_of_range = layout.spawn_selected(
            &[6, layout.objects.len()],
            &mut bodies,
            &mut colliders,
            [0.0; 3],
            InteractionGroups::all(),
        ).unwrap_err();
        assert!(out_of_range.to_string().contains("is out of range"));
        assert_eq!(bodies.iter().map(|(handle, body)|
            (handle, body.user_data, body.colliders().to_vec())).collect::<Vec<_>>(), before);
        assert_eq!((bodies.len(), colliders.len()), (1, 1));
    }
    #[test]
    fn wet_pavement_follows_drivable_parts_without_tagging_rails_or_piers() {
        use crate::weather::pavement::PAVEMENT_TAG;
        let mut doc = sample();
        let mut deck = doc.objects[0].clone();
        deck.parts[0].shape = PartShape::Box;
        let mut rail = deck.parts[0].clone();
        rail.position = [-0.47, 1.04, 0.];
        rail.size = [0.05, 0.15, 1.];
        deck.parts.push(rail);
        for piece in ["bridge-span", "canal-lift", "canal-breakable", "coastal-bridge",
                      "coastal-broken-bridge", "coastal-land-bridge", "coastal-road",
                      "road", "intersection", "garage-turn", "garage-ramp-turn", "garage-apron",
                      "excavated-road", "harbor-forecourt", "coastal-landing", "exchange-ramp",
                      "ramp", "coastal-ramp", "highway-guardrail", "bridge-pier", "excavated-tunnel-roof"] {
            let object = &mut doc.objects[0];
            *object = deck.clone();
            object.piece = piece.into();
            match piece {
                "ramp" => object.parts[0].shape = PartShape::Wedge,
                "coastal-ramp" => object.parts[0].shape = PartShape::Deck,
                "exchange-ramp" => object.parts[0].rise = Some(0.5),
                _ => {}
            }
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let handles = doc.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
            let body = &bodies[handles[0]];
            assert_eq!(body.user_data, 1);
            assert_eq!(body.colliders().len(), if piece == "canal-lift" { 4 } else { 2 });
            let pavement = !matches!(piece, "highway-guardrail" | "bridge-pier" | "excavated-tunnel-roof");
            assert_eq!(colliders[body.colliders()[0]].user_data == PAVEMENT_TAG, pavement, "{piece}");
            for h in &body.colliders()[1..] {
                assert_ne!(colliders[*h].user_data, PAVEMENT_TAG, "{piece} trim");
            }
        }
    }
    #[test]
    fn wet_grip_follows_the_racing_decks() {
        use crate::weather::pavement::PAVEMENT_TAG;
        let mut doc = sample();
        let deck = &mut doc.objects[0];
        deck.piece = "terrain-grid".into();
        deck.parts.clear();
        deck.terrain = Some(TerrainGrid { surface: Some(GridSurface::Firm), trail: None, traffic: None, columns: 4,
            points: vec![[-0.5, 0.1, -0.5], [-0.47, 0., -0.5], [0.47, 0., -0.5], [0.5, 0.1, -0.5],
                         [-0.5, 0.1, 0.5], [-0.47, 0., 0.5], [0.47, 0., 0.5], [0.5, 0.1, 0.5]] });
        for (id, wet) in [("inner-viaduct-chord-0", true), ("inner-viaduct-ring-7", true),
                          ("inner-viaduct-gardens-approach", true), ("inner-viaduct-piers-0", false)] {
            doc.objects[0].id = id.into();
            let mut bodies = RigidBodySet::new();
            let mut colliders = ColliderSet::new();
            let handles = doc.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
            let contact = bodies[handles[0]].colliders()[0];
            assert_eq!(colliders[contact].user_data == PAVEMENT_TAG, wet, "{id}");
        }
    }
    #[test]
    fn three_city_wet_grip_reaches_curved_roads_and_secondary_downtown_slabs() {
        use crate::weather::pavement::PAVEMENT_TAG;
        use super::super::block_colliders::BlockColliderFile;

        let map: BlockColliderFile = serde_json::from_str(include_str!(
            "../assets/blocks/american_three_cities_colliders.json"
        )).unwrap();
        let mut doc = map.authored_layout.unwrap();
        let locations: &[(&str, &[bool])] = &[
            ("drivable-city-2-gateway-0", &[true]),
            ("drivable-city-3-gateway-0", &[true]),
            ("drivable-city-2-avenue-1-0", &[true]),
            ("drivable-city-3-street-1-0", &[true]),
            ("pavement-8", &[true, true, true]),
            ("pavement-69", &[true, false, false]),
            ("sidewalk-curve-0-0", &[false]),
        ];
        doc.objects.retain(|o| locations.iter().any(|&(id, _)| o.id == id));
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        let handles = doc.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
        assert_eq!(handles.len(), locations.len());
        for handle in handles {
            let body = &bodies[handle];
            let id = &doc.objects[body.user_data as usize - 1].id;
            let expected = locations.iter().find(|&&(name, _)| name == id).unwrap().1;
            let actual: Vec<_> = body.colliders().iter().map(|&c| colliders[c].user_data == PAVEMENT_TAG).collect();
            assert_eq!(actual.as_slice(), expected, "{id}");
        }
    }
    #[test]
    fn road_jump_lab_has_explicit_surfaces_and_no_support_across_the_gap() {
        let file: serde_json::Value=serde_json::from_str(include_str!("../assets/blocks/road_jump_lab_colliders.json")).unwrap();
        let doc: AuthoredLayout=serde_json::from_value(file["authored_layout"].clone()).unwrap();
        doc.validate("road_jump_lab").unwrap();
        assert!(!doc.ground && !doc.repeat && doc.replaces_base());
        let mut bodies=RigidBodySet::new();let mut colliders=ColliderSet::new();
        doc.spawn(&mut bodies,&mut colliders,[0.0;3],InteractionGroups::all());
        let height=|x:f32,z:f32| {
            let ray=Ray::new(point![x,100.0,z],vector![0.0,-1.0,0.0]);
            colliders.iter().filter_map(|(_,c)|c.shape().cast_ray(c.position(),&ray,200.0,true))
                .min_by(f32::total_cmp).map(|distance|100.0-distance)
        };
        for (x,z,y) in [(0.0,1.0,0.0),(0.0,-8.0,2.0),(0.0,-40.0,2.0),
                         (30.0,-20.0,0.0),(16.0,-112.0,1.0),(50.0,-64.0,24.0)] {
            assert!((height(x,z).unwrap()-y).abs()<0.001,"surface at {x},{z}");
        }
        for (x,z) in [(0.0,-20.0),(18.0,100.0),(0.0,1200.0)] {
            assert!(height(x,z).is_none(),"gap, masked sidewalk and out-of-map air must stay empty at {x},{z}");
        }
    }

    #[test]
    fn staging_quayside_circuit_has_tire_support_and_vehicle_clearance() {
        let source: serde_json::Value = serde_json::from_str(include_str!("../assets/blocks/harbor_gate_colliders.json")).unwrap();
        let layout: AuthoredLayout = serde_json::from_value(source["authored_layout"].clone()).unwrap();
        let lanes: serde_json::Value = serde_json::from_str(include_str!("../assets/navigation/harbor_gate.json")).unwrap();
        let points: Vec<Point<f32>> = lanes["circuits"][0]["points"].as_array().unwrap().iter()
            .map(|p| point![p["x"].as_f64().unwrap() as f32,p["y"].as_f64().unwrap() as f32,p["z"].as_f64().unwrap() as f32]).collect();
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        layout.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
        let mut queries = QueryPipeline::new();
        queries.update(&colliders);
        let filter = QueryFilter::default().exclude_sensors();
        let car = Cuboid::new(vector![0.87, 0.58, 1.98]);
        for pair in points.windows(2) {
            let delta = pair[1] - pair[0];
            let yaw = delta.x.atan2(delta.z);
            let steps = (delta.norm() / 1.5).ceil().max(1.0) as usize;
            for i in 0..steps {
                let p = pair[0] + delta * (i as f32 / steps as f32);
                let pose = Isometry::new(vector![p.x, p.y+0.92, p.z], Vector::y()*yaw);
                assert!(queries.intersection_with_shape(&bodies,&colliders,&pose,&car,filter).is_none(),
                    "obstruction on the circuit at {p:?}");
                for side in [-0.78, 0.78] {
                    let origin = point![p.x+side*yaw.cos(),p.y+0.7,p.z-side*yaw.sin()];
                    let hit = queries.cast_ray_and_get_normal(&bodies,&colliders,&Ray::new(origin,-Vector::y()),1.15,false,filter);
                    assert!(hit.is_some_and(|(_,h)| h.normal.y>0.75 && h.time_of_impact>0.34),
                        "unsupported wheel on the circuit at {origin:?}");
                }
            }
        }
    }

    #[test]
    fn harbor_exchange_has_drivable_bores_and_navigable_water_below_the_bridge() {
        let file: serde_json::Value = serde_json::from_str(include_str!("../assets/blocks/harbor_exchange_colliders.json")).unwrap();
        let doc: AuthoredLayout = serde_json::from_value(file["authored_layout"].clone()).unwrap();
        doc.validate("harbor_exchange").unwrap();
        assert!(!doc.ground && !doc.repeat && doc.replaces_base());
        let mut bodies = RigidBodySet::new();
        let mut colliders = ColliderSet::new();
        doc.spawn(&mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
        assert!(colliders.len() < 400);
        let hit = |start: Point<f32>, direction: Vector<f32>, length: f32| {
            let ray = Ray::new(start, direction);
            colliders.iter().filter_map(|(_, c)| c.shape().cast_ray(c.position(), &ray, length, true))
                .min_by(f32::total_cmp)
        };
        for x in [41., 42., 43.] {
            assert!(hit(point![x, 3., -89.], Vector::z(), 190.).is_none(), "trolley passage");
            for (z, ceiling) in [(-36., 9.5), (66., 4.9)] {
                let bed = hit(point![x, 2., z], -Vector::y(), 4.).unwrap();
                let roof = hit(point![x, 2., z], Vector::y(), 10.).unwrap();
                assert!((bed - 1.9).abs() < 0.01 && (2. + roof - ceiling).abs() < 0.01);
            }
        }
        // Probe a vehicle-sized width at several roof clearances, end to end.
        for x in [-66., 62.] {
            for lateral in [-5.5, 0., 5.5] {
                for y in [0.1, 2., 6.8] {
                    assert!(hit(point![x + lateral, y, -100.], Vector::z(), 198.).is_none(), "blocked vehicle passage {x} {lateral} {y}");
                }
            }
            let floor = hit(point![x, 2., 0.], -Vector::y(), 5.).unwrap();
            assert!((floor - 2.).abs() < 0.01);
        }
        for x in [-10., 0., 10.] {
            assert!(hit(point![x, -6., -100.], Vector::z(), 213.).is_none(), "underwater hull passage");
            assert!(hit(point![x, 3., -100.], Vector::z(), 213.).is_none(), "mast/headroom passage");
            let bed = hit(point![x, -2., 0.], -Vector::y(), 10.).unwrap();
            assert!((bed - 6.).abs() < 0.01, "water must not become a solid floor");
        }
        assert!(hit(point![0., 0., 114.], Vector::z(), 5.).is_some(), "waterfall rock is a deliberate end stop");
        let underside = hit(point![0., 0., -36.], Vector::y(), 15.).unwrap();
        assert!((underside - 9.5).abs() < 0.01);
        for x in [-84., 84.] {
            for (z, height) in [(-95.5, 1. / 12.), (-66., 5.), (-36.5, 10. - 1. / 12.)] {
                let down = hit(point![x, 12., z], -Vector::y(), 20.).unwrap();
                // The bridge overlaps the upper ramp, so it can provide support first.
                assert!(12. - down >= height - 0.01 && 12. - down <= 10.01);
            }
        }
    }

    #[test]
    fn boarding_rail_collision_tracks_the_ramp_on_both_banks() {
        let map: serde_json::Value=serde_json::from_str(include_str!("../assets/blocks/harbor_canal_fleet_colliders.json")).unwrap();
        let mut layout: AuthoredLayout=serde_json::from_value(map["authored_layout"].clone()).unwrap();
        // Each bank's r2 rail now has two authored collision segments.
        let expected = [
            "boarding-rail-east-1-r2-1", "boarding-rail-east-1-r2-2",
            "boarding-rail-west-1-r2-1", "boarding-rail-west-1-r2-2",
        ];
        layout.objects.retain(|o| expected.contains(&o.id.as_str()));
        assert_eq!(layout.objects.len(), expected.len());
        for id in expected {
            assert!(layout.objects.iter().any(|o| o.id == id), "missing rail segment {id}");
        }
        let mut bodies=RigidBodySet::new();
        let mut colliders=ColliderSet::new();
        layout.spawn(&mut bodies,&mut colliders,[0.;3],InteractionGroups::all());
        assert_eq!(colliders.len(), expected.len(), "one collision beam per rail segment");
        for (_,c) in colliders.iter() {
            let rail=&layout.objects[(bodies[c.parent().unwrap()].user_data-1) as usize];
            let beam=&rail.parts[0];
            for u in [-0.48,0.48] {
                let x=rail.position[0]+u*rail.size[0]*rail.yaw.to_radians().cos();
                let y=rail.position[1]+(beam.position[1]+beam.size[1]*0.5+u*beam.rise.unwrap())*rail.size[1];
                let ray=Ray::new(point![x,20.,rail.position[2]],-Vector::y());
                let hit=c.shape().cast_ray(c.position(),&ray,40.,true).unwrap();
                assert!((20.-hit-y).abs()<0.005);
            }
        }
    }
    #[test]
    fn wedge_raycast_matches_slope_and_rotates_once() {
        let doc = sample(); doc.validate("test").unwrap();
        let mut bodies = RigidBodySet::new(); let mut colliders = ColliderSet::new();
        let handles = doc.spawn(&mut bodies, &mut colliders, [100.0, 0.0, -100.0], InteractionGroups::all());
        assert_eq!(handles.len(), 1); assert_eq!(colliders.len(), 1);
        let collider = colliders.iter().next().unwrap().1;
        // A 90-degree yaw sends the high -Z end to -X. Sample both ends.
        for (x, expected_y) in [(104.0, 5.5), (116.0, 2.5)] {
            let ray = Ray::new(point![x, 20.0, -80.0], vector![0.0, -1.0, 0.0]);
            let hit = collider.shape().cast_ray(collider.position(), &ray, 30.0, true).unwrap();
            assert!((20.0 - hit - expected_y).abs() < 0.001);
        }
    }
    #[test]
    fn rejects_bad_ids_dimensions_and_maps_before_spawning() {
        let mut doc = sample(); assert!(doc.validate("another").is_err());
        doc.objects.push(doc.objects[0].clone()); assert!(doc.validate("test").is_err());
        doc.objects.pop(); doc.objects[0].size[0] = f32::NAN; assert!(doc.validate("test").is_err());
    }
    #[test]
    fn decorative_parts_never_create_physics() {
        let mut doc = sample(); doc.objects[0].parts[0].solid = false;
        let mut bodies = RigidBodySet::new(); let mut colliders = ColliderSet::new();
        assert!(doc.spawn(&mut bodies, &mut colliders, [0.0; 3], InteractionGroups::all()).is_empty());
        assert!(colliders.is_empty());
    }
    #[test]
    fn frontend_garage_fixture_keeps_its_drive_through_opening() {
        let mut doc: AuthoredLayout = serde_json::from_str(include_str!("../../../docs/examples/world-builder.layout.json")).unwrap();
        doc.validate("streaming_endless_city").unwrap();
        let garage = doc.objects.iter().find(|o| o.piece == "garage").unwrap().clone();
        doc.objects = vec![garage.clone()];
        let mut bodies = RigidBodySet::new(); let mut colliders = ColliderSet::new();
        doc.spawn(&mut bodies, &mut colliders, [0.0; 3], InteractionGroups::all());
        assert_eq!(colliders.len(), 7);
        let pose = Isometry::new(vector![garage.position[0], garage.position[1], garage.position[2]], vector![0.0, garage.yaw.to_radians(), 0.0]);
        for (x, should_hit) in [(0.0, false), (5.76, true)] {
            let ray = Ray::new(pose * point![x, 2.0, 15.0], pose.rotation * vector![0.0, 0.0, -1.0]);
            let hit = colliders.iter().any(|(_, c)| c.shape().cast_ray(c.position(), &ray, 20.0, true).is_some());
            assert_eq!(hit, should_hit, "garage entrance at local x={x}");
        }
    }
}
