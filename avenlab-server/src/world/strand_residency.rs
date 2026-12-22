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
    faces_per_window: usize,
    max_windows: usize,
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
            faces_per_window: 800,
            max_windows: 25,
        }
    }
    // Only the bundled 1 m CI fixture. Never infer resolution from untrusted bytes.
    #[cfg(test)]
    pub fn pilot_fixture(rev: Revision) -> Self {
        Self {
            faces_per_window: 200,
            ..Self::new(rev)
        }
    }
    // Separate live-room path: preverified 1 m collision, with the complete
    // immutable visual document already supplied by the normal room protocol.
    // No synthetic per-window client receipt is used.
    pub(super) fn live_room(rev: Revision) -> Self {
        Self { faces_per_window: 200, max_windows: 100, ..Self::new(rev) }
    }
    pub(super) fn swap_room(
        &mut self, s: &mut Scene, need: &Set<Key>, incoming: Map<Key, Bundle>, reserve: usize,
    ) -> Result<usize, &'static str> {
        let serial = self.begin();
        self.swap_inner(s, self.rev, serial, need, incoming, reserve)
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
        incoming: Map<Key, Bundle>,
        reserve: usize,
    ) -> Result<usize, &'static str> {
        if !acked { return Err("epoch/ack"); }
        self.swap_inner(s, rev, serial, need, incoming, reserve)
    }
    fn swap_inner(
        &mut self, s: &mut Scene, rev: Revision, serial: u64,
        need: &Set<Key>, mut incoming: Map<Key, Bundle>, reserve: usize,
    ) -> Result<usize, &'static str> {
        if rev != self.rev || rev == [0; 32] || serial == 0 || serial != self.serial {
            return Err("epoch/ack");
        }
        if reserve > LIMIT || need.len() > self.max_windows || incoming.len() > self.max_windows {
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
        if peak > LIMIT || self.live.len() + costs.len() > self.max_windows {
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

// Closed, straight-line stopping envelope for the waterless trial ONLY.
// Absolute EPSG:6340 metres and m/s (north positive). Caller supplies a
// proven minimum net deceleration and upper bound on brake delay. No further
// acceleration or steering assumed. Include alternate sweeps and old contact,
// recovery and spawn pins in the union. Err means no advance, never trim.
pub fn stopping_windows(
    at: [f64; 2],
    velocity: [f64; 2],
    radius: f64,
    delay: f64,
    decel: f64,
) -> Result<Set<Key>, &'static str> {
    if !delay.is_finite() || delay < 0. || !decel.is_finite() || decel <= 0. {
        return Err("braking");
    }
    let speed = velocity[0].hypot(velocity[1]);
    let t = delay + 0.5 * speed / decel;
    let distance = speed * t;
    if !distance.is_finite() || distance > 250. {
        return Err("range");
    }
    // Bound each sub-sweep, including both ends. Never shorten a long stop.
    let steps = ((distance / 5.).ceil() as usize).max(1);
    let mut keys = Set::new();
    let mut a = at;
    for i in 1..=steps {
        let b = [0, 1].map(|j| at[j] + velocity[j] * t * (i as f64 / steps as f64));
        keys.extend(sweep(a, b, radius).ok_or("sweep")?);
        if keys.len() > 25 {
            return Err("capacity");
        }
        a = b;
    }
    Ok(keys)
}

impl Ring {
    // Preflight before fetching or allocating any additional trial meshes.
    // Fixed resolution per room, ground only. swap still checks actual charges.
    pub fn land_delta(
        &self,
        catalog: &Set<Key>,
        need: &Set<Key>,
        pins: &Set<Key>,
        reserve: usize,
    ) -> Result<Set<Key>, &'static str> {
        if reserve < 4 || need.len() > 25 || reserve > LIMIT || !pins.is_subset(need) {
            return Err("capacity/pins");
        }
        if !need.is_subset(catalog) {
            return Err("outside");
        }
        let add: Set<_> = need
            .iter()
            .copied()
            .filter(|k| !self.live.contains_key(k))
            .collect();
        let peak = reserve
            + self.live.values().map(|l| l.charge).sum::<usize>()
            + add.len() * self.faces_per_window;
        if self.live.len() + add.len() > 25 || peak > LIMIT {
            return Err("atomic peak");
        }
        Ok(add)
    }
}

// One pending terrain transaction per room. Session IDs must come from
// authenticated transport, unique across reconnects and room recreation.
// Recompute the full stop union and independent pins immediately before commit.
pub struct TrialPlan {
    rev: Revision,
    epoch: u64,
    sessions: Set<u128>,
    ready: Set<u128>,
    keys: Set<Key>,
    delta: Set<Key>,
}
impl Ring {
    pub fn prepare_trial(
        &mut self,
        catalog: &Set<Key>,
        need: &Set<Key>,
        pins: &Set<Key>,
        sessions: &Set<u128>,
        reserve: usize,
    ) -> Result<TrialPlan, &'static str> {
        let epoch = self.begin(); // even a failed replan retires the old token
        if self.rev == [0; 32]
            || sessions.contains(&0)
            || sessions.len() > 2
            || sessions.is_empty() != need.is_empty()
            || epoch > (1u64 << 53) - 1
        {
            return Err("trial cohort");
        }
        let delta = self.land_delta(catalog, need, pins, reserve)?;
        Ok(TrialPlan {
            rev: self.rev,
            epoch,
            sessions: sessions.clone(),
            ready: Set::new(),
            keys: need.clone(),
            delta,
        })
    }
}
impl TrialPlan {
    pub fn epoch(&self) -> u64 {
        self.epoch
    }
    pub fn delta(&self) -> &Set<Key> {
        &self.delta
    }
    // Accept only an exact echo of the ordered full plan after render staging.
    pub fn acknowledge(
        &mut self,
        session: u128,
        revision: Revision,
        epoch: u64,
        ordered: &[Key],
    ) -> bool {
        revision == self.rev
            && epoch == self.epoch
            && self.sessions.contains(&session)
            && ordered.len() == self.keys.len()
            && self.keys.iter().eq(ordered.iter())
            && self.ready.insert(session)
    }
    pub fn commit(
        self,
        ring: &mut Ring,
        scene: &mut Scene,
        catalog: &Set<Key>,
        current: &Set<Key>,
        pins: &Set<Key>,
        sessions: &Set<u128>,
        incoming: Map<Key, Bundle>,
        reserve: usize,
    ) -> Result<usize, &'static str> {
        if sessions != &self.sessions
            || self.ready != self.sessions
            || current != &self.keys
            || self.epoch != ring.serial
            || self.rev != ring.rev
        {
            return Err("stale or incomplete");
        }
        if ring.land_delta(catalog, current, pins, reserve)? != self.delta
            || !incoming.keys().eq(self.delta.iter())
            || incoming
                .values()
                .any(|b| b.road.is_some() || charge(&b.ground) != Some(ring.faces_per_window))
        {
            return Err("trial delta");
        }
        ring.swap(
            scene, self.rev, self.epoch, true, current, incoming, reserve,
        )
    }
}

// Room thread only. Use transport-authenticated unique connection IDs; no
// client-supplied positions, deadlines, session IDs or interest sets.
// Close admission on cohort change, timeout or abort. Preserve live support
// while braking. Always recheck authoritative stopping coverage each tick.
// Camera halos are per peer. Only swept support and room pins consume
// collision slots. Never drop safety keys to satisfy either limit.
#[derive(Clone, PartialEq, Eq)]
pub struct PeerView {
    pub visual: Set<Key>,
    pub support: Set<Key>,
}
pub type Views = Map<u128, PeerView>;
use std::time::Instant as TrialClock;
pub struct TrialExchange {
    reviewed: Set<Key>,
    ring: Ring,
    pending: Option<ExchangeStep>,
    mounted: Views,
    confirmed: Option<(u64, Set<Key>)>,
    // Hold immutable geometry through the confirmed epoch. Rapier uses
    // copy-on-write for shape edits. Even an equivalent replacement must rebind.
    bound: Map<Key, (SharedShape, InteractionGroups, u128)>,
}
struct ExchangeStep {
    epoch: u64,
    deadline: TrialClock,
    views: Views,
    pins: Set<Key>,
    plan: Option<TrialPlan>, // consumed exactly once at the server swap
    visible: Set<u128>,
}
impl TrialExchange {
    pub fn new(proof: &LandProof) -> Self {
        Self::from_keys(proof.rev, proof.hashes.keys().copied().collect())
    }
    fn from_keys(rev: Revision, reviewed: Set<Key>) -> Self {
        Self {
            reviewed,
            ring: Ring::new(rev),
            pending: None,
            mounted: Views::new(),
            confirmed: None,
            bound: Map::new(),
        }
    }
    pub fn ring(&self) -> &Ring {
        &self.ring
    }
    pub fn abort(&mut self) {
        self.confirmed = None;
        self.pending = None;
    }
    // One end-to-end deadline includes preparation and visible confirmation.
    // Caller must retire timed-out connections before retrying ambiguous
    // commits. An abort never tears down colliders under an occupant.
    pub fn stage(
        &mut self,
        catalog: &Set<Key>,
        views: &Views,
        pins: &Set<Key>,
        reserve: usize,
        deadline: TrialClock,
    ) -> Result<(u64, Set<Key>), &'static str> {
        self.confirmed = None;
        if self.pending.is_some() {
            return Err("pending exchange");
        }
        if deadline <= TrialClock::now()
            || views.len() > 2
            || views.iter().any(|(id, v)| {
                v.support.is_empty()
                    || !pins.is_subset(&v.visual)
                    || !v.support.is_subset(&v.visual)
                    || v.visual.len() > 25
                    || !v.visual.is_subset(&self.reviewed)
                    || !v.visual.is_subset(catalog)
                    || self
                        .mounted
                        .get(id)
                        .is_some_and(|old| old.visual.union(&v.visual).count() > 25)
            })
        {
            return Err("view bounds");
        }
        let keys = views
            .values()
            .flat_map(|v| &v.support)
            .chain(pins)
            .copied()
            .collect();
        let sessions = views.keys().copied().collect();
        let plan = self
            .ring
            .prepare_trial(catalog, &keys, pins, &sessions, reserve)?;
        let epoch = plan.epoch();
        let delta = plan.delta().clone();
        self.pending = Some(ExchangeStep {
            epoch,
            deadline,
            views: views.clone(),
            pins: pins.clone(),
            plan: Some(plan),
            visible: Set::new(),
        });
        Ok((epoch, delta))
    }
    // Separate wire opcodes for GPU-prepared and mounted receipts. Echo
    // exactly the ordered subset that this connection was assigned.
    pub fn receipt(
        &mut self,
        session: u128,
        rev: Revision,
        epoch: u64,
        keys: &[Key],
        visible: bool,
    ) -> bool {
        let Some(p) = self.pending.as_mut() else {
            return false;
        };
        if rev != self.ring.rev
            || epoch != p.epoch
            || TrialClock::now() >= p.deadline
            || !p
                .views
                .get(&session)
                .is_some_and(|v| v.visual.len() == keys.len() && v.visual.iter().eq(keys))
        {
            return false;
        }
        match (&mut p.plan, visible) {
            (Some(plan), false) => plan.ready.insert(session),
            (None, true) => p.visible.insert(session),
            _ => false,
        }
    }
    // Recompute each view independently even if their union did not change.
    pub fn install(
        &mut self,
        proof: &LandProof,
        scene: &mut Scene,
        catalog: &Set<Key>,
        current: &Views,
        pins: &Set<Key>,
        incoming: Map<Key, Bundle>,
        reserve: usize,
    ) -> Result<usize, &'static str> {
        if current
            .values()
            .any(|v| v.visual.iter().any(|k| !proof.hashes.contains_key(k)))
        {
            self.abort();
            return Err("unbound view");
        }
        let mut p = self.pending.take().ok_or("no plan")?;
        let plan = p.plan.take().ok_or("already installed")?;
        if &p.views != current || &p.pins != pins || TrialClock::now() >= p.deadline {
            return Err("expired or changed");
        }
        let sessions = current.keys().copied().collect();
        let union = current
            .values()
            .flat_map(|v| &v.support)
            .chain(pins)
            .copied()
            .collect();
        self.bound.clear();
        let peak = proof.commit(
            plan,
            &mut self.ring,
            scene,
            catalog,
            &union,
            pins,
            &sessions,
            incoming,
            reserve,
        )?;
        for &key in &union {
            let c = self.ring.handle(key).and_then(|h| scene.set.get(h))
                .ok_or("unbound installed mesh")?;
            self.bound.insert(key, (c.shared_shape().clone(), proof.groups, proof.tag));
        }
        self.pending = Some(p);
        Ok(peak)
    }
    // Single-use barrier only. No motion grant. After success the room
    // owns ongoing cohort, pin and live coverage checks.
    pub fn finish(&mut self, epoch: u64, current: &Views) -> bool {
        let Some(p) = &self.pending else { return false };
        if p.plan.is_some()
            || epoch != p.epoch
            || current.is_empty()
            || &p.views != current
            || p.visible.len() != current.len()
            || TrialClock::now() >= p.deadline
        {
            return false;
        }
        let pins = p.pins.clone();
        self.mounted = current.clone();
        self.abort();
        self.confirmed = Some((epoch, pins));
        true
    }
}
// Inside strand_residency.rs. Private trial only. Load once per room.
pub struct LandProof {
    rev: Revision,
    hashes: Map<Key, String>,
    groups: InteractionGroups,
    tag: u128,
}
impl LandProof {
    pub fn open(raw: &[u8], review: &[u8], groups: InteractionGroups, tag: u128) -> Result<Self, &'static str> {
        use sha2::{Digest, Sha256};
        if raw.len() != 111911 {
            return Err("length");
        }
        let digest = Sha256::digest(raw);
        // Pins all frame fields, HOLD, source generation, masks and window hashes.
        if format!("{digest:x}")
            != "1a04ce99b69b8fb08adc40faa272e647876382ec427558370838d9f03cc5d510"
        {
            return Err("revision");
        }
        #[derive(serde::Deserialize)]
        struct Index {
            windows: Vec<(i32, i32, String)>,
        }
        let index: Index = serde_json::from_slice(raw).map_err(|_| "index")?;
        // Private v24, low bit first in pinned index order. The wider
        // acquisition list is not an admission mask, even for visuals.
        if index.windows.len() != 1289 || review.len() != 162
            || format!("{:x}", Sha256::digest(review))
                != "e938b3f2516440cf95bfc924ad55f211e74554fef5bc5db7237cfbd0753c7bf4"
        {
            return Err("review mask");
        }
        let hashes: Map<_, _> = index
            .windows
            .into_iter()
            .enumerate()
            .filter(|(i, _)| review[i / 8] & (1 << (i % 8)) != 0)
            .map(|(_, (e, n, h))| ((e, n), h))
            .collect();
        if hashes.len() != 351 {
            return Err("catalog");
        }
        Ok(Self {
            rev: digest.into(),
            hashes,
            groups,
            tag,
        })
    }
    pub(super) fn reviewed_keys(&self) -> impl Iterator<Item = Key> + '_ {
        self.hashes.keys().copied()
    }
    pub(super) fn verify_source(&self, key: Key, raw: &[u8]) -> Result<(), &'static str> {
        let mesh = land_window(key, raw, self.groups, self.tag)?;
        self.check(key, &mesh).ok_or("source window hash/placement")
    }
    // Coordinate identity survives Parry's vertex reordering. Do not just
    // hash vertices in storage order or accept a caller-supplied receipt.
    fn placement(k: Key, c: &Collider, groups: InteractionGroups, tag: u128) -> Option<()> {
        let at = Isometry::translation(
            (k.0 as f64 + 5.25 - 484724.6151178514) as f32,
            0.,
            (3619815.1366035114 - k.1 as f64 + 5.25) as f32,
        );
        if c.position() != &at
            || charge(c) != Some(800)
            || c.collision_groups() != groups
            || c.solver_groups() != InteractionGroups::all()
            || c.friction() != 1.2
            || c.contact_skin() != 0.
            || c.restitution() != 0.
            || c.restitution_combine_rule() != CoefficientCombineRule::Average
            || c.friction_combine_rule() != CoefficientCombineRule::Average
            || !c.active_hooks().is_empty()
            || c.active_collision_types() != ActiveCollisionTypes::default()
            || c.user_data != tag
        {
            return None;
        }
        Some(())
    }
    fn check(&self, k: Key, c: &Collider) -> Option<()> {
        use sha2::{Digest, Sha256};
        let expected = self.hashes.get(&k)?;
        Self::placement(k, c, self.groups, self.tag)?;
        let m = c.shape().as_trimesh()?;
        if m.vertices().len() != 441 || m.flags() != TriMeshFlags::FIX_INTERNAL_EDGES {
            return None;
        }
        let mut slots = [0u32; 441];
        let mut raw = [0u8; 1764];
        for (i, p) in m.vertices().iter().enumerate() {
            let col = ((p.x + 5.) * 2.) as usize;
            let row = ((p.z + 5.) * 2.) as usize;
            if col > 20 || row > 20 || p.x != col as f32 * 0.5 - 5. || p.z != row as f32 * 0.5 - 5.
            {
                return None;
            }
            let h = p.y + 2.;
            if !(h > 2. && h <= 8. && h - 2. == p.y) {
                return None;
            }
            let j = row * 21 + col;
            slots[i] = j as u32;
            raw[j * 4..j * 4 + 4].copy_from_slice(&h.to_le_bytes());
        }
        for (i, t) in m.indices().iter().enumerate() {
            let a = (i / 2 + i / 40) as u32;
            let want = if i % 2 == 0 {
                [a, a + 21, a + 1]
            } else {
                [a + 1, a + 21, a + 22]
            };
            for j in 0..3 {
                if *slots.get(t[j] as usize)? != want[j] {
                    return None;
                }
            }
        }
        (format!("{:x}", Sha256::digest(raw)) == *expected).then_some(())
    }
    pub fn commit(
        &self,
        plan: TrialPlan,
        ring: &mut Ring,
        scene: &mut Scene,
        catalog: &Set<Key>,
        current: &Set<Key>,
        pins: &Set<Key>,
        sessions: &Set<u128>,
        incoming: Map<Key, Bundle>,
        reserve: usize,
    ) -> Result<usize, &'static str> {
        if plan.rev != self.rev
            || ring.rev != self.rev
            || ring.faces_per_window != 800
            || current != &plan.keys
            || current.len() > 25
            || !incoming.keys().eq(plan.delta.iter())
        {
            return Err("land binding");
        }
        for &key in current {
            let ground = match incoming.get(&key) {
                Some(b) => &b.ground,
                None => ring
                    .handle(key)
                    .and_then(|h| scene.set.get(h))
                    .ok_or("missing ground")?,
            };
            self.check(key, ground).ok_or("land geometry")?;
        }
        plan.commit(
            ring, scene, catalog, current, pins, sessions, incoming, reserve,
        )
    }
}

#[test]
fn regional_strand_private_views_require_support_and_ordered_receipts() {
    let rev = [7; 32];
    let catalog: Set<_> = (1..=32).map(|i| (10 * i, 10)).collect();
    let mut ex = TrialExchange::from_keys(rev, catalog.clone());
    let mut views = Views::from([
        (
            1,
            PeerView {
                visual: catalog.iter().take(16).copied().collect(),
                support: Set::from([(10, 10)]),
            },
        ),
        (
            2,
            PeerView {
                visual: catalog.iter().skip(16).copied().collect(),
                support: Set::from([(320, 10)]),
            },
        ),
    ]);
    let deadline = TrialClock::now() + std::time::Duration::from_secs(10);
    let pins = Set::from([(20, 10)]);
    assert!(ex.stage(&catalog, &views, &pins, 4, deadline).is_err());
    views.get_mut(&2).unwrap().visual.extend(&pins);
    // A larger caller catalog must never expand the authenticated review.
    let mut subset = catalog.clone();
    subset.remove(&(30, 10)); // visual only
    let mut narrow = TrialExchange::from_keys(rev, subset);
    assert!(narrow.stage(&catalog, &views, &pins, 4, deadline).is_err());
    let (epoch, delta) = ex.stage(&catalog, &views, &pins, 4, deadline).unwrap();
    assert_eq!(delta, Set::from([(10, 10), (20, 10), (320, 10)]));
    let keys: Vec<_> = views[&1].visual.iter().copied().collect();
    assert!(!ex.receipt(2, rev, epoch, &keys, false));
    assert!(!ex.receipt(1, rev, epoch, &keys, true));
    assert!(!ex.receipt(1, rev, epoch + 1, &keys, false));
    assert!(ex.receipt(1, rev, epoch, &keys, false));
    assert!(!ex.receipt(1, rev, epoch, &keys, false));
    assert!(!ex.finish(epoch, &views));
    ex.abort();
    assert!(!ex.receipt(1, rev, epoch, &keys, false));
    assert!(ex.stage(&catalog, &views, &catalog, 4, deadline).is_err());
    views.get_mut(&1).unwrap().support.insert((320, 10));
    assert!(ex.stage(&catalog, &views, &pins, 4, deadline).is_err());
    assert_eq!(ex.ring().size(), 0);
}

// Authoritative server samples only. Coordinates are projected E,N metres.
// Delay must include the next tick, scheduling jitter and actuation latency.
// Assumed bounds must be enforced independently. This checks terrain only.
pub struct StopBounds {
    pub radius: f64,
    pub delay: f64,
    pub accel: f64,
    pub brake: f64,
}
impl StopBounds {
    // Allow arbitrary steering. Bound travelled distance even if speed
    // increases until braking starts. Include old contact. Pin reset pads separately.
    pub fn required(
        &self,
        previous: [f64; 2],
        at: [f64; 2],
        velocity: [f64; 2],
    ) -> Option<Set<Key>> {
        let radius = self.stop_radius(velocity)?;
        let mut keys = sweep(at, at, radius)?;
        keys.extend(sweep(previous, at, self.radius)?);
        (keys.len() <= 25).then_some(keys)
    }
    fn stop_radius(&self, velocity: [f64; 2]) -> Option<f64> {
        if [
            self.radius,
            self.delay,
            self.accel,
            self.brake,
            velocity[0],
            velocity[1],
        ]
        .iter()
        .any(|x| !x.is_finite())
            || self.radius < 3.01
            || self.delay <= 0.
            || self.accel < 0.
            || self.brake <= 0.
        {
            return None;
        }
        let speed = velocity[0].hypot(velocity[1]);
        let peak = speed + self.accel * self.delay;
        let stop = self.delay * (speed + peak) * 0.5 + 0.5 * peak * peak / self.brake;
        let r = self.radius + stop;
        (r.is_finite() && r <= 25.).then_some(r)
    }
}
impl TrialExchange {
    // No permission survives a new plan. Rebuild needs each tick for every
    // connected peer. A true result says nothing about walls or other players.
    // Checked meshes must remain immutable until the next exchange.
    pub fn covers_tick(
        &self,
        epoch: u64,
        needs: &Map<u128, Set<Key>>,
        pins: &Set<Key>,
        colliders: &ColliderSet,
    ) -> bool {
        let resident = |k: &Key| {
            self.ring
                .handle(*k)
                .and_then(|h| colliders.get(h))
                .zip(self.bound.get(k))
                .is_some_and(|(c, (shape, groups, tag))| {
                    std::sync::Arc::ptr_eq(&shape.0, &c.shared_shape().0)
                        && LandProof::placement(*k, c, *groups, *tag).is_some()
                })
        };
        self.confirmed
            .as_ref()
            .is_some_and(|(e, p)| *e == epoch && p == pins)
            && self.pending.is_none()
            && !needs.is_empty()
            && needs.len() == self.mounted.len()
            && !pins.is_empty()
            && pins.iter().all(resident)
            && needs.iter().all(|(id, keys)| {
                !keys.is_empty()
                    && self.mounted.get(id).is_some_and(|v| {
                        pins.is_subset(&v.visual)
                            && keys.is_subset(&v.support)
                            && keys.iter().all(resident)
                    })
            })
    }
}

mod bridge {
    // Diagnostic adapter only for ss1-offroad-g1-v21, unrotated land_window.
    // Bind the authenticated index and room revision first. Not a movement grant.
    pub const TRIAL: &str = "1a04ce99b69b8fb08adc40faa272e647876382ec427558370838d9f03cc5d510";
    const E0: f64 = 484724.6151178514;
    const N0: f64 = 3619815.1366035114;
    const EAST: f64 = 487265.25;
    const NORTH: f64 = 3609324.75;
    // Preserve f64 source input if available. Only use this for coordinates
    // already in the server collider's f32 frame. No snapping of arbitrary actors.
    pub fn collider_to_grid(rev: &str, p: [f32; 2]) -> Option<[f64; 2]> {
        if rev != TRIAL || !p.iter().all(|v| v.is_finite()) {
            return None;
        }
        let x0 = (EAST - E0) as f32;
        let z0 = (N0 - NORTH) as f32;
        let e = EAST + (f64::from(p[0]) - f64::from(x0));
        let n = NORTH - (f64::from(p[1]) - f64::from(z0));
        // Envelope only. Always intersect against immutable windows and live set.
        ((486870.25..=487400.25).contains(&e) && (3609009.75..=3610399.75).contains(&n))
            .then_some([e, n])
    }
    // Guard against a single nearest-f32 conversion in the current XZ binades.
    // Add independent allowances for transport, dynamics, braking etc. separately.
    pub fn guarded_radius(r: f64) -> Option<f64> {
        (r.is_finite() && (3.0..=25.0).contains(&r)).then_some(r + 1.0 / 1024.0)
    }
}

// The four physical walls in the pinned private snapshot have inner faces
// 24.5 m from the centre. Keep this independent from tile residency.
impl StopBounds {
    pub fn body_support(
        &self,
        previous: [f32; 2],
        current: [f32; 2],
        velocity: [f32; 2],
        walled: bool,
    ) -> Option<Set<Key>> {
        let old = bridge::collider_to_grid(bridge::TRIAL, previous)?;
        let at = bridge::collider_to_grid(bridge::TRIAL, current)?;
        let guarded = Self {
            radius: bridge::guarded_radius(self.radius)?,
            ..*self
        };
        if self.radius < 3.01 {
            return None;
        }
        let v = [f64::from(velocity[0]), -f64::from(velocity[1])];
        if walled {
            let clear = |p: [f64; 2], r: f64| {
                (p[0] - 487265.25).abs().max((p[1] - 3609324.75).abs()) + r < 24.5
            };
            if !clear(old, guarded.radius) || !clear(at, guarded.stop_radius(v)?) {
                return None;
            }
        }
        guarded.required(old, at, v)
    }
}

#[test]
fn regional_strand_tick_envelopes() {
    let bounds = StopBounds {
        radius: 3.01,
        delay: 0.30 + 1. / 60.,
        accel: 2.,
        brake: 6.,
    };
    let p = [
        (487265.25_f64 - 484724.6151178514) as f32,
        (3619815.1366035114_f64 - 3609334.75) as f32,
    ];
    let q = [p[0], p[1] - 10.];
    assert_eq!(
        bounds.body_support(p, p, [0., -2.5], true).unwrap(),
        Set::from([(487260, 3609340)])
    );
    assert_eq!(bounds.body_support(p, p, [0., -3.], true).unwrap().len(), 9);
    assert!(bounds.body_support(p, q, [0., -2.5], true).is_none());
    assert_eq!(
        bounds.body_support(p, q, [0., -2.5], false).unwrap().len(),
        2
    );
    assert!(bounds.body_support(p, q, [f32::NAN, 0.], false).is_none());
    assert!(bounds.body_support(p, q, [0., 30.], false).is_none());
    assert!(bounds.body_support([0.; 2], q, [0.; 2], false).is_none());
    assert!(StopBounds {
        brake: 0.,
        ..bounds
    }
    .body_support(p, p, [0.; 2], true)
    .is_none());
}
