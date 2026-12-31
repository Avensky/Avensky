//! Private staging only. Immutable reviewed land, separate visual and native
//! collision resolutions, no procedural floor, no unreviewed water/roads.
//! The room loader admits the pinned game-ready mesh or an explicit private
//! source-pack override once, before admitting players.
use super::strand_residency::{self as residency, Bundle, Key, LandProof, Revision, Ring, StopBounds, LIMIT};
use rapier3d::prelude::*;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{collections::{BTreeMap as Map, BTreeSet as Set}, path::Path, sync::Arc};

const E0: f64 = 484724.6151178514;
const N0: f64 = 3619815.1366035114;
const WINDOWS: usize = 351;
const WALLS: usize = 160;
const SNAPSHOT: &str = "bca747d67abd761830e0d7cf4ed0b3487f1fda65a6615ead7abb437b77239737";
const COMPILED: &[u8] = include_bytes!("../assets/strand-game-mesh.json");
const COMPILED_SHA: &str = "5d333d74680c6f83a9ecbd014784b0eaf4c790a654104231b30e555f9b8b4403";
const COMPILED_BYTES: usize = 792452;
const MAX_SPEED: f32 = 3.0; // diagnostic speed only, not a production limit
const MAX_ERROR: f32 = 0.1;

type Result<T> = std::result::Result<T, String>;

fn center((e, n): Key) -> [f32; 2] {
    [(f64::from(e) + 5.25 - E0) as f32, (N0 - f64::from(n) + 5.25) as f32]
}
fn read(path: &Path, size: usize) -> Result<Vec<u8>> {
    // Fixed filename, exact expected size, no unbounded reads from staging.
    use std::io::Read;
    let f = std::fs::File::open(path).map_err(|e| format!("Silver Strand pack {}: {e}", path.display()))?;
    let mut b = Vec::new();
    f.take(size as u64 + 1).read_to_end(&mut b).map_err(|e| e.to_string())?;
    if b.len() != size { return Err(format!("Invalid Silver Strand pack size: {}", path.display())); }
    Ok(b)
}
fn native_ground(k: Key, h: &[f32], groups: InteractionGroups, tag: u128) -> Collider {
    let mut points = Vec::with_capacity(121);
    let mut faces = Vec::with_capacity(200);
    for r in 0..11 {
        for c in 0..11 {
            points.push(point![c as f32 - 5., h[r * 11 + c], r as f32 - 5.]);
            if r < 10 && c < 10 {
                let a = (r * 11 + c) as u32;
                faces.extend([[a,a+11,a+1],[a+1,a+11,a+12]]);
            }
        }
    }
    let [x,z] = center(k);
    ColliderBuilder::new(SharedShape::trimesh_with_flags(points, faces, TriMeshFlags::FIX_INTERNAL_EDGES))
        .translation(vector![x,0.,z]).collision_groups(groups).friction(1.2).user_data(tag).build()
}
fn max_error(h: &[f32], stride: usize) -> f32 {
    let mut max: f32 = 0.;
    for r in 0..=20 {
        for c in 0..=20 {
            let row = (r / stride).min(20 / stride - 1) * stride;
            let col = (c / stride).min(20 / stride - 1) * stride;
            let x = (c-col) as f32 / stride as f32;
            let z = (r-row) as f32 / stride as f32;
            let a = h[row*21+col];
            let b = h[row*21+col+stride];
            let d = h[(row+stride)*21+col];
            let e = h[(row+stride)*21+col+stride];
            let q = if x+z <= 1. { a+(b-a)*x+(d-a)*z } else { e+(d-e)*(1.-x)+(b-e)*(1.-z) };
            max = max.max((h[r*21+c]-q).abs());
        }
    }
    max
}
fn visual(k: Key, h: &[f32]) -> Value {
    let [x,z] = center(k);
    // Fixed eight-metre Y range avoids independent normalization at joins.
    let points: Vec<_> = (0..=5).flat_map(|r| (0..=5).map(move |c| {
        [c as f32/5.-0.5, h[r*22+c*2]/8., r as f32/5.-0.5]
    })).collect();
    json!({"id":format!("ss1-live-E{}-N{}", k.0,k.1),"name":"Measured dry land",
        "piece":"terrain-grid","position":[x,0.,z],"size":[10.,8.,10.],"yaw":0,
        "color":"#b7a982","solid":false,"locked":true,"parts":[],
        "terrain":{"surface":"dirt","columns":6,"points":points}})
}
fn perimeter(k: Key, dx: i32, dn: i32) -> Value {
    let [x,z] = center(k);
    // 0.5m thick; inner face is at the admitted terrain edge. Overlap
    // adjacent wall ends, never insert an invisible floor or an internal wall.
    let w = if dx == 0 { [10.5, 8., 0.5] } else { [0.5,8.,10.5] };
    json!({"id":format!("ss1-live-boundary-{}-{}-{dx}-{dn}",k.0,k.1),
        "name":"Temporary test boundary","piece":"wall",
        "position":[x+dx as f32*0.525,0.,z-dn as f32*0.525],"size":w,
        "yaw":0,"color":"#c9a04f","solid":true,"locked":true,
        "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]})
}
fn required(p: [f32;2], velocity: [f32;2]) -> Option<Set<Key>> {
    StopBounds { radius:3.05, delay: 0.30+1./60., accel:2., brake:6. }
        .body_support(p,p,velocity,false)
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct CompiledPack {
    format: String,
    version: u32,
    map_id: String,
    horizontal_scale: u32,
    vertical_scale: u32,
    vertex_interval_m: u32,
    tile_m: u32,
    visual_interval_m: u32,
    terrain_frame: CompiledFrame,
    max_native_error_m: f32,
    max_visual_error_m: f32,
    document: Value,
    cells: Vec<(i32, i32, Vec<f32>)>,
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct CompiledFrame {
    crs: String,
    east_origin: f64,
    north_origin: f64,
    game_zero_navd88: f64,
}

// Both sample edges must match bit-for-bit; no seam interpolation or
// invented height between independently reviewed pieces.
fn check_seams(all: &Map<Key, Vec<f32>>, width: usize) -> Result<()> {
    let u = width - 1;
    for (&(e,n), h) in all {
        for (dx,dn) in [(10,0),(-10,0),(0,10),(0,-10)] {
            if let Some(other) = all.get(&(e+dx,n+dn)) {
                for i in 0..width {
                    let (a,b) = match (dx,dn) {
                        (10,0) => (i*width+u,i*width),
                        (-10,0) => (i*width,i*width+u),
                        (0,10) => (i,u*width+i),
                        _ => (u*width+i,i),
                    };
                    if h[a].to_bits()!=other[b].to_bits() { return Err("Terrain seam mismatch".into()); }
                }
            }
        }
    }
    Ok(())
}

pub(crate) struct LivePack {
    source: &'static str,
    rev: Revision,
    catalog: Map<Key, Collider>,
    pins: Set<Key>,
}
impl LivePack {
    /// Embedded, derived gameplay mesh only: no raw source, review records,
    /// source archive or source index is packaged in this asset.
    pub(crate) fn bundled(groups: InteractionGroups, tag: u128) -> Result<(Value, Self)> {
        Self::open_compiled(COMPILED, groups, tag)
    }

    fn open_compiled(bytes: &[u8], groups: InteractionGroups, tag: u128) -> Result<(Value, Self)> {
        if bytes.len() != COMPILED_BYTES || format!("{:x}", Sha256::digest(bytes)) != COMPILED_SHA {
            return Err("Bundled Strand gameplay revision mismatch".into());
        }
        let p: CompiledPack = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
        if p.format != "avensky-game-terrain-mesh" || p.version != 1 || p.map_id != "binational_practice"
            || p.horizontal_scale != 1 || p.vertical_scale != 1 || p.vertex_interval_m != 1
            || p.tile_m != 10 || p.visual_interval_m != 2 || p.terrain_frame.crs != "EPSG:6340"
            || p.terrain_frame.east_origin != E0 || p.terrain_frame.north_origin != N0
            || p.terrain_frame.game_zero_navd88 != 2.
            || !(0. ..=MAX_ERROR).contains(&p.max_native_error_m)
            || !(0. ..=MAX_ERROR).contains(&p.max_visual_error_m)
            || p.cells.len() != WINDOWS
        { return Err("Invalid bundled Strand gameplay frame or resolution".into()); }
        let doc = p.document;
        let layout = &doc["authored_layout"];
        if doc["schema_version"] != 2 || doc["map_id"] != "binational_practice"
            || doc["coordinate_system"] != json!({"units":"meters","up_axis":"y","forward_axis":"+z"})
            || doc["layout"] != json!({"kind":"fixed_grid","origin":[0,0],"size":[1,1]})
            || doc["visuals"] != json!([]) || doc["roads"] != json!([]) || doc["buildings"] != json!([])
            || layout["format"] != "avenlab-world-layout" || layout["version"] != 1
            || layout["map_id"] != "binational_practice" || layout["base"] != "replace"
            || layout["ground"] != false || layout["repeat"] != false || layout["objects"] != json!([])
        { return Err("Invalid bundled Strand replacement document".into()); }
        let mut all = Map::new();
        for (e,n,h) in p.cells {
            if !(487200..=487380).contains(&e) || !(3609220..=3609560).contains(&n)
                || e%10 != 0 || n%10 != 0 || h.len() != 121
                || h.iter().any(|&v| !v.is_finite() || !(1. ..=5.).contains(&v))
                || all.insert((e,n),h).is_some()
            { return Err("Invalid bundled Strand terrain cell".into()); }
        }
        Self::assemble(doc, "bundled_strand", Sha256::digest(bytes).into(), all, groups, tag)
    }

    pub(crate) fn open(dir: &Path, groups: InteractionGroups, tag: u128) -> Result<(Value, Self)> {
        let raw = read(&dir.join("index.json"), 111911)?;
        let review = read(&dir.join("review.bin"), 162)?;
        let proof = LandProof::open(&raw, &review, groups, tag).map_err(str::to_owned)?;
        let bytes = read(&dir.join("snapshot.json"), 419962)?;
        if format!("{:x}", Sha256::digest(&bytes)) != SNAPSHOT { return Err("Private snapshot revision mismatch".into()); }
        let document: Value = serde_json::from_slice(&bytes).map_err(|e|e.to_string())?;
        let mut all = Map::new();
        for k in proof.reviewed_keys() {
            let b = read(&dir.join("pack").join(format!("E{}-N{}.f32",k.0,k.1)), 1764)?;
            proof.verify_source(k, &b).map_err(str::to_owned)?;
            let h: Vec<f32> = b.chunks_exact(4).map(|v|f32::from_le_bytes(v.try_into().unwrap())-2.).collect();
            if max_error(&h,2) > MAX_ERROR || max_error(&h,4) > MAX_ERROR { return Err("Terrain resolution error".into()); }
            all.insert(k,h);
        }
        check_seams(&all,21)?;
        let all = all.into_iter().map(|(k,h)| {
            let mesh = (0..11).flat_map(|r| (0..11).map(move |c| r*42+c*2)).map(|i|h[i]).collect();
            (k, mesh)
        }).collect();
        Self::assemble(document, "private_strand_override", Sha256::digest(&raw).into(), all, groups, tag)
    }

    fn assemble(mut document: Value, source: &'static str, rev: Revision, all: Map<Key, Vec<f32>>, groups: InteractionGroups, tag: u128) -> Result<(Value, Self)> {
        check_seams(&all,11)?;
        // Keep the one connected component and its boundary unaltered.
        let first = *all.keys().next().ok_or("Empty terrain")?;
        let mut visited = Set::from([first]);
        let mut pending = vec![first];
        while let Some((e,n)) = pending.pop() {
            for k in [(e+10,n),(e-10,n),(e,n+10),(e,n-10)] {
                if all.contains_key(&k) && visited.insert(k) { pending.push(k); }
            }
        }
        if visited.len() != WINDOWS { return Err("Terrain component disconnected".into()); }
        let mut catalog = Map::new();
        let mut objects = Vec::new();
        for (&k,h) in &all {
            catalog.insert(k,native_ground(k,h,groups,tag));
            objects.push(visual(k,h));
        }
        for &(e,n) in all.keys() {
            for (dx,dn) in [(10,0),(-10,0),(0,10),(0,-10)] {
                if !all.contains_key(&(e+dx,n+dn)) { objects.push(perimeter((e,n),dx,dn)); }
            }
        }
        if all.len()!=WINDOWS || objects.len()!=WINDOWS+WALLS { return Err("Reviewed perimeter mismatch".into()); }
        let mut pins = Set::new();
        for team in ["red","blue"] {
            let spawn = &document["team_spawns"][team][0]["local"];
            let p = [spawn[0].as_f64().ok_or("spawn X")? as f32,spawn[1].as_f64().ok_or("spawn Z")? as f32];
            pins.extend(required(p,[0.;2]).ok_or("spawn envelope")?);
        }
        if !pins.iter().all(|k|catalog.contains_key(k)) { return Err("Unreviewed spawn".into()); }
        let layout = &mut document["authored_layout"];
        layout["objects"] = Value::Array(objects);
        layout["groups"] = Value::Null;
        layout["title"] = json!("Silver Strand — streamed dry land");
        // The full visual layout is installed once and uses only the reviewed
        // component. No claim that an unreviewed source window is playable.
        Ok((document, Self { source, rev, catalog, pins }))
    }
}

pub(super) fn identical(c: &Collider, expected: &Collider) -> bool {
    c.is_enabled() && !c.is_sensor() && c.parent()==expected.parent()
        && c.position()==expected.position() && c.position_wrt_parent()==expected.position_wrt_parent()
        && c.collision_groups()==expected.collision_groups() && c.solver_groups()==expected.solver_groups()
        && c.friction()==expected.friction() && c.restitution()==expected.restitution()
        && c.contact_skin()==expected.contact_skin() && c.user_data==expected.user_data
        && c.active_hooks()==expected.active_hooks() && c.active_collision_types()==expected.active_collision_types()
        && c.friction_combine_rule()==expected.friction_combine_rule()
        && c.restitution_combine_rule()==expected.restitution_combine_rule()
        && Arc::ptr_eq(&c.shared_shape().0,&expected.shared_shape().0)
}

/// Collision-only residency. The ordinary map protocol publishes the full
/// 2m visual surface; no simulated renderer acknowledgment is substituted
/// for the actual room snapshot. All mutations execute on the room thread.
pub(crate) struct LiveRoom {
    pack: LivePack,
    ring: Ring,
    active: Set<Key>,
    walls: Vec<(ColliderHandle,Collider,Isometry<Real>)>,
    before: Map<String,Isometry<Real>>,
    failed: bool,
    peak: usize,
}
impl LiveRoom {
    /// Identity of the collision bytes actually accepted for this room.
    pub(crate) fn installation(&self) -> Value {
        let revision = self.pack.rev.iter().map(|b| format!("{b:02x}")).collect::<String>();
        json!({
            "source": self.pack.source,
            "collision_sha256": revision,
            "reviewed_cells": self.pack.catalog.len(),
            "halted": self.failed
        })
    }

    pub(crate) fn install(pack: LivePack, world: &mut crate::physics::PhysicsWorld) -> Result<Self> {
        let mut walls = Vec::new();
        for (handle,c) in world.colliders.iter() {
            let body = c.parent().and_then(|h|world.bodies.get(h)).ok_or("Unexpected initial collider")?;
            if !body.is_fixed() || c.shape().as_cuboid().is_none() || !c.is_enabled() || c.is_sensor() {
                return Err("Unexpected initial collision shape".into());
            }
            walls.push((handle,c.clone(),*body.position()));
        }
        if walls.len()!=WALLS { return Err("Missing or unexpected world boundary".into()); }
        let ring=Ring::live_room(pack.rev);
        let mut room=Self {pack,ring,active:Set::new(),walls,before:Map::new(),failed:false,peak:0};
        room.swap(world,room.pack.pins.clone())?;
        Ok(room)
    }
    fn validate(&self, world: &crate::physics::PhysicsWorld) -> bool {
        if self.walls.iter().any(|(h,c,pos)|world.colliders.get(*h).is_none_or(|live| {
            !identical(live,c) || live.parent().and_then(|p|world.bodies.get(p)).is_none_or(|b| !b.is_fixed() || b.position()!=pos)
        })) { return false; }
        let mut ground = Vec::new();
        for &k in &self.active {
            let Some(handle)=self.ring.handle(k) else { return false; };
            if world.colliders.get(handle).is_none_or(|c| !identical(c,&self.pack.catalog[&k])) { return false; }
            ground.push(handle);
        }
        // Reject unrelated floor, extra fixed collider, displaced wall or
        // unbound dynamic actor. Only the known car bodies may add colliders.
        world.colliders.iter().all(|(h,c)| self.walls.iter().any(|(w,_,_)|*w==h) || ground.contains(&h)
            || c.parent().is_some_and(|p| world.bodies.get(p).is_some_and(|b| b.is_dynamic())
                && world.vehicles.values().any(|v|v.body==p)))
    }
    fn swap(&mut self, world: &mut crate::physics::PhysicsWorld, need: Set<Key>) -> Result<()> {
        if !self.validate(world) { return Err("Collision inventory changed".into()); }
        if !need.iter().all(|k|self.pack.catalog.contains_key(k)) { return Err("Unreviewed terrain".into()); }
        if need==self.active { return Ok(()); }
        let incoming = need.difference(&self.active).map(|&key| (key,Bundle {
            ground:self.pack.catalog[&key].clone(),road:None,expects_road:false,verified:true,revision:self.pack.rev,key
        })).collect();
        // Reserve for actual walls plus the diagnostic vehicle bodies. The
        // ring checks old + new, not merely post-eviction occupancy.
        let reserve = self.walls.len()+world.colliders.len().saturating_sub(self.walls.len()+self.active.len())+16;
        let peak=self.ring.swap_room(&mut residency::scene(world),&need,incoming,reserve).map_err(str::to_owned)?;
        self.peak=self.peak.max(peak);
        debug_assert!(peak<=LIMIT);
        self.active=need;
        Ok(())
    }
    pub(crate) fn admit_vehicle(&self, model: &str, count: usize) -> Result<()> {
        if self.failed || model!="brz" || count>=2 { return Err("Streamed Strand trial supports two BRZ drivers only.".into()); }
        Ok(())
    }
    fn halt(&mut self, world: &mut crate::physics::PhysicsWorld) -> bool {
        if !self.failed { eprintln!("Silver Strand streamed room stopped: collision inventory or occupied support invalid"); }
        self.failed=true;
        let ids: Vec<_> = world.vehicles.keys().cloned().collect();
        for id in ids { crate::hub::park(world,&id); }
        false
    }
    pub(crate) fn before_step(&mut self, world: &mut crate::physics::PhysicsWorld) -> bool {
        if self.failed || !self.validate(world) { return self.halt(world); }
        let mut need=self.pack.pins.clone();
        let mut current=self.pack.pins.clone();
        self.before.clear();
        // Include leased bodies, not just connected drivers.
        let ids: Vec<_> = world.vehicles.keys().cloned().collect();
        for id in &ids {
            let Some(body)=world.bodies.get_mut(world.vehicles[id].body) else { return self.halt(world); };
            let p=*body.translation();
            let mut v=*body.linvel();
            if !p.iter().chain(v.iter()).all(|x|x.is_finite()) { return self.halt(world); }
            let speed=v.x.hypot(v.z);
            if speed>MAX_SPEED { v.x*=MAX_SPEED/speed; v.z*=MAX_SPEED/speed; body.set_linvel(v,true); }
            let pose=*body.position();
            let Some(now)=required([p.x,p.z],[0.;2]) else { return self.halt(world); };
            if !now.is_subset(&self.active) { return self.halt(world); }
            current.extend(now);
            // Prefetch the full next-tick envelope even when stationary,
            // before acceleration or steering can approach a window seam.
            // An unreviewed prefetch tile is never admitted; the independent
            // movement guard below still requires the entire actual envelope.
            if let Some(prefetch)=required([p.x,p.z],[MAX_SPEED,0.]) {
                need.extend(prefetch.into_iter().filter(|k|self.pack.catalog.contains_key(k)));
            }
            let projected=required([p.x,p.z],[v.x,v.z]);
            match projected {
                Some(keys) if keys.iter().all(|k|self.pack.catalog.contains_key(k)) => need.extend(keys),
                _ => {
                    crate::hub::park(world,id);
                    let body=&mut world.bodies[world.vehicles[id].body];
                    body.set_linvel(Vector::zeros(),true);
                    body.set_angvel(Vector::zeros(),true);
                }
            }
            self.before.insert(id.clone(),pose);
        }
        need.extend(current);
        if self.swap(world,need).is_err() {
            // Budget refusal retains old complete support. Do not evict an
            // occupied window or advance on a partially installed union.
            if !self.validate(world) { return self.halt(world); }
            for id in &ids {
                crate::hub::park(world,id);
                let b=&mut world.bodies[world.vehicles[id].body];
                b.set_linvel(Vector::zeros(),true);
                b.set_angvel(Vector::zeros(),true);
            }
        }
        true
    }
    pub(crate) fn after_step(&mut self, world: &mut crate::physics::PhysicsWorld) -> bool {
        if !self.validate(world) { return self.halt(world); }
        for (id,pose) in &self.before {
            let Some(v)=world.vehicles.get(id) else { continue; };
            let Some(b)=world.bodies.get(v.body) else { return self.halt(world); };
            let p=b.translation();
            let q=pose.translation.vector;
            let vel=b.linvel();
            // Independently forbid moving beyond supported collision, even if
            // a reset or unexpectedly large force breaks the nominal bound.
            let safe = p.iter().chain(vel.iter()).all(|x|x.is_finite())
                && (p.x-q.x).hypot(p.z-q.z)<=0.25
                && (0.0..=12.0).contains(&p.y)
                && required([p.x,p.z],[0.;2]).is_some_and(|keys|keys.is_subset(&self.active));
            if !safe {
                world.relocate_vehicle(id,*pose);
                crate::hub::park(world,id);
            }
        }
        true
    }
    #[cfg(test)]
    pub(crate) fn stats(&self)->(Set<Key>,usize,bool) { (self.active.clone(),self.peak,self.failed) }
}

#[cfg(test)]
#[test]
fn regional_strand_live_resolution_and_prefetch() {
    let heights: Vec<_> = (0..441).map(|i| (i/21) as f32 * 0.125 + (i%21) as f32*0.0625).collect();
    assert!(max_error(&heights,2)<1e-6 && max_error(&heights,4)<1e-6);
    let mut spike=heights;
    spike[22]+=0.2;
    assert!(max_error(&spike,2)>MAX_ERROR && max_error(&spike,4)>MAX_ERROR);
    let p=center((487260,3609340));
    let now=required(p,[0.;2]).unwrap();
    let pref=required(p,[MAX_SPEED,0.]).unwrap();
    assert!(now.is_subset(&pref) && pref.len()>now.len());

}

#[test]
fn bundled_strand_rejects_mutated_revision() {
    let groups = InteractionGroups::new(Group::GROUP_1,Group::GROUP_2);
    let mut bad = COMPILED.to_vec();
    bad[0] ^= 1;
    assert!(LivePack::open_compiled(&bad,groups,5).is_err());
}

// Compare the full generated visual document, physics mesh and pins, not
// just aggregate counts. Intentionally distinct revision hashes bind the
// native source index and compiled gameplay asset respectively.
#[test]
#[ignore = "requires the private reviewed source pack for equivalence"]
fn bundled_strand_matches_private_source() {
    let groups = InteractionGroups::new(Group::GROUP_1,Group::GROUP_2);
    let dir = std::env::var_os("STRAND_TRIAL_DIR").unwrap();
    let (bundled, b) = LivePack::bundled(groups,5).unwrap();
    let (mut raw, r) = LivePack::open(Path::new(&dir),groups,5).unwrap();
    // The source-only provenance metadata is intentionally not shipped.
    raw.as_object_mut().unwrap().remove("metadata");
    assert_eq!(bundled,raw);
    assert_eq!(b.pins,r.pins);
    assert_eq!(b.catalog.len(),r.catalog.len());
    for (k,c) in b.catalog {
        let rc = &r.catalog[&k];
        let bs = c.shape().as_trimesh().unwrap();
        let rs = rc.shape().as_trimesh().unwrap();
        assert_eq!(c.position(),rc.position());
        assert_eq!(bs.vertices(),rs.vertices());
        assert_eq!(bs.indices(),rs.indices());
    }
}
