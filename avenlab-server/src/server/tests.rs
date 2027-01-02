use super::*;

mod garage;
mod retired_fleet;
mod parking;
mod kayak_crew;
mod bus;
mod alpine;
mod water_crossings;
mod geo_district;
mod regional;
mod times_square;
mod character_deletion;
mod haircut;
mod relationships;
mod radio;
mod rescue_rewards;
mod dispatch;
mod quests;
mod hub_characters;

fn server(active: usize, players: usize) -> Server {
    Server {
        private_staging: false,
        marina_collection_enabled: false,
        staff: Default::default(),
        operations: Mutex::new(()),
        accounts: None,
        staging_disconnects: Mutex::new(HashMap::new()),
        chat: Mutex::new(Default::default()),
        matches: Mutex::new(Default::default()),
        revivals: Mutex::new(Default::default()),
        alpha: Mutex::new(crate::alpha::AlphaState::disabled()),
        data: Mutex::new(SocialData::default()),
        connections: Mutex::new(HashMap::new()),
        runtimes: Mutex::new(HashMap::new()),
        path: std::env::temp_dir()
            .join(format!("avenlab-social-test-{}", id()))
            .join("social.json"),
        max_active_worlds: active,
        max_players: players,
    }
}
// These gameplay fixtures already have a live match; model its approved source as well.
pub(super) async fn approve_fixture_match(s: &Server, room: usize) {
    let mut data = s.data.lock().await;
    let mut source = data.worlds[&room].clone();
    source.id = room + 1;
    source.mode = None;
    let revision = id();
    data.authored.approved.insert(source.id, revision.clone());
    data.authored.match_sources.insert(room, (source.id, revision));
    data.worlds.insert(source.id, source);
}
async fn test_socket(server: &Server) -> (String, watch::Receiver<Option<String>>, crate::outbox::Receiver) {
    let player = id();
    let (tx, rx) = crate::outbox::channel();
    let (frame, _frame) = watch::channel(None);
    let (social, view) = watch::channel(None);
    let (input_tx, input) = watch::channel(None);
    server
        .register(
            player.clone(),
            Connection {
                tx,
                frame: frame.into(),
                social,
                input,
                input_tx,
                profile_id: None, staging_session: None,
                world_id: None, garage_departure: None,
                team: Team::Blue,
            },
        )
        .await
        .unwrap();
    (player, view, rx)
}
async fn client(server: &Server, name: &str) -> (String, Value, watch::Receiver<Option<String>>) {
    let (player, view, _rx) = test_socket(server).await;
    let result = server
        .handle(&player, json!({"action":"identify","name":name}))
        .await
        .unwrap();
    (player, result, view)
}
async fn world(server: &Server, player: &str, name: &str, password: &str, listed: bool) -> usize {
    server.handle(player,json!({"action":"world_create","name":name,"map":"road_precision","password":password,"listed":listed})).await.unwrap()["world_id"].as_u64().unwrap() as usize
}
fn portal_fixture(server: &Server, profile: &str) -> rusqlite::Connection {
    let db = rusqlite::Connection::open(server.path.with_extension("sqlite3")).unwrap();
    db.execute_batch("CREATE TABLE game_profiles(email TEXT PRIMARY KEY, profile_id TEXT UNIQUE);
        CREATE TABLE testers(email TEXT PRIMARY KEY, revoked INTEGER);
        CREATE TABLE sessions(digest TEXT PRIMARY KEY, email TEXT, expires INTEGER, login_protocol INTEGER DEFAULT 1);
        INSERT INTO testers VALUES ('tester',0);").unwrap();
    db.execute("INSERT INTO game_profiles VALUES ('tester',?1)",[profile]).unwrap();
    db
}
async fn cleanup(server: Server) {
    let _ = tokio::fs::remove_dir_all(server.path.parent().unwrap()).await;
}

#[tokio::test]
async fn account_survives_a_restart_with_named_characters_and_separate_careers() {
    use crate::alpha::career::{CareerMatch, CareerParticipant, CareerStats};
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    let (a, identity, _) = client(&s, "Player").await;
    let root = identity["profile_id"].as_str().unwrap();
    let create = |name:&str, style:&str, body:&str| json!({"action":"character_create","name":name,"style":style,"body":body});
    let select = |character_id:&str| json!({"action":"character_select","character_id":character_id});
    let history = json!({"action":"career_history"});
    let record = |key:&str, character:&str, owner:Option<String>, name:&str, kills:u64| CareerMatch {
        match_id:key.into(), world_id:1, mode:crate::alpha::Mode::Sandbox,
        map:"road_precision".into(), ended_at:timestamp(),
        participants:vec![CareerParticipant{profile_id:character.into(), account_profile_id:owner,
            name:name.into(), hero:"brz".into(), stats:CareerStats{kills,..Default::default()},..Default::default()}],
        ..Default::default()
    };
    s.persist_record(&record("legacy-road-run",root,None,"Player",4)).await.unwrap();
    let saved = s.handle(&a,create("  Left   Lane ","street","female")).await.unwrap();
    assert_eq!(saved["profile"]["active_character_id"], root);
    assert_eq!(saved["profile"]["name"], "Left Lane");
    assert_eq!(s.handle(&a,history.clone()).await.unwrap()["matches"][0]["match_id"], "legacy-road-run");
    assert!(s.handle(&a, create("Extra Guest","street","male")).await.is_err());
    let (b, _, _) = client(&s, "Another player").await;
    assert!(s.handle(&b, create("left lane","workshop","male")).await.unwrap_err().contains("already in use"));
    let account = s.handle(&a,json!({"action":"account_register","login":"restart_racer",
        "password":"a stable multi character passphrase","name":"Racer"})).await.unwrap();
    assert_eq!(account["profile_id"], root);
    let next = s.handle(&a, create("Track Fox","night-shift","male")).await.unwrap();
    let second = next["profile"]["active_character_id"].as_str().unwrap();
    assert_ne!(second,root);
    assert_eq!(next["profile"]["account_display_name"], "Racer");
    let renamed = s.handle(&a, json!({"action":"rename","name":"  Nightdriver  "})).await.unwrap();
    assert_eq!(renamed["account_display_name"], "Nightdriver");
    assert!(s.handle(&a, json!({"action":"rename","name":"bad\nname"})).await.is_err());
    assert_eq!(next["profile"]["progression"]["career"]["summary"]["sessions"],0);
    assert!(s.handle(&b,select(second)).await.is_err());
    assert!(s.handle(&a,json!({"action":"character_equip","character":{"id":"mara-vega","outfit":"shop-crew"}})).await.is_err());
    s.spawn(&a,"road_precision","brz").await.unwrap();
    assert!(s.handle(&a,select(root)).await.unwrap_err().contains("Leave your active world"));
    s.handle(&a,json!({"action":"world_leave"})).await.unwrap();
    let first = s.handle(&a,select(root)).await.unwrap();
    assert_eq!(first["profile"]["progression"]["career"]["summary"]["totals"]["kills"],4.0);
    s.persist_record(&record("late-track-result",second,Some(root.into()),"Track Fox",7)).await.unwrap();
    assert!(s.handle(&a,json!({"action":"career_match","match_id":"late-track-result"})).await.is_err());
    let second_view = s.handle(&a,select(second)).await.unwrap();
    assert_eq!(second_view["profile"]["progression"]["career"]["summary"]["totals"]["kills"],7.0);
    let matches = s.handle(&a,history).await.unwrap();
    assert!(matches["matches"].as_array().unwrap().iter().all(|row| row["match_id"] != "legacy-road-run"));
    let restarted = database::load_or_import(&s.path.with_extension("sqlite3"),&s.path).unwrap();
    assert_eq!(restarted.profiles[root].career_id(),second);
    assert_eq!(restarted.profiles[root].name, "Nightdriver");
    assert_eq!(restarted.profiles[root].display_name(), "Track Fox");
    assert_eq!(restarted.profiles[root].characters[root].name, "Left Lane");
    assert_eq!(restarted.profiles[root].characters[root].inactive.as_ref().unwrap().career.summary.totals.kills,4);
    let linked = s.staging_account(&json!({"action":"check","login":"restart_racer","password":"a stable multi character passphrase"})).await.unwrap();
    assert_eq!(linked, json!({"profile_id":root}));
    assert_eq!(s.data.lock().await.profiles[root].characters.len(), 2);
    cleanup(s).await;
}

#[tokio::test]
async fn creator_saves_the_preview_and_slot_together_and_restores_them_after_restart() {
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    let (player, account, _) = client(&s, "Creator").await;
    let owner = account["profile_id"].as_str().unwrap();
    let preview = json!({
        "id":"mara-vega", "identity":"female", "outfit":"shop-crew",
        "appearance":{"hair":"natural", "skin":"warm", "hair_color":"copper", "makeup":"berry", "face_shape":"vesper-soft-contour",
            "headwear":"none", "color":"#2c5066", "accent":"#a0e2d4", "personality":"racer"}
    });
    let create = |character: &Value| json!({"action":"character_create_styled","name":"Street Runner",
        "style":"street","body":"female","character":character,"voice_profile":"velvet","voice_pace":"relaxed"});
    for (field, value) in [("makeup", "unlisted"), ("personality", "friendly"), ("face_shape", "unlisted")] {
        let mut invalid = preview.clone();
        invalid["appearance"][field] = json!(value);
        assert!(s.handle(&player, create(&invalid)).await.is_err());
    }
    let mut wrong_rig = preview.clone();
    wrong_rig["id"] = json!("jules-okafor");
    assert!(s.handle(&player, create(&wrong_rig)).await.is_err());
    let mut wrong_voice = create(&preview);
    wrong_voice["voice_profile"] = json!("device-voice-uri");
    assert!(s.handle(&player, wrong_voice).await.is_err());
    let mut mismatched = create(&preview);
    mismatched["voice_profile"] = json!("grounded");
    assert!(s.handle(&player, mismatched).await.is_err());
    let mut wrong_pace = create(&preview);
    wrong_pace["voice_pace"] = json!(1.7);
    assert!(s.handle(&player, wrong_pace).await.is_err());
    assert!(s.data.lock().await.profiles[owner].characters.is_empty());

    let response = s.handle(&player, create(&preview)).await.unwrap();
    assert_eq!(response["profile"]["active_character_id"], owner);
    assert_eq!(response["profile"]["progression"]["character"], preview);
    assert_eq!(response["profile"]["characters"][0]["voice_profile"], "velvet");
    assert_eq!(response["profile"]["characters"][0]["voice_pace"], "relaxed");
    assert!(s.handle(&player, create(&preview)).await.is_err());
    let restored = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let saved = &restored.profiles[owner];
    assert_eq!(saved.characters.len(), 1);
    assert_eq!(saved.characters[owner].style, "street");
    assert_eq!(saved.characters[owner].voice_profile, Some(CharacterVoiceProfile::Velvet));
    assert_eq!(saved.characters[owner].voice_pace, Some(CharacterVoicePace::Relaxed));
    let old_slot: SavedCharacter = serde_json::from_value(json!({"name":"Legacy Driver","style":"street","voice_profile":"warm"})).unwrap();
    assert_eq!(old_slot.voice_profile, Some(CharacterVoiceProfile::Warm));
    assert_eq!(old_slot.voice_pace.unwrap_or_default(), CharacterVoicePace::Natural);
    assert_eq!(saved.player_view(true)["progression"]["character"], preview);
    cleanup(s).await;
}

#[tokio::test]
async fn wardrobe_equip_preserves_saved_character_traits() {
    let mut server = server(1, 4);
    server.accounts = Some(AccountAccess::default());
    let (player, _, _) = client(&server, "Wardrobe tester").await;
    let created = server.handle(&player, json!({"action":"character_create", "name":"Harbor Driver",
        "style":"street", "body":"female"})).await.unwrap();
    let mut borrowed = created["profile"]["progression"]["character"].clone();
    borrowed["identity"] = json!("nonbinary");
    borrowed["appearance"]["personality"] = json!("mechanic");
    borrowed["appearance"]["hair_color"] = json!("copper");
    let equip = |character: Value| json!({"action":"character_equip", "character":character});
    let mut stale = equip(borrowed.clone());
    stale["character_slot_id"] = json!("previous-career");
    assert!(server.handle(&player, stale).await.is_err());
    let mut current = equip(borrowed);
    current["character_slot_id"] = created["profile"]["active_character_id"].clone();
    let styled = server.handle(&player, current).await.unwrap();
    assert_eq!(styled["character"]["identity"], "female");
    assert_eq!(styled["character"]["appearance"]["personality"], "racer");
    assert_eq!(styled["character"]["appearance"]["hair_color"], "copper");

    let legacy = json!({"id":"mara-vega", "outfit":"dockwear"});
    let dressed = server.handle(&player, equip(legacy)).await.unwrap();
    assert_eq!(dressed["character"]["outfit"], "dockwear");
    assert_eq!(dressed["character"]["identity"], "female");
    assert_eq!(dressed["character"]["appearance"], styled["character"]["appearance"]);
    cleanup(server).await;
}

#[tokio::test]
async fn account_survives_a_restart_and_restores_the_same_character_and_outfit() {
    let mut server = server(3, 8);
    let (desktop, legacy, mut view) = client(&server, "River").await;
    let old_token = legacy["token"].as_str().unwrap();
    let profile_id = legacy["profile_id"].as_str().unwrap();
    let rook = json!({"id":"jules-okafor","outfit":"night-run","driver_id":"ae86-male"});
    server.handle(&desktop, json!({"action":"character_equip","character":rook})).await.unwrap();
    let database = server.path.with_extension("sqlite3");
    let migrated = database::load_or_import(&database,&server.path).unwrap();
    assert_eq!(migrated.profiles[profile_id].progression.character.as_ref().unwrap().id,"jules-okafor");
    server.accounts = Some(Default::default());

    let password = "a staging passphrase for test";
    let registered = server.handle(&desktop, json!({"action":"account_register","login":"River_7","password":password,"name":"River"})).await.unwrap();
    assert_eq!(registered["profile_id"], profile_id);
    let desktop_token = registered["token"].as_str().unwrap();
    server.handle(&desktop, json!({"action":"character_outfit_save","name":"Weekend","character":rook})).await.unwrap();
    let workwear = json!({"id":"jules-okafor","outfit":"race-crew","driver_id":"ae86-male",
        "appearance":{"hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original",
            "item_colors":{"race-crew:coat":{"color":"#223344"}}}});
    let equipped = server.handle(&desktop, json!({"action":"character_equip","character":workwear})).await.unwrap();
    assert_eq!(equipped["character"]["outfit"], "race-crew");
    let published = view.borrow_and_update().clone().unwrap();
    assert!(!published.contains("password_hash") && !published.contains(desktop_token) && !published.contains("river_7"));
    server.disconnect(&desktop).await;

    let legacy_bytes = std::fs::read(&server.path).unwrap();
    let restored = database::load_or_import(&database,&server.path).unwrap();
    assert_eq!(restored.server_id,migrated.server_id);
    assert_eq!(std::fs::read(&server.path).unwrap(), legacy_bytes, "the legacy source remains an import backup");
    *server.data.lock().await = restored;

    let (phone, guest, _) = client(&server, "Guest driver").await;
    assert_ne!(guest["profile_id"], profile_id);
    assert!(server.handle(&phone,json!({"action":"identify","token":old_token})).await.is_err());
    let denied = server.handle(&phone,json!({"action":"account_login","login":"RIVER_7","password":"a different wrong password"})).await.unwrap_err();
    assert_eq!(denied,crate::social::accounts::LOGIN_FAILED);
    let signed_in = server.handle(&phone,json!({"action":"account_login","login":"RIVER_7","password":password})).await.unwrap();
    assert_eq!(signed_in["profile_id"],profile_id);
    let phone_token = signed_in["token"].as_str().unwrap();
    assert_ne!(phone_token,desktop_token);
    {
        let data = server.data.lock().await;
        let profile = data.profile(profile_id).unwrap();
        assert!(profile.token_hash.is_empty());
        let account=profile.account.as_ref().unwrap();
        assert!(account.password_hash.starts_with("$argon2id$"));
        assert!(!account.password_hash.contains(password));
        assert_eq!(profile.progression.character.as_ref().unwrap().id,"jules-okafor");
        assert_eq!(profile.progression.character.as_ref().unwrap().driver_id.as_deref(),Some("ae86-male"));
        let appearance = serde_json::to_value(profile.progression.character.as_ref().unwrap()).unwrap();
        assert_eq!(appearance["outfit"], "race-crew");
        assert_eq!(appearance["appearance"]["item_colors"]["race-crew:coat"]["color"], "#223344");
        assert_eq!(profile.progression.character_outfits["Weekend"].outfit,"night-run");
    }
    server.handle(&phone,json!({"action":"account_logout","token":phone_token})).await.unwrap();
    assert!(server.handle(&phone,json!({"action":"identify","token":phone_token})).await.is_err());
    assert_eq!(server.handle(&phone,json!({"action":"identify","token":desktop_token})).await.unwrap()["profile_id"],profile_id);
    assert!(server.handle(&phone,json!({"action":"account_register","login":"River_7","password":password,"name":"Unrelated"})).await.is_err());
    assert_eq!(server.staging_account(&json!({"action":"check","login":"River_7","password":password})).await.unwrap(),
        json!({"profile_id":profile_id}));
    let mut staged = server.connections.lock().await[&phone].clone();
    staged.profile_id = None;
    server.disconnect(&phone).await;
    server.register("staged".into(), staged).await.unwrap();
    let digest = "a".repeat(64);
    let expires = timestamp() + 600;
    let db = portal_fixture(&server, profile_id);
    db.execute("INSERT INTO sessions VALUES (?1,'tester',?2,2)", rusqlite::params![digest,expires]).unwrap();
    let staged_tx = server.connections.lock().await["staged"].tx.clone();
    server.attach_staging_profile("staged", profile_id, crate::net::staging_now_ms(), expires, Some(&digest), false).await.unwrap();
    assert_eq!(server.connections.lock().await["staged"].profile_id.as_deref(), Some(profile_id));
    assert_eq!(server.data.lock().await.profiles[profile_id].progression.character.as_ref().unwrap().outfit, "race-crew");
    let issued = crate::net::staging_now_ms();
    server.staging_account(&json!({"action":"disconnect","profile_id":profile_id})).await.unwrap();
    assert_eq!(*staged_tx.failure().borrow(), Some(crate::outbox::CloseReason::SessionEnded));
    assert!(server.attach_staging_profile("staged", profile_id, issued, expires, Some(&digest), false).await.is_err());
    cleanup(server).await;
}

#[tokio::test]
async fn staging_reconnect_moves_the_same_live_session_only_on_request() {
    use crate::outbox::CloseReason::DuplicateTab;
    let mut s = alpha_server();
    s.accounts = Some(AccountAccess::default());
    let account = s.staging_account(&json!({"action":"register","name":"Tab driver",
        "login":"tab-driver","password":"a strong test-only passphrase"})).await.unwrap();
    let profile = account["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, profile);
    let expires = timestamp() + 3600;
    let grant = "a".repeat(64);
    let other = "b".repeat(64);
    for digest in [&grant, &other] {
        db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)", rusqlite::params![digest, expires]).unwrap();
    }
    let now = crate::net::staging_now_ms;
    let (old, _, _messages) = test_socket(&s).await;
    let (new, _, _messages2) = test_socket(&s).await;
    let old_tx = s.connections.lock().await[&old].tx.clone();
    s.attach_staging_profile(&old, profile, now(), expires, Some(&grant), false).await.unwrap();
    s.handle(&old, json!({"action":"character_create","name":"Tab racer","style":"night-shift","body":"female"})).await.unwrap();
    mode(&s, &old, "sandbox", "tank").await;
    s.spawn(&old, "road_precision", "tank").await.unwrap();
    let runtime = s.runtime(&old).await.unwrap();
    let world = s.connections.lock().await[&old].world_id;
    for (digest, takeover) in [(&grant, false), (&other, true)] {
        assert_eq!(s.attach_staging_profile(&new, profile, now(), expires, Some(digest), takeover).await, Err(DuplicateTab));
        assert_eq!(*old_tx.failure().borrow(), None);
        assert!(runtime.lock().await.physics.vehicles.contains_key(&old));
    }

    s.attach_staging_profile(&new, profile, now(), expires, Some(&grant), true).await.unwrap();
    assert_eq!(*old_tx.failure().borrow(), Some(DuplicateTab));
    assert!(!s.connections.lock().await.contains_key(&old));
    s.disconnect(&old).await; // A delayed close cannot release the new owner's reservation.
    assert_eq!(s.connections.lock().await[&new].world_id, world);
    assert!(runtime.lock().await.physics.vehicles.contains_key(&new));
    assert!(!runtime.lock().await.physics.vehicles.contains_key(&old));
    let (retry, _, _messages3) = test_socket(&s).await;
    assert_eq!(s.attach_staging_profile(&retry, profile, now(), expires, Some(&grant), false).await, Err(DuplicateTab));
    assert_eq!(s.connections.lock().await[&new].profile_id.as_deref(), Some(profile));
    cleanup(s).await;
}

#[tokio::test]
async fn staging_legacy_reconnect_requires_the_exact_unique_live_grant() {
    use crate::outbox::CloseReason::{DuplicateTab, SessionEnded};
    let mut s = alpha_server();
    s.accounts = Some(AccountAccess::default());
    let account = s.staging_account(&json!({"action":"register","name":"Legacy driver",
        "login":"legacy-driver","password":"a strong test-only passphrase"})).await.unwrap();
    let profile = account["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, profile);
    let expires = timestamp() + 3600;
    let grant = "a".repeat(64);
    let other = "b".repeat(64);
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,1)", rusqlite::params![grant, expires]).unwrap();
    let now = crate::net::staging_now_ms;
    let (old, _, _messages) = test_socket(&s).await;
    let (new, _, _messages2) = test_socket(&s).await;
    let old_tx = s.connections.lock().await[&old].tx.clone();
    s.attach_staging_profile(&old, profile, now(), expires, None, false).await.unwrap();
    assert_eq!(s.attach_staging_profile(&new, profile, now(), expires, None, false).await, Err(DuplicateTab));
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,1)", rusqlite::params![other, expires + 1]).unwrap();
    assert_eq!(s.attach_staging_profile(&new, profile, now(), expires + 1, None, true).await, Err(DuplicateTab));
    db.execute("UPDATE sessions SET expires=?1", [expires]).unwrap();
    assert_eq!(s.attach_staging_profile(&new, profile, now(), expires, None, true).await, Err(SessionEnded));
    assert_eq!(*old_tx.failure().borrow(), None);
    db.execute("DELETE FROM sessions WHERE digest=?1", [&other]).unwrap();
    s.attach_staging_profile(&new, profile, now(), expires, None, true).await.unwrap();
    assert_eq!(*old_tx.failure().borrow(), Some(DuplicateTab));
    assert_eq!(s.connections.lock().await[&new].staging_session.as_deref(), Some(grant.as_str()));
    cleanup(s).await;
}

#[tokio::test]
async fn staging_session_handoff_checkpoints_and_fences_old_connections() {
    use crate::outbox::CloseReason::{DuplicateTab, Replaced, SessionEnded};
    let mut s = alpha_server();
    s.accounts = Some(AccountAccess::default());
    let account = s.staging_account(&json!({"action":"register","name":"Session driver",
        "login":"session-tester","password":"a strong test-only passphrase"})).await.unwrap();
    let profile = account["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, profile);
    let expires = timestamp() + 3600;
    let (a, b, c) = ("a".repeat(64), "b".repeat(64), "c".repeat(64));
    let grant = |digest: &str, version: u8| db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,?3)",
        rusqlite::params![digest, expires, version]).unwrap();
    grant(&a, 1);
    let now = crate::net::staging_now_ms;
    let (old, _, _messages) = test_socket(&s).await;
    let (new, _, _messages2) = test_socket(&s).await;
    let (other, _, _messages3) = test_socket(&s).await;
    let old_tx = s.connections.lock().await[&old].tx.clone();
    // Pre-upgrade verifier, two indistinguishable legacy grants in the same second.
    grant(&c, 1);
    assert_eq!(s.attach_staging_profile(&old, profile, now(), expires, None, false).await, Err(SessionEnded));
    db.execute("DELETE FROM sessions WHERE digest=?1", [&c]).unwrap();
    s.attach_staging_profile(&old, profile, now(), expires, None, false).await.unwrap();
    assert_eq!(s.attach_staging_profile(&other, profile, now(), expires, Some(&a), false).await, Err(DuplicateTab));
    s.handle(&old, json!({"action":"character_create","name":"Original racer","style":"night-shift","body":"female"})).await.unwrap();
    mode(&s, &old, "sandbox", "tank").await;
    s.spawn(&old, "road_precision", "tank").await.unwrap();
    let runtime = s.runtime(&old).await.unwrap();
    let world_id = s.connections.lock().await[&old].world_id;
    // Emulate losing the new portal's bridge notification. The signed admission still wins.
    db.execute("DELETE FROM sessions", []).unwrap();
    grant(&b, 2);
    assert_eq!(s.attach_staging_profile(&other, profile, now(), expires, None, false).await, Err(SessionEnded));
    assert_eq!(s.attach_staging_profile(&other, profile, now(), expires, Some(&a), false).await, Err(Replaced));
    s.attach_staging_profile(&new, profile, now(), expires, Some(&b), false).await.unwrap();
    assert_eq!(*old_tx.failure().borrow(), Some(Replaced));
    assert_eq!(s.connections.lock().await[&new].world_id, world_id);
    assert!(runtime.lock().await.physics.vehicles.contains_key(&new));
    assert!(!runtime.lock().await.physics.vehicles.contains_key(&old));
    assert!(s.spawn(&old, "road_precision", "tank").await.is_err());
    s.disconnect(&old).await;
    assert!(runtime.lock().await.physics.vehicles.contains_key(&new));
    s.handle(&new, json!({"action":"mode_leave"})).await.unwrap();
    let write = |name: &str| json!({"action":"character_create","name":name,"style":"night-shift","body":"male"});
    assert!(s.handle(&old, write("Stale racer")).await.is_err());
    s.handle(&new, write("New racer")).await.unwrap();
    s.disconnect(&old).await;
    // Out-of-order callbacks from the displaced browser do not touch the latest owner.
    for action in ["session_changed", "disconnect"] {
        s.staging_account(&json!({"action":action,"profile_id":profile,"session_digest":a})).await.unwrap();
    }
    assert_eq!(s.connections.lock().await[&new].profile_id.as_deref(), Some(profile));
    assert_eq!(s.data.lock().await.profiles[profile].characters.len(), 2);
    assert_eq!(s.attach_staging_profile(&other, profile, now(), expires, Some(&b), false).await, Err(DuplicateTab));
    let new_tx = s.connections.lock().await[&new].tx.clone();
    db.execute("DELETE FROM sessions", []).unwrap();
    grant(&c, 2);
    // Normally the trusted login callback retires the old owner before a new socket is opened.
    // The winning proof can already be in flight when the callback reaches Rust.
    let issued_before_callback = now();
    s.staging_account(&json!({"action":"session_changed","profile_id":profile,"session_digest":c})).await.unwrap();
    assert_eq!(*new_tx.failure().borrow(), Some(Replaced));
    s.attach_staging_profile(&other, profile, issued_before_callback, expires, Some(&c), false).await.unwrap();
    let other_tx = s.connections.lock().await[&other].tx.clone();
    db.execute("DELETE FROM sessions", []).unwrap();
    // Missed revocation notification also retires an idle owner; current accounts remain intact.
    s.recheck_staging_sessions().await;
    assert_eq!(*other_tx.failure().borrow(), Some(SessionEnded));
    assert!(!s.connections.lock().await.contains_key(&other));
    let (after_logout, _, _messages4) = test_socket(&s).await;
    assert_eq!(s.attach_staging_profile(&after_logout, profile, now(), expires, Some(&c), false).await, Err(SessionEnded));
    cleanup(s).await;
}

#[tokio::test]
async fn staging_invite_upgrades_a_guest_without_replacing_the_profile() {
    let mut server = server(3, 8);
    let (desktop, guest, _) = client(&server, "Guest racer").await;
    let id = guest["profile_id"].as_str().unwrap();
    server.handle(&desktop, json!({"action":"character_equip",
        "character":{"id":"jules-okafor","outfit":"night-run","driver_id":"ae86-male"}})).await.unwrap();
    server.accounts = Some(Default::default());
    let response = server.staging_account(&json!({"action":"register","login":"driver@example.net",
        "password":"a new device recovery passphrase","name":"Guest driver","device_token":guest["token"]})).await.unwrap();
    assert_eq!(response["profile_id"], id);
    let data = server.data.lock().await;
    assert_eq!(data.profiles.len(), 1);
    assert_eq!(data.profiles[id].progression.character.as_ref().unwrap().outfit, "night-run");
    assert!(data.profiles[id].token_hash.is_empty());
    assert!(data.profiles[id].account.is_some());
    drop(data);
    let lookup = server.staging_account(&json!({
        "action": "recovery_profile", "login": "DRIVER@example.net"
    })).await.unwrap();
    assert_eq!(lookup["profile_id"], id);
    let old_token = server.data.lock().await.profiles.get_mut(id).unwrap()
        .account.as_mut().unwrap().issue();
    let old_password = "a new device recovery passphrase";
    let new_password = "a replacement staging passphrase";
    let previous_tx = server.connections.lock().await[&desktop].tx.clone();
    let issued = crate::net::staging_now_ms();
    server.staging_account(&json!({
        "action": "reset_password", "profile_id": id, "login": "driver@example.net",
        "password": new_password
    })).await.unwrap();
    assert_eq!(*previous_tx.failure().borrow(), Some(crate::outbox::CloseReason::SessionEnded));
    assert!(server.attach_staging_profile(&desktop, id, issued, timestamp()+600, None, false).await.is_err());
    let denied = server.staging_account(&json!({
        "action": "check", "login": "driver@example.net", "password": old_password
    })).await.unwrap_err();
    assert_eq!(denied, crate::social::accounts::LOGIN_FAILED);
    let signed_in = server.staging_account(&json!({
        "action": "check", "login": "driver@example.net", "password": new_password
    })).await.unwrap();
    assert_eq!(signed_in["profile_id"], id);
    let stored = database::load_or_import(&server.path.with_extension("sqlite3"), &server.path).unwrap();
    let profile = &stored.profiles[id];
    assert_eq!(profile.progression.character.as_ref().unwrap().outfit, "night-run");
    assert!(!profile.account.as_ref().unwrap().accepts(&crate::social::security::token_hash(&old_token)));
    cleanup(server).await;
}

#[tokio::test]
async fn anonymous_registration_is_bounded_without_waiting_for_control_plane() {
    let s = server(2, 10);
    let (identified, _, _) = client(&s, "Registered").await;
    let mut anonymous = s.connections.lock().await[&identified].clone();
    anonymous.profile_id = None;
    let operation = s.operations.lock().await;
    for i in 1..96 {
        tokio::time::timeout(std::time::Duration::from_secs(1),
            s.register(format!("anonymous-{i}"), anonymous.clone())).await.unwrap().unwrap();
    }
    assert!(s.register("excess".into(), anonymous).await.is_err());
    assert_eq!(s.connections.lock().await.len(), 96);
    drop(operation);
    cleanup(s).await;
}

#[tokio::test]
async fn anonymous_departure_does_not_rebuild_authenticated_social_views() {
    let s = server(2, 10);
    let (identified, _, _) = client(&s, "Registered").await;
    let mut anonymous = s.connections.lock().await[&identified].clone();
    anonymous.profile_id = None;
    s.register("anonymous".into(), anonymous).await.unwrap();
    // Publishing needs the data lock. An unrelated anonymous departure must not.
    let data = s.data.lock().await;
    tokio::time::timeout(std::time::Duration::from_secs(1), s.disconnect("anonymous")).await.unwrap();
    assert!(!s.connections.lock().await.contains_key("anonymous"));
    assert!(s.connections.lock().await.contains_key(&identified));
    drop(data);
    cleanup(s).await;
}

#[tokio::test]
async fn private_world_requires_both_authorized_discovery_and_password() {
    let server = server(2, 10);
    let (a, _, owner_view) = client(&server, "Host").await;
    let (b, _, guest_view) = client(&server, "Guest").await;
    let world = world(&server, &a, "Private course", "world-key", false).await;
    let code = server.data.lock().await.worlds[&world].invite_code.clone();
    let before: Value = serde_json::from_str(guest_view.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(before["data"]["worlds"].as_array().unwrap().len(), 0);
    assert!(
        server
            .handle(
                &b,
                json!({"action":"world_join","world_id":world,"password":"world-key"})
            )
            .await
            .is_err()
    );
    assert!(
        server
            .handle(
                &b,
                json!({"action":"world_join","code":code,"password":"wrong"})
            )
            .await
            .is_err()
    );
    assert_eq!(server.connections.lock().await[&b].world_id, None);
    server
        .handle(
            &b,
            json!({"action":"world_join","code":code,"password":"world-key"}),
        )
        .await
        .unwrap();
    assert_eq!(server.connections.lock().await[&b].world_id, Some(world));
    let view = owner_view.borrow().as_ref().unwrap().clone();
    assert!(!view.contains("password_hash"));
    assert!(!view.contains("world-key"));
    assert!(!view.contains("token_hash"));
    assert!(
        server
            .handle(&b, json!({"action":"world_rotate_code","world_id":world}))
            .await
            .is_err()
    );
    assert!(
        server
            .handle(&b, json!({"action":"world_delete","world_id":world}))
            .await
            .is_err()
    );
    cleanup(server).await;
}
#[tokio::test]
async fn budget_admission_is_atomic_and_empty_worlds_release_capacity() {
    let server = server(1, 10);
    let (a, _, _) = client(&server, "A").await;
    let (b, _, _) = client(&server, "B").await;
    let one = world(&server, &a, "One", "", true).await;
    let two = world(&server, &a, "Two", "", true).await;
    server
        .handle(&a, json!({"action":"world_join","world_id":one}))
        .await
        .unwrap();
    assert!(
        server
            .handle(&b, json!({"action":"world_join","world_id":two}))
            .await
            .is_err()
    );
    assert_eq!(server.connections.lock().await[&a].world_id, Some(one));
    assert_eq!(server.connections.lock().await[&b].world_id, None);
    // The sole occupant can move worlds without needing a second paid slot.
    server
        .handle(&a, json!({"action":"world_join","world_id":two}))
        .await
        .unwrap();
    assert_eq!(server.runtimes.lock().await.len(), 1);
    assert!(!server.runtimes.lock().await.contains_key(&one));
    server
        .handle(&a, json!({"action":"world_leave"}))
        .await
        .unwrap();
    assert!(server.runtimes.lock().await.is_empty());
    server
        .handle(&b, json!({"action":"world_join","world_id":one}))
        .await
        .unwrap();
    server.disconnect(&b).await;
    assert!(server.runtimes.lock().await.is_empty());
    cleanup(server).await;
}
#[tokio::test]
async fn global_player_limit_cannot_be_bypassed_by_creating_another_room() {
    let server = server(2, 1);
    let (a, _, _) = client(&server, "A").await;
    let (b, _, _) = client(&server, "B").await;
    let one = world(&server, &a, "One", "", true).await;
    let two = world(&server, &b, "Two", "", true).await;
    server
        .handle(&a, json!({"action":"world_join","world_id":one}))
        .await
        .unwrap();
    assert!(
        server
            .handle(&b, json!({"action":"world_join","world_id":two}))
            .await
            .is_err()
    );
    assert_eq!(server.runtimes.lock().await.len(), 1);
    cleanup(server).await;
}
#[tokio::test]
async fn profile_credentials_and_saved_worlds_survive_a_restart_without_plaintext_secrets() {
    let server = server(1, 10);
    let (a, identity, _) = client(&server, "Owner").await;
    let world = world(&server, &a, "Saved world", "secret-world", false).await;
    let bytes = tokio::fs::read_to_string(&server.path).await.unwrap();
    let token = identity["token"].as_str().unwrap();
    assert!(!bytes.contains(token));
    assert!(!bytes.contains("secret-world"));
    let mut restored = SocialData::load(&server.path).unwrap();
    assert!(restored.worlds.contains_key(&world));
    assert_eq!(
        restored.authenticate(Some(token), "Ignored").unwrap().0,
        identity["profile_id"].as_str().unwrap()
    );
    assert!(
        restored
            .authenticate(Some(&"f".repeat(64)), "Ignored")
            .is_err()
    );
    cleanup(server).await;
}

fn alpha_server() -> Server {
    let s = server(3, 12);
    s.alpha.try_lock().unwrap().enabled = true;
    // Matchmaking fixtures explicitly opt in the installed CTF worlds.
    {
        let mut data = s.data.try_lock().unwrap();
        for map in crate::harbor::quickplay_maps() {
            let id = data.next_world;
            data.next_world += 1;
            data.worlds.insert(id, World { id, map, name: "Test arena".into(), tire_thermals: false, mode: None,
                owner_id: None, listed: true, max_players: 10, password_hash: None, invite_code: String::new() });
            data.authored.approved.insert(id, crate::social::model::id());
        }
    }
    s
}
#[tokio::test]
async fn matchmaking_reserves_ten_unpicked_seats_and_locks_roles_only_after_selection() {
    let mut s = alpha_server(); s.max_active_worlds=1;
    let mut players = Vec::new();
    for index in 0..10 {
        let (player, _, _) = client(&s, &format!("Unpicked {index}")).await;
        let result = mode(&s, &player, "quickplay", "").await;
        assert_eq!(result["status"], "joined");
        assert_eq!(result["hero"], "");
        assert!(s.validate_alpha_vehicle(&player, "ae86").await.is_err());
        players.push(player);
    }
    let a = s.alpha.lock().await.clone();
    assert_eq!(a.members.values().filter(|m| m.team == Team::Red).count(), 5);
    assert_eq!(a.members.values().filter(|m| m.team == Team::Blue).count(), 5);
    assert!(a.members.values().all(|m| m.hero.is_empty()));
    let team = a.members[&players[0]].team;
    let same_team = players.iter().find(|p| *p != &players[0] && a.members[*p].team == team).unwrap();
    s.handle(&players[0], json!({"action":"hero_select","hero":"tank"})).await.unwrap();
    assert!(s.handle(same_team, json!({"action":"hero_select","hero":"tank"})).await.is_err());
    s.handle(same_team, json!({"action":"hero_select","hero":"cx30"})).await.unwrap();
    let (waiter, _, _) = client(&s, "Eleventh").await;
    assert_eq!(mode(&s, &waiter, "quickplay", "").await["status"], "queued");
    s.handle(&players[0], json!({"action":"mode_cancel"})).await.unwrap();
    s.maintain_alpha().await;
    assert!(s.alpha.lock().await.members[&waiter].hero.is_empty());
    assert_eq!(s.alpha.lock().await.members.len(), 10);
    cleanup(s).await;
}
#[tokio::test]
async fn back_can_clear_a_pick_without_releasing_its_seat_and_role() {
    let s = alpha_server();
    let (player, _, _) = client(&s, "Preview driver").await;
    let joined = mode(&s, &player, "quickplay", "").await;
    s.handle(&player, json!({"action":"hero_select","hero":"tank"})).await.unwrap();
    assert_eq!(s.alpha.lock().await.members[&player].hero, "tank");
    s.handle(&player, json!({"action":"hero_select","hero":""})).await.unwrap();
    assert_eq!(s.alpha.lock().await.members[&player].hero, "");
    assert_eq!(s.connections.lock().await[&player].world_id, Some(joined["world_id"].as_u64().unwrap() as usize));
    assert!(s.validate_alpha_vehicle(&player, "tank").await.is_err());
    s.handle(&player, json!({"action":"hero_select","hero":"brz"})).await.unwrap();
    assert!(s.validate_alpha_vehicle(&player, "brz").await.is_ok());
    let map = joined["map"].as_str().unwrap();
    s.spawn(&player, map, "brz").await.unwrap();
    assert!(s.handle(&player, json!({"action":"hero_select","hero":""})).await.is_err());
    assert_eq!(s.alpha.lock().await.members[&player].hero, "brz");
    cleanup(s).await;
}
#[tokio::test]
async fn sandbox_can_reserve_each_installed_editor_environment_without_preselecting_a_hero() {
    let s = alpha_server();
    let (player, _, _) = client(&s, "Map tester").await;
    for map in available_maps(s.private_staging) {
        let result = s.handle(&player, json!({"action":"mode_join","mode":"sandbox","hero":"","map":map})).await.unwrap();
        assert_eq!(result["status"], "joined");
        assert_eq!(result["map"], map.as_str());
        let world = result["world_id"].as_u64().unwrap() as usize;
        assert_eq!(s.data.lock().await.worlds[&world].map, map);
        assert!(s.alpha.lock().await.members[&player].hero.is_empty());
    }
    assert!(s.handle(&player, json!({"action":"hero_select","hero":"fake"})).await.is_err());
    cleanup(s).await;
}
async fn mode(server: &Server, player: &str, mode: &str, hero: &str) -> Value {
    server
        .handle(
            player,
            json!({"action":"mode_join","mode":mode,"hero":hero,"map":"road_precision"}),
        )
        .await
        .unwrap()
}
#[tokio::test]
async fn alpha_has_exactly_one_slot_per_category_and_fifo_admission() {
    let s = alpha_server();
    let (a, _, _) = client(&s, "A").await;
    let (b, _, _) = client(&s, "B").await;
    let (c, _, cv) = client(&s, "C").await;
    let (e, _, _) = client(&s, "Editor").await;
    assert_eq!(mode(&s, &a, "sandbox", "tank").await["status"], "joined");
    assert_eq!(
        mode(&s, &b, "sandbox", "cx30").await["status"],
        "queued"
    );
    assert_eq!(mode(&s, &c, "sandbox", "brz").await["status"], "queued");
    assert_eq!(mode(&s, &e, "editor", "brz").await["status"], "joined");
    let view: Value = serde_json::from_str(cv.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(view["data"]["alpha"]["queue"]["position"], 2);
    s.handle(&a, json!({"action":"mode_cancel"})).await.unwrap();
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&b].world_id.is_some());
    assert!(s.connections.lock().await[&c].world_id.is_none());
    s.handle(&b, json!({"action":"mode_cancel"})).await.unwrap();
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&c].world_id.is_some());
    assert_eq!(s.runtimes.lock().await.len(), 2);
    cleanup(s).await;
}
#[tokio::test]
async fn alpha_reconnect_reserves_then_restores_a_seat_and_expiry_promotes_queue() {
    let s = alpha_server();
    let (a, identity, _) = client(&s, "Reconnect").await;
    let (b, _, _) = client(&s, "Waiting").await;
    let original = mode(&s, &a, "sandbox", "cx30").await["world_id"].clone();
    mode(&s, &b, "sandbox", "brz").await;
    s.disconnect(&a).await;
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&b].world_id.is_none());
    assert_eq!(s.runtimes.lock().await.len(), 1);
    let (reconnected, _, _) = client(&s, "Temporary").await;
    s.handle(
        &reconnected,
        json!({"action":"identify","name":"Reconnect","token":identity["token"]}),
    )
    .await
    .unwrap();
    assert_eq!(
        s.connections.lock().await[&reconnected].world_id,
        Some(original.as_u64().unwrap() as usize)
    );
    assert_eq!(s.alpha.lock().await.members[&reconnected].hero, "cx30");
    s.disconnect(&reconnected).await;
    for reservation in s.alpha.lock().await.reservations.values_mut() {
        reservation.expires = timestamp() - 1;
    }
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&b].world_id.is_some());
    cleanup(s).await;
}
#[tokio::test]
async fn five_by_five_roles_respect_configured_match_budget_and_results_cannot_be_client_forged() {
    let mut s = alpha_server(); s.max_active_worlds=1;
    let mut players = Vec::new();
    let picks = [
        "tank", "tank", "ae86", "ae86", "brz", "brz", "cx30", "cx30", "camaro", "camaro",
    ];
    let mut world = 0;
    for (index, hero) in picks.iter().enumerate() {
        let (player, _, _) = client(&s, &format!("Player {index}")).await;
        let result = mode(&s, &player, "competitive", hero).await;
        assert_eq!(result["status"], "joined");
        world = result["world_id"].as_u64().unwrap() as usize;
        players.push(player);
    }
    let (waiter, _, _) = client(&s, "Casual").await;
    assert_eq!(
        mode(&s, &waiter, "quickplay", "brz").await["status"],
        "queued"
    );
    assert!(
        s.handle(&players[2], json!({"action":"hero_select","hero":"tank"}))
            .await
            .is_err()
    );
    assert!(s.validate_alpha_vehicle(&players[0], "brz").await.is_err());
    assert!(
        s.handle(&players[0], json!({"action":"award_xp","amount":1000000}))
            .await
            .is_err()
    );
    s.record_completed_match(world, Team::Red, "trusted-test-result")
        .await
        .unwrap();
    s.record_completed_match(world, Team::Red, "trusted-test-result")
        .await
        .unwrap();
    let data = s.data.lock().await;
    assert_eq!(data.completed_results.len(), 1);
    assert_eq!(
        data.profiles
            .values()
            .map(|p| p.progression.matches)
            .sum::<u32>(),
        10
    );
    assert_eq!(
        data.profiles
            .values()
            .map(|p| p.progression.competitive_wins)
            .sum::<u32>(),
        5
    );
    drop(data);
    let runtime = s.runtime(&players[0]).await.unwrap();
    assert_eq!(
        runtime
            .lock()
            .await
            .game
            .entities
            .values()
            .filter(|e| e.team == Team::Red)
            .count(),
        5
    );
    cleanup(s).await;
}
#[tokio::test]
async fn a_staging_editor_map_draft_keeps_scenery_and_spawns_the_selected_test_vehicle() {
    let s = alpha_server();
    let (editor, _, _) = client(&s, "Staging Editor").await;
    let (guest, _, _) = client(&s, "Ordinary Driver").await;
    mode(&s, &editor, "editor", "brz").await;
    mode(&s, &guest, "sandbox", "brz").await;
    let mut doc: Value = serde_json::from_str(include_str!("../assets/blocks/road_precision_colliders.json")).unwrap();
    let pieces: Vec<Value> = serde_json::from_str(include_str!("../../../frontend/src/worldBuilder/props/stagingScenery.json")).unwrap();
    let mut instances = Vec::new();
    for (index, kind) in ["prop", "tree", "industrial"].into_iter().enumerate() {
        let piece = pieces.iter().find(|piece| piece["kind"] == kind && piece["parts"].as_array().is_some_and(|parts| !parts.is_empty())).unwrap();
        instances.push(json!({
            "id":format!("staging-test-{index}"),"piece":piece["id"],"name":piece["label"],
            "position":[650.0 + index as f32 * 220.0,0.32,400.0],"size":piece["size"],
            "yaw":35.0,"color":"#688898","locked":false,"solid":true,"parts":piece["parts"],
        }));
    }
    let layout = doc["authored_layout"].as_object_mut().unwrap();
    layout.get_mut("objects").unwrap().as_array_mut().unwrap().extend(instances);
    let request = json!({"action":"editor_apply","test_vehicle":"stage-van","document":doc});
    let old = s.runtime(&editor).await.unwrap();
    assert!(s.apply_editor_document(&guest, &request, true).await.is_err());
    assert!(s.apply_editor_document(&editor, &request, false).await.is_err());
    assert!(Arc::ptr_eq(&old, &s.runtime(&editor).await.unwrap()));
    s.apply_editor_document(&editor, &request, true).await.unwrap();
    let runtime = s.runtime(&editor).await.unwrap();
    assert!(!Arc::ptr_eq(&old, &runtime));
    {
        let world = runtime.lock().await;
        assert_eq!(world.game.entities[&editor].vehicle_id.as_deref(), Some("stage-van"));
        assert_eq!(world.physics.vehicles[&editor].config.mass, 2750.0);
    }
    let tune = s.handle(&editor, json!({"action":"editor_vehicle_get"})).await.unwrap();
    assert_eq!(tune["vehicle"], "stage-van");
    let harbor: Value = serde_json::from_str(include_str!("../assets/blocks/harbor_loop_colliders.json")).unwrap();
    for id in ["stage-ah-64", "stage-iolla"] {
        let request = json!({"action":"editor_apply","test_vehicle":id,"document":harbor});
        assert!(s.apply_editor_document(&guest, &request, true).await.is_err());
        assert!(s.apply_editor_document(&editor, &request, false).await.is_err());
        s.apply_editor_document(&editor, &request, true).await.unwrap();
        let slot = s.runtime(&editor).await.unwrap();
        let room = slot.lock().await;
        assert_eq!(room.game.entities[&editor].vehicle_id.as_deref(), Some(id));
        assert!(!room.physics.combat_allowed());
        assert!(room.physics.vehicles[&editor].config.motion != crate::vehicle_state::MotionClass::Ground);
    }
    cleanup(s).await;
}


#[tokio::test]
async fn saved_staging_marina_adds_moorings_once_and_preserves_existing_edits() {
    let mut s = alpha_server();
    s.private_staging = true;
    s.ensure_staging_marina().await.unwrap();
    let fragment: Value = serde_json::from_str(include_str!("../assets/staging-marina-layout.json")).unwrap();
    let moorings = fragment["mooredObjects"].as_array().unwrap();
    assert!(moorings.len() >= 2);
    let edited_id = &moorings[0]["id"];
    let removed_id = &moorings[1]["id"];
    let world_id = {
        let mut data = s.data.lock().await;
        let id = data.worlds.values().find(|world| world.is_staging_marina()).unwrap().id;
        let document = data.authored.documents.get_mut(&id).unwrap();
        document.as_object_mut().unwrap().remove("staging_marina_moorings_revision");
        document["authored_layout"]["title"] = json!("Custom harbor layout");
        let objects = document["authored_layout"]["objects"].as_array_mut().unwrap();
        objects.retain(|object| &object["id"] == edited_id || !moorings.iter().any(|m| m["id"] == object["id"]));
        objects.iter_mut().find(|o| &o["id"] == edited_id).unwrap()["name"] = json!("Renamed by operator");
        id
    };
    s.private_staging = false;
    s.ensure_staging_marina().await.unwrap();
    assert!(s.data.lock().await.authored.documents[&world_id]["staging_marina_moorings_revision"].is_null());
    s.private_staging = true;
    s.ensure_staging_marina().await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    let document = &saved.authored.documents[&world_id];
    assert_eq!(document["authored_layout"]["title"], "Custom harbor layout");
    let objects = document["authored_layout"]["objects"].as_array().unwrap();
    for mooring in moorings {
        assert_eq!(objects.iter().filter(|o| o["id"] == mooring["id"]).count(), 1);
    }
    assert_eq!(objects.iter().find(|o| &o["id"] == edited_id).unwrap()["name"], "Renamed by operator");

    // Restart from the committed result with a subsequent operator removal.
    *s.data.lock().await = saved;
    s.data.lock().await.authored.documents.get_mut(&world_id).unwrap()["authored_layout"]["objects"]
        .as_array_mut().unwrap().retain(|o| &o["id"] != removed_id);
    s.ensure_staging_marina().await.unwrap();
    assert!(s.data.lock().await.authored.documents[&world_id]["authored_layout"]["objects"]
        .as_array().unwrap().iter().all(|o| &o["id"] != removed_id));
    cleanup(s).await;
}

#[tokio::test]
async fn editor_can_live_test_the_installed_regional_marinas() {
    let mut server = alpha_server();
    server.private_staging = true;
    let (player, _, _) = client(&server, "Marina Editor").await;
    let (guest, _, _) = client(&server, "Other Builder").await;
    mode(&server, &player, "editor", "brz").await;
    let atlas: Value = serde_json::from_str(include_str!("../assets/blocks/binational_practice_colliders.json")).unwrap();
    let original_count = atlas["authored_layout"]["objects"].as_array().unwrap().len();
    assert!(original_count > 2048, "this exercises the complete expanded installed world");
    let old = server.runtime(&player).await.unwrap();
    let full = json!({"action":"editor_apply","document":atlas});
    assert!(serde_json::to_vec(&full).unwrap().len() > 1024 * 1024);
    assert_eq!(server.apply_editor_document(&player, &full, true).await.unwrap_err(),
        "Editor request exceeds the 1 MiB transport budget.");
    let mut ordinary = atlas.clone();
    ordinary["authored_layout"]["objects"] = Value::Array((0..2049).map(|index| json!({
        "id":format!("ordinary-box-{index}"),"name":"Ordinary editor box","piece":"wall",
        "position":[0,0,0],"size":[1,1,1],"yaw":0,"color":"#808080","solid":true,"locked":false,
        "parts":[{"shape":"box","position":[0,0.5,0],"size":[1,1,1],"solid":true}]
    })).collect());
    let ordinary = json!({"action":"editor_apply","document":ordinary});
    assert!(serde_json::to_vec(&ordinary).unwrap().len() < 1024 * 1024);
    assert_eq!(server.apply_editor_document(&player, &ordinary, true).await.unwrap_err(),
        "Live editor tests allow up to 2048 authored pieces.");

    let mut edited = atlas.clone();
    let marina = edited["authored_layout"]["objects"].as_array_mut().unwrap().iter_mut()
        .find(|object| object["id"] == "bin-marina-sdyc-quay").unwrap();
    marina["name"] = json!("Edited Shelter Island waterfront walk");
    let upsert = marina.clone();
    let mut compact = edited.clone();
    compact["authored_layout"]["objects"] = json!([upsert]);
    let owned = server.handle(&player, json!({"action":"world_create","name":"Regional marina edits",
        "map":"binational_practice","listed":true})).await.unwrap()["world_id"].as_u64().unwrap() as usize;
    let foreign = server.handle(&guest, json!({"action":"world_create","name":"Other regional edits",
        "map":"binational_practice","listed":true})).await.unwrap()["world_id"].as_u64().unwrap() as usize;
    let request = json!({"action":"editor_apply","world_id":owned,"document":compact,
        "installed_base":{"map_id":"binational_practice",
            "sha256":super::editor_documents::compiled_base_sha256(),"remove":[]}});
    assert!(serde_json::to_vec(&request).unwrap().len() < 8192);
    assert!(server.apply_editor_document(&guest, &request, true).await.is_err(), "the editor slot is still required");
    assert_eq!(server.apply_editor_document(&player, &request, false).await.unwrap_err(),
        "These scenery pieces are available in private staging.");
    let mut other_target = request.clone();
    other_target["world_id"] = json!(foreign);
    assert_eq!(server.apply_editor_document(&player, &other_target, true).await.unwrap_err(),
        "You cannot save this draft to that world.");
    // The existing target-presence gate must run before patch resolution too.
    server.connections.lock().await.get_mut(&guest).unwrap().world_id = Some(owned);
    assert_eq!(server.apply_editor_document(&player, &request, true).await.unwrap_err(),
        "Save when the target world is empty.");
    server.connections.lock().await.get_mut(&guest).unwrap().world_id = None;
    let mut stale = request.clone();
    stale["installed_base"]["sha256"] = json!("0".repeat(64));
    assert!(server.apply_editor_document(&player, &stale, true).await.unwrap_err().contains("base changed"));
    let mut invalid = request.clone();
    invalid["document"]["cell"][0] = json!(32_001);
    assert_eq!(server.apply_editor_document(&player, &invalid, true).await.unwrap_err(),
        "Editor map exceeds the alpha geometry budget.");
    invalid = request.clone();
    invalid["document"]["map_id"] = json!("road_precision");
    invalid.as_object_mut().unwrap().remove("world_id");
    assert_eq!(server.apply_editor_document(&player, &invalid, true).await.unwrap_err(),
        "Installed editor base and document map IDs must match.");
    invalid = request.clone();
    invalid["document"]["authored_layout"]["objects"][0]["size"] = json!([0,1,1]);
    assert!(server.apply_editor_document(&player, &invalid, true).await.unwrap_err()
        .contains("Invalid authored piece transform"), "resolved objects still require normal geometry validation");
    assert!(Arc::ptr_eq(&old, &server.runtime(&player).await.unwrap()), "rejected requests cannot swap the live scene");
    assert!(!server.data.lock().await.authored.documents.contains_key(&owned));

    // Applying one marina edit installs the complete world, not a bounded test
    // slice. Persist the expanded production references, never the wire patch
    // or the later public physics fixture's synthetic mall identity.
    server.apply_editor_document(&player, &request, true).await.unwrap();
    let runtime = server.runtime(&player).await.unwrap();
    assert!(!Arc::ptr_eq(&old, &runtime));
    {
        let room = runtime.lock().await;
        let layout = room.physics.active_map_definition().unwrap().authored_layout.as_ref().unwrap();
        assert_eq!(layout.objects.len(), original_count);
        assert_eq!(layout.objects.iter().find(|object| object.id == "bin-marina-sdyc-quay").unwrap().name,
            "Edited Shelter Island waterfront walk");
        assert!(layout.objects.iter().any(|object| object.id.starts_with("south-bay-i805-")));
        assert!(layout.objects.iter().any(|object| object.id.starts_with("bay-bridge-")));
    }
    let loaded = server.handle(&player, json!({"action":"editor_document_get","world_id":owned,
        "map":"binational_practice"})).await.unwrap();
    assert_eq!(loaded["document"], edited);
    let saved = SocialData::load(&server.path).unwrap();
    assert_eq!(saved.authored.documents[&owned], edited);
    assert!(!saved.authored.documents.contains_key(&foreign));
    assert!(saved.saved_maps.is_empty(), "the patch does not replace the installed or global map");
    cleanup(server).await;
}

#[tokio::test]
async fn staging_marina_collection_preserves_a_removed_first_revision_boat() {
    let mut server = alpha_server();
    server.marina_collection_enabled = true;
    server.private_staging = true;
    server.ensure_staging_marina().await.unwrap();
    let fragment: Value = serde_json::from_str(include_str!("../assets/staging-marina-layout.json")).unwrap();
    let collection = fragment["collectionMoorings"].as_array().unwrap();
    assert_eq!(collection.len(), 8);
    let removed = "marina-moored-motor-yacht";
    let world_id = {
        let mut data = server.data.lock().await;
        let id = data.worlds.values().find(|world| world.is_staging_marina()).unwrap().id;
        let map = data.authored.documents.get_mut(&id).unwrap();
        map["staging_marina_moorings_revision"] = json!(1);
        map["authored_layout"]["objects"].as_array_mut().unwrap().retain(|object| {
            object["id"] != removed && !collection.iter().any(|boat| boat["id"] == object["id"])
        });
        id
    };
    server.ensure_staging_marina().await.unwrap();
    server.ensure_staging_marina().await.unwrap();
    let saved = SocialData::load(&server.path).unwrap();
    let map = &saved.authored.documents[&world_id];
    assert_eq!(map["staging_marina_moorings_revision"], 2);
    let objects = map["authored_layout"]["objects"].as_array().unwrap();
    assert!(objects.iter().all(|object| object["id"] != removed));
    for boat in collection {
        assert_eq!(objects.iter().filter(|object| object["id"] == boat["id"]).count(), 1);
    }
    cleanup(server).await;
}

#[tokio::test]
async fn staging_marina_unregistered_collection_has_no_solid_berths_or_launches() {
    let mut server = alpha_server();
    server.private_staging = true;
    server.marina_collection_enabled = false;
    server.ensure_staging_marina().await.unwrap();
    let world = server.data.lock().await.worlds.values().find(|world| world.is_staging_marina()).unwrap().id;
    let (player, _, _) = client(&server, "Fleet tester").await;
    server.handle(&player, json!({"action":"world_join","world_id":world})).await.unwrap();
    let fragment: Value = serde_json::from_str(include_str!("../assets/staging-marina-layout.json")).unwrap();
    for boat in fragment["collectionMoorings"].as_array().unwrap() {
        assert!(server.handle(&player, json!({"action":"staging_fleet_select","world_id":world,"vehicle":boat["piece"]})).await.is_err());
    }
    server.handle(&player, json!({"action":"staging_fleet_select","world_id":world,"vehicle":"stage-harbor-rib"})).await.unwrap();
    let map = server.data.lock().await.authored.documents[&world].clone();
    assert_eq!(map["staging_marina_moorings_revision"], 1);
    assert!(map["authored_layout"]["objects"].as_array().unwrap().iter().all(|row|
        !row["piece"].as_str().is_some_and(|id| id.starts_with("stage-marina-"))));
    server.marina_collection_enabled = true;
    server.ensure_staging_marina().await.unwrap();
    let mut active = server.data.lock().await.authored.documents[&world].clone();
    let rows = active["authored_layout"]["objects"].as_array_mut().unwrap();
    rows.retain(|row| row["piece"] != "stage-marina-blue-sail-dinghy");
    server.data.lock().await.authored.documents.insert(world, active.clone());
    server.marina_collection_enabled = false;
    server.ensure_staging_marina().await.unwrap();
    let held = server.data.lock().await.authored.documents[&world].clone();
    assert_eq!(held["authored_layout"]["objects"], map["authored_layout"]["objects"]);
    server.marina_collection_enabled = true;
    server.ensure_staging_marina().await.unwrap();
    assert_eq!(server.data.lock().await.authored.documents[&world], active);
    cleanup(server).await;
}

#[tokio::test]
async fn staging_regional_free_drive_launches_the_selected_aircraft_at_each_named_airport() {
    let mut server = alpha_server();
    server.private_staging = true;
    let (player, _, _) = client(&server, "Regional Pilot").await;
    let joined = server.handle(&player,json!({"action":"mode_join","mode":"sandbox",
        "map":"binational_practice","hero":"brz"})).await.unwrap();
    let id = joined["world_id"].as_u64().unwrap();
    let runtime = server.runtime(&player).await.unwrap();
    let launch = |vehicle:&str, strip:&str| json!({"action":"staging_fleet_select","world_id":id,
        "vehicle":vehicle,"runway_id":strip});
    assert!(server.handle(&player,launch("stage-harbor-rib","regional-runway-sdm")).await.is_err());
    assert!(server.handle(&player,launch("stage-southwest-737","missing-strip")).await.is_err());
    for airport in ["san","myf","sdm","tij"] {
        let strip = format!("regional-runway-{airport}");
        server.handle(&player,launch("stage-southwest-737",&strip)).await.unwrap();
        let room = runtime.lock().await;
        assert!(!room.physics.combat_allowed());
        let body = room.physics.vehicles[&player].body;
        let pos = room.physics.bodies[body].translation();
        let map = room.physics.active_map_definition().unwrap();
        let runway = map.authored_layout.as_ref().unwrap().objects.iter().find(|o| o.id == strip).unwrap();
        let [ax,az] = map.authored_anchor();
        let dx = pos.x-runway.position[0]-ax as f32*map.cell[0];
        let dz = pos.z-runway.position[2]-az as f32*map.cell[1];
        let (s,c)=runway.yaw.to_radians().sin_cos();
        assert!((dx*c-dz*s).abs()<0.1 && (dx*s+dz*c).abs()<runway.size[2]*0.5);
    }
    cleanup(server).await;
}

#[tokio::test]
async fn staging_shelter_island_rib_casts_off_and_returns_to_supported_road() {
    use rapier3d::prelude::Vector;
    let mut server = alpha_server();
    server.private_staging = true;
    server.marina_collection_enabled = true;
    let (player, _, _) = client(&server, "Marina Driver").await;
    let joined = server.handle(&player,json!({"action":"mode_join","mode":"sandbox",
        "map":"binational_practice","hero":"brz"})).await.unwrap();
    let id = joined["world_id"].as_u64().unwrap();
    let launch = |vehicle:&str| json!({"action":"staging_fleet_select","world_id":id,"vehicle":vehicle});
    assert!(server.handle(&player,launch("stage-container-ship")).await.is_err());
    assert!(server.handle(&player,launch("stage-iolla")).await.is_err());
    assert!(server.handle(&player,launch("stage-marina-tandem-wood-kayak")).await.is_err());
    assert!(server.handle(&player,launch("stage-tatra-815")).await.is_err());
    server.handle(&player,launch(crate::naval::REGIONAL_RIB)).await.unwrap();
    let runtime = server.runtime(&player).await.unwrap();
    {
        let mut room = runtime.lock().await;
        assert!(!room.physics.combat_allowed());
        let body = room.physics.vehicles[&player].body;
        let berth = *room.physics.bodies[body].position();
        let map = room.physics.active_map_definition().unwrap();
        let marker = map.authored_layout.as_ref().unwrap().objects.iter()
            .find(|o| o.id == crate::naval::REGIONAL_BERTH).unwrap();
        let [ax,az] = map.authored_anchor();
        assert!((berth.translation.x-marker.position[0]-ax as f32*map.cell[0]).abs()<0.05);
        assert!((berth.translation.z-marker.position[2]-az as f32*map.cell[1]).abs()<0.05);
        let bow = berth.rotation * Vector::z();
        let fuel = room.physics.vehicles[&player].powertrain.fuel_liters;
        let mut packet:crate::state::InputPacket=serde_json::from_value(json!({
            "type":"input","seq":0,"dt":0.0167,"throttle":0,"steer":0,
            "brake":0,"handbrake":0,"vehicleMask":1,"playerMask":0
        })).unwrap();
        for i in 0..480 {
            packet.seq+=1;
            packet.throttle=if i<120 { 0.0 } else { 1.0 };
            room.physics.apply_player_input_packet(&player,&packet);
            room.physics.step(crate::physics::SIMULATION_DT);
        }
        let vessel = &room.physics.bodies[body];
        let underway = *vessel.translation();
        assert!((underway-berth.translation.vector).dot(&bow)>4.0);
        assert!((underway.y-berth.translation.y).abs()<0.6);
        assert!((vessel.rotation()*Vector::y()).y>0.9);
        assert!(room.physics.vehicles[&player].powertrain.fuel_liters<fuel);
        room.physics.recover_vehicle_for_player(&player).unwrap();
        assert_eq!(*room.physics.bodies[body].position(),berth);
        // The ordinary vehicle picker must not leave a road car in the slip.
        room.physics.change_vehicle_for_player(&player,"brz").unwrap();
        assert_eq!(room.physics.wheels[&body].len(),4);
        assert!((*room.physics.bodies[body].translation()-berth.translation.vector).xz().norm()>10.0);
    }
    cleanup(server).await;
}

#[tokio::test]
async fn staging_marina_is_saved_and_switches_all_craft_without_rejoining() {
    let mut s = alpha_server();
    s.marina_collection_enabled = true;
    s.ensure_staging_marina().await.unwrap();
    assert!(!s.data.lock().await.worlds.values().any(World::is_staging_marina));
    s.private_staging = true;
    s.ensure_staging_marina().await.unwrap();
    s.ensure_staging_marina().await.unwrap();
    let saved = SocialData::load(&s.path).unwrap();
    let worlds: Vec<_> = saved.worlds.values().filter(|world| world.is_staging_marina()).collect();
    assert_eq!(worlds.len(), 1);
    let world = worlds[0].id;
    assert!(saved.authored.documents[&world]["authored_layout"]["objects"].as_array().unwrap()
        .iter().any(|piece| piece["id"] == "flight-test-runway"));
    let (player, _, view) = client(&s, "Fleet Tester").await;
    let worlds = serde_json::from_str::<Value>(view.borrow().as_ref().unwrap()).unwrap();
    assert!(worlds["data"]["worlds"].as_array().unwrap().iter().any(|info| {
        info["id"] == world && info["staging_marina"] == true && info["can_edit"] == false
    }));
    let unrelated = s.handle(&player, json!({"action":"world_create","name":STAGING_MARINA_NAME,"map":"harbor_loop","listed":true}))
        .await.unwrap()["world_id"].as_u64().unwrap();
    s.handle(&player, json!({"action":"world_join","world_id":unrelated})).await.unwrap();
    assert!(s.handle(&player, json!({"action":"staging_fleet_select","world_id":unrelated,"vehicle":"stage-iolla"})).await.is_err());
    let joined = s.handle(&player, json!({"action":"world_join","world_id":world})).await.unwrap();
    assert_eq!(joined["staging_marina"], true);
    let room = s.runtime(&player).await.unwrap();
    let profiles: Vec<Value> = serde_json::from_str(include_str!("../assets/staging-air-water-controls.json")).unwrap();
    let mut first_handle = None;
    for profile in profiles {
        let craft = profile["id"].as_str().unwrap();
        let result = s.handle(&player, json!({"action":"staging_fleet_select","world_id":world,"vehicle":craft}))
            .await.unwrap_or_else(|error| panic!("{craft}: {error}"));
        assert_eq!(result["vehicle"], craft);
        assert!(Arc::ptr_eq(&room, &s.runtime(&player).await.unwrap()));
        let mut runtime = room.lock().await;
        assert!(!runtime.physics.combat_allowed());
        assert_eq!(runtime.game.room_id, world);
        assert_eq!(runtime.game.entities[&player].vehicle_id.as_deref(), Some(craft));
        let handle = runtime.physics.vehicles[&player].body;
        assert_eq!(handle, *first_handle.get_or_insert(handle));
        assert_eq!(*runtime.physics.bodies[handle].linvel(), rapier3d::prelude::Vector::zeros());
        let expected_x = match profile["motion"].as_str().unwrap() {
            "plane" => 1090.0,
            "helicopter" => -450.0,
            _ => 420.0,
        };
        assert_eq!(runtime.physics.bodies[handle].translation().x, expected_x);
        runtime.physics.bodies[handle].set_linvel(rapier3d::prelude::Vector::repeat(5.0), true);
    }
    assert!(s.handle(&player, json!({"action":"staging_fleet_select","world_id":world,"vehicle":"stage-unknown"})).await.is_err());
    assert_eq!(room.lock().await.game.entities[&player].vehicle_id.as_deref(), Some("stage-uss-zumwalt"));
    s.private_staging = false;
    assert!(s.handle(&player, json!({"action":"staging_fleet_select","world_id":world,"vehicle":"stage-iolla"})).await.is_err());
    assert!(s.handle(&player, json!({"action":"world_join","world_id":world})).await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn live_editor_only_swaps_its_own_world_and_rejects_an_invalid_draft() {
    let s = alpha_server();
    let (e, _, _) = client(&s, "Editor").await;
    let (p, _, _) = client(&s, "Practice").await;
    mode(&s, &e, "editor", "brz").await;
    mode(&s, &p, "sandbox", "brz").await;
    let old = s.runtime(&e).await.unwrap();
    let practice = s.runtime(&p).await.unwrap();
    let doc: Value = serde_json::from_str(include_str!(
        "../assets/blocks/road_precision_colliders.json"
    ))
    .unwrap();
    assert!(
        s.handle(&p, json!({"action":"editor_apply","document":doc}))
            .await
            .is_err()
    );
    let mut invalid = doc.clone();
    invalid["cell"] = json!([0, 100]);
    assert!(
        s.handle(&e, json!({"action":"editor_apply","document":invalid}))
            .await
            .is_err()
    );
    assert!(Arc::ptr_eq(&old, &s.runtime(&e).await.unwrap()));
    s.handle(&e, json!({"action":"editor_apply","document":doc}))
        .await
        .unwrap();
    assert!(s.data.lock().await.saved_maps.is_empty(), "preview must not publish a global map");
    let mine = world(&s, &e, "My personal build", "", true).await;
    let theirs = world(&s, &p, "Another builder", "", true).await;
    assert!(s.handle(&e, json!({"action":"editor_apply","world_id":theirs,"document":doc})).await.is_err());
    s.data.lock().await.authored.approved.insert(mine, id());
    s.handle(&e, json!({"action":"editor_apply","world_id":mine,"document":doc})).await.unwrap();
    let loaded = s.handle(&e, json!({"action":"editor_document_get","world_id":mine,"map":"road_precision"})).await.unwrap();
    assert_eq!(loaded["document"], doc);
    {
        let data = s.data.lock().await;
        assert!(!data.authored.approved.contains_key(&mine));
        assert!(!data.authored.documents.contains_key(&theirs));
        assert!(data.saved_maps.is_empty());
    }
    assert!(!Arc::ptr_eq(&old, &s.runtime(&e).await.unwrap()));
    assert!(Arc::ptr_eq(&practice, &s.runtime(&p).await.unwrap()));
    assert_eq!(
        s.runtime(&e)
            .await
            .unwrap()
            .lock()
            .await
            .physics
            .vehicles
            .len(),
        1
    );
    cleanup(s).await;
}

#[tokio::test]
async fn flex_testing_allows_any_combination_and_cannot_grant_competitive_rewards() {
    let s = alpha_server();
    s.alpha.lock().await.enforce_roles = false;
    let mut world = 0;
    for index in 0..10 {
        let (player, _, _) = client(&s, &format!("Flex {index}")).await;
        let result = mode(&s, &player, "competitive", "ae86").await;
        assert_eq!(result["status"], "joined");
        world = result["world_id"].as_u64().unwrap() as usize;
    }
    assert!(
        s.record_completed_match(world, Team::Red, "flex-result")
            .await
            .is_err()
    );
    assert!(
        s.data
            .lock()
            .await
            .profiles
            .values()
            .all(|p| p.progression.matches == 0)
    );
    cleanup(s).await;
}

#[tokio::test]
async fn chat_derives_identity_and_team_audience_and_drops_unloaded_world_history() {
    let s = server(3, 12);
    let (a, identity, _) = client(&s, "Driver A").await;
    let (b, _, _) = client(&s, "Driver B").await;
    let (c, _, _) = client(&s, "Driver C").await;
    let (d, _, _) = client(&s, "Other world").await;
    assert!(s.handle(&a, json!({"action":"chat_send","channel":"team","text":"hello"})).await.is_err());
    assert!(s.handle("unknown", json!({"action":"chat_history","channel":"lobby"})).await.is_err());
    let one = world(&s, &a, "One", "", true).await;
    let two = world(&s, &d, "Two", "", true).await;
    for player in [&a,&b,&c] { s.handle(player,json!({"action":"world_join","world_id":one})).await.unwrap(); }
    s.handle(&d,json!({"action":"world_join","world_id":two})).await.unwrap();
    let a_team = s.connections.lock().await[&a].team;
    s.connections.lock().await.get_mut(&c).unwrap().team = a_team;
    s.connections.lock().await.get_mut(&b).unwrap().team = if a_team == Team::Red {Team::Blue} else {Team::Red};
    let sent = s.handle(&a,json!({"action":"chat_send","channel":"team","text":"  TEAM SECRET  ","author_id":"forged","name":"Forged"})).await.unwrap();
    assert_eq!(sent["message"]["name"],"Driver A");
    assert_eq!(sent["message"]["author_id"],identity["profile_id"]);
    assert_eq!(sent["message"]["text"],"TEAM SECRET");
    for (player,count) in [(&c,1),(&b,0),(&d,0)] {
        let history=s.handle(player,json!({"action":"chat_history","channel":"team","world_id":one,"team":a_team.as_str()})).await.unwrap();
        assert_eq!(history["messages"].as_array().unwrap().len(),count);
    }
    assert!(s.handle(&a,json!({"action":"chat_send","channel":"lobby","text":"x".repeat(281)})).await.is_err());
    assert!(s.handle(&a,json!({"action":"chat_send","channel":"lobby","text":"\n\t"})).await.is_err());
    s.handle(&a,json!({"action":"chat_send","channel":"lobby","text":"<b>plain text</b>"})).await.unwrap();
    assert_eq!(s.handle(&d,json!({"action":"chat_history","channel":"lobby"})).await.unwrap()["messages"].as_array().unwrap().len(),1);
    s.handle(&a,json!({"action":"chat_send","channel":"lobby","text":"third"})).await.unwrap();
    assert!(s.handle(&a,json!({"action":"chat_send","channel":"lobby","text":"fourth"})).await.is_err());
    assert!(!serde_json::to_string(&*s.data.lock().await).unwrap().contains("TEAM SECRET"));
    for player in [&a,&b,&c] { s.handle(player,json!({"action":"world_leave"})).await.unwrap(); }
    s.handle(&a,json!({"action":"world_join","world_id":one})).await.unwrap();
    assert!(s.handle(&a,json!({"action":"chat_history","channel":"team"})).await.unwrap()["messages"].as_array().unwrap().is_empty());
    cleanup(s).await;
}

#[tokio::test]
async fn editor_tuning_is_isolated_validated_and_survives_environment_apply() {
    let s = alpha_server();
    let (e, _, _) = client(&s,"Tuner").await;
    let (p, _, _) = client(&s,"Practice").await;
    mode(&s,&e,"editor","brz").await;
    mode(&s,&p,"sandbox","brz").await;
    let runtime=s.runtime(&e).await.unwrap();
    runtime.lock().await.spawn(&e,"brz").unwrap();
    assert!(s.handle(&p,json!({"action":"editor_vehicle_apply","tuning":{"mass":1600}})).await.is_err());
    let factory=s.handle(&e,json!({"action":"editor_vehicle_get"})).await.unwrap();
    let old_mass=factory["current"]["mass"].as_f64().unwrap();
    assert!(s.handle(&e,json!({"action":"editor_vehicle_apply","tuning":{"mass":0}})).await.is_err());
    assert_eq!(runtime.lock().await.physics.vehicles[&e].config.mass as f64,old_mass);
    s.handle(&e,json!({"action":"editor_vehicle_apply","tuning":{"mass":1600}})).await.unwrap();
    {
        let room=runtime.lock().await;
        let v=&room.physics.vehicles[&e];
        assert_eq!(v.config.mass,1600.0);
        assert!((room.physics.bodies[v.body].mass()-1600.0).abs()<0.1);
    }
    let doc:Value=serde_json::from_str(include_str!("../assets/blocks/road_jump_lab_colliders.json")).unwrap();
    s.handle(&e,json!({"action":"editor_apply","document":doc})).await.unwrap();
    let room=s.runtime(&e).await.unwrap();
    assert_eq!(room.lock().await.physics.active_map_id(),Some("road_jump_lab"));
    assert_eq!(room.lock().await.physics.vehicles[&e].config.mass,1600.0);
    assert_eq!(s.data.lock().await.worlds[&s.alpha.lock().await.members[&e].world].map,"road_jump_lab");
    cleanup(s).await;
}

#[tokio::test]
async fn character_equip_validates_the_choice_and_persists_it_on_the_profile() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let legacy: crate::alpha::progression::Progression = serde_json::from_value(json!({"level": 7})).unwrap();
    assert!(legacy.view()["character"].is_null());
    assert_eq!(legacy.level, 7);
    assert_eq!(legacy.cosmetics_revision, 0);

    let choice = json!({"id": "mara-vega", "outfit": "shop-crew"});
    let equip = json!({"action": "character_equip", "character": choice});
    assert!(s.handle("unknown", equip.clone()).await.is_err());
    let equipped = s.handle(&player, equip.clone()).await.unwrap();
    assert_eq!(equipped["character"], choice);
    assert_eq!(equipped["cosmetics_revision"], 1);
    assert_eq!(s.handle(&player, equip).await.unwrap(), equipped);
    let invalid = json!({"action": "character_equip", "character": {"id": "mara-vega", "outfit": "flight-line"}});
    assert!(s.handle(&player, invalid).await.is_err());
    let alternate = json!({"id": "jules-okafor", "outfit": "race-crew"});
    let changed = s.handle(&player, json!({"action": "character_equip", "character": alternate})).await.unwrap();
    assert_eq!(changed["character"], alternate);
    assert_eq!(changed["character_presets"]["mara-vega"], choice);
    assert_eq!(changed["cosmetics_revision"], 2);

    let mut styled = choice;
    styled["prop"] = json!("shop-bag");
    styled["appearance"] = json!({
        "hair": "cropped", "hair_color": "copper", "skin": "warm",
        "headwear": "hat", "color": "#101015", "accent": "#ff2d95",
        "item_colors": { "gothic-03:corset": {"panel": "#123456", "laces": "#abcdef"},
            "gothic-05:corset": {"panel": "#225544", "laces": "#ffeebb", "lining": "#9999aa", "hardware": "#887766"} },
    });
    let mut invalid_style = styled.clone();
    invalid_style["appearance"]["hair"] = json!("missing");
    assert!(s.handle(&player, json!({"action": "character_equip", "character": invalid_style})).await.is_err());
    assert_eq!(s.handle(&player, json!({"action": "character_equip", "character": styled})).await.unwrap()["character"], styled);
    for (field, value) in [("eye_color", "blue"), ("brow_color", "copper"), ("glasses", "aviator")] {
        let mut invalid_face = styled.clone();
        invalid_face["appearance"][field] = json!("missing");
        assert!(s.handle(&player, json!({"action": "character_equip", "character": invalid_face})).await.is_err());
        styled["appearance"][field] = json!(value);
    }
    assert_eq!(s.handle(&player, json!({"action": "character_equip", "character": styled})).await.unwrap()["character"], styled);
    for (field, value) in [("color", "deep-navy"), ("hair_color", "dark-auburn"), ("eye_color", "obsidian")] {
        styled["appearance"][field] = json!(value);
    }
    assert_eq!(s.handle(&player, json!({"action": "character_equip", "character": styled})).await.unwrap()["character"], styled);
    let mut invalid_identity = styled.clone();
    invalid_identity["identity"] = json!("unknown");
    assert!(s.handle(&player, json!({"action": "character_equip", "character": invalid_identity})).await.is_err());
    let legacy_style = styled.clone();
    for identity in ["male", "female", "nonbinary"] {
        styled["identity"] = json!(identity);
        assert_eq!(s.handle(&player, json!({"action": "character_equip", "character": styled})).await.unwrap()["character"], styled);
    }
    assert_eq!(s.handle(&player, json!({"action": "character_equip", "character": legacy_style})).await.unwrap()["character"], styled);
    styled["wardrobe"] = json!({"set": "gothic-04", "shirt": "none", "waist": "over"});
    for shirt in ["under", "over", "none"] {
        let mut incoming = styled.clone();
        incoming["wardrobe"]["shirt"] = json!(shirt);
        assert_eq!(s.handle(&player, json!({"action": "character_equip", "character": incoming})).await.unwrap()["character"], styled);
    }
    let mut invalid_wardrobe = styled.clone();
    invalid_wardrobe["wardrobe"] = json!({"set": "missing", "shirt": "under", "waist": "tucked"});
    assert!(s.handle(&player, json!({"action": "character_equip", "character": invalid_wardrobe})).await.is_err());
    let reloaded: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let progression = &reloaded.profiles[profile].progression;
    assert_eq!(progression.view()["character"], styled);
    assert_eq!(progression.view()["character_presets"]["jules-okafor"], alternate);
    assert_eq!(progression.showcase_hero(), "brz");
    assert!(progression.hero_loadouts.is_empty());
    let styled_vehicle = s.handle(&player, json!({"action": "hero_loadout_save", "hero": "ae86", "make_default": true,
        "appearance": {"body":"#123456", "finish":"gloss", "metallic":0.42, "seats":"factory", "skin":"factory"}})).await.unwrap();
    assert_eq!(styled_vehicle["default_hero"], "ae86");
    assert_eq!(styled_vehicle["hero_loadouts"]["ae86"]["body"], "#123456");
    assert_eq!(styled_vehicle["character"], styled);
    assert_eq!(styled_vehicle["cosmetics_revision"], progression.cosmetics_revision + 1);
    cleanup(s).await;
}

#[tokio::test]
async fn garage_wraps_save_per_vehicle_and_restore_components_independently() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let save = |hero: &str, appearance: Value| {
        json!({"action":"hero_loadout_save", "hero":hero, "appearance":appearance, "make_default":false})
    };
    let mut brz = json!({"body":"#191920","wrap":"pixel-crush","rimStyle":"mesh","rimColor":"#d02d66"});
    let ae86 = json!({"body":"#efefef","wrap":"pixel-crush","rimStyle":"five","rimColor":"#cccccc"});
    s.handle(&player, save("brz", brz.clone())).await.unwrap();
    let saved = s.handle(&player, save("ae86", ae86)).await.unwrap();
    assert_eq!(saved["default_hero"], "brz");
    assert_eq!(saved["hero_loadouts"]["brz"]["wrap"], "pixel-crush");
    assert_eq!(saved["hero_loadouts"]["ae86"]["wrap"], "pixel-crush");

    // The client omits reset slots. Other style choices remain set.
    brz.as_object_mut().unwrap().remove("wrap");
    let updated = s.handle(&player, save("brz", brz)).await.unwrap();
    let current = &updated["hero_loadouts"]["brz"];
    assert!(current.get("wrap").is_none());
    assert_eq!(current["rimStyle"], "mesh");
    assert_eq!(current["rimColor"], "#d02d66");
    assert_eq!(current["body"], "#191920");
    assert_eq!(updated["hero_loadouts"]["ae86"], saved["hero_loadouts"]["ae86"]);

    let invalid = save("ae86", json!({"rimColor":"#1234","wrap":"unknown"}));
    assert!(s.handle(&player, invalid).await.is_err());
    let reloaded: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let progression = &reloaded.profiles[profile].progression;
    assert_eq!(progression.view()["hero_loadouts"], updated["hero_loadouts"]);
    assert_eq!(progression.cosmetics_revision, 3);
    cleanup(s).await;
}

#[tokio::test]
async fn rook_layer_loadouts_equip_save_reload_and_clear_without_replacing_legacy_saves() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Rook gear test").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let legacy = json!({"id":"jules-okafor", "outfit":"night-run"});
    let mut layers = legacy.clone();
    layers["rookWardrobe"] = serde_json::from_str(include_str!("../../../frontend/tests/fixtures/rook-layer-loadout.json")).unwrap();
    assert_eq!(layers["rookWardrobe"]["slots"].as_object().unwrap().len(), 12);
    let equip = |choice: &Value| json!({"action":"character_equip", "character":choice});
    let save = |choice: &Value| json!({"action":"character_outfit_save", "name":"Mixed gear", "character":choice});
    let worn = s.handle(&player, equip(&layers)).await.unwrap();
    assert_eq!(worn["character"], layers);
    let saved = s.handle(&player, save(&layers)).await.unwrap();
    assert_eq!(saved["character_outfits"]["Mixed gear"], layers);
    let restored: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let equipped = restored.profiles[profile].progression.equipped_character().unwrap();
    assert_eq!(json!(equipped.public_cosmetics().unwrap()), layers);
    assert_eq!(restored.profiles[profile].progression.view()["character_outfits"]["Mixed gear"], layers);
    for invalid in [
        json!(null), json!({}), json!({"slots":{},"dyes":null}), json!({"slots":{"pants":"dorian-original-06:shirt"}}),
        json!({"slots":{"top":"unknown"}}), json!({"slots":{}, "mesh":"file"}),
        json!({"slots":{"top":"dorian-original-06:shirt", "leftArm":"rook-medieval:bracer-01"}}),
        json!({"slots":{}, "dyes":{"rook-base:shirt":{"unknown":"#332211"}}}),
        json!({"slots":{}, "dyes":{"rook-base:shirt":{"color":"red"}}}),
        json!({"slots":{}, "dyes":{"unknown":{"color":"#aabbcc"}}}),
    ] {
        let mut bad = layers.clone();
        bad["rookWardrobe"] = invalid;
        assert!(s.handle(&player, equip(&bad)).await.is_err());
        assert!(s.handle(&player, save(&bad)).await.is_err());
    }
    for number in ["04", "05"] {
        let mut vest = legacy.clone();
        vest["rookWardrobe"] = json!({"slots":{"outer":format!("rook-medieval:vest-outfit-{number}")}});
        assert_eq!(s.handle(&player, equip(&vest)).await.unwrap()["character"], vest);
        vest["rookWardrobe"]["slots"]["top"] = json!(format!("rook-medieval:outfit-{number}"));
        assert_eq!(s.handle(&player, equip(&vest)).await.unwrap()["character"], vest);
        vest["rookWardrobe"]["slots"]["top"] = json!("rook-base:shirt");
        assert!(s.handle(&player, equip(&vest)).await.is_err());
    }
    let mut wrong_body = layers.clone();
    wrong_body["id"] = json!("mara-vega");
    wrong_body["outfit"] = json!("dockwear");
    assert!(s.handle(&player, equip(&wrong_body)).await.is_err());
    let mut empty = layers.clone();
    empty["rookWardrobe"]["slots"] = json!({});
    assert_eq!(s.handle(&player, equip(&empty)).await.unwrap()["character"], empty);
    let cleared = s.handle(&player, equip(&legacy)).await.unwrap();
    assert_eq!(cleared["character"], legacy);
    assert_eq!(cleared["character_outfits"]["Mixed gear"], layers);
    cleanup(s).await;
}

#[tokio::test]
async fn character_outfits_save_validated_fitting_room_combinations_to_the_owning_profile() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Driver").await;
    let (peer, _, _) = client(&s, "Peer").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let equipped = json!({"id": "mara-vega", "outfit": "shop-crew"});
    s.handle(&player, json!({"action": "character_equip", "character": equipped})).await.unwrap();
    let legacy: crate::alpha::progression::Progression = serde_json::from_value(json!({"level": 7})).unwrap();
    assert_eq!(legacy.view()["character_outfits"], json!({}));

    let mut outfit = json!({
        "id": "mara-vega", "outfit": "shop-crew",
        "wardrobe": {"set": "gothic-05", "waist": "tucked", "shirt": "none"},
        "wardrobeTrial": {"set": "gothic-04", "waist": "over", "shirt": "none"},
        "wardrobeEase": 2,
        "garments": {"top": "top-02", "skirt": "gothic-skirt-04", "underskirt": "village-petticoat", "bow": "bowtie-03", "socks": "socks-01"},
        "removedClothing": ["shoes", "bonnet-bow", "outer-skirt"],
        "appearance": {"hair": "cropped", "hair_color": "copper", "skin": "warm", "headwear": "hat", "color": "original",
            "item_colors": {"top-02:shirt": {"color": "#123456"}, "gothic-skirt-04:skirt": {"accent": "#abcdef"},
                "gothic-03:corset": {"panel": "#123456", "laces": "#abcdef"},
                "gothic-05:corset": {"panel": "#225544", "laces": "#ffeebb", "lining": "#9999aa", "hardware": "#887766"},
                "underwear:bra": {"color": "#223355"}, "underwear:briefs": {"accent": "#bbccdd"}}},
    });
    let save = |name: &str, character: &Value| json!({
        "action": "character_outfit_save", "name": name, "character": character,
    });
    assert!(s.handle("unknown", save("Gothic layers", &outfit)).await.is_err());
    assert!(s.handle(&player, save(" ", &outfit)).await.is_err());
    let saved = s.handle(&player, save(" Gothic layers ", &outfit)).await.unwrap();
    assert_eq!(saved["character_outfits"], json!({"Gothic layers": outfit}));
    assert_eq!(saved["character"], equipped);
    assert_eq!(saved["character_presets"], json!({}));
    assert_eq!(saved["cosmetics_revision"], 2);
    assert_eq!(s.handle(&player, save("Gothic layers", &outfit)).await.unwrap(), saved);
    let other_character = json!({"id": "jules-okafor", "outfit": "race-crew"});
    assert_eq!(s.handle(&player, save("Gothic layers", &other_character)).await.unwrap_err(),
        "That name belongs to another character's outfit.");
    assert_eq!(s.handle(&player, save("Gothic layers", &outfit)).await.unwrap(), saved);
    let equip = |choice: &Value| json!({"action": "character_equip", "character": choice});
    let worn = s.handle(&player, equip(&outfit)).await.unwrap();
    assert_eq!(worn["character"], outfit);
    assert_eq!(worn["character_outfits"], saved["character_outfits"]);
    for (key, field, value) in [("gothic-03:corset", "hardware", "#123456"), ("gothic-05:corset", "closure", "#123456"),
        ("gothic-05:skirt", "lining", "#123456"), ("gothic-05:corset", "lining", "invalid")] {
        let mut invalid = outfit.clone();
        invalid["appearance"]["item_colors"][key][field] = json!(value);
        assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    }
    let mut hidden_only = equipped.clone();
    hidden_only["removedClothing"] = json!(["shoes"]);
    let worn = s.handle(&player, equip(&hidden_only)).await.unwrap();
    assert_eq!(worn["character"], hidden_only);

    let mut invalid = outfit.clone();
    invalid["garments"]["top"] = json!("gothic-skirt-04");
    assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    assert!(s.handle(&player, equip(&invalid)).await.is_err());
    let mut invalid = outfit.clone();
    invalid["wardrobeTrial"]["set"] = json!("unknown");
    assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    let mut invalid = outfit.clone();
    invalid["wardrobeTrial"]["waist"] = json!("tucked");
    assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    let mut invalid = outfit.clone();
    invalid["wardrobeEase"] = json!(3);
    assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    let mut invalid = outfit.clone();
    invalid["removedClothing"] = json!(["shoes", "unknown"]);
    assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    let mut invalid = outfit.clone();
    invalid["removedClothing"] = json!(["shoes", "shoes"]);
    assert!(s.handle(&player, save("Gothic layers", &invalid)).await.is_err());
    let rook = json!({"id": "jules-okafor", "outfit": "race-crew", "removedClothing": ["shoes"]});
    assert!(s.handle(&player, save("Driver", &rook)).await.is_err());

    outfit["wardrobeTrial"]["set"] = json!("gothic-01");
    outfit["wardrobeEase"] = json!(1);
    outfit["removedClothing"] = json!(["corset", "top", "skirt", "shoes", "socks", "hat", "bow", "bonnet-bow", "harness", "dress"]);
    let replaced = s.handle(&player, save("Gothic layers", &outfit)).await.unwrap();
    assert_eq!(replaced["character_outfits"]["Gothic layers"], outfit);
    assert_eq!(replaced["cosmetics_revision"], worn["cosmetics_revision"].as_u64().unwrap() + 1);
    let sleeveless = json!({"id": "mara-vega", "outfit": "shop-crew", "garments": {"dress": "medieval-kaftan-01"}, "removedClothing": ["sleeves"]});
    let extra = s.handle(&player, save("Sleeveless kaftan", &sleeveless)).await.unwrap();
    assert_eq!(extra["character_outfits"]["Sleeveless kaftan"], sleeveless);
    let push_up = json!({
        "id": "mara-vega", "outfit": "shop-crew", "removedClothing": ["top", "corset"], "bra": true,
        "appearance": {
            "hair": "natural", "hair_color": "original", "skin": "original",
            "headwear": "hat", "color": "original", "bra_style": "push-up",
            "briefs_style": "boxer-briefs",
            "item_colors": {"underwear:bra": {"color": "#224488"}, "underwear:briefs": {"accent": "#bbccdd"}},
        },
    });
    let mut invalid_style = push_up.clone();
    invalid_style["appearance"]["bra_style"] = json!("unknown");
    assert!(s.handle(&player, save("Push-up", &invalid_style)).await.is_err());
    let mut invalid_briefs = push_up.clone();
    invalid_briefs["appearance"]["briefs_style"] = json!("unknown");
    assert!(s.handle(&player, save("Push-up", &invalid_briefs)).await.is_err());
    let with_bra = s.handle(&player, save("Push-up", &push_up)).await.unwrap();
    assert_eq!(with_bra["character_outfits"]["Push-up"], push_up);
    let remove = json!({"action": "character_outfit_delete", "name": "Gothic layers"});
    assert_eq!(s.handle(&peer, remove.clone()).await.unwrap()["character_outfits"], json!({}));

    let reloaded: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let progression = reloaded.profiles[profile].progression.view();
    assert_eq!(progression["character_outfits"], with_bra["character_outfits"]);
    assert_eq!(progression["character"], hidden_only);
    let deleted = s.handle(&player, remove).await.unwrap();
    assert_eq!(deleted["character_outfits"], json!({"Sleeveless kaftan": sleeveless, "Push-up": push_up}));
    let reloaded: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    assert_eq!(reloaded.profiles[profile].progression.view()["character_outfits"], deleted["character_outfits"]);
    cleanup(s).await;
}

#[tokio::test]
async fn roster_portraits_publish_only_equipped_styles_for_live_and_reserved_players() {
    use crate::alpha::{AlphaState, Member, Mode, Reservation};
    let server = server(1, 10);
    let (player, _, _) = client(&server, "Styled driver").await;
    let profile_id = server.connections.lock().await[&player].profile_id.clone().unwrap();
    let mut data = server.data.lock().await;
    let profile = data.profiles.get_mut(&profile_id).unwrap();
    let mut appearance = crate::alpha::appearance::HeroAppearance::default();
    appearance.body = "#ed258d".into();
    appearance.finish = "soft".into();
    profile.progression.hero_loadouts.insert("cx30".into(), appearance.clone());
    profile.progression.character = Some(serde_json::from_value(json!({"id": "niko-park", "outfit": "field-kit"})).unwrap());
    let mut alpha = AlphaState::default();
    alpha.members.insert(player.clone(), Member { mode: Mode::Quickplay, team_size:5, world: 7, hero: "cx30".into(), team: Team::Red });
    let clients = server.connections.lock().await;
    let view = Server::alpha_view(&alpha, &profile_id, &player, &clients, &data, server.max_active_worlds);
    let card = &view["roster"][0];
    assert_eq!(card["appearance"]["body"], "#ed258d");
    assert_eq!(card["appearance"]["finish"], "soft");
    assert_eq!(card["character"], json!({"id": "niko-park", "outfit": "field-kit"}));
    assert_eq!(card["world_id"], 7);
    assert!(card.get("token_hash").is_none());
    assert!(card.get("hero_loadouts").is_none());
    let member = alpha.members.remove(&player).unwrap();
    alpha.reservations.insert(profile_id.clone(), Reservation { retained_player:None, member, expires: timestamp() + 30 });
    let reserved = Server::alpha_view(&alpha, &profile_id, &player, &clients, &data, server.max_active_worlds);
    assert_eq!(reserved["roster"][0]["appearance"], card["appearance"]);
    assert_eq!(reserved["roster"][0]["character"], card["character"]);
    assert_eq!(reserved["roster"][0]["reconnecting"], true);
    assert_eq!(reserved["roster"][0]["world_id"], 7);
    alpha.reservations.get_mut(&profile_id).unwrap().member.hero = "tank".into();
    let factory = Server::alpha_view(&alpha, &profile_id, &player, &clients, &data, server.max_active_worlds);
    assert_eq!(factory["roster"][0]["appearance"]["body"], "factory");
    drop(clients);
    drop(data);
    cleanup(server).await;
}

#[tokio::test]
async fn enemy_lobby_picks_are_hidden_until_their_exact_world_has_started() {
    use crate::alpha::{AlphaState,Member,Mode,Reservation};
    use crate::ctf::CtfPhase;
    let s=server(3,24);
    let (me,identity,_)=client(&s,"Local driver").await;
    let (ally,ally_identity,_)=client(&s,"Ally driver").await;
    let (enemy,enemy_identity,_)=client(&s,"Enemy driver").await;
    let profile=identity["profile_id"].as_str().unwrap();
    let ally_profile=ally_identity["profile_id"].as_str().unwrap();
    let enemy_profile=enemy_identity["profile_id"].as_str().unwrap();
    let mut a=AlphaState::default();
    for (id,hero,team) in [(&me,"tank",Team::Red),(&ally,"brz",Team::Red),(&enemy,"cx30",Team::Blue)] {
        a.members.insert(id.clone(),Member{mode:Mode::Competitive,team_size:3,world:7,hero:hero.into(),team});
    }
    let mut data=s.data.lock().await;
    let mut paint=crate::alpha::appearance::HeroAppearance::default();paint.body="#ed258d".into();
    data.profiles.get_mut(enemy_profile).unwrap().progression.hero_loadouts.insert("cx30".into(),paint);
    data.profiles.get_mut(enemy_profile).unwrap().progression.character = Some(serde_json::from_value(json!({"id": "jules-okafor", "outfit": "race-crew"})).unwrap());
    let clients=s.connections.lock().await;
    let mut phases=HashMap::from([(7,("round-seven".into(),CtfPhase::Waiting)),(8,("other-round".into(),CtfPhase::Running))]);
    let view=Server::alpha_view_for_phases(&a,profile,&me,&clients,&data,3,&phases);
    assert_eq!(view["active"]["match_id"],"round-seven");assert_eq!(view["active"]["match_phase"],"waiting");
    let card=|view:&Value,id:&str|view["roster"].as_array().unwrap().iter().find(|card|card["id"]==id).unwrap().clone();
    let hidden=card(&view,enemy_profile);
    assert_eq!(hidden["hero_hidden"],true);assert_eq!(hidden["hero"],"");assert_eq!(hidden["showcase_hero"],"");assert!(hidden["appearance"].is_null());
    assert!(hidden["character"].is_null());
    assert_eq!(card(&view,ally_profile)["hero"],"brz");assert_eq!(card(&view,profile)["hero"],"tank");
    let member=a.members.remove(&enemy).unwrap();a.reservations.insert(enemy_profile.into(),Reservation{member,expires:timestamp()+30,retained_player:None});
    let reserved=Server::alpha_view_for_phases(&a,profile,&me,&clients,&data,3,&phases);
    assert_eq!(card(&reserved,enemy_profile)["hero_hidden"],true);assert_eq!(card(&reserved,enemy_profile)["reconnecting"],true);
    for phase in [CtfPhase::Running,CtfPhase::Ended] {
        phases.insert(7,("round-seven".into(),phase));
        let started=Server::alpha_view_for_phases(&a,profile,&me,&clients,&data,3,&phases);
        let revealed=card(&started,enemy_profile);assert_eq!(revealed["hero_hidden"],false);assert_eq!(revealed["hero"],"cx30");assert_eq!(revealed["appearance"]["body"],"#ed258d");
        assert_eq!(revealed["character"]["outfit"], "race-crew");
    }
    drop(clients);drop(data);cleanup(s).await;
}

#[tokio::test]
async fn practice_disconnect_keeps_the_same_body_map_resources_and_authorized_owner(){
 for mode_name in ["sandbox","editor"]{
  let s=alpha_server();let (player,identity,_)=client(&s,"Practice owner").await;
  let world_id=mode(&s,&player,mode_name,"tank").await["world_id"].as_u64().unwrap() as usize;
  s.spawn(&player,"road_precision","tank").await.unwrap();
  let runtime=s.runtimes.lock().await[&world_id].clone();
  let handle;let position;
  {let mut room=runtime.lock().await;handle=room.physics.vehicles[&player].body;room.physics.vehicles.get_mut(&player).unwrap().powertrain.nos_remaining_s=12.0;room.physics.asset_health.insert("saved-destruction".into(),25.0);position=*room.physics.bodies[handle].translation();}
  s.disconnect(&player).await;
  {let mut room=runtime.lock().await;assert!(room.physics.vehicles.contains_key(&player));assert!(!room.game.clients.contains_key(&player));assert_eq!(room.tick(0.0),0);}
  let lease=s.alpha.lock().await.reservations[identity["profile_id"].as_str().unwrap()].clone();assert_eq!(lease.retained_player.as_deref(),Some(player.as_str()));assert!(lease.expires>=timestamp()+590);
  let (next,_,_)=client(&s,"Temporary").await;
  s.handle(&next,json!({"action":"identify","name":"Practice owner","token":identity["token"]})).await.unwrap();
  assert_eq!(s.connections.lock().await[&next].world_id,Some(world_id));
  assert_eq!(s.connections.lock().await[&next].team,lease.member.team);
  {let room=runtime.lock().await;assert_eq!(room.physics.vehicles[&next].body,handle);assert_eq!(*room.physics.bodies[handle].translation(),position);assert_eq!(room.physics.vehicles[&next].powertrain.nos_remaining_s,12.0);assert_eq!(room.physics.asset_health["saved-destruction"],25.0);assert!(!room.physics.vehicles.contains_key(&player));assert!(!room.game.entities.contains_key(&player));assert_eq!(room.physics.body_to_player[&handle],next);}
  s.handle(&next,json!({"action":"world_leave"})).await.unwrap();assert!(s.runtimes.lock().await.is_empty());cleanup(s).await;
 }
}
#[tokio::test]
async fn expired_practice_body_is_removed_before_world_capacity_is_reused(){
 let s=alpha_server();let (player,_,_)=client(&s,"Expiring").await;
 let world=mode(&s,&player,"sandbox","tank").await["world_id"].as_u64().unwrap() as usize;s.spawn(&player,"road_precision","tank").await.unwrap();
 let runtime=s.runtimes.lock().await[&world].clone();s.disconnect(&player).await;
 for lease in s.alpha.lock().await.reservations.values_mut(){lease.expires=timestamp()-1;}
 s.maintain_alpha().await;assert!(runtime.lock().await.physics.vehicles.is_empty());assert!(s.runtimes.lock().await.is_empty());cleanup(s).await;
}

#[tokio::test]
async fn world_member_levels_use_authenticated_profiles_and_do_not_publish_invented_mmr() {
    let s=server(2,10);
    let (a,_,a_view)=client(&s,"Host").await;
    let (b,b_identity,_)=client(&s,"Experienced driver").await;
    let (_,_,outside_view)=client(&s,"Outside observer").await;
    let world_id=world(&s,&a,"Scoreboard course","",true).await;
    let b_profile=b_identity["profile_id"].as_str().unwrap();
    s.data.lock().await.profiles.get_mut(b_profile).unwrap().progression.level=37;
    s.handle(&a,json!({"action":"world_join","world_id":world_id})).await.unwrap();
    s.handle(&b,json!({"action":"world_join","world_id":world_id})).await.unwrap();
    s.handle(&b,json!({"action":"refresh","level":999,"mmr":9000})).await.unwrap();
    let own:Value=serde_json::from_str(a_view.borrow().as_ref().unwrap()).unwrap();
    let current=own["data"]["worlds"].as_array().unwrap().iter().find(|w|w["id"]==world_id).unwrap();
    let members=current["members"].as_array().unwrap();
    let remote=members.iter().find(|member|member["player_id"]==b).unwrap();
    assert_eq!(remote["profile_id"],b_profile);assert_eq!(remote["level"],37);
    assert!(remote.get("mmr").is_none());
    let local=members.iter().find(|member|member["player_id"]==a).unwrap();assert_eq!(local["level"],1);
    let outside:Value=serde_json::from_str(outside_view.borrow().as_ref().unwrap()).unwrap();
    let listed=outside["data"]["worlds"].as_array().unwrap().iter().find(|w|w["id"]==world_id).unwrap();
    assert!(listed["members"].as_array().unwrap().is_empty(),"world discovery does not reveal member details to outsiders");
    cleanup(s).await;
}

async fn deployed_ctf(strict: bool) -> (Server, usize, Vec<(String, Value)>) {
    let s = alpha_server();
    s.alpha.lock().await.enforce_roles = strict;
    let picks: Vec<_> = if strict { vec!["tank","tank","ae86","ae86","brz","brz","cx30","cx30","camaro","camaro"] } else { vec!["brz"; 10] };
    let mut roster = Vec::new();
    let mut world = 0;
    for (index, hero) in picks.iter().enumerate() {
        let (player, identity, _) = client(&s, &format!("Career driver {index}")).await;
        let joined = mode(&s, &player, "competitive", hero).await;
        world = joined["world_id"].as_u64().unwrap() as usize;
        let vehicle = crate::alpha::policy::hero(hero).unwrap().vehicle;
        s.spawn(&player, "streaming_endless_city", vehicle).await.unwrap();
        roster.push((player, identity));
    }
    assert_eq!(s.runtimes.lock().await[&world].lock().await.round.as_ref().unwrap().phase, crate::ctf::CtfPhase::Running);
    (s, world, roster)
}
fn place_ctf_body(room: &mut WorldRuntime, player: &str, point: [f32;3]) {
    use rapier3d::prelude::*;
    let handle = room.physics.vehicles[player].body;
    let body = &mut room.physics.bodies[handle];
    body.set_body_type(RigidBodyType::KinematicPositionBased, true);
    body.set_translation(vector![point[0], point[1], point[2]], true);
    body.set_next_kinematic_translation(vector![point[0], point[1], point[2]]);
    body.set_linvel(Vector::zeros(), true);
}
fn travel_ctf_body(room: &mut WorldRuntime, player: &str, target: [f32;3]) {
    // Cap fixture travel so a regression reports its last pose instead of
    // keeping the entire server suite alive indefinitely.
    let mut steps = 0;
    loop {
        let pos = room.physics.bodies[room.physics.vehicles[player].body].translation();
        let delta = [target[0]-pos.x,target[1]-pos.y,target[2]-pos.z];
        let distance = (delta.iter().map(|v| v*v).sum::<f32>()).sqrt();
        if distance < 0.001 { break; }
        steps += 1;
        assert!(steps < 1024, "CTF travel stalled at {pos:?}, heading for {target:?}");
        let amount = (4.0 / distance).min(1.0);
        let next = [pos.x+delta[0]*amount,pos.y+delta[1]*amount,pos.z+delta[2]*amount];
        place_ctf_body(room, player, next);
        room.tick(0.0);
    }
    room.tick(0.0);
}

#[tokio::test]
async fn real_ctf_capture_completion_archives_careers_once_and_history_survives_restart() {
    let (mut s, world, roster) = deployed_ctf(true).await; s.max_active_worlds=1;
    let runtime = s.runtimes.lock().await[&world].clone();
    let mut red = roster.iter().find(|(id, _)| s.connections.try_lock().unwrap()[id].team == Team::Red).unwrap().0.clone();
    let red_profile = s.connections.lock().await[&red].profile_id.clone().unwrap();
    let match_id;
    {
        let mut room = runtime.lock().await;
        let bases = room.round.as_ref().unwrap().bases;
        match_id = room.round.as_ref().unwrap().match_id.clone();
        for (index, (id, _)) in roster.iter().enumerate() {
            place_ctf_body(&mut room, id, [bases[0][0]+50.0+index as f32*8.0,bases[0][1],bases[0][2]+40.0]);
        }
        place_ctf_body(&mut room, &red, bases[0]);
        room.tick(0.0); room.tick(0.0);
        for _ in 0..3 {
            travel_ctf_body(&mut room, &red, bases[1]);
            assert_eq!(room.round.as_ref().unwrap().flags[1].carrier.as_deref(), Some(red.as_str()));
            travel_ctf_body(&mut room, &red, bases[0]);
        }
        assert_eq!(room.round.as_ref().unwrap().phase, crate::ctf::CtfPhase::Ended);
        assert_eq!(room.round.as_ref().unwrap().scores.red, 3);
    }
    s.maintain_matches().await;
    s.maintain_matches().await;
    assert_eq!(s.data.lock().await.completed_results.len(), 1);
    {
        let data = s.data.lock().await;
        assert_eq!(data.profiles.values().map(|p| p.progression.matches).sum::<u32>(), 10);
        assert_eq!(data.profiles.values().map(|p| p.progression.competitive_wins).sum::<u32>(), 5);
        let career = &data.profiles[&red_profile].progression.career;
        assert_eq!(career.summary.wins, 1);
        assert_eq!(career.summary.best.captures, 3);
        assert_eq!(career.summary.mvp, 1);
        assert_eq!(career.summary.play_of_the_game, 1);
    }
    let history = s.handle(&red,json!({"action":"career_history","mode":"competitive","hero":"tank"})).await.unwrap();
    assert_eq!(history["matches"][0]["match_id"], match_id);
    let detail = s.handle(&red,json!({"action":"career_match","match_id":match_id})).await.unwrap();
    assert_eq!(detail["match"]["score"], json!([3,0]));
    let red_identity=roster.iter().find(|(id,_)| id==&red).unwrap().1.clone();
    s.disconnect(&red).await;
    let (resumed,_,_)=client(&s,"Result reconnect").await;
    let (result_tx,mut result_rx)=crate::outbox::channel();
    s.connections.lock().await.get_mut(&resumed).unwrap().tx=result_tx;
    s.handle(&resumed,json!({"action":"identify","name":"Career driver 0","token":red_identity["token"]})).await.unwrap();
    let mut replayed=false;
    while let Ok(packet)=result_rx.try_recv() {
        let packet:Value=serde_json::from_str(&packet).unwrap();
        if packet["type"]=="match_result" { assert_eq!(packet["data"]["match_id"],match_id);replayed=true; }
    }
    assert!(replayed,"a reconnecting participant must receive the already-committed result");
    red=resumed;
    let (outsider, _, _) = client(&s, "Private history outsider").await;
    assert!(s.handle(&outsider,json!({"action":"career_match","match_id":match_id})).await.is_err());
    assert!(s.handle(&outsider,json!({"action":"match_result","winner":"blue","stats":{"kills":999}})).await.is_err());
    let mut reloaded = SocialData::load(&s.path).unwrap();
    super::matches::recover_archives(&s.path,&mut reloaded,None,false).unwrap();
    let committed = reloaded.completed_results.clone();
    let page = crate::alpha::career::read_history(&s.path,&red_profile,None,20,&committed).unwrap();
    assert_eq!(page.matches.len(),1);
    assert_eq!(page.matches[0].stats.captures,3);
    assert_eq!(reloaded.profiles[&red_profile].progression.career.summary.sessions,1);
    // A player asking for another game must queue while others view this result.
    assert_eq!(mode(&s,&red,"competitive","tank").await["status"],"queued");
    s.matches.lock().await.ended.insert(world,timestamp()-46);
    s.maintain_matches().await;
    s.maintain_alpha().await;
    assert!(s.alpha.lock().await.members.contains_key(&red));
    assert_eq!(s.runtimes.lock().await[&world].lock().await.round.as_ref().unwrap().phase,crate::ctf::CtfPhase::Waiting);
    cleanup(s).await;
}

#[tokio::test]
async fn practice_reconnect_deduplicates_retained_stats_and_saves_without_match_rewards() {
    let s=alpha_server();
    let (old,identity,_)=client(&s,"Persistent mechanic").await;
    mode(&s,&old,"sandbox","tank").await;
    s.spawn(&old,"road_precision","tank").await.unwrap();
    let runtime=s.runtime(&old).await.unwrap();
    runtime.lock().await.physics.vehicle_health.get_mut(&old).unwrap().note_damage_dealt(150.0);
    s.disconnect(&old).await;
    assert!(s.data.lock().await.completed_results.is_empty());
    let (new,_,_)=client(&s,"Reconnect placeholder").await;
    s.handle(&new,json!({"action":"identify","name":"Persistent mechanic","token":identity["token"]})).await.unwrap();
    runtime.lock().await.physics.vehicle_health.get_mut(&new).unwrap().note_damage_dealt(50.0);
    s.handle(&new,json!({"action":"mode_leave"})).await.unwrap();
    let profile=identity["profile_id"].as_str().unwrap();
    let data=s.data.lock().await;
    assert_eq!(data.profiles[profile].progression.matches,0);
    assert_eq!(data.profiles[profile].progression.career.summary.totals.damage_dealt,200.0);
    assert_eq!(data.profiles[profile].progression.career.summary.sessions,1);
    drop(data);
    let history=s.handle(&new,json!({"action":"career_history"})).await.unwrap();
    assert_eq!(history["matches"][0]["outcome"],"completed");
    cleanup(s).await;
}

#[tokio::test]
async fn interrupted_archive_commit_rolls_back_then_recovers_exactly_once() {
    let s=alpha_server();
    let (player,identity,_)=client(&s,"Crash recovery").await;
    let profile=identity["profile_id"].as_str().unwrap().to_string();
    let record=crate::alpha::career::CareerMatch {
        match_id:"server-recovery-result".into(),world_id:1,mode:crate::alpha::Mode::Competitive,
        map:"road_precision".into(),ended_at:timestamp(),duration_s:30.0,progression_eligible:true,winner:Some("red".into()),score:[3,0],
        participants:vec![crate::alpha::career::CareerParticipant {profile_id:profile.clone(),name:"Crash recovery".into(),team:Some("red".into()),hero:"tank".into(),stats:crate::alpha::career::CareerStats {kills:4,..Default::default()},..Default::default()}],..Default::default()
    };
    let baseline=SocialData::load(&s.path).unwrap();
    // A directory in place of the atomic temp file simulates a failed social
    // save after the full immutable record has reached disk.
    std::fs::create_dir(s.path.with_extension("tmp")).unwrap();
    assert!(s.persist_record(&record).await.is_err());
    assert!(s.data.lock().await.completed_results.is_empty());
    assert_eq!(s.data.lock().await.profiles[&profile].progression.matches,0);
    assert!(s.handle(&player,json!({"action":"career_match","match_id":record.match_id})).await.is_err());
    let mut restarted=baseline;
    super::matches::recover_archives(&s.path,&mut restarted,None,false).unwrap();
    super::matches::recover_archives(&s.path,&mut restarted,None,false).unwrap();
    assert_eq!(restarted.completed_results.len(),1);
    assert_eq!(restarted.profiles[&profile].progression.matches,1);
    assert_eq!(restarted.profiles[&profile].progression.career.summary.best.kills,4);
    cleanup(s).await;
}

#[tokio::test]
async fn running_match_hero_changes_require_own_spawn_and_valid_role() {
    let (s, world, roster) = deployed_ctf(true).await;
    let (player, _) = &roster[2];
    let runtime = s.runtimes.lock().await[&world].clone();
    let home = {
        let mut room = runtime.lock().await;
        let position = *room.physics.bodies[room.physics.vehicles[player].body].translation();
        assert!(room.physics.can_change_hero_at_spawn(player));
        let enemy = if room.game.entities[player].team == Team::Red { 1 } else { 0 };
        let enemy_base = room.physics.ctf_bases().unwrap()[enemy];
        place_ctf_body(&mut room, player, enemy_base);
        assert!(!room.physics.can_change_hero_at_spawn(player));
        place_ctf_body(&mut room, player, [position.x, position.y + 6.0, position.z]);
        [position.x, position.y, position.z]
    };
    let rejected = s.handle(player, json!({"action":"hero_select","hero":"brz"})).await.unwrap_err();
    assert!(rejected.contains("spawn area"));
    assert_eq!(s.alpha.lock().await.members[player].hero, "ae86");
    {
        let mut room = runtime.lock().await;
        place_ctf_body(&mut room, player, home);
        room.physics.ctf_carriers.insert(player.clone());
        assert!(!room.physics.can_change_hero_at_spawn(player));
        room.physics.ctf_carriers.remove(player);
    }
    let rejected = s.handle(player, json!({"action":"hero_select","hero":"tank"})).await.unwrap_err();
    assert!(rejected.contains("invalid 5-player team"));
    let changed = s.handle(player, json!({"action":"hero_select","hero":"brz"})).await.unwrap();
    assert_eq!(changed["hero"], "brz");
    assert_eq!(s.alpha.lock().await.members[player].hero, "brz");
    assert_eq!(runtime.lock().await.game.entities[player].vehicle_id.as_deref(), Some("brz"));
    cleanup(s).await;
}

#[tokio::test]
async fn running_ctf_reconnect_aggregates_new_body_and_records_explicit_leaver_without_rewards() {
    let (s, world, roster)=deployed_ctf(false).await;
    let (old, identity)=&roster[0];
    let runtime=s.runtimes.lock().await[&world].clone();
    runtime.lock().await.physics.vehicle_health.get_mut(old).unwrap().note_damage_dealt(100.0);
    assert_eq!(s.handle(old,json!({"action":"hero_select","hero":"brz"})).await.unwrap()["hero"], "brz");
    s.disconnect(old).await;
    let (new,_,_)=client(&s,"Reconnect guest").await;
    s.handle(&new,json!({"action":"identify","name":"Career driver 0","token":identity["token"]})).await.unwrap();
    s.spawn(&new,"streaming_endless_city","brz").await.unwrap();
    runtime.lock().await.physics.vehicle_health.get_mut(&new).unwrap().note_damage_dealt(50.0);
    s.handle(&new,json!({"action":"mode_leave"})).await.unwrap();
    {
        let mut room=runtime.lock().await;
        room.round.as_mut().unwrap().duration_s=crate::physics::SIMULATION_DT;
        room.tick(0.0);
    }
    s.maintain_matches().await;
    s.maintain_matches().await;
    let profile=identity["profile_id"].as_str().unwrap();
    {
        let data=s.data.lock().await;
        let career=&data.profiles[profile].progression.career;
        assert_eq!(career.summary.totals.damage_dealt,150.0);
        assert_eq!(career.summary.sessions,1);
        assert_eq!(career.summary.losses,1);
        assert_eq!(career.summary.abandoned,1);
        assert_eq!(data.profiles[profile].progression.matches,0);
    }
    let history=s.handle(&new,json!({"action":"career_history","mode":"training"})).await.unwrap();
    assert_eq!(history["matches"][0]["outcome"],"loss");
    assert_eq!(history["matches"][0]["abandoned"],true);
    cleanup(s).await;
}

#[tokio::test]
async fn result_capacity_is_preflighted_and_existing_pending_archives_do_not_block_startup() {
    let s=alpha_server();
    let (_,identity,_)=client(&s,"Capacity driver").await;
    let profile=identity["profile_id"].as_str().unwrap().to_string();
    let record=crate::alpha::career::CareerMatch {
        match_id:"capacity-pending".into(),world_id:1,mode:crate::alpha::Mode::Sandbox,map:"road_precision".into(),ended_at:timestamp(),
        participants:vec![crate::alpha::career::CareerParticipant {profile_id:profile,name:"Capacity driver".into(),hero:"tank".into(),..Default::default()}],..Default::default()
    };
    s.data.lock().await.completed_results=(0..16384).map(|i| format!("old-result-{i}")).collect();
    assert!(s.persist_record(&record).await.unwrap_err().contains("ledger"));
    assert!(crate::alpha::career::pending_archives(&s.path,&s.data.lock().await.completed_results).unwrap().is_empty(),"logical capacity failure must precede archive creation");
    crate::alpha::career::write_match_archive(&s.path,&record).unwrap();
    let mut data=s.data.lock().await.clone();
    super::matches::recover_archives(&s.path,&mut data,None,false).unwrap();
    assert_eq!(data.completed_results.len(),16384);
    assert!(!data.completed_results.contains(&record.match_id));
    cleanup(s).await;
}

#[tokio::test]
async fn live_match_reserves_reconnects_then_backfills_the_vacant_side() {
    let (mut s, world, roster) = deployed_ctf(true).await;
    s.max_active_worlds = 1;
    let (old, identity) = &roster[0];
    let seat = s.alpha.lock().await.members[old].clone();
    let runtime = s.runtimes.lock().await[&world].clone();
    let match_id = runtime.lock().await.round.as_ref().unwrap().match_id.clone();
    let (waiting, _, _) = client(&s, "Replacement").await;
    assert_eq!(mode(&s, &waiting, "competitive", "").await["status"], "queued");
    s.disconnect(old).await;
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&waiting].world_id.is_none());

    let (resumed, _, _) = client(&s, "Returning driver").await;
    s.handle(&resumed, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    let restored = s.alpha.lock().await.members[&resumed].clone();
    assert_eq!((restored.world, restored.team, &restored.hero), (world, seat.team, &seat.hero));
    s.spawn(&resumed, "streaming_endless_city", "tank").await.unwrap();
    s.disconnect(&resumed).await;
    let profile = identity["profile_id"].as_str().unwrap();
    s.alpha.lock().await.reservations.get_mut(profile).unwrap().expires = timestamp();
    s.maintain_alpha().await;
    let replacement = s.alpha.lock().await.members[&waiting].clone();
    assert_eq!((replacement.world, replacement.team), (world, seat.team));
    assert!(replacement.hero.is_empty());
    assert!(s.handle(&waiting, json!({"action":"hero_select","hero":"brz"})).await.is_err());
    s.handle(&waiting, json!({"action":"hero_select","hero":"tank"})).await.unwrap();
    assert!(s.handle(&waiting, json!({"action":"hero_select","hero":"ae86"})).await.is_err());
    s.spawn(&waiting, "streaming_endless_city", "tank").await.unwrap();
    assert_eq!(runtime.lock().await.round.as_ref().unwrap().match_id, match_id);

    let (late, _, _) = client(&s, "Late return").await;
    s.handle(&late, json!({"action":"identify","token":identity["token"]})).await.unwrap();
    assert!(s.connections.lock().await[&late].world_id.is_none());
    assert_eq!(mode(&s, &late, "competitive", "").await["status"], "queued");
    // Leaving voluntarily releases the seat. A former participant waiting at
    // the head of the queue cannot change sides or block the next eligible driver.
    let (next, _, _) = client(&s, "Next replacement").await;
    assert_eq!(mode(&s, &next, "competitive", "").await["status"], "queued");
    s.handle(&waiting, json!({"action":"mode_leave"})).await.unwrap();
    s.maintain_alpha().await;
    assert_eq!(s.connections.lock().await[&next].world_id, Some(world));
    assert!(s.connections.lock().await[&late].world_id.is_none());
    runtime.lock().await.round.as_mut().unwrap().phase = crate::ctf::CtfPhase::Ended;
    s.handle(&next, json!({"action":"mode_leave"})).await.unwrap();
    let (postgame, _, _) = client(&s, "Postgame").await;
    assert_eq!(mode(&s, &postgame, "competitive", "").await["status"], "queued");
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&postgame].world_id.is_none());
    cleanup(s).await;
}


#[tokio::test]
async fn skirmish_admits_six_unpicked_seats_and_reserves_reconnects_without_mixing_modes() {
    let mut s = alpha_server(); s.max_active_worlds=1;
    let mut seats = Vec::new();
    let mut world = 0;
    for index in 0..6 {
        let (player, identity, _) = client(&s, &format!("3v3 seat {index}")).await;
        let joined = mode(&s, &player, "skirmish", "").await;
        assert_eq!(joined["status"], "joined");
        world = joined["world_id"].as_u64().unwrap() as usize;
        seats.push((player, identity));
    }
    let alpha = s.alpha.lock().await.clone();
    assert_eq!(alpha.members.len(), 6);
    for team in [Team::Red, Team::Blue] { assert_eq!(alpha.members.values().filter(|m| m.team == team).count(), 3); }
    assert_eq!(s.data.lock().await.worlds[&world].max_players, 6);
    let original = &seats[0].0;
    let team = alpha.members[original].team;
    let ally = seats.iter().find(|(id, _)| id != original && alpha.members[id].team == team).unwrap().0.clone();
    s.handle(original, json!({"action":"hero_select","hero":"tank"})).await.unwrap();
    assert!(s.handle(&ally, json!({"action":"hero_select","hero":"tank"})).await.is_err());
    s.handle(&ally, json!({"action":"hero_select","hero":"ae86"})).await.unwrap();
    assert!(s.handle(&ally, json!({"action":"hero_select","hero":"tank"})).await.is_err());
    let (seventh, _, _) = client(&s, "Seventh 3v3 player").await;
    assert_eq!(mode(&s, &seventh, "skirmish", "").await["status"], "queued");
    let (five_by_five, _, _) = client(&s, "5v5 waits for 3v3").await;
    assert_eq!(mode(&s, &five_by_five, "quickplay", "").await["status"], "queued");
    s.disconnect(original).await;
    s.maintain_alpha().await;
    assert!(s.connections.lock().await[&seventh].world_id.is_none(), "the sixth seat is reserved, not reusable");
    let (resumed, _, view) = client(&s, "Reconnect placeholder").await;
    s.handle(&resumed, json!({"action":"identify","name":"3v3 seat 0","token":seats[0].1["token"]})).await.unwrap();
    let member = s.alpha.lock().await.members[&resumed].clone();
    assert_eq!(member.mode, crate::alpha::Mode::Skirmish);
    assert_eq!(member.world, world);
    assert_eq!(member.team, team);
    assert_eq!(member.hero, "tank");
    let packet: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(packet["data"]["alpha"]["active"]["team_size"], 3);
    assert_eq!(packet["data"]["alpha"]["active"]["capacity"], 6);
    assert_eq!(packet["data"]["alpha"]["active"]["role_caps"], json!({"tank":1,"dps":1,"support":1}));
    assert_eq!(s.runtimes.lock().await.len(), 1);
    assert!(s.alpha.lock().await.members.values().all(|m| m.mode == crate::alpha::Mode::Skirmish));
    s.handle(&resumed, json!({"action":"mode_cancel"})).await.unwrap();
    s.maintain_alpha().await;
    assert_eq!(s.alpha.lock().await.members[&seventh].world, world);
    assert!(s.connections.lock().await[&five_by_five].world_id.is_none());
    cleanup(s).await;
}

#[tokio::test]
async fn skirmish_starts_only_with_six_deployed_roles_and_archives_its_own_mode_once() {
    let s = alpha_server();
    let picks = ["tank", "tank", "ae86", "ae86", "cx30", "cx30"];
    let mut world = 0;
    let mut roster = Vec::new();
    for (index, hero) in picks.iter().enumerate() {
        let (player, identity, _) = client(&s, &format!("Scored 3v3 {index}")).await;
        let joined = mode(&s, &player, "skirmish", hero).await;
        assert_eq!(joined["status"], "joined");
        world = joined["world_id"].as_u64().unwrap() as usize;
        s.spawn(&player, "streaming_endless_city", crate::alpha::policy::hero(hero).unwrap().vehicle).await.unwrap();
        let runtime = s.runtimes.lock().await[&world].clone();
        let phase = runtime.lock().await.round.as_ref().unwrap().phase;
        assert_eq!(phase, if index == 5 { crate::ctf::CtfPhase::Running } else { crate::ctf::CtfPhase::Waiting });
        roster.push((player, identity));
    }
    let runtime = s.runtimes.lock().await[&world].clone();
    {
        let mut room = runtime.lock().await;
        assert_eq!(room.round.as_ref().unwrap().mode, "skirmish");
        assert!(!room.round.as_ref().unwrap().training);
        room.round.as_mut().unwrap().duration_s = 0.001;
        room.tick(0.0);
        assert_eq!(room.round.as_ref().unwrap().phase, crate::ctf::CtfPhase::Ended);
    }
    s.maintain_matches().await; s.maintain_matches().await;
    let data = s.data.lock().await;
    assert_eq!(data.completed_results.len(), 1);
    assert_eq!(data.profiles.values().map(|p| p.progression.matches).sum::<u32>(), 6);
    for (_, identity) in &roster {
        let profile = &data.profiles[identity["profile_id"].as_str().unwrap()];
        assert_eq!(profile.progression.career.by_mode["skirmish"].matches, 1);
        assert_eq!(profile.progression.career.by_mode["skirmish"].draws, 1);
        assert!(!profile.progression.career.by_mode.contains_key("competitive"));
    }
    drop(data);
    let history = s.handle(&roster[0].0, json!({"action":"career_history","mode":"skirmish"})).await.unwrap();
    assert_eq!(history["matches"].as_array().unwrap().len(), 1);
    assert_eq!(history["matches"][0]["mode"], "skirmish");
    cleanup(s).await;
}

#[tokio::test]
async fn skirmish_verified_rewards_are_nonranked_and_cannot_be_duplicated() {
    let s = alpha_server();
    let mut world = 0;
    for (index, hero) in ["tank", "tank", "ae86", "ae86", "cx30", "cx30"].iter().enumerate() {
        let (player, _, _) = client(&s, &format!("3v3 result {index}")).await;
        let joined = mode(&s, &player, "skirmish", hero).await;
        assert_eq!(joined["status"], "joined");
        world = joined["world_id"].as_u64().unwrap() as usize;
        if index == 0 { assert!(s.record_completed_match(world, Team::Red, "3v3-incomplete").await.is_err()); }
    }
    for _ in 0..2 { s.record_completed_match(world, Team::Red, "trusted-3v3-result").await.unwrap(); }
    let data = s.data.lock().await;
    assert_eq!(data.completed_results.len(), 1);
    assert_eq!(data.profiles.values().map(|p| p.progression.matches).sum::<u32>(), 6);
    assert_eq!(data.profiles.values().map(|p| p.progression.competitive_wins).sum::<u32>(), 0);
    assert_eq!(data.profiles.values().map(|p| p.progression.quickplay_wins).sum::<u32>(), 3);
    assert_eq!(data.profiles.values().map(|p| p.progression.career.by_mode["skirmish"].wins).sum::<u64>(), 3);
    drop(data); cleanup(s).await;
}

#[tokio::test]
async fn skirmish_flexible_composition_remains_training_without_progression() {
    let s = alpha_server(); s.alpha.lock().await.enforce_roles = false;
    let mut world = 0;
    for index in 0..6 {
        let (player, _, _) = client(&s, &format!("3v3 training {index}")).await;
        let joined = mode(&s, &player, "skirmish", "tank").await;
        assert_eq!(joined["status"], "joined"); world = joined["world_id"].as_u64().unwrap() as usize;
        s.spawn(&player, "streaming_endless_city", "tank").await.unwrap();
        if index < 5 {
            assert_eq!(s.runtimes.lock().await[&world].lock().await.round.as_ref().unwrap().phase,crate::ctf::CtfPhase::Waiting);
        }
    }
    let runtime = s.runtimes.lock().await[&world].clone();
    {
        let mut room = runtime.lock().await;
        assert_eq!(room.round.as_ref().unwrap().phase, crate::ctf::CtfPhase::Running);
        assert!(room.round.as_ref().unwrap().training);
        room.round.as_mut().unwrap().duration_s = 0.001; room.tick(0.0);
    }
    s.maintain_matches().await; s.maintain_matches().await;
    let data = s.data.lock().await;
    assert_eq!(data.completed_results.len(), 1);
    assert_eq!(data.profiles.values().map(|p| p.progression.matches).sum::<u32>(), 0);
    assert!(data.profiles.values().all(|p| !p.progression.career.by_mode.contains_key("skirmish")));
    assert_eq!(data.profiles.values().map(|p| p.progression.career.by_mode["training"].matches).sum::<u64>(), 6);
    drop(data); cleanup(s).await;
}

#[tokio::test]
async fn match_formats_fill_compatible_lobbies_and_allocate_bounded_concurrent_games() {
    let mut s=alpha_server();s.max_active_worlds=4;s.max_players=40;
    let mut first=Vec::new();
    for mode_name in ["quickplay","competitive"] {for size in [3,5] {
        let (player,_,view)=client(&s,&format!("{mode_name} {size}")).await;
        let joined=s.handle(&player,json!({"action":"mode_join","mode":mode_name,"team_size":size})).await.unwrap();
        assert_eq!(joined["status"],"joined");assert_eq!(joined["team_size"],size);
        let world=joined["world_id"].as_u64().unwrap() as usize;
        let packet:Value=serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
        let active=&packet["data"]["alpha"]["active"];
        assert_eq!(active["mode"],mode_name);assert_eq!(active["team_size"],size);assert_eq!(active["capacity"],size*2);
        assert_eq!(packet["data"]["worlds"].as_array().unwrap().iter().find(|w|w["id"]==world).unwrap()["team_size"],size);
        assert_eq!(s.runtimes.lock().await[&world].lock().await.round.as_ref().unwrap().team_size,size as usize);
        first.push((player,world,mode_name,size));
    }}
    assert_eq!(first.iter().map(|(_,w,_,_)|*w).collect::<std::collections::HashSet<_>>().len(),4);
    let qp3=first[0].1;
    for i in 1..6 {let (p,_,_)=client(&s,&format!("QP3 fill {i}")).await;let joined=s.handle(&p,json!({"action":"mode_join","mode":"quickplay","team_size":3})).await.unwrap();assert_eq!(joined["world_id"],qp3);}
    let (overflow,_,view)=client(&s,"QP3 overflow").await;
    assert_eq!(s.handle(&overflow,json!({"action":"mode_join","mode":"quickplay","team_size":3})).await.unwrap()["status"],"queued");
    let snapshot:Value=serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();assert_eq!(snapshot["data"]["alpha"]["queue"]["team_size"],3);
    let (five,_,_)=client(&s,"QP5 not blocked").await;
    assert_eq!(s.handle(&five,json!({"action":"mode_join","mode":"quickplay","team_size":5})).await.unwrap()["world_id"],first[1].1);
    s.handle(&first[3].0,json!({"action":"mode_leave"})).await.unwrap();s.maintain_alpha().await;
    let second=s.alpha.lock().await.members[&overflow].world;assert_ne!(second,qp3);assert_eq!(s.runtimes.lock().await.len(),4);
    assert_eq!(s.alpha.lock().await.members[&overflow].team_size,3);
    cleanup(s).await;
}

#[tokio::test]
async fn invalid_match_sizes_do_not_release_existing_seats_and_missing_size_defaults_to_five() {
    let s=alpha_server();let (player,_,_)=client(&s,"Size validation").await;
    let first=mode(&s,&player,"competitive","").await;assert_eq!(first["team_size"],5);
    for size in [json!(0),json!(4),json!(999),json!("3"),json!(null)] {
        assert!(s.handle(&player,json!({"action":"mode_join","mode":"quickplay","team_size":size})).await.is_err());
        assert_eq!(s.connections.lock().await[&player].world_id,Some(first["world_id"].as_u64().unwrap() as usize));
    }
    cleanup(s).await;
}

#[tokio::test]
async fn competitive_three_by_three_uses_size_roles_and_records_size_without_changing_rules() {
    let mut s=alpha_server();s.max_active_worlds=2;
    let mut players=Vec::new();let mut world=0;
    for (index,hero) in ["tank","tank","brz","brz","cx30","cx30"].into_iter().enumerate(){
        let (player,identity,_)=client(&s,&format!("Competitive three {index}")).await;
        let joined=s.handle(&player,json!({"action":"mode_join","mode":"competitive","team_size":3,"hero":hero})).await.unwrap();
        assert_eq!(joined["status"],"joined");world=joined["world_id"].as_u64().unwrap() as usize;
        s.spawn(&player,"streaming_endless_city",crate::alpha::policy::hero(hero).unwrap().vehicle).await.unwrap();players.push((player,identity));
    }
    let runtime=s.runtimes.lock().await[&world].clone();{
        let room=runtime.lock().await;assert_eq!(room.round.as_ref().unwrap().phase,crate::ctf::CtfPhase::Running);assert_eq!(room.round.as_ref().unwrap().mode,"competitive");assert_eq!(room.round_view().unwrap().team_size,3);
    }
    s.record_completed_match(world,Team::Red,"competitive-three-format").await.unwrap();
    let history=s.handle(&players[0].0,json!({"action":"career_history"})).await.unwrap();assert_eq!(history["matches"][0]["team_size"],3);assert_eq!(history["matches"][0]["mode"],"competitive");
    let (outsider,_,_)=client(&s,"New round entrant").await;
    let newer=s.handle(&outsider,json!({"action":"mode_join","mode":"competitive","team_size":3})).await.unwrap();assert_eq!(newer["status"],"joined");assert_ne!(newer["world_id"],world);
    let original=players[0].0.clone();let team=s.alpha.lock().await.members[&original].team;
    s.disconnect(&original).await;let (resumed,_,_)=client(&s,"Resumed competition").await;
    s.handle(&resumed,json!({"action":"identify","token":players[0].1["token"]})).await.unwrap();
    let member=s.alpha.lock().await.members[&resumed].clone();assert_eq!(member.world,world);assert_eq!(member.mode,crate::alpha::Mode::Competitive);assert_eq!(member.team_size,3);assert_eq!(member.team,team);
    cleanup(s).await;
}

#[tokio::test]
async fn old_match_results_cannot_interrupt_another_world_or_a_reused_round() {
    use crate::alpha::career::{CareerMatch,CareerParticipant};
    let s=server(2,10);let (away,away_identity,_)=client(&s,"Moved to new game").await;let (current,current_identity,_)=client(&s,"Current result viewer").await;
    let (away_tx,mut away_rx)=crate::outbox::channel();let (current_tx,mut current_rx)=crate::outbox::channel();
    {let mut clients=s.connections.lock().await;let peer=clients.get_mut(&away).unwrap();peer.world_id=Some(2);peer.tx=away_tx;let peer=clients.get_mut(&current).unwrap();peer.world_id=Some(1);peer.tx=current_tx;}
    let mut room=WorldRuntime::new(1,"road_precision").unwrap();let mut round=crate::ctf::CtfRound::new("quickplay",false,[[0.0,0.0,0.0],[50.0,0.0,0.0]]).unwrap();round.match_id="ended-current-round".into();round.phase=crate::ctf::CtfPhase::Ended;room.round=Some(round);s.runtimes.lock().await.insert(1,Arc::new(Mutex::new(room)));s.matches.lock().await.ended.insert(1,timestamp());
    let mut record=CareerMatch{match_id:"ended-current-round".into(),world_id:1,mode:crate::alpha::Mode::Quickplay,team_size:Some(3),map:"road_precision".into(),ended_at:timestamp(),participants:vec![CareerParticipant{profile_id:away_identity["profile_id"].as_str().unwrap().into(),name:"Moved to new game".into(),team:Some("red".into()),hero:"brz".into(),..Default::default()},CareerParticipant{profile_id:current_identity["profile_id"].as_str().unwrap().into(),name:"Current result viewer".into(),team:Some("blue".into()),hero:"brz".into(),..Default::default()}],..Default::default()};
    s.persist_record(&record).await.unwrap();
    assert!(away_rx.try_recv().is_err(),"a participant now in world2 must not receive a world1 result overlay");
    let packet:Value=serde_json::from_str(&current_rx.try_recv().unwrap()).unwrap();assert_eq!(packet["type"],"match_result");assert_eq!(packet["data"]["team_size"],3);
    record.match_id="old-round-archive-retry".into();s.persist_record(&record).await.unwrap();
    assert!(current_rx.try_recv().is_err(),"world ID reuse cannot show the result of a different round");
    assert_eq!(s.data.lock().await.profiles[away_identity["profile_id"].as_str().unwrap()].progression.career.summary.sessions,2,"departed participants still receive durable career records");
    cleanup(s).await;
}

#[tokio::test]
async fn only_world_owner_can_switch_and_persist_tire_thermals() {
    let s = server(2, 10);
    let (owner, _, view) = client(&s, "Tire host").await;
    let (guest, _, _) = client(&s, "Tire guest").await;
    let default = crate::tire_thermals::server_default();
    let id = world(&s, &owner, "Rubber range", "", true).await;
    let published: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(published["data"]["default_tire_thermals"], default);
    s.handle(&owner, json!({"action":"world_join","world_id":id})).await.unwrap();
    let runtime = s.runtimes.lock().await[&id].clone();
    assert_eq!(runtime.lock().await.physics.tire_thermals, default);
    let switch = |enabled| json!({"action":"world_tire_thermals","world_id":id,"enabled":enabled});
    assert!(s.handle(&guest, switch(!default)).await.is_err());
    assert_eq!(runtime.lock().await.physics.tire_thermals, default);
    for enabled in [!default, default] {
        s.handle(&owner, switch(enabled)).await.unwrap();
        assert_eq!(runtime.lock().await.physics.tire_thermals, enabled);
        let saved: SocialData = serde_json::from_slice(&std::fs::read(&s.path).unwrap()).unwrap();
        assert_eq!(saved.worlds[&id].tire_thermals, enabled);
    }
    let create = |choice: Value| json!({"action":"world_create","name":"Manual choice",
        "map":"road_precision","listed":true,"tire_thermals":choice});
    assert!(s.handle(&owner, create(json!("false"))).await.is_err());
    let manual = s.handle(&owner, create(json!(!default))).await.unwrap()["world_id"].as_u64().unwrap() as usize;
    s.handle(&guest, json!({"action":"world_join","world_id":manual})).await.unwrap();
    assert_eq!(s.runtime(&guest).await.unwrap().lock().await.physics.tire_thermals, !default);
    let saved: SocialData = serde_json::from_slice(&std::fs::read(&s.path).unwrap()).unwrap();
    assert_eq!(saved.worlds[&manual].tire_thermals, !default);
    assert_eq!(saved.worlds[&id].tire_thermals, default);
    cleanup(s).await;
}

#[tokio::test]
async fn reads_leave_other_social_subscribers_alone_and_mutations_still_broadcast() {
    let s = server(2, 10);
    let (a, identity, mut a_view) = client(&s, "Reader").await;
    let (b, _, mut b_view) = client(&s, "Observer").await;
    a_view.borrow_and_update();
    b_view.borrow_and_update();
    // Make both projections stale so wire deduplication cannot mask a full broadcast.
    let actor = identity["profile_id"].as_str().unwrap();
    s.data.lock().await.profiles.get_mut(actor).unwrap().name = "Changed".into();
    s.handle(&a, json!({"action":"career_history"})).await.unwrap();
    assert!(!a_view.has_changed().unwrap() && !b_view.has_changed().unwrap());
    s.handle(&a, json!({"action":"refresh"})).await.unwrap();
    assert!(a_view.has_changed().unwrap() && !b_view.has_changed().unwrap());
    let view: Value = serde_json::from_str(a_view.borrow_and_update().as_deref().unwrap()).unwrap();
    assert_eq!(view["data"]["profile"]["name"], "Changed");
    let id = world(&s, &b, "Shared range", "", true).await;
    assert!(a_view.has_changed().unwrap() && b_view.has_changed().unwrap());
    let outsider: Value = serde_json::from_str(a_view.borrow().as_deref().unwrap()).unwrap();
    let listed = outsider["data"]["worlds"].as_array().unwrap().iter().find(|w| w["id"] == id).unwrap();
    assert!(listed["invite_code"].is_null());
    assert_eq!(listed["members"], json!([]));
    cleanup(s).await;
}

#[tokio::test]
async fn additional_game_masters_require_registered_profile_ids() {
    let mut s = server(4, 10);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let (original, original_id, _) = client(&s, "Original").await;
    let (first, first_id, _) = client(&s, "First").await;
    let (second, second_id, _) = client(&s, "Second").await;
    let (ordinary, _, _) = client(&s, "Ordinary").await;
    s.staff.master = original_id["profile_id"].as_str().unwrap().to_owned();
    for id in [&first_id, &second_id] {
        s.staff.staging_masters.insert(id["profile_id"].as_str().unwrap().to_owned());
    }
    let review = json!({"action":"pair_scenes_get"});
    for socket in [&original, &first, &second, &ordinary] {
        assert!(s.handle(socket, review.clone()).await.is_err(), "guests cannot administer");
    }
    for (socket, login) in [(&original,"master_original"), (&first,"master_first"), (&second,"master_second"), (&ordinary,"master_ordinary")] {
        s.handle(socket, json!({"action":"account_register","login":login,
            "password":"long player passphrase for testing","name":"Test"})).await.unwrap();
    }
    for (socket, identity) in [(&original,&original_id), (&first,&first_id), (&second,&second_id)] {
        assert!(s.handle(socket, review.clone()).await.is_ok());
        let data = s.data.lock().await;
        let profile = data.profile(identity["profile_id"].as_str().unwrap()).unwrap();
        let permissions = s.staff.permissions(profile);
        assert!(permissions.game_master && permissions.edit_characters && permissions.edit_main_world);
        assert!(s.full_garage(socket, profile));
    }
    assert!(s.handle(&ordinary, review.clone()).await.is_err());
    s.staff.staging_masters.remove(first_id["profile_id"].as_str().unwrap());
    assert!(s.handle(&first, review.clone()).await.is_err());
    assert!(s.handle(&second, review.clone()).await.is_ok());
    assert!(s.handle(&original, review).await.is_ok());
    cleanup(s).await;
}

#[tokio::test]
async fn game_master_controls_roster_main_world_and_matchmaking() {
    let mut s = server(4, 10);
    s.accounts = Some(AccountAccess::default());
    let (owner, identity, _) = client(&s, "Owner").await;
    let owner_id = identity["profile_id"].as_str().unwrap().to_owned();
    s.staff.master = owner_id.clone();
    let (other, other_identity, _) = client(&s, "Owner").await;
    let driver = json!({"name":"New driver","gender":"female","vehicle":"brz","outfit":"shop-crew","color":"#123456","accent":"#654321"});
    let create = json!({"action":"roster_save","driver":driver,"game_master":true,"profile_id":owner_id});
    let review = json!({"action":"pair_scenes_get","game_master":true,"profile_id":owner_id});
    assert!(s.handle(&owner, review.clone()).await.is_err());
    assert!(s.handle(&owner, create.clone()).await.is_err(), "configured guest must register");
    let register = |login:&str| json!({"action":"account_register","login":login,"password":"long player passphrase for testing","name":"Owner"});
    s.handle(&owner, register("game_owner")).await.unwrap();
    s.handle(&other, register("other_user")).await.unwrap();
    assert!(s.handle(&other, review.clone()).await.is_err());
    let draft = s.handle(&owner, json!({"action":"pair_scenes_get"})).await.unwrap();
    assert_eq!(draft["version"], 1);
    assert!(!draft["scenes"].as_array().unwrap().is_empty());
    let character = s.handle(&owner, create.clone()).await.unwrap()["driver_id"].as_str().unwrap().to_string();
    assert!(s.handle(&other, create.clone()).await.is_err());
    let mut edit = create.clone(); edit["driver"]["id"] = json!(character); edit["driver"]["name"] = json!("Updated");
    s.handle(&owner, edit).await.unwrap();
    let equip = json!({"action":"character_equip","character":{"id":"mara-vega","outfit":"shop-crew","driver_id":character}});
    s.handle(&other, equip.clone()).await.unwrap();
    let mut invalid = equip; invalid["character"]["driver_id"] = json!("custom-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-female");
    assert!(s.handle(&other, invalid).await.is_err());

    let map = crate::harbor::quickplay_maps().into_iter().next().unwrap();
    let world_id = s.handle(&other, json!({"action":"world_create","name":"My arena","map":map,"listed":true})).await.unwrap()["world_id"].as_u64().unwrap();
    let authorize = |action,enabled| json!({"action":action,"world_id":world_id,"enabled":enabled,"game_master":true});
    assert!(s.handle(&other,authorize("world_set_main",true)).await.is_err());
    assert!(s.handle(&other,authorize("world_approve",true)).await.is_err());
    assert!(s.handle(&other,json!({"action":"mode_join","mode":"quickplay","map":map})).await.is_err());
    s.handle(&owner,authorize("world_set_main",true)).await.unwrap();
    let handling = json!({"action":"world_tire_thermals","world_id":world_id,"enabled":true});
    assert!(s.handle(&other,handling.clone()).await.is_err());
    assert!(s.handle(&other,json!({"action":"world_delete","world_id":world_id})).await.is_err());
    s.staff.worlds.insert(other_identity["profile_id"].as_str().unwrap().to_owned());
    assert!(s.handle(&other, review).await.is_err());
    s.handle(&other,handling).await.unwrap();
    assert!(s.handle(&other,create).await.is_err());
    assert!(s.handle(&other,authorize("world_approve",true)).await.is_err());
    s.handle(&owner,authorize("world_approve",true)).await.unwrap();
    let joined = s.handle(&other,json!({"action":"mode_join","mode":"quickplay","map":"forged"})).await.unwrap();
    assert_eq!(joined["map"],map);
    let room = joined["world_id"].as_u64().unwrap() as usize;
    assert_eq!(s.data.lock().await.match_source(room),Some(world_id as usize));
    let stored = database::load_or_import(&s.path.with_extension("sqlite3"),&s.path).unwrap();
    assert_eq!(stored.authored.drivers[&character].name,"Updated");
    assert_eq!(stored.match_source(room),Some(world_id as usize));
    s.handle(&owner,authorize("world_approve",false)).await.unwrap();
    assert!(s.handle(&owner,json!({"action":"world_join","world_id":room})).await.is_err());
    s.handle(&owner,authorize("world_approve",true)).await.unwrap();
    assert_eq!(s.data.lock().await.match_source(room), None, "old revision stays out of rotation");
    cleanup(s).await;
}


#[tokio::test]
async fn garage_departure_releases_only_its_own_seat_and_unconfirmed_vehicle() {
    let s = server(3, 6);
    let (owner, _, _) = client(&s, "Builder").await;
    let (p, _, _) = client(&s, "Driver").await;
    let hub = world(&s, &owner, "Harbor", "", true).await;
    let join = |tag| json!({"action":"world_join","world_id":hub,"garage_departure":tag});
    let end = |tag, entered| json!({"action":"garage_departure_finish","world_id":hub,"garage_departure":tag,"entered":entered});
    assert_eq!(s.handle(&p, join("a")).await.unwrap()["garage_departure"], "a");
    assert_eq!(s.handle(&p, join("b")).await.unwrap()["garage_departure"], "b");
    assert_eq!(s.handle(&p, end("a",false)).await.unwrap()["released"], false);
    assert!(s.spawn_for_departure(&p, "road_precision", "brz", Some("a")).await.is_err());
    s.spawn_for_departure(&p, "road_precision", "brz", Some("b")).await.unwrap();
    let room = s.runtime(&p).await.unwrap();
    assert!(room.lock().await.physics.vehicles.contains_key(&p));
    assert_eq!(s.handle(&p, end("b", false)).await.unwrap()["released"], true);
    assert!(s.runtime(&p).await.is_err());
    assert!(!room.lock().await.physics.vehicles.contains_key(&p));

    s.handle(&p, join("c")).await.unwrap();
    s.spawn_for_departure(&p, "road_precision", "brz", Some("c")).await.unwrap();
    s.handle(&p, end("c",true)).await.unwrap();
    assert_eq!(s.handle(&p, end("c",false)).await.unwrap()["released"], false);
    assert!(s.handle(&p, join("d")).await.unwrap()["garage_departure"].is_null());
    assert_eq!(s.handle(&p, end("d",false)).await.unwrap()["released"], false);
    assert!(s.runtime(&p).await.is_ok());
    s.handle(&p, json!({"action":"world_leave"})).await.unwrap();
    s.handle(&p, join("e")).await.unwrap();
    s.disconnect(&p).await;
    assert!(s.runtime(&p).await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn garage_ride_only_applies_at_first_practice_spawn() {
    for kind in ["sandbox", "quickplay"] {
        let s = alpha_server();
        let (player, _, _) = client(&s, "Suspension test").await;
        let joined = mode(&s, &player, kind, "brz").await;
        let map = joined["map"].as_str().unwrap();
        let tune = json!({"height":2,"spring":-2,"compression":-1,"rebound":1,"front":1,"rear":-1});
        if kind == "sandbox" {
            assert!(s.spawn_with_ride(&player, map, "brz", None, Some(&json!({"height":99}))).await.is_err());
            assert!(!s.runtime(&player).await.unwrap().lock().await.physics.vehicles.contains_key(&player));
        }
        s.spawn_with_ride(&player, map, "brz", None, Some(&tune)).await.unwrap();
        s.spawn_with_ride(&player, map, "brz", None, Some(&json!({"height":-2}))).await.unwrap();
        let runtime = s.runtime(&player).await.unwrap();
        {
            let room = runtime.lock().await;
            let car = &room.physics.vehicles[&player];
            let c = car.config;
            let stock = crate::vehicle_setup::BRZ;
            let height = c.nominal_chassis_y(0.) - stock.nominal_chassis_y(0.);
            if kind == "sandbox" {
                assert!((height - 0.02).abs() < 1e-5);
                assert_eq!(c.damper_scale, [0.9, 1.1]);
                let k = room.physics.wheels[&car.body][0].stiffness;
                assert!((k - stock.mass * 9.81 / 4. / stock.suspension_sag * 0.8).abs() < 0.1);
            } else {
                assert_eq!(height, 0.);
                assert_eq!(c.damper_scale, [1.; 2]);
            }
        }
        cleanup(s).await;
    }
}

#[tokio::test]
async fn water_recovery_skips_only_the_current_free_drive_water_timer() {
    let s = server(3, 8);
    let (driver, _, _) = client(&s, "Water recovery driver").await;
    s.spawn(&driver, "road_precision", "brz").await.unwrap();
    let runtime = s.runtime(&driver).await.unwrap();
    let (mut request, body) = {
        let mut room = runtime.lock().await;
        let body = room.physics.vehicles[&driver].body;
        room.physics.defeat_from_environment(&driver, "water");
        let health = &room.physics.vehicle_health[&driver];
        assert!(health.respawn_remaining_s > 0.);
        (json!({"action":"water_recovery","world":room.game.room_id,"vehicle":"brz",
            "damage_seq":health.damage_seq,"deaths":health.deaths}), body)
    };
    for (field, stale) in [("world", json!(9999)), ("vehicle", json!("tank")),
        ("damage_seq", json!(0)), ("deaths", json!(0))] {
        let mut stale_request = request.clone();
        stale_request[field] = stale;
        assert!(s.handle(&driver, stale_request).await.is_err());
    }
    {
        let mut room = runtime.lock().await;
        room.physics.vehicle_health.get_mut(&driver).unwrap().last_damage_kind = "impact".into();
    }
    assert!(s.handle(&driver, request.clone()).await.is_err());
    {
        let mut room = runtime.lock().await;
        room.physics.vehicle_health.get_mut(&driver).unwrap().last_damage_kind = "water".into();
        room.physics.set_combat_allowed(true);
    }
    assert!(s.handle(&driver, request.clone()).await.is_err());
    runtime.lock().await.physics.set_combat_allowed(false);
    assert_eq!(s.handle(&driver, request.clone()).await.unwrap()["queued"], true);
    assert_eq!(s.handle(&driver, request.clone()).await.unwrap()["queued"], true);
    {
        let mut room = runtime.lock().await;
        let h = &room.physics.vehicle_health[&driver];
        assert!(h.defeated && h.respawn_remaining_s == 0.);
        room.physics.advance_vehicle_lives(crate::physics::SIMULATION_DT);
        let h = &room.physics.vehicle_health[&driver];
        assert!(!h.defeated);
        assert_eq!((h.deaths, h.stats.respawns), (1, 1));
        assert_eq!(room.physics.vehicles[&driver].body, body);
    }
    request["target"] = json!("another-player");
    assert!(s.handle(&driver, request).await.is_err());
    cleanup(s).await;
}

#[tokio::test]
async fn staging_regional_road_trials_use_supported_ground_without_a_runway() {
    let mut server = alpha_server();
    server.private_staging = true;
    let (player, _, _) = client(&server, "Fleet driver").await;
    let joined = server.handle(&player, json!({"action":"mode_join","mode":"sandbox",
        "map":"binational_practice","hero":"brz"})).await.unwrap();
    let id = joined["world_id"].as_u64().unwrap();
    let launch = |vehicle:&str| json!({"action":"staging_fleet_select","world_id":id,"vehicle":vehicle});
    let mut invalid = launch("stage-supra-1998");
    invalid["runway_id"] = json!("regional-runway-san");
    assert!(server.handle(&player,invalid).await.is_err());
    for machine in ["stage-zbl-excavator","stage-forklift","stage-tatra-815"] {
        assert!(server.handle(&player,launch(machine)).await.is_err());
    }
    let runtime = server.runtime(&player).await.unwrap();
    let normalized: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../assets/normalized-road.json")).unwrap();
    assert_eq!(normalized.len(), 38);
    for regional_only in ["review-miata-mx5-base", "review-civic-ek9-spoon", "review-wrx-sti-sti"] {
        assert!(server.handle(&player, launch(regional_only)).await.is_err());
    }
    for car in ["stage-supra-1998","stage-nissan-gt-r-black-edition"].into_iter()
        .chain(normalized.iter().map(|v| v["id"].as_str().unwrap()).filter(|id| !matches!(*id, "review-miata-mx5-base" | "review-civic-ek9-spoon" | "review-wrx-sti-sti"))) {
        server.handle(&player,launch(car)).await.unwrap();
        let room = runtime.lock().await;
        assert_eq!(room.game.entities[&player].vehicle_id.as_deref(),Some(car));
        assert!(room.physics.vehicles[&player].config.wheeled_ground());
        assert!(!room.physics.combat_allowed());
    }
}
