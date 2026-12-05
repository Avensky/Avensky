//! Bounded first shared job, not a general quest scripting engine. The career
//! receipt and the public shipment live in the same SocialData transaction.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const QUEST_ID: &str = "borrowed_keys.q04";
pub const REWARD_KEY: &str = "borrowed_keys.q04.first_delivery";
pub const NPC_ANCHOR: &str = "quest-inez";
pub const SHIPMENT_ANCHOR: &str = "quest-inez-shipment";
/// Secured parts pallet on the Sierra loan. Gameplay mass, never supplied by a client.
pub const PALLET_KG: f32 = 600.;
pub const REWARD: u64 = 500;
pub const RESPAWN_SECONDS: u64 = 60;
pub const TURN_SECONDS: u64 = 15;
pub const TURN_COOLDOWN: u64 = 3;
pub const REACH: f32 = 2.5;

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Career {
    pub attempt: Option<String>,
    pub cargo: Option<Cargo>,
    /// One fixed entitlement per stable career, independent of room/revision.
    pub receipt: Option<Receipt>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Cargo {
    pub world_id: usize,
    pub revision: String,
    pub generation: u64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Receipt {
    pub key: String,
    pub attempt: String,
    pub world_id: usize,
    pub revision: String,
    pub generation: u64,
    pub amount: u64,
    pub committed_at: u64,
}

impl Career {
    pub fn stage(&self, world: usize, revision: &str) -> &'static str {
        if self.receipt.is_some() { "complete" }
        else if self.cargo.as_ref().is_some_and(|c| c.world_id == world && c.revision == revision) { "deliver" }
        else if self.attempt.is_some() { "collect" }
        else { "available" }
    }
}

#[derive(Clone)]
pub struct Turn {
    pub player: String,
    pub career: String,
    pub expires: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SharedShipment {
    pub revision: String,
    pub generation: u64,
    /// Zero means available; otherwise the next spawn is due at this UTC second.
    pub available_at: u64,
    pub sequence: u64,
    // A conversation is a connection lease, never persistent NPC ownership.
    #[serde(skip)]
    pub turn: Option<Turn>,
    #[serde(skip)]
    pub turn_cooldowns: BTreeMap<String, u64>,
}

impl Default for SharedShipment {
    fn default() -> Self {
        Self { revision: String::new(), generation: 1, available_at: 0, sequence: 0,
            turn: None, turn_cooldowns: BTreeMap::new() }
    }
}

impl SharedShipment {
    pub fn bump(&mut self) { self.sequence = self.sequence.saturating_add(1); }

    pub fn release_turn(&mut self, now: u64) -> bool {
        let Some(turn) = self.turn.take() else { return false; };
        self.turn_cooldowns.insert(turn.career, now.saturating_add(TURN_COOLDOWN));
        self.bump();
        true
    }

    /// A deadline survives an empty room and a process restart. No catch-up
    /// loop creates multiple shipments when nobody is present.
    pub fn advance(&mut self, now: u64) -> bool {
        let mut changed = false;
        if self.available_at != 0 && self.available_at <= now {
            self.available_at = 0;
            self.generation = self.generation.saturating_add(1);
            self.bump();
            changed = true;
        }
        if self.turn.as_ref().is_some_and(|turn| turn.expires <= now) {
            changed |= self.release_turn(now);
        }
        let cooldowns = self.turn_cooldowns.len();
        self.turn_cooldowns.retain(|_, until| *until > now);
        if cooldowns != self.turn_cooldowns.len() { self.bump(); changed = true; }
        changed
    }
}

#[derive(Clone)]
pub struct Definition {
    pub revision: String,
    pub npc: [f32; 3],
    pub npc_yaw: f32,
    pub shipment: [f32; 3],
}

impl Definition {
    pub fn resolve(physics: &crate::physics::PhysicsWorld) -> Option<Self> {
        let map = physics.active_map_definition()?;
        if map.map_id != crate::social::model::HARBOR_GATE { return None; }
        let layout = map.authored_layout.as_ref().filter(|layout| !layout.repeat)?;
        let marker = |id| layout.objects.iter().find(|o| o.id == id && !o.solid);
        let npc = marker(NPC_ANCHOR)?;
        let shipment = marker(SHIPMENT_ANCHOR)?;
        let [x, z] = map.authored_anchor();
        let position = |local: [f32; 3]| [local[0] + x as f32 * map.cell[0], local[1], local[2] + z as f32 * map.cell[1]];
        Some(Self { revision: physics.map_revision()?.into(), npc: position(npc.position),
            npc_yaw: npc.yaw, shipment: position(shipment.position) })
    }
}
