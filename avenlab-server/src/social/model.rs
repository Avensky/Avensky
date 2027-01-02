use super::world_resume::ResumeKind;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use uuid::Uuid;

pub(crate) const MAP_DIRECTORY: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/src/assets/blocks");

#[derive(PartialEq)]
struct MapFileVersion {
    size: u64,
    modified: std::time::SystemTime,
    // Detect atomic replacements and in-place edits that preserve length and mtime.
    #[cfg(unix)]
    identity: (u64, u64, i64, i64),
}

impl MapFileVersion {
    fn from_metadata(metadata: &std::fs::Metadata) -> Option<Self> {
        #[cfg(unix)]
        use std::os::unix::fs::MetadataExt;
        Some(Self {
            size: metadata.len(),
            modified: metadata.modified().ok()?,
            #[cfg(unix)]
            identity: (metadata.dev(), metadata.ino(), metadata.ctime(), metadata.ctime_nsec()),
        })
    }
}

#[derive(Default)]
struct InstalledMaps {
    // A validated map has an explicit CTF opt-in or opt-out. None is a rejected file.
    files: BTreeMap<String, (MapFileVersion, Option<bool>)>,
    #[cfg(test)]
    validations: usize,
}

impl InstalledMaps {
    fn ctf_eligibility(&mut self, dir: &std::path::Path, id: &str) -> Option<bool> {
        if id.is_empty() || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-') {
            return None;
        }
        let path = dir.join(format!("{id}_colliders.json"));
        let Some(metadata) = path.metadata().ok().filter(|metadata| metadata.is_file()) else {
            self.files.remove(id);
            return None;
        };
        let version = MapFileVersion::from_metadata(&metadata);
        if let Some((prior, ctf)) = self.files.get(id) && Some(prior) == version.as_ref() {
            return *ctf;
        }
        #[cfg(test)]
        { self.validations += 1; }
        let validated = crate::world::block_colliders::load_block_collider_file(path.to_string_lossy().into_owned());
        // Transient I/O errors should be retried even if timestamps have not changed.
        if validated.as_ref().err().is_some_and(|e| e.is::<std::io::Error>()) {
            self.files.remove(id);
            return None;
        }
        let ctf = validated.ok().filter(|file| file.schema_version == 2 && file.map_id == id)
            .map(|file| file.quickplay.is_some_and(|entry| entry.objective == "ctf"));
        if let Some(version) = version {
            self.files.insert(id.to_owned(), (version, ctf));
        } else {
            self.files.remove(id);
        }
        ctf
    }

    fn list(&mut self, dir: &std::path::Path, ctf_only: bool, staging: bool) -> Vec<String> {
        let Ok(entries) = dir.read_dir() else { return Vec::new(); };
        let ids: BTreeSet<String> = entries.flatten().filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            Some(name.strip_suffix("_colliders.json")?.to_owned())
        }).collect();
        self.files.retain(|id, _| ids.contains(id));
        ids.into_iter().filter(|id| map_visible(id, staging) && self.ctf_eligibility(dir, id)
            .is_some_and(|ctf| !ctf_only || ctf)).collect()
    }
}

fn installed_maps() -> std::sync::MutexGuard<'static, InstalledMaps> {
    static MAPS: std::sync::LazyLock<std::sync::Mutex<InstalledMaps>> = std::sync::LazyLock::new(Default::default);
    MAPS.lock().unwrap_or_else(|e| e.into_inner())
}

pub(crate) fn map_visible(id: &str, staging: bool) -> bool {
    staging || id != "times_square"
}

pub fn available_maps(staging: bool) -> Vec<String> {
    installed_maps().list(std::path::Path::new(MAP_DIRECTORY), false, staging)
}
pub fn available_quickplay_maps() -> Vec<String> {
    installed_maps().list(std::path::Path::new(MAP_DIRECTORY), true, false)
}
pub fn map_available(id: &str, staging: bool) -> bool {
    map_visible(id, staging) && installed_maps().ctf_eligibility(std::path::Path::new(MAP_DIRECTORY), id).is_some()
}
pub const CLASSIC_FLEET: &str = "harbor_canal_fleet_classic";
const FLEET: &str = "harbor_canal_fleet";

pub fn installed_map_id(id: &str) -> &str {
    if id == CLASSIC_FLEET { FLEET } else { id }
}

/// Only environment IDs change. User object IDs, names, vehicles and anchors
/// may contain the same text and must survive the move exactly as authored.
pub fn migrate_fleet_document(doc: &mut serde_json::Value) {
    if doc["map_id"].as_str() == Some(CLASSIC_FLEET) {
        doc["map_id"] = FLEET.into();
        if doc["authored_layout"]["map_id"].as_str() == Some(CLASSIC_FLEET) {
            doc["authored_layout"]["map_id"] = FLEET.into();
        }
    }
}
pub const MAX_WORLD_PLAYERS: usize = 10;
pub const MAX_PROFILES: usize = 1024;
pub const MAX_FRIENDS: usize = 100;
pub const MAX_GROUP_MEMBERS: usize = 10;

pub fn id() -> String {
    Uuid::new_v4().simple().to_string()
}
pub fn valid_name(value: &str, max: usize) -> Result<String, String> {
    let name = value.trim();
    if name.is_empty() || name.chars().count() > max || name.chars().any(char::is_control) {
        Err(format!(
            "Enter a name with 1–{max} characters and no control characters."
        ))
    } else {
        Ok(name.to_string())
    }
}
pub fn timestamp() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/// Private daily receipts belong to the account, across all character slots.
#[derive(Clone, Serialize, Deserialize)]
pub struct RescueDay {
    pub utc_day: u64,
    pub assisted: BTreeSet<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    // Device guest credential, never included in any social-state response.
    pub token_hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<super::accounts::Account>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub garage: Option<super::garage::SavedGarage>,
    /// Saved independently for each career. Only validated server checkpoints can be published.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub world_resumes: BTreeMap<String, super::world_resume::WorldResume>,
    pub friends: BTreeSet<String>,
    #[serde(default)]
    pub progression: crate::alpha::progression::Progression,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rescue_day: Option<RescueDay>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) daily_jobs: Option<crate::career_jobs::Daily>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_character: Option<String>,
    /// Empty legacy rosters use the account ID. Once a roster is emptied, the
    /// next character needs a new career ID even if it takes the same name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next_character_id: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub characters: BTreeMap<String, SavedCharacter>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CharacterVoiceProfile {
    Grounded,
    Dry,
    Warm,
    Clear,
    Bright,
    Quick,
    Steady,
    Spark,
    Echo,
    Fable,
    Velvet,
    Poised,
    Hana,
    Yui,
    Ren,
    Sora,
    Daichi,
    Mateo,
    Gael,
    Pablo,
    Mio,
    Luz,
    Alma,
    Irene,
}

impl CharacterVoiceProfile {
    pub fn language(self) -> &'static str {
        match self {
            Self::Hana | Self::Yui | Self::Ren | Self::Sora | Self::Daichi | Self::Mio => "ja",
            Self::Mateo | Self::Gael | Self::Pablo | Self::Luz | Self::Alma | Self::Irene => "es",
            Self::Grounded | Self::Dry | Self::Warm | Self::Clear | Self::Bright | Self::Quick
            | Self::Steady | Self::Spark | Self::Echo | Self::Fable | Self::Velvet | Self::Poised => "en",
        }
    }

    pub fn matches_character(self, rig: &str) -> bool {
        match self {
            Self::Grounded | Self::Dry | Self::Quick | Self::Steady | Self::Spark | Self::Echo | Self::Fable | Self::Ren
            | Self::Sora | Self::Daichi | Self::Mateo | Self::Gael | Self::Pablo => rig == "jules-okafor",
            Self::Clear | Self::Bright | Self::Velvet | Self::Poised | Self::Hana | Self::Yui
            | Self::Mio | Self::Luz | Self::Alma | Self::Irene => rig == "mara-vega",
            Self::Warm => false,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CharacterVoicePace {
    #[default]
    Natural,
    Relaxed,
    Brisk,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct SavedCharacter {
    pub name: String,
    pub style: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_profile: Option<CharacterVoiceProfile>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_pace: Option<CharacterVoicePace>,
    /// The selected slot uses the profile's existing progression lane.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub inactive: Option<crate::alpha::progression::Progression>,
}

impl Profile {
    // The reservation is account-wide, even when a different career releases it.
    pub(crate) fn forget_parking_in(&mut self, world: usize) {
        self.world_resumes.retain(|_, point|
            point.kind != ResumeKind::Parking || point.world_id != world);
    }

    pub fn career_id(&self) -> &str {
        self.active_character.as_deref().or(self.next_character_id.as_deref()).unwrap_or(&self.id)
    }

    pub fn display_name(&self) -> &str {
        self.characters.get(self.career_id()).map_or(&self.name, |slot| &slot.name)
    }

    pub fn character_owner(&self) -> Option<String> {
        (self.career_id() != self.id).then(|| self.id.clone())
    }

    pub fn character_progression(&mut self, id: &str) -> Option<&mut crate::alpha::progression::Progression> {
        if self.career_id() == id { return Some(&mut self.progression); }
        self.characters.get_mut(id)?.inactive.as_mut()
    }

    pub fn player_view(&self, slots_enabled: bool) -> serde_json::Value {
        let mut view = serde_json::json!({
            "id": self.id, "name": self.display_name(), "account_display_name": self.name,
            "progression": self.progression.view()
        });
        if let Some(daily) = &self.daily_jobs {
            view["daily_jobs"] = daily.view(timestamp());
            view["progression"]["driving_jobs"] = self.progression.driving_jobs.view();
            if let Some(title) = &self.progression.rookie_cup_title {
                view["progression"]["rookie_cup_title"] = serde_json::json!(title);
            }
        }
        if slots_enabled {
            view["progression"]["garage_collection"] = self.progression.collection_view();
            view["progression"]["garage_vehicles"] = serde_json::json!(self.progression.garage_vehicles());
            view["progression"]["garage_suspension"] = serde_json::json!(self.progression.garage_suspension);
            view["progression"]["garage_gear"] = serde_json::json!(self.progression.garage_gear);
            view["progression"]["garage_revision"] = serde_json::json!(self.progression.garage_revision);
            let characters: Vec<_> = self.characters.iter().map(|(id, slot)| {
                let progression = slot.inactive.as_ref().unwrap_or(&self.progression);
                serde_json::json!({
                    "id": id, "name": slot.name, "style": slot.style, "level": progression.level,
                    "appearance": progression.equipped_character(), "voice_profile": slot.voice_profile,
                    "voice_pace": slot.voice_pace.unwrap_or_default()
                })
            }).collect();
            view["active_character_id"] = serde_json::json!(self.active_character);
            view["characters"] = serde_json::json!(characters);
        }
        view
    }
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Group {
    pub id: String,
    pub name: String,
    pub owner_id: String,
    pub members: BTreeSet<String>,
    pub invited: BTreeSet<String>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct World {
    #[serde(default)]
    pub tire_thermals: bool,
    #[serde(default)]
    pub mode: Option<crate::alpha::Mode>,
    pub id: usize,
    pub name: String,
    pub map: String,
    pub owner_id: Option<String>,
    pub listed: bool,
    pub max_players: usize,
    pub password_hash: Option<String>,
    pub invite_code: String,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct WorldInvite {
    pub id: String,
    pub from: String,
    pub to: String,
    pub world_id: usize,
    pub expires: u64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct SocialData {
    #[serde(default)]
    pub radio: super::radio::Ratings,
    #[serde(default)]
    pub relationships: super::relationships::Harbor,
    #[serde(default)]
    pub authored: super::authoring::Authored,
    #[serde(default = "id")]
    pub server_id: String,
    pub version: u8,
    pub next_world: usize,
    pub profiles: BTreeMap<String, Profile>,
    pub friend_requests: BTreeSet<(String, String)>,
    pub groups: BTreeMap<String, Group>,
    pub worlds: BTreeMap<usize, World>,
    /// One stable authored bay ID per profile per Free Drive world.
    /// Coordinates always come from the current admitted layout.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub parking: BTreeMap<usize, BTreeMap<String, String>>,
    /// Authoritative, validated editor documents shared by every player and
    /// reloaded by the server after a restart. Browser drafts remain private.
    #[serde(default)]
    pub saved_maps: BTreeMap<String, serde_json::Value>,
    /// Validated factory-relative vehicle tuning, explicitly published from
    /// the editor. New spawns in every world adopt these server defaults.
    #[serde(default)]
    pub vehicle_defaults: BTreeMap<String, serde_json::Map<String,serde_json::Value>>,
    pub world_invites: Vec<WorldInvite>,
    #[serde(default)]
    pub completed_results: BTreeSet<String>,
    #[serde(default)]
    pub harbor_shipments: BTreeMap<usize, crate::harbor_delivery::SharedShipment>,
    #[serde(default)]
    pub uri_encounters: BTreeMap<usize, crate::uri::Shared>,
}
pub const HARBOR_GATE: &str = "harbor_gate";
pub const STAGING_MARINA_NAME: &str = "Harbor Flight & Marina";

impl World {
    pub(crate) fn is_staging_marina(&self) -> bool {
        self.owner_id.is_none() && self.mode.is_none()
            && self.map == "harbor_loop" && self.name == STAGING_MARINA_NAME
    }

    pub(crate) fn visible_in_environment(&self, staging: bool) -> bool {
        map_visible(&self.map, staging) && (staging || !self.is_staging_marina())
    }

    pub fn is_regional_hub(&self) -> bool {
        self.map == "binational_practice" && self.owner_id.is_none() && self.mode.is_none()
            && self.listed && self.password_hash.is_none() && self.name == "San Diego–Baja"
    }

    pub fn is_garage_hub(&self) -> bool {
        self.map == HARBOR_GATE && self.owner_id.is_none() && self.mode.is_none()
            && self.listed && self.password_hash.is_none()
    }
}

impl SocialData {
    pub(crate) fn world_resume_for<'a>(&self, profile: &'a Profile) -> Option<&'a super::world_resume::WorldResume> {
        let id = self.authored.main_world?;
        let world = self.worlds.get(&id)?;
        profile.world_resumes.get(profile.career_id()).filter(|resume| resume.for_world(id, &world.map))
    }

    // Never change an old room's map or reinterpret its saved coordinates.
    pub fn regional_entry(&self) -> Option<usize> {
        self.authored.main_world.and_then(|id| self.worlds.get(&id))
            .filter(|w| w.map == "binational_practice" && w.mode.is_none() && w.listed && w.password_hash.is_none())
            .or_else(|| self.worlds.values().find(|w| w.is_regional_hub())).map(|w| w.id)
    }

    pub fn unassigned_regional_hub(&self) -> Option<usize> {
        if self.authored.main_world.is_some() || self.authored.main_world_cleared {
            return None;
        }
        let mut hubs = self.worlds.values().filter(|world| world.is_regional_hub());
        let hub = hubs.next()?;
        hubs.next().is_none().then_some(hub.id)
    }

    // Only the installed, selected system hub receives the one-time default.
    // regional_entry() can also resolve to a player world or a fallback room.
    pub(crate) fn pending_regional_tire_default(&self, configured: Option<bool>) -> Option<usize> {
        let id = self.authored.main_world?;
        if configured == Some(false)
            || self.authored.regional_tire_defaults.contains(&id)
            || self.authored.approved.contains_key(&id)
            || !self.worlds.get(&id)?.is_regional_hub()
            || self.regional_entry() != Some(id)
        {
            return None;
        }
        Some(id)
    }

    pub(crate) fn record_tire_setting(&mut self, id: usize, enabled: bool) {
        let world = self.worlds.get_mut(&id).expect("validated world");
        world.tire_thermals = enabled;
        if world.is_regional_hub() {
            self.authored.regional_tire_defaults.insert(id);
        }
    }

    pub fn ensure_regional_entry(&mut self) -> anyhow::Result<()> {
        if self.regional_entry().is_some() { return Ok(()); }
        anyhow::ensure!(self.worlds.len() < 256 && !self.worlds.contains_key(&self.next_world),
            "No free room slot for San Diego–Baja");
        let room = self.next_world;
        self.next_world += 1;
        self.worlds.insert(room, World {
            id: room, name: "San Diego–Baja".into(), map: "binational_practice".into(),
            owner_id: None, mode: None, listed: true, password_hash: None,
            max_players: MAX_WORLD_PLAYERS, invite_code: id(),
            tire_thermals: crate::tire_thermals::server_default(),
        });
        Ok(())
    }

    /// Room metadata is cheap. Physics starts on admission under the usual capacity limits.
    pub fn ensure_garage_hub(&mut self) -> anyhow::Result<()> {
        if self.worlds.values().any(World::is_garage_hub) { return Ok(()); }
        anyhow::ensure!(self.worlds.len() < 256, "No room slot is available for Harbor Gate");
        let room = self.next_world;
        self.next_world += 1;
        self.worlds.insert(room, World {
            id: room, name: "Harbor Gate".into(), map: HARBOR_GATE.into(),
            owner_id: None, mode: None, listed: true, password_hash: None,
            max_players: MAX_WORLD_PLAYERS, invite_code: id(),
            tire_thermals: crate::tire_thermals::server_default(),
        });
        Ok(())
    }
}

impl Default for SocialData {
    fn default() -> Self {
        Self {
            authored: Default::default(),
            server_id: id(),
            version: 1,
            next_world: 1,
            profiles: BTreeMap::new(),
            friend_requests: BTreeSet::new(),
            groups: BTreeMap::new(),
            worlds: BTreeMap::new(),
            parking: BTreeMap::new(),
            saved_maps: BTreeMap::new(),
            vehicle_defaults: BTreeMap::new(),
            world_invites: Vec::new(),
            completed_results: BTreeSet::new(),
            harbor_shipments: BTreeMap::new(),
            uri_encounters: BTreeMap::new(),
            radio: Default::default(),
            relationships: Default::default(),
        }
    }
}
impl SocialData {
    pub fn load(path: &std::path::Path) -> anyhow::Result<Self> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let bytes = std::fs::read(path)?;
        anyhow::ensure!(
            bytes.len() <= 32 * 1024 * 1024,
            "Social data file is too large"
        );
        Self::decode(&bytes)
    }

    pub(super) fn decode(bytes: &[u8]) -> anyhow::Result<Self> {
        let mut data: Self = serde_json::from_slice(bytes)?;
        anyhow::ensure!(
            data.version == 1
                && data.profiles.len() <= MAX_PROFILES
                && data.worlds.len() <= 256
                && data.saved_maps.len() <= 8
                && data.vehicle_defaults.len() <= 64
                && data.harbor_shipments.len() <= 256
                && data.uri_encounters.len() <= 256
                && data.groups.len() <= 256,
            "Unsupported or oversized social data"
        );
        if let Some(classic) = data.saved_maps.get_mut(CLASSIC_FLEET) {
            migrate_fleet_document(classic);
        }
        for world in data.worlds.values_mut().filter(|w| w.map == CLASSIC_FLEET) {
            world.map = FLEET.into();
            if let Some(doc) = data.authored.documents.get_mut(&world.id) {
                migrate_fleet_document(doc);
            } else if data.saved_maps.contains_key(CLASSIC_FLEET) {
                // Keep the old shared draft available only to its original rooms.
                // Sharing one copy avoids multiplying a large map on disk.
                data.authored.classic_fleet_rooms.insert(world.id);
            }
        }
        // Refuse corrupt or cross-career saved checkpoints at database load.
        // A stale checkpoint must never decide where a client spawns.
        for (world_id, titles) in &data.authored.residences {
            anyhow::ensure!(data.worlds.get(world_id).is_some_and(|world| world.mode.is_none()), "Invalid residential world");
            for (home, title) in titles {
                anyhow::ensure!(data.profiles.get(&title.owner).is_some_and(|profile| profile.has_residential_career(&title.career)) &&
                    title.placement.position.iter().all(|v| v.is_finite() && v.abs() < 1_000_000.) &&
                    title.placement.yaw.is_finite() && title.placement.size.iter().all(|v| v.is_finite() && *v > 0.) &&
                    !data.parking.get(world_id).is_some_and(|claims| claims.values().any(|id| id == home.marker())),
                    "Invalid residential ownership or bay");
            }
        }
        for profile in data.profiles.values_mut() {
            let active = profile.active_character.clone().unwrap_or_else(|| profile.id.clone());
            let owner = profile.id.clone();
            let careers: BTreeSet<String> = profile.characters.keys().cloned().collect();
            profile.world_resumes.retain(|career, checkpoint| {
                !career.is_empty() && career.len() <= 80 &&
                (career == &owner || careers.contains(career) || career == &active) &&
                checkpoint.valid() &&
                (checkpoint.kind != ResumeKind::Garage || !super::residence::Residence::ALL.iter().any(|home|
                    checkpoint.garage_id.as_deref() == Some(home.id()) && !data.authored.residences.get(&checkpoint.world_id)
                        .and_then(|titles| titles.get(home)).is_some_and(|t| t.reserved && t.owner == owner && t.career == *career))) &&
                // Older releases removed the bay but left its private resume behind.
                (checkpoint.kind != ResumeKind::Parking ||
                    data.parking.get(&checkpoint.world_id).is_some_and(|claims| claims.contains_key(&owner)))
            });
        }
        for (world, owners) in &data.parking {
            let mut bays = BTreeSet::new();
            anyhow::ensure!(
                data.worlds.get(world).is_some_and(|w| w.mode.is_none())
                    && owners.iter().all(|(owner, bay)| data.profiles.contains_key(owner)
                        && !bay.is_empty() && bay.len() <= 96 && bays.insert(bay)),
                "Invalid parking reservations"
            );
        }
        data.world_invites
            .retain(|invite| invite.expires > timestamp());
        // IDs never reuse a saved world's number after a restart.
        data.next_world = data
            .next_world
            .max(data.worlds.keys().last().copied().unwrap_or(0) + 1);
        Ok(data)
    }
    pub fn profile(&self, id: &str) -> Result<&Profile, String> {
        self.profiles
            .get(id)
            .ok_or_else(|| "Choose a player profile first.".into())
    }
    pub fn groups_for(&self, id: &str) -> impl Iterator<Item = &Group> {
        self.groups
            .values()
            .filter(move |group| group.members.contains(id))
    }
    pub fn authenticate(
        &mut self,
        token: Option<&str>,
        name: &str,
    ) -> Result<(String, Option<String>), String> {
        if let Some(token) = token {
            if token.len() != 64 {
                return Err(
                    "This player credential is invalid. Create a new profile on this device."
                        .into(),
                );
            }
            let hash = super::security::token_hash(token);
            return self
                .profiles
                .values()
                .find(|profile| profile.account.as_ref().map_or_else(|| profile.token_hash == hash, |account| account.accepts(&hash)))
                .map(|profile| (profile.id.clone(), None))
                .ok_or_else(|| {
                    "This profile is unavailable on this server. Create a new device profile."
                        .into()
                });
        }
        if self.profiles.len() >= MAX_PROFILES {
            return Err("This server has reached its profile limit.".into());
        }
        let name = valid_name(name, 24)?;
        let profile_id = id();
        let token = format!("{}{}", id(), id());
        self.profiles.insert(
            profile_id.clone(),
            Profile {
                id: profile_id.clone(),
                name,
                token_hash: super::security::token_hash(&token),
                account: None,
                garage: None,
                world_resumes: BTreeMap::new(),
                friends: BTreeSet::new(),
                progression: Default::default(),
                rescue_day: None,
                daily_jobs: None,
                active_character: None,
                next_character_id: None,
                characters: BTreeMap::new(),
            },
        );
        Ok((profile_id, Some(token)))
    }
}

#[cfg(test)]
mod map_catalog_tests {
    use super::*;
    use std::fs;
    use serde_json::{json, Value};

    #[test]
    fn three_cities_is_installed_for_free_drive() {
        let id = "american_three_cities";
        assert!(map_available(id, false));
        assert!(available_maps(false).iter().any(|map| map == id));
        assert!(!available_quickplay_maps().iter().any(|map| map == id));
    }

    #[test]
    fn installed_map_validation_is_reused_and_tracks_live_replacements() {
        let dir = std::env::temp_dir().join(format!("avenlab-map-catalog-{}", id()));
        fs::create_dir(&dir).unwrap();
        let mut maps = InstalledMaps::default();
        let load_fixture = |id: &str| {
            let mut doc: Value = serde_json::from_str(include_str!("../assets/blocks/road_precision_colliders.json")).unwrap();
            doc["map_id"] = json!(id);
            doc["authored_layout"]["map_id"] = json!(id);
            doc
        };
        let a = dir.join("alpha_colliders.json");
        let b = dir.join("bravo_colliders.json");
        fs::write(&a, serde_json::to_vec(&load_fixture("alpha")).unwrap()).unwrap();
        fs::write(&b, serde_json::to_vec(&load_fixture("bravo")).unwrap()).unwrap();
        assert_eq!(maps.ctf_eligibility(&dir, "../alpha"), None);
        assert_eq!(maps.ctf_eligibility(&dir, "alpha"), Some(false));
        assert_eq!(maps.validations, 1, "single-map admission reads one map");
        assert_eq!(maps.list(&dir, false, false), ["alpha", "bravo"]);
        assert!(maps.list(&dir, true, false).is_empty());
        assert_eq!(maps.validations, 2, "publishing and Quickplay reuse the same validations");

        let mut edited = load_fixture("alpha");
        edited["quickplay"] = json!({"objective":"ctf"});
        fs::write(&a, serde_json::to_vec(&edited).unwrap()).unwrap();
        assert_eq!(maps.list(&dir, true, false), ["alpha"]);
        assert_eq!(maps.validations, 3, "only the changed file is revalidated");
        #[cfg(unix)]
        {
            let replacement = dir.join("replacement");
            let original = fs::metadata(&a).unwrap();
            edited["quickplay"]["objective"] = json!("new");
            fs::write(&replacement, serde_json::to_vec(&edited).unwrap()).unwrap();
            fs::File::open(&replacement).unwrap().set_modified(original.modified().unwrap()).unwrap();
            fs::rename(replacement, &a).unwrap();
            assert_eq!(fs::metadata(&a).unwrap().len(), original.len());
            assert_eq!(maps.ctf_eligibility(&dir, "alpha"), Some(false), "same-size replacement with preserved mtime");
        }
        edited["cell"] = json!([0, 0]);
        fs::write(&a, serde_json::to_vec(&edited).unwrap()).unwrap();
        assert_eq!(maps.ctf_eligibility(&dir, "alpha"), None, "invalid physics cannot enter the catalog");

        fs::remove_file(&b).unwrap();
        assert!(maps.list(&dir, false, false).is_empty());
        fs::write(&a, serde_json::to_vec(&load_fixture("wrong")).unwrap()).unwrap();
        assert_eq!(maps.ctf_eligibility(&dir, "alpha"), None, "filename and internal ID must match");
        fs::write(&b, serde_json::to_vec(&load_fixture("bravo")).unwrap()).unwrap();
        assert_eq!(maps.list(&dir, false, false), ["bravo"]);
        fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(test)]
mod regional_entry_tests {
    use super::*;

    #[test]
    fn regional_default_requires_a_single_unassigned_shared_hub() {
        let mut data = SocialData::default();
        data.ensure_garage_hub().unwrap();
        assert_eq!(data.unassigned_regional_hub(), None);
        data.ensure_regional_entry().unwrap();
        let hub = data.regional_entry().unwrap();
        assert_eq!(data.unassigned_regional_hub(), Some(hub));

        let mut other = data.worlds[&hub].clone();
        other.id = data.next_world;
        data.worlds.insert(other.id, other);
        assert_eq!(data.unassigned_regional_hub(), None);
        data.worlds.get_mut(&data.next_world).unwrap().owner_id = Some("player".into());
        assert_eq!(data.unassigned_regional_hub(), Some(hub));

        data.authored.main_world = Some(data.next_world);
        assert_eq!(data.unassigned_regional_hub(), None);
        data.authored.main_world = None;
        data.authored.main_world_cleared = true;
        let saved = SocialData::decode(&serde_json::to_vec(&data).unwrap()).unwrap();
        assert_eq!(saved.unassigned_regional_hub(), None);
    }

    #[test]
    fn regional_tire_default_is_scoped_and_a_staff_switch_survives_reload() {
        let mut data = SocialData::default();
        data.ensure_regional_entry().unwrap();
        let id = data.regional_entry().unwrap();
        data.worlds.get_mut(&id).unwrap().tire_thermals = false;
        assert_eq!(data.pending_regional_tire_default(None), None);
        data.authored.main_world = Some(id);
        assert_eq!(data.pending_regional_tire_default(Some(false)), None);

        let mut other = data.worlds[&id].clone();
        other.id = data.next_world;
        data.worlds.insert(other.id, other);
        let world = data.worlds.get_mut(&id).unwrap();
        world.owner_id = Some("player".into());
        assert_eq!(data.pending_regional_tire_default(None), None);
        data.worlds.get_mut(&id).unwrap().owner_id = None;
        data.worlds.get_mut(&id).unwrap().mode = Some(crate::alpha::Mode::Quickplay);
        assert_eq!(data.pending_regional_tire_default(None), None);
        data.worlds.get_mut(&id).unwrap().mode = None;
        data.authored.approved.insert(id, "reviewed".into());
        assert_eq!(data.pending_regional_tire_default(None), None);
        data.authored.approved.remove(&id);

        let mut saved = SocialData::decode(&serde_json::to_vec(&data).unwrap()).unwrap();
        assert_eq!(saved.pending_regional_tire_default(None), Some(id));
        saved.record_tire_setting(id, true);
        assert!(saved.worlds[&id].tire_thermals);
        assert!(!saved.worlds[&data.next_world].tire_thermals);
        saved.record_tire_setting(id, false);
        let restored = SocialData::decode(&serde_json::to_vec(&saved).unwrap()).unwrap();
        assert!(!restored.worlds[&id].tire_thermals);
        assert_eq!(restored.pending_regional_tire_default(None), None);
        assert_eq!(restored.pending_regional_tire_default(Some(true)), None);
    }

    #[test]
    fn regional_entry_preserves_legacy_rooms_and_reuses_the_same_destination() {
        let mut data = SocialData::default();
        data.ensure_garage_hub().unwrap();
        let legacy = data.worlds.values().next().unwrap().id;
        data.authored.main_world = Some(legacy);
        data.ensure_regional_entry().unwrap();
        let entry = data.regional_entry().unwrap();
        assert_ne!(entry, legacy);
        assert!(data.worlds[&legacy].is_garage_hub());
        assert_eq!(data.authored.main_world, Some(legacy));
        let mut saved: SocialData = serde_json::from_slice(&serde_json::to_vec(&data).unwrap()).unwrap();
        saved.ensure_regional_entry().unwrap();
        assert_eq!(saved.worlds.len(), 2);
        assert_eq!(saved.regional_entry(), Some(entry));
        saved.worlds.get_mut(&entry).unwrap().listed = false;
        assert_eq!(saved.regional_entry(), None);
    }
}
