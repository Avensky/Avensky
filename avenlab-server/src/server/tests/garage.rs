use super::*;

#[tokio::test]
async fn private_portal_admin_can_review_the_fleet_but_never_spend_or_grant_titles() {
    let mut s = server(2, 6);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let registered = s.staging_account(&json!({"action":"register","name":"Review Driver",
        "login":"garage-reviewer","password":"a test-only garage passphrase"})).await.unwrap();
    let profile = registered["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, profile);
    db.execute_batch("ALTER TABLE testers ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
        UPDATE testers SET admin=1 WHERE email='tester';").unwrap();
    let session = "b".repeat(64);
    let expiry = timestamp() + 600;
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)", rusqlite::params![session,expiry]).unwrap();
    let (driver, view, _messages) = test_socket(&s).await;
    s.attach_staging_profile(&driver, profile, crate::net::staging_now_ms(), expiry, Some(&session), false).await.unwrap();
    let saved = s.handle(&driver, json!({"action":"character_create","name":"Test Driver",
        "style":"street","body":"male"})).await.unwrap();
    s.publish_for(Some(&driver)).await;
    let received: Value = serde_json::from_str(view.borrow().as_ref().unwrap()).unwrap();
    assert_eq!(received["data"]["full_garage"], true);
    assert_eq!(received["data"]["permissions"]["game_master"], false);
    let slot = &saved["profile"]["active_character_id"];
    let save = json!({"action":"hero_loadout_save","hero":"enforcer","appearance":{"body":"#123456"},
        "character_slot_id":slot});
    s.handle(&driver, save.clone()).await.unwrap();
    let buy = json!({"action":"garage_suspension_buy","character_slot_id":slot,"vehicle":"brz",
        "kit":"springs","price":450,"garage_revision":0,"confirm":true});
    assert!(s.handle(&driver, buy).await.unwrap_err().contains("Developer"));
    let claim = json!({"action":"garage_build_claim","character_slot_id":slot,"base":"supra",
        "vehicle":"review-gr-supra-a91-cf","garage_revision":0,"confirm":true});
    assert!(s.handle(&driver, claim).await.unwrap_err().contains("Developer"));
    {
        let data = s.data.lock().await;
        let current = data.profile(profile).unwrap();
        assert_eq!(json!(current.progression.garage_vehicles()), json!(["brz"]));
        assert!(!s.full_garage("other-socket", current));
        s.private_staging = false;
        assert!(!s.full_garage(&driver, current));
        s.private_staging = true;
    }
    s.disconnect_locked(&driver).await;
    assert!(!s.accounts.as_ref().unwrap().garage_reviewer(&driver,profile));
    db.execute("UPDATE testers SET admin=0", []).unwrap();
    let (ordinary, _, _rx) = test_socket(&s).await;
    s.attach_staging_profile(&ordinary, profile, crate::net::staging_now_ms(), expiry, Some(&session), false).await.unwrap();
    assert!(s.handle(&ordinary, save).await.is_err());
    drop(db);
    cleanup(s).await;
}

#[tokio::test]
async fn garage_build_claim_is_staging_only_per_career_and_complimentary() {
    let mut s = server(2, 6);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let registered = s.staging_account(&json!({"action":"register","name":"Build Driver",
        "login":"garage-builds","password":"a test-only garage passphrase"})).await.unwrap();
    let owner = registered["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, owner);
    db.execute_batch("ALTER TABLE testers ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;").unwrap();
    let session = "a".repeat(64);
    let expiry = timestamp() + 600;
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)", rusqlite::params![session,expiry]).unwrap();
    let (driver, _view, _messages) = test_socket(&s).await;
    s.attach_staging_profile(&driver, owner, crate::net::staging_now_ms(), expiry, Some(&session), false).await.unwrap();
    let create = |name: &str| json!({"action":"character_create","name":name,"style":"street","body":"male"});
    let first = s.handle(&driver, create("First Driver")).await.unwrap();
    let slot = &first["profile"]["active_character_id"];
    let claim = json!({"action":"garage_build_claim","character_slot_id":slot,"base":"supra",
        "vehicle":"review-gr-supra-a91-cf","garage_revision":0,"confirm":true});
    assert!(s.handle(&driver, claim.clone()).await.unwrap_err().contains("own"));
    // A pre-ownership save has a titled Supra and an unchanged wallet.
    {
        let mut data = s.data.lock().await;
        let p = &mut data.profiles.get_mut(owner).unwrap().progression;
        p.default_hero = "supra".into();
        p.cash = 3800;
        p.credits = 25;
        assert!(p.garage_vehicles().contains("supra"));
    }
    s.private_staging = false;
    assert!(s.handle(&driver, claim.clone()).await.is_err());
    s.private_staging = true;
    for (key, forged) in [
        ("character_slot_id", json!("other")), ("base", json!("stage-supra-1998")),
        ("vehicle", json!("review-supra-jza80-varis")), ("vehicle", json!("supra")),
        ("vehicle", json!("review-w09-trx-recovery")), ("vehicle", json!("not-installed")),
        ("price", json!(1)), ("confirm", Value::Null), ("garage_revision", json!(2))
    ] {
        let mut request = claim.clone();
        request[key] = forged;
        assert!(s.handle(&driver, request).await.is_err(), "{key}");
    }
    let (a, b) = tokio::join!(s.handle(&driver, claim.clone()), s.handle(&driver, claim.clone()));
    let receipt = a.unwrap();
    assert_eq!(receipt, b.unwrap());
    assert_eq!(receipt["charged"], 0);
    assert_eq!(receipt["cash"], 3800);
    assert_eq!(receipt["garage_revision"], 1);
    assert_eq!(receipt["garage_vehicles"], json!(["brz","review-gr-supra-a91-cf","supra"]));
    let mut other = claim.clone();
    other["vehicle"] = json!("review-gr-supra-lb-silhouette");
    assert!(s.handle(&driver, other.clone()).await.is_err());
    other["garage_revision"] = json!(1);
    let both = s.handle(&driver, other).await.unwrap();
    assert_eq!(both["garage_revision"], 2);
    let second = s.handle(&driver, create("Second Driver")).await.unwrap();
    assert_eq!(second["profile"]["progression"]["garage_vehicles"], json!(["brz"]));
    assert!(s.handle(&driver, claim).await.is_err());
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let old = saved.profile(owner).unwrap().characters[slot.as_str().unwrap()].inactive.as_ref().unwrap();
    assert_eq!((old.cash, old.credits, old.garage_revision), (3800, 25, 2));
    assert_eq!(json!(old.garage_vehicles()), both["garage_vehicles"]);
    drop(db);
    cleanup(s).await;
}

#[tokio::test]
async fn garage_access_follows_the_active_career_and_server_permissions() {
    let mut s = server(1, 4);
    s.accounts = Some(AccountAccess::default());
    let (player, identity, _) = client(&s, "Driver").await;
    let owner = identity["profile_id"].as_str().unwrap();
    let create = |name: &str| json!({
        "action":"character_create", "name":name, "style":"street", "body":"male"
    });
    let first = s.handle(&player, create("First Driver")).await.unwrap();
    let slot = &first["profile"]["active_character_id"];
    let progress = &first["profile"]["progression"];
    assert_eq!(progress["garage_vehicles"], json!(["brz"]));
    assert_eq!(progress["garage_suspension"], json!({}));
    assert_eq!(progress["garage_revision"], 0);
    let save = |hero: &str| json!({
        "action":"hero_loadout_save", "hero":hero, "vehicle":"brz", "game_master":true,
        "make_default":true, "appearance":{"body":"#123456"}
    });
    assert!(s.handle(&player, save("ae86")).await.is_err());
    s.handle(&player, save("brz")).await.unwrap(); // older, single-career client
    let mut stale = save("brz");
    stale["cosmetics_revision"] = progress["cosmetics_revision"].clone();
    assert!(s.handle(&player, stale).await.is_err());
    let mut data = s.data.lock().await;
    let profile = data.profiles.get_mut(owner).unwrap();
    assert!(profile.player_view(false)["progression"].get("garage_vehicles").is_none());
    crate::rookie_cup::award(&mut profile.progression, "heat-1", 90000, 1000);
    drop(data);
    let mut titled = save("ae86");
    titled["character_slot_id"] = slot.clone();
    s.handle(&player, titled.clone()).await.unwrap();
    s.handle(&player, json!({"action":"account_register","login":"garage_first",
        "password":"a garage test passphrase","name":"Garage Driver"})).await.unwrap();
    let second = s.handle(&player, create("Second Driver")).await.unwrap();
    assert_eq!(second["profile"]["progression"]["garage_vehicles"], json!(["brz"]));
    assert!(s.handle(&player, titled).await.is_err());
    assert!(s.handle(&player, save("brz")).await.is_err());
    let mut preview = save("enforcer");
    preview["character_slot_id"] = second["profile"]["active_character_id"].clone();
    assert!(s.handle(&player, preview.clone()).await.is_err());
    s.staff.master = owner.into();
    s.handle(&player, preview.clone()).await.unwrap();
    s.staff.master.clear();
    assert!(s.handle(&player, preview).await.is_err());
    let back = s.handle(&player, json!({"action":"character_select", "character_id":slot})).await.unwrap();
    assert_eq!(back["profile"]["progression"]["garage_vehicles"], json!(["ae86", "brz"]));
    cleanup(s).await;
}

#[tokio::test]
async fn garage_purchase_checks_approval_fit_price_balance_and_exactly_once_ownership() {
    let mut s = server(1, 4);
    s.accounts = Some(AccountAccess::default());
    let (player, identity, _) = client(&s, "Owner").await;
    let owner = identity["profile_id"].as_str().unwrap();
    let create = |name: &str| json!({
        "action":"character_create", "name":name, "style":"street", "body":"male"
    });
    let first = s.handle(&player, create("Career One")).await.unwrap();
    let slot = &first["profile"]["active_character_id"];
    let buy = json!({
        "action":"garage_suspension_buy", "character_slot_id":slot, "vehicle":"brz",
        "kit":"springs", "price":450, "garage_revision":0, "confirm":true
    });
    assert!(s.handle(&player, buy.clone()).await.unwrap_err().contains("registered"));
    s.handle(&player, json!({"action":"account_register","login":"garage_buyer",
        "password":"a garage test passphrase","name":"Garage Buyer"})).await.unwrap();
    s.data.lock().await.profiles.get_mut(owner).unwrap().progression.cash = 449;
    assert!(s.handle(&player, buy.clone()).await.unwrap_err().contains("450 AVB"));
    let mut data = s.data.lock().await;
    let p = &mut data.profiles.get_mut(owner).unwrap().progression;
    assert_eq!(p.cash, 449);
    p.cash = 6300;
    p.hero_loadouts.insert("tank".into(), Default::default());
    drop(data);
    for (key, forged) in [
        ("character_slot_id", json!("other")), ("vehicle", json!("ae86")),
        ("vehicle", json!("tank")), ("vehicle", json!("frs")), ("kit", json!("fake")),
        ("price", json!(1)), ("confirm", json!(false)), ("garage_revision", json!(1)),
        ("confirm", Value::Null), ("garage_revision", Value::Null)
    ] {
        let mut request = buy.clone();
        request[key] = forged;
        assert!(s.handle(&player, request).await.is_err(), "{key}");
    }
    let progress = &first["profile"]["progression"];
    let mut cut = progress["character"].clone();
    cut["appearance"]["hair"] = json!("RCut_01");
    let haircut = json!({
        "action":"character_haircut", "character_slot_id":slot, "character":cut,
        "haircut_fee":50, "haircut_revision":progress["cosmetics_revision"]
    });
    let (a, b, styled) = tokio::join!(
        s.handle(&player, buy.clone()), s.handle(&player, buy.clone()), s.handle(&player, haircut)
    );
    assert_eq!(styled.unwrap()["character"], cut);
    let (a, b) = (a.unwrap(), b.unwrap());
    assert_eq!(a["charged"].as_u64().unwrap() + b["charged"].as_u64().unwrap(), 450);
    assert_eq!(s.data.lock().await.profiles[owner].progression.cash, 5800);
    assert_eq!(b["garage_revision"], 1);
    assert_eq!(b["garage_suspension"], json!({"brz":["springs"]}));
    let mut request = buy.clone();
    request["kit"] = json!("air");
    request["price"] = json!(2200);
    assert!(s.handle(&player, request.clone()).await.is_err());
    request["garage_revision"] = json!(1);
    assert_eq!(s.handle(&player, request.clone()).await.unwrap()["cash"], 3600);
    request["kit"] = json!("hydraulic");
    request["price"] = json!(3600);
    request["garage_revision"] = json!(2);
    assert_eq!(s.handle(&player, request).await.unwrap()["cash"], 0);
    // A reward arriving after a quote must survive a retry of that quote.
    crate::rookie_cup::award(&mut s.data.lock().await.profiles.get_mut(owner).unwrap().progression,
        "career-one", 90000, 1000);
    let retry = s.handle(&player, buy.clone()).await.unwrap();
    assert_eq!(retry["charged"], 0);
    assert_eq!(retry["cash"], crate::rookie_cup::FIRST_WIN_AVB);
    assert_eq!(retry["garage_revision"], 3);
    let second = s.handle(&player, create("Career Two")).await.unwrap();
    assert_eq!(second["profile"]["progression"]["garage_suspension"], json!({}));
    assert!(s.handle(&player, buy).await.is_err());
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let old = saved.profile(owner).unwrap().characters[slot.as_str().unwrap()].inactive.as_ref().unwrap();
    assert_eq!(old.cash, crate::rookie_cup::FIRST_WIN_AVB);
    assert_eq!(old.garage_revision, 3);
    assert_eq!(json!(old.garage_suspension), json!({"brz":["air","hydraulic","springs"]}));
    cleanup(s).await;
}

#[tokio::test]
async fn hydraulics_follow_the_original_practice_lease_only() {
    for kind in ["sandbox", "quickplay"] {
        let s = alpha_server();
        let (player, identity, _) = client(&s, "Hydraulic driver").await;
        let joined = mode(&s, &player, kind, "brz").await;
        let map = joined["map"].as_str().unwrap();
        let world = joined["world_id"].as_u64().unwrap();
        let mut kit = json!({"hydraulic_preset":"left","height":-1,"spring":1,
            "compression":2,"rebound":1,"front":-1,"rear":-1});
        s.spawn_with_ride(&player, map, "brz", None, Some(&kit)).await.unwrap();
        let request = |command: &str| json!({"action":"hydraulics","command":command,
            "world":world,"vehicle":"brz"});
        let status = s.handle(&player, request("status")).await.unwrap();
        if kind == "quickplay" {
            assert!(status["mode"].is_null());
            assert!(s.handle(&player, request("front")).await.is_err());
        } else {
            assert_eq!(status["mode"], "left");
            let mut wrong = request("level");
            wrong["vehicle"] = json!("camaro");
            assert!(s.handle(&player, wrong).await.is_err());
            let mut stale = request("front");
            stale["world"] = json!(world + 1);
            assert!(s.handle(&player, stale).await.is_err());
            kit["hydraulic_preset"] = json!("rear");
            s.spawn_with_ride(&player, map, "brz", None, Some(&kit)).await.unwrap();
            assert_eq!(s.handle(&player, request("status")).await.unwrap()["mode"], "left");
            s.disconnect(&player).await;
            let (new, _, _) = client(&s, "Returning driver").await;
            s.handle(&new, json!({"action":"identify","name":"Hydraulic driver",
                "token":identity["token"]})).await.unwrap();
            assert_eq!(s.handle(&new, request("status")).await.unwrap()["mode"], "left");
            assert!(s.handle(&player, request("hop")).await.is_err());
        }
        cleanup(s).await;
    }
}

#[tokio::test]
async fn trunk_prop_is_cosmetic_persists_only_on_the_brz_and_resets_without_losing_paint() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Garage driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    // A spoofed vehicle field cannot override the hero's server-resolved chassis.
    let save = |hero: &str, prop: Value| json!({
        "action":"hero_loadout_save", "hero":hero, "vehicle":"brz",
        "appearance":{"trunkProp":prop, "trunkColor":"#112233", "trunkArt":"heritage"}
    });
    let before = s.data.lock().await.profiles[profile].progression.owned.clone();
    let saved = s.handle(&player, save("brz", json!("blue-bottle"))).await.unwrap();
    assert_eq!(saved["hero_loadouts"]["brz"]["trunkProp"], "blue-bottle");
    for hero in crate::alpha::policy::HEROES {
        if hero.vehicle != "brz" {
            assert!(s.handle(&player, save(hero.id, json!("blue-bottle"))).await.is_err());
        }
    }
    for prop in [json!("nitrous"), json!("unknown"), json!(true), json!(null)] {
        assert!(s.handle(&player, save("brz", prop)).await.is_err());
    }
    let mut upgrade = save("brz", json!("blue-bottle"));
    upgrade["appearance"]["stages"] = json!({"nitrous":3});
    assert!(s.handle(&player, upgrade).await.is_err());
    let disk: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let progression = &disk.profiles[profile].progression;
    assert_eq!(progression.hero_loadouts["brz"].trunk_prop, "blue-bottle");
    assert_eq!(progression.cosmetics_revision, 1);
    assert_eq!(progression.owned, before);
    let reset = s.handle(&player, save("brz", json!("factory"))).await.unwrap();
    let look = &reset["hero_loadouts"]["brz"];
    assert!(look.get("trunkProp").is_none());
    assert_eq!(look["trunkColor"], "#112233");
    assert_eq!(look["trunkArt"], "heritage");
    cleanup(s).await;
}

#[tokio::test]
async fn ae86_parts_save_to_the_active_hero_and_reset_without_losing_paint() {
    let s = alpha_server();
    let (player, identity, _) = client(&s, "AE86 driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let joined = mode(&s, &player, "sandbox", "ae86").await;
    s.spawn(&player, joined["map"].as_str().unwrap(), "ae86").await.unwrap();
    let runtime = s.runtime(&player).await.unwrap();
    let save = |hero: &str, appearance: Value| json!({
        "action":"hero_loadout_save", "hero":hero, "vehicle":"ae86", "appearance":appearance
    });
    let mixed = json!({"body":"#315052", "hoodColor":"#223344",
                       "ae86_parts":{"wing":"pandem","hood":"mesa","fogs":"mesa"}});
    let saved = s.handle(&player, save("ae86", mixed.clone())).await.unwrap();
    let confirmed = &saved["hero_loadouts"]["ae86"];
    assert_eq!(confirmed["ae86_parts"], mixed["ae86_parts"]);
    // The server determines the model from the hero, even when vehicle is spoofed.
    assert!(s.handle(&player, save("brz", mixed)).await.is_err());
    for invalid in [json!({"wing":"mesa"}), json!({"hood":"pandem"}), json!({"fogs":"custom.glb"}),
                    json!({"wing":"pandem","wheels":"mesa"}), json!({"arches":false}),
                    json!({"skirts":null}), json!("pandem"), json!([]), json!(null)] {
        assert!(s.handle(&player, save("ae86", json!({"ae86_parts":invalid}))).await.is_err());
    }
    let disk: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let restored = &disk.profiles[profile].progression.hero_loadouts["ae86"];
    assert_eq!(&json!(restored), confirmed);
    assert_eq!(&s.saved_appearance(&player, "ae86").await, restored);
    {
        let room = runtime.lock().await;
        let car = &room.game.entities[&player];
        assert_eq!(car.vehicle_id.as_deref(), Some("ae86"));
        assert_eq!(&car.appearance, restored);
    }
    let reset = s.handle(&player, save("ae86", json!({"body":"#315052","hoodColor":"#223344"}))).await.unwrap();
    let appearance = &reset["hero_loadouts"]["ae86"];
    assert!(appearance.get("ae86_parts").is_none());
    assert_eq!(appearance["body"], "#315052");
    assert_eq!(appearance["hoodColor"], "#223344");
    assert_eq!(&json!(&runtime.lock().await.game.entities[&player].appearance), appearance);
    cleanup(s).await;
}

#[tokio::test]
async fn coast_brz_save_updates_the_active_car_and_disk_without_changing_the_chassis() {
    let s = alpha_server();
    let (player, identity, _) = client(&s, "Coast driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let joined = mode(&s, &player, "sandbox", "brz").await;
    s.spawn(&player, joined["map"].as_str().unwrap(), "brz").await.unwrap();
    let runtime = s.runtime(&player).await.unwrap();
    let save = |hero: &str, appearance: Value| json!({
        "action":"hero_loadout_save", "hero":hero, "vehicle":"brz", "appearance":appearance
    });
    let style = json!({"body":"#112233", "trunkProp":"blue-bottle", "coast_base":"frs", "coast_kit":"v2"});
    let saved = s.handle(&player, save("brz", style)).await.unwrap();
    let confirmed = &saved["hero_loadouts"]["brz"];
    assert_eq!(confirmed["coast_kit"], "v2");
    assert_eq!(confirmed["coast_base"], "frs");
    // The hero determines the chassis even if a client sends a spoofed vehicle field.
    for choice in [json!({"coast_kit":"v1"}), json!({"coast_base":"gt86"})] {
        assert!(s.handle(&player, save("camaro", choice)).await.is_err());
    }
    for bad in [json!({"coast_base":"other"}), json!({"coast_kit":"v3"}),
        json!({"coast_base":false}), json!({"coast_kit":null})] {
        assert!(s.handle(&player, save("brz", bad)).await.is_err());
    }
    let disk: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let restored = &disk.profiles[profile].progression.hero_loadouts["brz"];
    assert_eq!(&json!(restored), confirmed);
    assert_eq!(&s.saved_appearance(&player, "brz").await, restored);
    {
        let room = runtime.lock().await;
        let car = &room.game.entities[&player];
        assert_eq!(car.vehicle_id.as_deref(), Some("brz"));
        assert_eq!(&car.appearance, restored);
    }
    let stock = json!({"body":"#112233", "trunkProp":"blue-bottle"});
    let reset = s.handle(&player, save("brz", stock)).await.unwrap();
    let look = &reset["hero_loadouts"]["brz"];
    assert!(look.get("coast_base").is_none() && look.get("coast_kit").is_none());
    assert_eq!(look["body"], "#112233");
    assert_eq!(look["trunkProp"], "blue-bottle");
    assert_eq!(&json!(&runtime.lock().await.game.entities[&player].appearance), look);
    cleanup(s).await;
}

#[tokio::test]
async fn garage_panel_art_persists_per_vehicle_and_resets_independently() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Panel driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let save = |hero: &str, appearance: Value| {
        json!({"action":"hero_loadout_save", "hero":hero, "appearance":appearance})
    };
    let axle = json!({"rim":"wire","tire":"ae86","tread":"rain","finish":"satin","wall":"black",
        "face":"#CCDDEE","lip":"#4499FF","hardware":"#123456","rimWidth":100,"tireWidth":105});
    let mut wheels = json!({"front":axle,"rear":axle});
    wheels["rear"]["tireWidth"] = json!(115);
    for (hero, model) in [("cx30","cx30"), ("sierra","sierra"), ("mechanic","fortuner"), ("logistics","landcruiser")] {
        let result = s.handle(&player, save(hero, json!({"wheels":wheels}))).await.unwrap();
        assert_eq!(result["hero_loadouts"][model]["wheels"], wheels);
    }
    for (hero, art) in [("camaro", "heritage"), ("ae86", "rally"), ("brz", "stinger")] {
        let style = json!({
            "wheels":wheels, "body":"#F50030", "wrap":"pixel-crush", "hoodColor":"#112233", "hoodArt":art,
            "hoodAccent":"#ffeeee", "trunkColor":"#eeeeff", "trunkArt":"lone-wolf", "trunkAccent":"#334455"
        });
        s.handle(&player, save(hero, style)).await.unwrap();
        assert_eq!(s.saved_appearance(&player, hero).await.hood_art, art);
    }
    let reset = json!({
        "body":"#F50030", "wrap":"pixel-crush", "hoodColor":"factory", "hoodArt":"factory",
        "trunkColor":"#eeeeff", "trunkArt":"lone-wolf", "trunkAccent":"#334455"
    });
    let saved = s.handle(&player, save("ae86", reset)).await.unwrap();
    let models = &saved["hero_loadouts"];
    assert_eq!(models["brz"]["wheels"], wheels);
    assert_eq!(models["camaro"]["wheels"], wheels);
    for slot in ["hoodColor", "hoodArt", "hoodAccent", "wheels"] {
        assert!(models["ae86"].get(slot).is_none());
    }
    assert_eq!(models["ae86"]["trunkArt"], "lone-wolf");
    assert_eq!(models["ae86"]["trunkColor"], "#eeeeff");
    assert_eq!(models["ae86"]["trunkAccent"], "#334455");
    assert_eq!(models["ae86"]["wrap"], "pixel-crush");
    assert_eq!(models["brz"]["hoodArt"], "stinger");
    assert_eq!(models["camaro"]["hoodArt"], "heritage");
    let invalid = save("camaro", json!({"trunkArt":"unknown"}));
    assert!(s.handle(&player, invalid).await.is_err());
    let disk: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let progression = &disk.profiles[profile].progression;
    assert_eq!(&progression.view()["hero_loadouts"], models);
    assert_eq!(progression.cosmetics_revision, 8); // Four additional truck and SUV saves.
    cleanup(s).await;
}

#[tokio::test]
async fn garage_plate_and_part_paint_persist_and_clear_per_vehicle() {
    let s = server(1, 10);
    let (player, identity, _) = client(&s, "Plate driver").await;
    let profile = identity["profile_id"].as_str().unwrap();
    let save = |hero: &str, appearance: Value| json!({
        "action":"hero_loadout_save", "hero":hero, "vehicle":"brz", "appearance":appearance
    });
    let style = json!({
        "plateText":"FR-S 086", "plateColor":"#101217", "plateInk":"#ffcf50", "hoodArt":"rally",
        "leftDoorColor":"#aabbcc", "rightDoorColor":"#991155", "mirrorCapsColor":"#335577",
        "frontBumperColor":"#114477", "rearBumperColor":"#223355", "spoilerColor":"#ccddee", "roofColor":"#292e34"
    });
    s.handle(&player, save("brz", style.clone())).await.unwrap();
    assert!(s.handle(&player, save("camaro", style.clone())).await.is_err());
    let camaro = json!({"plateText":"SS-50", "rearBumperColor":"#c0ffee"});
    s.handle(&player, save("camaro", camaro)).await.unwrap();
    let disk: SocialData = serde_json::from_slice(&tokio::fs::read(&s.path).await.unwrap()).unwrap();
    let saved = &disk.profiles[profile].progression.hero_loadouts;
    assert_eq!(saved["brz"], serde_json::from_value::<crate::alpha::appearance::HeroAppearance>(style).unwrap());
    assert_eq!(saved["camaro"].plate_text, "SS-50");
    let reset = s.handle(&player, save("brz", json!({"hoodArt":"rally"}))).await.unwrap();
    let cars = &reset["hero_loadouts"];
    assert_eq!(cars["brz"]["hoodArt"], "rally");
    for field in ["plateText", "plateColor", "plateInk", "leftDoorColor", "rightDoorColor",
                  "frontBumperColor", "rearBumperColor", "mirrorCapsColor", "spoilerColor", "roofColor"] {
        assert!(cars["brz"].get(field).is_none());
    }
    assert_eq!(cars["camaro"]["plateText"], "SS-50");
    assert_eq!(cars["camaro"]["rearBumperColor"], "#c0ffee");
    cleanup(s).await;
}

fn layout(x: f64) -> Value {
    let mut room = json!({});
    for prop in ["lockers", "desk", "shelf", "toolbox", "jack", "crane"] {
        room[prop] = json!({ "x": x, "z": -4.0, "yaw": 1.3 });
    }
    room
}

#[tokio::test]
async fn garage_layout_is_private_revisioned_and_survives_sqlite_restart() {
    let mut s = server(1, 3);
    s.accounts = Some(AccountAccess::default());
    let (a, identity, _) = client(&s, "A").await;
    let (b, other, _) = client(&s, "B").await;
    let (unidentified, _, _) = test_socket(&s).await;
    let get = json!({ "action": "garage_layout_get", "owner": other["profile_id"] });
    let save = |revision, room| json!({
        "action": "garage_layout_save", "revision": revision, "layout": room,
        "owner": other["profile_id"], "world_id": 42
    });
    assert!(s.handle(&unidentified, get.clone()).await.is_err());
    let initial = s.handle(&a, get.clone()).await.unwrap();
    assert_eq!(initial, json!({ "owner": identity["profile_id"], "revision": 0, "layout": null }));
    let first = s.handle(&a, save(0, layout(-2.0))).await.unwrap();
    assert_eq!(first["revision"], 1);
    assert_eq!(first["layout"], layout(-2.0));
    assert_eq!(s.handle(&a, save(0, layout(-2.0))).await.unwrap(), first);
    let conflict = s.handle(&a, save(0, layout(5.0))).await.unwrap();
    assert_eq!(conflict["conflict"], true);
    assert_eq!(conflict["layout"], first["layout"]);
    let mut unknown = layout(0.0);
    unknown["unknown_asset"] = json!({"x":0,"z":0,"yaw":0});
    assert!(s.handle(&a, save(1, unknown)).await.is_err());
    assert!(s.handle(&a, save(1, layout(12.0))).await.is_err());
    assert_eq!(s.handle(&b, get.clone()).await.unwrap()["layout"], Value::Null);
    assert_eq!(s.handle(&a, get).await.unwrap(), first);
    let mut shop = layout(-2.0);
    for id in ["shop-999-1", "shop-217-0", "shop-217-33", "shop-0217-1", "shop-1305-1", "shop-1323-1", "https://invalid"] {
        shop["extras"] = json!({ (id): { "x": 2, "z": 3, "yaw": 0 } });
        assert!(s.handle(&a, save(1, shop.clone())).await.is_err());
    }
    shop["extras"] = json!({ "shop-217-1": { "x": 10, "z": 3, "yaw": 0 } });
    assert!(s.handle(&a, save(1, shop.clone())).await.is_err());
    shop["extras"] = json!({
        "shop-217-1": { "x": 2.0, "z": 3.0, "yaw": 0.0 },
        "shop-217-2": { "x": 6.0, "z": 3.0, "yaw": 0.0 },
        "shop-1106-1": { "x": 8.18, "z": -1.45, "yaw": -std::f64::consts::FRAC_PI_2 },
        "shop-1201-1": { "x": 0.25, "z": -3.10, "yaw": 0.0 },
        "shop-1202-1": { "x": 4.55, "z": -0.70, "yaw": 0.0 },
        "shop-1302-1": { "x": 5.0, "z": 5.0, "yaw": 1.3 },
        "shop-1311-1": { "x": 6.0, "z": -5.0, "yaw": -std::f64::consts::FRAC_PI_2 }
    });
    let second = s.handle(&a, save(1, shop.clone())).await.unwrap();
    assert_eq!(second["layout"], shop);
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let owner = identity["profile_id"].as_str().unwrap();
    let profile = saved.profile(owner).unwrap();
    assert_eq!(profile.garage.as_ref().unwrap().revision, 2);
    assert_eq!(json!(&profile.garage.as_ref().unwrap().layout), shop);
    assert!(profile.player_view(true).get("garage").is_none());
    assert!(saved.profile(other["profile_id"].as_str().unwrap()).unwrap().garage.is_none());
    assert!(saved.worlds.is_empty());
}

#[tokio::test]
async fn road_orders_check_ownership_save_identity_and_database_retries() {
    let mut s = server(2,6);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let registered = s.staging_account(&json!({"action":"register","name":"Garage Driver",
        "login":"garage-order","password":"a test-only garage passphrase"})).await.unwrap();
    let owner = registered["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s,owner);
    db.execute_batch("ALTER TABLE testers ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;").unwrap();
    let session = "c".repeat(64);
    let expiry = timestamp()+600;
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)",rusqlite::params![session,expiry]).unwrap();
    let (driver,_view,_messages)=test_socket(&s).await;
    s.attach_staging_profile(&driver,owner,crate::net::staging_now_ms(),expiry,Some(&session), false).await.unwrap();
    let create=|name:&str| json!({"action":"character_create","name":name,"style":"street","body":"male"});
    let first=s.handle(&driver,create("First Driver")).await.unwrap();
    let slot=&first["profile"]["active_character_id"];
    let mut buy=json!({"action":"garage_order","character_slot_id":slot,"confirm":true,
        "order":{"kind":"buy","vehicle":"skyline34","number":1,"avb":28000,"veyrite":0,
                 "revision":0,"cosmetics":first["profile"]["progression"]["cosmetics_revision"]}});
    assert!(s.handle(&driver,buy.clone()).await.is_err());
    s.data.lock().await.profiles.get_mut(owner).unwrap().progression.cash=56000;
    for (key,value) in [("avb",json!(0)),("vehicle",json!("review-w09-wrecker")),("number",json!(7))] {
        let mut bad=buy.clone();
        bad["order"][key]=value;
        assert!(s.handle(&driver,bad).await.is_err());
    }
    let (a,b)=tokio::join!(s.handle(&driver,buy.clone()),s.handle(&driver,buy.clone()));
    let receipt=a.unwrap();
    assert_eq!(receipt,b.unwrap());
    assert_eq!(receipt["cash"],28000);
    buy["order"]["cosmetics"]=receipt["cosmetics_revision"].clone();
    buy["order"]["number"]=json!(2);
    buy["order"]["revision"]=json!(1);
    let second=s.handle(&driver,buy.clone()).await.unwrap();
    assert_eq!(second["cash"],0);
    let mut save=json!({"action":"hero_loadout_save","character_slot_id":slot,"hero":"skyline34",
        "appearance":{"skin":"nightfall"},"garage_copy":1});
    assert!(s.handle(&driver,save.clone()).await.is_err());
    save["appearance"]=json!({"body":"#123456"});
    save["garage_copy"]=json!(2);
    assert!(s.handle(&driver,save.clone()).await.is_err());
    save["garage_copy"]=json!(1);
    s.handle(&driver,save).await.unwrap();
    let other=s.handle(&driver,create("Second Driver")).await.unwrap();
    assert_eq!(other["profile"]["progression"]["garage_collection"]["counts"],json!({}));
    assert!(s.handle(&driver,buy).await.is_err());
    let dbstate=database::load_or_import(&s.path.with_extension("sqlite3"),&s.path).unwrap();
    let saved=dbstate.profile(owner).unwrap().characters[slot.as_str().unwrap()].inactive.as_ref().unwrap();
    assert_eq!(saved.collection.counts["skyline34"],2);
    assert_eq!(saved.cash,0);
    drop(db);
    cleanup(s).await;
}

#[tokio::test]
async fn regional_work_fleet_tacoma_upgrades_follow_one_copy_across_saves() {
    let mut s = server(2, 6);
    s.private_staging = true;
    s.accounts = Some(AccountAccess::default());
    let registered = s.staging_account(&json!({"action":"register","name":"Truck Driver",
        "login":"garage-tacoma","password":"a test-only garage passphrase"})).await.unwrap();
    let owner = registered["profile_id"].as_str().unwrap();
    let db = portal_fixture(&s, owner);
    db.execute_batch("ALTER TABLE testers ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;").unwrap();
    let session = "d".repeat(64);
    let expiry = timestamp() + 600;
    db.execute("INSERT INTO sessions VALUES(?1,'tester',?2,2)", rusqlite::params![session, expiry]).unwrap();
    let (driver, _view, _messages) = test_socket(&s).await;
    s.attach_staging_profile(&driver, owner, crate::net::staging_now_ms(), expiry, Some(&session), false).await.unwrap();
    let create = |name: &str| json!({"action":"character_create","name":name,"style":"street","body":"male"});
    let first = s.handle(&driver, create("First Driver")).await.unwrap();
    let slot = &first["profile"]["active_character_id"];
    let base = "review-tacoma-single-cab";
    let sprint = "review-tacoma-baja-sprint";
    let trophy = "review-tacoma-baja";
    let fit = |vehicle: &str, copy: u32, revision: u64| json!({
        "action":"garage_build_claim","base":base,"vehicle":vehicle,"character_slot_id":slot,
        "confirm":true,"equip":true,"garage_copy":copy,"garage_revision":revision
    });
    assert!(s.handle(&driver, fit(trophy, 1, 0)).await.is_err());
    // A pre-existing owner has two Single Cabs. No Sierra, rescue or TRD
    // build may be fitted by sending another admitted fleet ID.
    {
        let mut data = s.data.lock().await;
        let p = &mut data.profiles.get_mut(owner).unwrap().progression;
        p.collection.counts.insert(base.into(), 2);
        p.cash = 22000;
    }
    for (key, forged) in [
        ("character_slot_id", json!("other")), ("garage_copy", json!(2)),
        ("garage_copy", json!(4294967297_u64)), ("garage_copy", Value::Null),
        ("garage_revision", json!(1)), ("equip", json!(false)), ("confirm", json!(false)),
        ("vehicle", json!("review-strand-rescue-08")), ("vehicle", json!("review-tacoma-trd-pro-2024")),
        ("vehicle", json!("review-sierra-2500-hd-double-cab")), ("price", json!(0)),
    ] {
        let mut request = fit(trophy, 1, 0);
        request[key] = forged;
        assert!(s.handle(&driver, request).await.is_err(), "{key}");
    }
    let receipt = s.handle(&driver, fit(trophy, 1, 0)).await.unwrap();
    assert_eq!(receipt, s.handle(&driver, fit(trophy, 1, 0)).await.unwrap());
    assert_eq!(receipt["garage_revision"], 1);
    assert_eq!(receipt["garage_copy"], 1);
    assert_eq!(receipt["charged"], 0);
    assert_eq!(receipt["cash"], 22000);
    assert_eq!(receipt["garage_collection"]["fitted"][base], trophy);
    assert_eq!(receipt["garage_collection"]["counts"], json!({(base):2}));

    // Fit the first copy, then switch trucks and careers. A garage order
    // has a separate revision and must never rewrite the spring settings.
    let gear = |vehicle: &str, copy: u32, revision: u64, rebound: i8| json!({
        "action":"garage_running_gear_save", "character_slot_id":slot,
        "vehicle":vehicle, "garage_copy":copy, "revision":revision, "setup":{
            "setting":null, "stages":{"tires":0,"suspension":0},
            "ride":{"height":2,"spring":-1,"compression":1,"rebound":rebound,"front":-1,"rear":2},
            "tires":{"compound":"all-terrain","front":0,"rear":0,"pressure":-1}
        }
    });
    let first_fit = gear(trophy, 1, 0, 1);
    let confirmed = s.handle(&driver, first_fit.clone()).await.unwrap();
    assert_eq!(confirmed["revision"], 1);
    assert_eq!(confirmed["key"], format!("{trophy}#1"));

    let mut order = json!({"action":"garage_order","character_slot_id":slot,"confirm":true,
        "order":{"kind":"buy","vehicle":trophy,"number":2,"avb":16000,"veyrite":0,
            "revision":1,"cosmetics":first["profile"]["progression"]["cosmetics_revision"]}});
    assert!(s.handle(&driver, order.clone()).await.is_err());
    order["order"]["kind"] = json!("select");
    order["order"]["vehicle"] = json!(base);
    order["order"]["avb"] = json!(0);
    let selected = s.handle(&driver, order.clone()).await.unwrap();
    assert_eq!(selected["garage_collection"]["fitted"], json!({}));
    assert!(s.handle(&driver, fit(trophy, 1, 0)).await.is_err());
    let other = s.handle(&driver, fit(sprint, 2, 2)).await.unwrap();
    assert_eq!(other["garage_collection"]["fitted"][base], sprint);
    let second_fit = gear(sprint, 2, 0, -1);
    let second_receipt = s.handle(&driver, second_fit.clone()).await.unwrap();
    assert_eq!(second_receipt["key"], format!("{sprint}#2"));
    assert!(s.handle(&driver, gear(sprint, 1, 1, 2)).await.is_err());
    assert!(s.handle(&driver, fit(base, 2, 2)).await.is_err());
    let stock = s.handle(&driver, fit(base, 2, 3)).await.unwrap();
    assert_eq!(stock["garage_collection"]["fitted"], json!({}));
    assert!(stock["garage_vehicles"].as_array().unwrap().contains(&json!(sprint)));
    let refit = s.handle(&driver, fit(sprint, 2, 4)).await.unwrap();
    assert_eq!(refit["garage_revision"], 5);
    order["order"]["number"] = json!(1);
    order["order"]["revision"] = json!(5);
    order["order"]["cosmetics"] = selected["cosmetics_revision"].clone();
    let original = s.handle(&driver, order).await.unwrap();
    assert_eq!(original["garage_collection"]["fitted"][base], trophy);
    assert_eq!(original["cash"], 22000);
    let disk = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let saved_gear = &disk.profile(owner).unwrap().progression.garage_gear;
    assert_eq!(saved_gear[&format!("{trophy}#1")]["setup"], first_fit["setup"]);
    assert_eq!(saved_gear[&format!("{sprint}#2")]["setup"], second_fit["setup"]);
    assert_eq!(s.handle(&driver, first_fit.clone()).await.unwrap(), confirmed);
    let change = gear(trophy, 1, 1, 2);
    assert_eq!(s.handle(&driver, change.clone()).await.unwrap()["revision"], 2);
    assert!(s.handle(&driver, first_fit).await.is_err());
    let second = s.handle(&driver, create("Second Driver")).await.unwrap();
    assert_eq!(second["profile"]["progression"]["garage_collection"]["fitted"], json!({}));
    assert_eq!(second["profile"]["progression"]["garage_gear"], json!({}));
    assert!(s.handle(&driver, fit(base, 1, 6)).await.is_err());
    let state = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let saved = state.profile(owner).unwrap().characters[slot.as_str().unwrap()].inactive.as_ref().unwrap();
    assert_eq!(saved.collection_view()["fitted"][base], trophy);
    assert_eq!(saved.garage_revision, 6);
    assert_eq!(saved.garage_gear[&format!("{trophy}#1")], json!({"revision":2,"setup":change["setup"]}));
    assert_eq!(saved.garage_gear[&format!("{sprint}#2")], json!({"revision":1,"setup":second_fit["setup"]}));
    drop(db);
    cleanup(s).await;
}
