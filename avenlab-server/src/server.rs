//! Control plane and room registry. Infrequent mutations are serialized here;
//! input mailboxes and the physics scheduler never acquire `operations`.
use crate::{
    social::{accounts::AccountAccess, actions::SocialAction, database, model::*, security},
    spawn::Team,
    state::{InputPacket},
    world_sessions::{SpawnSite, WorldRuntime},
};
use serde_json::{Value, json};
use std::{collections::HashMap, path::PathBuf, sync::Arc};
use tokio::sync::{Mutex, watch};

pub type Runtime = Arc<Mutex<WorldRuntime>>;
#[derive(Clone)]
pub struct Connection {
    pub tx: crate::outbox::Sender,
    pub frame: crate::snapshot_wire::SnapshotSender,
    pub social: watch::Sender<Option<String>>,
    pub input: watch::Receiver<Option<InputPacket>>,
    pub input_tx: watch::Sender<Option<InputPacket>>,
    pub profile_id: Option<String>,
    pub staging_session: Option<String>,
    pub world_id: Option<usize>,
    pub garage_departure: Option<String>,
    pub team: Team,
}
// Scoped to the individual private regression future. No release build
// override, disk lookup, client input or process-global room change.
#[cfg(test)]
tokio::task_local! {
    static STRAND_TRIAL: Arc<[u8]>;
    static STRAND_LIVE_DIR: PathBuf;
    static STRAND_PILOT: bool;
}
enum GarageStart {
    Team,
    Home { resume: bool },
    Grid(SpawnSite),
}

pub struct Server {
    private_staging: bool,
    marina_collection_enabled: bool,
    staff: crate::social::authoring::Staff,
    operations: Mutex<()>,
    chat: Mutex<chat::ChatState>,
    matches: Mutex<matches::MatchBridge>,
    revivals: Mutex<revival::RevivalState>,
    pub alpha: Mutex<crate::alpha::AlphaState>,
    pub data: Mutex<SocialData>,
    pub connections: Mutex<HashMap<String, Connection>>,
    pub runtimes: Mutex<HashMap<usize, Runtime>>,
    path: PathBuf,
    accounts: Option<AccountAccess>,
    staging_disconnects: Mutex<HashMap<String, u64>>,
    pub max_active_worlds: usize,
    pub max_players: usize,
}
impl Server {
    pub fn load() -> anyhow::Result<Self> {
        let path = crate::deployment_env::social_data_path()?;
        let accounts = (std::env::var("AVENLAB_PLAYER_ACCOUNTS").as_deref() == Ok("1"))
            .then(AccountAccess::default);
        let database_path = path.with_extension("sqlite3");
        let use_database = accounts.is_some() || database_path.exists();
        let mut data = if use_database {
            database::load_or_import(&database_path, &path)?
        } else {
            SocialData::load(&path)?
        };
        let private_staging = std::env::var("AVENLAB_ENV").as_deref() == Ok("staging");
        matches::recover_archives(&path, &mut data, use_database.then_some(database_path.as_path()), private_staging)?;
        if private_staging {
            if let Err(error) = data.ensure_garage_hub() {
                eprintln!("Garage departure unavailable: {error}");
            }
        }
        // Populate the same file-version cache used by lobby publication before the
        // listener opens, so the first player only needs to check for changed maps.
        let started = std::time::Instant::now();
        let installed = available_maps(private_staging);
        if installed.iter().any(|id| id == "binational_practice") {
            if let Err(error) = data.ensure_regional_entry() {
                eprintln!("Regional departure unavailable: {error}");
            }
        }
        let map_count = installed.len();
        println!("[maps] Validated {map_count} installed maps in {:.2?}", started.elapsed());
        let managed_worlds = data
            .worlds
            .iter()
            .filter_map(|(id, w)| w.mode.map(|mode| (*id, crate::alpha::MatchFormat::for_world(mode,w.max_players))))
            .collect();
        let limit = |name: &str, default: usize, max: usize| {
            std::env::var(name)
                .ok()
                .and_then(|v| v.parse::<usize>().ok())
                .unwrap_or(default)
                .clamp(1, max)
        };
        Ok(Self {
            private_staging,
            marina_collection_enabled: staging_marina::collection_enabled()?,
            staff: crate::social::authoring::Staff::load(private_staging),
            operations: Mutex::new(()),
            chat: Mutex::new(Default::default()),
            matches: Mutex::new(Default::default()),
            revivals: Mutex::new(Default::default()),
            alpha: Mutex::new(crate::alpha::AlphaState {
                worlds: managed_worlds,
                enforce_roles: std::env::var("AVENLAB_ROLE_LIMITS").as_deref() != Ok("0"),
                enabled: std::env::var("AVENLAB_ALPHA_LIMITS").as_deref() != Ok("0"),
                grace_seconds: std::env::var("AVENLAB_RECONNECT_GRACE_SECONDS")
                    .ok()
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(30)
                    .clamp(1, 120),
                ..Default::default()
            }),
            data: Mutex::new(data),
            connections: Mutex::new(HashMap::new()),
            runtimes: Mutex::new(HashMap::new()),
            path,
            accounts,
            staging_disconnects: Mutex::new(HashMap::new()),
            max_active_worlds: limit("AVENLAB_MAX_ACTIVE_WORLDS", 3, 16),
            max_players: limit("AVENLAB_MAX_PLAYERS", 24, 160),
        })
    }
    pub(crate) async fn ensure_staging_regional_tires(&self) -> Result<(), String> {
        if !self.private_staging {
            return Ok(());
        }
        let configured = std::env::var_os("AVENLAB_TIRE_THERMALS")
            .map(|_| crate::tire_thermals::server_default());
        let mut data = self.data.lock().await;
        let Some(world) = data.pending_regional_tire_default(configured) else {
            return Ok(());
        };
        let previous = data.clone();
        data.record_tire_setting(world, true);
        drop(data);
        self.commit(previous).await?;
        println!("[maps] Enabled tire heat and wear for the regional Free Drive main world {world}.");
        Ok(())
    }

    async fn save(&self) -> Result<(), String> {
        let database_path = self.path.with_extension("sqlite3");
        if self.accounts.is_some() || database_path.exists() {
            let data = self.data.lock().await.clone();
            return tokio::task::spawn_blocking(move || database::save(&database_path, &data))
                .await.map_err(|_| "The social database worker stopped.")?
                .map_err(|error| {
                    eprintln!("[social] Database commit failed: {error}");
                    "Could not commit the player database.".to_string()
                });
        }
        let bytes = serde_json::to_vec(&*self.data.lock().await)
            .map_err(|_| "Could not serialize social data.")?;
        if bytes.len() > 8 * 1024 * 1024 {
            return Err("The social data budget is full; archive player summaries before saving.".into());
        }
        if let Some(parent) = self.path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|_| "Could not create the social data directory.")?;
        }
        let temp = self.path.with_extension("tmp");
        tokio::fs::write(&temp, bytes)
            .await
            .map_err(|_| "Could not save social data.")?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            tokio::fs::set_permissions(&temp, std::fs::Permissions::from_mode(0o600))
                .await
                .map_err(|_| "Could not protect the social data file.")?;
        }
        tokio::fs::rename(&temp, &self.path)
            .await
            .map_err(|_| "Could not commit social data.".to_string())
    }
    async fn commit(&self, previous: SocialData) -> Result<(), String> {
        if let Err(error) = self.save().await {
            *self.data.lock().await = previous;
            return Err(error);
        }
        Ok(())
    }
    pub async fn register(&self, id: String, connection: Connection) -> Result<(), String> {
        // Registration only changes this map. Waiting on control-plane disk
        // work would leave upgraded sockets outside the live-client cap.
        let mut clients = self.connections.lock().await;
        if clients.len() >= 96 {
            return Err("The server connection limit has been reached.".into());
        }
        clients.insert(id, connection);
        Ok(())
    }
    pub async fn runtime(&self, player: &str) -> Result<Runtime, String> {
        let world = self
            .connections
            .lock()
            .await
            .get(player)
            .and_then(|client| client.world_id)
            .ok_or("Join a world first.")?;
        self.runtimes
            .lock()
            .await
            .get(&world)
            .cloned()
            .ok_or_else(|| "This world is unavailable.".into())
    }
    async fn actor(&self, player: &str) -> Result<String, String> {
        self.connections
            .lock()
            .await
            .get(player)
            .and_then(|client| client.profile_id.clone())
            .ok_or_else(|| "Choose a player profile first.".into())
    }
    async fn leave_inner(&self, player: &str) {
        let connected_world = self.connections.lock().await.get(player).and_then(|client| client.world_id).is_some();
        if connected_world { self.clear_downed_reconnect(player).await; }
        self.checkpoint_departure(player, true).await;
        self.leave_transport(player).await;
    }
    async fn leave_transport(&self, player: &str) {
        self.release_quest_turn(player).await;
        self.alpha.lock().await.members.remove(player);
        let connection = self.connections.lock().await.get(player).cloned();
        let Some(client) = connection else { return };
        if let Some(world) = client.world_id {
            let runtime = self.runtimes.lock().await.get(&world).cloned();
            if let Some(runtime) = &runtime {
                runtime.lock().await.leave(player);
            }
            if let Some(connection) = self.connections.lock().await.get_mut(player) {
                connection.world_id = None;
                connection.garage_departure = None;
            }
            let occupied = self
                .connections
                .lock()
                .await
                .values()
                .any(|connection| connection.world_id == Some(world));
            let reserved = self
                .alpha
                .lock()
                .await
                .reservations
                .values()
                .any(|entry| entry.member.world == world && entry.expires > timestamp());
            if !occupied && !reserved {
                self.finish_empty_activity(world).await;
                let removable = if let Some(runtime) = &runtime {
                    self.settle_team_race(runtime).await.is_ok()
                } else { true };
                if removable {
                    self.runtimes.lock().await.remove(&world);
                    self.chat.lock().await.clear_world(world);
                }
            }
        }
        client.input_tx.send_replace(None);
        client.frame.send_replace(None);
        let _ = client
            .tx
            .send(json!({"type":"world_changed","world":null}).to_string());
    }
    pub async fn disconnect(&self, player: &str) {
        let _operation = self.operations.lock().await;
        self.disconnect_locked(player).await;
    }
    // Replacements must checkpoint/remove the old socket and restore its lease atomically.
    async fn disconnect_locked(&self, player: &str) {
        if let Some(access) = &self.accounts { access.set_garage_reviewer(player, None); }
        {
            let mut clients = self.connections.lock().await;
            let Some(client) = clients.get(player) else { return; };
            if client.profile_id.is_none() && client.world_id.is_none() {
                // No identity, room or queue entry can refer to this socket.
                // Avoid rebuilding everyone's lobby when an anonymous probe leaves.
                clients.remove(player);
                return;
            }
        }
        self.release_quest_turn(player).await;
        self.checkpoint_departure(player, false).await;
        let provisional = self.connections.lock().await.get(player).is_some_and(|c| c.garage_departure.is_some());
        if !provisional { self.reserve_disconnect(player).await; }
        let client=self.connections.lock().await.get(player).cloned();
        let retained={let a=self.alpha.lock().await;client.as_ref().and_then(|c|c.profile_id.as_ref()).and_then(|p|a.reservations.get(p)).is_some_and(|r|r.retained_player.as_deref()==Some(player))};
        if retained{
            if let Some(world)=client.and_then(|c|c.world_id){let runtime=self.runtimes.lock().await.get(&world).cloned();if let Some(runtime)=runtime{runtime.lock().await.detach(player);}}
            self.alpha.lock().await.members.remove(player);
        }else{
            // The reconnect lease, rather than transport loss, decides whether
            // a participant abandoned the round.
            self.leave_transport(player).await;
        }
        self.alpha
            .lock()
            .await
            .queue
            .retain(|ticket| ticket.player != player);
        self.connections.lock().await.remove(player);
        self.publish().await;
    }
    async fn join_inner(
        &self,
        player: &str,
        world_id: usize,
        code: &str,
        password: String,
    ) -> Result<Value, String> {
        let client = self
            .connections
            .lock()
            .await
            .get(player)
            .cloned()
            .ok_or("The connection closed.")?;
        let world = self
            .data
            .lock()
            .await
            .worlds
            .get(&world_id)
            .cloned()
            .ok_or("That world is unavailable.")?;
        if !world.visible_in_environment(self.private_staging) {
            return Err("That world is unavailable.".into());
        }
        if world.mode.is_some_and(|mode| mode.bucket() == 0) && self.data.lock().await.match_source(world_id).is_none() {
            return Err("The game master has not approved this match world.".into());
        }
        if client.world_id == Some(world_id) {
            return Ok(json!({"world_id":world_id,"map":world.map,"staging_marina":world.is_staging_marina()}));
        }
        let owner = client.profile_id == world.owner_id && client.profile_id.is_some();
        let invited = self.data.lock().await.world_invites.iter().any(|invite| {
            Some(&invite.to) == client.profile_id.as_ref()
                && invite.world_id == world_id
                && invite.expires > timestamp()
        });
        let restoring = self.alpha.lock().await.restoring.contains(player);
        if !world.listed && !restoring && !owner && !invited && code != world.invite_code {
            return Err("A valid world invite or invite code is required.".into());
        }
        if !owner
            && !restoring
            && let Some(hash) = world.password_hash.clone()
        {
            let accepted =
                tokio::task::spawn_blocking(move || security::password_matches(&password, &hash))
                    .await
                    .map_err(|_| "Password verification failed.")?;
            if !accepted {
                return Err("The world password is incorrect.".into());
            }
        }
        let (held_world,held_total)={let alpha=self.alpha.lock().await;let now=timestamp();(alpha.reservations.values().filter(|r|r.expires>now&&r.member.world==world_id).count(),alpha.reservations.values().filter(|r|r.expires>now).count())};
        let clients = self.connections.lock().await;
        if clients
            .values()
            .filter(|member| member.world_id == Some(world_id))
            .count()+held_world
            >= world.max_players
        {
            return Err("This world is full.".into());
        }
        let total = clients
            .values()
            .filter(|member| member.world_id.is_some())
            .count();
        if client.world_id.is_none() && total+held_total >= self.max_players {
            return Err("This server's active-player limit has been reached.".into());
        }
        let replacing = client.world_id.is_some_and(|old| {
            clients
                .values()
                .filter(|member| member.world_id == Some(old))
                .count()
                == 1
        });
        let data = self.data.lock().await;
        let preferred = client.profile_id.as_ref().and_then(|profile| {
            data.groups_for(profile).find_map(|group| {
                clients
                    .values()
                    .find(|member| {
                        member.world_id == Some(world_id)
                            && member
                                .profile_id
                                .as_ref()
                                .is_some_and(|id| group.members.contains(id))
                    })
                    .map(|member| member.team)
            })
        });
        drop(data);
        drop(clients);
        self.check_alpha_admission(player, world_id).await?;
        let preferred = self
            .alpha
            .lock()
            .await
            .pending_team
            .get(player)
            .copied()
            .or(preferred);
        let existing = self.runtimes.lock().await.get(&world_id).cloned();
        let runtime = if let Some(runtime) = existing {
            runtime
        } else {
            if self.runtimes.lock().await.len() >= self.max_active_worlds && !replacing {
                return Err("The active-world limit has been reached. Join an active world or wait for one to empty.".into());
            }
            let map = world.map.clone();
            let data = self.data.lock().await;
            let source_id = data.match_source(world_id).unwrap_or(world_id);
            // The owner selected a clean 1:1 replacement for the normal staging
            // regional entry. Never layer it on legacy saved terrain or fall back
            // to the compressed regional source. Keep production and other rooms
            // on their existing admission path.
            let strand_main = self.private_staging && map == "binational_practice"
                && world.mode.is_none() && data.regional_entry() == Some(world_id);
            #[cfg(test)]
            let trial = STRAND_TRIAL.try_with(Arc::clone).ok();
            #[cfg(test)]
            let legacy_pilot = STRAND_PILOT.try_with(|v| *v).unwrap_or(false);
            // The pinned gameplay mesh is the default. An explicit operator
            // private source pack may replace it; a bad configured override
            // fails admission, never falling back to another map.
            #[cfg(not(test))]
            let strand_dir = if strand_main { std::env::var_os("AVENLAB_STAGING_STRAND_DIR").map(PathBuf::from) } else { None };
            #[cfg(test)]
            let strand_dir = if strand_main { STRAND_LIVE_DIR.try_with(Clone::clone).ok() } else { None };
            let mixed = if strand_main { crate::world::regional_mixed_room::configured()? } else { None };
            if mixed.is_some() && (strand_dir.is_some() || data.authored.main_world != Some(world_id)) {
                return Err("Select the regional main world and exactly one collision provider.".into());
            }
            let saved_map = if strand_main { None } else { data.world_document(source_id, &map).cloned() };
            drop(data);
            let mut loaded = tokio::task::spawn_blocking(move || {
                if let Some((directory,digest)) = mixed {
                    let (physics,live) = crate::world::regional_mixed_room::open(&directory,&digest)?;
                    let mut game=crate::state::SharedGameState::new();
                    game.room_id=world_id;
                    let mut room=WorldRuntime::from_parts(game,physics);
                    room.mixed_live=Some(live);
                    Ok(room)
                } else if strand_main {
                    // Legacy fixtures are isolated to specifically scoped tests.
                    #[cfg(test)]
                    if strand_dir.is_none() && (trial.is_some() || legacy_pilot) {
                        let file = match trial {
                            Some(bytes) => editor_documents::parse_strand_document(&bytes)?,
                            None => editor_documents::staging_strand_document()?,
                        };
                        let physics = crate::physics::PhysicsWorld::from_editor_document(file).map_err(|e| e.to_string())?;
                        let mut game = crate::state::SharedGameState::new();
                        game.room_id = world_id;
                        return Ok(WorldRuntime::from_parts(game, physics));
                    }
                    use rapier3d::prelude::{Group, InteractionGroups};
                    let groups = InteractionGroups::new(Group::GROUP_1,Group::GROUP_2);
                    let tag = crate::loose_surface::Surface::Dirt as u128;
                    let (doc,pack) = match strand_dir {
                        Some(dir) => crate::world::strand_live::LivePack::open(&dir,groups,tag)?,
                        None => crate::world::strand_live::LivePack::bundled(groups,tag)?,
                    };
                    let bytes = serde_json::to_vec(&doc).map_err(|e|e.to_string())?;
                    let file = editor_documents::parse_strand_document(&bytes)?;
                    let mut physics = crate::physics::PhysicsWorld::from_editor_document(file).map_err(|e|e.to_string())?;
                    let live = crate::world::strand_live::LiveRoom::install(pack,&mut physics)?;
                    let mut game = crate::state::SharedGameState::new();
                    game.room_id = world_id;
                    let mut room = WorldRuntime::from_parts(game,physics);
                    room.strand_live = Some(live);
                    Ok(room)
                } else if let Some(saved) = saved_map {
                    let file: crate::world::block_colliders::BlockColliderFile = serde_json::from_value(saved)
                        .map_err(|_| "Saved editor map is invalid. Restore the previous revision.".to_string())?;
                    if file.map_id!=map {return Err("Saved editor map ID does not match its environment.".into());}
                    let physics=crate::physics::PhysicsWorld::from_editor_document(file).map_err(|e|e.to_string())?;
                    let mut game=crate::state::SharedGameState::new();game.room_id=world_id;
                    Ok(WorldRuntime::from_parts(game,physics))
                }else{WorldRuntime::new(world_id, &map)}
            })
                .await
                .map_err(|_| "Could not load the world.")??;
            loaded.physics.set_tire_thermals(world.tire_thermals);
            // Mode-less rooms are public/shared or player-created Free Drive.
            // Entering one never installs the roof kit remembered from a match.
            // Explicit battle, practice and editor admissions retain their kits.
            loaded.physics.set_combat_allowed(world.mode.is_some() && !world.regional_flight_practice());
            if self.private_staging && world.is_staging_marina() {
                loaded.physics.install_construction_yard();
            }
            if loaded.mixed_live.as_ref().is_some_and(|live| live.walkable())
                || (!loaded.streamed_trial() && crate::hub::available(&world)) {
                loaded.enable_hub();
            }
            Arc::new(Mutex::new(loaded))
        };
        if let Some(mode) = world.mode {
            if mode.bucket() == 0 {
                let training = !self.alpha.lock().await.enforce_roles;
                let mut room = runtime.lock().await;
                if room.round.is_none() { room.configure_round_format(crate::alpha::MatchFormat::for_world(mode,world.max_players), training)?; }
            }
        }
        if world.is_garage_hub() {
            let definition = runtime.lock().await.quest_definition();
            if let Some(definition) = definition { self.bind_quest_world(world_id, &definition).await?; }
            let uri = runtime.lock().await.uri_definition();
            if let Some(uri) = uri { self.bind_uri_world(world_id, &uri).await?; }
        }
        // Build/validate the destination before releasing the original room.
        // operations serializes admission; physics continues while a map loads.
        self.leave_inner(player).await;
        self.runtimes
            .lock()
            .await
            .insert(world_id, Arc::clone(&runtime));
        let character = self.saved_character(player).await;
        let mut room = runtime.lock().await;
        // Physics may finish the round between matchmaking and this lock.
        if !restoring && room.round.as_ref().is_some_and(|r| r.phase == crate::ctf::CtfPhase::Ended) {
            return Err("This match has ended.".into());
        }
        let team = room.join(
            player,
            client.tx.clone(),
            client.frame.clone(),
            client.input.clone(),
            preferred,
            world.max_players,
        );
        if let Some(entity) = room.game.entities.get_mut(player) { entity.character = character.map(Arc::new); }
        {
            let mut clients = self.connections.lock().await;
            let connection = clients.get_mut(player).ok_or("The connection closed.")?;
            connection.world_id = Some(world_id);
            connection.team = team;
        }
        let _=client.tx.send(json!({"type":"world_changed","world":{"id":world_id,"name":world.name,"map":world.map,"team":team.as_str()}}).to_string());
        if !client.frame.compact() {let _=client.tx.send(json!({"type":"welcome","player_id":player,"room_id":world_id,"team":team.as_str(),"spawned":false}).to_string());}
        room.send_existing_configs(player,&client.tx);
        let _=client.tx.send(room.admission_map(player, team, client.frame.regional_land.load(std::sync::atomic::Ordering::Relaxed)));
        room.send_regional_state(player);
        Ok(json!({"world_id":world_id,"map":world.map,"staging_marina":world.is_staging_marina()}))
    }
    pub async fn saved_appearance(&self, player: &str, vehicle: &str) -> crate::alpha::appearance::HeroAppearance {
        let profile = self.connections.lock().await.get(player).and_then(|c|c.profile_id.clone());
        let data = self.data.lock().await;
        profile.and_then(|id|data.profiles.get(&id)).and_then(|p|p.progression.hero_loadouts.get(vehicle)).cloned().unwrap_or_default()
    }
    pub async fn saved_driver(&self, player: &str) -> crate::alpha::character::DriverAppearance {
        let profile = self.connections.lock().await.get(player).and_then(|c| c.profile_id.clone());
        let data = self.data.lock().await;
        profile.and_then(|id| data.profiles.get(&id)).and_then(|p| p.progression.equipped_character())
            .and_then(|choice| choice.driver_appearance()).unwrap_or_default()
    }
    pub async fn saved_character(&self, player: &str) -> Option<crate::alpha::character::PublicCharacterChoice> {
        let profile = self.connections.lock().await.get(player).and_then(|c| c.profile_id.clone());
        let data = self.data.lock().await;
        profile.and_then(|id| data.profiles.get(&id)).and_then(|p| p.progression.equipped_character())
            .and_then(|choice| choice.public_cosmetics())
    }
    #[cfg(test)]
    pub async fn spawn(&self, player: &str, map: &str, vehicle: &str) -> Result<(), String> {
        self.spawn_for_departure(player, map, vehicle, None).await
    }
    pub async fn spawn_for_departure(&self, player: &str, map: &str, vehicle: &str, departure: Option<&str>) -> Result<(), String> {
        self.spawn_with_ride(player, map, vehicle, departure, None).await
    }
    pub async fn spawn_with_ride(&self, player: &str, map: &str, vehicle: &str, departure: Option<&str>, ride: Option<&serde_json::Value>) -> Result<(), String> {
        self.spawn_from_garage(player, map, vehicle, departure, ride, GarageStart::Team).await
    }
    pub(crate) async fn spawn_request(&self, player: &str, request: &Value) -> Result<(), String> {
        let map = request["map"].as_str().unwrap_or_default();
        let vehicle = request["vehicle"].as_str().unwrap_or_default();
        let departure = request["garage_departure"].as_str();
        let Some(grid) = request.get("staging_grid") else {
            if self.private_staging && map == "binational_practice" && crate::hub::supports_vehicle(vehicle)
                && request["mode"] == "sandbox"
                && (matches!(request["garage_start"].as_str(), Some("home" | "continue"))
                    || (request.get("garage_start").is_none() && departure.is_some_and(|ticket| !ticket.is_empty())))
            {
                return self.spawn_from_garage(player, map, vehicle, departure, request.get("ride"),
                    GarageStart::Home { resume: request["garage_start"] == "continue" }).await;
            }
            return self.spawn_with_ride(player, map, vehicle, departure, request.get("ride")).await;
        };
        // A named diagnostic on a frozen installation. No coordinates or ride overrides.
        let site = match grid.as_str() {
            Some("point-loma") => SpawnSite::PointLoma,
            Some("palm-avenue-west") => SpawnSite::PalmAvenue { west: true },
            Some("palm-avenue-east") => SpawnSite::PalmAvenue { west: false },
            Some("palm-flyover-left") => SpawnSite::PalmFlyover { left: true },
            Some("palm-flyover-right") => SpawnSite::PalmFlyover { left: false },
            Some("palm-north-left") => SpawnSite::PalmNorth { left: true },
            Some("palm-north-straight") => SpawnSite::PalmNorth { left: false },
            Some("exit-5a-inside") => SpawnSite::Exit5a { inside: true },
            Some("exit-5a-outside") => SpawnSite::Exit5a { inside: false },
            _ => return Err("Invalid staging grid request.".into()),
        };
        if !self.private_staging
            || request["mode"].as_str() != Some("sandbox") || map != "binational_practice"
            || vehicle != "brz" || departure.is_none_or(str::is_empty)
            || request.as_object().is_none_or(|fields| fields.keys().any(|key|
                !matches!(key.as_str(), "type" | "map" | "mode" | "vehicle" | "garage_departure" | "staging_grid")))
        {
            return Err("Invalid staging grid request.".into());
        }
        self.spawn_from_garage(player, map, vehicle, departure, None, GarageStart::Grid(site)).await
    }
    async fn spawn_from_garage(&self, player: &str, map: &str, vehicle: &str, departure: Option<&str>,
        ride: Option<&Value>, start: GarageStart) -> Result<(), String> {
        let diagnostic = matches!(start, GarageStart::Grid(_));
        let map = installed_map_id(map);
        let _operation = self.operations.lock().await;
        let current = {
            let clients = self.connections.lock().await;
            let client = clients.get(player).ok_or("The connection closed.")?;
            if diagnostic && (client.staging_session.is_none() || client.profile_id.is_none() || client.world_id.is_none()) {
                return Err("Join the staging main world from a signed-in garage first.".into());
            }
            if matches!(start, GarageStart::Home { .. }) && vehicle != "brz"
                && (client.staging_session.as_deref().is_none_or(str::is_empty)
                    || client.profile_id.is_none() || client.world_id.is_none())
            {
                return Err("Choose your vehicle from the signed-in Garage first.".into());
            }
            if departure.is_some() && client.garage_departure.as_deref() != departure {
                return Err("This garage departure is no longer active.".into());
            }
            client.world_id
        };
        if let Some(world_id) = current {
            let data=self.data.lock().await;
            if diagnostic && (data.regional_entry() != Some(world_id) || data.authored.main_world != Some(world_id)
                || !data.worlds.get(&world_id).is_some_and(|w| w.mode.is_none() && w.map == map)) {
                return Err("The staging grid requires regional Free Drive as the main world.".into());
            }
            let matches=data.worlds.get(&world_id).is_some_and(|world|world.map==map ||
                (map=="streaming_endless_city" && world.mode.is_some_and(|m|m.bucket()==0) &&
                 crate::harbor::VARIANTS.contains(&world.map.as_str())));
            if !matches {
                return Err("Your joined world uses a different map. Leave that world before selecting another.".into());
            }
        } else {
            if !map_available(map, self.private_staging) {
                return Err("This map is unavailable.".into());
            }
            let mut data = self.data.lock().await;
            let world_id = if let Some(world) = data
                .worlds
                .values()
                .find(|world| world.mode.is_none() && world.owner_id.is_none() && world.map == map)
            {
                world.id
            } else {
                let world_id = data.next_world;
                data.next_world += 1;
                data.worlds.insert(
                    world_id,
                    World {
                        mode: None,
                        id: world_id,
                        tire_thermals: crate::tire_thermals::server_default(),
                        name: format!("Public {}", map.replace('_', " ")),
                        map: map.into(),
                        owner_id: None,
                        listed: true,
                        max_players: MAX_WORLD_PLAYERS,
                        password_hash: None,
                        invite_code: id(),
                    },
                );
                world_id
            };
            drop(data);
            self.join_inner(player, world_id, "", String::new()).await?;
        }
        self.validate_alpha_vehicle(player, vehicle).await?;
        let profile = self.actor(player).await.ok();
        let joined_world = self.connections.lock().await.get(player).and_then(|c| c.world_id);
        if let Some(world) = joined_world {
            if !self.participant_slot_available(world, profile.as_deref()).await {
                return Err("This round has reached its participant history limit. Wait for the next match.".into());
            }
        }
        let runtime = self.runtime(player).await?;
        let appearance = self.saved_appearance(player, vehicle).await;
        let driver = self.saved_driver(player).await;
        let character = self.saved_character(player).await;
        let revive_cooldown = self.revival_cooldown(player).await;
        let assigned = self.alpha.lock().await.members.get(player).filter(|m|Some(m.world)==joined_world).map(|m|m.hero.clone()).unwrap_or_default();
        let guard_ability=if assigned=="tank" || (assigned.is_empty() && vehicle=="tank") {"tank_barrier"}else{"guard_boost"};
        let [dive_cooldown,guard_cooldown,heal_cooldown]=if let Some(profile)=profile.as_deref() {
            self.revivals.lock().await.ability_cooldowns(profile,["dive_shield",guard_ability,"heal_pack"])
        } else {[0.0;3]};
        let (server_default, allow_ride, pallet_revision) = {
            let data = self.data.lock().await;
            let practice = joined_world.and_then(|id| data.worlds.get(&id))
                .is_some_and(|w| matches!(w.mode, None | Some(crate::alpha::Mode::Sandbox)));
            let pallet = joined_world.filter(|id| data.worlds.get(id).is_some_and(World::is_garage_hub))
                .and_then(|id| quests::pallet_revision(data.profiles.get(profile.as_deref()?)?, id))
                .map(str::to_owned);
            (data.vehicle_defaults.get(vehicle).cloned(), practice, pallet)
        };
        let mut room = runtime.lock().await;
        if room.round.as_ref().is_some_and(|r| r.phase == crate::ctf::CtfPhase::Ended) {
            return Err("This match has ended. Start another match to deploy.".into());
        }
        let initial=!room.physics.vehicles.contains_key(player);
        let practice = allow_ride && room.round.is_none();
        // Never apply a general practice build to a streamed room. The normal
        // regional home departure filters the chosen chassis settings below.
        // A generic spawn request must not let a signed-in Free Drive player
        // bypass the walk to their car. Named solo diagnostics stay separate.
        let start = if initial && practice && matches!(start, GarageStart::Team)
            && room.mixed_live.as_ref().is_some_and(|live| live.walkable())
            && current == Some(room.game.room_id) && profile.is_some() && character.is_some() {
            GarageStart::Home { resume: true }
        } else { start };
        let home_ride = ride;
        let ride = ride.filter(|_| practice && !room.streamed_trial());
        let server_default = if room.streamed_trial() { None } else { server_default };
        // A completely stock garage sends no ride object. Treat this exactly
        // like a build with no bottle, without changing fixed match loadouts.
        let no_bottle = initial && practice && !ride.is_some_and(|v| v.get("nitrous_bottle").and_then(serde_json::Value::as_bool) == Some(true))
            && crate::vehicle_setup::config_for_vehicle(vehicle).is_some_and(|c|
                !c.tracked && c.motion == crate::vehicle_state::MotionClass::Ground && c.resources.nos_seconds > 0.0);
        let stock_without_bottle = no_bottle && server_default.is_none() && ride.is_none();
        let config = if initial && (server_default.is_some() || ride.is_some()) {
            let mut c = crate::vehicle_setup::config_for_vehicle(vehicle).ok_or("Unknown vehicle.")?;
            if no_bottle { c.resources.nos_seconds = 0.0; }
            if let Some(patch) = server_default { c = crate::vehicle_tuning::validated_config(c, &patch)?; }
            if let Some(value) = ride { c = crate::vehicle_tuning::practice_ride(vehicle, c, value)?; }
            Some(c)
        } else { None };
        if let GarageStart::Grid(site) = start {
            if !initial || !practice || current != Some(room.game.room_id) || !room.game.clients.contains_key(player)
                || room.game.clients.len() != 1 || room.game.entities.len() != 1 || room.club.team_race.is_some()
            {
                return Err("The staging grid requires a fresh solo Free Drive departure.".into());
            }
            room.spawn_for_departure(player, vehicle, site)?;
        } else if let GarageStart::Home { resume } = start && practice && room.mixed_live.is_some()
            && current == Some(room.game.room_id) && room.game.clients.contains_key(player)
            && let Some(actor) = profile.as_deref()
        {
            let (site, copy) = {
                let data = self.data.lock().await;
                if data.regional_entry() == current && data.authored.main_world == current {
                    let driver = data.profile(actor)?;
                    if (self.player_accounts_enabled() || driver.account.is_some()) && !self.full_garage(player, driver) {
                        if vehicle != "brz" && !driver.progression.garage_vehicles().contains(vehicle) {
                            return Err("Choose a vehicle you own for Free Drive.".into());
                        }
                        for (field, kit) in [("air_preset", "air"), ("hydraulic_preset", "hydraulic")] {
                            if home_ride.is_some_and(|ride| ride.get(field).is_some_and(|v| !v.is_null()))
                                && !driver.progression.garage_suspension.get(vehicle).is_some_and(|set| set.contains(kit))
                            {
                                return Err("Choose a suspension kit owned by this car.".into());
                            }
                        }
                    }
                    (room.garage_site(&data, actor, vehicle, resume), Some(driver.progression.running_gear_copy(vehicle)))
                } else { (SpawnSite::Team, None) }
            };
            if let Some(copy) = copy && let Some(car) = room.physics.vehicles.get(player)
                && room.game.entities.get(player).and_then(|e| e.vehicle_id.as_deref()) == Some(vehicle)
            {
                let base = crate::vehicle_setup::config_for_vehicle(vehicle).ok_or("Unknown vehicle.")?;
                car.confirm_running_gear(copy, &crate::vehicle_tuning::regional_ride(base, home_ride)?)?;
            }
            room.spawn_with_home_ride(player, vehicle, site, home_ride)?;
            if initial && let Some(car) = room.physics.vehicles.get_mut(player) {
                car.tires.garage_copy = copy;
            }
        } else {
            room.spawn(player, vehicle)?;
        }
        // A stock practice spawn only changes resource capacity. Rebuilding the
        // same chassis here incorrectly applies the vehicle swap clearance test.
        let config = if stock_without_bottle {
            let car = room.physics.vehicles.get_mut(player).ok_or("Missing spawned vehicle")?;
            let previous = car.config.resources;
            car.config.resources.nos_seconds = 0.0;
            car.powertrain.reconfigure(previous, car.config.resources);
            Some(car.config)
        } else {
            if let Some(config) = config {
                room.physics.configure_vehicle_for_player(player,config)?;
                if let (Some(request), Some(car)) = (ride, room.physics.vehicles.get_mut(player)) {
                    crate::vehicle_tuning::apply_bottle_fill(car, request);
                }
            }
            config
        };
        // Apply once on a fresh free-drive spawn, including builds with no
        // ride payload. Keep fixed matches and stock diagnostics unchanged.
        let mut config = config;
        if initial && practice && !room.streamed_trial() && appearance.spoiler != "factory" {
            if let (Some(stock), Some(car)) = (crate::vehicle_setup::config_for_vehicle(vehicle),
                                                room.physics.vehicles.get_mut(player)) {
                let speed = appearance.wing_speed(vehicle, stock.max_speed, car.config.max_speed);
                if speed > car.config.max_speed {
                    car.config.max_speed = speed;
                    config = Some(car.config);
                }
            }
        }
        if let Some(config) = config {
            room.game.broadcast_vehicle_config_json(player,serde_json::json!({
                "type":"vehicle_config","data":crate::state::VehicleConfigPayload::new(player,config)
            }));
        }
        let loaded = pallet_revision.as_deref().is_some_and(|r| room.physics.map_revision() == Some(r));
        room.physics.set_delivery_pallet(player, loaded);
        room.physics.set_assigned_hero(player,&assigned);
        let retained_guard_cooldown=room.physics.guard_view(player).cooldown_s.max(guard_cooldown);
        let guard=room.physics.guard_boosts.entry(player.into()).or_default();
        guard.cooldown=retained_guard_cooldown;
        guard.dive_cooldown=guard.dive_cooldown.max(dive_cooldown);
        room.physics.support.ensure_cooldown(player,heal_cooldown);
        let round_id = room.round.as_ref().map(|round| round.match_id.clone());
        if let Some(lease) = self.take_downed_reconnect(player, room.game.room_id, round_id.as_deref()).await {
            lease.restore(&mut room, player)?;
        }
        if let Some(health) = room.physics.vehicle_health.get_mut(player) {
            health.revive_cooldown_s = health.revive_cooldown_s.max(revive_cooldown);
        }
        if let Some(entity)=room.game.entities.get_mut(player) { entity.appearance=appearance; entity.driver=Some(driver); entity.character=character.map(Arc::new); }
        self.checkpoint_spawn(&room).await;
        drop(room);
        self.maintain_matches_inner().await;
        self.publish().await;
        // A direct/manual spawn takes ownership; an animated departure awaits
        // the client's receipt so an unacknowledged vehicle can still be cleaned up.
        if departure.is_none() {
            if let Some(c) = self.connections.lock().await.get_mut(player) { c.garage_departure = None; }
        }
        Ok(())
    }
    pub async fn handle(&self, player: &str, value: Value) -> Result<Value, String> {
        let action = value
            .get("action")
            .and_then(Value::as_str)
            .ok_or("Choose a social action.")?;
        if matches!(action, "identify" | "account_register" | "account_login" | "account_logout") {
            return self.handle_identity(player, action, &value).await;
        }
        let _operation = self.operations.lock().await;
        if !self.connections.lock().await.contains_key(player) {
            return Err("The connection closed.".into());
        }
        if action == "regional_installation_get" {
            return self.regional_installation(player, &value).await;
        }
        if action == "staging_bus_ride" {
            return self.staging_bus_ride(player, &value).await;
        }
        if action == "regional_trolley_depart" {
            return self.depart_trolley(player, &value).await;
        }
        if matches!(action, "regional_teleport" | "regional_delivery") {
            return self.regional_teleport(player, &value).await;
        }
        // Chat does not serialize profiles, republish social views or touch physics.
        if action == "dispatch" { return self.handle_dispatch(player, &value).await; }
        if action == "roadside" {
            let runtime = self.runtime(player).await?;
            let mut room = runtime.lock().await;
            if value.get("world").and_then(Value::as_u64) != Some(room.game.room_id as u64) {
                return Err("The active world changed.".into());
            }
            let command = value.get("command").and_then(Value::as_str).unwrap_or("");
            if command == "right" {
                return room.right_vehicle(player, value["id"].as_str().unwrap_or_default());
            }
            if command == "right_status" && room.hub_walking(player) {
                let target = value["target"].as_str().ok_or("Select a nearby car.")?;
                return Ok(json!({"righting":room.righting_offer(player, Some(target))}));
            }
            return room.roadside(player, command);
        }
        if action == "semi_hitch" {
            let runtime = self.runtime(player).await?;
            let mut room = runtime.lock().await;
            let entity = room.game.entities.get(player).ok_or("Enter the driver's seat.")?;
            let model = entity.vehicle_id.as_deref();
            if value["world"].as_u64() != Some(room.game.room_id as u64)
                || !matches!(model, Some("stage-heavy-truck-01" | "stage-semi-truck-white-trailer"))
                || value["vehicle"].as_str() != model || room.round.is_some()
                || room.hub_walking(player) || room.game.bus_rides.contains_key(player)
                || !room.game.clients.contains_key(player)
            {
                return Err("Choose your current semi in Free Drive or practice.".into());
            }
            if entity.work.as_ref().is_some_and(|tool| tool.pose() != 0) {
                return Err("Close the cargo doors first.".into());
            }
            let command = value["command"].as_str().ok_or("Choose a hitch action.")?;
            let message = room.physics.semi_command(player, command)?;
            return Ok(json!({"message":message}));
        }
        if action == "hydraulics" {
            let runtime = self.runtime(player).await?;
            let mut room = runtime.lock().await;
            let command = value["command"].as_str().ok_or("Choose a hydraulic setting.")?;
            // A retained vehicle keeps its installed kit. Only a fresh practice
            // spawn can fit one. Do not accept a target player from the client.
            let current = room.game.entities.get(player).and_then(|e| e.vehicle_id.as_deref());
            if value["world"].as_u64() != Some(room.game.room_id as u64)
                || current.is_none() || value["vehicle"].as_str() != current
                || room.round.is_some() || room.streamed_trial() || room.hub_walking(player)
            {
                if command == "status" { return Ok(json!({"mode": null, "cooldown": 0})); }
                return Err("Choose your current practice vehicle.".into());
            }
            return room.physics.hydraulic_action(player, command);
        }
        if action == "trail_drive" {
            let runtime = self.runtime(player).await?;
            let mut room = runtime.lock().await;
            let id = room.game.entities.get(player).and_then(|e| e.vehicle_id.as_deref())
                .ok_or("Spawn your truck first.")?;
            if !matches!(id, "sierra" | "fortuner" | "landcruiser")
                || value.get("vehicle").and_then(Value::as_str) != Some(id) {
                return Err("Select your current off-road vehicle.".into());
            }
            if room.hub_walking(player) || room.game.bus_rides.contains_key(player) { return Err("Get back in the driver’s seat.".into()); }
            let requested = value.get("setting").map(|v| serde_json::from_value(v.clone()))
                .transpose().map_err(|_| "Invalid transfer case setting.")?;
            let setting = room.physics.trail_drive(player, requested)?;
            return Ok(json!({"setting":setting}));
        }
        if action == "pair_scenes_get" {
            return self.pair_scenes(player).await;
        }
        if action == "nearby_speech" {
            return self.nearby_speech(player, &value).await;
        }
        if matches!(action, "chat_send" | "chat_history") {
            return self.handle_chat(player, &value).await;
        }
        if matches!(action, "quest_get" | "quest_talk" | "quest_accept" | "quest_collect" | "quest_deliver" | "quest_cancel") {
            return self.handle_quest(player, action, &value).await;
        }
        if matches!(action, "haul_accept" | "haul_cancel") {
            return self.handle_marina_hauling(player, action, &value).await;
        }
        if matches!(action, "career_gig_select" | "career_daily_claim" | "career_trial_get"
            | "career_trial_start" | "career_trial_fix" | "career_trial_exit" | "career_trial_cancel") {
            return self.handle_career_jobs(player, action, &value).await;
        }
        if matches!(action, "team_race_get" | "team_race_join" | "team_race_leave" | "rookie_cup_join"
            | "rookie_cup_invite" | "rookie_cup_accept" | "rookie_cup_decline") {
            return self.handle_team_race(player, action, &value).await;
        }
        if matches!(action, "parking_get" | "parking_reserve" | "parking_return" | "parking_release" | "residence_grant" | "residence_revoke") {
            return self.handle_parking(player, action, &value).await;
        }
        if matches!(action, "uri_get" | "uri_talk" | "uri_accept" | "uri_cancel") {
            return self.handle_uri(player, action, &value).await;
        }
        let string = |key: &str| {
            value
                .get(key)
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string()
        };
        let result = match action {
            "residence_get" | "residence_move" => return self.personal_residence(player, action, &value).await,
            "garage_layout_get" | "garage_layout_save" => return self.personal_garage(player, action, &value).await,
            "garage_order" => {
                let receipt = self.place_garage_order(player, &value).await?;
                self.publish_for(Some(player)).await;
                return Ok(receipt);
            }
            "garage_build_claim" => {
                let receipt = self.claim_garage_build(player, &value).await?;
                self.publish_for(Some(player)).await;
                return Ok(receipt);
            }
            "garage_running_gear_save" => return self.save_running_gear(player, &value).await,
            "garage_suspension_buy" => {
                let receipt = self.buy_garage_suspension(player, &value).await?;
                self.publish_for(Some(player)).await;
                return Ok(receipt);
            }
            "character_create" | "character_create_styled" | "character_select" | "character_delete" | "character_voice_equip" => self.handle_character_slots(player, &value).await?,
            "roster_save" | "world_approve" | "world_set_main" => self.author(player, action, &value).await?,
            "mode_join" | "mode_cancel" | "mode_leave" | "hero_select" | "skin_redeem" | "skin_equip"
            | "hero_loadout_save" | "character_equip" | "character_haircut" | "character_outfit_save" | "character_outfit_delete"
            | "editor_apply" => self.handle_alpha(player, &value).await?,

            // These handlers reply directly or publish their own config/gameplay packet.
            "editor_vehicle_get" | "editor_vehicle_apply" | "editor_document_get" => return self.handle_alpha(player, &value).await,
            "career_history" | "career_match" => return self.handle_career(player, &value).await,
            "water_recovery" => {
                let runtime = self.runtime(player).await?;
                let mut room = runtime.lock().await;
                if room.round.is_some() || room.physics.combat_allowed() {
                    return Err("Early water recovery is available in free drive.".into());
                }
                let entity = room.game.entities.get(player).ok_or("Your vehicle is unavailable.")?;
                if value["world"].as_u64() != Some(room.game.room_id as u64)
                    || entity.vehicle_id.is_none() || value["vehicle"].as_str() != entity.vehicle_id.as_deref()
                    || room.hub_walking(player) {
                    return Err("Your vehicle or world changed.".into());
                }
                let health = room.physics.vehicle_health.get_mut(player).ok_or("Your vehicle is unavailable.")?;
                if !health.defeated || health.last_damage_kind != "water"
                    || value["damage_seq"].as_u64() != Some(u64::from(health.damage_seq))
                    || value["deaths"].as_u64() != Some(u64::from(health.deaths)) {
                    return Err("This water recovery has ended.".into());
                }
                // The next simulation tick checks support, water and occupancy.
                // An occupied return point leaves the wreck in the water.
                health.respawn_remaining_s = 0.;
                return Ok(json!({"queued":true}));
            }
            "vehicle_revive" => return self.handle_vehicle_revive(player, &value).await,
            // Gameplay snapshots already carry these effects; recasting the social lobby for each shot stalls unrelated peers.
            "vehicle_heal_pack" => return self.handle_vehicle_heal_pack(player, &value).await,
            "dive_shield" | "dps_guard_boost" | "tank_barrier" => return self.handle_vehicle_shield(player, action).await,
            "bridge_control" => {
                let runtime=self.runtime(player).await?;
                let mut room=runtime.lock().await;
                if !room.game.clients.contains_key(player){return Err("Connect before using the bridge.".into());}
                let tick=room.game.tick as u64;
                room.physics.operate_bridge(player,value.get("command").and_then(|c|c.as_str()).unwrap_or(""),tick)?;
                return Ok(json!({"bridge_updated":true}));
            }
            "tank_barrage" | "barrage" => {
                let runtime=self.runtime(player).await?;
                let mut room=runtime.lock().await;
                if !room.game.clients.contains_key(player) || !room.game.entities.get(player).is_some_and(|e|e.vehicle_id.is_some()) {
                    return Err("Deploy a vehicle before using Barrage.".into());
                }
                if room.round.as_ref().is_some_and(|r|r.phase!=crate::ctf::CtfPhase::Running) { return Err("Barrage is available during a live round.".into()); }
                room.physics.start_barrage(player)?;
                return Ok(json!({"activated":true}));
            }

            "radio_rate" => {
                let actor = self.actor(player).await?;
                let track = value["track"].as_str().ok_or("Missing track.")?;
                let vote = value["vote"].as_i64().ok_or("Missing rating.")?;
                let mut data = self.data.lock().await;
                data.profile(&actor)?;
                let previous = data.clone();
                data.radio.set(&actor, track, vote)?;
                drop(data);
                self.commit(previous).await?;
                self.publish().await;
                return Ok(json!({"track":track,"vote":vote}));
            }

            "harbor_romance" => {
                use crate::social::relationships::romance::{Op, Turn};
                let actor = self.actor(player).await?;
                let turn: Turn = serde_json::from_value(value).map_err(|_| "Invalid story request.")?;
                let mut data = self.data.lock().await;
                let profile = data.profile(&actor)?;
                if profile.active_character.as_ref() != Some(&turn.career) || !profile.characters.contains_key(&turn.career) {
                    return Err("Select the character who started this story.".into());
                }
                let op = turn.op;
                if op == Op::Open {
                    return data.relationships.romance(turn, timestamp());
                }
                let previous = data.clone();
                let result = data.relationships.romance(turn, timestamp())?;
                drop(data);
                self.commit(previous).await?;
                if op == Op::Equip { self.publish().await; } else { self.publish_for(Some(player)).await; }
                return Ok(result);
            }
            "harbor_contact" => {
                let actor = self.actor(player).await?;
                let request: crate::social::relationships::Request =
                    serde_json::from_value(value).map_err(|_| "Invalid contact request.")?;
                let mut data = self.data.lock().await;
                let profile = data.profile(&actor)?;
                if profile.active_character.as_ref() != Some(&request.career) || !profile.characters.contains_key(&request.career) {
                    return Err("Select the character who started this conversation.".into());
                }
                let personality = profile.progression.equipped_character().and_then(|c| c.personality()).unwrap_or("").to_owned();
                let previous = data.clone();
                let now = timestamp();
                let career = request.career.clone();
                let (outcome, shared) = data.relationships.act(request, &personality, now)?;
                let relationships = data.relationships.view(&career, now);
                drop(data);
                self.commit(previous).await?;
                if shared { self.publish().await; } else { self.publish_for(Some(player)).await; }
                return Ok(json!({"relationships": relationships, "outcome": outcome}));
            }
            "refresh" => {
                self.publish_for(Some(player)).await;
                return Ok(json!({}));
            }
            "world_create" => {
                let actor = self.actor(player).await?;
                let map = installed_map_id(&string("map")).to_owned();
                if !map_available(&map, self.private_staging) {
                    return Err("Choose an available map.".into());
                }
                let name = valid_name(&string("name"), 40)?;
                let capacity = value
                    .get("max_players")
                    .and_then(Value::as_u64)
                    .unwrap_or(10) as usize;
                if !(2..=MAX_WORLD_PLAYERS).contains(&capacity) {
                    return Err("World capacity must be between 2 and 10.".into());
                }
                let password = string("password");
                let hash = tokio::task::spawn_blocking(move || security::password_hash(&password))
                    .await
                    .map_err(|_| "Could not protect the world password.")??;
                let previous = self.data.lock().await.clone();
                let mut data = self.data.lock().await;
                if data.worlds.len() >= 256
                    || data
                        .worlds
                        .values()
                        .filter(|world| world.owner_id.as_deref() == Some(&actor))
                        .count()
                        >= 8
                {
                    return Err("The saved-world limit has been reached.".into());
                }
                let world_id = data.next_world;
                data.next_world += 1;
                data.worlds.insert(
                    world_id,
                    World {
                        mode: None,
                        id: world_id,
                        tire_thermals: value.get("tire_thermals").and_then(Value::as_bool).unwrap_or(false),
                        name,
                        map,
                        owner_id: Some(actor),
                        listed: value
                            .get("listed")
                            .and_then(Value::as_bool)
                            .unwrap_or(false),
                        max_players: capacity,
                        password_hash: hash,
                        invite_code: id(),
                    },
                );
                drop(data);
                self.commit(previous).await?;
                json!({"world_id":world_id})
            }
            "world_tire_thermals" => {
                let actor=self.actor(player).await?;
                let world_id=value.get("world_id").and_then(Value::as_u64).ok_or("Select a world.")? as usize;
                let enabled=value.get("enabled").and_then(Value::as_bool).ok_or("Choose on or off.")?;
                let mut data=self.data.lock().await;
                let world=data.worlds.get(&world_id).ok_or("Unknown world.")?;
                if !data.can_edit_world(world,&actor,self.staff.permissions(data.profile(&actor)?)) {return Err("Only the owner may change saved-world handling.".into());}
                if world.tire_thermals==enabled {return Ok(json!({"enabled":enabled}));}
                let previous=data.clone();
                data.authored.approved.remove(&world_id);
                data.record_tire_setting(world_id, enabled);
                drop(data);
                self.commit(previous).await?;
                let runtime=self.runtimes.lock().await.get(&world_id).cloned();
                if let Some(runtime)=runtime {runtime.lock().await.physics.set_tire_thermals(enabled);}
                json!({"enabled":enabled})
            }
            "staging_kayak_board" | "staging_kayak_leave" => self.change_kayak_seat(player, &value, action == "staging_kayak_board").await?,
            "staging_fleet_select" => self.select_staging_craft(player, &value).await?,
            "world_join" => {
                let _actor = self.actor(player).await?;
                let code = string("code").trim().to_ascii_lowercase();
                let world_id = value
                    .get("world_id")
                    .and_then(Value::as_u64)
                    .map(|v| v as usize)
                    .or_else(|| None);
                let world_id = if let Some(id) = world_id {
                    id
                } else {
                    self.data
                        .lock()
                        .await
                        .worlds
                        .values()
                        .find(|world| world.invite_code == code)
                        .map(|world| world.id)
                        .ok_or("That invite code is unavailable.")?
                };
                let ticket = value.get("garage_departure").and_then(Value::as_str);
                if ticket.is_some_and(|t| t.is_empty() || t.len() > 64 || !t.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')) {
                    return Err("Invalid garage departure.".into());
                }
                let already_permanent = self.connections.lock().await.get(player)
                    .is_some_and(|c| c.world_id == Some(world_id) && c.garage_departure.is_none());
                let mut joined = self.join_inner(player, world_id, &code, string("password")).await?;
                if let Some(c) = self.connections.lock().await.get_mut(player) {
                    c.garage_departure = ticket.filter(|_| !already_permanent).map(str::to_owned);
                    if ticket.is_some() { joined["garage_departure"] = json!(c.garage_departure); }
                }
                joined
            }
            "garage_departure_finish" => {
                self.actor(player).await?;
                let world_id = value.get("world_id").and_then(Value::as_u64).ok_or("Missing garage destination.")? as usize;
                let entered = value.get("entered").and_then(Value::as_bool).ok_or("Missing departure result.")?;
                let ticket = value.get("garage_departure").and_then(Value::as_str).ok_or("Missing garage departure.")?;
                let matched = {
                    let mut clients = self.connections.lock().await;
                    let c = clients.get_mut(player).ok_or("The connection closed.")?;
                    let owns = c.world_id == Some(world_id) && c.garage_departure.as_deref() == Some(ticket);
                    if owns && entered { c.garage_departure = None; }
                    owns
                };
                if matched && !entered { self.leave_inner(player).await; }
                json!({"released": matched && !entered})
            }
            "world_leave" => {
                self.leave_inner(player).await;
                json!({})
            }
            "world_invite_dismiss" => {
                let actor = self.actor(player).await?;
                let previous = self.data.lock().await.clone();
                self.data
                    .lock()
                    .await
                    .world_invites
                    .retain(|invite| invite.to != actor || invite.id != string("invite_id"));
                self.commit(previous).await?;
                json!({})
            }
            _ => {
                let actor = self.actor(player).await?;
                let clients = self.connections.lock().await;
                let current = clients.get(player).and_then(|client| client.world_id);
                let occupied: Vec<usize> = clients
                    .values()
                    .filter_map(|client| client.world_id)
                    .collect();
                drop(clients);
                let command: SocialAction =
                    serde_json::from_value(value).map_err(|_| "Invalid social action.")?;
                let previous = self.data.lock().await.clone();
                let result = self
                    .data
                    .lock()
                    .await
                    .apply_action(&actor, command, current, &occupied)?;
                self.commit(previous).await?;
                result
            }
        };
        self.publish().await;
        Ok(result)
    }
}

mod authoring;
mod garage;
mod regional_installation;
pub(crate) mod logan_trolley;
mod alpha_sessions;
mod editor_documents;
mod staging_marina;
mod career_trials;
mod team_race;
mod marina_hauling;
mod kayak_crew;
mod bus;
mod characters;
mod identity;
mod staging_sign_in;
mod matches;
mod revival;
mod rescue_rewards;
pub(crate) mod freight;
pub(crate) mod rideshare;
mod parking_rules;
mod parking_tow;
pub(crate) mod yard;
mod dispatch;
pub(crate) mod friend_transport;
mod guard;
mod support;
mod chat;
mod quests;
mod uri;
mod parking;
#[cfg(test)]
mod tests;
mod views;
