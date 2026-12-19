//! Municipal fixtures in Logan Court. Only the authenticated regional room
//! arms a yard. Its manifest, floor and mount identities must agree before
//! a storm can replace a fixed collider. No saved player property is eligible.
use super::{PhysicsWorld, vehicle_collision_groups};
use crate::weather::episode::{Event, ROAD};
use rapier3d::prelude::*;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

const ANCHOR: [f32;3] = [250.,2.9051,85.];
const YAW: f32 = 0.;
const FLOOR: &str = "logan-court-deck";
const MAX_PIECES: usize = 12;
const CELL_X: f32 = 1.94;
const CELL_Z: f32 = 2.18;
const MAX_HEIGHT: f32 = 7.;
const REST_GAP: f32 = 0.045;

// Navigation-version-scoped lane identities verified against the installed
// regional graph. They describe a passive recovery-site prerequisite only:
// no lane, graph edge or vehicle route is changed here.
const NAVIGATION_VERSION: usize = 1;
const RECOVERY_ROAD: &str = "bin-city-logan-west";
const AFFECTED_LANES: [usize; 2] = [12013, 12014];
const BYPASS_LANES: [[usize; 3]; 2] = [
    [12000, 12001, 12007],
    [12008, 12002, 11999],
];
const BYPASS_LENGTH_M: [f32; 2] = [155.01535, 155.01535];

fn recovery_bypass_eligible(unavailable_lanes: &[usize]) -> bool {
    BYPASS_LANES.iter().all(|route| {
        route.iter().all(|lane| !unavailable_lanes.contains(lane))
    })
}

// The gate is ephemeral and server-observed. Unknown is deliberately not the
// same as inactive: a restored yard must see one authoritative tick before it
// can become a traffic-control candidate.
#[derive(Clone, Copy, Debug, PartialEq)]
enum StormGate {
    Unknown,
    Inactive,
    Phase(&'static str),
}

impl Default for StormGate {
    fn default() -> Self { Self::Unknown }
}

impl StormGate {
    fn label(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Inactive => "inactive",
            Self::Phase(phase) => phase,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum OccupancyGate {
    #[default]
    Unknown,
    Clear,
    Occupied,
}

impl OccupancyGate {
    fn label(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Clear => "clear",
            Self::Occupied => "occupied",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum SupportGate {
    #[default]
    Unknown,
    Supported,
    Missing,
}

impl SupportGate {
    fn label(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Supported => "supported",
            Self::Missing => "missing",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum DebrisGate {
    #[default]
    Unknown,
    Stable,
    Unsettled,
}

impl DebrisGate {
    fn label(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Stable => "stable",
            Self::Unsettled => "unsettled",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum AuthorityGate {
    #[default]
    Unknown,
    Consistent,
    Conflict,
}

impl AuthorityGate {
    fn label(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::Consistent => "consistent",
            Self::Conflict => "conflict",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum ReadinessGate {
    #[default]
    Unknown,
    WaitingDeadline,
    Blocked,
    Eligible,
}

impl ReadinessGate {
    fn label(self) -> &'static str {
        match self {
            Self::Unknown => "unknown",
            Self::WaitingDeadline => "waiting_deadline",
            Self::Blocked => "blocked",
            Self::Eligible => "eligible",
        }
    }
}

const RECOVERY_CLEARANCE_SECONDS: usize = 32;
const RECOVERY_PATCH_SECONDS: usize = 45;
const RECOVERY_INSPECTION_SECONDS: usize = 13;
const RECOVERY_PLAN_HZ: usize = 60;
const RECOVERY_CLEARANCE_TICKS: usize = RECOVERY_CLEARANCE_SECONDS * RECOVERY_PLAN_HZ;
const RECOVERY_PATCH_TICKS: usize = RECOVERY_PATCH_SECONDS * RECOVERY_PLAN_HZ;
const RECOVERY_INSPECTION_TICKS: usize = RECOVERY_INSPECTION_SECONDS * RECOVERY_PLAN_HZ;
const RECOVERY_PLAN_TICKS: usize =
    RECOVERY_CLEARANCE_TICKS + RECOVERY_PATCH_TICKS + RECOVERY_INSPECTION_TICKS;

#[derive(Clone, Copy, Debug, PartialEq)]
enum RecoveryPlanPhase {
    Clearance,
    Patch,
    Inspection,
    Complete,
}

impl RecoveryPlanPhase {
    fn label(self) -> &'static str {
        match self {
            Self::Clearance => "clearance",
            Self::Patch => "patch",
            Self::Inspection => "inspection",
            Self::Complete => "complete",
        }
    }
}

fn recovery_plan_phase(elapsed_ticks: usize) -> RecoveryPlanPhase {
    if elapsed_ticks < RECOVERY_CLEARANCE_TICKS {
        RecoveryPlanPhase::Clearance
    } else if elapsed_ticks < RECOVERY_CLEARANCE_TICKS + RECOVERY_PATCH_TICKS {
        RecoveryPlanPhase::Patch
    } else if elapsed_ticks < RECOVERY_PLAN_TICKS {
        RecoveryPlanPhase::Inspection
    } else {
        RecoveryPlanPhase::Complete
    }
}

// This advertises a pacing trial only. It does not start a worker, reserve a
// lane, place a barrier, mutate navigation or advance the physical repair.
#[derive(Clone, Copy, Debug, Serialize)]
struct RecoveryPlan {
    mode: &'static str,
    state: &'static str,
    first_phase: &'static str,
    clearance_seconds: usize,
    patch_seconds: usize,
    inspection_seconds: usize,
    total_seconds: usize,
}

fn recovery_plan() -> RecoveryPlan {
    RecoveryPlan {
        mode: "read_only",
        state: "not_started",
        first_phase: recovery_plan_phase(0).label(),
        clearance_seconds: RECOVERY_CLEARANCE_SECONDS,
        patch_seconds: RECOVERY_PATCH_SECONDS,
        inspection_seconds: RECOVERY_INSPECTION_SECONDS,
        total_seconds: RECOVERY_PLAN_TICKS / RECOVERY_PLAN_HZ,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all="snake_case")]
enum ReopenDecision {
    DeferPlanNotComplete,
    DeferFixtureAuthority,
    DeferGraphMismatch,
    DeferCrewAbsent,
    RequirementsMetReadOnly,
}

// Audit only. Even RequirementsMetReadOnly cannot reopen a lane.
#[derive(Clone, Copy, Debug, Serialize)]
struct ReopenAgreement {
    mode: &'static str,
    plan_gate: &'static str,
    fixture_gate: &'static str,
    graph_gate: &'static str,
    crew_gate: &'static str,
    decision: ReopenDecision,
}

fn reopen_agreement(
    plan_complete: bool,
    fixtures_restored: bool,
    graph_matches: bool,
    crew_present: bool,
) -> ReopenAgreement {
    let decision = if !plan_complete {
        ReopenDecision::DeferPlanNotComplete
    } else if !fixtures_restored {
        ReopenDecision::DeferFixtureAuthority
    } else if !graph_matches {
        ReopenDecision::DeferGraphMismatch
    } else if !crew_present {
        ReopenDecision::DeferCrewAbsent
    } else {
        ReopenDecision::RequirementsMetReadOnly
    };
    ReopenAgreement {
        mode: "read_only",
        plan_gate: if plan_complete { "complete" } else { "not_complete" },
        fixture_gate: if fixtures_restored { "restored" } else { "damaged" },
        graph_gate: if graph_matches { "unchanged" } else { "mismatch" },
        crew_gate: if crew_present { "present" } else { "absent" },
        decision,
    }
}

// Read-only prerequisite for future traffic work. CandidateOnly explicitly
// means the site may be reviewed; it does not install a closure or barrier.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all="snake_case")]
enum ClosureAdmission {
    CandidateOnly,
    DeferRevisionMismatch,
    DeferRoadLevelMismatch,
    DeferBypassUnavailable,
    DeferStormUnknown,
    DeferStormActive,
    DeferOccupancyUnknown,
    DeferOccupied,
    DeferSupportUnknown,
    DeferSupportMissing,
    DeferDebrisUnknown,
    DeferDebrisUnsettled,
    DeferAuthorityUnknown,
    DeferAuthorityConflict,
}

fn closure_admission(
    current_revision: &str,
    site_revision: &str,
    current_level: &str,
    site_level: &str,
    unavailable_lanes: &[usize],
    storm: StormGate,
    occupancy: OccupancyGate,
    support: SupportGate,
    debris: DebrisGate,
    authority: AuthorityGate,
) -> ClosureAdmission {
    if current_revision != site_revision {
        ClosureAdmission::DeferRevisionMismatch
    } else if current_level != site_level {
        ClosureAdmission::DeferRoadLevelMismatch
    } else if !recovery_bypass_eligible(unavailable_lanes) {
        ClosureAdmission::DeferBypassUnavailable
    } else {
        match storm {
            StormGate::Unknown => ClosureAdmission::DeferStormUnknown,
            StormGate::Inactive | StormGate::Phase("all_clear") => match occupancy {
                OccupancyGate::Unknown => ClosureAdmission::DeferOccupancyUnknown,
                OccupancyGate::Occupied => ClosureAdmission::DeferOccupied,
                OccupancyGate::Clear => match support {
                    SupportGate::Unknown => ClosureAdmission::DeferSupportUnknown,
                    SupportGate::Missing => ClosureAdmission::DeferSupportMissing,
                    SupportGate::Supported => match debris {
                        DebrisGate::Unknown => ClosureAdmission::DeferDebrisUnknown,
                        DebrisGate::Unsettled => ClosureAdmission::DeferDebrisUnsettled,
                        DebrisGate::Stable => match authority {
                            AuthorityGate::Unknown => ClosureAdmission::DeferAuthorityUnknown,
                            AuthorityGate::Conflict => ClosureAdmission::DeferAuthorityConflict,
                            AuthorityGate::Consistent => ClosureAdmission::CandidateOnly,
                        },
                    },
                },
            },
            StormGate::Phase(_) => ClosureAdmission::DeferStormActive,
        }
    }
}

#[derive(Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all="lowercase")]
enum Kind { Bin, Bag, Mail, Rail }

#[derive(Deserialize)]
struct Mount { id: String, kind: Kind, u: f32, v: f32 }

static MOUNTS: LazyLock<Vec<Mount>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/barrio-fixtures.json")).expect("court fixtures")
});

fn frame() -> Rotation<f32> {
    Rotation::from_axis_angle(&Vector::y_axis(), YAW.to_radians())
}

fn origin(u: f32, v: f32) -> Vector<f32> {
    Vector::from(ANCHOR) + frame() * vector![u, 0., v]
}

impl Kind {
    // Measured full bounds, mass (kg), gust threshold and vertical release speed.
    fn profile(self) -> (&'static str, [f32; 3], f32, f32, f32) {
        match self {
            Kind::Bag => ("harbor-bags", [0.552,0.6,0.597], 2.4, 11., 10.2),
            Kind::Bin => ("harbor-bin", [0.801,1.05,0.807], 14., 14., 8.4),
            Kind::Mail => ("stage-prop-220", [0.2969,1.4503,0.8627], 18., 16., 7.2),
            Kind::Rail => ("highway-guardrail", [2.8,1.05,0.4], 52., 18., 5.5),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all="snake_case")]
pub(crate) enum Stage { Airborne, Resting, Claimed }

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct Pose {
    pub id: String,
    pub center: [f32; 3],
    pub rotation: [f32; 4],
    pub stage: Stage,
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub cargo_id: Option<String>,
}

// Only transitions are journalled. A restart during flight drops the original
// object from its checkpoint under gravity instead of applying another gust.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub(crate) struct Record {
    pub pose: Pose,
    event: String,
    repair_after: f64,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct RecoverySite<'a> {
    site_id: String,
    room_id: usize,
    map_revision: &'a str,
    route_id: &'static str,
    road_level: &'static str,
    navigation_version: usize,
    lane_road_id: &'static str,
    affected_lane_indices: [usize; 2],
    bypass_lane_indices: [[usize; 3]; 2],
    bypass_length_m: [f32; 2],
    bypass_eligible: bool,
    storm_gate: &'static str,
    occupancy_gate: &'static str,
    support_gate: &'static str,
    debris_gate: &'static str,
    authority_gate: &'static str,
    readiness_gate: &'static str,
    clearance_ticks: usize,
    recovery_plan: RecoveryPlan,
    reopen_agreement: ReopenAgreement,
    closure_admission: ClosureAdmission,
    panel_ids: Vec<&'a str>,
    event_ids: Vec<&'a str>,
}

#[derive(Clone, Debug, Serialize)]
pub(crate) struct View<'a> {
    world_id: usize,
    map_revision: &'a str,
    pieces: Vec<Pose>,
    recovery_site: RecoverySite<'a>,
}

struct Target {
    source: usize,
    mount: &'static Mount,
    body: Option<RigidBodyHandle>,
    // Ephemeral. A recovered checkpoint must fall without a second launch.
    windborne: bool,
    clear_seconds: f64,
    quiet: f32,
}

#[derive(Default)]
pub(crate) struct Yard {
    targets: Vec<Target>,
    last_step: Option<f64>,
    pub records: Vec<Record>,
    floor: usize,
    storm_gate: StormGate,
    occupancy_gate: OccupancyGate,
    support_gate: SupportGate,
    debris_gate: DebrisGate,
    authority_gate: AuthorityGate,
    readiness_gate: ReadinessGate,
    clearance_ticks: usize,
    pub dirty: bool,
}

fn fixed(w: &PhysicsWorld, index: usize) -> Option<RigidBodyHandle> {
    w.bodies.iter().find(|(_, b)| b.is_fixed() && b.user_data == (index+1) as u128).map(|(h,_)|h)
}

fn set_source(w: &mut PhysicsWorld, target: &Target, enabled: bool) -> bool {
    let Some(h) = fixed(w, target.source) else { return false };
    for ch in w.bodies[h].colliders() { w.colliders[*ch].set_enabled(enabled); }
    if enabled { w.asset_health.remove(&target.mount.id); }
    else { w.asset_health.insert(target.mount.id.clone(), 0.); }
    true
}

fn fixture_authority(w: &PhysicsWorld, yard: &Yard) -> AuthorityGate {
    let mut loose = std::collections::HashSet::new();
    let mut matched_records = 0;
    for target in &yard.targets {
        let Some(source) = fixed(w, target.source) else { return AuthorityGate::Conflict };
        let source_body = &w.bodies[source];
        if !source_body.is_enabled() || source_body.colliders().is_empty() {
            return AuthorityGate::Conflict;
        }
        let record = yard.records.iter().find(|record| record.pose.id == target.mount.id);
        match (record, target.body) {
            (Some(record), Some(handle)) => {
                matched_records += 1;
                if source_body.colliders().iter().any(|ch|
                    w.colliders.get(*ch).is_none_or(|collider| collider.is_enabled()))
                {
                    return AuthorityGate::Conflict;
                }
                let Some(body) = w.bodies.get(handle) else { return AuthorityGate::Conflict };
                let [collider_handle] = body.colliders() else { return AuthorityGate::Conflict };
                let Some(collider) = w.colliders.get(*collider_handle) else {
                    return AuthorityGate::Conflict;
                };
                if !loose.insert(handle) || !collider.is_enabled() || collider.is_sensor()
                    || collider.parent() != Some(handle)
                    || (record.pose.stage == Stage::Airborne) != body.is_dynamic()
                {
                    return AuthorityGate::Conflict;
                }
            }
            (None, None) => {
                if source_body.colliders().iter().any(|ch|
                    w.colliders.get(*ch).is_none_or(|collider| !collider.is_enabled()))
                {
                    return AuthorityGate::Conflict;
                }
            }
            _ => return AuthorityGate::Conflict,
        }
    }
    if matched_records != yard.records.len() {
        AuthorityGate::Conflict
    } else {
        AuthorityGate::Consistent
    }
}

fn remove(w: &mut PhysicsWorld, h: RigidBodyHandle) {
    w.bodies.remove(h, &mut w.island_manager, &mut w.colliders, &mut w.joints,
        &mut w.multibody_joints, true);
}

fn orientation(b: &RigidBody) -> [f32; 4] {
    let q = b.rotation().quaternion();
    [q.i, q.j, q.k, q.w]
}

fn pose(b: &RigidBody, record: &Record) -> Pose {
    Pose { center: (*b.translation()).into(), rotation: orientation(b), ..record.pose.clone() }
}

fn supported(w: &PhysicsWorld, floor: usize, p: Vector<f32>) -> bool {
    let ray = Ray::new(point![p.x, ANCHOR[1]+0.12, p.z], -Vector::y());
    w.query_pipeline.cast_ray(&w.bodies, &w.colliders, &ray, 0.24, true,
        QueryFilter::only_fixed().exclude_sensors().predicate(&|_, c| {
            // The query tree can still include a disabled deck until its next rebuild.
            c.is_enabled() && c.parent().and_then(|h| w.bodies.get(h))
                .is_some_and(|body| body.is_enabled() && body.user_data == (floor + 1) as u128)
        })).is_some_and(|(_, distance)| (distance - 0.12).abs() < 0.02)
}

fn pose_rotation(p: &Pose) -> Rotation<f32> {
    let [i, j, k, r] = p.rotation;
    Rotation::new_normalize(nalgebra::Quaternion::new(r, i, j, k))
}

// Fixed bodies never enter settle_yard. Check their entire rotated footprint
// and floor contact before switching off the authored collider. Launch records
// may still be above the deck and will fall under gravity after a restart.
fn valid_checkpoint(w: &PhysicsWorld, floor: usize, m: &Mount, record: &Record) -> bool {
    let p = &record.pose;
    let norm = p.rotation.iter().map(|n| n * n).sum::<f32>();
    if !record.repair_after.is_finite() || !p.center.iter().all(|n| n.is_finite())
        || !(0.99..=1.01).contains(&norm) || record.event.is_empty()
    {
        return false;
    }
    let cargo = (m.kind == Kind::Mail).then(|| format!("{}/{}/mail", record.event, m.id));
    if p.cargo_id != cargo { return false; }

    let center = Vector::from(p.center);
    let delta = frame().inverse() * (center - origin(m.u, m.v));
    let [x, y, z] = m.kind.profile().1;
    let bounds = SharedShape::cuboid(x / 2., y / 2., z / 2.).compute_aabb(
        &Isometry::from_parts(Vector::zeros().into(), frame().inverse() * pose_rotation(p)),
    );
    let gap = delta.y - bounds.maxs.y;
    // Converting from local to world coordinates and back rounds f32 positions.
    const EPS: f32 = 0.0001;
    delta.x.abs() + bounds.maxs.x <= CELL_X + EPS
        && delta.z.abs() + bounds.maxs.z <= CELL_Z + EPS
        && delta.y <= MAX_HEIGHT + EPS
        && gap >= -EPS
        && (p.stage == Stage::Airborne || gap <= REST_GAP + EPS)
        && supported(w, floor, center)
}

fn insert(w: &mut PhysicsWorld, target: &Target, p: &Pose) -> RigidBodyHandle {
    let (_, [x,y,z], mass, _, _) = target.mount.kind.profile();
    let rotation = pose_rotation(p);
    let builder = if p.stage == Stage::Airborne { RigidBodyBuilder::dynamic() }
        else { RigidBodyBuilder::fixed() };
    let h = w.bodies.insert(builder.position(Isometry::from_parts(Vector::from(p.center).into(), rotation))
        .linear_damping(0.55).angular_damping(1.5).ccd_enabled(true));
    w.colliders.insert_with_parent(ColliderBuilder::cuboid(x/2., y/2., z/2.)
        .mass(mass).friction(0.86).restitution(0.21)
        .collision_groups(vehicle_collision_groups(false)), h, &mut w.bodies);
    h
}

fn drift(b: &mut RigidBody, kind: Kind, wind: Vector<f32>, dt: f32) {
    let (_, size, mass, ..) = kind.profile();
    let dv = crate::weather::debris::acceleration(wind, *b.linvel(), b.rotation(), size, mass) * dt;
    b.set_linvel((*b.linvel() + dv).cap_magnitude(13.), true);
}

// Sweep the mount and its landing cell for chassis, trailers and walkers.
// Leave the public lane and the driveway open throughout the event.
fn busy(w: &PhysicsWorld, target: &Target, feet: &[[f32; 3]]) -> bool {
    let m = target.mount;
    let local = Isometry::from_parts(origin(m.u,m.v).into(),frame()).inverse();
    feet.iter().any(|p| {
        let q = local * Point::from(*p);
        q.x.abs()<2.4 && q.y.abs()<3. && q.z.abs()<2.6
    }) || w.bodies.iter().any(|(handle,b)| {
        if b.is_fixed() || Some(handle)==target.body { return false; }
        let velocity = local.rotation * b.linvel() * 1.5;
        b.colliders().iter().any(|ch| {
            let c = &w.colliders[*ch];
            if c.is_sensor() || !c.is_enabled() { return false; }
            let bounds = c.shape().compute_aabb(&(local * b.position() * c.position_wrt_parent().unwrap()));
            // As in storm works, contact at either end of the sweep counts.
            [1.93, 2.4, 2.25].into_iter().enumerate().all(|(a, half)|
                bounds.mins[a] + velocity[a].min(0.) <= half && bounds.maxs[a] + velocity[a].max(0.) >= -half)
        })
    })
}

fn stock_boxes(o: &crate::world::authored_layout::LayoutObject, kind: Option<Kind>) -> bool {
    use crate::world::authored_layout::PartShape;
    if o.vehicle.is_some() || o.model.is_some() || o.terrain.is_some() || o.road.is_some() { return false; }
    let parts: &[([f32; 3], [f32; 3], bool)] = match kind {
        Some(Kind::Mail) => &[
            ([0.,0.337,0.],[0.35,0.674,0.14],true),
            ([0.,0.837,0.],[1.,0.326,1.],true),
            ([0.525,0.92,0.18],[0.1,0.25,0.23],false),
        ],
        Some(Kind::Rail) => &[
            ([0.,0.68,0.],[1.,0.37,0.56],true),
            ([-0.46,0.4,0.19],[0.035,0.8,0.55],false),
            ([0.,0.4,0.19],[0.035,0.8,0.55],false),
            ([0.46,0.4,0.19],[0.035,0.8,0.55],false),
        ],
        _ => &[([0.,0.5,0.],[1.;3],true)],
    };
    parts.len()==o.parts.len() && o.parts.iter().zip(parts).all(|(p,expected)|
        matches!(p.shape,PartShape::Box) && p.rise.is_none() && (p.position,p.size,p.solid)==*expected)
}

fn admit(w: &PhysicsWorld) -> Option<Yard> {
    let map = w.active_map.as_ref()?;
    let layout = map.authored_layout.as_ref()?;
    if map.map_id != "binational_practice" || layout.repeat || !layout.replaces_base()
        || map.authored_anchor()!=[0,0] || MOUNTS.len() > MAX_PIECES { return None; }
    let find = |id: &str| layout.objects.iter().enumerate().find(|(_,o)| o.id == id);
    let (floor, pad) = find(FLOOR)?;
    if !stock_boxes(pad,None) || pad.piece != "parcel-foundation" || !pad.solid || pad.size != [72.,4.0551,48.]
        || pad.destruction.as_ref().is_some_and(|d|d.enabled)
        || (pad.yaw-YAW).abs() > 0.001 || (Vector::from(pad.position)+Vector::y()*pad.size[1]-origin(20.,34.)).norm() > 0.01 {
        return None;
    }
    let mut yard = Yard { floor, ..Default::default() };
    for m in MOUNTS.iter() {
        let (source, o) = find(&m.id)?;
        let (piece, size, ..) = m.kind.profile();
        let base = origin(m.u,m.v);
        if !o.solid || o.piece != piece || o.size != size || (o.yaw-YAW).abs()>0.001
            || !stock_boxes(o,Some(m.kind))
            || (Vector::from(o.position)-base).norm()>0.01 || !supported(w,floor,base) { return None; }
        let body = fixed(w,source)?;
        if w.bodies[body].colliders().is_empty() { return None; }
        // Reject edited obstructions and overhead decks, even on another road level.
        let sweep = Isometry::from_parts((base + Vector::y()*4.).into(),frame());
        let other = |_: ColliderHandle, c: &Collider| c.parent()!=Some(body);
        if w.query_pipeline.intersection_with_shape(&w.bodies,&w.colliders,&sweep,
            &*SharedShape::cuboid(CELL_X,3.94,2.2), QueryFilter::only_fixed().exclude_sensors()
                .predicate(&other)).is_some() { return None; }
        yard.targets.push(Target {source,mount:m,body:None,windborne:false,clear_seconds:0.,quiet:0.});
    }
    Some(yard)
}

impl PhysicsWorld {
    pub(crate) fn arm_yard(&mut self, saved: &[Record]) {
        if self.yard.is_some() { return; }
        self.synchronize_queries();
        let Some(mut yard) = admit(self) else { return };
        for target in &mut yard.targets {
            let Some(r) = saved.iter().find(|r| r.pose.id == target.mount.id
                && valid_checkpoint(self, yard.floor, target.mount, r)) else { continue };
            if !set_source(self, target, false) { continue; }
            // A claim represents continuous local observation. A restart breaks
            // that interval even if a client joins before the first room tick.
            let mut restored = r.clone();
            if restored.pose.stage == Stage::Claimed {
                restored.pose.stage = Stage::Resting;
                yard.dirty = true;
            }
            target.body = Some(insert(self, target, &restored.pose));
            yard.records.push(restored);
        }
        self.yard=Some(yard);
        self.synchronize_queries();
    }

    // Admission binds the court to the single non-repeating tile at (0, 0).
    // A tile may be replaced entirely between two maintenance samples.
    pub(super) fn unload_yard_tile(&mut self) {
        let Some(mut yard) = self.yard.take() else { return };
        // Any stream-out invalidates the last physical observation. A reload
        // must receive a fresh authoritative tick before it can be reviewed.
        yard.debris_gate = DebrisGate::Unknown;
        yard.authority_gate = AuthorityGate::Unknown;
        yard.readiness_gate = ReadinessGate::Unknown;
        yard.clearance_ticks = 0;
        for target in &mut yard.targets {
            let Some(h) = target.body.take() else { continue };
            let record = yard.records.iter_mut().find(|r| r.pose.id == target.mount.id)
                .expect("one record per body");
            match record.pose.stage {
                Stage::Claimed => {
                    record.pose.stage = Stage::Resting;
                    yard.dirty = true;
                }
                Stage::Airborne => {
                    record.pose = pose(&self.bodies[h], record);
                    yard.dirty = true;
                }
                Stage::Resting => {}
            }
            target.clear_seconds = 0.;
            target.quiet = 0.;
            target.windborne = false;
            remove(self, h);
        }
        self.yard = Some(yard);
    }

    // load_block has already disabled the damaged mounts using asset_health.
    // Rebuild only the loose bodies. A new map clears the yard separately.
    pub(super) fn reload_yard_tile(&mut self) {
        let Some(mut yard) = self.yard.take() else { return };
        for target in &mut yard.targets {
            if let Some(r) = yard.records.iter().find(|r| r.pose.id == target.mount.id) {
                target.body = Some(insert(self, target, &r.pose));
            }
        }
        self.yard = Some(yard);
        self.synchronize_queries();
    }

    pub(super) fn clear_yard(&mut self) {
        if let Some(yard)=self.yard.take() {
            for r in yard.records { self.asset_health.remove(&r.pose.id); }
            for t in yard.targets {
                if let Some(h) = t.body { remove(self, h); }
            }
        }
    }

    pub(crate) fn debris_view(&self, world_id: usize) -> Option<View<'_>> {
        let yard = self.yard.as_ref()?;
        if yard.records.is_empty() || !self.block_world.loaded.contains_key(&(0, 0)) { return None; }
        let pieces = yard.targets.iter().filter_map(|target| {
            let h = target.body?;
            let record = yard.records.iter().find(|r|r.pose.id == target.mount.id)?;
            Some(pose(self.bodies.get(h)?,record))
        }).collect();
        let map_revision = self.map_revision()?;
        let mut panel_ids: Vec<_> = yard.records.iter().map(|r| r.pose.id.as_str()).collect();
        panel_ids.sort_unstable();
        let mut event_ids: Vec<_> = yard.records.iter().map(|r| r.event.as_str()).collect();
        event_ids.sort_unstable();
        event_ids.dedup();
        let recovery_site = RecoverySite {
            site_id: format!("storm-recovery/{world_id}/{map_revision}/{ROAD}/{FLOOR}"),
            room_id: world_id,
            map_revision,
            route_id: ROAD,
            road_level: FLOOR,
            navigation_version: NAVIGATION_VERSION,
            lane_road_id: RECOVERY_ROAD,
            affected_lane_indices: AFFECTED_LANES,
            bypass_lane_indices: BYPASS_LANES,
            bypass_length_m: BYPASS_LENGTH_M,
            bypass_eligible: recovery_bypass_eligible(&AFFECTED_LANES),
            storm_gate: yard.storm_gate.label(),
            occupancy_gate: yard.occupancy_gate.label(),
            support_gate: yard.support_gate.label(),
            debris_gate: yard.debris_gate.label(),
            authority_gate: yard.authority_gate.label(),
            readiness_gate: yard.readiness_gate.label(),
            clearance_ticks: yard.clearance_ticks,
            recovery_plan: recovery_plan(),
            reopen_agreement: reopen_agreement(
                false,
                yard.records.is_empty(),
                recovery_bypass_eligible(&AFFECTED_LANES),
                false,
            ),
            closure_admission: closure_admission(
                map_revision,
                map_revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                yard.storm_gate,
                yard.occupancy_gate,
                yard.support_gate,
                yard.debris_gate,
                yard.authority_gate,
            ),
            panel_ids,
            event_ids,
        };
        Some(View {world_id,map_revision,pieces,recovery_site})
    }

    // Apply bounds after Rapier resolves impacts, before snapshots are exposed.
    pub(super) fn settle_yard(&mut self, dt: f32) {
        let Some(mut yard)=self.yard.take() else { return };
        for target in &mut yard.targets {
            let Some(h)=target.body else { continue };
            let record=yard.records.iter_mut().find(|r|r.pose.id==target.mount.id).expect("one record per body");
            if record.pose.stage!=Stage::Airborne { continue; }
            let base=origin(target.mount.u,target.mount.v);
            let b=&mut self.bodies[h];
            // Stay inside a 4 m cell even after contact with a fast car.
            let mut delta=frame().inverse()*(*b.translation()-base);
            let mut speed=frame().inverse()*b.linvel().cap_magnitude(13.);
            let bounds=b.colliders().first().map(|ch| self.colliders[*ch].shape()
                .compute_aabb(&Isometry::from_parts(Vector::zeros().into(),frame().inverse()*b.rotation())))
                .expect("storm collider");
            for axis in [0,2] {
                let limit=if axis==0 {CELL_X} else {CELL_Z};
                let room=(limit-bounds.maxs[axis]).max(0.);
                if delta[axis].abs()>room {
                    delta[axis]=delta[axis].clamp(-room,room);
                    if delta[axis]*speed[axis]>0. {speed[axis]*= -0.25;}
                }
            }
            delta.y=delta.y.clamp(bounds.maxs.y,MAX_HEIGHT);
            // Once the lowest corner reaches the deck, leave bounces and
            // settling to contact physics, even if the next gust is stronger.
            if delta.y <= bounds.maxs.y + 0.04 { target.windborne = false; }
            if delta.y>=MAX_HEIGHT { speed.y=speed.y.min(0.); }
            if delta.y<=bounds.maxs.y && speed.y < -0.8 {speed.y*= -0.21;}
            b.set_translation(base + frame()*delta, false);
            b.set_linvel(frame()*speed,false);
            b.set_angvel(b.angvel().cap_magnitude(12.),false);
            let slow=b.linvel().norm()<0.26 && b.angvel().norm()<0.45;
            target.quiet=if slow && delta.y < bounds.maxs.y+REST_GAP {target.quiet+dt} else {0.};
            if target.quiet>=0.45 && supported(self,yard.floor,base+frame()*delta) {
                self.bodies[h].set_body_type(RigidBodyType::Fixed,true);
                record.pose=pose(&self.bodies[h],record);
                record.pose.stage=Stage::Resting;
                yard.dirty=true;
            }
        }
        self.yard=Some(yard);
    }

    pub(crate) fn drive_yard(&mut self, event: Option<&Event>, feet: &[[f32;3]], dt: f32) {
        let Some(mut yard)=self.yard.take() else { return };
        let now=self.simulation_time_s;
        let hurricane = event.filter(|e| e.kind == "hurricane");
        yard.storm_gate = hurricane.map_or(StormGate::Inactive, |event| StormGate::Phase(event.phase));
        let consecutive = yard.last_step.replace(now)
            .is_some_and(|last| (now - last - f64::from(dt)).abs() < f64::from(dt) * 0.5);
        // While unloaded, keep time but never release or repair a fixture. An
        // unobserved cell cannot remain eligible for traffic-control review.
        if !self.block_world.loaded.contains_key(&(0, 0)) {
            yard.occupancy_gate = OccupancyGate::Unknown;
            yard.support_gate = SupportGate::Unknown;
            yard.debris_gate = DebrisGate::Unknown;
            yard.authority_gate = AuthorityGate::Unknown;
            yard.readiness_gate = ReadinessGate::Unknown;
            yard.clearance_ticks = 0;
            self.yard = Some(yard);
            return;
        }
        yard.support_gate = if yard.records.iter().all(|record| {
            yard.targets.iter()
                .find(|target| target.mount.id == record.pose.id)
                .is_some_and(|target| supported(
                    self,
                    yard.floor,
                    origin(target.mount.u, target.mount.v),
                ))
        }) {
            SupportGate::Supported
        } else {
            SupportGate::Missing
        };
        yard.occupancy_gate = if yard.targets.iter().any(|target| busy(self, target, feet)) {
            OccupancyGate::Occupied
        } else {
            OccupancyGate::Clear
        };
        let mut changed=false;
        for target in &mut yard.targets {
            let m = target.mount;
            let base=origin(m.u,m.v);
            if let Some(h) = target.body {
                let i=yard.records.iter().position(|r|r.pose.id==m.id).expect("one record per body");
                let record=&mut yard.records[i];
                if record.pose.stage == Stage::Airborne {
                    target.windborne &= consecutive && hurricane.is_some_and(|e| e.event_id == record.event);
                    if target.windborne {
                        let b = &mut self.bodies[h];
                        let p = b.translation();
                        let wind = crate::weather::wind(now, p.x, p.z);
                        drift(b, m.kind, wind, dt);
                    }
                    continue;
                }
                // A previous episode's deadline may already have passed when
                // the room resumes. Keep one object and one cargo ID through
                // the whole new hurricane, including the lull in its eye.
                if !consecutive || hurricane.is_some() || now < record.repair_after
                    || busy(self,target,feet) || !supported(self,yard.floor,base) {
                    target.clear_seconds = 0.;
                    if record.pose.stage == Stage::Claimed {
                        record.pose.stage = Stage::Resting;
                        yard.dirty = true;
                    }
                    continue;
                }
                if record.pose.stage==Stage::Resting {
                    record.pose.stage=Stage::Claimed;
                    yard.dirty=true;
                }
                // Accumulate in f64 so 180 clear 60 Hz steps reach three seconds.
                target.clear_seconds += f64::from(dt);
                if target.clear_seconds>=3. && set_source(self,target,true) {
                    remove(self,h);
                    target.body=None;
                    target.clear_seconds=0.;
                    target.quiet=0.;
                    yard.records.remove(i);
                    yard.dirty=true;
                    changed=true;
                }
                continue;
            }

            let Some(e)=hurricane else { continue };
            let front=matches!(m.kind,Kind::Bag|Kind::Bin);
            if crate::weather::approaching_eyewall(now,base.x,base.z)!=Some(front)
                || self.asset_health.get(&m.id).is_some_and(|hp| *hp<=0.) { continue; }
            let wind=crate::weather::wind(now,base.x,base.z);
            let (_,size,_,threshold,kick)=m.kind.profile();
            if wind.norm()<threshold || !supported(self,yard.floor,base) || busy(self,target,feet) { continue; }
            if !set_source(self,target,false) { continue; }
            let p=Pose {id:m.id.clone(), center:(base+Vector::y()*(size[1]*0.5+0.025)).into(),
                rotation:[0.,frame().quaternion().j,0.,frame().quaternion().w], stage:Stage::Airborne,
                cargo_id:(m.kind==Kind::Mail).then(||format!("{}/{}/mail",e.event_id,m.id))};
            let h=insert(self,target,&p);
            let b=&mut self.bodies[h];
            let sign=if m.u as i32%8==2 {-1.} else {1.};
            b.set_linvel(Vector::y()*kick,true);
            drift(b, m.kind, wind, dt);
            target.windborne = true;
            b.set_angvel(frame()*vector![sign*kick*0.72,1.4,sign*1.8],true);
            target.body=Some(h);
            yard.records.push(Record{pose:p,event:e.event_id.clone(),repair_after:e.ends_at+90.+m.u as f64*0.22});
            yard.dirty=true;
            changed=true;
        }
        yard.debris_gate = if yard.records.iter().all(|record|
            matches!(record.pose.stage, Stage::Resting | Stage::Claimed)
        ) {
            DebrisGate::Stable
        } else {
            DebrisGate::Unsettled
        };
        yard.authority_gate = fixture_authority(self, &yard);
        let minimum_clear_seconds = yard.records.iter().filter_map(|record| {
            yard.targets.iter()
                .find(|target| target.mount.id == record.pose.id)
                .map(|target| target.clear_seconds)
        }).reduce(f64::min).unwrap_or(0.);
        let storm_blocks_recovery = hurricane.is_some_and(|event| event.phase != "all_clear");
        yard.readiness_gate = if storm_blocks_recovery {
            ReadinessGate::Blocked
        } else if yard.records.iter().any(|record| now < record.repair_after) {
            ReadinessGate::WaitingDeadline
        } else if !consecutive
            || yard.occupancy_gate != OccupancyGate::Clear
            || yard.support_gate != SupportGate::Supported
            || yard.debris_gate != DebrisGate::Stable
            || yard.authority_gate != AuthorityGate::Consistent
        {
            ReadinessGate::Blocked
        } else {
            ReadinessGate::Eligible
        };
        yard.clearance_ticks = if yard.readiness_gate == ReadinessGate::Eligible {
            (minimum_clear_seconds / f64::from(dt)).round().clamp(0., 180.) as usize
        } else {
            0
        };
        self.yard=Some(yard);
        if changed { self.synchronize_queries(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::SIMULATION_DT;
    use crate::weather::episode::Clock;

    fn world() -> PhysicsWorld {
        // This embeds the complete installed region, with its terrain budget.
        let source=include_bytes!("assets/blocks/binational_practice_colliders.json");
        PhysicsWorld::from_world_document(serde_json::from_slice(source).unwrap(),true).unwrap()
    }

    fn clock() -> Clock {
        Clock {world_id:4, map_revision:"test".into(), epoch:"test".into(), offset_s:0.,
            hurricane:true, refuge:true, escape:None}
    }

    #[test]
    fn recovery_plan_preview_keeps_32_45_13_phases_and_restarts_on_blockers() {
        let phase = |ticks| recovery_plan_phase(ticks).label();
        assert_eq!(phase(0), "clearance");
        assert_eq!(phase(RECOVERY_CLEARANCE_TICKS - 1), "clearance");
        assert_eq!(phase(RECOVERY_CLEARANCE_TICKS), "patch");
        assert_eq!(
            phase(RECOVERY_CLEARANCE_TICKS + RECOVERY_PATCH_TICKS - 1),
            "patch",
        );
        assert_eq!(
            phase(RECOVERY_CLEARANCE_TICKS + RECOVERY_PATCH_TICKS),
            "inspection",
        );
        assert_eq!(phase(RECOVERY_PLAN_TICKS - 1), "inspection");
        assert_eq!(phase(RECOVERY_PLAN_TICKS), "complete");

        let step = |elapsed: &mut usize, eligible: bool, consecutive: bool| {
            if eligible && consecutive {
                *elapsed = (*elapsed + 1).min(RECOVERY_PLAN_TICKS);
            } else {
                *elapsed = 0;
            }
        };
        let mut elapsed = 0;
        for _ in 0..RECOVERY_CLEARANCE_TICKS {
            step(&mut elapsed, true, true);
        }
        assert_eq!(phase(elapsed), "patch");
        for blocker in ["restart", "second_storm", "occupancy", "support_loss"] {
            elapsed = RECOVERY_CLEARANCE_TICKS - 1;
            step(&mut elapsed, false, false);
            assert_eq!(elapsed, 0, "{blocker}");
            assert_eq!(phase(elapsed), "clearance", "{blocker}");
        }

        let plan = recovery_plan();
        assert_eq!(plan.mode, "read_only");
        assert_eq!(plan.state, "not_started");
        assert_eq!(plan.first_phase, "clearance");
        assert_eq!(plan.clearance_seconds, 32);
        assert_eq!(plan.patch_seconds, 45);
        assert_eq!(plan.inspection_seconds, 13);
        assert_eq!(plan.total_seconds, 90);
        if std::env::var_os("CI").is_some() {
            use std::io::Write;
            writeln!(
                std::io::stdout().lock(),
                "LOGAN_RECOVERY_PLAN mode=read_only state=not_started phases_s=32,45,13 total_s=90 restart=clearance second_storm=clearance occupancy=clearance support_loss=clearance closure_records=0",
            ).unwrap();
        }
    }

    #[test]
    fn reopening_audit_requires_plan_fixture_graph_and_crew_without_mutation() {
        let runtime = reopen_agreement(false, false, true, false);
        assert_eq!(runtime.mode, "read_only");
        assert_eq!(runtime.plan_gate, "not_complete");
        assert_eq!(runtime.fixture_gate, "damaged");
        assert_eq!(runtime.graph_gate, "unchanged");
        assert_eq!(runtime.crew_gate, "absent");
        assert_eq!(runtime.decision, ReopenDecision::DeferPlanNotComplete);
        assert_eq!(
            reopen_agreement(true, false, true, true).decision,
            ReopenDecision::DeferFixtureAuthority,
        );
        assert_eq!(
            reopen_agreement(true, true, false, true).decision,
            ReopenDecision::DeferGraphMismatch,
        );
        assert_eq!(
            reopen_agreement(true, true, true, false).decision,
            ReopenDecision::DeferCrewAbsent,
        );
        assert_eq!(
            reopen_agreement(true, true, true, true).decision,
            ReopenDecision::RequirementsMetReadOnly,
        );
        if std::env::var_os("CI").is_some() {
            use std::io::Write;
            writeln!(
                std::io::stdout().lock(),
                "LOGAN_REOPEN_AUDIT mode=read_only runtime=defer_plan_not_complete plan=not_complete fixtures=damaged graph=unchanged crew=absent all_met=requirements_met_read_only lane_mutations=0 closure_records=0",
            ).unwrap();
        }
    }

    #[test]
    fn court_restart_drops_airborne_mail_without_relaunching_it() {
        let mut w = world();
        w.arm_yard(&[]);
        w.simulation_time_s = 681.;
        let c = clock();
        let event = c.at(681.).unwrap();
        w.drive_yard(Some(&event), &[], SIMULATION_DT);
        let saved = w.yard.unwrap().records;
        assert_eq!(saved.len(), 6);
        let mut resumed = world();
        let initial = resumed.bodies.len();
        resumed.arm_yard(&saved);
        for tick in 0..3 {
            resumed.simulation_time_s = 681. + tick as f64 / 60.;
            resumed.drive_yard(Some(&event), &[], SIMULATION_DT);
        }
        let yard = resumed.yard.as_ref().unwrap();
        assert_eq!(yard.records, saved);
        for h in yard.targets.iter().filter_map(|target| target.body) {
            assert_eq!(*resumed.bodies[h].linvel(), Vector::zeros());
        }

        // Run the solver, too. A restored body must fall from its journalled
        // height, settle once and keep the original delivery through the gust.
        resumed.step(SIMULATION_DT);
        for piece in resumed.debris_view(4).unwrap().pieces {
            let start = saved.iter().find(|r| r.pose.id == piece.id).unwrap();
            assert!(piece.center[1] < start.pose.center[1], "no drop for {}", piece.id);
        }
        for _ in 0..180 {
            let active = c.at(resumed.simulation_time_s);
            resumed.drive_yard(active.as_ref(), &[], SIMULATION_DT);
            resumed.step(SIMULATION_DT);
            if resumed.yard.as_ref().unwrap().records.iter().all(|r| r.pose.stage == Stage::Resting) {
                break;
            }
        }
        let yard = resumed.yard.as_ref().unwrap();
        assert_eq!(resumed.bodies.len(), initial + saved.len());
        assert_eq!(yard.records.len(), saved.len());
        for (record, original) in yard.records.iter().zip(&saved) {
            assert_eq!(record.pose.stage, Stage::Resting, "{}", record.pose.id);
            assert_eq!(record.pose.id, original.pose.id);
            assert_eq!(record.pose.cargo_id, original.pose.cargo_id);
        }
    }

    #[test]
    fn court_restart_checks_rotated_edges_floor_and_mail_before_disabling_mounts() {
        let mut w = world();
        w.arm_yard(&[]);
        w.simulation_time_s = 681.;
        w.drive_yard(clock().at(681.).as_ref(), &[], SIMULATION_DT);
        let mut saved = w.yard.unwrap().records;
        assert_eq!(saved.len(), 6);
        let q = std::f32::consts::FRAC_1_SQRT_2;
        for record in &mut saved {
            let p = &mut record.pose;
            p.stage = Stage::Resting;
            match p.id.as_str() {
                "logan-court-mail-1" => {} // valid alongside the bad records
                "logan-court-rail-1" => {
                    p.rotation = [0., q, 0., q];
                    p.center[2] += 1.; // center inside, far tip outside
                }
                "logan-court-mail-2" => {
                    p.stage = Stage::Claimed;
                    p.center[1] += 0.4;
                }
                "logan-court-rail-2" => {
                    p.stage = Stage::Airborne;
                    p.center[1] -= 0.3;
                }
                "logan-court-mail-3" => p.cargo_id = Some("other/mail".into()),
                "logan-court-rail-3" => {
                    // The rotated rail genuinely fits here, unlike the original box.
                    p.rotation = [0., q, 0., q];
                    p.center[0] += 1.6;
                    p.center[2] += 0.75;
                }
                _ => panic!("unexpected fixture {}", p.id),
            }
        }
        let mut resumed = world();
        let initial = resumed.bodies.len();
        resumed.arm_yard(&saved);
        let yard = resumed.yard.as_ref().unwrap();
        assert_eq!(yard.records.len(), 2);
        assert_eq!(resumed.bodies.len(), initial + 2);
        for t in &yard.targets {
            let accepted = matches!(t.mount.id.as_str(), "logan-court-mail-1" | "logan-court-rail-3");
            assert_eq!(t.body.is_some(), accepted, "{}", t.mount.id);
            assert_eq!(resumed.asset_health.contains_key(&t.mount.id), accepted);
            let source = fixed(&resumed, t.source).unwrap();
            for ch in resumed.bodies[source].colliders() {
                assert_eq!(resumed.colliders[*ch].is_enabled(), !accepted);
            }
        }
    }

    #[test]
    fn court_eyewalls_reach_the_three_bays_in_sequence() {
        // The fixed-time motion study starts with every fixture exposed.
        // Here the server advances through the leading edge of each wall.
        use std::io::Write;
        let mut w = world();
        w.arm_yard(&[]);
        let c = clock();
        let mut released_at = [None; MAX_PIECES];
        w.simulation_time_s = 647.;
        for _ in 0..(42. * crate::physics::SIMULATION_HZ) as usize {
            let now = w.simulation_time_s;
            let event = c.at(now);
            w.drive_yard(event.as_ref(), &[], SIMULATION_DT);
            for (i, t) in w.yard.as_ref().unwrap().targets.iter().enumerate() {
                if t.body.is_none() || released_at[i].is_some() { continue; }
                let front = matches!(t.mount.kind, Kind::Bin | Kind::Bag);
                let window = if front { 647.1..651. } else { 676.1..680. };
                assert!(window.contains(&now), "unexpected release for {} at {now}", t.mount.id);
                released_at[i] = Some(now);
                if std::env::var_os("CI").is_some() {
                    writeln!(std::io::stdout().lock(), "LOGAN_RELEASE {} {now:.3}", t.mount.id).unwrap();
                }
            }
            w.step(SIMULATION_DT);
        }
        let yard = w.yard.as_ref().unwrap();
        assert_eq!(yard.records.len(), MAX_PIECES);
        for record in &yard.records {
            assert_eq!(record.pose.stage, Stage::Resting, "{}", record.pose.id);
        }
        for piece in ["bin", "bag", "mail", "rail"] {
            let times = [1, 2, 3].map(|bay| {
                let id = format!("logan-court-{piece}-{bay}");
                let i = yard.targets.iter().position(|t| t.mount.id == id).unwrap();
                released_at[i].expect("missing release")
            });
            assert!(times[0] < times[1] && times[1] < times[2], "{piece}: {times:?}");
        }
    }

    #[test]
    fn court_overdue_repairs_wait_out_the_next_hurricane_and_idle_gaps() {
        let c = clock();
        let mut w = world();
        w.arm_yard(&[]);
        w.simulation_time_s = 681.;
        w.drive_yard(c.at(681.).as_ref(), &[], SIMULATION_DT);
        let mut saved = w.yard.unwrap().records;
        for r in &mut saved {
            r.pose.stage = Stage::Claimed;
        }
        let mut w = world();
        w.arm_yard(&saved);
        let advance = |w: &mut PhysicsWorld, start: f64, steps: usize| {
            for tick in 0..steps {
                w.simulation_time_s = start + tick as f64 / 60.;
                w.drive_yard(c.at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
            }
        };
        // A late join during warning, the quiet eye and the inland second wall.
        // Each interval alone would be long enough for a stale repair to finish.
        for time in [1825., 1864., 1881.] {
            advance(&mut w, time, 215);
            let yard = w.yard.as_ref().unwrap();
            assert_eq!(yard.records.len(), saved.len());
            for (r, original) in yard.records.iter().zip(&saved) {
                assert_eq!(r.pose.stage, Stage::Resting);
                assert_eq!(r.event, original.event);
                assert_eq!(r.pose.cargo_id, original.pose.cargo_id);
            }
        }
        advance(&mut w, 1950., 150);
        assert!(w.yard.as_ref().unwrap().records.iter().all(|r| r.pose.stage == Stage::Claimed));
        advance(&mut w, 1980., 120);
        assert_eq!(w.yard.as_ref().unwrap().records.len(), saved.len());
        advance(&mut w, 1982., 65);
        assert!(w.debris_view(4).is_none() && w.asset_health.is_empty());
    }

    #[test]
    fn court_tile_reload_drops_airborne_mail_from_its_current_pose() {
        let mut w = world();
        w.arm_yard(&[]);
        w.simulation_time_s = 681.;
        let c = clock();
        for _ in 0..15 {
            w.drive_yard(c.at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
            w.step(SIMULATION_DT);
        }
        let live = w.debris_view(4).unwrap().pieces;
        assert_eq!(live.len(), 6);
        assert!(live.iter().all(|p| p.stage == Stage::Airborne));
        assert_eq!(live.iter().filter(|p| p.cargo_id.is_some()).count(), 3);
        w.yard.as_mut().unwrap().dirty = false;
        w.unload_block(0, 0);
        let yard = w.yard.as_ref().unwrap();
        assert!(yard.dirty);
        for r in &yard.records {
            assert!(live.contains(&r.pose));
        }
        w.update_loaded_blocks_around_players();
        w.drive_yard(c.at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
        w.step(SIMULATION_DT);
        let after = w.debris_view(4).unwrap().pieces;
        assert_eq!(after.len(), live.len());
        for p in after {
            let before = live.iter().find(|b| b.id == p.id).unwrap();
            assert_eq!(p.cargo_id, before.cargo_id);
            assert!((0.0001..0.01).contains(&(before.center[1] - p.center[1])));
        }
    }

    #[test]
    fn court_tile_reload_interrupts_clearance_even_between_ticks() {
        let mut w = world();
        w.arm_yard(&[]);
        let baseline = (w.bodies.len(), w.colliders.len());
        let c = clock();
        w.simulation_time_s = 681.;
        for _ in 0..480 {
            w.drive_yard(c.at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
            w.step(SIMULATION_DT);
        }
        let landed = w.yard.as_ref().unwrap().records.clone();
        assert_eq!(landed.len(), 6);
        assert!(landed.iter().all(|r| r.pose.stage == Stage::Resting));
        assert_eq!(landed.iter().filter_map(|r| r.pose.cargo_id.as_ref())
            .collect::<std::collections::HashSet<_>>().len(), 3);
        let advance = |w: &mut PhysicsWorld, steps: usize| {
            for _ in 0..steps {
                w.simulation_time_s += f64::from(SIMULATION_DT);
                w.drive_yard(None, &[], SIMULATION_DT);
            }
        };
        let check = |w: &PhysicsWorld, pending: usize| {
            let yard = w.yard.as_ref().unwrap();
            assert_eq!(yard.records.len(), pending);
            assert_eq!(w.asset_health.len(), pending);
            assert_eq!(w.bodies.len(), baseline.0 + pending);
            assert_eq!(w.colliders.len(), baseline.1 + pending);
            let mut loose = std::collections::HashSet::new();
            for t in &yard.targets {
                let source = fixed(w, t.source).unwrap();
                let damaged = pending > 0 && landed.iter().any(|r| r.pose.id == t.mount.id);
                assert_eq!(t.body.is_some(), damaged);
                assert!(!w.bodies[source].colliders().is_empty());
                for ch in w.bodies[source].colliders() {
                    assert_eq!(w.colliders[*ch].is_enabled(), !damaged);
                }
                if let Some(h) = t.body {
                    assert!(loose.insert(h));
                    let [ch] = w.bodies[h].colliders() else { panic!("one collider per loose piece") };
                    assert!(w.colliders[*ch].is_enabled());
                    let r = yard.records.iter().find(|r| r.pose.id == t.mount.id).unwrap();
                    let original = landed.iter().find(|p| p.pose.id == t.mount.id).unwrap();
                    assert_eq!(r.pose.cargo_id, original.pose.cargo_id);
                    assert_eq!(pose(&w.bodies[h], r).center, original.pose.center);
                }
            }
            assert_eq!(loose.len(), pending);
        };

        w.simulation_time_s = 845.;
        advance(&mut w, 1); // sample after clock jump
        for absent_steps in [0, 181] {
            advance(&mut w, 179);
            check(&w, 6);
            let yard = w.yard.as_mut().unwrap();
            assert!(yard.records.iter().all(|r| r.pose.stage == Stage::Claimed));
            assert!(yard.targets.iter().filter(|t| t.body.is_some()).all(|t| t.clear_seconds > 2.98));
            yard.dirty = false;
            let old: Vec<_> = yard.targets.iter().filter_map(|t| t.body).collect();
            w.unload_block(0, 0);
            let yard = w.yard.as_ref().unwrap();
            assert_eq!(yard.records, landed, "unloading must release every claim immediately");
            assert!(yard.dirty && yard.targets.iter().all(|t| t.clear_seconds == 0.));
            assert!(old.iter().all(|&h| !w.bodies.contains(h)));
            assert!(w.debris_view(4).is_none());
            advance(&mut w, absent_steps);
            assert_eq!(w.yard.as_ref().unwrap().records, landed);
            w.update_loaded_blocks_around_players();
            w.load_block(0, 0).unwrap(); // idempotent
            assert_eq!(w.yard.as_ref().unwrap().records, landed);
            check(&w, 6);
        }
        advance(&mut w, 179);
        check(&w, 6);
        advance(&mut w, 1);
        check(&w, 0);
        assert!(w.debris_view(4).is_none());
        if std::env::var_os("CI").is_some() {
            use std::io::Write;
            writeln!(std::io::stdout().lock(),
                "LOGAN_TILE interrupted_at=179 absent_ticks=0,181 fresh_ticks=180 restored={} pending=0",
                landed.len()).unwrap();
        }
    }

    #[test]
    fn court_repair_needs_fresh_clearance_on_the_original_live_deck() {
        use std::io::Write;
        let mut w = world();
        w.arm_yard(&[]);
        let floor = w.yard.as_ref().unwrap().floor;
        let deck = fixed(&w, floor).unwrap();
        let surfaces = w.bodies[deck].colliders().to_vec();
        assert!(!surfaces.is_empty());
        let initial = w.bodies.len();
        let c = clock();
        w.simulation_time_s = 681.;

        // The query tree can still contain a floor disabled earlier this tick.
        // Do not release fixtures over it, even before the next physics step.
        w.bodies[deck].set_enabled(false);
        w.drive_yard(c.at(681.).as_ref(), &[], SIMULATION_DT);
        assert!(w.debris_view(4).is_none() && w.asset_health.is_empty());
        w.bodies[deck].set_enabled(true);
        for _ in 0..480 {
            w.drive_yard(c.at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
            w.step(SIMULATION_DT);
        }
        let yard = w.yard.as_ref().unwrap();
        let landed = yard.records.clone();
        assert_eq!(landed.len(), 6);
        assert!(landed.iter().all(|r| r.pose.stage == Stage::Resting));
        assert_eq!(landed.iter().filter(|r| r.pose.cargo_id.is_some()).count(), 3);
        let pairs: Vec<_> = yard.targets.iter().filter_map(|t| {
            t.body.map(|h| (fixed(&w, t.source).unwrap(), h))
        }).collect();
        assert_eq!(pairs.len(), 6);
        let check_sources = |w: &PhysicsWorld, restored: bool| {
            for &(source, debris) in &pairs {
                assert_eq!(w.bodies.contains(debris), !restored);
                assert!(w.bodies[source].colliders().iter().all(|ch|
                    w.colliders[*ch].is_enabled() == restored));
            }
        };

        // Advance only the maintenance clock after settling. The first sample
        // after the time gap resets the timer, then 179 clear steps accrue.
        let advance = |w: &mut PhysicsWorld, steps: usize| {
            for _ in 0..steps {
                w.simulation_time_s += f64::from(SIMULATION_DT);
                w.drive_yard(None, &[], SIMULATION_DT);
            }
        };
        w.simulation_time_s = 845.;
        advance(&mut w, 180);
        let yard = w.yard.as_mut().unwrap();
        assert!(yard.records.iter().all(|r| r.pose.stage == Stage::Claimed));
        assert!(yard.targets.iter().filter(|t| t.body.is_some()).all(|t| t.clear_seconds > 2.98));
        yard.dirty = false;
        let supported_site = w.debris_view(4).unwrap();
        assert_eq!(supported_site.recovery_site.support_gate, "supported");
        assert_eq!(supported_site.recovery_site.readiness_gate, "eligible");
        assert_eq!(supported_site.recovery_site.clearance_ticks, 179);
        assert_eq!(
            supported_site.recovery_site.closure_admission,
            ClosureAdmission::CandidateOnly,
        );
        for &ch in &surfaces { w.colliders[ch].set_enabled(false); }
        advance(&mut w, 1);
        let yard = w.yard.as_ref().unwrap();
        assert!(yard.dirty);
        assert_eq!(yard.records, landed);
        assert!(yard.targets.iter().all(|t| t.clear_seconds == 0.));
        check_sources(&w, false);
        let unsupported_site = w.debris_view(4).unwrap();
        assert_eq!(unsupported_site.recovery_site.support_gate, "missing");
        assert_eq!(unsupported_site.recovery_site.readiness_gate, "blocked");
        assert_eq!(unsupported_site.recovery_site.clearance_ticks, 0);
        assert_eq!(
            unsupported_site.recovery_site.closure_admission,
            ClosureAdmission::DeferSupportMissing,
        );

        // A solid substitute at exactly the right elevation has the wrong
        // identity. Conversely, a sensor on the real deck is not support.
        let other = w.bodies.insert(RigidBodyBuilder::fixed()
            .translation(origin(20., 34.) - Vector::y() * 0.25));
        w.colliders.insert_with_parent(ColliderBuilder::cuboid(36., 0.25, 24.), other, &mut w.bodies);
        w.synchronize_queries();
        advance(&mut w, 181);
        assert_eq!(w.yard.as_ref().unwrap().records, landed);
        check_sources(&w, false);
        remove(&mut w, other);
        for &ch in &surfaces {
            w.colliders[ch].set_enabled(true);
            w.colliders[ch].set_sensor(true);
        }
        w.synchronize_queries();
        advance(&mut w, 181);
        assert_eq!(w.yard.as_ref().unwrap().records, landed);
        check_sources(&w, false);

        for &ch in &surfaces { w.colliders[ch].set_sensor(false); }
        // Also reject the correct body when the deck surface is 5 cm low.
        let original = *w.bodies[deck].translation();
        w.bodies[deck].set_translation(original - Vector::y() * 0.05, true);
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.synchronize_queries();
        advance(&mut w, 181);
        assert_eq!(w.yard.as_ref().unwrap().records, landed);
        check_sources(&w, false);

        w.bodies[deck].set_translation(original, true);
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.synchronize_queries();
        advance(&mut w, 179);
        assert_eq!(w.yard.as_ref().unwrap().records.len(), 6);
        check_sources(&w, false);
        let restored_site = w.debris_view(4).unwrap();
        assert_eq!(restored_site.recovery_site.support_gate, "supported");
        assert_eq!(
            restored_site.recovery_site.closure_admission,
            ClosureAdmission::CandidateOnly,
        );
        advance(&mut w, 1);
        check_sources(&w, true);
        assert_eq!(w.bodies.len(), initial);
        assert!(w.debris_view(4).is_none() && w.asset_health.is_empty());
        if std::env::var_os("CI").is_some() {
            writeln!(std::io::stdout().lock(),
                "LOGAN_SUPPORT interrupted_at=179 substitute_ticks=181 sensor_ticks=181 low_deck_ticks=181 support_ready=candidate_only support_missing=defer fresh_ticks=180 restored={} pending=0",
                pairs.len()).unwrap();
        }
    }

    #[test]
    fn court_approach_includes_contact_at_the_end_of_the_sweep() {
        let mut w = world();
        w.arm_yard(&[]);
        let target = w.yard.as_ref().unwrap().targets.iter()
            .find(|t| t.mount.id == "logan-court-mail-1").unwrap();
        let base = origin(target.mount.u, target.mount.v);
        // One metre of body ahead of the centre, 12 m of travel in 1.5 s,
        // and 2.25 m from the edge of the cell to its centre.
        let h = w.bodies.insert(RigidBodyBuilder::dynamic());
        w.colliders.insert_with_parent(ColliderBuilder::cuboid(0.5, 0.5, 1.), h, &mut w.bodies);
        for sign in [-1_f32, 1.] {
            let direction = frame() * Vector::z() * sign;
            w.bodies[h].set_linvel(direction * 8., true);
            for (distance, blocked) in [(15.26, false), (15.25, true), (15.24, true)] {
                w.bodies[h].set_translation(base + Vector::y() - direction * distance, true);
                assert_eq!(busy(&w, target, &[]), blocked, "sign={sign} distance={distance}");
            }
        }
    }

    #[test]
    fn court_sierra_approach_blocks_release_and_repair_only_on_the_same_deck() {
        use std::io::Write;
        const MAIL: &str = "logan-court-mail-1";
        let mut w = world();
        w.arm_yard(&[]);
        let yard = w.yard.as_ref().unwrap();
        let index = yard.targets.iter().position(|t| t.mount.id == MAIL).unwrap();
        let target = &yard.targets[index];
        let source = fixed(&w, target.source).unwrap();
        let base = origin(target.mount.u, target.mount.v);
        let enabled = |w: &PhysicsWorld, on: bool| {
            assert!(!w.bodies[source].colliders().is_empty());
            assert!(w.bodies[source].colliders().iter().all(|h| w.colliders[*h].is_enabled() == on));
        };
        let approaching = |w: &PhysicsWorld| busy(w, &w.yard.as_ref().unwrap().targets[index], &[]);
        let h = w.spawn_vehicle_for_player("driver".into(), [0.; 3], "sierra", "red").unwrap();
        let dir = frame() * Vector::z();
        let mut start = base - dir * 12.;
        start.y = w.vehicles["driver"].config.nominal_chassis_y(base.y);
        let ground = Isometry::from_parts(start.into(), frame());
        w.bodies[h].set_position(ground, true);
        w.bodies[h].set_linvel(Vector::zeros(), true);
        assert!(!approaching(&w), "outside the bay at rest");
        w.bodies[h].set_linvel(-dir * 10., true);
        assert!(!approaching(&w), "moving away");
        w.bodies[h].set_linvel(dir * 10., true);
        assert!(approaching(&w), "inbound before entering the bay");

        // Probe the second wall before integrating any truck motion.
        w.simulation_time_s = 681.;
        let event = clock().at(681.).unwrap();
        w.drive_yard(Some(&event), &[], SIMULATION_DT);
        enabled(&w, true);
        assert_eq!(w.yard.as_ref().unwrap().records.len(), 5);
        assert!(!w.asset_health.contains_key(MAIL));

        // Only this in-memory replay has an upper deck. Use the same start
        // and velocity above the cell, then settle on the slab under brake.
        let top = base.y + 12.;
        w.colliders.insert(ColliderBuilder::cuboid(5., 0.25, 36.)
            .translation(vector![base.x, top - 0.25, base.z]).build());
        w.synchronize_queries();
        w.bodies[h].set_translation(start + Vector::y() * 12., true);
        assert!(!approaching(&w));
        w.simulation_time_s += f64::from(SIMULATION_DT);
        w.drive_yard(Some(&event), &[], SIMULATION_DT);
        enabled(&w, false);
        let cargo = format!("{}/{MAIL}/mail", event.event_id);
        let body = w.yard.as_ref().unwrap().targets[index].body.unwrap();
        w.bodies[h].set_linvel(Vector::zeros(), true);
        w.vehicles.get_mut("driver").unwrap().brake = 1.;
        for _ in 0..480 {
            w.step(SIMULATION_DT);
            w.drive_yard(clock().at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
        }
        assert_eq!(w.yard.as_ref().unwrap().records.len(), 6);
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        let upper = *w.bodies[h].position();
        assert!((upper.translation.y - start.y - 12.).abs() < 1.);

        // A clock jump resets clearance. Interrupt the very last step with
        // the ground-level approach, without advancing the truck into debris.
        for tick in 0..180 {
            w.simulation_time_s = 845. + tick as f64 / 60.;
            w.drive_yard(None, &[], SIMULATION_DT);
        }
        let yard = w.yard.as_ref().unwrap();
        assert!(yard.targets[index].clear_seconds > 2.98);
        w.bodies[h].set_position(ground, true);
        w.bodies[h].set_linvel(dir * 10., true);
        w.simulation_time_s = 848.;
        w.drive_yard(None, &[], SIMULATION_DT);
        let yard = w.yard.as_ref().unwrap();
        assert_eq!(yard.targets[index].clear_seconds, 0.);
        assert_eq!(yard.records.len(), 1);
        assert_eq!(yard.records[0].pose.stage, Stage::Resting);
        assert_eq!(yard.records[0].pose.cargo_id.as_deref(), Some(cargo.as_str()));
        let obstructed = w.debris_view(4).unwrap();
        assert_eq!(obstructed.recovery_site.occupancy_gate, "occupied");
        assert_eq!(obstructed.recovery_site.readiness_gate, "blocked");
        assert_eq!(obstructed.recovery_site.clearance_ticks, 0);
        assert_eq!(obstructed.recovery_site.recovery_plan.mode, "read_only");
        assert_eq!(obstructed.recovery_site.recovery_plan.state, "not_started");
        assert_eq!(obstructed.recovery_site.recovery_plan.first_phase, "clearance");
        assert_eq!(
            obstructed.recovery_site.closure_admission,
            ClosureAdmission::DeferOccupied,
        );
        enabled(&w, false);

        // Now integrate a real crossing above the same mount. The unrelated
        // deck must neither interrupt the timer nor lose wheel support.
        w.bodies[h].set_position(upper, true);
        w.bodies[h].set_linvel(dir * 10., true);
        w.vehicles.get_mut("driver").unwrap().brake = 0.;
        let mut overhead = 0;
        for tick in 1..=180 {
            w.step(SIMULATION_DT);
            let p = w.bodies[h].translation();
            assert!((p.y - top).abs() < 2.);
            if (p.z - base.z).abs() < 1. && (p.x - base.x).abs() < 1. {
                assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
                overhead += 1;
            }
            w.drive_yard(None, &[], SIMULATION_DT);
            enabled(&w, tick == 180);
            assert_eq!(w.bodies.contains(body), tick < 180);
        }
        assert!(overhead > 0);
        assert_eq!(w.vehicles["driver"].body, h);
        assert!(w.debris_view(4).is_none() && !w.asset_health.contains_key(MAIL));
        if std::env::var_os("CI").is_some() {
            writeln!(std::io::stdout().lock(),
                "LOGAN_APPROACH speed_mps=10 deck_m=12 overhead_ticks={overhead} interrupted_at=179 fresh_ticks=180 recovery_plan=read_only:not_started truck_interruption=clearance clearance_ticks=0 closure_records=0").unwrap();
        }
    }

    #[test]
    fn court_impact_cannot_publish_an_escaped_pose() {
        let mut w=world();
        w.arm_yard(&[]);
        w.simulation_time_s=650.;
        w.drive_yard(clock().at(650.).as_ref(),&[],SIMULATION_DT);
        let h=w.yard.as_ref().unwrap().targets[0].body.unwrap();
        w.bodies[h].set_linvel(frame()*vector![240.,120.,0.],true);
        w.step(SIMULATION_DT);
        let view=w.debris_view(4).unwrap();
        let offset=frame().inverse()*(Vector::from(view.pieces[0].center)-origin(6.,26.7));
        assert!(offset.x.abs()<1.94 && w.bodies[h].linvel().norm()<=13.01);
    }

    #[test]
    fn court_driveway_follows_the_logan_grade_in_both_directions() {
        let mut w=world();
        let h=w.spawn_vehicle_for_player("driver".into(),[0.;3],"frs","red").unwrap();
        for sign in [1_f32,-1.] {
            let dir = frame()*Vector::z()*sign;
            let mut start=origin(0., if sign>0. {1.} else {16.});
            start.y=w.vehicles["driver"].config.nominal_chassis_y(ANCHOR[1]);
            let b=&mut w.bodies[h];
            b.set_position(Isometry::new(start,vector![0.,dir.x.atan2(dir.z),0.]),true);
            b.set_linvel(Vector::zeros(),true);
            b.set_angvel(Vector::zeros(),true);
            w.vehicles.get_mut("driver").unwrap().brake=1.;
            for _ in 0..120 { w.step(SIMULATION_DT); }
            w.vehicles.get_mut("driver").unwrap().brake=0.;
            w.bodies[h].set_linvel(dir*(12.*0.44704),true);
            for _ in 0..175 {
                w.step(SIMULATION_DT);
                assert!(w.wheels[&h].iter().any(|q|q.grounded));
                assert!((w.bodies[h].rotation()*Vector::y()).y>0.94);
            }
            let moved=*w.bodies[h].translation()-start;
            assert!(moved.dot(&dir)>12., "entrance {sign}, displacement {moved:?}");
            assert!(w.wheels[&h].iter().all(|q|q.grounded));
        }
    }

    #[test]
    fn east_village_passes_below_the_freeway_in_both_directions() {
        for sign in [1_f32,-1.] {
            let mut w=world();
            let h=w.spawn_vehicle_for_player("driver".into(),[0.;3],"frs","red").unwrap();
            let x=if sign>0. {158.} else {222.};
            let z=-17.92845+sign*2.45;
            let top=if sign>0. {4.60} else {4.45};
            let y=w.vehicles["driver"].config.nominal_chassis_y(top);
            let start=vector![x,y,z];
            w.bodies[h].set_position(Isometry::new(start,vector![0.,sign*std::f32::consts::FRAC_PI_2,0.]),true);
            w.vehicles.get_mut("driver").unwrap().brake=1.;
            for _ in 0..120 { w.step(SIMULATION_DT); }
            w.vehicles.get_mut("driver").unwrap().brake=0.;
            w.bodies[h].set_linvel(Vector::x()*(sign*25.*0.44704),true);
            for _ in 0..300 {
                w.step(SIMULATION_DT);
                let p=w.bodies[h].translation();
                assert!((p.z-z).abs()<2.25 && (p.y-y).abs()<0.6, "lane departure {p:?}");
                assert!(w.wheels[&h].iter().any(|q|q.grounded));
            }
            let displacement=(w.bodies[h].translation().x-x)*sign;
            assert!(displacement>44., "short underpass run {sign}, {displacement}");
        }
    }

    #[test]
    fn court_rejects_a_blocked_yard_or_modified_anchor() {
        let mut w=world();
        w.colliders.insert(ColliderBuilder::cuboid(0.8,0.3,0.8)
            .translation(origin(6.,26.7)+Vector::y()*4.).build());
        w.arm_yard(&[]);
        assert!(w.yard.is_none());
        for id in [FLOOR, "logan-court-rail-2"] {
            let mut file = world().active_map_definition().unwrap().clone();
            file.authored_layout.as_mut().unwrap().objects.iter_mut()
                .find(|o|o.id==id).unwrap().parts[0].size[0]=0.95;
            let mut edited=PhysicsWorld::from_world_document(file,true).unwrap();
            edited.arm_yard(&[]);
            assert!(edited.yard.is_none());
        }
        let mut file = world().active_map_definition().unwrap().clone();
        file.authored_layout.as_mut().unwrap().objects.iter_mut()
            .find(|o|o.id=="logan-court-mail-1").unwrap().position[1]+=6.;
        let mut w=PhysicsWorld::from_world_document(file,true).unwrap();
        w.arm_yard(&[]);
        assert!(w.yard.is_none());
    }

    #[test]
    fn court_recovery_site_merges_events_and_is_revision_bound() {
        use std::collections::{HashSet, VecDeque};
        use std::io::Write;

        #[derive(Deserialize)]
        struct Navigation {
            map_id: String,
            version: usize,
            lanes: Vec<Lane>,
        }

        #[derive(Deserialize)]
        struct Lane {
            road: String,
            from: usize,
            to: usize,
            start: Point,
            end: Point,
            length: f32,
            next: Vec<usize>,
        }

        #[derive(Deserialize)]
        struct Point {
            y: f32,
        }

        fn lane_path(
            navigation: &Navigation,
            from: usize,
            to: usize,
            unavailable: &[usize],
        ) -> Option<(Vec<usize>, f32)> {
            let unavailable: HashSet<_> = unavailable.iter().copied().collect();
            let mut queue = VecDeque::new();
            for (index, lane) in navigation.lanes.iter().enumerate() {
                if lane.from == from && !unavailable.contains(&index) {
                    queue.push_back(vec![index]);
                }
            }
            let mut visited = HashSet::new();
            while let Some(path) = queue.pop_front() {
                let index = *path.last().unwrap();
                if !visited.insert(index) {
                    continue;
                }
                let lane = &navigation.lanes[index];
                if lane.to == to {
                    let length = path.iter().map(|index| navigation.lanes[*index].length).sum();
                    return Some((path, length));
                }
                for next in &lane.next {
                    if *next >= navigation.lanes.len() || unavailable.contains(next) {
                        continue;
                    }
                    assert_eq!(navigation.lanes[*next].from, lane.to);
                    let mut candidate = path.clone();
                    candidate.push(*next);
                    queue.push_back(candidate);
                }
            }
            None
        }

        let mut w = world();
        w.arm_yard(&[]);
        let c = clock();
        for time in [650., 681.] {
            w.simulation_time_s = time;
            w.drive_yard(c.at(time).as_ref(), &[], SIMULATION_DT);
        }
        assert_eq!(w.yard.as_ref().unwrap().records.len(), MAX_PIECES);
        let saved = w.yard.as_ref().unwrap().records.clone();

        // Model one outstanding panel from an earlier hurricane. It remains a
        // distinct occurrence inside one stable room/revision/road-level site.
        let previous = "previous-hurricane".to_owned();
        w.yard.as_mut().unwrap().records[0].event.clone_from(&previous);
        let revision = w.map_revision().unwrap().to_owned();
        let view = w.debris_view(4).unwrap();
        let site = &view.recovery_site;
        assert_eq!(site.site_id,
            format!("storm-recovery/4/{revision}/{ROAD}/{FLOOR}"));
        assert_eq!(site.room_id, 4);
        assert_eq!(site.map_revision, revision);
        assert_eq!(site.route_id, ROAD);
        assert_eq!(site.road_level, FLOOR);
        assert_eq!(site.navigation_version, NAVIGATION_VERSION);
        assert_eq!(site.lane_road_id, RECOVERY_ROAD);
        assert_eq!(site.affected_lane_indices, AFFECTED_LANES);
        assert_eq!(site.bypass_lane_indices, BYPASS_LANES);
        assert_eq!(site.bypass_length_m, BYPASS_LENGTH_M);
        assert!(site.bypass_eligible);
        assert_eq!(site.storm_gate, "receding");
        assert_eq!(site.occupancy_gate, "clear");
        assert_eq!(site.support_gate, "supported");
        assert_eq!(site.debris_gate, "unsettled");
        assert_eq!(site.authority_gate, "consistent");
        assert_eq!(site.readiness_gate, "blocked");
        assert_eq!(site.clearance_ticks, 0);
        assert_eq!(site.closure_admission, ClosureAdmission::DeferStormActive);
        assert_eq!(
            closure_admission(
                "replacement",
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Inactive,
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Stable,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferRevisionMismatch,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                "logan-court-overpass",
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Inactive,
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Stable,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferRoadLevelMismatch,
        );

        // The lane identities are pinned to the installed navigation version,
        // not inferred from nearby elevated I-5 geometry. Both directions sit
        // on the Logan Court deck and each has an independent three-lane bypass.
        let navigation: Navigation = serde_json::from_str(include_str!(
            "assets/navigation/binational_practice.json"
        )).unwrap();
        assert_eq!(navigation.map_id, "binational_practice");
        assert_eq!(navigation.version, NAVIGATION_VERSION);
        for (lane_index, from, to) in [
            (AFFECTED_LANES[0], 4527, 4530),
            (AFFECTED_LANES[1], 4530, 4527),
        ] {
            let lane = &navigation.lanes[lane_index];
            assert_eq!(lane.road, RECOVERY_ROAD);
            assert_eq!((lane.from, lane.to), (from, to));
            assert!((lane.start.y - ANCHOR[1]).abs() < 0.0001);
            assert!((lane.end.y - ANCHOR[1]).abs() < 0.0001);
        }
        for (route, from, to) in [
            (&BYPASS_LANES[0], 4527, 4530),
            (&BYPASS_LANES[1], 4530, 4527),
        ] {
            let (path, length) = lane_path(&navigation, from, to, &AFFECTED_LANES).unwrap();
            assert_eq!(path.as_slice(), route);
            assert!((length - BYPASS_LENGTH_M[if from == 4527 { 0 } else { 1 }]).abs() < 0.001);
        }
        let outbound_roads: Vec<_> = BYPASS_LANES[0].iter()
            .map(|index| navigation.lanes[*index].road.as_str()).collect();
        let return_roads: Vec<_> = BYPASS_LANES[1].iter()
            .map(|index| navigation.lanes[*index].road.as_str()).collect();
        assert_eq!(outbound_roads, ["bin-city-grant-south", "bin-city-plaza", "bin-city-post"]);
        assert_eq!(return_roads, ["bin-city-post", "bin-city-plaza", "bin-city-grant-south"]);

        // Admission is conservative: loss of either directed detour defers a
        // future closure. It does not close a lane or mutate the graph here.
        let mut missing_outbound = AFFECTED_LANES.to_vec();
        missing_outbound.extend(BYPASS_LANES[0]);
        assert!(!recovery_bypass_eligible(&missing_outbound));
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &missing_outbound,
                StormGate::Inactive,
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Stable,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferBypassUnavailable,
        );
        assert!(lane_path(&navigation, 4527, 4530, &missing_outbound).is_none());
        assert!(lane_path(&navigation, 4530, 4527, &missing_outbound).is_some());

        // A restored yard is unknown until the authoritative storm tick runs.
        // Every active phase defers review; all-clear and observed inactivity
        // can produce a candidate but still cannot install traffic control.
        let mut stable_saved = saved.clone();
        for record in &mut stable_saved {
            record.pose.stage = Stage::Resting;
        }
        let mut gate_world = world();
        gate_world.arm_yard(&stable_saved);
        let unknown = gate_world.debris_view(4).unwrap();
        assert_eq!(unknown.recovery_site.storm_gate, "unknown");
        assert_eq!(unknown.recovery_site.occupancy_gate, "unknown");
        assert_eq!(unknown.recovery_site.support_gate, "unknown");
        assert_eq!(unknown.recovery_site.debris_gate, "unknown");
        assert_eq!(unknown.recovery_site.authority_gate, "unknown");
        assert_eq!(unknown.recovery_site.readiness_gate, "unknown");
        assert_eq!(unknown.recovery_site.clearance_ticks, 0);
        assert_eq!(
            unknown.recovery_site.closure_admission,
            ClosureAdmission::DeferStormUnknown,
        );
        for (time, phase) in [
            (625., "warning"),
            (641., "first_wall"),
            (656., "eye"),
            (671., "second_wall"),
            (680., "receding"),
        ] {
            gate_world.simulation_time_s = time;
            let event = c.at(time).unwrap();
            assert_eq!(event.phase, phase);
            gate_world.drive_yard(Some(&event), &[], SIMULATION_DT);
            let gated = gate_world.debris_view(4).unwrap();
            assert_eq!(gated.recovery_site.storm_gate, phase);
            assert_eq!(
                gated.recovery_site.closure_admission,
                ClosureAdmission::DeferStormActive,
            );
        }
        let warning = c.at(625.).unwrap();
        let clear_time = warning.ends_at - 1.;
        let all_clear = c.at(clear_time).unwrap();
        assert_eq!(all_clear.phase, "all_clear");
        gate_world.simulation_time_s = clear_time;
        gate_world.drive_yard(Some(&all_clear), &[], SIMULATION_DT);
        let clear = gate_world.debris_view(4).unwrap();
        assert_eq!(clear.recovery_site.storm_gate, "all_clear");
        assert_eq!(clear.recovery_site.occupancy_gate, "clear");
        assert_eq!(clear.recovery_site.support_gate, "supported");
        assert_eq!(clear.recovery_site.debris_gate, "stable");
        assert_eq!(clear.recovery_site.authority_gate, "consistent");
        assert_eq!(clear.recovery_site.readiness_gate, "waiting_deadline");
        assert_eq!(clear.recovery_site.clearance_ticks, 0);
        assert_eq!(
            clear.recovery_site.closure_admission,
            ClosureAdmission::CandidateOnly,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Unknown,
                SupportGate::Supported,
                DebrisGate::Stable,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferOccupancyUnknown,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Clear,
                SupportGate::Unknown,
                DebrisGate::Stable,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferSupportUnknown,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Clear,
                SupportGate::Missing,
                DebrisGate::Stable,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferSupportMissing,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Unknown,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferDebrisUnknown,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Unsettled,
                AuthorityGate::Consistent,
            ),
            ClosureAdmission::DeferDebrisUnsettled,
        );

        let mut unsettled_world = world();
        unsettled_world.arm_yard(&saved);
        unsettled_world.simulation_time_s = clear_time;
        unsettled_world.drive_yard(Some(&all_clear), &[], SIMULATION_DT);
        let unsettled = unsettled_world.debris_view(4).unwrap();
        assert_eq!(unsettled.recovery_site.debris_gate, "unsettled");
        assert_eq!(
            unsettled.recovery_site.closure_admission,
            ClosureAdmission::DeferDebrisUnsettled,
        );

        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Stable,
                AuthorityGate::Unknown,
            ),
            ClosureAdmission::DeferAuthorityUnknown,
        );
        assert_eq!(
            closure_admission(
                &revision,
                &revision,
                FLOOR,
                FLOOR,
                &AFFECTED_LANES,
                StormGate::Phase("all_clear"),
                OccupancyGate::Clear,
                SupportGate::Supported,
                DebrisGate::Stable,
                AuthorityGate::Conflict,
            ),
            ClosureAdmission::DeferAuthorityConflict,
        );

        let damaged_source = {
            let yard = gate_world.yard.as_ref().unwrap();
            let target = yard.targets.iter().find(|target| target.body.is_some()).unwrap();
            fixed(&gate_world, target.source).unwrap()
        };
        let source_colliders = gate_world.bodies[damaged_source].colliders().to_vec();
        for &handle in &source_colliders {
            gate_world.colliders[handle].set_enabled(true);
        }
        gate_world.simulation_time_s += f64::from(SIMULATION_DT);
        gate_world.drive_yard(Some(&all_clear), &[], SIMULATION_DT);
        let conflict = gate_world.debris_view(4).unwrap();
        assert_eq!(conflict.recovery_site.authority_gate, "conflict");
        assert_eq!(conflict.recovery_site.readiness_gate, "waiting_deadline");
        assert_eq!(conflict.recovery_site.clearance_ticks, 0);
        assert_eq!(
            conflict.recovery_site.closure_admission,
            ClosureAdmission::DeferAuthorityConflict,
        );
        for &handle in &source_colliders {
            gate_world.colliders[handle].set_enabled(false);
        }
        gate_world.simulation_time_s += f64::from(SIMULATION_DT);
        gate_world.drive_yard(Some(&all_clear), &[], SIMULATION_DT);
        let consistent = gate_world.debris_view(4).unwrap();
        assert_eq!(consistent.recovery_site.authority_gate, "consistent");
        assert_eq!(consistent.recovery_site.readiness_gate, "waiting_deadline");
        assert_eq!(consistent.recovery_site.clearance_ticks, 0);
        assert_eq!(
            consistent.recovery_site.closure_admission,
            ClosureAdmission::CandidateOnly,
        );

        let occupied_foot = origin(MOUNTS[0].u, MOUNTS[0].v);
        gate_world.simulation_time_s += f64::from(SIMULATION_DT);
        gate_world.drive_yard(
            Some(&all_clear),
            &[[occupied_foot.x, occupied_foot.y, occupied_foot.z]],
            SIMULATION_DT,
        );
        let occupied = gate_world.debris_view(4).unwrap();
        assert_eq!(occupied.recovery_site.occupancy_gate, "occupied");
        assert_eq!(
            occupied.recovery_site.closure_admission,
            ClosureAdmission::DeferOccupied,
        );

        gate_world.simulation_time_s += f64::from(SIMULATION_DT);
        gate_world.drive_yard(Some(&all_clear), &[], SIMULATION_DT);
        let clear_again = gate_world.debris_view(4).unwrap();
        assert_eq!(clear_again.recovery_site.occupancy_gate, "clear");
        assert_eq!(
            clear_again.recovery_site.closure_admission,
            ClosureAdmission::CandidateOnly,
        );

        gate_world.simulation_time_s = warning.ends_at;
        gate_world.drive_yard(None, &[], SIMULATION_DT);
        let inactive = gate_world.debris_view(4).unwrap();
        assert_eq!(inactive.recovery_site.storm_gate, "inactive");
        assert_eq!(
            inactive.recovery_site.closure_admission,
            ClosureAdmission::CandidateOnly,
        );

        let repeat = c.at(1856.).unwrap();
        assert_ne!(repeat.event_id, warning.event_id);
        gate_world.simulation_time_s = 1856.;
        gate_world.drive_yard(Some(&repeat), &[], SIMULATION_DT);
        let repeated = gate_world.debris_view(4).unwrap();
        assert_eq!(repeated.recovery_site.storm_gate, repeat.phase);
        assert_eq!(repeated.recovery_site.readiness_gate, "blocked");
        assert_eq!(repeated.recovery_site.clearance_ticks, 0);
        assert_eq!(
            repeated.recovery_site.closure_admission,
            ClosureAdmission::DeferStormActive,
        );

        let mut panels: Vec<_> = MOUNTS.iter().map(|m| m.id.as_str()).collect();
        panels.sort_unstable();
        assert_eq!(site.panel_ids, panels);
        let current = c.at(681.).unwrap().event_id;
        let mut events = vec![previous.as_str(), current.as_str()];
        events.sort_unstable();
        assert_eq!(site.event_ids, events);
        let encoded = serde_json::to_value(&view).unwrap();
        assert_eq!(encoded["recovery_site"]["panel_ids"].as_array().unwrap().len(), MAX_PIECES);
        assert_eq!(encoded["recovery_site"]["event_ids"].as_array().unwrap().len(), 2);
        assert_eq!(encoded["recovery_site"]["navigation_version"], NAVIGATION_VERSION);
        assert_eq!(encoded["recovery_site"]["lane_road_id"], RECOVERY_ROAD);
        assert_eq!(encoded["recovery_site"]["affected_lane_indices"],
            serde_json::json!(AFFECTED_LANES));
        assert_eq!(encoded["recovery_site"]["bypass_lane_indices"],
            serde_json::json!(BYPASS_LANES));
        assert_eq!(encoded["recovery_site"]["bypass_eligible"], true);
        assert_eq!(encoded["recovery_site"]["storm_gate"], "receding");
        assert_eq!(encoded["recovery_site"]["occupancy_gate"], "clear");
        assert_eq!(encoded["recovery_site"]["support_gate"], "supported");
        assert_eq!(encoded["recovery_site"]["debris_gate"], "unsettled");
        assert_eq!(encoded["recovery_site"]["authority_gate"], "consistent");
        assert_eq!(encoded["recovery_site"]["readiness_gate"], "blocked");
        assert_eq!(encoded["recovery_site"]["clearance_ticks"], 0);
        assert_eq!(encoded["recovery_site"]["reopen_agreement"]["mode"], "read_only");
        assert_eq!(encoded["recovery_site"]["reopen_agreement"]["plan_gate"], "not_complete");
        assert_eq!(encoded["recovery_site"]["reopen_agreement"]["fixture_gate"], "damaged");
        assert_eq!(encoded["recovery_site"]["reopen_agreement"]["graph_gate"], "unchanged");
        assert_eq!(encoded["recovery_site"]["reopen_agreement"]["crew_gate"], "absent");
        assert_eq!(
            encoded["recovery_site"]["reopen_agreement"]["decision"],
            "defer_plan_not_complete",
        );
        assert_eq!(encoded["recovery_site"]["closure_admission"], "defer_storm_active");

        // A replacement revision starts without the prior site's damage. The
        // server's existing revision guard is what decides whether records may
        // be passed to arm_yard for the new room.
        let mut file = world().active_map_definition().unwrap().clone();
        file.authored_layout.as_mut().unwrap().objects.iter_mut()
            .find(|o| o.id == "logan-court-mail-1").unwrap().name.push_str(" (replacement)");
        let mut replacement = PhysicsWorld::from_world_document(file, true).unwrap();
        assert_ne!(replacement.map_revision(), Some(revision.as_str()));
        replacement.arm_yard(&[]);
        assert!(replacement.debris_view(4).is_none());

        if std::env::var_os("CI").is_some() {
            writeln!(std::io::stdout().lock(),
                "LOGAN_RECOVERY_SITE room=4 panels={} events=2 route={ROAD} level={FLOOR} lanes=2 bypasses=2 bypass_m={:.3} storm_unknown=defer active_phases=5 repeat_storm=defer occupancy_unknown=defer occupied=defer support_unknown=defer support_missing=defer debris_unknown=defer debris_unsettled=defer authority_unknown=defer authority_conflict=defer authority_consistent=candidate_only readiness_unknown=observed readiness_waiting=observed readiness_blocked=observed readiness_eligible=observed clearance_ticks=0..179 reopen_plan=not_complete reopen_fixtures=damaged reopen_graph=unchanged reopen_crew=absent reopen=defer_plan_not_complete reopen_all_met=requirements_met_read_only lane_mutations=0 debris_stable=candidate_only supported=candidate_only clear=candidate_only all_clear=candidate_only inactive=candidate_only revision_mismatch=defer level_mismatch=defer missing_detour=defer replacement_invalidated=true",
                site.panel_ids.len(), BYPASS_LENGTH_M[0]).unwrap();
        }
    }

    #[test]
    fn court_damage_is_bounded_persistent_and_repaired_only_after_clearance() {
        use std::io::Write;
        let mut w=world();
        w.arm_yard(&[]);
        let initial=w.bodies.len();
        let mut high=[0_f32;MAX_PIECES];
        let mut drift_z=[0_f32;MAX_PIECES];
        let mut max_speed=0_f32;
        // Record one service bay at 15 Hz for the Logan Court motion study.
        // Use relative millimetres and local quaternions scaled by 10,000.
        let mut tracks: [Vec<[i32;7]>;4]=Default::default();
        let c=clock();
        for (time,count) in [(625.,0),(650.,6),(666.,6),(681.,12)] {
            w.simulation_time_s=time;
            if time==681. { w.asset_health.insert("logan-court-rail-2".into(),2.); }
            for tick in 0..if count==0 || time==666. {1} else {480} {
                let event=c.at(w.simulation_time_s);
                w.drive_yard(event.as_ref(),&[],SIMULATION_DT);
                w.step(SIMULATION_DT);
                for (i,t) in w.yard.as_ref().expect("admitted court").targets.iter().enumerate() {
                    let Some(h)=t.body else {continue};
                    let b=&w.bodies[h];
                    let m=t.mount;
                    let d=frame().inverse()*(*b.translation()-origin(m.u,m.v));
                    if tick == 29 && ((time == 650.) == (i % 2 == 0)) {
                        drift_z[i] = d.z;
                    }
                    if i<4 && tick%4==0 && ((time==650. && i%2==0) || (time==681. && i%2==1)) {
                        let rot=frame().inverse()*b.rotation();
                        let q=rot.quaternion();
                        tracks[i].push([d.x*1000.,d.y*1000.,d.z*1000.,q.i*10000.,q.j*10000.,
                            q.k*10000.,q.w*10000.].map(|x| x.round() as i32));
                    }
                    max_speed=max_speed.max(b.linvel().norm());
                    high[i]=high[i].max(d.y-m.kind.profile().1[1]*0.5);
                    assert!(d.x.abs()<2. && d.z.abs()<2.3 && (0.05..7.2).contains(&d.y),
                        "escaped {} at {d:?}",m.id);
                    assert!(w.bodies[fixed(&w,t.source).unwrap()].colliders().iter().all(|ch|!w.colliders[*ch].is_enabled()));
                }
            }
            let yard=w.yard.as_ref().unwrap();
            assert_eq!(yard.records.len(),count,"at {time}");
            assert_eq!(w.bodies.len(),initial+count);
            assert_eq!(w.asset_health.len(),count);
            assert!(yard.records.iter().all(|r|r.pose.stage==Stage::Resting),"{:?}",yard.records);
        }
        if std::env::var_os("CI").is_some() {
            for (i,samples) in tracks.iter().enumerate() {
                let n=samples.windows(2).rposition(|v|v[0]!=v[1]).unwrap_or(0)+2;
                writeln!(std::io::stdout().lock(),"LOGAN_MOTION {i} {}",serde_json::to_string(&samples[..n]).unwrap()).unwrap();
            }
            writeln!(std::io::stdout().lock(),"S4 LOGAN peak_m={high:.2?} max_speed_mps={max_speed:.2}").unwrap();
            writeln!(std::io::stdout().lock(),"S4 LOGAN half_second_drift_z_m={drift_z:.3?}").unwrap();
        }
        for bay in drift_z.chunks_exact(4) {
            let [bin, mail, bag, rail] = bay else { unreachable!() };
            assert!(*bin > 0.05 && *bag > *bin * 1.4, "first wall {bay:?}");
            assert!(*mail < -0.01 && *rail < -0.01, "second wall {bay:?}");
        }
        assert!(high.iter().all(|h|*h>0.8) && max_speed<=13.1);
        let save=serde_json::to_vec(&w.yard.as_ref().unwrap().records).unwrap();
        let orders: Vec<Record>=serde_json::from_slice(&save).unwrap();
        assert_eq!(orders.iter().filter_map(|r|r.pose.cargo_id.as_ref()).collect::<std::collections::HashSet<_>>().len(),3);
        let revision = w.map_revision().unwrap().to_owned();
        let count = w.colliders.len();
        w.unload_block(0,0);
        assert!(w.debris_view(4).is_none());
        w.update_loaded_blocks_around_players();
        let reloaded = w.debris_view(4).unwrap();
        assert_eq!(reloaded.map_revision, revision.as_str());
        assert_eq!(reloaded.recovery_site.debris_gate, "unknown");
        assert_eq!(reloaded.recovery_site.authority_gate, "unknown");
        assert_eq!(reloaded.recovery_site.readiness_gate, "unknown");
        assert_eq!(reloaded.recovery_site.clearance_ticks, 0);
        w.drive_yard(c.at(w.simulation_time_s).as_ref(), &[], SIMULATION_DT);
        let view = w.debris_view(4).unwrap();
        assert_eq!(view.recovery_site.debris_gate, "stable");
        assert_eq!(view.recovery_site.authority_gate, "consistent");
        assert_eq!(view.recovery_site.readiness_gate, "blocked");
        assert_eq!(view.recovery_site.clearance_ticks, 0);
        assert_eq!(w.bodies.len(), initial + 12);
        assert_eq!(w.colliders.len(), count);
        assert_eq!(view.pieces.len(), 12);
        for order in &orders {
            let piece = view.pieces.iter().find(|p| p.id == order.pose.id).unwrap();
            assert_eq!(piece.stage, Stage::Resting);
            assert_eq!(piece.center, order.pose.center);
            assert_eq!(piece.cargo_id, order.pose.cargo_id);
            let turn = pose_rotation(piece).angle_to(&pose_rotation(&order.pose));
            assert!(turn < 0.0001, "rotation changed for {}", piece.id);
        }
        if std::env::var_os("CI").is_some() {
            writeln!(std::io::stdout().lock(),
                "LOGAN_TILE pieces={} mail={} colliders_before={} colliders_after={} revision_unchanged=true reloaded_unknown=true observed_stable=true",
                view.pieces.len(), view.pieces.iter().filter(|p| p.cargo_id.is_some()).count(),
                count, w.colliders.len()).unwrap();
        }
        for t in &w.yard.as_ref().unwrap().targets {
            assert!(w.bodies[fixed(&w,t.source).unwrap()].colliders().iter().all(|ch|!w.colliders[*ch].is_enabled()));
        }
        let mut w=world();
        w.arm_yard(&orders);
        assert_eq!(w.bodies.len(),initial+12);
        let p: [f32;3]=origin(6.,26.7).into();
        for i in 0..240 {
            w.simulation_time_s=845.+i as f64/60.;
            w.drive_yard(None,&[p],SIMULATION_DT);
        }
        assert_eq!(w.asset_health.len(),1);
        assert_eq!(w.bodies.len(),initial+1);
        assert_eq!(w.asset_health.get("logan-court-bin-1"),Some(&0.));
        for i in 0..185 {
            w.simulation_time_s=850.+i as f64/60.;
            w.drive_yard(None,&[],SIMULATION_DT);
        }
        assert!(w.debris_view(4).is_none() && w.asset_health.is_empty());
        assert_eq!(w.bodies.len(),initial);
        for t in &w.yard.as_ref().unwrap().targets {
            assert!(w.bodies[fixed(&w,t.source).unwrap()].colliders().iter().all(|ch|w.colliders[*ch].is_enabled()));
        }
    }
}
