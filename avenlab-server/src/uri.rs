//! Uri lends the selected shop demonstrator for the opening job. This receipt
//! is provenance and access to the job, never a vehicle title or starter grant.
use crate::harbor_delivery::{Turn, TURN_COOLDOWN};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const QUEST_ID: &str = "borrowed_keys.uri";
pub const ANCHOR: &str = "quest-uri";
pub const LOAN_KEY: &str = "borrowed_keys.uri.shop_demonstrator";

#[derive(Clone, Serialize, Deserialize)]
pub struct Loan {
    pub id: String,
    pub key: String,
    pub vehicle_id: String,
    pub issued_at: u64,
    pub world_id: usize,
    pub revision: String,
}

#[derive(Clone, Serialize)]
pub struct Handoff {
    pub id: String,
    pub player_id: String,
    pub started_at: u64,
    pub expires_at: u64,
    pub from: [f32; 3],
    pub to: [f32; 3],
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Shared {
    pub revision: String,
    pub sequence: u64,
    #[serde(skip)]
    pub turn: Option<Turn>,
    #[serde(skip)]
    pub cooldowns: BTreeMap<String, u64>,
    #[serde(skip)]
    pub handoff: Option<Handoff>,
}

impl Shared {
    pub fn bump(&mut self) { self.sequence = self.sequence.saturating_add(1); }
    pub fn release(&mut self, now: u64) -> bool {
        let Some(turn) = self.turn.take() else { return false; };
        self.cooldowns.insert(turn.career, now + TURN_COOLDOWN);
        self.bump();
        true
    }
    pub fn due(&self, now: u64) -> bool {
        self.turn.as_ref().is_some_and(|turn| turn.expires <= now)
            || self.handoff.as_ref().is_some_and(|event| event.expires_at <= now)
            || self.cooldowns.values().any(|until| *until <= now)
    }
    pub fn advance(&mut self, now: u64) {
        if self.turn.as_ref().is_some_and(|turn| turn.expires <= now) { self.release(now); }
        if self.handoff.as_ref().is_some_and(|event| event.expires_at <= now) { self.handoff = None; self.bump(); }
        let before = self.cooldowns.len();
        self.cooldowns.retain(|_, until| *until > now);
        if before != self.cooldowns.len() { self.bump(); }
    }
}

#[derive(Clone)]
pub struct Definition {
    pub revision: String,
    pub npc: [f32; 3],
    pub yaw: f32,
}
impl Definition {
    pub fn resolve(physics: &crate::physics::PhysicsWorld) -> Option<Self> {
        let map = physics.active_map_definition()?;
        if map.map_id != crate::social::model::HARBOR_GATE { return None; }
        let layout = map.authored_layout.as_ref().filter(|layout| !layout.repeat)?;
        let marker = layout.objects.iter().find(|object| object.id == ANCHOR && !object.solid)?;
        let [x, z] = map.authored_anchor();
        Some(Self { revision: physics.map_revision()?.into(), yaw: marker.yaw,
            npc: [marker.position[0] + x as f32 * map.cell[0], marker.position[1], marker.position[2] + z as f32 * map.cell[1]] })
    }
}
