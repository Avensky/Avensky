//! Opt-in regional normal-room provider. File bytes and private prefab definitions
//! belong to this room only. The server owns the physical bodies and residency.
use super::circuit_mixed::{Catalog, Key, MixedRing, Scene};
use super::road_colliders::RoadAsset;
use super::strand_residency::{StopBounds, sweep};
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use rapier3d::prelude::*;
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::File,
    io::Read,
    path::{Path, PathBuf},
    sync::Arc,
};

mod palm;
mod crossing;
mod teleport;
mod ib_shore;
mod ib_workshops;
mod street_ground;
mod ib_eighth;
mod cays_bay;
mod strand_furniture;
#[cfg(test)]
mod logan_crossing;
pub(crate) use teleport::drop_pose;
mod work_fleet;
pub(crate) use work_fleet::{palm_vehicle, palm_vehicle_config, work_fleet_configured};
use work_fleet::footprint;

type Keys = BTreeSet<Key>;
type Result<T> = std::result::Result<T, String>;
const FRAME: [f64; 2] = [484724.3651178514, -3619815.3866035114];
const TRIAL_SPEED: f32 = 3.0;
const REQUIRED_PARKING_BAYS: [&str; 2] = ["residence-logan-home-bay", "residence-imperial-beach-bay"];
// The stock BRZ is the fastest supported vehicle. Work vehicles keep their
// individual gearing and have a separate launch on the installed Palm road.
const RACE_SPEED: f32 = crate::vehicle_setup::BRZ.max_speed;
const POINT_LOMA_GRID: [f32; 4] = [-6380.15897, 24.56686, -2298.46397, 2.4916];
const RACE_MANIFEST: &str = "46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf";

const POINT_LOMA_MANIFEST: &str = "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f";

fn race_enabled(approved: &str, request: Option<&str>) -> bool {
    matches!(approved, RACE_MANIFEST | POINT_LOMA_MANIFEST) && request == Some(approved)
}
pub(crate) fn configured() -> Result<Option<(PathBuf, String)>> {
    match (
        std::env::var_os("AVENLAB_STAGING_MIXED_DIR"),
        std::env::var_os("AVENLAB_STAGING_MIXED_SHA256"),
    ) {
        (None, None) => Ok(None),
        (Some(dir), Some(hash)) if !dir.is_empty() => Ok(Some((
            dir.into(),
            hash.into_string()
                .map_err(|_| "Invalid candidate revision")?,
        ))),
        _ => Err(
            "Configure the mixed room directory and its approved manifest SHA-256 together.".into(),
        ),
    }
}
fn digest(s: &str) -> Result<[u8; 32]> {
    if s.len() != 64
        || !s
            .bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
    {
        return Err("Invalid SHA-256 revision".into());
    }
    let mut out = [0; 32];
    for (i, n) in out.iter_mut().enumerate() {
        *n =
            u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).map_err(|_| "Invalid SHA-256 revision")?;
    }
    Ok(out)
}
fn pinned(dir: &Path, name: &str, hash: &str, limit: u64) -> Result<Vec<u8>> {
    let expected = digest(hash)?;
    let mut bytes = Vec::new();
    File::open(dir.join(name))
        .and_then(|f| f.take(limit + 1).read_to_end(&mut bytes))
        .map_err(|_| format!("Cannot read mixed candidate {name}"))?;
    if bytes.len() as u64 > limit || <[u8; 32]>::from(Sha256::digest(&bytes)) != expected {
        return Err(format!("Mixed candidate {name} revision mismatch"));
    }
    Ok(bytes)
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    format: String,
    version: u32,
    map_id: String,
    collision_sha256: String,
    document_sha256: String,
    prefabs_sha256: String,
    frame: [f64; 2],
}
#[derive(Deserialize)]
struct Prefabs {
    assets: Vec<RoadAsset>,
}
fn bind_prefabs(
    layout: &mut super::authored_layout::AuthoredLayout,
    manifest: Prefabs,
) -> Result<()> {
    let mut assets = BTreeMap::new();
    for asset in manifest.assets {
        if asset.lods.is_empty()
            || digest(&asset.lods[0].sha256).is_err()
            || !asset.size.iter().all(|v| v.is_finite() && *v > 0.)
            || asset.colliders.is_empty()
            || asset.colliders.iter().any(|m| {
                m.vertices.len() < 3
                    || m.indices.is_empty()
                    || m.vertices
                        .iter()
                        .flatten()
                        .any(|v| !v.is_finite() || v.abs() > 100_000.)
                    || m.indices
                        .iter()
                        .flatten()
                        .any(|&i| i as usize >= m.vertices.len())
            })
        {
            return Err("Invalid private structural asset".into());
        }
        if assets.insert(asset.id.clone(), Arc::new(asset)).is_some() {
            return Err("Duplicate private structural asset".into());
        }
    }
    let mut used = BTreeSet::new();
    for object in &mut layout.objects {
        let Some(model) = &mut object.model else {
            continue;
        };
        if let Some(asset) = assets.get(&model.asset) {
            if model.source_sha256 != asset.lods[0].sha256 {
                return Err("Conflicting private structural binding".into());
            }
            used.insert(model.asset.clone());
            model.room_asset = Some(Arc::clone(asset));
        }
    }
    if used.len() != assets.len() {
        return Err("Unused private structural definition".into());
    }
    Ok(())
}
fn pages(x: f32, z: f32, vx: f32, vz: f32) -> Option<Keys> {
    body_pages(x, z, vx, vz, 3.05)
}
// A walker is a capsule, not a vehicle. StopBounds enforces a 3.01 m
// minimum chassis radius. Sweep the upright footprint directly and use
// the larger car-sized window only to prefetch nearby walkable ground.
fn walker_pages(x: f32, z: f32) -> Option<Keys> {
    let center = [FRAME[0] + f64::from(x) + 0.25, -FRAME[1] - f64::from(z) - 0.25];
    sweep(center, center, f64::from(crate::hub::REGIONAL_RADIUS) + 0.24)
}
fn body_pages(x: f32, z: f32, vx: f32, vz: f32, radius: f64) -> Option<Keys> {
    // StopBounds uses quarter-metre sample centres. AVMIX stores the
    // south-west sample boundary offsets instead of the survey origin.
    let position = [
        FRAME[0] + f64::from(x) + 0.25,
        -FRAME[1] - f64::from(z) - 0.25,
    ];
    StopBounds {
        radius,
        delay: 0.30 + 1. / 60.,
        accel: 2.,
        brake: 6.,
    }
    .required(position, position, [vx.into(), vz.into()])
}

// Load the next tick's footprint in every direction and a braking corridor
// along the current velocity. Recompute before each step as steering changes.
// Every moving car must have a verified reaction and braking corridor.
fn race_pages(x: f32, z: f32, vx: f32, vz: f32) -> Option<Keys> {
    race_window(x, z, vx, vz, true, 3.05)
}
fn race_window(x: f32, z: f32, vx: f32, vz: f32, include_braking: bool, footprint: f64) -> Option<Keys> {
    let start = [FRAME[0] + f64::from(x) + 0.25, -FRAME[1] - f64::from(z) - 0.25];
    let dt = f64::from(SIMULATION_DT);
    // An extra 15 cm encloses the zero-speed StopBounds margin (~13.4 cm).
    let (east, north) = (f64::from(vx), -f64::from(vz));
    let speed = east.hypot(north);
    if !speed.is_finite() || speed > f64::from(RACE_SPEED) + 0.001 {
        return None;
    }
    // Retain the legacy margin at low speed. At freeway speed account for
    // the full distance the body can travel during the next simulation tick.
    let radius = footprint + 0.15 + speed.max(20.0) * dt + 0.05;
    let mut keys = sweep(start, start, radius)?;
    if speed < 0.001 {
        return Some(keys);
    }
    let delay = 0.30 + dt;
    let peak = speed + 2.0 * delay;
    let reaction = delay * (speed + peak) * 0.5;
    let distance = if include_braking {
        reaction + peak * peak / 12.0
    } else {
        reaction
    };
    let segments = (distance / 8.0).ceil() as usize;
    let mut previous = start;
    for i in 1..=segments {
        let factor = distance * i as f64 / (segments as f64 * speed);
        let next = [start[0] + east * factor, start[1] + north * factor];
        // sweep covers the segment's axis-aligned box. On a diagonal its
        // corners can touch tiles the moving footprint never enters. The
        // remaining separating axis is perpendicular to travel. Project the
        // 10 m tile and the full square footprint, rounding out by 1 mm.
        keys.extend(sweep(previous, next, radius)?.into_iter().filter(|&(e, n)| {
            let dx = f64::from(e) + 5. - (start[0] - 0.25);
            let dn = f64::from(n) - 5. - (start[1] + 0.25);
            (dx * north - dn * east).abs() <= (radius + 5.001) * (east.abs() + north.abs())
        }));
        if keys.len() > super::circuit_mixed::BRAKING_KEYS {
            return None;
        }
        previous = next;
    }
    Some(keys)
}
#[derive(serde::Serialize)]
struct StreetStop {
    id: String,
    x: f32,
    #[serde(skip)]
    y: f32,
    z: f32,
}

fn at_pump(p: Vector<f32>, [x, y, z]: [f32; 3]) -> bool {
    (p.x - x).hypot(p.z - z) <= 12. && (p.y - y).abs() < 2.
}

const LOGAN_STREET: [f32; 4] = [2964., 29.86, 1644., -std::f32::consts::FRAC_PI_2];

pub(crate) struct MixedRoom {
    stops: Vec<StreetStop>,
    ring: MixedRing,
    structures: Vec<(ColliderHandle, Collider, Isometry<f32>)>,
    pins: Keys,
    active: Keys,
    manifest: String,
    race: bool,
    collision: String,
    tiles: usize,
    reserve: usize,
    previous: BTreeMap<String, Isometry<f32>>,
    supported: BTreeMap<String, (RigidBodyHandle, Isometry<f32>)>,
    palm_hold: Option<(RigidBodyHandle, Vector<f32>)>,
    halted: bool,
}
pub(crate) fn open(dir: &Path, approved: &str) -> Result<(PhysicsWorld, MixedRoom)> {
    let m: Manifest = serde_json::from_slice(&pinned(dir, "manifest.json", approved, 16 * 1024)?)
        .map_err(|e| e.to_string())?;
    if m.format != "avensky-regional-mixed-room"
        || m.version != 1
        || m.map_id != "binational_practice"
        || m.frame != FRAME
    {
        return Err("Unsupported regional mixed manifest or coordinate frame".into());
    }
    let mut file: super::block_colliders::BlockColliderFile =
        serde_json::from_slice(&pinned(dir, "world.json", &m.document_sha256, 32 << 20)?)
            .map_err(|e| e.to_string())?;
    if file.map_id != m.map_id || file.regional_manifest.is_some() {
        return Err("Invalid mixed candidate regional document".into());
    }
    let layout = file
        .authored_layout
        .as_mut()
        .ok_or("Missing candidate layout")?;
    // The private authored document is an overlay on an explicitly empty base.
    // Select standalone behavior for this effective map so the normal renderer
    // and validator do not request a compressed stock terrain underneath it.
    if !layout.replaces_base()
        && file.roads.is_empty()
        && file.buildings.is_empty()
        && file.visuals.is_empty()
    {
        layout.base = super::authored_layout::LayoutBase::Replace;
    }
    if !layout.replaces_base() || layout.repeat || layout.ground {
        return Err(
            "Mixed candidate requires a single non-repeating layout without a fallback floor"
                .into(),
        );
    }
    let prefabs: Prefabs =
        serde_json::from_slice(&pinned(dir, "prefabs.json", &m.prefabs_sha256, 32 << 20)?)
            .map_err(|e| e.to_string())?;
    bind_prefabs(layout, prefabs)?;
    let race = race_enabled(approved, std::env::var("AVENLAB_STAGING_RACE_SHA256").ok().as_deref());
    let frontages = layout.objects.iter()
        .filter(|o| race && !o.solid && o.piece == "lane-paint"
            && o.id.starts_with("civic-") && o.id.ends_with("-frontage"))
        .map(|o| (o.id.clone(), o.position)).collect::<Vec<_>>();
    let mut pads = Vec::new();
    for marker_id in REQUIRED_PARKING_BAYS {
        let mut matches = layout
            .objects
            .iter()
            .filter(|o| o.id == marker_id && o.piece == "parking-bay" && !o.solid);
        let marker = matches.next().ok_or("Missing residential marker")?;
        if matches.next().is_some() {
            return Err("Duplicate residential marker".into());
        }
        pads.push([
            marker.position[0],
            marker.position[1] - 0.003,
            marker.position[2],
        ]);
    }
    for team in [&file.team_spawns.red, &file.team_spawns.blue] {
        let [marker] = team.as_slice() else {
            return Err("Mixed trial requires one spawn per team".into());
        };
        let [x, z] = marker.world_xz(file.cell);
        pads.push([
            x,
            marker.surface_y.ok_or("Spawn requires measured surface")?,
            z,
        ]);
    }
    let mut pins = Keys::new();
    for [x, _, z] in &pads {
        pins.extend(pages(*x, *z, 0., 0.).ok_or("Invalid candidate anchors")?);
    }
    let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
    let bytes = pinned(dir, "collision.bin", &m.collision_sha256, 192 << 20)?;
    let mut catalog = Catalog::decode_paged(
        &bytes,
        digest(&m.collision_sha256)?,
        groups,
        crate::loose_surface::Surface::Dirt as u128,
        crate::weather::pavement::PAVEMENT_TAG,
    )
    .map_err(str::to_owned)?;
    if catalog.frame() != m.frame {
        return Err("Native mixed frame mismatch".into());
    }
    drop(bytes);
    if race && approved == POINT_LOMA_MANIFEST {
        palm::install(&mut catalog)?;
        crossing::install(&mut catalog, groups)?;
        street_ground::install(&mut catalog, groups)?;
        ib_shore::install(&mut catalog, groups)?;
        ib_workshops::floors(&mut catalog,groups)?;
        ib_eighth::install(&mut catalog, groups)?;
        cays_bay::install(&mut catalog, groups)?;
    }
    let tiles = catalog.tile_count();
    let mut world = PhysicsWorld::from_editor_document(file).map_err(|e| e.to_string())?;
    let furniture = if race && approved == POINT_LOMA_MANIFEST {
        crossing::structures(&mut world, groups);
        ib_workshops::structures(&mut world,groups)?;
        strand_furniture::install(&mut world, groups)
    } else { 0 };
    // Count the actual static geometry (a primitive consumes one inventory
    // slot, a triangle mesh consumes its face count) plus eight slots per admitted vehicle.
    let reserve = world
        .colliders
        .iter()
        .map(|(_, c)| c.shape().as_trimesh().map_or(1, |m| m.num_triangles()))
        .sum::<usize>()
        + furniture
        + 8 * if race { super::circuit_mixed::FREE_DRIVE_DRIVERS } else { 2 };
    let mut structures = Vec::new();
    for (handle, collider) in world.colliders.iter() {
        let body = collider
            .parent()
            .and_then(|h| world.bodies.get(h))
            .ok_or("Unbound structural collider")?;
        if !body.is_fixed() || collider.is_sensor() || !collider.is_enabled() {
            return Err("Invalid structural collider".into());
        }
        structures.push((handle, collider.clone(), *body.position()));
    }
    let stops = frontages.into_iter().filter_map(|(id, marker)| {
        let [x, y, z] = catalog.street_stop(marker)?;
        Some(StreetStop { id, x, y, z })
    }).collect();
    let mut room = MixedRoom {
        stops,
        structures,
        ring: MixedRing::new(catalog),
        pins: pins.clone(),
        active: Keys::new(),
        manifest: approved.to_owned(),
        race,
        collision: m.collision_sha256,
        tiles,
        reserve,
        previous: BTreeMap::new(),
        supported: BTreeMap::new(),
        palm_hold: None,
        halted: false,
    };
    if race { room.ring.enable_free_drive(); }
    room.swap(&mut world, &pins)?;
    for [x, y, z] in pads {
        let ray = Ray::new(point![x, y + 0.4, z], -Vector::y());
        let supported = world
            .query_pipeline
            .cast_ray_and_get_normal(
                &world.bodies,
                &world.colliders,
                &ray,
                0.8,
                true,
                QueryFilter::only_fixed(),
            )
            .is_some_and(|(_, h)| h.normal.y > 0.7 && (h.time_of_impact - 0.4).abs() < 0.3);
        if !supported {
            return Err("Candidate anchor lacks native surface support".into());
        }
    }
    world.native_mixed_ground = true;
    Ok((world, room))
}
impl MixedRoom {
    fn speed_limit(&self) -> f32 {
        if self.race { RACE_SPEED } else { TRIAL_SPEED }
    }

    fn swap(&mut self, w: &mut PhysicsWorld, keys: &Keys) -> Result<()> {
        let mut scene = Scene {
            bodies: &mut w.bodies,
            colliders: &mut w.colliders,
            islands: &mut w.island_manager,
            query: &mut w.query_pipeline,
        };
        self.ring
            .sync_room(&mut scene, keys, self.reserve)
            .map_err(str::to_owned)?;
        self.active = self.ring.resident();
        Ok(())
    }
    pub(crate) fn road_overview(&self) -> Option<&(u8, String)> {
        if self.halted { return None; }
        self.ring.road_overview()
    }
    pub(crate) fn walkable(&self) -> bool {
        self.race && !self.halted && self.manifest == POINT_LOMA_MANIFEST
    }

    pub(crate) fn installation(&self) -> Value {
        let mut receipt = json!({"source":"regional_mixed","manifest_sha256":self.manifest,"collision_sha256":self.collision,"reviewed_cells":self.tiles,
            "resident_cells":self.active.len(),"halted":self.halted,"speed_limit_mps":self.speed_limit()});
        if self.race && !self.halted {
            receipt["civic_stops"] = json!(self.stops);
            if self.manifest == POINT_LOMA_MANIFEST {
                receipt["exit_5a"] = json!(true);
                receipt["street_ground"] = json!(1);
                receipt["cays_bay_repair"] = json!(2);
                receipt["strand_furniture"] = json!(1);
                receipt["ib_ground"] = json!(1);
                receipt["ib_eighth"] = json!(1);
                receipt["palm_crossing"] = json!(1);
                receipt["palm_avenue"] = json!(2);
                receipt["palm_north"] = json!(1);
                receipt["palm_west"] = json!(1);
                receipt["palm_rainbow"] = json!(1);
                receipt["palm_streets"] = json!(1);
                receipt["palm_exit4"] = json!(1);
                receipt["palm_bend_points"] = teleport::bend_points();
                receipt["ib_shore_roads"] = json!(1);
                receipt["ib_workshops"] = json!(1);
                receipt["palm_station"] = json!(1);
                receipt["palm_station_point"] = teleport::station_point();
                receipt["baja_trail"] = json!(1);
                receipt["palm_teleports"] = teleport::points();
                receipt["palm_fleet_teleport"] = json!(1);
                receipt["palm_foot_teleport"] = json!(1);
                if let Some(site) = teleport::launch_point() {
                    receipt["palm_launch"] = site;
                }
                receipt["point_loma_start"] = json!([POINT_LOMA_GRID[0], POINT_LOMA_GRID[2]]);
            }
        }
        receipt
    }
    fn check_driver_slot(&self, count: usize) -> Result<()> {
        if self.halted {
            return Err("Regional driving is paused.".into());
        }
        let limit = if self.race { super::circuit_mixed::FREE_DRIVE_DRIVERS } else { 2 };
        if count >= limit {
            return Err(format!("All {limit} regional vehicle slots are occupied. Wait for a driver to leave."));
        }
        Ok(())
    }
    pub(crate) fn admit_vehicle(&self, model: &str, count: usize) -> Result<()> {
        if model != "brz" {
            return Err("This starting position requires a BRZ.".into());
        }
        self.check_driver_slot(count)
    }
    // Public street just west of the family driveway. Load only the verified
    // street on this release, with the entire other driver's window intact.
    // No entitlement to the private bay or a caller-provided pose is needed.
    pub(crate) fn logan_street(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str,
        config: crate::vehicle_state::VehicleConfig,
    ) -> Option<RigidBodyHandle> {
        if !self.race || self.manifest != POINT_LOMA_MANIFEST || self.halted
            || model != "brz" || w.active_map_id() != Some("binational_practice")
            || !self.valid_structures(w)
        {
            return None;
        }
        self.street_departure(w, id, model, team, LOGAN_STREET, config)
    }
    fn street_departure(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str, street: [f32; 4],
        config: crate::vehicle_state::VehicleConfig,
    ) -> Option<RigidBodyHandle> {
        for car in w.vehicles.values() {
            let body = w.bodies.get(car.body)?;
            let p = body.translation();
            let speed = body.linvel().norm();
            if (p.x - street[0]).hypot(p.z - street[2]) < 12. + speed * 2. + speed * speed / 12. {
                return None;
            }
        }
        let mut wanted = self.active.clone();
        wanted.extend(race_pages(street[0], street[2], 0., 0.)?);
        if !self.ring.room_fits(&wanted, self.reserve) { return None; }
        self.swap(w, &wanted).ok()?;
        w.spawn_vehicle_at_site(id.into(), model, team, config, None, Some(street)).ok()
    }

    pub(crate) fn spawn_point_loma(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str,
    ) -> Result<RigidBodyHandle> {
        self.spawn_staging_grid(w, id, model, team, POINT_LOMA_GRID)
    }
    pub(crate) fn spawn_exit_5a(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str, inside: bool,
    ) -> Result<RigidBodyHandle> {
        self.spawn_staging_grid(w, id, model, team, palm::grid(inside))
    }
    pub(crate) fn spawn_palm_north(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str, left: bool,
    ) -> Result<RigidBodyHandle> {
        self.spawn_staging_grid(w, id, model, team, palm::north_grid(left))
    }
    pub(crate) fn spawn_palm_avenue(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str, west: bool,
    ) -> Result<RigidBodyHandle> {
        self.spawn_staging_grid(w, id, model, team, palm::avenue_grid(west))
    }
    pub(crate) fn spawn_palm_flyover(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str, left: bool,
    ) -> Result<RigidBodyHandle> {
        self.spawn_staging_grid(w, id, model, team, palm::flyover_grid(left))
    }
    fn spawn_staging_grid(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str, grid: [f32; 4],
    ) -> Result<RigidBodyHandle> {
        // Only a named start on the verified collision revision.
        if !self.race || self.manifest != POINT_LOMA_MANIFEST || self.halted
            || model != "brz" || !w.vehicles.is_empty() || w.active_map_id() != Some("binational_practice")
            || !self.valid_structures(w)
        {
            return Err("This start needs the pinned race room with an empty grid.".into());
        }
        let config = crate::vehicle_setup::config_for_vehicle(model).ok_or("Unknown vehicle.")?;
        let mut wanted = self.pins.clone();
        wanted.extend(race_pages(grid[0], grid[2], 0., 0.).ok_or("Invalid staging grid.")?);
        // Normal residency takes over before the first physics step, including on reset.
        self.swap(w, &wanted)?;
        w.spawn_vehicle_at_site(id.into(), model, team, config, None, Some(grid))
    }
    fn stop(w: &mut PhysicsWorld, id: &str) {
        crate::hub::park(w, id);
        if let Some(v) = w.vehicles.get(id)
            && let Some(b) = w.bodies.get_mut(v.body)
        {
            b.set_linvel(Vector::zeros(), true);
            b.set_angvel(Vector::zeros(), true);
            if let Some(&h) = w.semis.get(&v.body) {
                w.bodies[h].set_linvel(Vector::zeros(), true);
                w.bodies[h].set_angvel(Vector::zeros(), true);
            }
        }
    }
    fn valid_structures(&self, w: &PhysicsWorld) -> bool {
        if self.structures.iter().any(|(handle, shape, pose)| {
            w.colliders.get(*handle).is_none_or(|live| {
                !super::strand_live::identical(live, shape)
                    || live
                        .parent()
                        .and_then(|p| w.bodies.get(p))
                        .is_none_or(|b| !b.is_fixed() || b.position() != pose)
            })
        }) {
            return false;
        }
        let vehicles = w
            .vehicles
            .values()
            .flat_map(|v| std::iter::once(v.body).chain(w.semi_body(v.body)))
            .filter_map(|h| w.bodies.get(h))
            .map(|b| b.colliders().len())
            .sum::<usize>();
        w.colliders.len() == self.structures.len() + self.ring.live_collider_count() + vehicles
    }

    // An unreviewed outer tile or a full changeover budget used to park both
    // cars immediately. Keep every occupied cell and reserve each driver's
    // reaction distance at their original speed before granting extra range.
    // BTreeMap order makes a shared budget independent of hash iteration.
    fn retry_race_window(&mut self, w: &mut PhysicsWorld, occupied: &Keys) -> bool {
        let mut wanted = occupied.clone();
        let mut drivers = Vec::new();
        for (id, pose) in &self.previous {
            let handle = w.vehicles[id].body;
            let p = pose.translation.vector;
            let v = *w.bodies[handle].linvel();
            let radius = footprint(&w.vehicles[id].config);
            let Some(mut immediate) = race_window(p.x, p.z, v.x, v.z, false, radius) else {
                return false;
            };
            immediate.extend(wanted.iter().copied());
            if self.ring.room_fits(&immediate, self.reserve) {
                wanted = immediate;
                drivers.push((id, handle, p, v, radius));
            } else if v.x.hypot(v.z) <= 0.5
                && let Some(mut crawl) = body_pages(p.x, p.z, v.x, v.z, radius)
                && {
                    // At rest the fast-road prefetch margin can extend 40 cm
                    // past the installed edge even when the car can turn back.
                    // Require the full all-directions reaction + braking sweep
                    // used by the trial at this speed, including both drivers.
                    crawl.extend(wanted.iter().copied());
                    self.ring.room_fits(&crawl, self.reserve)
                }
            {
                wanted = crawl;
            } else {
                // Missing support now or before we could react is a hard stop.
                Self::stop(w, id);
            }
        }
        for (id, handle, p, mut v, radius) in drivers {
            let candidate = |fraction: f32| {
                let mut keys = race_window(p.x, p.z, v.x * fraction, v.z * fraction, true, radius)?;
                keys.extend(wanted.iter().copied());
                self.ring.room_fits(&keys, self.reserve).then_some(keys)
            };
            if let Some(full) = candidate(1.) {
                wanted = full;
                continue;
            }
            // Never truncate the corridor for a moving car. Limit horizontal
            // speed to one with a fully admissible braking path (<0.04 m/s
            // resolution at the race cap). Leave steering and suspension alone.
            let (mut low, mut high) = (0., 1.);
            let mut best = None;
            for _ in 0..11 {
                let fraction = (low + high) * 0.5;
                if let Some(keys) = candidate(fraction) {
                    low = fraction;
                    best = Some(keys);
                } else {
                    high = fraction;
                }
            }
            if let Some(keys) = best {
                wanted = keys;
                v.x *= low;
                v.z *= low;
                w.bodies[handle].set_linvel(v, true);
            } else {
                Self::stop(w, id);
            }
        }
        self.swap(w, &wanted).is_ok()
    }

    #[cfg(test)]
    pub(crate) fn before_step(&mut self, w: &mut PhysicsWorld) -> bool {
        self.before_step_with_walkers(w, std::iter::empty())
    }

    pub(crate) fn before_step_with_walkers(
        &mut self, w: &mut PhysicsWorld, walkers: impl Iterator<Item = [f32; 3]>,
    ) -> bool {
        if !self.valid_structures(w) {
            self.halted = true;
        }
        if self.halted {
            return false;
        }
        self.hold_palm_brake(w);
        self.previous.clear();
        self.supported.retain(|id, (handle, pose)| {
            w.vehicles.get(id).is_some_and(|v| v.body == *handle)
                && w.bodies.get(*handle).is_some_and(|b|
                    (*b.translation() - pose.translation.vector).norm() <= 2.5)
        });
        let mut occupied = self.pins.clone();
        // Retain the parked body's entire window and independently cover
        // each standing capsule plus its next supported step.
        let mut wanted = self.pins.clone();
        // The detached van remains an occupied obstacle even when its owner
        // drives out of the original streaming window.
        for parked in w.parked_semis.values() {
            let p = w.bodies[parked.body].translation();
            let Some(keys) = body_pages(p.x, p.z, 0., 0., parked.radius) else {
                self.halted = true;
                return false;
            };
            occupied.extend(keys.iter().copied());
            wanted.extend(keys);
        }
        for [x, _, z] in walkers {
            if let Some(keys) = walker_pages(x, z) {
                occupied.extend(keys);
            }
            if let Some(keys) = pages(x, z, 0., 0.) {
                wanted.extend(keys);
            }
        }
        let speed_limit = self.speed_limit();
        for (id, v) in &w.vehicles {
            let Some(body) = w.bodies.get_mut(v.body) else {
                self.halted = true;
                return false;
            };
            let p = *body.translation();
            let mut vel = *body.linvel();
            if !p.iter().chain(vel.iter()).all(|v| v.is_finite()) {
                self.halted = true;
                return false;
            }
            let radius = footprint(&v.config);
            let speed_limit = speed_limit.min(v.config.max_speed);
            let speed = vel.x.hypot(vel.z);
            if speed > speed_limit {
                vel.x *= speed_limit / speed;
                vel.z *= speed_limit / speed;
                body.set_linvel(vel, true);
            }
            self.previous.insert(id.clone(), *body.position());
            let Some(at) = body_pages(p.x, p.z, 0., 0., radius) else {
                self.halted = true;
                return false;
            };
            occupied.extend(at);
            let projected = if self.race {
                race_window(p.x, p.z, vel.x, vel.z, true, radius)
            } else {
                pages(p.x, p.z, vel.x, vel.z)
            };
            let Some(next) = projected else {
                self.halted = true;
                return false;
            };
            wanted.extend(next);
        }
        if self.swap(w, &wanted).is_err() {
            // Only retry a range/budget refusal. Failed cooking or invalid
            // live bindings still take the original fail-closed path.
            if self.race
                && !self.ring.room_fits(&wanted, self.reserve)
                && self.retry_race_window(w, &occupied)
            {
                return true;
            }
            let ids: Vec<_> = w.vehicles.keys().cloned().collect();
            for id in ids {
                Self::stop(w, &id);
            }
            if self.swap(w, &occupied).is_err() {
                self.halted = true;
                return false;
            }
        }
        true
    }
    pub(crate) fn walker_ready(&self, [x, _, z]: [f32; 3]) -> bool {
        self.walkable() && walker_pages(x, z).is_some_and(|keys| keys.is_subset(&self.active))
    }

    pub(crate) fn recovery_ready(&self, p: Vector<f32>) -> bool {
        self.race && !self.halted
            && race_pages(p.x, p.z, 0., 0.).is_some_and(|ks| ks.is_subset(&self.active))
    }

    // A second wheel over a real void can strand the car in a tilted pose.
    // Only retrace the immediately preceding supported part of this drive.
    // An occupied street, another deck, or an unloaded tile is never eligible.
    fn supported_return(
        &self, w: &PhysicsWorld, id: &str, from: Isometry<f32>,
    ) -> Option<Isometry<f32>> {
        let &(handle, to) = self.supported.get(id)?;
        let v = w.vehicles.get(id)?;
        let delta = from.translation.vector - to.translation.vector;
        if handle != v.body || v.carried_by.is_some() || v.yard_custody
            || delta.norm() > 2.5 || delta.y.abs() > 0.5
            || from.rotation.angle_to(&to.rotation) > 0.45
            || !self.recovery_ready(to.translation.vector)
            || !race_window(to.translation.x, to.translation.z, 0., 0., true, footprint(&v.config))
                .is_some_and(|ks| ks.is_subset(&self.active))
            || wheel_support(w, v.config, to).nearby != v.config.wheels
            || !w.vehicle_pose_clear(handle, v.config, to)
        {
            return None;
        }
        let [cx, cy, cz] = v.config.chassis_com_offset;
        let hull = crate::road_hulls::shape(&v.config);
        let path = to * Isometry::translation(cx, cy, cz);
        let own_deck = w.semis.get(&handle).copied();
        let external = |_: ColliderHandle, c: &Collider| own_deck.is_none() || c.parent() != own_deck;
        let clear = w.query_pipeline.cast_shape(
            &w.bodies, &w.colliders, &path, &delta, &*hull,
            rapier3d::parry::query::ShapeCastOptions {
                max_time_of_impact: 1., ..Default::default()
            },
            QueryFilter::default().exclude_sensors().exclude_rigid_body(handle)
                .predicate(&external).groups(crate::physics::vehicle_collision_groups(false)),
        ).is_none();
        clear.then_some(to)
    }
    pub(crate) fn after_step(&mut self, w: &mut PhysicsWorld) {
        let max_step = if self.race { RACE_SPEED * SIMULATION_DT + 0.05 } else { 0.25 };
        for (id, old) in &self.previous {
            let Some(v) = w.vehicles.get(id) else {
                continue;
            };
            let Some(body) = w.bodies.get(v.body) else {
                self.halted = true;
                return;
            };
            let p = *body.translation();
            let in_bounds = p.iter().all(|v| v.is_finite())
                && (p.x - old.translation.x).hypot(p.z - old.translation.z) <= max_step
                && body_pages(p.x, p.z, 0., 0., footprint(&v.config)).is_some_and(|ks| ks.is_subset(&self.active));
            if !in_bounds {
                w.relocate_vehicle(id, *old);
                Self::stop(w, id);
                continue;
            }
            let pose = *body.position();
            let trailer = w.semis.get(&v.body).map(|&h| *w.bodies[h].position());
            let mut moving = v.config;
            if w.parked_semis.contains_key(&v.body) { moving.wheels = 4; }
            let support = mounted_support(w, moving, pose, trailer);
            let upright = (pose.rotation * Vector::y()).y >= 0.85;
            // One unloaded corner on a driveway edge must not reset driver
            // input every tick. Leave that wheel in droop and the remaining hubs
            // entirely under the real tire solver. The trial remains strict.
            // Longer projections are only a streaming guard for the
            // installed jump ribbon. Never feed them into contact forces,
            // recovery positions, fuel stops or pavement admission.
            let required = moving.wheels;
            if support.fixed < required && !(self.race && upright && (support.nearby + 1 >= required
                || crossing::supported_jump(&self.ring, w, v.config, pose))) {
                let back = self.supported_return(w, id, *old).unwrap_or(*old);
                w.relocate_vehicle(id, back);
                Self::stop(w, id);
                continue;
            }
            if self.race && upright && support.nearby == required {
                self.supported.insert(id.clone(), (v.body, pose));
            }
            // Match the 3 L/s stop-only fuel service used at authored bays.
            // A pit stop never resets wear, heat, boost, gear or ignition.
            if !self.race || body.linvel().norm() > 0.5 || v.yard_custody
                || v.carried_by.is_some() || w.is_defeated(id) { continue; }
            let [x, y, z, _] = POINT_LOMA_GRID;
            let grid = self.manifest == POINT_LOMA_MANIFEST && at_pump(p, [x, y, z]);
            if grid || self.stops.iter().any(|s| s.id.ends_with("-fuel-frontage")
                && at_pump(p, [s.x, s.y, s.z]))
            {
                let car = w.vehicles.get_mut(id).unwrap();
                let before = car.powertrain.fuel_liters;
                let after = (before + 3. * SIMULATION_DT).min(car.config.resources.fuel_capacity_liters);
                car.powertrain.fuel_liters = after;
                if let Some(health) = w.vehicle_health.get_mut(id) {
                    health.stats.gain_fuel(after - before);
                }
            }
        }
    }
}
// Keep the vertical safety rays separate from the suspension. They
// validate streamed support and must never push a tire up or create traction.
#[derive(Default)]
struct WheelSupport {
    fixed: usize,
    nearby: usize,
    pavement: usize,
}

pub(crate) fn native_pavement(c: &Collider) -> bool {
    c.parent().is_none() && c.user_data == crate::weather::pavement::PAVEMENT_TAG
        && c.shape().as_trimesh().is_some()
}

pub(crate) fn paved_wheels(
    w: &PhysicsWorld, c: crate::vehicle_state::VehicleConfig, pose: Isometry<f32>,
) -> usize {
    if !w.native_mixed_ground || (pose.rotation * Vector::y()).y < 0.85 {
        return 0;
    }
    wheel_support(w, c, pose).pavement
}

fn support_distance(c: crate::vehicle_state::VehicleConfig) -> f32 {
    0.35 + c.wheel_radius + c.suspension_rest_length
        + c.suspension_max_length - c.suspension_sag
}

fn wheel_support(
    w: &PhysicsWorld,
    c: crate::vehicle_state::VehicleConfig,
    pose: Isometry<f32>,
) -> WheelSupport {
    mounted_support(w, c, pose, None)
}

fn mounted_support(
    w: &PhysicsWorld,
    c: crate::vehicle_state::VehicleConfig,
    pose: Isometry<Real>,
    trailer: Option<Isometry<Real>>,
) -> WheelSupport {
    use crate::loose_surface::Surface;
    let mut result = WheelSupport::default();
    let road_distance = support_distance(c);
    for (i, (x, z)) in c.support_mounts().enumerate() {
        let frame = if c.trailer_mount(i) { trailer.unwrap_or(pose) } else { pose };
        let p = frame * point![x, c.wheel_y, z];
        let ray = Ray::new(point![p.x, p.y + 0.35, p.z], -Vector::y());
        let Some((handle, hit)) = w.query_pipeline.cast_ray_and_get_normal(
            &w.bodies, &w.colliders, &ray, 1.4, true, QueryFilter::only_fixed().exclude_sensors(),
        ) else { continue; };
        if hit.normal.y <= 0.65 { continue; }
        result.fixed += 1;
        // A roof, steep bank or distant lower roadway cannot qualify a
        // partial crossing or a recovery. Use installed mesh tags only.
        if (hit.time_of_impact - road_distance).abs() > 0.15 || hit.normal.y < 0.7 { continue; }
        let collider = &w.colliders[handle];
        if native_pavement(collider) {
            result.pavement += 1;
            result.nearby += 1;
        } else if collider.parent().is_none() && collider.shape().as_trimesh().is_some()
            && (collider.user_data == Surface::Dirt as u128
                || (collider.user_data == Surface::Sand as u128 && crossing::in_baja_area(p.x, p.z)))
        {
            result.nearby += 1;
        }
    }
    result
}

#[cfg(test)]
pub(crate) fn recovery_fixture() -> (PhysicsWorld, MixedRoom) {
    let (dir, pin, _) = tests::fixture(true);
    let (mut world, mut room) = open(&dir, &pin).unwrap();
    std::fs::remove_dir_all(dir).unwrap();
    room.race = true;
    room.ring.enable_free_drive();
    world.set_combat_allowed(false);
    (world, room)
}

#[cfg(test)]
pub(crate) use tests::shoulder_room;

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn race_requires_both_exact_pins_and_loads_braking_pages() {
        assert!(!race_enabled(RACE_MANIFEST, None));
        assert!(!race_enabled(RACE_MANIFEST, Some("true")));
        assert!(!race_enabled("different", Some(RACE_MANIFEST)));
        assert!(race_enabled(RACE_MANIFEST, Some(RACE_MANIFEST)));
        assert!(race_enabled(POINT_LOMA_MANIFEST, Some(POINT_LOMA_MANIFEST)));
        assert!(!race_enabled(POINT_LOMA_MANIFEST, Some(RACE_MANIFEST)));
        assert!(!race_enabled(RACE_MANIFEST, Some(POINT_LOMA_MANIFEST)));
        assert!(!race_enabled(POINT_LOMA_MANIFEST, None));
        assert!(!race_enabled("unreviewed", Some("unreviewed")));
        for (vx, vz) in [(20., 0.), (0., 20.), (-14., -14.)] {
            let start = pages(100., 100., 0., 0.).unwrap();
            let ahead = race_pages(100., 100., vx, vz).unwrap();
            assert!(start.is_subset(&ahead));
            let next = pages(100. + vx * SIMULATION_DT, 100. + vz * SIMULATION_DT, 0., 0.).unwrap();
            assert!(next.is_subset(&ahead));
            let brake = pages(100. + vx * 1.5, 100. + vz * 1.5, 0., 0.).unwrap();
            assert!(brake.is_subset(&ahead));
            assert!(ahead.len() <= 25);
        }
    }

    #[test]
    fn diagonal_braking_keeps_the_full_swept_footprint_without_empty_corners() {
        // The old union of eight-metre segment boxes charged 19 cells here.
        let corridor = race_pages(4., 4., 14., 14.).unwrap();
        assert_eq!(corridor.len(), 13);
        assert!(!corridor.contains(&(484720, 3619800)));
        for (vx, vz) in [(14., 14.), (-14., 14.), (14., -14.), (-14., -14.)] {
            let required = race_pages(4., 4., vx, vz).unwrap();
            for tick in 0..=120 {
                let t = tick as f32 / 60.;
                let footprint = pages(4. + vx * t, 4. + vz * t, 0., 0.).unwrap();
                assert!(footprint.is_subset(&required));
            }
        }
    }

    // Exercise the real paged catalog, native BRZ bodies and both drivers
    // without publishing private terrain or changing production admission.
    fn check_limited_corridor(mut w: PhysicsWorld, mut room: MixedRoom) {
        room.race = true;
        let red = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let blue = w.spawn_vehicle_for_player("b".into(), [0.; 3], "brz", "blue").unwrap();
        w.bodies[red].set_linvel(vector![8.5, 0.2, 0.], true);
        w.bodies[blue].set_linvel(vector![0., 0., 2.], true);
        assert!(!room.ring.room_fits(&race_pages(4., 4., 8.5, 0.).unwrap(), room.reserve));
        assert!(room.before_step(&mut w));
        let speed = w.bodies[red].linvel().x;
        assert!((7.0..8.5).contains(&speed), "unexpected limited speed {speed}");
        assert_eq!(w.bodies[red].linvel().y, 0.2);
        assert_eq!(w.bodies[blue].linvel().z, 2.);
        assert!(race_pages(4., 4., speed, 0.).unwrap().is_subset(&room.active));

        // The west edge is inside red's reaction distance at 20 m/s.
        w.bodies[red].set_linvel(vector![-20., 0., 0.], true);
        assert!(room.before_step(&mut w));
        assert_eq!(w.bodies[red].linvel().norm(), 0.);
        assert_eq!(w.bodies[blue].linvel().z, 2.);
        assert!(!room.halted);
    }

    pub(super) fn fixture(highway: bool) -> (PathBuf, String, Keys) {
        fixture_road(highway, false)
    }

    // Exercise the production overlay and page ring on the public CI
    // fixture. Never admit this fixture as a signed staging installation.
    pub(super) fn palm_fixture() -> (PhysicsWorld, MixedRoom) {
        let (dir, pin, _) = fixture(false);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        let bytes = fs::read(dir.join("collision.bin")).unwrap();
        fs::remove_dir_all(dir).unwrap();
        let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
        let mut catalog = Catalog::decode_paged(
            &bytes,
            Sha256::digest(&bytes).into(),
            groups,
            crate::loose_surface::Surface::Dirt as u128,
            crate::weather::pavement::PAVEMENT_TAG,
        ).unwrap();
        crossing::install(&mut catalog, groups).unwrap();
        street_ground::install(&mut catalog, groups).unwrap();
        ib_shore::install(&mut catalog, groups).unwrap();
        ib_workshops::floors(&mut catalog,groups).unwrap();
        ib_workshops::structures(&mut w,groups).unwrap();
        for (handle,c) in w.colliders.iter(){
            if room.structures.iter().any(|(old,_,_)| *old==handle){continue;}
            if let Some(parent)=c.parent(){
                if w.bodies[parent].is_fixed(){
                    room.structures.push((handle,c.clone(),*w.bodies[parent].position()));
                    room.reserve+=1;
                }
            }
        }
        ib_eighth::install(&mut catalog, groups).unwrap();
        room.swap(&mut w, &Keys::new()).unwrap();
        room.ring = MixedRing::new(catalog);
        room.ring.enable_free_drive();
        room.race = true;
        (w, room)
    }

    fn fixture_road(highway: bool, shoulder: bool) -> (PathBuf, String, Keys) {
        let dir =
            std::env::temp_dir().join(format!("avensky-mixed-fixture-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&dir).unwrap();
        let stock: Value =
            serde_json::from_slice(include_bytes!("../assets/strand-game-mesh.json")).unwrap();
        let mut doc = stock["document"].clone();
        let positions = [[4.0, 1.0, 4.0], [16.0, 1.0, 16.0]];
        let mut objects = Vec::new();
        for ((marker_id, team), [x, y, z]) in REQUIRED_PARKING_BAYS
            .into_iter()
            .zip(["red", "blue"])
            .zip(positions)
        {
            doc["team_spawns"][team] =
                json!([{"chunk":[0,0],"local":[x,z],"surface_y":y,"yaw":0.0}]);
            objects.push(json!({"id":marker_id,"name":marker_id,"piece":"parking-bay","position":[x,y+0.003,z],"size":[3.0,0.02,5.0],"yaw":0.0,"color":"#dddddd","solid":false,"locked":true,"parts":[{"shape":"box","position":[0.0,0.5,0.4],"size":[0.6,1.0,0.02],"solid":false}]}));
        }
        doc["authored_layout"] = json!({"format":"avenlab-world-layout","version":1,"map_id":"binational_practice","title":"Synthetic fixture","base":"overlay","ground":false,"repeat":false,"objects":objects});
        let mut keys = Keys::new();
        for [x, _, z] in positions {
            keys.extend(pages(x as f32, z as f32, 0., 0.).unwrap());
        }
        if highway {
            // A level test road and a perpendicular approach across its origin.
            for e in -48_i32..=48 {
                for n in -180_i32..=48 {
                    if e.abs() <= 5 || n.abs() <= 4 {
                        keys.insert((484720 + 10 * e, 3619820 + 10 * n));
                    }
                }
            }
        }
        let mut b = b"AVMIX001".to_vec();
        for offset in FRAME {
            b.extend(offset.to_le_bytes());
        }
        b.extend((keys.len() as u32).to_le_bytes());
        b.extend(0_u32.to_le_bytes());
        for &(e, n) in &keys {
            b.extend(e.to_le_bytes());
            b.extend(n.to_le_bytes());
            let asphalt = highway && (!shoulder || n <= 3619800);
            b.extend((if asphalt { 2_u32 } else { 1_u32 }).to_le_bytes());
            b.extend(4_u32.to_le_bytes());
            b.extend(2_u32.to_le_bytes());
            let x = (e as f64 - FRAME[0]) as f32;
            let z = (-f64::from(n) - FRAME[1]) as f32;
            // A 65 mm road lip and an independent cutout in the next
            // tile. Both use the real native packet decoder and page ring.
            let y = if shoulder && asphalt { 1.065 } else { 1. };
            let edge = if shoulder && (e,n) == (484730,3619790) { z + 3. } else { z };
            for p in [
                [x, y, edge],
                [x, y, z + 10.],
                [x + 10., y, edge],
                [x + 10., y, z + 10.],
            ] {
                for v in p {
                    b.extend(v.to_le_bytes());
                }
            }
            for i in [0_u32, 1, 2, 2, 1, 3] {
                b.extend(i.to_le_bytes());
            }
        }
        let files = [
            ("world.json", serde_json::to_vec(&doc).unwrap()),
            ("prefabs.json", br#"{"assets":[]}"#.to_vec()),
            ("collision.bin", b),
        ];
        let hex = |bytes: &[u8]| format!("{:x}", Sha256::digest(bytes));
        let manifest=serde_json::to_vec(&json!({"format":"avensky-regional-mixed-room","version":1,"map_id":"binational_practice","frame":FRAME,"document_sha256":hex(&files[0].1),"prefabs_sha256":hex(&files[1].1),"collision_sha256":hex(&files[2].1)})).unwrap();
        for (file, bytes) in &files {
            fs::write(dir.join(file), bytes).unwrap();
        }
        fs::write(dir.join("manifest.json"), &manifest).unwrap();
        (dir, hex(&manifest), keys)
    }

    fn stock_brz() -> crate::vehicle_state::VehicleConfig {
        crate::vehicle_setup::config_for_vehicle("brz").unwrap()
    }

    pub(crate) fn shoulder_room() -> (PhysicsWorld, MixedRoom) {
        let (dir, pin, _) = fixture_road(true, true);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        fs::remove_dir_all(dir).unwrap();
        room.race = true;
        room.ring.enable_free_drive();
        w.set_combat_allowed(false);
        (w, room)
    }

    #[test]
    fn regional_brz_can_crawl_back_from_the_outer_prefetch_margin() {
        let (dir, pin, _) = fixture(false);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        fs::remove_dir_all(dir).unwrap();
        room.race = true;
        room.ring.enable_free_drive();
        let h = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let p = vector![-1., 1.895, 4.];
        w.bodies[h].set_translation(p, true);
        let crawl = pages(p.x, p.z, 0.2, 0.).unwrap();
        let fast = race_pages(p.x, p.z, 0.2, 0.).unwrap();
        assert!(room.ring.room_fits(&crawl, room.reserve));
        assert!(!room.ring.room_fits(&fast, room.reserve));
        for vx in [0., 0.2] {
            w.bodies[h].set_linvel(vector![vx, 0., 0.], true);
            w.vehicles.get_mut("a").unwrap().throttle = 0.5;
            assert!(room.before_step(&mut w));
            room.after_step(&mut w);
            assert_eq!(w.bodies[h].linvel().x, vx);
            assert_eq!(w.vehicles["a"].throttle, 0.5);
            assert_eq!(w.vehicles["a"].handbrake, 0.);
            assert!(pages(p.x, p.z, vx, 0.).unwrap().is_subset(&room.active));
        }
        w.bodies[h].set_linvel(vector![-3., 0., 0.], true);
        assert!(room.before_step(&mut w));
        assert_eq!(w.bodies[h].linvel().norm(), 0.);
    }

    #[test]
    fn regional_low_speed_tread_meets_the_lip_before_the_ray() {
        let (mut w, mut room) = shoulder_room();
        let h = room.street_departure(&mut w, "a", "brz", "red", [0., 1., 11.7, 0.], stock_brz()).unwrap();
        let c = w.vehicles["a"].config;
        let gap = 0.1;
        let edge_z = (-3619800. - FRAME[1]) as f32;
        let z = edge_z - c.front_axle_z - gap;
        w.bodies[h].set_translation(vector![0., c.nominal_chassis_y(1.), z], true);
        assert!(room.before_step(&mut w));
        let lift = 0.065 - (c.wheel_radius - (c.wheel_radius.powi(2) - gap * gap).sqrt());
        for speed in [0., 12.] {
            w.bodies[h].set_linvel(vector![0., 0., speed], true);
            w.refresh_vehicle_wheel_snapshots();
            for wheel in &w.wheels[&h] {
                let expected = c.suspension_sag
                    + if wheel.steer && speed == 0. { lift } else { 0. };
                assert!((wheel.compression - expected).abs() < 0.005,
                    "speed {speed}, compression {} vs {expected}", wheel.compression);
            }
        }
    }

    #[test]
    fn regional_brz_rolls_from_dirt_onto_a_raised_paved_edge() {
        drive_onto_pavement(stock_brz());
    }

    #[test]
    fn coast_trail_builds_cross_the_65_mm_dirt_to_pavement_step() {
        for (spring, compression) in [(-2, -1), (0, 1)] {
            let ride = json!({"height":2,"spring":spring,"compression":compression,
                "rebound":1,"front":-1,"rear":-1,"tire_setup":{"compound":"all-terrain"}});
            let config = crate::vehicle_tuning::regional_brz_config(Some(&ride)).unwrap();
            drive_onto_pavement(config);
        }
    }

    fn drive_onto_pavement(fit: crate::vehicle_state::VehicleConfig) {
        let (mut w, mut room) = shoulder_room();
        let h = room.street_departure(&mut w, "a", "brz", "red", [0., 1., 11.7, 0.], fit).unwrap();
        let config = w.vehicles["a"].config;
        assert_eq!(paved_wheels(&w, config, *w.bodies[h].position()), 0);
        let mut split = false;
        for tick in 0..360 {
            if tick >= 60 { w.vehicles.get_mut("a").unwrap().throttle = 0.55; }
            assert!(room.before_step(&mut w));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
            let body = &w.bodies[h];
            let count = paved_wheels(&w, config, *body.position());
            split |= count == 2;
            if tick >= 60 {
                assert_eq!(w.vehicles["a"].handbrake, 0., "unexpected park at {tick}");
            }
            if body.translation().z >= 18.5 {
                assert!(split);
                assert_eq!(count, 4);
                assert!(body.linvel().z > 1.);
                return;
            }
        }
        panic!("BRZ stalled at {:?}", w.bodies[h].translation());
    }

    #[test]
    fn regional_corner_keeps_input_but_a_missing_axle_stays_guarded() {
        let (mut w, mut room) = shoulder_room();
        let h = room.street_departure(&mut w, "a", "brz", "red", [5.5, 1.065, 23.8, 0.], stock_brz()).unwrap();
        let c = w.vehicles["a"].config;
        let safe = *w.bodies[h].position();
        assert_eq!(paved_wheels(&w, c, safe), 4);
        w.vehicles.get_mut("a").unwrap().throttle = 0.4;
        assert!(room.before_step(&mut w));
        room.after_step(&mut w);
        let mut corner = safe;
        corner.translation.z += 0.7;
        assert!(room.before_step(&mut w));
        w.bodies[h].set_position(corner, true);
        assert_eq!(paved_wheels(&w, c, corner), 3);
        room.after_step(&mut w);
        assert_eq!(*w.bodies[h].position(), corner);
        assert_eq!(w.vehicles["a"].throttle, 0.4);
        assert_eq!(w.vehicles["a"].handbrake, 0.);
        assert!(room.before_step(&mut w));
        let mut gap = corner;
        gap.translation.x += 1.;
        assert_eq!(paved_wheels(&w, c, gap), 2);
        w.bodies[h].set_position(gap, true);
        room.after_step(&mut w);
        assert_eq!(*w.bodies[h].position(), safe);
        assert_eq!(w.vehicles["a"].handbrake, 1.);
        assert!(!room.recovery_ready(vector![5000., 1., 5000.]));
    }

    #[test]
    fn street_departure_keeps_other_driver_and_checks_the_pavement() {
        let (dir, pin, _) = fixture(true);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        fs::remove_dir_all(dir).unwrap();
        room.race = true;
        room.ring.enable_free_drive();
        assert!(room.logan_street(&mut w, "a", "brz", "red", stock_brz()).is_none(), "unrelated revision");
        assert!(room.street_departure(&mut w, "a", "brz", "red", [4., 12., 250., 0.], stock_brz()).is_none());
        let street = [4., 1., 250., -std::f32::consts::FRAC_PI_2];
        let a = room.street_departure(&mut w, "a", "brz", "red", street, stock_brz()).unwrap();
        let before = *w.bodies[a].translation();
        assert!(room.street_departure(&mut w, "b", "brz", "blue", street, stock_brz()).is_none());
        let b = room.street_departure(&mut w, "b", "brz", "blue", [4., 1., 325., 0.], stock_brz()).unwrap();
        assert_eq!(*w.bodies[a].translation(), before);
        assert_ne!(a, b);
        assert!((w.bodies[a].rotation() * Vector::z()).x < -0.99);
        assert!(room.before_step(&mut w));
    }

    #[test]
    fn regional_work_fleet_three_free_drive_vehicles_share_the_road_without_displacing_peers() {
        let (mut w, mut room) = recovery_fixture();
        // The fixture enables Free Drive after opening the trial pack.
        room.reserve += 8;
        let mut peers = Vec::new();
        for (id, team, z) in [("a", "red", 250.), ("b", "blue", 325.), ("c", "red", 400.)] {
            room.admit_vehicle("brz", w.vehicles.len()).unwrap();
            let handle = room.street_departure(&mut w, id, "brz", team, [4., 1., z, 0.], stock_brz()).unwrap();
            peers.push((handle, *w.bodies[handle].position()));
        }
        assert!(room.admit_vehicle("brz", w.vehicles.len()).unwrap_err().contains("3 regional"));
        assert!(room.admit_vehicle("truck", 0).is_err());
        for (handle, pose) in peers {
            assert_eq!(*w.bodies[handle].position(), pose);
        }
        for _ in 0..120 {
            assert!(room.before_step(&mut w));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
            assert!(!room.halted);
            assert_eq!(w.vehicles.len(), 3);
        }
        room.halted = true;
        assert!(room.admit_vehicle("brz", 0).is_err());
    }

    #[test]
    fn regional_highway_crossing_and_station_do_not_force_braking() {
        let (dir, pin, _) = fixture(true);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        fs::remove_dir_all(dir).unwrap();
        assert_eq!(room.speed_limit(), TRIAL_SPEED);
        assert!(room.installation().get("point_loma_start").is_none());
        room.race = true;
        room.ring.enable_free_drive();
        w.set_combat_allowed(false);
        let a = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let b = w.spawn_vehicle_for_player("b".into(), [0.; 3], "brz", "blue").unwrap();
        let max = w.vehicles["a"].config.max_speed;
        assert_eq!(room.speed_limit(), max);
        // Both cars reserve their entire braking path through the same
        // intersection, even while the next tick changes the required tiles.
        for offset in 0..15 {
            let t = offset as f32;
            w.bodies[a].set_translation(vector![4., 1.9, -24. + t], true);
            w.bodies[b].set_translation(vector![-34. + t, 1.9, 4.], true);
            w.bodies[a].set_linvel(vector![0., 0., max], true);
            w.bodies[b].set_linvel(vector![max, 0., 0.], true);
            assert!(room.before_step(&mut w));
            assert_eq!(w.bodies[a].linvel().z, max);
            assert_eq!(w.bodies[b].linvel().x, max);
            assert!(room.active.len() > 25);
            for car in [a, b] {
                let p = w.bodies[car].translation();
                let v = w.bodies[car].linvel();
                assert!(race_pages(p.x, p.z, v.x, v.z).unwrap().is_subset(&room.active));
            }
        }
        room.stops.push(StreetStop { id: "civic-test-fuel-frontage".into(), x: 4., y: 1., z: -10. });
        w.vehicles.get_mut("a").unwrap().powertrain.fuel_liters = 5.;
        room.after_step(&mut w);
        assert_eq!(w.vehicles["a"].powertrain.fuel_liters, 5.);
        w.bodies[a].set_linvel(Vector::zeros(), true);
        w.bodies[b].set_linvel(Vector::zeros(), true);
        assert!(room.before_step(&mut w));
        room.stops[0].y = 7.;
        room.after_step(&mut w);
        assert_eq!(w.vehicles["a"].powertrain.fuel_liters, 5.);
        room.stops[0].y = 1.;
        room.after_step(&mut w);
        assert!((w.vehicles["a"].powertrain.fuel_liters - 5.05).abs() < 0.001);
    }

    #[test]
    fn regional_brz_drives_beyond_pilot_speed_in_native_room() {
        let (dir, pin, _) = fixture(true);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        fs::remove_dir_all(dir).unwrap();
        room.race = true;
        room.ring.enable_free_drive();
        w.set_combat_allowed(false);
        let h = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let mut reached = false;
        for tick in 0..1320 {
            if tick >= 120 { w.vehicles.get_mut("a").unwrap().throttle = 1.; }
            assert!(room.before_step(&mut w));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
            let speed = w.bodies[h].linvel().z;
            reached |= speed > 32.;
            if reached { assert!(speed > 30., "unexpected braking at tick {tick}: {speed}"); }
        }
        assert!(reached, "BRZ failed to pass 71 mph on the supported straight");
    }

    #[test]
    fn regional_mixed_candidate_uses_real_tiles_and_rejects_modified_revisions() {
        let (dir, pin, keys) = fixture(false);
        let (drive, installed) = open(&dir, &pin).unwrap();
        check_limited_corridor(drive, installed);
        let (mut world, mut room) = open(&dir, &pin).unwrap();
        assert_eq!(room.installation()["source"], "regional_mixed");
        assert_eq!(room.installation()["resident_cells"], keys.len());
        assert!(room.admit_vehicle("brz", 1).is_ok());
        assert!(room.admit_vehicle("brz", 2).is_err());
        assert!(world.native_mixed_ground);
        let ray = Ray::new(point![100., 3., 100.], -Vector::y());
        assert!(
            world
                .query_pipeline
                .cast_ray(
                    &world.bodies,
                    &world.colliders,
                    &ray,
                    10.,
                    true,
                    QueryFilter::only_fixed()
                )
                .is_none(),
            "the mixed world must not synthesize a floor between reviewed tiles"
        );
        assert!(room.before_step(&mut world));
        world
            .colliders
            .insert(ColliderBuilder::cuboid(1., 1., 1.).build());
        assert!(
            !room.before_step(&mut world),
            "unreviewed fixed collision must halt the native room"
        );
        assert_eq!(room.installation()["halted"], true);
        assert!(open(&dir, &"0".repeat(64)).is_err());
        fs::write(dir.join("collision.bin"), b"wrong candidate").unwrap();
        assert!(open(&dir, &pin).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
