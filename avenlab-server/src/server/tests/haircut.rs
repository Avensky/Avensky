use super::*;

#[tokio::test]
async fn haircut_is_confirmed_once_and_persisted_with_the_active_career() {
    let mut s = server(1, 4);
    s.accounts = Some(AccountAccess::default());
    let (player, identity, _) = client(&s, "Barber").await;
    let owner = identity["profile_id"].as_str().unwrap();
    let created = s.handle(&player, json!({
        "action":"character_create", "name":"Harbor Driver", "style":"street", "body":"male"
    })).await.unwrap();
    let slot = &created["profile"]["active_character_id"];
    let start = &created["profile"]["progression"];
    assert_eq!(start["cash"], 0);
    let revision = start["cosmetics_revision"].as_u64().unwrap();
    let original = &start["character"];
    let mut cut = original.clone();
    cut["appearance"]["hair"] = json!("RCut_01");
    let request = json!({
        "action":"character_haircut", "character_slot_id":slot, "character":cut,
        "haircut_fee":50, "haircut_revision":revision
    });

    // Saving an outfit is free, wearing its new cut requires confirmation.
    s.handle(&player, json!({
        "action":"character_outfit_save", "name":"Evening", "character":cut
    })).await.unwrap();
    let mut buy = request.clone();
    buy["haircut_revision"] = json!(revision + 1);
    let mut data = s.data.lock().await;
    data.profiles.get_mut(owner).unwrap().progression.cash = 49;
    drop(data);
    assert!(s.handle(&player, buy.clone()).await.unwrap_err().contains("50 AVB"));
    let mut data = s.data.lock().await;
    let progress = &mut data.profiles.get_mut(owner).unwrap().progression;
    assert_eq!(progress.cash, 49);
    assert_eq!(progress.view()["character"], *original);
    assert_eq!(progress.cosmetics_revision, revision + 1);
    progress.cash = 100;
    drop(data);

    for (key, bad) in [
        ("action", json!("character_equip")),
        ("character_slot_id", Value::Null),
        ("character_slot_id", json!("other-career")),
        ("haircut_fee", json!(1)),
        ("haircut_revision", json!(revision)),
    ] {
        let mut forged = buy.clone();
        forged[key] = bad;
        assert!(s.handle(&player, forged).await.is_err(), "{key}");
    }
    let paid = s.handle(&player, buy.clone()).await.unwrap();
    assert_eq!(paid["character"], cut);
    assert_eq!(paid["cash"], 50);
    assert_eq!(paid["cosmetics_revision"], revision + 2);
    assert_eq!(s.handle(&player, buy.clone()).await.unwrap(), paid);

    let mut dye = cut.clone();
    dye["appearance"]["hair_color"] = json!("copper");
    let dyed = s.handle(&player, json!({"action":"character_equip", "character":dye})).await.unwrap();
    assert_eq!(dyed["character"], dye);
    let back = s.handle(&player, json!({
        "action":"character_haircut", "character_slot_id":slot, "character":original,
        "haircut_fee":50, "haircut_revision":dyed["cosmetics_revision"]
    })).await.unwrap();
    assert_eq!(back["cash"], 0);
    assert_eq!(back["cosmetics_revision"], revision + 4);
    assert!(s.handle(&player, buy).await.unwrap_err().contains("confirm"));
    let saved = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let progress = &saved.profiles[owner].progression;
    assert_eq!(progress.cash, 0);
    assert_eq!(progress.view()["character"], *original);
    assert_eq!(progress.cosmetics_revision, revision + 4);
    assert_eq!(progress.view()["credits"], start["credits"]);
    cleanup(s).await;
}

#[test]
fn legacy_appearance_and_deferred_rook_hair_have_no_haircut_charge_on_restore() {
    let mut choice = json!({"id":"jules-okafor", "outfit":"night-run"});
    let style = |value: &Value| serde_json::from_value::<crate::alpha::character::CharacterChoice>(
        value.clone()
    ).unwrap().hairstyle().to_owned();
    assert_eq!(style(&choice), "natural");
    for hair in ["hair-01", "Rook_Mia", "Rook_Camille", "Rook_Bridget", "Rook_Yuki"] {
        choice["appearance"] = json!({
            "hair":hair, "hair_color":"original", "skin":"original", "headwear":"none", "color":"original"
        });
        assert_eq!(style(&choice), "natural");
    }
}
