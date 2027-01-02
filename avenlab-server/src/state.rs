// ============================================================================
// state.rs — Authoritative Game State + Network Snapshot Layer
// ============================================================================
//
// Responsibilities:
// -----------------
// 1) Owns authoritative metadata about connected players / entities.
// 2) Tracks which WebSocket clients exist and where to send messages.
// 3) Builds compact JSON snapshots for frontend visualization.
// 4) Mirrors bitmasked vehicle/player state (NOT physics logic).
// 5) Exposes hooks for sending:
//      - per-tick physics snapshots
//      - one-time vehicle configuration payloads
//      - debug overlays
//
// Design Rules:
// -------------
// - PhysicsWorld owns all simulation state.
// - state.rs only *reads* physics state to build snapshots.
// - net.rs publishes held input; main samples it once per simulation tick.
// - No gameplay logic lives here.
// - Everything sent over the wire must be deterministic and schema-stable.
//
// This file intentionally resembles a telemetry bus rather than a game engine.
// ============================================================================

use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{watch};
use serde::{Serialize, Deserialize};
use serde_json::json;
use rapier3d::prelude::*;

use crate::physics::{PhysicsWorld, SIMULATION_DT, SIMULATION_HZ};
use crate::spawn::{PlayerSpawnInfo, SpawnManager, Team};
use crate::vehicle_state::{Vehicle, VehicleConfig, PhysicsWheelSnapshot};
use crate::powertrain::HudCalibration;

// Server-owned resource_mask bit for the match Change Hero action.
const CAN_CHANGE_HERO: u16 = 1 << 8;
const DRIVELINE_BIND: u16 = 1 << 9;
const BRAKES_HOT: u16 = 1 << 10;
const TRAILER_SWAY_BRAKING: u16 = 1 << 11;
// ============================================================================
// Network Payloads (What the Frontend Sees)
// ============================================================================

// ---------------------------------------------------------------------------
// Per-entity physics snapshot (sent every tick)
// This mirrors what your frontend's PhysicsData expects.
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct VehicleColliderShape {
    // Stable import reference; never derived from moving suspension poses.
    pub nominal_wheel_center_y: f32,
    pub chassis_half_extents: [f32; 3],
    pub chassis_offset: [f32; 3],
    pub wheel_radius: f32,
    pub wheel_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct PhysicsEntitySnapshot<'a> {
    #[serde(skip)]
    pub owner_fields_separate: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) tire_condition: Option<crate::tire_thermals::Readings>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub drafting: Option<crate::drafting::Telemetry>,
    /// Relative ball joint rotation, YXZ degrees. Only a coupled rig sends it.
    #[serde(skip_serializing_if="Option::is_none")]
    pub trailer: Option<[f32;3]>,
    /// Parked box origin in world space, followed by a unit XYZW quaternion.
    #[serde(skip_serializing_if="Option::is_none")]
    pub parked_semi: Option<[f32;7]>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub semi_load: Option<&'static str>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub trailer_owner: Option<&'a str>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub paddle_stroke: Option<[f32;3]>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub sail_trim: Option<(f32, Option<f32>)>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub barrage:Option<&'a crate::tank_barrage::Barrage>,
    pub guard:crate::guard_boost::GuardView,
    pub support:crate::support::SupportView,
    pub health:std::borrow::Cow<'a, crate::vehicle_health::VehicleHealth>,
    pub combat: CombatPose,
    // Collider preview metadata is independent of expensive force diagnostics.
    pub collider: VehicleColliderShape,
    pub id: &'a str,
    pub kind: &'static str,
    /// Canonical model id selected at spawn (ae86, brz, camaro, supra, ...).
    pub vehicle_id: Option<&'a str>,
    pub appearance: &'a crate::alpha::appearance::HeroAppearance,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub driver: Option<&'a crate::alpha::character::DriverAppearance>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paddle_crew: Option<(&'a str, f32, f32, f32)>,
    #[serde(skip_serializing_if="Vec::is_empty")]
    pub bus_riders: Vec<(&'a str, u8, bool)>,
    /// Stowed is zero. Absence means this model has no controllable equipment.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub work_pose: Option<u8>,
    /// Older clients reject the whole frame for an unknown work vehicle.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bed_pose: Option<u8>,
    /// Empty at zero, strapped at 255. Omitted on vehicles without bed cargo.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bed_load: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) fork_transfer: Option<crate::world_sessions::fork_transfer::ForkView>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) emergency: Option<crate::emergency_vehicle::Signal>,
    pub room_id: usize,
    pub team: &'a str,

    // --- Pose ---
    pub position: [f32; 3],
    pub rotation: [f32; 4], // quaternion [x,y,z,w]

    // --- Telemetry (per tick) ---
    pub speed: f32,          // m/s (planar or full magnitude)
    pub rpm: f32,            // engine RPM, server-owned automatic driveline
    pub gear: i32,           // current gear
    pub fuel: f32,           // remaining fuel
    pub temp: f32,           // engine temperature
    pub engine_torque: f32,  // Nm or equivalent
    pub condition: f32,      // 0..1 mechanical/body condition; 1 = healthy
    pub ultimate_fraction: f32, // 0..1, server-owned passive time, enemy damage and actual teammate healing
    pub boost_fraction: Option<f32>, // 0..1; None when no NOS is fitted
    pub resource_mask: u16,  // cranking/heat/fuel/damage status bits
    pub cockpit_mask: u32,
    pub parking_brake: f32, // confirmed cable fraction, excluding transmission P
    pub cabin_mask: u32,
    pub cruise_target_kph: Option<f32>,
    pub cluster_mask: u16,

    // --- Bitmasked state ---
    pub vehicle_mask: u16,
    pub player_mask: u16,
    /// Latest held input sampled for this completed simulation tick. This
    /// acknowledgement measures command delivery without changing physics dt.
    pub last_input_seq: Option<u32>,

    pub wheels: Option<Vec<PhysicsWheelSnapshot>>,
}

// ---------------------------------------------------------------------------
// Snapshot payload sent to all clients every tick.
// ---------------------------------------------------------------------------
#[derive(Debug, Default, Clone, Serialize)]
pub struct ServerTiming {
    pub lock_ms: f64,
    pub physics_ms: f64,
    // Tick work before serialization/socket send, measured on the server clock.
    pub work_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PhysicsSnapshot<'a> {
    pub match_state: Option<&'a crate::ctf::CtfView>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub storm_works: Option<&'a crate::physics::storm_works::Site>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub construction: Option<crate::physics::construction::View>,
    pub asset_health: &'a HashMap<String,f32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub(crate) logan_trolley: Option<crate::server::logan_trolley::Departure>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub drawbridge: Option<&'a crate::harbor::BridgeMotion>,
    pub server_timing: &'a ServerTiming,
    pub tick: u64,
    // Simulation time is independent of socket arrival time. Clients may use
    // these additive fields, or tick / 60, for one shared interpolation clock.
    pub simulation_time_s: f64,
    pub tick_dt_s: f32,
    pub entities: Vec<PhysicsEntitySnapshot<'a>>,
}

// Serialize directly from typed physics data. An intermediate JSON Value
// allocates a tree and promotes every wheel and chassis f32 to a wider number.
#[derive(Serialize)]
struct FrameEnvelope<'a, T> {
    #[serde(rename = "type")] kind: &'static str,
    world_id: usize,
    #[serde(skip_serializing_if = "Option::is_none")] tick: Option<u64>,
    data: &'a T,
}
impl<T: Serialize> FrameEnvelope<'_, T> {
    fn encode(&self) -> String {
        serde_json::to_string(self).expect("physics frame is JSON serializable")
    }
}

/// An internal pair of existing wire messages, sampled from one completed tick.
/// watch keeps ONE unsent pair per client. Already written TCP bytes cannot be
/// recalled, but we no longer add every old physics tick to an application FIFO.
#[derive(Debug)]
pub struct PhysicsFrame {
    pub snapshot: Arc<str>,
    pub tick:u64,
    pub driver: Option<crate::snapshot_wire::DriverLane>,
    pub keyframe: Option<Arc<crate::snapshot_delta::Keyframe>>,
    pub debug: Arc<str>,
    pub hub: Option<Arc<str>>,
    pub hub_characters: Option<Arc<str>>,
}

// ---------------------------------------------------------------------------
// One-time vehicle configuration payload.
// Sent when a vehicle is selected / spawned.
// ---------------------------------------------------------------------------
#[derive(Debug, Clone, Serialize)]
pub struct VehicleConfigPayload {
    pub player_id: String,
    pub config: VehicleConfigWithHud,
}
#[derive(Debug, Clone, Serialize)]
pub struct VehicleConfigWithHud {
    #[serde(flatten)]
    pub physics: VehicleConfig,
    pub hud: HudCalibration,
}
impl VehicleConfigPayload {
    pub fn new(player_id: &str, config: VehicleConfig) -> Self {
        let mut hud = config.resources.hud();
        if crate::road_damage::suspension::supported(&config) {
            hud.cluster_fields |= crate::road_damage::suspension::FRONT | crate::road_damage::suspension::REAR;
        }
        Self { player_id: player_id.to_string(), config: VehicleConfigWithHud { physics: config, hud } }
    }
}

// ============================================================================
// Server-Side Entity Metadata
// ============================================================================

#[derive(Debug, Clone)]
pub enum EntityType {
    Vehicle,
    Drone,
    Helicopter,
    Jet,
    Boat,
    Ship,
}

impl EntityType {
    pub fn as_str(&self) -> &'static str {
        match self {
            EntityType::Vehicle     => "vehicle",
            EntityType::Drone       => "drone",
            EntityType::Helicopter  => "helicopter",
            EntityType::Jet         => "jet",
            EntityType::Boat        => "boat",
            EntityType::Ship        => "ship",
        }
    }
}

// ---------------------------------------------------------------------------
// Per-player metadata stored outside physics.
// ---------------------------------------------------------------------------
#[derive(Debug, Clone)]
pub struct EntityState {
    pub id: String,
    pub kind: EntityType,
    /// Selected model id used by every client to render this entity.
    pub vehicle_id: Option<String>,
    pub appearance: crate::alpha::appearance::HeroAppearance,
    pub driver: Option<crate::alpha::character::DriverAppearance>,
    /// Public walking cosmetics live outside the per-tick vehicle snapshot.
    pub character: Option<Arc<crate::alpha::character::PublicCharacterChoice>>,
    pub room_id: usize,
    pub team: Team,
    pub body_handle: RigidBodyHandle,
    pub last_packet: Option<InputPacket>,
    pub last_input_tick: u64,
    pub(crate) awaiting_control_release: bool,
    pub(crate) work: Option<crate::world_sessions::work_equipment::Equipment>,
    pub(crate) emergency: Option<crate::emergency_vehicle::Signal>,
}
// ============================================================================
// Player Input
// ============================================================================

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct CombatPose {
    #[serde(default,skip_deserializing,skip_serializing_if="Option::is_none")]
    pub assisted_target:Option<String>,
    #[serde(default)] pub shot_origin:Option<[f32;3]>,
    #[serde(default)] pub impact_normal:Option<[f32;3]>,
    #[serde(default)] pub impact_static:bool,
    #[serde(default)] pub shot_weapon:String,
    #[serde(default)] pub impact:Option<[f32;3]>,
    #[serde(default)] pub impact_time:f32,
    /// Requested hull-relative bearing/elevation. Only confirmed angles are broadcast.
    #[serde(default,skip_serializing)] pub lock_target:Option<[f32;2]>,
    #[serde(default)] pub hull_locked:bool,
    #[serde(default)] pub lock_yaw:f32,
    #[serde(default)] pub lock_pitch:f32,
    #[serde(default)] pub ram:bool,
    #[serde(default)] pub ram_blocked:String,
    #[serde(default)] pub ram_remaining:f32,
    #[serde(default)] pub ram_charge_remaining:f32,
    #[serde(default)] pub stun_remaining:f32,
    #[serde(default)] pub ram_cooldown:f32,
    #[serde(default)] pub cannon_reload:f32,
    #[serde(default)] pub coax_reload:f32,
    #[serde(default)] pub basket_reload:f32,
    #[serde(default)] pub weapon:String,
    #[serde(default)] pub cannon_shot:u32,
    #[serde(default)] pub shot:u32,
    #[serde(default)] pub ammo:u8,
    #[serde(default)] pub reload:f32,
    #[serde(default)] pub enabled: bool,
    #[serde(default)] pub fire: bool,
    #[serde(default)] pub yaw: f32,
    #[serde(default)] pub pitch: f32,
    #[serde(default)] pub x: f32,
    #[serde(default)] pub y: f32,
    #[serde(default)] pub z: f32,
    #[serde(default)] pub role: String,
}
impl CombatPose {
    pub fn bounded(&self) -> Self {
        let finite = |v:f32, lo:f32, hi:f32| if v.is_finite() {v.clamp(lo,hi)} else {0.0};
        let lock_target=self.lock_target.filter(|a|a.iter().all(|v|v.is_finite())).map(|[yaw,pitch]|[
            yaw.sin().atan2(yaw.cos()), pitch.clamp(-std::f32::consts::FRAC_PI_4,std::f32::consts::FRAC_PI_4),
        ]);
        Self {lock_target,assisted_target:None,shot_origin:None,impact_normal:None,impact_static:false,shot_weapon:String::new(),ram_charge_remaining:0.0,stun_remaining:0.0,ram_blocked:String::new(),impact:None,impact_time:0.0,lock_yaw:0.0,lock_pitch:0.0,hull_locked:self.hull_locked,ram:self.ram,ram_remaining:0.0,ram_cooldown:0.0,cannon_reload:0.0,coax_reload:0.0,basket_reload:0.0,cannon_shot:self.cannon_shot,weapon:match self.weapon.as_str(){"coax"=>"coax".into(),"basket"=>"basket".into(),_=>"cannon".into()},shot:self.shot,ammo:self.ammo,reload:self.reload,enabled:self.enabled,fire:self.fire,yaw:finite(self.yaw,-std::f32::consts::PI,std::f32::consts::PI),pitch:finite(self.pitch,-0.7854,0.7854),x:finite(self.x,-3.0,3.0),y:finite(self.y,-3.0,3.0),z:finite(self.z,-3.0,3.0),role:if ["assault","support","medic"].contains(&self.role.as_str()){self.role.clone()}else{"assault".into()}}
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct InputPacket {
    pub r#type: String,
    pub seq: u32,
    pub dt: f32, // client timing metadata; never used as authoritative physics dt

    pub throttle: f32,
    pub steer: f32,
    pub brake: f32,
    pub handbrake: f32, // momentary rear-axle cable brake

    #[serde(default)]
    pub cockpit_mask: Option<u32>,
    #[serde(default)]
    pub parking_brake: Option<f32>, // v7 latched cable state; independent of the packed command
    #[serde(default)]
    pub cabin_mask: Option<u32>,

    pub vehicleMask: u16,
    pub playerMask: u16,

    #[serde(default)]
    pub debug_mask: Option<u32>,
    #[serde(default)]
    pub combat: Option<CombatPose>,
}

// ============================================================================
// Shared Game State
// ============================================================================
/// One passenger reserves the same row when moving between its seat and the aisle.
pub(crate) struct BusRide {
    pub driver: String,
    pub slot: u8,
    pub standing: bool,
}

pub struct SharedGameState {
    pub(crate) hide_warmup_enemies: bool,
    pub match_state: Option<crate::ctf::CtfView>,
    pub room_id: usize,
    /// Authoritative simulation tick counter
    pub tick: u64,
    pub server_timing: ServerTiming,
    pub hub_frame: Option<Arc<str>>,
    pub hub_characters_frame: Option<Arc<str>>,

    /// All connected entities keyed by player_id
    pub entities: HashMap<String, EntityState>,
    /// Tandem helm player ID to the real passenger currently in its bow seat.
    pub(crate) kayak_bows: HashMap<String, String>,
    /// Keyed by passenger. Neither vehicle's identity or body changes.
    pub(crate) bus_rides: HashMap<String, BusRide>,

    /// Spawn manager (rooms / teams / positions)
    pub spawns: SpawnManager,

    /// Reliable, infrequent setup/config/pong messages. Never queue physics here.
    pub clients: HashMap<String, crate::outbox::Sender>,
    /// Replaceable physics/debug pair. Slow clients consume the newest tick.
    frame_clients: HashMap<String, crate::snapshot_wire::SnapshotSender>,
    frame_revision: u64,
    last_ended_publication: Option<(u64,u64,u64)>,
    compact_cache: crate::snapshot_delta::SnapshotCache,
    /// One newest held-control packet per connection, not a FIFO of old intent.
    input_clients: HashMap<String, watch::Receiver<Option<InputPacket>>>,
}

impl SharedGameState {

    // ------------------------------------------------------------------------
    // Lifecycle
    // ------------------------------------------------------------------------
    pub fn new() -> Self {
        Self {
            match_state: None,
            hide_warmup_enemies: std::env::var("AVENLAB_HIDE_WARMUP_ENEMIES").is_ok_and(|v| v == "1" || v.eq_ignore_ascii_case("true")),
            room_id: 0,
            tick: 0,
            server_timing: ServerTiming::default(),
            hub_frame: None,
            hub_characters_frame: None,
            entities: HashMap::new(),
            kayak_bows: HashMap::new(),
            bus_rides: HashMap::new(),
            spawns: SpawnManager::new(10),
            clients: HashMap::new(),
            frame_clients: HashMap::new(),
            frame_revision: 0,
            last_ended_publication: None,
            compact_cache: Default::default(),
            input_clients: HashMap::new(),
        }
    }

    // ------------------------------------------------------------------------
    // Client Registration
    // Register a new client sender so we can push snapshots to it.
    // ------------------------------------------------------------------------
    pub fn register_client(
        &mut self,
        player_id: String,
        tx: crate::outbox::Sender,
        frame_tx: impl Into<crate::snapshot_wire::SnapshotSender>,
        input_rx: watch::Receiver<Option<InputPacket>>,
    ) {
        self.frame_revision=self.frame_revision.wrapping_add(1);
        self.input_clients.insert(player_id.clone(), input_rx);
        self.frame_clients.insert(player_id.clone(), frame_tx.into());
        self.clients.insert(player_id, tx);
    }

    pub fn unregister_client(&mut self, player_id: &str) {
        self.frame_revision=self.frame_revision.wrapping_add(1);
        self.clients.remove(player_id);
        self.frame_clients.remove(player_id);
        self.input_clients.remove(player_id);
    }

    /// Sample each mailbox before applying controls. Drop the watch borrow
    /// after cloning so receiving input never waits on a physics step or send.
    pub fn collect_input_packets(&mut self) {
        for (id, receiver) in &mut self.input_clients {
            let Some(entity) = self.entities.get_mut(id) else { continue; };
            if receiver.has_changed().unwrap_or(false) {
                if let Some(packet) = receiver.borrow_and_update().clone() {
                    entity.last_packet = Some(packet);
                    entity.last_input_tick = self.tick;
                    continue;
                }
                // A craft transfer can explicitly empty the drone's mailbox.
            } else if entity.last_packet.is_none() || self.tick.saturating_sub(entity.last_input_tick) < 30 {
                continue;
            }
            if entity.vehicle_id.as_deref().is_some_and(|id| crate::vehicle_setup::is_staging_drone(id) || crate::physics::construction::is_construction_vehicle(id)) {
                entity.last_packet = None;
            }
        }
    }

    fn bus_manifest(&self, driver: &str) -> Vec<(&str, u8, bool)> {
        let mut riders: Vec<_> = self.bus_rides.iter()
            .filter(|(_, ride)| ride.driver == driver)
            .map(|(guest, ride)| (guest.as_str(), ride.slot, ride.standing))
            .collect();
        riders.sort_unstable_by_key(|r| r.1);
        riders
    }

    /// Consume cached warm-up packets without applying them at match start.
    pub fn clear_round_inputs(&mut self) {
        for entity in self.entities.values_mut(){entity.last_packet=None;}
        for receiver in self.input_clients.values_mut(){let _=receiver.borrow_and_update();}
    }

    // ------------------------------------------------------------------------
    // Entity Management
    // Create an entity entry. net.rs calls this right after it decides
    // which EntityType this connection will be (Vehicle / Drone / etc).
    // ------------------------------------------------------------------------
    pub fn add_entity(&mut self, id: &str, kind: EntityType) {
        let ent = EntityState {
            id: id.to_string(),
            kind,
            vehicle_id: None,
            appearance: Default::default(),
            driver: None,
            character: None,
            room_id: 0, // overwritten later
            team: Team::Red, // overwritten later
            body_handle: RigidBodyHandle::invalid(),
            last_packet: None,
            last_input_tick: self.tick,
            awaiting_control_release: false,
            work: None,
            emergency: None,
        };
        self.entities.insert(id.to_string(), ent);
    }

    /// Apply spawn info from the SpawnManager (room, team, position).
    /// We only store room/team here. The map team_spawns and vehicle geometry
    /// own the physics position; the legacy SpawnManager position is unused.
    pub fn apply_spawn_info(&mut self, spawn: &PlayerSpawnInfo) {
        if let Some(ent) = self.entities.get_mut(&spawn.player_id) {
            ent.room_id = spawn.room_id;
            ent.team = spawn.team;
        } else {
            println!(
                "⚠ apply_spawn_info called for unknown player_id={}",
                spawn.player_id
            );
        }
    }

    /// Attach Rapier body handle once physics has created the rigid body.
    pub fn attach_body(&mut self, id: &str, handle: RigidBodyHandle) {
        if let Some(ent) = self.entities.get_mut(id) {
            ent.body_handle = handle;
            println!(
                "✅ Attached body {:?} to entity {} (team: {:?}, room: {})",
                handle, ent.id, ent.team, ent.room_id
            );
        } else {
            println!("⚠ attach_body called for unknown entity id={}", id);
        }
    }

    /// Store the authoritative vehicle model selected during spawning.
    pub fn set_vehicle_id(&mut self, id: &str, vehicle_id: &str) {
        if let Some(ent) = self.entities.get_mut(id) {
            let model = vehicle_id.trim().to_ascii_lowercase();
            ent.work = crate::world_sessions::work_equipment::Equipment::for_model(&model);
            ent.emergency = crate::emergency_vehicle::has_signals(&model).then_some(
                crate::emergency_vehicle::Signal { mode: Default::default(), changed_at_tick: self.tick });
            ent.vehicle_id = Some(model);
        } else {
            println!("⚠ set_vehicle_id called for unknown entity id={}", id);
        }
    }

    pub fn remove_entity(&mut self, id: &str) { self.entities.remove(id); self.frame_revision=self.frame_revision.wrapping_add(1);}

    // ------------------------------------------------------------------------
    // Network Send Helpers
    // ------------------------------------------------------------------------

    fn broadcast_json(&self, payload: serde_json::Value) {
        if self.clients.is_empty() { return; }

        let msg = payload.to_string();
        for (_id, tx) in self.clients.iter() {
            let _ = tx.send(msg.clone());
        }
    }

    // ------------------------------------------------------------------------
    // One-Time Vehicle Config Sync
    // Send vehicle configuration once when a vehicle is spawned / selected.
    // Frontend can cache this for UI, telemetry scaling, ML labels, etc.
    // ------------------------------------------------------------------------
    pub fn broadcast_vehicle_config(
        &self,
        player_id: &str,
        vehicle: &Vehicle,
    ) {
        let payload = json!({
            "type": "vehicle_config",
            "data": VehicleConfigPayload::new(player_id, vehicle.config)
        });

        self.broadcast_vehicle_config_json(player_id,payload);
    }

    /// Warm-up opponents have no model/config stream until the round starts.
    pub fn broadcast_vehicle_config_json(&self,player_id:&str,payload:serde_json::Value){
        let message=payload.to_string();
        for (id,tx) in &self.clients {
            if self.can_receive_vehicle_identity(id,player_id){
                let _=tx.send(message.clone());
            }
        }
    }
    fn private_warmup(&self) -> bool {
        self.hide_warmup_enemies && self.match_state.as_ref().is_some_and(|r| r.phase == crate::ctf::CtfPhase::Waiting)
    }

    pub fn can_receive_vehicle_identity(&self,viewer:&str,source:&str)->bool{
        !self.private_warmup()||
            self.entities.get(source).zip(self.entities.get(viewer)).is_some_and(|(source,viewer)|source.team==viewer.team)
    }


    // ------------------------------------------------------------------------
    // Completed physics/debug frame publication
    // ------------------------------------------------------------------------
    pub fn publish_physics_frame(&mut self, physics: &PhysicsWorld) -> usize {
        use crate::snapshot_wire::{encode, SNAPSHOT_DIVISOR};
        if self.frame_clients.is_empty() { return 0; }
        let ended=self.match_state.as_ref().is_some_and(|round|round.phase==crate::ctf::CtfPhase::Ended);
        if ended {
            let transport_revision=self.frame_clients.values().fold(0u64, |sum,tx|
                sum.wrapping_add(tx.revision.load(std::sync::atomic::Ordering::Relaxed)));
            let key=(self.tick,self.frame_revision,transport_revision);
            if self.last_ended_publication==Some(key) {return 0;}
            // A completed round has no changing simulation. Send its final
            // state once, then again only if membership changes/reconnects.
            self.last_ended_publication=Some(key);
        } else {self.last_ended_publication=None;}
        // Read negotiation once per subscriber for this publication. A format
        // change cannot create an inconsistent frame halfway through the tick.
        let viewers: Vec<_> = self.frame_clients.iter().filter_map(|(id, tx)| {
            let compact = tx.compact();
            (!compact || self.tick % SNAPSHOT_DIVISOR == 0 ||
                ended)
                .then_some((id, tx, compact))
        }).collect();
        if viewers.is_empty() { return 0; }
        let debug_mask = |id: &String| self.entities.get(id)
            .and_then(|e| e.last_packet.as_ref()).and_then(|p| p.debug_mask).unwrap_or(0) & 255;
        let private = self.private_warmup();
        let mut cache=std::mem::take(&mut self.compact_cache);
        let mut snapshot = self.build_snapshot(physics);
        let entities = std::mem::take(&mut snapshot.entities);
        // Public rooms encode each requested format once. Private staging
        // retains its existing team boundary before either encoder runs.
        let groups = if private {
            let (red, blue): (Vec<_>, Vec<_>) = entities.into_iter()
                .partition(|entity| entity.team == Team::Red.as_str());
            vec![(Some(Team::Red), red), (Some(Team::Blue), blue)]
        } else { vec![(None, entities)] };
        let debug_due=!private && self.tick % crate::snapshot_wire::AUX_DIVISOR==0;
        let mut debug_packets=HashMap::<(u32,Option<&str>),Arc<str>>::new();
        let mut bytes=0;
        for (team, entities) in groups {
            snapshot.entities = entities;
            let visible = |id: &String| team.is_none_or(|team|
                self.entities.get(id).is_some_and(|entity|entity.team==team));
            for compact in [false, true] {
                let recipients: Vec<_> = viewers.iter().filter(|(id, _, format)|
                    *format == compact && visible(id)).collect();
                if recipients.is_empty() { continue; }
                let (wire,keyframe) = if compact {
                    for entity in &mut snapshot.entities {entity.owner_fields_separate=true;}
                    let scope=match team {None=>0,Some(Team::Red)=>1,Some(Team::Blue)=>2};
                    let (packet,keyframe)=cache.encode(scope,self.tick,encode(self.room_id,&snapshot));
                    (packet,Some(keyframe))
                } else {
                    (FrameEnvelope{kind:"snapshot",world_id:self.room_id,tick:None,data:&snapshot}.encode(),None)
                };
                bytes += wire.len();
                let wire:Arc<str>=wire.into();
                let quiet=Arc::new(PhysicsFrame{snapshot:wire,keyframe,tick:self.tick,driver:None,debug:"".into(),hub:self.hub_frame.clone(),hub_characters:self.hub_characters_frame.clone()});
                for (id,tx,_) in recipients {
                    let driver=if compact {snapshot.entities.binary_search_by(|e|e.id.cmp(id.as_str())).ok()
                        .map(|i|crate::snapshot_wire::DriverLane::sample(self.room_id,&snapshot.entities[i]))} else {None};
                    let mask=if debug_due {debug_mask(id)} else {0};
                    if mask&127==0 && driver.is_none(){tx.send_replace(Some(quiet.clone()));continue;}
                    let focus=(mask&128==0).then_some(id.as_str());
                    let debug=if mask&127!=0 {debug_packets.entry((mask,focus)).or_insert_with(|| {
                        let view=physics.debug_overlay.view(crate::vehicle_debug::DebugFlags::from_bits_truncate(mask),focus);
                        let packet=FrameEnvelope{kind:"debug",world_id:self.room_id,tick:Some(self.tick),data:&view}.encode();
                        bytes+=packet.len();Arc::from(packet)
                    }).clone()} else {quiet.debug.clone()};
                    tx.send_replace(Some(Arc::new(PhysicsFrame{snapshot:quiet.snapshot.clone(),keyframe:quiet.keyframe.clone(),tick:self.tick,driver,debug,hub:quiet.hub.clone(),hub_characters:quiet.hub_characters.clone()})));
                }
            }
        }
        drop(snapshot);
        self.compact_cache=cache;
        bytes
    }

    // ------------------------------------------------------------------------
    // Per-Tick Snapshot
    // Build a snapshot from the completed PhysicsWorld (publication is above):
    // - Reads rigid body pose from Rapier
    // - Reads telemetry from Vehicle structs
    // - Packs bitmasks (vehicle + player)
    // - Returns data without altering physics or writing to sockets
    // ------------------------------------------------------------------------


    // Serialize borrowed state before releasing the room lock. Only the encoded
    // frame enters a socket mailbox, so hit history and paint need no deep copy.
    fn build_snapshot<'a>(&'a self, physics: &'a PhysicsWorld) -> PhysicsSnapshot<'a> {
        // PhysicsWorld owns the single wheel-ID mapping and final wheel poses.
        // This function reads them; it never steers, spins or raycasts again.
        let mut entities_out = Vec::with_capacity(self.entities.len());


        for ent in self.entities.values() {

            // Connected but still on the setup screen.
            if ent.body_handle == RigidBodyHandle::invalid() {
                continue;
            }

            let Some(body) = physics.bodies.get(ent.body_handle) else {
                println!("↪ entity {} has invalid body_handle, skipping", ent.id );
                continue;
            };

            let Some(player_id) = physics.body_to_player.get(&ent.body_handle) else {
                println!("↪ player_id {} has invalid body_handle, skipping", ent.id );
                continue;
            };

            let Some(vehicle) = physics.vehicles.get(player_id) else {
                println!("↪ vehicle {} has invalid body_handle, skipping", ent.id );
                continue;
            };


            // -----------------------------
            // Pose
            // -----------------------------
            let pos = body.translation();
            let rot = body.rotation();

            // -----------------------------
            // Telemetry
            // -----------------------------
            let linvel = body.linvel();
            let speed = (linvel.x * linvel.x + linvel.z * linvel.z).sqrt();

            let rpm            = vehicle.powertrain.rpm;
            let gear           = vehicle.powertrain.gear;
            let fuel           = vehicle.powertrain.fuel_liters;
            let temp           = vehicle.powertrain.temperature_c;
            let engine_torque  = vehicle.powertrain.engine_torque_nm;

            let wheels_snapshot = Some(
                physics.wheel_snapshots_for_body(ent.body_handle, vehicle.steer_angle)
            );

            let trailer = physics.trailers.get(&ent.body_handle);
            let brakes_hot = vehicle.brake_heat.warning()
                || trailer.is_some_and(|rig| rig.brake_heat.warning());

            let pose = ent.work.as_ref().map(|tool| tool.pose());
            let (work_pose, bed_pose) = match ent.vehicle_id.as_deref() {
                Some(crate::world_sessions::work_equipment::CENTENNIAL) => (None, pose),
                _ => (pose, None),
            };
            entities_out.push(PhysicsEntitySnapshot {
                owner_fields_separate:false,
                tire_condition: if physics.tire_thermals && vehicle.config.wheeled_ground() {
                    physics.vehicle_health.get(&ent.id).and_then(|h| {
                        crate::tire_thermals::Readings::sample(
                            &h.road_wear.tires, physics.wheels.get(&ent.body_handle)?.len(),
                        )
                    })
                } else { None },
                drafting: physics.drafting.telemetry(ent.body_handle),
                sail_trim: (vehicle.config.propulsion == crate::vehicle_state::BoatPropulsion::Sail)
                    .then(|| vehicle.small_craft.sail_trim()),
                paddle_stroke: (vehicle.config.propulsion == crate::vehicle_state::BoatPropulsion::Paddle)
                    .then(|| vehicle.small_craft.stroke(vehicle.steer)),
                trailer_owner: physics.friend_cargo(ent.body_handle).and_then(|cargo| physics.body_to_player.get(&cargo)).map(String::as_str),
                parked_semi: physics.parked_semis.get(&ent.body_handle).map(|parked| {
                    let van = &physics.bodies[parked.body];
                    let p = van.translation();
                    let q = van.rotation();
                    [p.x, p.y, p.z, q.i, q.j, q.k, q.w]
                }),
                semi_load: physics.semi_loads.get(&ent.body_handle).map(|load| load.name()),
                trailer: trailer.map(|rig| rig.body)
                    .or_else(|| physics.semis.get(&ent.body_handle).copied())
                    .and_then(|body| physics.bodies.get(body)).map(|deck| {
                    let relative = rot.inverse() * deck.rotation();
                    let m = relative.to_rotation_matrix();
                    let yaw = m[(0,2)].atan2(m[(2,2)]);
                    let pitch = (-m[(1,2)]).clamp(-1., 1.).asin();
                    let roll = m[(1,0)].atan2(m[(1,1)]);
                    let mut angles = [yaw,pitch,roll].map(|v| (v.to_degrees()*100.).round()/100.);
                    if physics.semis.contains_key(&ent.body_handle) {
                        // Small solver overshoot or a combined swing must not cause
                        // the receiving client to discard an entire world frame.
                        for (v, limit) in angles.iter_mut().zip([65_f32, 18., 8.]) {
                            *v = v.clamp(-limit, limit);
                        }
                    }
                    angles
                }),
                barrage:physics.barrages.get(&ent.id),
                guard:physics.guard_view(&ent.id), support:physics.support.view(&ent.id),
                health:physics.vehicle_health.get(&ent.id).map(std::borrow::Cow::Borrowed)
                    .unwrap_or_else(|| std::borrow::Cow::Owned(crate::vehicle_health::VehicleHealth::new(vehicle.config.hull_hp))),
                combat: {let mut c=physics.combat_poses.get(&ent.id).cloned().unwrap_or_default();c.ram_remaining=vehicle.ram.remaining;c.ram_charge_remaining=vehicle.ram.charge_remaining();c.stun_remaining=vehicle.ram.stun_remaining;c.ram_cooldown=vehicle.ram.cooldown;c.ram_blocked=vehicle.ram.blocked.into();c},
                condition: vehicle.powertrain.condition,
                ultimate_fraction: physics.barrages.get(&ent.id).map_or(vehicle.powertrain.ultimate_fraction, |b| b.fraction_remaining()),
                boost_fraction: vehicle.powertrain.boost_fraction(vehicle.config.resources),
                resource_mask: vehicle.powertrain.resource_mask(vehicle.config.resources)
                    | if vehicle.config.wheeled_ground() && !vehicle.yard_custody && vehicle.carried_by.is_none()
                        && !physics.is_defeated(&ent.id) && (rot * rapier3d::prelude::Vector::y()).y > 0.7 { vehicle.powertrain.patch_mask() } else { 0 }
                    | if vehicle.windup.warning() { DRIVELINE_BIND } else { 0 }
                    | if brakes_hot { BRAKES_HOT } else { 0 }
                    | if trailer.is_some_and(|rig| rig.sway_braking()) { TRAILER_SWAY_BRAKING } else { 0 }
                    | if self.match_state.as_ref().is_some_and(|m| m.phase != crate::ctf::CtfPhase::Ended)
                        && physics.can_change_hero_at_spawn(player_id) { CAN_CHANGE_HERO } else { 0 },
                cockpit_mask: vehicle.cockpit.snapshot(),
                parking_brake: vehicle.cockpit.parking_fraction,
                cabin_mask: vehicle.cockpit.cabin_snapshot(vehicle.powertrain.running,vehicle.powertrain.engine_requested),
                cruise_target_kph: vehicle.cockpit.cruise_target_kph(),
                cluster_mask: vehicle.cockpit.cluster_mask(vehicle.handbrake.max(vehicle.cockpit.drift.pressure))
                    | if vehicle.brake.max(vehicle.cockpit.drift.pitch) > 0.05 { 1 << 12 } else { 0 }
                    | physics.vehicle_health.get(&ent.id).map_or(0, |h| {
                        h.road_wear.suspension_flags(physics.wheels.get(&ent.body_handle).map_or(0, Vec::len))
                    }),
                collider: VehicleColliderShape {
                    nominal_wheel_center_y: vehicle.config.nominal_wheel_center_y(),
                    chassis_half_extents: vehicle.config.chassis_half_extents,
                    chassis_offset: vehicle.config.chassis_com_offset,
                    wheel_radius: vehicle.config.wheel_radius,
                    wheel_count: vehicle.config.wheels,
                },

                id: &ent.id,
                kind: ent.kind.as_str(),
                vehicle_id: ent.vehicle_id.as_deref(),
                appearance: &ent.appearance,
                driver: ent.driver.as_ref(),
                paddle_crew: self.kayak_bows.get(&ent.id).and_then(|guest| {
                    let [phase, effort, steer] = vehicle.small_craft.front.as_ref()?.stroke();
                    Some((guest.as_str(), phase, effort, steer))
                }),
                bus_riders: self.bus_manifest(&ent.id),
                work_pose,
                bed_pose,
                bed_load: bed_pose.map(|_| vehicle.bed_load.reading()),
                fork_transfer: crate::world_sessions::fork_transfer::view(physics, vehicle, bed_pose.is_some()),
                emergency: ent.emergency.map(|mut signal| {
                    if physics.is_defeated(player_id) || vehicle.yard_custody || vehicle.carried_by.is_some()
                        || !self.clients.contains_key(player_id) { signal.set(crate::emergency_vehicle::Mode::Off, self.tick); }
                    signal
                }),
                room_id: ent.room_id,
                team: ent.team.as_str(),

                position: [pos.x, pos.y, pos.z],
                rotation: [rot.i, rot.j, rot.k, rot.w],

                speed,
                rpm,
                gear,
                fuel,
                temp,
                engine_torque,

                vehicle_mask: vehicle.vehicle_flags.bits(),
                player_mask: vehicle.player_flags,
                last_input_seq: ent.last_packet.as_ref().map(|packet| packet.seq),

                wheels: wheels_snapshot,
            });
        }

        // Stable entity order prevents index-based renderers from changing order
        // just because a HashMap iteration order changed after a join/disconnect.
        entities_out.sort_by(|a, b| a.id.cmp(b.id));
        PhysicsSnapshot {
            match_state: self.match_state.as_ref(),
            server_timing: &self.server_timing,
            tick: self.tick,
            simulation_time_s: self.tick as f64 / SIMULATION_HZ,
            tick_dt_s: SIMULATION_DT,
            entities: entities_out,
            asset_health: &physics.asset_health,
            storm_works: physics.works.site.as_ref(),
            construction: physics.construction_view(),
            logan_trolley: physics.logan_trolley,
            drawbridge: physics.bridge_motion.as_ref(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emergency_signals_are_authoritative_and_visible_row_scoped() {
        for model in [crate::emergency_vehicle::AMBULANCE_ID, "review-vito-ambulance", "review-shvan-92"] {
            check_ambulance_signals(model);
        }
    }

    fn check_ambulance_signals(model: &str) {
        use crate::emergency_vehicle::Mode;
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        // The tall EMS chassis needs the clear supported red spawn. Reserve
        // it first; the ordinary BRZ can use the opposing team spawn.
        // Snapshots are sorted by entity ID, independent of join order.
        for id in ["b", "a"] {
            let (tx, _rx) = crate::outbox::channel();
            let (frames, _fr) = watch::channel(None);
            let (_, input) = watch::channel(None);
            room.join(id, tx, frames, input, None, 10);
            if id == "b" {
                let config = crate::world::regional_mixed_room::palm_vehicle_config(model).unwrap();
                let body = room.physics.spawn_vehicle_with_config(id.into(), model, "red", config).unwrap();
                room.attach_spawned_vehicle(id, model, body);
            } else {
                room.spawn(id, "brz").unwrap();
            }
        }
        assert!(room.emergency_mode("a", 9, Mode::Wail).is_err());
        assert!(crate::vehicle_setup::config_for_vehicle(model).is_none());
        room.game.tick = 60;
        assert!(room.emergency_mode("b", 8, Mode::Wail).is_err());
        assert!(room.emergency_mode("missing", 9, Mode::Wail).is_err());
        room.emergency_mode("b", 9, Mode::Wail).unwrap();
        room.game.tick = 72;
        room.emergency_mode("b", 9, Mode::Wail).unwrap();
        {
            let mut snap = room.game.build_snapshot(&room.physics);
            let expected = json!({"mode":"wail","changed_at_tick":60});
            let legacy = serde_json::to_value(&snap).unwrap();
            assert!(legacy["entities"][0].get("emergency").is_none());
            assert_eq!(legacy["entities"][1]["emergency"], expected);
            let compact = |s:&PhysicsSnapshot<'_>| serde_json::from_str::<serde_json::Value>(&crate::snapshot_wire::encode(9,s)).unwrap();
            assert_eq!(compact(&snap)["data"][6]["emergency_signals"], json!([[1,expected]]));
            snap.entities.remove(0);
            assert_eq!(compact(&snap)["data"][6]["emergency_signals"], json!([[0,expected]]));
            snap.entities.clear();
            assert!(compact(&snap)["data"][6].get("emergency_signals").is_none());
        }
        room.emergency_mode("b", 9, Mode::Yelp).unwrap();
        assert_eq!(room.game.entities["b"].emergency.unwrap().changed_at_tick,72);
        room.physics.vehicles.get_mut("b").unwrap().yard_custody=true;
        assert!(room.emergency_mode("b",9,Mode::Lights).is_err());
        room.tick(0.);
        assert_eq!(room.game.entities["b"].emergency.unwrap().mode, Mode::Off);
        room.physics.vehicles.get_mut("b").unwrap().yard_custody=false;
        room.emergency_mode("b",9,Mode::Lights).unwrap();
        room.game.set_vehicle_id("b", "brz");
        assert!(room.game.entities["b"].emergency.is_none());
        assert!(room.emergency_mode("b",9,Mode::Wail).is_err());
    }

    #[test]
    fn work_pose_is_optional_and_uses_visible_rows_in_both_encodings() {
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        for id in ["a", "b"] {
            let (tx, _rx) = crate::outbox::channel();
            let (frames, _fr) = watch::channel(None);
            let (_, input) = watch::channel(None);
            room.join(id, tx, frames, input, None, 10);
            room.spawn(id, "brz").unwrap();
        }
        let compact = |s: &PhysicsSnapshot<'_>| -> serde_json::Value {
            serde_json::from_str(&crate::snapshot_wire::encode(9, s)).unwrap()
        };
        // Exercise the model capability on fixed body handles.
        room.game.set_vehicle_id("b", "stage-medium-truck");
        {
            let snap = room.game.build_snapshot(&room.physics);
            let legacy = serde_json::to_value(&snap).unwrap();
            assert!(legacy["entities"][0].get("work_pose").is_none());
            assert_eq!(legacy["entities"][1]["work_pose"], 0);
            assert_eq!(compact(&snap)["data"][6]["work_poses"], json!([[1,0]]));
        }
        let tool = room.game.entities.get_mut("b").unwrap().work.as_mut().unwrap();
        for _ in 0..480 { tool.advance(Some(1 << 6), true, true, 0.); }
        {
            let mut snap = room.game.build_snapshot(&room.physics);
            snap.entities.remove(0);
            assert_eq!(serde_json::to_value(&snap).unwrap()["entities"][0]["work_pose"], 158);
            assert_eq!(compact(&snap)["data"][6]["work_poses"], json!([[0,158]]));
            snap.entities.clear();
            assert!(compact(&snap)["data"][6].get("work_poses").is_none());
        }
        room.game.set_vehicle_id("a", crate::world_sessions::work_equipment::CENTENNIAL);
        {
            let snap = room.game.build_snapshot(&room.physics);
            let legacy = serde_json::to_value(&snap).unwrap();
            assert!(legacy["entities"][0].get("work_pose").is_none());
            assert_eq!(legacy["entities"][0]["bed_pose"], 0);
            assert_eq!(legacy["entities"][0]["bed_load"], 0);
            assert!(legacy["entities"][1].get("bed_load").is_none());
            assert!(legacy["entities"][1].get("bed_pose").is_none());
            let encoded = compact(&snap);
            assert_eq!(encoded["data"][6]["bed_poses"], json!([[0,0]]));
            assert_eq!(encoded["data"][6]["work_poses"], json!([[1,158]]));
        }
        let bed = room.game.entities.get_mut("a").unwrap().work.as_mut().unwrap();
        for _ in 0..132 { bed.advance(Some(1 << 6), true, true, 0.); }
        let load = &mut room.physics.vehicles.get_mut("a").unwrap().bed_load;
        load.advance(Some(0), true);
        for _ in 0..90 { load.advance(Some(1 << 12), true); }
        {
            let mut snap = room.game.build_snapshot(&room.physics);
            assert_eq!(compact(&snap)["data"][6]["bed_poses"], json!([[0,255]]));
            assert_eq!(compact(&snap)["data"][6]["bed_loads"], json!([[0,255]]));
            assert_eq!(serde_json::to_value(&snap).unwrap()["entities"][0]["bed_load"], 255);
            snap.entities.remove(0);
            assert!(compact(&snap)["data"][6].get("bed_loads").is_none());
            assert!(compact(&snap)["data"][6].get("bed_poses").is_none());
            assert_eq!(compact(&snap)["data"][6]["work_poses"], json!([[0,158]]));
        }
        room.game.set_vehicle_id("a", "brz");
        assert!(room.game.build_snapshot(&room.physics).entities[0].bed_pose.is_none());
        room.game.set_vehicle_id("b", "review-sprinter-2006");
        assert_eq!(room.game.build_snapshot(&room.physics).entities[1].work_pose, Some(0));
        room.game.set_vehicle_id("b", "brz");
        assert!(compact(&room.game.build_snapshot(&room.physics))["data"][6].get("work_poses").is_none());
    }

    #[test]
    fn semi_hitch_uses_visible_row_and_separate_compact_table() {
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _fr) = watch::channel(None);
        let (_, input) = watch::channel(None);
        room.join("driver", tx, frames, input, None, 10);
        room.spawn("driver", "sierra").unwrap();
        let model = "stage-heavy-truck-01";
        let config = crate::vehicle_setup::staging_fleet_config(model).unwrap();
        room.physics.configure_vehicle_for_player("driver", config).unwrap();
        room.game.set_vehicle_id("driver", model);
        let h = room.physics.vehicles["driver"].body;
        let deck = room.physics.semis[&h];
        let rotation = room.physics.bodies[h].rotation()
            * rapier3d::prelude::Rotation::from_axis_angle(&rapier3d::prelude::Vector::y_axis(), 22_f32.to_radians());
        room.physics.bodies[deck].set_rotation(rotation, true);
        let packet = |s: &PhysicsSnapshot<'_>| {
            serde_json::from_str::<serde_json::Value>(&crate::snapshot_wire::encode(9,s)).unwrap()
        };
        let mut snap = room.game.build_snapshot(&room.physics);
        assert_eq!(snap.entities[0].trailer, Some([22.,0.,0.]));
        let json = packet(&snap);
        assert_eq!(json["data"][6]["semi_hitches"], serde_json::json!([[0,[22.0,0.0,0.0]]]));
        assert!(json["data"][6].get("trailers").is_none());
        snap.entities.clear();
        assert!(packet(&snap)["data"][6].get("semi_hitches").is_none());
        drop(snap);
        // A parked box and a handling load use the same visibility boundary
        // as the tractor, and never masquerade as a Sierra transport.
        let pose = *room.physics.bodies[h].position();
        room.physics.align_semi(h, pose);
        let v = room.physics.vehicles.get_mut("driver").unwrap();
        v.cockpit.enabled = true;
        v.cockpit.parking_fraction = 1.;
        for wheel in room.physics.wheels.get_mut(&h).unwrap() { wheel.grounded = true; }
        room.physics.semi_command("driver", "front").unwrap();
        room.physics.semi_command("driver", "detach").unwrap();
        let mut snap = room.game.build_snapshot(&room.physics);
        let parked = snap.entities[0].parked_semi.unwrap();
        assert_eq!(snap.entities[0].semi_load, Some("front"));
        assert!(snap.entities[0].trailer.is_none());
        let json = packet(&snap);
        let meta = &json["data"][6];
        assert_eq!(meta["semi_states"][0][0], 0);
        assert_eq!(meta["semi_states"][0][1].as_array().unwrap().len(), parked.len());
        assert_eq!(meta["semi_states"][0][2], "front");
        assert!(meta.get("semi_hitches").is_none() && meta.get("trailers").is_none());
        snap.entities.clear();
        assert!(packet(&snap)["data"][6].get("semi_states").is_none());
    }

    #[test]
    fn flatbed_pose_is_private_to_visible_rows_and_follows_the_same_body() {
        use rapier3d::prelude::*;
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _fr) = watch::channel(None);
        let (_, input) = watch::channel(None);
        room.join("driver", tx, frames, input, None, 10);
        room.spawn("driver", "sierra").unwrap();
        let h = room.physics.vehicles["driver"].body;
        room.physics.attach_trailer(h).unwrap();
        let deck = room.physics.trailers[&h].body;
        let rotation = room.physics.bodies[h].rotation()
            * Rotation::from_axis_angle(&Vector::y_axis(), 22_f32.to_radians())
            * Rotation::from_axis_angle(&Vector::x_axis(), -5_f32.to_radians())
            * Rotation::from_axis_angle(&Vector::z_axis(), 4_f32.to_radians());
        room.physics.bodies[deck].set_rotation(rotation, true);
        let packet = |s: &PhysicsSnapshot<'_>| {
            serde_json::from_str::<serde_json::Value>(&crate::snapshot_wire::encode(9,s)).unwrap()
        };
        let mut snap = room.game.build_snapshot(&room.physics);
        assert_eq!(snap.entities[0].trailer, Some([22.,-5.,4.]));
        assert_eq!(packet(&snap)["data"][6]["trailers"], serde_json::json!([[0,[22.0,-5.0,4.0]]]));
        snap.entities.clear();
        assert!(packet(&snap)["data"][6].get("trailers").is_none());
        drop(snap);
        room.physics.despawn_vehicle_for_player("driver");
        assert!(!room.physics.bodies.contains(deck));
        assert!(room.physics.trailers.is_empty());
    }

    #[test]
    fn tire_condition_uses_the_private_driver_lane_without_changing_the_wheel_tuple() {
        use crate::snapshot_wire::DriverLane;
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _fr) = watch::channel(None);
        let (_, input) = watch::channel(None);
        room.join("driver", tx, frames, input, None, 10);
        room.spawn("driver", "brz").unwrap();
        let before = DriverLane::sample(9, &room.game.build_snapshot(&room.physics).entities[0]);
        assert!(!before.encode().contains("tire_condition"));
        room.physics.set_tire_thermals(true);
        let health = room.physics.vehicle_health.get_mut("driver").unwrap();
        health.road_wear.tires[2].set_for_test(108., 0.83);
        let snapshot = room.game.build_snapshot(&room.physics);
        let lane = DriverLane::sample(9, &snapshot.entities[0]);
        assert!(lane.edge(before));
        let packet: serde_json::Value = serde_json::from_str(&lane.encode()).unwrap();
        assert_eq!(packet["data"].as_array().unwrap().len(), 8);
        let expected = json!([[25,100],[25,100],[108,17],[25,100]]);
        assert_eq!(packet["tire_condition"], expected);
        assert_eq!(serde_json::to_value(&snapshot).unwrap()["entities"][0]["tire_condition"], expected);
        assert!(!crate::snapshot_wire::encode(9, &snapshot).contains("tire_condition"));
        drop(snapshot);
        room.physics.vehicle_health.get_mut("driver").unwrap().restore_road_parts();
        let restored = DriverLane::sample(9, &room.game.build_snapshot(&room.physics).entities[0]);
        assert!(!restored.edge(lane));
        assert_ne!(restored, lane);
        assert!(before.edge(restored));
    }

    #[test]
    fn road_part_mask_is_sparse_and_tracks_only_visible_entities() {
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        for (id, model) in [("a", "brz"), ("b", "camaro")] {
            let (tx, _rx) = crate::outbox::channel();
            let (frames, _fr) = watch::channel(None);
            let (_, input) = watch::channel(None);
            room.join(id, tx, frames, input, None, 10);
            room.spawn(id, model).unwrap();
        }
        let bits: u16 = 0b11_01_10_11_10_01_00;
        let damaged = room.physics.vehicle_health.get_mut("b").unwrap();
        damaged.road_parts = bits;
        damaged.road_wear.hood = crate::road_damage::Hood::Tossed;
        let mut snapshot = room.game.build_snapshot(&room.physics);
        let compact = |s: &PhysicsSnapshot<'_>| -> serde_json::Value {
            serde_json::from_str(&crate::snapshot_wire::encode(9, s)).unwrap()
        };
        let legacy = serde_json::to_value(&snapshot).unwrap();
        assert!(legacy["entities"][0]["health"].get("road_parts").is_none());
        assert_eq!(legacy["entities"][1]["health"]["road_parts"], bits);
        assert!(legacy["entities"][0]["health"].get("hood").is_none());
        assert_eq!(legacy["entities"][1]["health"]["hood"], 82);
        assert_eq!(compact(&snapshot)["data"][6]["hood"], json!([[1, 82]]));
        assert_eq!(compact(&snapshot)["data"][6]["road_parts"], json!([[1, bits]]));
        snapshot.entities.remove(0);
        assert_eq!(compact(&snapshot)["data"][6]["hood"], json!([[0, 82]]));
        assert_eq!(compact(&snapshot)["data"][6]["road_parts"], json!([[0, bits]]));
        snapshot.entities[0].health.to_mut().respawn();
        assert!(compact(&snapshot)["data"][6].get("hood").is_none());
        assert!(compact(&snapshot)["data"][6].get("road_parts").is_none());
        assert!(serde_json::to_value(&snapshot).unwrap()["entities"][0]["health"].get("road_parts").is_none());
    }

    #[test]
    fn drafting_metadata_follows_visible_rows_and_clears_on_exit() {
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        for id in ["a", "b"] {
            let (tx, _rx) = crate::outbox::channel();
            let (frames, _fr) = watch::channel(None);
            let (_, input) = watch::channel(None);
            room.join(id, tx, frames, input, None, 10);
            room.spawn(id, "brz").unwrap();
        }
        let mut snapshot = room.game.build_snapshot(&room.physics);
        let compact = |s: &PhysicsSnapshot<'_>| -> serde_json::Value {
            serde_json::from_str(&crate::snapshot_wire::encode(9, s)).unwrap()
        };
        assert_eq!(snapshot.entities.len(), 2);
        assert!(compact(&snapshot)["data"][6].get("drafting").is_none());
        let telemetry = crate::drafting::Telemetry {
            strength: 0.75, progress: 0.5, ready: false, points: 100,
            skills: crate::drafting::Skills { slipstream: 25, drift: 50, tenths: 12, pending: 50 },
        };
        snapshot.entities[1].drafting = Some(telemetry);
        let legacy = serde_json::to_value(&snapshot).unwrap();
        assert!(legacy["entities"][0].get("drafting").is_none());
        assert_eq!(legacy["entities"][1]["drafting"], json!(telemetry));
        assert_eq!(compact(&snapshot)["data"][6]["drafting"], json!([[1, telemetry]]));
        snapshot.entities.remove(0);
        assert_eq!(compact(&snapshot)["data"][6]["drafting"], json!([[0, telemetry]]));
        snapshot.entities.clear();
        assert!(compact(&snapshot)["data"][6].get("drafting").is_none());
    }

    #[test]
    fn sway_braking_reports_added_wheel_braking_in_both_snapshot_formats() {
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _fr) = watch::channel(None);
        let (_, input) = watch::channel(None);
        room.join("driver", tx, frames, input, None, 10);
        room.spawn("driver", "sierra").unwrap();
        let truck = room.physics.vehicles["driver"].body;
        let check = |physics: &PhysicsWorld, active: bool| {
            let snapshot = room.game.build_snapshot(physics);
            let legacy = serde_json::to_value(&snapshot).unwrap();
            let compact: serde_json::Value =
                serde_json::from_str(&crate::snapshot_wire::encode(9, &snapshot)).unwrap();
            let mask = legacy["entities"][0]["resource_mask"].as_u64().unwrap();
            assert_eq!(mask & u64::from(TRAILER_SWAY_BRAKING) != 0, active);
            assert_eq!(compact["data"][3][0][16], mask);
        };
        check(&room.physics, false);
        room.physics.attach_trailer(truck).unwrap();
        let deck = room.physics.trailers[&truck].body;
        for _ in 0..60 {
            room.physics.step(SIMULATION_DT);
        }
        check(&room.physics, false);

        // The flatbed moves forward while its tail slides left and yaws right.
        let rotation = *room.physics.bodies[deck].rotation();
        room.physics.bodies[deck].set_linvel(rotation * vector![-3., 0., 16.], true);
        room.physics.bodies[deck].set_angvel(rotation * Vector::y(), true);
        room.physics.vehicles.get_mut("driver").unwrap().brake = 0.;
        room.physics.apply_trailer_forces(SIMULATION_DT / 2.);
        check(&room.physics, true);

        // Full driver braking already uses the actuator on every wheel.
        room.physics.vehicles.get_mut("driver").unwrap().brake = 1.;
        room.physics.apply_trailer_forces(SIMULATION_DT / 2.);
        check(&room.physics, false);
        room.physics.detach_trailer(truck);
        check(&room.physics, false);
    }

    #[test]
    fn hot_brake_warning_follows_the_truck_and_its_current_trailer_in_both_formats() {
        use crate::brake_heat::BrakeSet;
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _fr) = watch::channel(None);
        let (_, input) = watch::channel(None);
        room.join("driver", tx, frames, input, None, 10);
        room.spawn("driver", "sierra").unwrap();
        let h = room.physics.vehicles["driver"].body;
        let check = |world: &PhysicsWorld, hot: bool| {
            let snap = room.game.build_snapshot(world);
            let legacy = serde_json::to_value(&snap).unwrap();
            let compact = serde_json::from_str::<serde_json::Value>(
                &crate::snapshot_wire::encode(9, &snap)
            ).unwrap();
            let mask = legacy["entities"][0]["resource_mask"].as_u64().unwrap();
            assert_eq!(mask & u64::from(BRAKES_HOT) != 0, hot);
            assert_eq!(compact["data"][3][0][16], mask);
        };

        check(&room.physics, false);
        room.physics.attach_trailer(h).unwrap();
        let trailer = room.physics.trailers.get_mut(&h).unwrap();
        for _ in 0..200 {
            trailer.brake_heat.advance(BrakeSet::Flatbed, 100_000., 15., SIMULATION_DT);
        }
        check(&room.physics, true);
        room.physics.detach_trailer(h);
        check(&room.physics, false);

        let truck = room.physics.vehicles.get_mut("driver").unwrap();
        for _ in 0..200 {
            truck.brake_heat.advance(BrakeSet::Pickup, 100_000., 15., SIMULATION_DT);
        }
        check(&room.physics, true);
        let truck = room.physics.vehicles.get_mut("driver").unwrap();
        for _ in 0..21_600 {
            truck.brake_heat.advance(BrakeSet::Pickup, 0., 20., SIMULATION_DT);
        }
        check(&room.physics, false);
    }

    #[test]
    fn compact_snapshot_fixture_covers_full_state_without_quantization() {
        let mut room=crate::world_sessions::WorldRuntime::new(9,"streaming_endless_city").unwrap();
        let mut receivers=Vec::new();
        for (id,model) in [("alpha","tank"),("beta","brz"),("gamma","landcruiser")] {
            let (tx,rx)=crate::outbox::channel();let (frames,fr)=watch::channel(None);let (_,input)=watch::channel(None);
            room.join(id,tx,frames,input,None,10);room.spawn(id,model).unwrap();receivers.push((rx,fr));
        }
        room.game.tick=123456;
        room.game.entities.get_mut("alpha").unwrap().driver=Some(Default::default());
        room.physics.combat_poses.insert("alpha".into(), CombatPose{
            assisted_target:Some("beta".into()),impact:Some([1.2345678,-2.5,3.0]),
            shot_origin:Some([4.5,6.0,7.0]),impact_normal:Some([0.0,1.0,0.0]),
            cannon_shot:u32::MAX,shot:123,enabled:true,fire:true,weapon:"cannon".into(),
            yaw:0.7123457,pitch:-0.45,..Default::default()
        });
        let h=room.physics.vehicle_health.get_mut("beta").unwrap();
        h.hp=123.45678;h.last_attacker=Some("alpha".into());h.last_damage_kind="cannon".into();
        h.stats.damage_dealt=432.1;h.stats.healing_done=23.4;h.stats.resurrections=2;
        room.physics.guard_boosts.entry("alpha".into()).or_default().kind="tank_barrier";
        room.physics.asset_health.insert("wall-1".into(),42.5);
        let snapshot=room.game.build_snapshot(&room.physics);
        let legacy=FrameEnvelope{kind:"snapshot",world_id:9,tick:None,data:&snapshot}.encode();
        let compact=crate::snapshot_wire::encode(9,&snapshot);
        assert!(compact.len()*100<legacy.len()*65,"compact={} legacy={}",compact.len(),legacy.len());
        let mut cache=crate::snapshot_delta::SnapshotCache::default();
        let (keyframe,_)=cache.encode(0,room.game.tick,compact.clone());
        drop(snapshot);
        let encode=|room:&crate::world_sessions::WorldRuntime| {
            let snapshot=room.game.build_snapshot(&room.physics);
            (FrameEnvelope{kind:"snapshot",world_id:9,tick:None,data:&snapshot}.encode(),crate::snapshot_wire::encode(9,&snapshot))
        };
        room.game.tick+=2;
        room.physics.vehicle_health.get_mut("beta").unwrap().hp=400.25;
        room.physics.combat_poses.get_mut("alpha").unwrap().enabled=false;
        room.physics.vehicles.get_mut("alpha").unwrap().powertrain.ultimate_fraction=0.5;
        let (updated,wire)=encode(&room);let (delta,_)=cache.encode(0,room.game.tick,wire);
        room.game.tick+=2;
        room.physics.vehicle_health.get_mut("beta").unwrap().hp=123.45678;
        room.physics.combat_poses.get_mut("alpha").unwrap().enabled=true;
        room.physics.vehicles.get_mut("alpha").unwrap().powertrain.ultimate_fraction=0.0;
        let (returned,wire)=encode(&room);let (return_delta,_)=cache.encode(0,room.game.tick,wire);
        let parse=|s:&str|serde_json::from_str::<serde_json::Value>(s).unwrap();
        let stable=|s:&str|{let mut v=parse(s);v["base_id"]=json!(101);v};
        let fixture=json!({"legacy":parse(&legacy),"compact":parse(&compact),"keyframe":stable(&keyframe),
            "delta":stable(&delta),"updated":parse(&updated),"return_delta":stable(&return_delta),"returned":parse(&returned)});
        if let Ok(path)=std::env::var("AVENLAB_SNAPSHOT_FIXTURE") {
            std::fs::write(path,serde_json::to_string_pretty(&fixture).unwrap()).unwrap();
        } else {
            let expected:serde_json::Value=serde_json::from_str(include_str!("../../frontend/tests/fixtures/compact-snapshot-v3.json")).unwrap();
            assert_eq!(fixture,expected,"Regenerate the cross-language wire fixture after a deliberate schema/config change");
        }
    }

    #[test]
    fn windup_warning_crosses_both_snapshot_formats_and_clears_with_auto() {
        use crate::physics::{SIMULATION_DT, vehicle_collision_groups};
        use crate::trail_drive::{Lock, Range, TrailDrive};
        use rapier3d::prelude::*;
        let mut room = crate::world_sessions::WorldRuntime::new(9, "road_precision").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _fr) = watch::channel(None);
        let (_, input) = watch::channel(None);
        room.join("driver", tx, frames, input, None, 10);
        room.spawn("driver", "sierra").unwrap();
        let w = &mut room.physics;
        let h = w.vehicles["driver"].body;
        let y = w.vehicles["driver"].config.nominal_chassis_y(25.);
        w.colliders.insert(
            ColliderBuilder::cuboid(35., 0.5, 35.)
                .translation(vector![0., 24.5, 0.])
                .collision_groups(vehicle_collision_groups(false))
                .build(),
        );
        let check = |w: &PhysicsWorld, expected: bool| {
            let snap = room.game.build_snapshot(w);
            let wire: serde_json::Value =
                serde_json::from_str(&crate::snapshot_wire::encode(9, &snap)).unwrap();
            let mask = snap.entities[0].resource_mask;
            assert_eq!(mask & DRIVELINE_BIND != 0, expected);
            assert_eq!(wire["data"][3][0][16], mask);
        };
        for lock in [Lock::Off, Lock::Rear, Lock::Both] {
            w.relocate_vehicle("driver", Isometry::translation(0., y, 0.));
            w.trail_drive(
                "driver",
                Some(TrailDrive {
                    range: Range::High,
                    lock,
                }),
            )
            .unwrap();
            check(w, false);
            {
                let v = w.vehicles.get_mut("driver").unwrap();
                v.brake = 1.;
                v.powertrain.engine_requested = true;
                v.steer = 0.;
            }
            for _ in 0..75 {
                w.step(SIMULATION_DT);
            }
            w.vehicles.get_mut("driver").unwrap().brake = 0.;
            w.bodies[h].set_linvel(Vector::z() * 3.5, true);
            let mut peak = 0_f32;
            for tick in 0..125 {
                let speed = w.bodies[h].linvel().norm();
                let v = w.vehicles.get_mut("driver").unwrap();
                v.steer = 1.;
                v.throttle = ((3.5 - speed) * 1.5).clamp(0., 0.55);
                w.step(SIMULATION_DT);
                peak = peak.max(w.vehicles["driver"].windup.level());
                if tick >= 90 {
                    assert!(
                        w.vehicles["driver"].windup.warning(),
                        "warning dropped at tick {tick} with {lock:?} lock"
                    );
                }
            }
            let vehicle = &w.vehicles["driver"];
            println!(
                "LOCK {lock:?} peak={peak:.3} final={:.3} speed={:.2} brake={} actual={}",
                vehicle.windup.level(),
                w.bodies[h].linvel().norm(),
                vehicle.brake,
                vehicle.windup.warning()
            );
            check(w, true);
            // Release the pedal and stop to permit a shift out of any locker mode.
            w.vehicles.get_mut("driver").unwrap().throttle = 0.;
            w.bodies[h].set_linvel(Vector::zeros(), true);
            w.trail_drive("driver", Some(TrailDrive::default()))
                .unwrap();
            check(w, false);
        }
    }

    #[test]
    fn compact_clients_skip_only_intermediate_publication_and_can_fall_back() {
        use std::sync::atomic::Ordering;
        let mut game=SharedGameState::new();let physics=PhysicsWorld::new();
        let (tx,_)=crate::outbox::channel();let (frames,mut rx)=watch::channel(None);
        let sender=crate::snapshot_wire::SnapshotSender::from(frames);let format=sender.format.clone();
        let (_,input)=watch::channel(None);game.register_client("new".into(),tx,sender,input);
        format.store(crate::snapshot_wire::VERSION,Ordering::Relaxed);game.tick=1;
        assert_eq!(game.publish_physics_frame(&physics),0);assert!(!rx.has_changed().unwrap());
        game.tick=2;assert!(game.publish_physics_frame(&physics)>0);
        let compact=rx.borrow_and_update().clone().unwrap();
        assert_eq!(serde_json::from_str::<serde_json::Value>(&compact.snapshot).unwrap()["type"],"snapshot_compact");
        format.store(0,Ordering::Relaxed);game.tick=3;
        assert!(game.publish_physics_frame(&physics)>0);
        assert_eq!(serde_json::from_str::<serde_json::Value>(&rx.borrow_and_update().clone().unwrap().snapshot).unwrap()["type"],"snapshot");
    }

    #[test]
    fn completed_round_publishes_on_an_odd_tick_once_and_again_for_reconnect() {
        let mut game=SharedGameState::new();let physics=PhysicsWorld::new();
        let mut round=crate::ctf::CtfRound::new("quickplay",false,[[0.0;3],[100.0,0.0,0.0]]).unwrap();
        round.phase=crate::ctf::CtfPhase::Ended;game.match_state=Some(round.view());game.tick=3;
        let (tx,_)=crate::outbox::channel();let (frame,mut frames)=watch::channel(None);let (_,input)=watch::channel(None);
        let sender=crate::snapshot_wire::SnapshotSender::from(frame);
        sender.format.store(crate::snapshot_wire::VERSION,std::sync::atomic::Ordering::Relaxed);
        let revision=sender.revision.clone();
        game.register_client("first".into(),tx,sender,input);
        assert!(game.publish_physics_frame(&physics)>0);
        let wire:serde_json::Value=serde_json::from_str(&frames.borrow_and_update().clone().unwrap().snapshot).unwrap();
        assert_eq!(wire["data"][4]["phase"],"ended");
        assert_eq!(game.publish_physics_frame(&physics),0);
        revision.fetch_add(1,std::sync::atomic::Ordering::Relaxed);
        assert!(game.publish_physics_frame(&physics)>0,"even a frozen final round must honor decoder resync");
        assert_eq!(game.publish_physics_frame(&physics),0);
        let (tx,_)=crate::outbox::channel();let (frame,mut frames)=watch::channel(None);let (_,input)=watch::channel(None);
        game.register_client("late".into(),tx,frame,input);
        assert!(game.publish_physics_frame(&physics)>0);
        assert!(frames.borrow_and_update().is_some());
        assert_eq!(game.publish_physics_frame(&physics),0);
    }

    #[test]
    #[ignore = "repeatable encoder benchmark"]
    fn benchmark_snapshot_encoder() {
        use std::{hint::black_box,time::Instant};
        for players in [6,10] {
            let mut room=crate::world_sessions::WorldRuntime::new(1,"streaming_endless_city").unwrap();
            for i in 0..players {
                let id=format!("encoder-{i}");
                let (tx,_)=crate::outbox::channel();let (frames,_)=watch::channel(None);let (_,input)=watch::channel(None);
                room.join(&id,tx,frames,input,None,10);room.spawn(&id,"brz").unwrap();
            }
            for _ in 0..60 {room.tick(0.0);}
            // A busy fight carries server-only hit history that never crosses the wire.
            for health in room.physics.vehicle_health.values_mut() {
                for _ in 0..32 { health.note_damage_dealt(1.0); }
            }
            for _ in 0..3 {
                let start=Instant::now();
                for _ in 0..10_000 { black_box(room.game.build_snapshot(black_box(&room.physics))); }
                println!("snapshot-build players={players} us={:.2}",start.elapsed().as_secs_f64()*1e6/10_000.0);
            }
            let snap=room.game.build_snapshot(&room.physics);
            let count=300;
            for typed in [false,true,false,true] {
                let start=Instant::now();
                let mut bytes=0;
                for _ in 0..count {
                    let data=black_box(&snap);
                    let packet=if typed {FrameEnvelope{kind:"snapshot",world_id:1,tick:None,data}.encode()}
                        else {json!({"type":"snapshot","world_id":1,"data":data}).to_string()};
                    bytes=black_box(packet.len());
                }
                println!("wire-bench players={players} typed={typed} bytes={bytes} us={:.2}",start.elapsed().as_secs_f64()*1e6/count as f64);
            }
        }
    }

    #[test]
    fn setup_calibration_advertises_only_supported_resource_readings() {
        use crate::vehicle_setup::{BRZ, TANK};
        let config = serde_json::to_value(VehicleConfigPayload::new("driver", BRZ)).unwrap();
        assert_eq!(config["config"]["hud"]["telemetry_mask"], 127);
        assert_eq!(config["config"]["hud"]["cockpit_version"], 8);
        assert_eq!(config["config"]["hud"]["fuel_capacity_liters"], 50.0);
        assert_eq!(config["config"]["max_speed"], BRZ.max_speed);
        assert!(config["config"].get("resources").is_none(), "server tuning is not a repeated HUD payload");
        let tank = serde_json::to_value(VehicleConfigPayload::new("driver", TANK)).unwrap();
        assert_eq!(tank["config"]["hud"]["telemetry_mask"], 127);
        let suspension = u64::from(crate::road_damage::suspension::FRONT | crate::road_damage::suspension::REAR);
        assert_eq!(config["config"]["hud"]["cluster_fields"].as_u64().unwrap() & suspension, suspension);
        assert_eq!(tank["config"]["hud"]["cluster_fields"].as_u64().unwrap() & suspension, 0);
    }

    #[test]
    fn a_stalled_client_gets_the_latest_complete_frame_and_keeps_setup_messages() {
        let mut game = SharedGameState::new();
        let physics = PhysicsWorld::new();
        let (reliable_tx, mut reliable_rx) = crate::outbox::channel();
        let (frame_tx, mut frame_rx) = watch::channel(None);
        let (_input_tx, input_rx) = watch::channel(None);
        reliable_tx.send("welcome".into()).unwrap();
        game.register_client("slow".into(), reliable_tx, frame_tx, input_rx);

        // Do not consume any physics until the producer has advanced 120 ticks.
        for tick in 1..=120 {
            game.tick = tick;
            game.publish_physics_frame(&physics);
        }
        let frame = frame_rx.borrow_and_update().clone().unwrap();
        let snapshot: serde_json::Value = serde_json::from_str(&frame.snapshot).unwrap();
        assert_eq!(snapshot["data"]["tick"], 120);
        assert!(frame.debug.is_empty());
        assert_eq!(snapshot["data"]["simulation_time_s"], 2.0);
        assert_eq!(reliable_rx.try_recv().unwrap(), "welcome");
        assert!(reliable_rx.try_recv().is_err());
        game.unregister_client("slow");
        assert!(game.frame_clients.is_empty());
        assert!(game.input_clients.is_empty());
    }

    #[test]
    fn diagnostics_are_opt_in_per_client_and_keep_the_completed_tick() {
        let mut game = SharedGameState::new();
        let physics = PhysicsWorld::new();
        let mut receivers = Vec::new();
        for (id, mask) in [("quiet", 0), ("debug", 1)] {
            let (reliable_tx, _reliable_rx) = crate::outbox::channel();
            let (frame_tx, frame_rx) = watch::channel(None);
            let (input_tx, input_rx) = watch::channel(None);
            game.register_client(id.into(), reliable_tx, frame_tx, input_rx);
            game.add_entity(id, EntityType::Vehicle);
            input_tx.send_replace(Some(InputPacket { combat: None,
                r#type: "input".into(), seq: 1, dt: 1.0 / 60.0,
                throttle: 0.0, steer: 0.0, brake: 0.0, handbrake: 0.0, cockpit_mask: None,  parking_brake:None, cabin_mask: None,
                vehicleMask: 0, playerMask: 0, debug_mask: Some(mask),
            }));
            game.collect_input_packets();
            receivers.push(frame_rx);
        }
        game.tick=7;game.publish_physics_frame(&physics);
        assert!(receivers[1].borrow().as_ref().unwrap().debug.is_empty());
        game.tick = 12;
        game.publish_physics_frame(&physics);
        let quiet = receivers[0].borrow().clone().unwrap();
        let debug = receivers[1].borrow().clone().unwrap();
        assert!(quiet.debug.is_empty());
        assert_eq!(quiet.snapshot, debug.snapshot);
        let envelope: serde_json::Value = serde_json::from_str(&debug.debug).unwrap();
        assert_eq!(envelope["tick"], 12);
    }

    #[test]
    fn input_mailbox_samples_the_newest_controls_without_replaying_backlog() {
        let mut game = SharedGameState::new();
        let (reliable_tx, _reliable_rx) = crate::outbox::channel();
        let (frame_tx, _frame_rx) = watch::channel(None);
        let (input_tx, input_rx) = watch::channel(None);
        game.register_client("driver".into(), reliable_tx, frame_tx, input_rx);
        game.add_entity("driver", EntityType::Vehicle);
        for seq in 0..120 {
            input_tx.send_replace(Some(InputPacket { combat: None,
                r#type: "input".into(), seq, dt: 1.0 / 60.0,
                throttle: if seq == 119 { 0.0 } else { 1.0 },
                steer: 0.0, brake: if seq == 119 { 1.0 } else { 0.0 },
                handbrake: 0.0, cockpit_mask: None,  parking_brake:None, cabin_mask: None, vehicleMask: 97, playerMask: 0, debug_mask: Some(0),
            }));
        }
        game.collect_input_packets();
        let packet = game.entities["driver"].last_packet.as_ref().unwrap();
        assert_eq!(packet.seq, 119);
        assert_eq!(packet.throttle, 0.0);
        assert_eq!(packet.brake, 1.0);
        game.collect_input_packets();
        assert_eq!(game.entities["driver"].last_packet.as_ref().unwrap().seq, 119);
        game.unregister_client("driver");
        assert!(game.input_clients.is_empty());
    }
}

