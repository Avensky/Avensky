// Room-owned, server-thread only. NOT a source validator or a movement grant.
// Only trusted server manifest code can supply a sealed batch. One immutable
// candidate/frame per instance. Keys are 10m D24 west/north window corners.
use rapier3d::prelude::*;
use std::collections::{BTreeMap as Map, BTreeSet as Set};
pub type Key = (i32, i32);
pub type Revision = [u8; 32];
pub struct Bundle {
    pub ground: Collider,
    // None = independently certified no road. Some requires the deck in this transaction.
    pub road: Option<Collider>,
    pub expects_road: bool,
    pub verified: bool,
    pub revision: Revision,
    pub key: Key,
}
struct Live {
    handles: Vec<ColliderHandle>,
    charge: usize,
}
pub struct Ring {
    rev: Revision,
    live: Map<Key, Live>,
    serial: u64,
}
pub struct Scene<'a> {
    pub set: &'a mut ColliderSet,
    pub bodies: &'a mut RigidBodySet,
    pub islands: &'a mut IslandManager,
    pub query: &'a mut QueryPipeline,
}
pub const LIMIT: usize = 20480;
fn charge(c: &Collider) -> Option<usize> {
    if !c.is_enabled() || c.is_sensor() || c.parent().is_some() {
        return None;
    }
    let n = c.shape().as_trimesh()?.num_triangles();
    (1..=800).contains(&n).then_some(n)
}
impl Ring {
    pub fn new(rev: Revision) -> Self {
        Self {
            rev,
            live: Map::new(),
            serial: 0,
        }
    }
    pub fn begin(&mut self) -> u64 {
        self.serial = self.serial.checked_add(1).unwrap();
        self.serial
    }
    pub fn size(&self) -> usize {
        self.live.len()
    }
    pub fn handle(&self, k: Key) -> Option<ColliderHandle> {
        self.live.get(&k).map(|t| t.handles[0])
    }
    // 'need' MUST cover the entire authoritative swept footprint of every
    // occupant including braking, recovery, and any still-pinned old contacts.
    // ACK is for this exact union and epoch. Outside is blocked, never filled.
    pub fn swap(
        &mut self,
        s: &mut Scene,
        rev: Revision,
        serial: u64,
        acked: bool,
        need: &Set<Key>,
        mut incoming: Map<Key, Bundle>,
        reserve: usize,
    ) -> Result<usize, &'static str> {
        if rev != self.rev || rev == [0; 32] || serial == 0 || serial != self.serial || !acked {
            return Err("epoch/ack");
        }
        if reserve > LIMIT || need.len() > 25 || incoming.len() > 25 {
            return Err("capacity");
        }
        let mut peak = reserve;
        for t in self.live.values() {
            if t.handles
                .iter()
                .map(|h| s.set.get(*h).and_then(charge))
                .sum::<Option<usize>>()
                != Some(t.charge)
            {
                return Err("invalid live handle");
            }
            peak += t.charge;
        }
        let mut costs = Map::new();
        for &k in need {
            if self.live.contains_key(&k) {
                continue;
            }
            let p = incoming.get(&k).ok_or("missing")?;
            if k.0 % 10 != 0
                || k.1 % 10 != 0
                || !p.verified
                || p.key != k
                || p.revision != rev
                || p.expects_road != p.road.is_some()
            {
                return Err("receipt");
            }
            let n = charge(&p.ground).ok_or("ground")?
                + match &p.road {
                    None => 0,
                    Some(c) => charge(c).ok_or("road")?,
                };
            costs.insert(k, n);
            peak += n;
        }
        if costs.len() != incoming.len() {
            return Err("unsolicited");
        }
        if peak > LIMIT || self.live.len() + costs.len() > 25 {
            return Err("atomic peak");
        }
        // No fallible I/O or simulation tick inside this transaction.
        let changed = !incoming.is_empty() || need.len() != self.live.len();
        for (k, n) in costs {
            let p = incoming.remove(&k).unwrap();
            let mut handles = Vec::with_capacity(2);
            if let Some(c) = p.road {
                handles.push(s.set.insert(c))
            }
            handles.insert(0, s.set.insert(p.ground));
            self.live.insert(k, Live { handles, charge: n });
        }
        self.live.retain(|k, t| {
            if need.contains(k) {
                return true;
            }
            for &h in &t.handles {
                s.set.remove(h, s.islands, s.bodies, true).unwrap();
            }
            false
        });
        if changed {
            s.query.update(s.set)
        }
        self.begin();
        Ok(peak)
    }
}
// Conservative AABB from current to end of stopping sweep. Relative to
// quarter-metre sample centres. Reject oversize sweeps, never truncate.
pub fn sweep(from: [f64; 2], to: [f64; 2], radius: f64) -> Option<Set<Key>> {
    if !radius.is_finite()
        || radius <= 0.
        || from
            .iter()
            .chain(&to)
            .any(|v| !v.is_finite() || v.abs() > 1e7)
    {
        return None;
    }
    let axis = |a: f64, b: f64| {
        let lo = (a.min(b) - radius) / 10.;
        let hi = (a.max(b) + radius) / 10.;
        (hi - lo <= 5.).then(|| (lo.ceil() as i32 - 1)..=(hi.floor() as i32))
    };
    let mut out = Set::new();
    for i in axis(from[0] - 0.25, to[0] - 0.25)? {
        for j in axis(-from[1] - 0.25, -to[1] - 0.25)? {
            out.insert((10 * i, -10 * j));
        }
    }
    (out.len() <= 25).then_some(out)
}

// Height bytes remain NAVD88, even for the land-only trial. Do not apply
// the local offset to the on-disk samples or use it as a tidal surface.
pub fn land_window(
    key: Key,
    samples: &[u8],
    groups: InteractionGroups,
    tag: u128,
) -> Result<Collider, &'static str> {
    let (e, n) = key;
    if samples.len() != 441 * 4
        || e % 10 != 0
        || n % 10 != 0
        || !(0..1000000).contains(&e)
        || !(0..10000000).contains(&n)
    {
        return Err("window");
    }
    let mut points = Vec::with_capacity(441);
    let mut indices = Vec::with_capacity(800);
    for (i, bytes) in samples.chunks_exact(4).enumerate() {
        let y = f32::from_le_bytes(bytes.try_into().unwrap());
        // Narrow diagnostic envelope. Finite height alone never authorizes land.
        if !(2.0..=8.0).contains(&y) || y == 2.0 {
            return Err("height");
        }
        let x = i % 21;
        let z = i / 21;
        points.push(point![x as f32 * 0.5 - 5., y - 2., z as f32 * 0.5 - 5.]);
        if x < 20 && z < 20 {
            let a = i as u32;
            indices.extend([[a, a + 21, a + 1], [a + 1, a + 21, a + 22]]);
        }
    }
    let position = vector![
        (e as f64 + 5.25 - 484724.6151178514) as f32,
        0.,
        (3619815.1366035114 - n as f64 + 5.25) as f32
    ];
    Ok(ColliderBuilder::new(SharedShape::trimesh_with_flags(
        points,
        indices,
        TriMeshFlags::FIX_INTERNAL_EDGES,
    ))
    .translation(position)
    .collision_groups(groups)
    .friction(1.2)
    .user_data(tag)
    .build())
}

pub fn scene(world: &mut crate::physics::PhysicsWorld) -> Scene<'_> {
    Scene {
        set: &mut world.colliders,
        bodies: &mut world.bodies,
        islands: &mut world.island_manager,
        query: &mut world.query_pipeline,
    }
}
