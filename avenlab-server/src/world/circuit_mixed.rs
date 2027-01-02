//! Source-safe, room-thread mixed road/ground residency. The legacy dry-land
//! loader is unchanged. Private reviewed packs must be bound by an independently
//! approved digest; no client may supply mesh bytes, digest, keys or receipts
//! on behalf of another transport session. No movement permission is implied.
use rapier3d::prelude::*;
use sha2::{Digest, Sha256};
use std::{collections::{BTreeMap as Map, BTreeSet as Set}, io::{Cursor, Read}, sync::Arc};

pub type Key = (i32, i32); // 10 m east/north window corner, north varies downward
pub type Revision = [u8; 32];
pub const LIMIT: usize = 20_480;
const MAX_KEYS: usize = 25;
// The verified Free Drive room can have three 62 m/s cars. A diagonal
// stopping path spans about 100 ten-metre cells per car. Bound the old
// and incoming paths plus the permanent anchors independently of the
// unchanged hard triangle budget. Trials and client plans retain 25.
pub(crate) const BRAKING_KEYS: usize = 128;
pub(crate) const FREE_DRIVE_DRIVERS: usize = 3;
const FREE_DRIVE_KEYS: usize = MAX_KEYS + 2 * FREE_DRIVE_DRIVERS * BRAKING_KEYS;
const MAX_BYTES: usize = 192 * 1024 * 1024;
const MAX_CATALOG: usize = 20_000;
// Paged catalogs index geometry in memory and cook only live windows.
// Keep the eager loader, dependency count and all residency limits independent.
const MAX_PAGED_TILES: usize = 200_000;
const MAX_FACES: usize = 800;
const MAX_VERTICES: usize = 2_400;
const MIN_RESERVE: usize = 4;
// Match ground page preparation and deck admission. The short southern
// arms include their shoulders and overlap the avenue at each curb lip.
// Preserve the gaps between them for the unmodified neighborhood.
// Pair each footprint with its grading margin. Only the deep freeway
// cuts need 32 m of falloff and the adjacent 10 m page owner.
const CORONADO_BOUNDS: [([f32; 4], f64); 7] = [
    ([6550., 7371., 15408., 15493.], 20.), // Coronado Avenue
    ([7085., 7585., 14884., 15518.31], 42.), // Exit 4 southbound
    ([7330., 7805., 15100., 15655.], 42.), // I-5 crossing, return ramp and Outer Road
    ([7575., 8010., 15520., 16130.], 42.), // Northbound approach, exit taper and ramp
    ([7360., 7430., 14740., 15140.], 20.), // Hollister south of Palm Station
    ([6964., 6992., 15482., 15525.], 20.), // Green Bay Street
    ([7240., 7267., 15482., 15522.], 20.), // Nestor Way
];
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TileKind { Ground, GroundRoad, DeckOnly }
struct Tile {
    kind: TileKind,
    colliders: Vec<TileMesh>, // ground layers first, road (if present) always last
    faces: usize,
}
pub struct Catalog {
    revision: Revision,
    frame: [f64;2],
    tiles: Map<Key, Tile>,
    owners: Map<Key, Set<Key>>,
    widened: Map<Key, Set<Key>>,
}
struct Reader<'a>(Cursor<&'a [u8]>);
impl Reader<'_> {
    fn bytes<const N: usize>(&mut self) -> Result<[u8; N]> {
        let mut b = [0; N];
        self.0.read_exact(&mut b).map_err(|_| "truncated")?;
        Ok(b)
    }
    fn u32(&mut self) -> Result<u32> { Ok(u32::from_le_bytes(self.bytes()?)) }
    fn i32(&mut self) -> Result<i32> { Ok(i32::from_le_bytes(self.bytes()?)) }
    fn f64(&mut self) -> Result<f64> {
        let x = f64::from_le_bytes(self.bytes()?);
        if !x.is_finite() || x.abs() > 10_000_000. { return Err("frame"); }
        Ok(x)
    }
    fn f32(&mut self) -> Result<f32> {
        let x = f32::from_le_bytes(self.bytes()?);
        if !x.is_finite() || x.abs() > 10_000_000. { return Err("coordinate"); }
        Ok(x)
    }
    fn key(&mut self) -> Result<Key> {
        let k = (self.i32()?, self.i32()?);
        if k.0 % 10 != 0 || k.1 % 10 != 0 ||
            !(-10_000_000..=10_000_000).contains(&k.0) ||
            !(-10_000_000..=10_000_000).contains(&k.1) { return Err("key"); }
        Ok(k)
    }
}
fn charge(c: &Collider) -> Option<usize> {
    if !c.is_enabled() || c.is_sensor() || c.parent().is_some() { return None; }
    let n = c.shape().as_trimesh()?.num_triangles();
    (1..=MAX_FACES).contains(&n).then_some(n)
}
fn identical(actual: &Collider, expected: &Collider) -> bool {
    charge(actual) == charge(expected) && actual.position() == expected.position()
        && actual.position_wrt_parent() == expected.position_wrt_parent()
        && actual.collision_groups() == expected.collision_groups()
        && actual.solver_groups() == expected.solver_groups()
        && actual.friction() == expected.friction() && actual.restitution() == expected.restitution()
        && actual.contact_skin() == expected.contact_skin() && actual.user_data == expected.user_data
        && actual.active_hooks() == expected.active_hooks()
        && actual.active_collision_types() == expected.active_collision_types()
        && actual.active_events() == expected.active_events()
        && actual.friction_combine_rule() == expected.friction_combine_rule()
        && actual.restitution_combine_rule() == expected.restitution_combine_rule()
        && Arc::ptr_eq(&actual.shared_shape().0, &expected.shared_shape().0)
}
fn in_tile(p: &Point<f32>, k: Key, frame: [f64; 2]) -> bool {
    let x = k.0 as f64 - frame[0];
    let z = -(k.1 as f64) - frame[1];
    (x-0.003..=x+10.003).contains(&(p.x as f64))
        && (z-0.003..=z+10.003).contains(&(p.z as f64))
}
struct IndexedMesh {
    points: Vec<Point<f32>>,
    faces: Vec<[u32; 3]>,
    groups: InteractionGroups,
    tag: u128,
    // Only the drivable ribbon can support a jump. Its apron and the
    // underlying survey can share a dirt tag without sharing this flag.
    trail: bool,
}
impl IndexedMesh {
    fn cook(&self) -> Result<Collider> {
        let c = ColliderBuilder::new(SharedShape::trimesh_with_flags(
            self.points.clone(),
            self.faces.clone(),
            TriMeshFlags::FIX_INTERNAL_EDGES,
        ))
        .collision_groups(self.groups)
        .friction(1.2)
        .user_data(self.tag)
        .build();
        if charge(&c) != Some(self.faces.len()) {
            return Err("mesh mutation");
        }
        Ok(c)
    }
}
enum TileMesh {
    Native(Collider),
    Indexed(IndexedMesh),
}
impl TileMesh {
    fn vertices(&self) -> &[Point<f32>] {
        match self {
            Self::Native(c) => c.shape().as_trimesh().unwrap().vertices(),
            Self::Indexed(m) => &m.points,
        }
    }
    fn faces(&self) -> usize {
        match self {
            Self::Native(c) => charge(c).unwrap(),
            Self::Indexed(m) => m.faces.len(),
        }
    }
    fn cook(&self) -> Result<Collider> {
        match self {
            Self::Native(c) => Ok(c.clone()),
            Self::Indexed(m) => m.cook(),
        }
    }
}
fn mesh(r: &mut Reader, groups: InteractionGroups, tag: u128, paged: bool) -> Result<TileMesh> {
    let nv = r.u32()? as usize;
    let nf = r.u32()? as usize;
    if !(3..=MAX_VERTICES).contains(&nv) || !(1..=MAX_FACES).contains(&nf) {
        return Err("mesh cap");
    }
    let mut points = Vec::with_capacity(nv);
    for _ in 0..nv {
        points.push(point![r.f32()?, r.f32()?, r.f32()?]);
    }
    let mut faces = Vec::with_capacity(nf);
    for _ in 0..nf {
        let f = [r.u32()?, r.u32()?, r.u32()?];
        if f.iter().any(|&i| i as usize >= nv) {
            return Err("index");
        }
        let [a, b, c] = f.map(|i| &points[i as usize]);
        let dx = |p: &Point<f32>| f64::from(p.x) - f64::from(a.x);
        let dz = |p: &Point<f32>| f64::from(p.z) - f64::from(a.z);
        if dz(b) * dx(c) - dx(b) * dz(c) <= 1e-7 {
            return Err("non-top face");
        }
        faces.push(f);
    }
    let indexed = IndexedMesh {
        points,
        faces,
        groups,
        tag,
        trail: false,
    };
    if paged {
        Ok(TileMesh::Indexed(indexed))
    } else {
        Ok(TileMesh::Native(indexed.cook()?))
    }
}
// Clip in f64 before rounding to the physics mesh. Always traverse an
// intersected edge from its low coordinate so adjacent faces share the
// same vertex even if they visit the edge in opposite directions.
fn clip_deck(poly: &[[f64; 3]], axis: usize, edge: f64, lower: bool) -> Vec<[f64; 3]> {
    let mut out = Vec::with_capacity(poly.len() + 1);
    let Some(mut a) = poly.last().copied() else { return out };
    let inside = |v: f64| if lower { v >= edge } else { v <= edge };
    for &b in poly {
        if inside(a[axis]) != inside(b[axis]) {
            let (p, q) = if a[axis] < b[axis] { (a, b) } else { (b, a) };
            let t = (edge - p[axis]) / (q[axis] - p[axis]);
            let mut cut: [f64; 3] = std::array::from_fn(|i| p[i] + t * (q[i] - p[i]));
            cut[axis] = edge;
            out.push(cut);
        }
        if inside(b[axis]) { out.push(b); }
        a = b;
    }
    out
}

fn deck_area([a, b, c]: [[f32; 3]; 3]) -> f64 {
    let delta = |p: [f32; 3], i: usize| f64::from(p[i]) - f64::from(a[i]);
    delta(b, 2) * delta(c, 0) - delta(b, 0) * delta(c, 2)
}

// Vertical barriers have zero XZ area. Project onto both vertical planes
// so diagonal segments survive the same clipping as axis-aligned ones.
fn wall_area([a, b, c]: [[f32; 3]; 3]) -> f64 {
    let delta = |p: [f32; 3], i: usize| f64::from(p[i]) - f64::from(a[i]);
    let area = |i| delta(b, i) * delta(c, 1) - delta(c, i) * delta(b, 1);
    area(0).hypot(area(2))
}

impl Catalog {
    /// AVMIX001: magic; x/z frame offsets (f64); tile and dependency counts;
    /// sorted or unsorted 10m keys (i32,i32), kind (u32: 1 ground, 2 deck,
    /// 3 both), mesh(es) nv/nf u32, xyz f32 and index triples u32.
    /// Then dependency pairs requested key -> owning key. All little endian.
    /// Review, source provenance, ground/road labels and authorized expected
    /// digest are supplied by trusted configuration, not inferred from heights.
    pub fn decode(bytes: &[u8], approved: Revision, groups: InteractionGroups,
                  ground_tag: u128, road_tag: u128) -> Result<Self> {
        Self::decode_mode(bytes,approved,groups,ground_tag,road_tag,false)
    }
    /// Index and validate every face and dependency once. Cook only the requested
    /// native neighborhoods before their atomic install, releasing them on eviction.
    pub(crate) fn decode_paged(bytes:&[u8],approved:Revision,groups:InteractionGroups,ground_tag:u128,road_tag:u128)->Result<Self> {
        Self::decode_mode(bytes,approved,groups,ground_tag,road_tag,true)
    }
    fn decode_mode(bytes:&[u8],approved:Revision,groups:InteractionGroups,ground_tag:u128,road_tag:u128,paged:bool)->Result<Self> {
        if bytes.len() > MAX_BYTES || approved == [0;32] || ground_tag == road_tag ||
            <[u8;32]>::from(Sha256::digest(bytes)) != approved { return Err("pack revision"); }
        let mut r = Reader(Cursor::new(bytes));
        if &r.bytes::<8>()? != b"AVMIX001" { return Err("format"); }
        let frame = [r.f64()?,r.f64()?];
        let count = r.u32()? as usize;
        let nd = r.u32()? as usize;
        let tile_limit = if paged { MAX_PAGED_TILES } else { MAX_CATALOG };
        if count == 0 || count > tile_limit || nd > MAX_CATALOG { return Err("catalog cap"); }
        let mut tiles = Map::new();
        for _ in 0..count {
            let key = r.key()?;
            let kind = match r.u32()? { 1 => TileKind::Ground, 2 => TileKind::DeckOnly,
                3 => TileKind::GroundRoad, _ => return Err("tile type") };
            let mut colliders = Vec::with_capacity(2);
            if kind != TileKind::DeckOnly { colliders.push(mesh(&mut r,groups,ground_tag,paged)?); }
            if kind != TileKind::Ground { colliders.push(mesh(&mut r,groups,road_tag,paged)?); }
            let faces = colliders.iter().map(TileMesh::faces).sum();
            if tiles.insert(key,Tile{kind,colliders,faces}).is_some() { return Err("duplicate tile"); }
        }
        let mut owners: Map<Key,Set<Key>> = Map::new();
        for _ in 0..nd {
            let key = r.key()?; let owner = r.key()?;
            if key == owner || !tiles.contains_key(&key) || !tiles.contains_key(&owner) ||
                (key.0-owner.0).abs()>10 || (key.1-owner.1).abs()>10 ||
                !owners.entry(key).or_default().insert(owner) { return Err("dependency"); }
        }
        if r.0.position() as usize != bytes.len() { return Err("trailing bytes"); }
        // Geometry may extend into a directly associated dependency window
        // only for an explicitly pinned source seam owner. Ground never spills.
        let mut adjacent: Map<Key,Vec<Key>> = Map::new();
        for (&k, os) in &owners { for &o in os { adjacent.entry(o).or_default().push(k); } }
        for (&k,t) in &tiles {
            for (i,c) in t.colliders.iter().enumerate() {
                let road = t.kind == TileKind::DeckOnly || (t.kind == TileKind::GroundRoad && i==1);
                for p in c.vertices() {
                    if !in_tile(p,k,frame) && !(road && adjacent.get(&k).is_some_and(|ks|ks.iter().any(|&q|in_tile(p,q,frame)))) {
                        return Err("mesh outside tile");
                    }
                }
            }
        }
        Ok(Self { revision:approved,frame,tiles,owners,widened:Map::new() })
    }
    pub(crate) fn frame(&self) -> [f64;2] { self.frame }
    pub(crate) fn tile_count(&self) -> usize { self.tiles.len() }

    // Replace only the old Palm ribbon inside the surveyed station limits.
    // Keep all other decks in each cell, including the roads above and below.
    pub(crate) fn grade_crossing(
        &mut self,
        grade: impl Fn(f64, f64, f64, bool) -> f64,
        replace: impl Fn(f64, f64, f64) -> bool,
    ) -> Result<()> {
        let mut empty = Vec::new();
        for (&key, tile) in &mut self.tiles {
            let x = key.0 as f64 - self.frame[0];
            let z = -(key.1 as f64) - self.frame[1];
            // Include adjacent owners on both sides of the survey seams.
            let interchange = (6490.0..=7240.0).contains(&x) && (14080.0..=15110.0).contains(&z);
            let avenue = (4130.0..=6550.0).contains(&x) && (14500.0..=14785.0).contains(&z);
            let streets = (4460.0..=6700.0).contains(&x) && (14180.0..=15550.0).contains(&z);
            let coronado = CORONADO_BOUNDS.into_iter().any(|(bounds, pad)| {
                let [w, e, n, s] = bounds.map(f64::from);
                (w-pad..=e+pad).contains(&x) && (n-pad..=s+pad).contains(&z)
            });
            let main = (6860.0..=7120.0).contains(&x) && (13180.0..=14130.0).contains(&z);
            let station = (7210.0..=7610.0).contains(&x) && (14390.0..=14820.0).contains(&z);
            if !interchange && !avenue && !streets && !coronado && !main && !station { continue; }
            for (i, layer) in tile.colliders.iter_mut().enumerate() {
                let road = i != 0 || tile.kind == TileKind::DeckOnly;
                let TileMesh::Indexed(mesh) = layer else { return Err("expected paged crossing") };
                if road {
                    let points = &mesh.points;
                    mesh.faces.retain(|face| {
                        let [a, b, c] = face.map(|i| points[i as usize]);
                        let mean = |i: usize| (f64::from(a[i])+f64::from(b[i])+f64::from(c[i])) / 3.;
                        !replace(mean(0), mean(1), mean(2))
                    });
                }
                for p in &mut mesh.points {
                    let y = grade(p.x.into(), p.y.into(), p.z.into(), road) as f32;
                    if !y.is_finite() { return Err("invalid crossing elevation"); }
                    p.y = y;
                }
            }
            if tile.colliders.last().is_some_and(|m| m.faces() == 0) {
                tile.colliders.pop();
                tile.kind = TileKind::Ground;
                if tile.colliders.is_empty() { empty.push(key); }
            }
            tile.faces = tile.colliders.iter().map(TileMesh::faces).sum();
        }
        // Old deck-only cells are rebuilt by the new fill and deck clipping.
        for key in empty { self.tiles.remove(&key); }
        Ok(())
    }

    // Clip earthwork on the pavement cell planes. Baseline fill only supplies
    // missing ground. A new embankment must also sit above surveyed dirt in
    // occupied cells, in the same tagged mesh and within the same page caps.
    pub(crate) fn fill_crossing(
        &mut self, faces: &[[[f32; 3]; 3]], groups: InteractionGroups, tag: u128, raised: bool,
    ) -> Result<()> {
        let mut fill = Self { frame:self.frame, revision:self.revision, tiles:Map::new(), owners:Map::new(), widened:Map::new() };
        fill.add_deck(faces, groups, tag)?;
        if self.tiles.len() + fill.tiles.len() > MAX_PAGED_TILES { return Err("catalog cap"); }
        for (k, mut ground) in fill.tiles {
            if let Some(tile) = self.tiles.get_mut(&k) {
                if tile.kind == TileKind::DeckOnly {
                    tile.kind = TileKind::GroundRoad;
                    tile.faces += ground.faces;
                    tile.colliders.insert(0, ground.colliders.remove(0));
                } else if raised {
                    let TileMesh::Indexed(dst) = &mut tile.colliders[0] else { return Err("expected paged ground") };
                    let TileMesh::Indexed(src) = ground.colliders.remove(0) else { return Err("expected clipped ground") };
                    if dst.tag != tag || dst.groups != groups { return Err("ground material"); }
                    if dst.points.len() + src.points.len() > MAX_VERTICES
                        || dst.faces.len() + src.faces.len() > MAX_FACES
                    {
                        return Err("mesh cap");
                    }
                    let offset = dst.points.len() as u32;
                    dst.points.extend(src.points);
                    dst.faces.extend(src.faces.into_iter().map(|face| face.map(|i| i + offset)));
                    tile.faces += ground.faces;
                }
            } else {
                ground.kind = TileKind::Ground;
                self.tiles.insert(k, ground);
            }
        }
        Ok(())
    }

    /// Cut only the part of the old road and ground occupied by a measured
    /// replacement. The caller is building a fresh catalog before admission.
    pub(crate) fn trim_survey_window(
        &mut self, [west,east,north,south]: [f32;4],
        trim: impl Fn([[f32;3];3]) -> Option<Vec<[[f32;3];3]>>,
    ) -> Result<()> {
        let [ox, oz] = self.frame;
        let index = |n:f32,o:f64| ((f64::from(n)+o)/10.).floor() as i32;
        for i in index(west,ox)..=index(east,ox) {
            for j in index(north,oz)..=index(south,oz) {
                let key = (10*i,-10*j);
                let Some(tile) = self.tiles.get_mut(&key) else { continue };
                let mut road = tile.kind != TileKind::Ground;
                let last = tile.colliders.len()-1;
                for (n, layer) in tile.colliders.iter_mut().enumerate() {
                    let TileMesh::Indexed(mesh) = layer else { return Err("expected paged survey mesh") };
                    let mut points = Vec::new();
                    let mut faces = Vec::new();
                    let mut ids = Map::new();
                    let mut changed = false;
                    for indices in &mesh.faces {
                        let original = indices.map(|k| mesh.points[k as usize].coords.into());
                        let fragments = trim(original);
                        changed |= fragments.is_some();
                        let triangles = fragments.as_deref().unwrap_or(std::slice::from_ref(&original));
                        for &tri in triangles {
                            if fragments.is_some() && deck_area(tri).abs() <= 1e-7 { continue; }
                            faces.push(tri.map(|p| *ids.entry(p.map(f32::to_bits)).or_insert_with(|| {
                                let k = points.len() as u32;
                                points.push(point![p[0],p[1],p[2]]);
                                k
                            })));
                        }
                    }
                    if changed {
                        if faces.len()>MAX_FACES || points.len()>MAX_VERTICES {return Err("survey page cap");}
                        mesh.points = points;
                        mesh.faces = faces;
                    }
                    if n==last && mesh.faces.is_empty() {road = false;}
                }
                tile.colliders.retain(|layer| layer.faces()>0);
                tile.faces = tile.colliders.iter().map(TileMesh::faces).sum();
                if tile.colliders.is_empty() { self.tiles.remove(&key); }
                else {tile.kind=match (road,tile.colliders.len()) {
                    (false,_)=>TileKind::Ground, (true,1)=>TileKind::DeckOnly, _=>TileKind::GroundRoad,
                };}
            }
        }
        Ok(())
    }

    // Authoritative additions are installed once before MixedRing snapshots
    // the overview. Each cell keeps one paged road mesh, including lower
    // pavement. Never alter terrain or publish a partially clipped deck.
    pub(crate) fn add_deck(
        &mut self, triangles: &[[[f32; 3]; 3]], groups: InteractionGroups, tag: u128,
    ) -> Result<()> {
        self.add_clipped(triangles, groups, tag, false, false)
    }

    // Only the western IB installation can use this dry street envelope.
    pub(crate) fn add_ib_shore(&mut self, triangles: &[[[f32; 3]; 3]], groups: InteractionGroups, tag: u128) -> Result<()> {
        self.add_clipped(triangles, groups, tag, false, true)
    }

    fn add_clipped(
        &mut self, triangles: &[[[f32; 3]; 3]], groups: InteractionGroups, tag: u128, vertical: bool, ib_shore: bool,
    ) -> Result<()> {
        if triangles.is_empty() || triangles.len() > LIMIT { return Err("deck size"); }
        let [ox, oz] = self.frame;
        let mut pieces = Map::<Key, Vec<[[f32; 3]; 3]>>::new();
        let mut remaining = 131_072usize; // bound clipping work even with oversized inputs
        for &input in triangles {
            // A triangle must fit entirely inside an authored area. A side
            // street cannot bridge the gap from the fork to the freeway.
            let inside = |min_x: f32, max_x: f32, min_z: f32, max_z: f32| input.iter().all(|&[x, y, z]| {
                (min_x..=max_x).contains(&x) && (-5.0..=50.0).contains(&y)
                    && (min_z..=max_z).contains(&z)
            });
            if ib_shore {
                if !inside(2908.,4550.,14642.,15470.) {
                    return Err("IB shore road bounds");
                }
            } else if !inside(6515., 7240., 14100., 15100.)
                && !inside(7238., 7580., 14410., 14790.) // East Palm to the station
                && !inside(4150., 6530., 14520., 14765.)
                && !inside(2600., 4270., 13300., 14700.) // Rainbow, beach and bay paths
                && !inside(4289., 4377., 14992., 15015.) // Elm approaches and circle
                && !inside(4329., 4347., 15010., 15464.) // 8th to IB Blvd
                && !inside(4480., 6680., 14200., 15530.)
                && !CORONADO_BOUNDS.into_iter().any(|([w,e,n,s],_)| inside(w,e,n,s))
                && !inside(2100., 2230., 9280., 9490.) // Coronado Bay Road northbound repair
                && !(inside(2135., 2545., 9376., 10798.) && input.iter().all(|&[x,y,z]| {
                    // Eastern through lanes only, clear of the west Cays overpass.
                    (x - (2192. + 0.28*(z-9502.))).abs() <= 27. && (-1.0..=10.).contains(&y)
                }))
                && !inside(6880., 7100., 13200., 14110.)
            {
                return Err("deck bounds");
            }
            let mut tri = input;
            if vertical {
                // Keep the authored traffic-facing winding. Never admit a
                // sloped surface through the non-drivable barrier path.
                if deck_area(tri).abs() > 1e-7 || wall_area(tri) <= 1e-7 {
                    return Err("invalid wall");
                }
            } else {
                // Choose the same fan root for reversed or cyclic duplicates.
                tri.sort_by_key(|p| p.map(f32::to_bits));
                let area = deck_area(tri);
                if area.abs() <= 1e-7 { return Err("degenerate deck"); }
                if area < 0. { tri.swap(1, 2); }
            }
            let points = tri.map(|p| p.map(f64::from));
            let span = |axis: usize, offset: f64| {
                let ids = points.map(|p| ((p[axis] + offset) / 10.).floor() as i32);
                *ids.iter().min().unwrap()..=*ids.iter().max().unwrap()
            };
            let mut covered = false;
            for i in span(0, ox) {
                for j in span(2, oz) {
                    remaining = remaining.checked_sub(1).ok_or("deck work cap")?;
                    let key = (10 * i, -10 * j);
                    let x = f64::from(key.0) - ox;
                    let z = -f64::from(key.1) - oz;
                    let poly = clip_deck(&points, 0, x, true);
                    let poly = clip_deck(&poly, 0, x + 10., false);
                    let poly = clip_deck(&poly, 2, z, true);
                    let poly = clip_deck(&poly, 2, z + 10., false);
                    for k in 2..poly.len() {
                        let mut face = [poly[0], poly[k-1], poly[k]].map(|p| p.map(|v| v as f32));
                        let area = if vertical { wall_area(face) } else { deck_area(face) };
                        if area.abs() <= 1e-7 { continue; } // edge-only or collapsed by f32
                        if area < 0. { face.swap(1, 2); }
                        pieces.entry(key).or_default().push(face);
                        covered = true;
                    }
                }
            }
            if !covered { return Err("empty deck face"); }
        }

        let additional = pieces.keys().filter(|k| !self.tiles.contains_key(*k)).count();
        if self.tiles.len() + additional > MAX_PAGED_TILES { return Err("catalog cap"); }
        let mut staged = Map::new();
        for (key, additions) in pieces {
            let mut mesh = IndexedMesh { points: vec![], faces: vec![], groups, tag, trail: false };
            if let Some(tile) = self.tiles.get(&key) {
                if tile.kind != TileKind::DeckOnly {
                    let TileMesh::Indexed(soil) = &tile.colliders[0] else { return Err("expected paged mesh") };
                    if soil.tag == tag { return Err("deck material"); }
                }
                if tile.kind != TileKind::Ground {
                    let Some(TileMesh::Indexed(road)) = tile.colliders.last() else { return Err("expected paged mesh") };
                    if road.groups != groups || road.tag != tag { return Err("deck material"); }
                    mesh.points.clone_from(&road.points);
                    mesh.faces.clone_from(&road.faces);
                }
            }

            let mut vertices = Map::<[u32; 3], u32>::new();
            for (i, p) in mesh.points.iter().enumerate() {
                vertices.insert([p.x, p.y, p.z].map(f32::to_bits), i as u32);
            }
            let mut seen = Set::new();
            for mut f in mesh.faces.iter().copied() {
                f.sort_unstable();
                seen.insert(f);
            }
            for triangle in additions {
                let face = triangle.map(|p| {
                    *vertices.entry(p.map(f32::to_bits)).or_insert_with(|| {
                        let index = mesh.points.len() as u32;
                        mesh.points.push(point![p[0], p[1], p[2]]);
                        index
                    })
                });
                let mut ordered = face;
                ordered.sort_unstable();
                if seen.insert(ordered) { mesh.faces.push(face); }
                if mesh.faces.len() > MAX_FACES || mesh.points.len() > MAX_VERTICES {
                    return Err("mesh cap");
                }
            }
            staged.insert(key, mesh);
        }
        for (key, mesh) in staged {
            let tile = self.tiles.entry(key).or_insert_with(|| Tile {
                kind: TileKind::DeckOnly, colliders: Vec::new(), faces: 0,
            });
            if tile.kind == TileKind::Ground {
                tile.kind = TileKind::GroundRoad;
            } else {
                tile.colliders.pop();
            }
            tile.colliders.push(TileMesh::Indexed(mesh));
            tile.faces = tile.colliders.iter().map(TileMesh::faces).sum();
        }
        Ok(())
    }

    // Keep vertical barriers on their own non-drivable collider. They
    // travel with the page and consume the normal live triangle budget.
    pub(crate) fn add_walls(
        &mut self, faces: &[[[f32; 3]; 3]], groups: InteractionGroups, tag: u128,
    ) -> Result<()> {
        if faces.is_empty() { return Ok(()); }
        let mut patch = Self {
            frame: self.frame, revision: self.revision, tiles: Map::new(),
            owners: Map::new(), widened: Map::new(),
        };
        patch.add_clipped(faces, groups, tag, true, false)?;
        self.append_layer(patch, false)
    }

    // Clip the loose surface on the same ten-metre seams as a deck, but
    // keep it out of the street overview and frontage lookup. Run after
    // street replacement. Never retag the existing survey.
    pub(crate) fn add_trail_surface(
        &mut self, faces: &[[[f32; 3]; 3]], groups: InteractionGroups,
        tag: u128, trail: bool,
    ) -> Result<()> {
        let mut patch = Self {
            frame: self.frame, revision: self.revision, tiles: Map::new(),
            owners: Map::new(), widened: Map::new(),
        };
        patch.add_deck(faces, groups, tag)?;
        self.append_layer(patch, trail)
    }

    // Grid-aligned infill can share an existing page without rewriting its
    // pavement, trail flags or dependencies. Reject any cell spanning pages.
    pub(crate) fn add_street_ground(
        &mut self, quads: impl Iterator<Item = [[f32; 3]; 4]>, groups: InteractionGroups, tag: u128,
    ) -> Result<()> {
        let mut patch = Self { frame:self.frame, revision:self.revision, tiles:Map::new(), owners:Map::new(), widened:Map::new() };
        for quad in quads {
            let [x, _, z] = quad[0];
            let east = (self.frame[0] + f64::from(x)).round() as i32;
            let north = (-self.frame[1] - f64::from(z)).round() as i32;
            let k = (east.div_euclid(10)*10, -(-north).div_euclid(10)*10);
            let pts = quad.map(|[x, y, z]| point![x, y, z]);
            if !pts.iter().all(|p| in_tile(p, k, self.frame) && (0.5..=35.).contains(&p.y)) {
                return Err("street ground outside page");
            }
            let tile = patch.tiles.entry(k).or_insert_with(|| Tile {
                kind: TileKind::Ground, faces: 0,
                colliders: vec![TileMesh::Indexed(IndexedMesh {
                    points: Vec::new(), faces: Vec::new(), groups, tag, trail: false,
                })],
            });
            let TileMesh::Indexed(mesh) = &mut tile.colliders[0] else { return Err("street mesh") };
            if tile.faces >= 8 { return Err("street ground density"); }
            // Weld adjacent 5 m quads before cooking internal edges.
            let [nw,sw,ne,se] = pts.map(|p| {
                if let Some(i) = mesh.points.iter().position(|a| *a == p) { return i as u32; }
                let i = mesh.points.len() as u32;
                mesh.points.push(p);
                i
            });
            mesh.faces.extend([[nw,sw,ne],[ne,sw,se]]);
            tile.faces += 2;
        }
        self.append_layer(patch, false)
    }

    fn append_layer(&mut self, patch: Self, trail: bool) -> Result<()> {
        let added = patch.tiles.keys().filter(|k| !self.tiles.contains_key(*k)).count();
        if self.tiles.len() + added > MAX_PAGED_TILES { return Err("catalog cap"); }
        for (key, mut part) in patch.tiles {
            let TileMesh::Indexed(mut mesh) = part.colliders.remove(0) else {
                return Err("expected clipped layer");
            };
            mesh.trail = trail;
            let tile = self.tiles.entry(key).or_insert_with(|| Tile {
                kind: TileKind::Ground, colliders: Vec::new(), faces: 0,
            });
            let end = tile.colliders.len() - usize::from(tile.kind != TileKind::Ground);
            tile.faces += part.faces;
            tile.colliders.insert(end, TileMesh::Indexed(mesh));
            if tile.kind == TileKind::DeckOnly { tile.kind = TileKind::GroundRoad; }
        }
        Ok(())
    }

    // Transform verified, paged geometry before any mesh is cooked. Every
    // shared vertex uses the same mapping, including adjoining dirt. Register
    // any crossed east/west boundaries as residency dependencies so the old
    // owner is present before a wheel can reach its extended triangle.
    pub(crate) fn widen_road_x(&mut self, bounds: [f64; 4], map: impl Fn(f64, f64) -> f64) -> Result<()> {
        let [west, north, east, south] = bounds;
        let mut affected = Set::new();
        for (&key, tile) in &mut self.tiles {
            let left = key.0 as f64 - self.frame[0];
            let top = -(key.1 as f64) - self.frame[1];
            if left + 20. < west || left - 10. > east || top + 20. < north || top - 10. > south { continue; }
            for layer in &mut tile.colliders {
                let TileMesh::Indexed(mesh) = layer else { return Err("expected paged mesh") };
                for p in &mut mesh.points {
                    let x = map(p.x.into(), p.z.into()) as f32;
                    if x == p.x { continue; }
                    if !x.is_finite() || (p.x - x).abs() > 5. { return Err("invalid widening"); }
                    p.x = x;
                    if (x as f64) < left - 0.003 { affected.insert(((key.0-10, key.1), key)); }
                    if x as f64 > left + 10.003 { affected.insert(((key.0+10, key.1), key)); }
                }
            }
        }
        for (adjacent, owner) in affected {
            if self.tiles.contains_key(&adjacent) {
                self.widened.entry(adjacent).or_default().insert(owner);
            }
        }
        Ok(())
    }

    // Match a civic frontage to an actual road triangle near its elevation.
    // The overlay also contains sites beyond the installed street network.
    // Never send those sites to GPS or refuel a driver on a different deck.
    pub(crate) fn street_stop(&self, [x, y, z]: [f32; 3]) -> Option<[f32; 3]> {
        let east = ((self.frame[0] + f64::from(x)) / 10.).floor() as i32 * 10;
        let north = ((-self.frame[1] - f64::from(z)) / 10.).ceil() as i32 * 10;
        let mut best = None;
        let mut distance = 25.0;
        // Include seam owners one cell beyond the search radius.
        for dx in -4..=4 {
            for dn in -4..=4 {
                let Some(tile) = self.tiles.get(&(east + dx * 10, north + dn * 10)) else { continue };
                if tile.kind == TileKind::Ground { continue; }
                let Some(TileMesh::Indexed(road)) = tile.colliders.last() else { continue };
                for face in &road.faces {
                    let [a,b,c] = face.map(|i| road.points[i as usize]);
                    let p = (a.coords + b.coords + c.coords) / 3.;
                    let d = (p.x - x).hypot(p.z - z);
                    if d < distance && (y - p.y).abs() < 2. {
                        best = Some([p.x, p.y, p.z]);
                        distance = d;
                    }
                }
            }
        }
        best
    }
    pub fn kind(&self, key: Key) -> Option<TileKind> { self.tiles.get(&key).map(|t|t.kind) }
    pub fn revision(&self) -> Revision { self.revision }
    fn closure(&self, initial: &Set<Key>) -> Result<Set<Key>> {
        self.bounded_closure(initial, MAX_KEYS)
    }
    fn bounded_closure(&self, initial: &Set<Key>, cap: usize) -> Result<Set<Key>> {
        if initial.len() > cap { return Err("window cap"); }
        let mut keys = initial.clone();
        // A lateral pad reaches one adjacent cell. Only original seam
        // dependencies propagate from there, never a chain of other pads.
        if !self.widened.is_empty() {
            for k in initial {
                if let Some(owners) = self.widened.get(k) { keys.extend(owners); }
            }
            if keys.len() > cap { return Err("window cap"); }
        }
        let mut queue: Vec<_> = keys.iter().copied().collect();
        while let Some(k) = queue.pop() {
            if !self.tiles.contains_key(&k) { return Err("unreviewed tile"); }
            if let Some(os) = self.owners.get(&k) {
                for &o in os { if keys.insert(o) { queue.push(o); } }
            }
            if keys.len()>cap { return Err("window cap"); }
        }
        Ok(keys)
    }
}

pub type Needs = Map<u128, Set<Key>>;
pub struct Scene<'a> {
    pub colliders: &'a mut ColliderSet,
    pub bodies: &'a mut RigidBodySet,
    pub islands: &'a mut IslandManager,
    pub query: &'a mut QueryPipeline,
}
struct Live { handles: Vec<ColliderHandle>, expected:Vec<Collider>, faces: usize }
pub struct MixedRing {
    catalog: Catalog,
    road_overview: Option<(u8, String)>,
    live: Map<Key, Live>,
    room_limit: usize,
    epoch: u64,
}
pub struct Plan {
    revision: Revision,
    epoch: u64,
    needs: Needs,
    pins: Set<Key>,
    keys: Set<Key>,
    ready: Set<u128>,
}
impl Plan {
    pub fn epoch(&self)->u64 { self.epoch }
    pub fn keys(&self)->&Set<Key> { &self.keys }
    pub fn acknowledge(&mut self, transport_session: u128, rev: Revision, epoch: u64, ordered: &[Key])->bool {
        rev==self.revision && epoch==self.epoch && self.needs.contains_key(&transport_session)
            && self.keys.iter().eq(ordered.iter()) && self.ready.insert(transport_session)
    }
}
impl MixedRing {
    pub fn new(catalog: Catalog)->Self {
        let road_overview = catalog.road_overview();
        Self { catalog, road_overview, live:Map::new(), epoch:0, room_limit:MAX_KEYS }
    }
    // The offline island audit distinguishes an unsurveyed footprint from a
    // failed page installation. The latter must still fail the check.
    #[cfg(test)]
    pub(super) fn has_reviewed_tile(&self, key: Key) -> bool {
        self.catalog.kind(key).is_some()
    }
    pub(crate) fn enable_free_drive(&mut self) {
        self.room_limit = FREE_DRIVE_KEYS;
    }
    pub(crate) fn road_overview(&self) -> Option<&(u8, String)> {
        self.road_overview.as_ref()
    }
    // Only consulted when the normal safety rays would stop a jump.
    // Look up live handles so either side of a clipped seam can qualify.
    pub(crate) fn trail_hit(&self, handle: ColliderHandle) -> bool {
        self.live.iter().any(|(key, page)| {
            page.handles.iter().position(|&h| h == handle).is_some_and(|i|
                matches!(&self.catalog.tiles[key].colliders[i], TileMesh::Indexed(m) if m.trail))
        })
    }
    fn requested(&self, needs:&Needs,pins:&Set<Key>)->Result<Set<Key>> {
        if needs.len()>2 || needs.iter().any(|(&id, keys)|id==0 || keys.is_empty()) { return Err("cohort"); }
        self.catalog.closure(&needs.values().flatten().chain(pins).copied().collect())
    }
    fn preflight(&self, keys:&Set<Key>, reserve:usize)->Result<usize> {
        self.bounded_peak(keys, reserve, MAX_KEYS)
    }
    fn bounded_peak(&self, keys:&Set<Key>, reserve:usize, cap:usize)->Result<usize> {
        if !(MIN_RESERVE..=LIMIT).contains(&reserve) { return Err("reserve"); }
        let mut peak=reserve;
        let mut count=self.live.len();
        for t in self.live.values() { peak=peak.checked_add(t.faces).ok_or("capacity")?; }
        for k in keys {
            if !self.live.contains_key(k) {
                count+=1;
                peak=peak.checked_add(self.catalog.tiles.get(k).ok_or("unreviewed tile")?.faces).ok_or("capacity")?;
            }
        }
        if peak>LIMIT || count>cap { return Err("atomic peak"); }
        Ok(peak)
    }
    pub fn prepare(&mut self, needs:&Needs, pins:&Set<Key>, reserve:usize)->Result<Plan> {
        self.epoch=self.epoch.checked_add(1).ok_or("epoch overflow")?;
        if self.epoch>(1u64<<53)-1 { return Err("epoch overflow"); }
        let keys=self.requested(needs,pins)?;
        self.preflight(&keys,reserve)?;
        Ok(Plan{revision:self.catalog.revision,epoch:self.epoch,needs:needs.clone(),pins:pins.clone(),keys,ready:Set::new()})
    }
    fn validate_live(&self, colliders:&ColliderSet)->bool {
        self.live.iter().all(|(key,t)| {
            let expected=&self.catalog.tiles[key];
            t.faces==expected.faces && t.handles.len()==expected.colliders.len() &&
                t.handles.iter().zip(&t.expected).all(|(&h,c)|colliders.get(h).is_some_and(|a|identical(a,c)))
        })
    }
    pub fn commit(&mut self, s:&mut Scene, plan:Plan, needs:&Needs,pins:&Set<Key>,reserve:usize)->Result<usize> {
        if plan.epoch!=self.epoch || plan.revision!=self.catalog.revision || &plan.needs!=needs ||
            &plan.pins!=pins || !plan.ready.iter().eq(needs.keys()) ||
            self.requested(needs,pins)?!=plan.keys { return Err("stale or incomplete"); }
        if !self.validate_live(s.colliders) { return Err("live binding"); }
        self.apply(s,&plan.keys,reserve,MAX_KEYS)
    }
    /// Read-only planning for alternative braking windows. Only sync_room can
    /// publish the final union, after validating the live collision bindings.
    pub(crate) fn room_fits(&self, requested: &Set<Key>, reserve: usize) -> bool {
        self.catalog.bounded_closure(requested, self.room_limit)
            .and_then(|keys| self.bounded_peak(&keys, reserve, self.room_limit))
            .is_ok()
    }
    /// Server-authoritative collision paging for an already installed full map.
    /// There is no client visual attachment during this synchronous room tick.
    pub(crate) fn sync_room(
        &mut self,
        scene: &mut Scene,
        requested: &Set<Key>,
        reserve: usize,
    ) -> Result<usize> {
        let keys = self.catalog.bounded_closure(requested, self.room_limit)?;
        if !self.validate_live(scene.colliders) {
            return Err("live binding");
        }
        if keys.iter().eq(self.live.keys()) {
            return self.bounded_peak(&keys, reserve, self.room_limit);
        }
        self.apply(scene, &keys, reserve, self.room_limit)
    }
    fn apply(&mut self, s: &mut Scene, keys: &Set<Key>, reserve: usize, cap: usize) -> Result<usize> {
        let peak = self.bounded_peak(keys, reserve, cap)?;
        let mut pending = Vec::new();
        for &key in keys {
            if !self.live.contains_key(&key) {
                let tile = &self.catalog.tiles[&key];
                let expected = tile
                    .colliders
                    .iter()
                    .map(TileMesh::cook)
                    .collect::<Result<Vec<_>>>()?;
                pending.push((key, tile.faces, expected));
            }
        }
        // Cook everything before modifying the live scene. Put all incoming
        // dependencies in place before removing the outgoing native shapes.
        for (key, faces, expected) in pending {
            let handles = expected
                .iter()
                .cloned()
                .map(|c| s.colliders.insert(c))
                .collect();
            self.live.insert(
                key,
                Live {
                    handles,
                    faces,
                    expected,
                },
            );
        }
        self.live.retain(|k, t| {
            if keys.contains(k) {
                return true;
            }
            for &h in &t.handles {
                s.colliders.remove(h, s.islands, s.bodies, true).unwrap();
            }
            false
        });
        s.query.update(s.colliders);
        self.epoch = self.epoch.checked_add(1).expect("validated epoch");
        Ok(peak)
    }
    /// Room caller must also enforce the real body/stopping envelope, layer,
    /// guardrails and unrelated collision inventory before stepping physics.
    pub fn covers(&self, colliders:&ColliderSet, needs:&Needs,pins:&Set<Key>)->bool {
        self.validate_live(colliders) && self.requested(needs,pins).is_ok_and(|ks|ks.iter().all(|k|self.live.contains_key(k)))
    }
    pub(crate) fn live_collider_count(&self) -> usize { self.live.values().map(|tile| tile.handles.len()).sum() }
    pub fn resident(&self)->Set<Key> { self.live.keys().copied().collect() }
}

// Free Drive cartography is independent of the resident physics ring. Sample
// only the road layer at pixel centers, discarding elevation and topology.
// A sparse scanline mask avoids sending any vertices or private meshes.
impl Catalog {
    fn road_overview(&self) -> Option<(u8, String)> {
        use std::fmt::Write;
        const MAX_REPLY: usize = 512 * 1024;
        let mut pixels = Map::<(i32, i32), u64>::new();
        for tile in self.tiles.values().filter(|t| t.kind != TileKind::Ground) {
            let mesh = tile.colliders.last()?;
            let vertices = mesh.vertices();
            let indices = match mesh {
                TileMesh::Indexed(m) => m.faces.as_slice(),
                TileMesh::Native(c) => c.shape().as_trimesh()?.indices(),
            };
            for face in indices {
                let [a, b, c] = face.map(|index| vertices[index as usize]);
                let first = ((a.z.min(b.z).min(c.z) - 1.) / 2.).ceil() as i32;
                let end = ((a.z.max(b.z).max(c.z) - 1.) / 2.).ceil() as i32;
                // Tile ownership includes adjacent seam pieces. A malformed span
                // must not turn optional cartography into unbounded work.
                if end - first > 128 { return None; }
                for row in first..end {
                    let z = (row * 2 + 1) as f32;
                    let (mut left, mut right) = (f32::INFINITY, f32::NEG_INFINITY);
                    for (p, q) in [(a,b), (b,c), (c,a)] {
                        if (p.z > z) == (q.z > z) { continue; }
                        let x = p.x + (q.x - p.x) * ((z - p.z) / (q.z - p.z));
                        left = left.min(x);
                        right = right.max(x);
                    }
                    let start = ((left - 1.) / 2.).ceil() as i32;
                    let stop = ((right - 1.) / 2.).ceil() as i32;
                    if !left.is_finite() || !right.is_finite() { continue; }
                    if stop - start > 128 { return None; }
                    for x in start..stop {
                        *pixels.entry((row, x.div_euclid(64))).or_default() |= 1u64 << x.rem_euclid(64);
                    }
                }
            }
        }
        // Prefer 2 m detail. On a very dense map coarsen the whole image,
        // never truncate a district or interfere with room admission.
        for metres in [2, 4, 8, 16, 32, 64] {
            let mut encoded = String::new();
            let mut run: Option<(i32, i32, i32)> = None;
            for (&(z, block), &bits) in &pixels {
                let mut occupied = bits;
                while occupied != 0 {
                    let x = block * 64 + occupied.trailing_zeros() as i32;
                    occupied &= occupied - 1;
                    match run {
                        Some((row, start, last)) if row == z && last + 1 == x => run = Some((row, start, x)),
                        other => {
                            if let Some((row, start, last)) = other {
                                write!(encoded, "{row},{start},{};", last - start + 1).ok()?;
                            }
                            run = Some((z, x, x));
                        }
                    }
                }
                if encoded.len() > MAX_REPLY { break; }
            }
            let (row, start, last) = run?;
            write!(encoded, "{row},{start},{};", last - start + 1).ok()?;
            if encoded.len() <= MAX_REPLY { return Some((metres, encoded)); }
            let mut coarse = Map::<(i32, i32), u64>::new();
            for ((z, block), mut bits) in pixels {
                while bits != 0 {
                    let x = (block * 64 + bits.trailing_zeros() as i32).div_euclid(2);
                    bits &= bits - 1;
                    *coarse.entry((z.div_euclid(2), x.div_euclid(64))).or_default() |= 1u64 << x.rem_euclid(64);
                }
            }
            pixels = coarse;
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn put_mesh(b:&mut Vec<u8>, x:f32, y:f32, z:f32) {
        for n in [4u32,2] { b.extend(n.to_le_bytes()); }
        for p in [[x,y,z],[x,y,z+10.],[x+10.,y,z],[x+10.,y,z+10.]] {
            for a in p { b.extend(a.to_le_bytes()); }
        }
        for a in [0u32,1,2,2,1,3] { b.extend(a.to_le_bytes()); }
    }
    fn fixture()->Vec<u8> {
        let mut b=b"AVMIX001".to_vec();
        for a in [0f64,0.] { b.extend(a.to_le_bytes()); }
        for a in [3u32,0] { b.extend(a.to_le_bytes()); }
        for (x,kind) in [(0i32,3u32),(10,2),(20,3)] {
            b.extend(x.to_le_bytes());b.extend(0i32.to_le_bytes());b.extend(kind.to_le_bytes());
            if kind==3 { put_mesh(&mut b,x as f32,-0.25,0.); }
            put_mesh(&mut b,x as f32,0.,0.);
        }
        b
    }
    fn open(b:&[u8])->Result<Catalog> {
        Catalog::decode(b,Sha256::digest(b).into(),InteractionGroups::all(),2,1)
    }
    #[test]
    fn regional_ground_pages_keep_road_order_and_reject_spills() {
        let groups = InteractionGroups::all();
        let b = fixture();
        let mut c = Catalog::decode_paged(&b,Sha256::digest(&b).into(),groups,2,1).unwrap();
        let quad = |x: f32| [[x,1.,0.],[x,1.,10.],[x+10.,1.,0.],[x+10.,1.,10.]];
        assert!(c.add_street_ground([quad(30.),quad(41.)].into_iter(),groups,2).is_err());
        assert_eq!(c.tile_count(),3);
        c.add_street_ground([quad(10.),quad(30.)].into_iter(),groups,2).unwrap();
        assert_eq!(c.kind((10,0)),Some(TileKind::GroundRoad));
        assert_eq!(c.kind((30,0)),Some(TileKind::Ground));
        assert_eq!(c.kind((40,0)),None);
        let t = &c.tiles[&(10,0)];
        assert_eq!(t.faces,4);
        assert_eq!(t.colliders[0].cook().unwrap().user_data,2);
        assert_eq!(t.colliders[1].cook().unwrap().user_data,1);
        assert_eq!(c.tiles[&(30,0)].faces,2);
    }
    #[test]
    fn regional_palm_coronado_south_arms_keep_separate_deck_limits() {
        let mut b = b"AVMIX001".to_vec();
        for a in [0f64, 0.] { b.extend(a.to_le_bytes()); }
        for n in [4u32, 0] { b.extend(n.to_le_bytes()); }
        for east in [6970i32, 7040, 7050, 7250] {
            b.extend(east.to_le_bytes());
            b.extend((-15520i32).to_le_bytes());
            b.extend(1u32.to_le_bytes());
            put_mesh(&mut b, east as f32, 11., 15520.);
        }
        let groups = InteractionGroups::all();
        let mut catalog = Catalog::decode_paged(&b, Sha256::digest(&b).into(), groups, 2, 1).unwrap();
        catalog.grade_crossing(|_, y, _, _| y - 2., |_, _, _| false).unwrap();
        // 7050 is 35 m from the freeway cut. 7040 is in the gap
        // between the two street arms, beyond the freeway influence.
        for (east, y) in [(6970, 9.), (7040, 11.), (7050, 9.), (7250, 9.)] {
            let ground = &catalog.tiles[&(east, -15520)].colliders[0];
            assert!(ground.vertices().iter().all(|p| p.y == y));
        }
        let end = |x, z| [[x, 10., z], [x + 2., 10., z], [x, 10., z - 3.]];
        let green_bay = end(6978.49, 15524.38);
        let nestor = end(7253.31, 15521.73);
        catalog.add_deck(&[green_bay, nestor], groups, 1).unwrap();
        // Reject both an intervening street and a face with individually
        // valid vertices that would bridge the two separate openings.
        for face in [end(7040., 15521.), [green_bay[0], green_bay[1], nestor[0]]] {
            assert_eq!(catalog.add_deck(&[face], groups, 1), Err("deck bounds"));
        }
    }
    #[test]
    fn regional_palm_exit4_pages_barriers_separately_from_both_driving_levels() {
        let bytes = fixture();
        let groups = InteractionGroups::all();
        let mut catalog = Catalog::decode_paged(
            &bytes, Sha256::digest(&bytes).into(), groups, 2, 1,
        ).unwrap();
        let quad = |a, b, c, d| [[a, b, c], [a, c, d]];
        for y in [4., 11.] {
            let road = quad([7751., y, 15471.], [7751., y, 15479.],
                            [7769., y, 15479.], [7769., y, 15471.]);
            catalog.add_deck(&road, groups, 1).unwrap();
            assert!(catalog.add_walls(&road, groups, 0).is_err());
        }
        let overview = catalog.road_overview();
        let wall = quad([7752., 11., 15472.], [7768., 11., 15476.],
                        [7768., 12., 15476.], [7752., 12., 15472.]);
        assert!(catalog.add_deck(&wall, groups, 1).is_err());
        catalog.add_walls(&wall, groups, 0).unwrap();
        assert_eq!(catalog.road_overview(), overview);
        assert_eq!(catalog.street_stop([7759., 11.5, 15474.]).unwrap()[1], 11.);
        let mut ring = MixedRing::new(catalog);
        let mut scene = Scene {
            colliders: &mut ColliderSet::new(), bodies: &mut RigidBodySet::new(),
            islands: &mut IslandManager::new(), query: &mut QueryPipeline::new(),
        };
        // Only the requested half is resident at a time. The normal
        // page swap must remove and restore the wall with the two decks.
        for (key, x, z) in [(7750, 7756., 15473.), (7760, 7764., 15475.), (7750, 7756., 15473.)] {
            ring.sync_room(&mut scene, &[(key, -15470)].into(), 4).unwrap();
            assert_eq!(scene.colliders.len(), 2);
            for (origin, direction, tag) in [
                (point![x, 11.5, z + 2.], -Vector::z(), 0),
                (point![x, 13., z + 2.], -Vector::y(), 1),
                (point![x, 6., z + 2.], -Vector::y(), 1),
            ] {
                let ray = Ray::new(origin, direction);
                let (handle, t) = scene.query.cast_ray(
                    scene.bodies, scene.colliders, &ray, 3., true, QueryFilter::only_fixed(),
                ).unwrap();
                assert_eq!(scene.colliders[handle].user_data, tag);
                assert!((t - 2.).abs() < 0.001);
            }
        }
    }

    #[test]
    fn palm_deck_clips_welds_and_pages_without_replacing_lower_roads() {
        let mut b = b"AVMIX001".to_vec();
        for a in [-6970.25f64, -14650.25] { b.extend(a.to_le_bytes()); }
        for n in [2u32, 0] { b.extend(n.to_le_bytes()); }
        for (east, kind) in [(-20i32, 1u32), (-10, 3)] {
            b.extend(east.to_le_bytes());
            b.extend(0i32.to_le_bytes());
            b.extend(kind.to_le_bytes());
            let x = 6970.25 + east as f32;
            put_mesh(&mut b, x, 0., 14650.25);
            if kind == 3 { put_mesh(&mut b, x, 2., 14650.25); }
        }
        let groups = InteractionGroups::all();
        let mut catalog = Catalog::decode_paged(&b, Sha256::digest(&b).into(), groups, 2, 1).unwrap();
        let a = [6957.25, 12., 14653.25];
        let b = [6957.25, 12., 14662.25];
        let c = [6963.25, 12., 14662.25];
        let d = [6963.25, 12., 14653.25];
        let deck = [[a, b, c], [d, c, a], [c, b, a]];
        for x in [f32::NAN, 6514., 7241.] {
            assert!(catalog.add_deck(&[deck[0], [[x, 12., 14654.], b, c]], groups, 1).is_err());
            assert_eq!(catalog.tile_count(), 2);
            assert_eq!(catalog.kind((-20, 0)), Some(TileKind::Ground));
        }
        catalog.add_deck(&deck, groups, 1).unwrap();
        let first: usize = catalog.tiles.values().map(|t| t.faces).sum();
        catalog.add_deck(&deck, groups, 1).unwrap();
        assert_eq!(catalog.tiles.values().map(|t| t.faces).sum::<usize>(), first);
        assert_eq!(catalog.tile_count(), 4);
        assert_eq!(catalog.kind((-20, 0)), Some(TileKind::GroundRoad));
        assert_eq!(catalog.kind((-10, -10)), Some(TileKind::DeckOnly));
        let mut area = 0.;
        for (&key, tile) in &catalog.tiles {
            let Some(TileMesh::Indexed(road)) = tile.colliders.last() else { panic!() };
            assert!(road.points.iter().all(|p| in_tile(p, key, catalog.frame)));
            for face in &road.faces {
                let points = face.map(|i| road.points[i as usize]).map(|p| [p.x,p.y,p.z]);
                assert!(deck_area(points) > 0.);
                if points[0][1] == 12. { area += deck_area(points) / 2.; }
            }
        }
        assert!((area - 54.).abs() < 0.01);
        let keys = catalog.tiles.keys().copied().collect();
        let mut ring = MixedRing::new(catalog);
        assert!(ring.road_overview().is_some());
        assert!(!ring.room_fits(&keys, LIMIT - first + 1));
        let (mut cols, mut bodies, mut islands, mut query) = (
            ColliderSet::new(), RigidBodySet::new(), IslandManager::new(), QueryPipeline::new(),
        );
        let mut scene = Scene { colliders:&mut cols, bodies:&mut bodies, islands:&mut islands, query:&mut query };
        assert_eq!(ring.sync_room(&mut scene, &keys, 4).unwrap(), first + 4);
        assert_eq!(scene.colliders.len(), 6);
        for (x,y,z,tag,hit) in [(6958.,20.,14661.,1,12.),(6962.,8.,14655.,1,2.),(6958.,8.,14655.,2,0.)] {
            let ray = Ray::new(point![x,y,z], vector![0.,-1.,0.]);
            let (h, t) = scene.query.cast_ray(scene.bodies, scene.colliders, &ray, 30., true, QueryFilter::only_fixed()).unwrap();
            assert_eq!(scene.colliders[h].user_data, tag);
            assert!((y - t - hit).abs() < 0.001);
        }
    }

    #[test]
    fn free_drive_chart_includes_unloaded_bridge_and_excludes_ground() {
        let mut catalog = open(&fixture()).unwrap();
        catalog.tiles.get_mut(&(20,0)).unwrap().kind = TileKind::Ground;
        let ring = MixedRing::new(catalog);
        assert!(ring.resident().is_empty());
        let (spacing, spans) = ring.road_overview().unwrap();
        assert_eq!(*spacing, 2);
        assert_eq!(spans, "0,0,10;1,0,10;2,0,10;3,0,10;4,0,10;");
    }
    #[test]
    fn mixed_packet_digest_kind_and_truncation() {
        let b=fixture();let catalog=open(&b).unwrap();
        assert_eq!(catalog.kind((10,0)),Some(TileKind::DeckOnly));
        assert_eq!(catalog.kind((0,0)),Some(TileKind::GroundRoad));
        assert!(Catalog::decode(&b,[7;32],InteractionGroups::all(),2,1).is_err());
        assert!(open(&b[..b.len()-1]).is_err());
        let mut trailing=b;trailing.push(0);assert!(open(&trailing).is_err());
    }
    #[test]
    fn paged_capacity_is_independent_of_live_and_dependency_limits() {
        let mut b = fixture();
        b.truncate(32);
        let count = MAX_CATALOG as u32 + 1;
        b[24..28].copy_from_slice(&count.to_le_bytes());
        for n in 0..count {
            let x = (n as i32) * 10;
            b.extend(x.to_le_bytes());
            b.extend(0i32.to_le_bytes());
            b.extend(2u32.to_le_bytes());
            put_mesh(&mut b, x as f32, 0., 0.);
        }
        let load = |s: &[u8]| Catalog::decode_paged(
            s, Sha256::digest(s).into(), InteractionGroups::all(), 2, 1,
        );
        assert_eq!(open(&b).err(), Some("catalog cap"));
        let c = load(&b).unwrap();
        assert_eq!(c.tile_count(), count as usize);
        let too_many = (0..=MAX_KEYS).map(|i| ((i as i32)*10, 0)).collect();
        assert_eq!(c.closure(&too_many).err(), Some("window cap"));
        assert!(c.street_stop([3., 0., 4.]).is_some());
        assert!(c.street_stop([3., 6., 4.]).is_none());
        assert!(c.street_stop([3., 0., -100.]).is_none());
        let mut ring = MixedRing::new(c);
        assert!(!ring.room_fits(&too_many, 16));
        ring.enable_free_drive();
        assert!(ring.room_fits(&too_many, 16));
        assert!(!ring.room_fits(&too_many, LIMIT - 1));
        assert!(!ring.room_fits(&Set::from([(-10, 0)]), 16));
        assert!(ring.prepare(&Needs::new(), &too_many, 16).is_err());
        b[28..32].copy_from_slice(&count.to_le_bytes());
        assert_eq!(load(&b).err(), Some("catalog cap"));
        b[28..32].copy_from_slice(&0u32.to_le_bytes());
        b[24..28].copy_from_slice(&(MAX_PAGED_TILES as u32 + 1).to_le_bytes());
        assert_eq!(load(&b).err(), Some("catalog cap"));
    }
    #[test]
    fn dependency_and_retired_epoch() {
        let mut b=b"AVMIX001".to_vec();
        for a in [0f64,0.] { b.extend(a.to_le_bytes()); }
        for a in [2u32,1] { b.extend(a.to_le_bytes()); }
        for (x,mesh_x) in [(0i32,0.),(10,9.)] {
            b.extend(x.to_le_bytes());b.extend(0i32.to_le_bytes());b.extend(2u32.to_le_bytes());
            put_mesh(&mut b,mesh_x,0.,0.);
        }
        for a in [0i32,0,10,0] { b.extend(a.to_le_bytes()); }
        let c=open(&b).unwrap();
        assert_eq!(c.closure(&Set::from([(0,0)])).unwrap(),Set::from([(0,0),(10,0)]));
        let mut ring=MixedRing::new(c);
        let no_pins=Set::new();
        let needs=Needs::from([(1,Set::from([(0,0)]))]);
        let mut p=ring.prepare(&needs,&no_pins,4).unwrap();
        let rev=ring.catalog.revision();
        let order=p.keys().iter().copied().collect::<Vec<_>>();
        assert!(p.acknowledge(1,rev,p.epoch(),&order));
        assert!(ring.prepare(&Needs::from([(1,Set::from([(99,0)]))]),&no_pins,4).is_err());
        let(mut c,mut b,mut i,mut q)=(ColliderSet::new(),RigidBodySet::new(),IslandManager::new(),QueryPipeline::new());
        let mut scene=Scene{colliders:&mut c,bodies:&mut b,islands:&mut i,query:&mut q};
        assert!(ring.commit(&mut scene,p,&needs,&no_pins,4).is_err());
        assert!(ring.resident().is_empty());
    }
    #[test]
    fn mixed_ring_two_peers_atomic_deck_contact() {
        let catalog=open(&fixture()).unwrap();let rev=catalog.revision();
        let mut r=MixedRing::new(catalog);
        let(mut cols,mut bodies,mut islands,mut query)=(ColliderSet::new(),RigidBodySet::new(),IslandManager::new(),QueryPipeline::new());
        let mut s=Scene{colliders:&mut cols,bodies:&mut bodies,islands:&mut islands,query:&mut query};
        let pins=Set::from([(0,0)]);
        let mut needs=Needs::from([(1,Set::from([(0,0),(10,0)])),(2,Set::from([(10,0)]))]);
        let plan=r.prepare(&needs,&pins,4).unwrap();
        assert!(r.commit(&mut s,plan,&needs,&pins,4).is_err());
        assert!(r.resident().is_empty());
        let mut p=r.prepare(&needs,&pins,4).unwrap();
        let ordered=p.keys().iter().copied().collect::<Vec<_>>();
        assert!(!p.acknowledge(3,rev,p.epoch(),&ordered));
        for id in [1,2] { assert!(p.acknowledge(id,rev,p.epoch(),&ordered)); }
        assert_eq!(r.commit(&mut s,p,&needs,&pins,4).unwrap(),10);
        let deck=r.live[&(10,0)].handles[0];
        assert_eq!(s.colliders.len(),3);assert_eq!(s.colliders[deck].user_data,1);
        let ray=Ray::new(point![15.,2.,5.],vector![0.,-1.,0.]);
        assert_eq!(s.query.cast_ray(s.bodies,s.colliders,&ray,4.,true,QueryFilter::only_fixed()),Some((deck,2.)));
        needs.insert(1,Set::from([(20,0)]));
        assert!(r.prepare(&needs,&pins,LIMIT-5).is_err());
        assert_eq!(r.live[&(10,0)].handles[0],deck);
        let mut p=r.prepare(&needs,&pins,4).unwrap();let ordered=p.keys().iter().copied().collect::<Vec<_>>();
        for id in [1,2] {p.acknowledge(id,rev,p.epoch(),&ordered);}
        assert_eq!(r.commit(&mut s,p,&needs,&pins,4).unwrap(),14);
        assert!(r.covers(s.colliders,&needs,&pins));
        assert_eq!(r.live[&(10,0)].handles[0],deck);
        // Peer 2 disconnects; peer 1 and spawn retain land. Eviction follows last owner.
        needs.remove(&2);
        let mut p=r.prepare(&needs,&pins,4).unwrap();let ordered=p.keys().iter().copied().collect::<Vec<_>>();
        p.acknowledge(1,rev,p.epoch(),&ordered);
        r.commit(&mut s,p,&needs,&pins,4).unwrap();
        assert!(s.colliders.get(deck).is_none());assert_eq!(s.colliders.len(),4);
        // Mutation detected, no fresh commit may erase or silently rebind support.
        let h=r.live[&(20,0)].handles[0];
        s.colliders[h].set_sensor(true);
        assert!(!r.covers(s.colliders,&needs,&pins));
        let mut p=r.prepare(&needs,&pins,4).unwrap();let ordered=p.keys().iter().copied().collect::<Vec<_>>();
        p.acknowledge(1,rev,p.epoch(),&ordered);
        assert!(r.commit(&mut s,p,&needs,&pins,4).is_err());
        assert_eq!(s.colliders.len(),4);
    }
}

// Private exact-data replay entrypoint, built into the standalone native
// test executable and the server test target from this SAME source file.
// The fixture contains no drive grant and is never downloaded by public CI.
#[cfg(test)]
#[test]
#[ignore = "requires independently pinned private collision and replay bytes"]
fn private_mixed_collision_replay() {
    use std::io::Read;
    fn input(path: &str, hash: &str, max: u64) -> (Vec<u8>, Revision) {
        let p=std::env::var(path).expect("private fixture path");
        let want=std::env::var(hash).expect("approved fixture SHA256");
        let mut bytes=Vec::new();
        std::fs::File::open(p).unwrap().take(max+1).read_to_end(&mut bytes).unwrap();
        assert!(bytes.len() as u64<=max);
        let actual=Sha256::digest(&bytes);
        assert_eq!(format!("{actual:x}"),want);
        (bytes,actual.into())
    }
    let (bytes,rev)=input("AVENSKY_MIXED_PACK","AVENSKY_MIXED_SHA256",MAX_BYTES as u64);
    let catalog=Catalog::decode(&bytes,rev,InteractionGroups::all(),2,1).expect("approved catalog");
    let (frames,_)=input("AVENSKY_MIXED_FRAMES","AVENSKY_MIXED_FRAMES_SHA256",64*1024*1024);
    let mut rd=Reader(Cursor::new(&frames));
    assert_eq!(&rd.bytes::<8>().unwrap(),b"AVMFR001");
    let count=rd.u32().unwrap() as usize;
    assert!((1..=100_000).contains(&count));
    let mut ring=MixedRing::new(catalog);
    let(mut cols,mut bodies,mut islands,mut query)=(ColliderSet::new(),RigidBodySet::new(),IslandManager::new(),QueryPipeline::new());
    let mut scene=Scene{colliders:&mut cols,bodies:&mut bodies,islands:&mut islands,query:&mut query};
    let(mut ray_count,mut resets,mut peaks,mut swaps)=(0usize,0usize,0usize,0usize);
    let pins=Set::new();
    let mut previous=Set::new();
    for i in 0..count {
        let reset=rd.u32().unwrap(); assert!(reset<=1);
        if reset==1 {
            if !ring.resident().is_empty() {
                let empty=Needs::new();
                let p=ring.prepare(&empty,&pins,16).unwrap();
                ring.commit(&mut scene,p,&empty,&pins,16).unwrap();
            }
            resets+=1;previous.clear();
        }
        let nk=rd.u32().unwrap() as usize;assert!((1..=MAX_KEYS).contains(&nk));
        let ks: Set<_>=(0..nk).map(|_|rd.key().unwrap()).collect();
        assert_eq!(ks.len(),nk);
        let needs=Needs::from([(1,ks.clone())]);
        let mut p=ring.prepare(&needs,&pins,16).unwrap_or_else(|e|panic!("frame {i} prepare: {e}"));
        let expected=p.keys().iter().copied().collect::<Vec<_>>();
        assert!(p.acknowledge(1,rev,p.epoch(),&expected));
        // Deliberately test capacity/refusal and stale receipt on public
        // synthetic cases; exact-data run exercises every actual key union.
        let peak=ring.commit(&mut scene,p,&needs,&pins,16).unwrap_or_else(|e|panic!("frame {i} commit: {e}"));
        peaks=peaks.max(peak); if previous!=ks {swaps+=1;}previous=ks;
        assert!(ring.covers(scene.colliders,&needs,&pins));
        for j in 0..4 {
            let p=point![rd.f32().unwrap(),rd.f32().unwrap(),rd.f32().unwrap()];
            let start=p.y+1.5;
            let ray=Ray::new(point![p.x,start,p.z],vector![0.,-1.,0.]);
            let (mut high,mut low,mut ground)=(f32::NEG_INFINITY,f32::INFINITY,f32::NEG_INFINITY);
            let mut nroad=0;
            scene.query.intersections_with_ray(scene.bodies,scene.colliders,&ray,3.,true,QueryFilter::only_fixed(),|h,hit|{
                let y=start-hit.time_of_impact;
                match scene.colliders[h].user_data {
                    1=>{high=high.max(y);low=low.min(y);nroad+=1;},
                    2=>ground=ground.max(y),
                    _=>panic!("unclassified collider"),
                }
                true
            });
            assert!(nroad>0 && (high-p.y).abs()<=0.35 && high-low<=0.10 && ground<=high+0.01,
                "frame {i} wheel {j} road/ground contact failed: road hits {nroad}, road height {high}, competing range {}, ground {ground}",high-low);
            ray_count+=1;
        }
    }
    assert_eq!(rd.0.position() as usize,frames.len());
    println!("mixed native frame replay: frames={count} wheel_rays={ray_count} segment_resets={resets} changed_unions={swaps} peak_charge_with_reserve={peaks}");
}
