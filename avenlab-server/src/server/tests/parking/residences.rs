use super::*;

#[tokio::test]
async fn family_departure_uses_the_installed_bay_and_avoids_an_occupied_start() {
    use crate::{social::residence::Residence, world_sessions::SpawnSite};
    let s = server(3, 8);
    let (a, identity, _) = client(&s, "Driver A").await;
    let (b, _, _) = client(&s, "Driver B").await;
    let id = world(&s, &a, "Family garage", "", true).await;
    let mut map = garage();
    let marker = &mut map["authored_layout"]["objects"][0];
    marker["id"] = json!(Residence::LoganHome.marker());
    marker["position"][0] = json!(-12.);
    {
        let mut data = s.data.lock().await;
        data.authored.main_world = Some(id);
        data.authored.documents.insert(id, map);
    }
    for driver in [&a, &b] {
        s.handle(driver, json!({"action":"world_join","world_id":id})).await.unwrap();
    }
    let runtime = s.runtime(&a).await.unwrap();
    let mut room = runtime.lock().await;
    let site = {
        let data = s.data.lock().await;
        let actor = identity["profile_id"].as_str().unwrap();
        room.garage_departure_site(&data, actor).unwrap()
    };
    assert_eq!(site.1, "family_garage");
    room.spawn_for_departure(&a, "brz", SpawnSite::Home(Some(site))).unwrap();
    let body = room.physics.vehicles[&a].body;
    let start = *room.physics.bodies[body].translation();
    assert!((start.x + 12.).abs() < 0.01 && start.z.abs() < 0.01);
    let forward = room.physics.bodies[body].rotation() * Vector::z();
    assert!(forward.x > 0.99, "the car must follow the installed bay heading");
    room.spawn_for_departure(&b, "brz", SpawnSite::Home(Some(site))).unwrap();
    let other = room.physics.vehicles[&b].body;
    assert!((room.physics.bodies[other].translation() - start).norm() > 5.);
    room.spawn_for_departure(&a, "brz", SpawnSite::Home(None)).unwrap();
    assert_eq!(room.physics.vehicles[&a].body, body, "reconnect must retain the original car");
    drop(room);
    cleanup(s).await;
}

#[test]
fn both_residences_persist_for_one_career_alongside_regular_parking() {
    // This transacts several complete debug-mode server futures in one end-to-end test.
    std::thread::Builder::new()
        .stack_size(64 * 1024 * 1024)
        .spawn(|| {
            tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .unwrap()
                .block_on(check_residences())
        })
        .unwrap()
        .join()
        .unwrap();
}

async fn check_residences() {
    use crate::social::residence::Residence;
    let mut s = server(4, 8);
    s.accounts = Some(AccountAccess::default());
    let (driver, identity, _) = client(&s, "Home driver").await;
    let owner = identity["profile_id"].as_str().unwrap();
    let create = |name: &str| json!({"action":"character_create","name":name,"style":"street","body":"female"});
    s.handle(&driver, create("First career")).await.unwrap();
    let registered = s
        .handle(
            &driver,
            json!({"action":"account_register", "login":"home_driver",
        "password":"a local test driver passphrase", "name":"Home driver"}),
        )
        .await
        .unwrap();
    let (master, admin, _) = client(&s, "Home master").await;
    s.staff.master = admin["profile_id"].as_str().unwrap().into();
    let world_id = world(&s, &master, "Houses", "", true).await;
    let mut map = garage();
    let objects = map["authored_layout"]["objects"].as_array_mut().unwrap();
    for (home, x) in [
        (Residence::LoganHome, -12.),
        (Residence::ImperialBeach, -24.),
    ] {
        let mut marker = objects[0].clone();
        marker["id"] = json!(home.marker());
        marker["name"] = json!(home.label());
        marker["position"][0] = json!(x);
        objects.push(marker);
    }
    {
        let mut data = s.data.lock().await;
        data.authored.main_world = Some(world_id);
        data.authored.documents.insert(world_id, map);
    }
    join(&s, &driver, world_id).await;
    join(&s, &master, world_id).await;
    let get = json!({"action":"parking_get","world_id":world_id});
    let revision = s.handle(&driver, get.clone()).await.unwrap()["parking"]["revision"].clone();
    let request = |action: &str, home: Residence| {
        json!({"action":action,"residence_id":home,
        "world_id":world_id,"revision":revision,"owner_id":owner,"career_id":owner})
    };
    let logan = Residence::LoganHome;
    let ib = Residence::ImperialBeach;
    let housing = || json!({"action":"residence_get","career_id":owner});
    let relocate = |destination: Option<Residence>| json!({
        "action":"residence_move", "career_id":owner, "residence_id":destination
    });
    assert_eq!(
        s.handle(&driver, housing()).await.unwrap()["housing"],
        json!({"career_id":owner,"owned":[],"residence_id":null}),
        "physical homes are not title grants"
    );
    assert!(s.handle(&driver, relocate(Some(ib))).await.is_err());
    assert!(
        s.handle(&driver, get.clone()).await.unwrap()["parking"]
            .get("residences")
            .is_none()
    );
    assert!(
        s.handle(&driver, request("residence_grant", logan))
            .await
            .is_err()
    );
    assert!(
        s.handle(&master, request("residence_grant", logan))
            .await
            .is_err(),
        "configured guest is not staff"
    );
    s.handle(&master, json!({"action":"world_leave"}))
        .await
        .unwrap();
    let admin_credentials = s.handle(&master, json!({"action":"account_register", "login":"home_master", "password":"a local master passphrase", "name":"Home master"})).await.unwrap();
    join(&s, &master, world_id).await;
    for home in [logan, ib] {
        s.handle(&master, request("residence_grant", home))
            .await
            .unwrap();
        s.handle(&master, request("residence_grant", home))
            .await
            .unwrap();
        assert!(
            s.handle(&master, request("parking_get", home))
                .await
                .is_err(),
            "admin is not the owner"
        );
    }
    assert!(s.handle(&master, housing()).await.is_err(), "private career");
    assert!(s.handle(&master, relocate(Some(logan))).await.is_err());
    assert_eq!(
        s.handle(&driver, housing()).await.unwrap()["housing"],
        json!({"career_id":owner,"owned":[logan,ib],"residence_id":null}),
        "owning property alone leaves the family garage selected"
    );
    for destination in [Some(logan), Some(logan), None, Some(ib)] {
        let reply = s.handle(&driver, relocate(destination)).await.unwrap();
        assert_eq!(reply["housing"]["residence_id"], json!(destination));
        assert_eq!(reply["housing"]["owned"], json!([logan, ib]));
        assert_eq!(s.handle(&driver, get.clone()).await.unwrap()["parking"]["active_residence_id"],
            json!(destination));
    }
    for malformed in [
        json!({"action":"residence_move","career_id":owner}),
        json!({"action":"residence_move","career_id":owner,"residence_id":"unlisted"}),
    ] {
        assert!(s.handle(&driver, malformed).await.is_err());
    }
    assert_eq!(s.handle(&driver, housing()).await.unwrap()["housing"]["residence_id"], ib.id());
    {
        let runtime = s.runtime(&driver).await.unwrap();
        let room = runtime.lock().await;
        let data = s.data.lock().await;
        let (site, origin) = room.garage_departure_site(&data, owner).unwrap();
        assert_eq!((site[0], origin), (-24., ib.id()));
        assert!(room.garage_departure_site(&data, admin["profile_id"].as_str().unwrap()).is_none(),
            "another driver cannot use a privately titled Logan garage");
    }
    let regular = |action: &str| json!({"action":action,"world_id":world_id,"revision":revision});
    park(&s, &driver, 12., 0.).await;
    assert_eq!(
        s.handle(&driver, regular("parking_reserve")).await.unwrap()["parking"]["bay"]["id"],
        "lower"
    );
    let unreal = s.handle(&driver, request("parking_get", ib)).await.unwrap();
    assert_eq!(unreal["parking"]["return_ready"], false);
    assert_eq!(unreal["parking"]["active_residence_id"], ib.id());
    assert_eq!(unreal["parking"]["regular_available"], true);
    assert!(
        s.handle(&driver, request("parking_reserve", ib))
            .await
            .is_err()
    );
    for (home, x) in [(logan, -12.), (ib, -24.)] {
        park(&s, &driver, x, 0.).await;
        assert!(
            s.handle(&driver, regular("parking_reserve")).await.is_err(),
            "home is not a generic lease"
        );
        assert_eq!(
            s.handle(&driver, request("parking_reserve", home))
                .await
                .unwrap()["parking"]["bay"]["id"],
            home.marker()
        );
    }
    park(&s, &driver, -6., 0.).await;
    park(&s, &master, -12., 0.).await;
    let blocked = s
        .handle(&driver, request("parking_get", logan))
        .await
        .unwrap();
    assert_eq!(blocked["parking"]["return_ready"], false);
    assert!(
        s.handle(&driver, request("parking_return", logan))
            .await
            .is_err()
    );
    s.handle(&driver, json!({"action":"world_leave"}))
        .await
        .unwrap();
    let second = s.handle(&driver, create("Second career")).await.unwrap();
    assert_ne!(second["profile"]["active_character_id"], owner);
    let other = &second["profile"]["active_character_id"];
    let other_housing = s.handle(&driver, json!({"action":"residence_get","career_id":other})).await.unwrap();
    assert_eq!(other_housing["housing"], json!({"career_id":other,"owned":[],"residence_id":null}));
    assert_eq!(s.handle(&driver, housing()).await.unwrap()["housing"]["residence_id"], ib.id(),
        "roster can preview a different saved character");
    assert!(s.handle(&driver, relocate(None)).await.is_err(), "inactive career cannot move");
    assert!(s.handle(&driver, json!({"action":"residence_move","career_id":other,"residence_id":logan})).await.is_err(),
        "no title inheritance across characters");
    join(&s, &driver, world_id).await;
    assert!(
        s.handle(&driver, get.clone()).await.unwrap()["parking"]
            .get("residences")
            .is_none()
    );
    assert!(
        s.handle(&driver, request("parking_return", ib))
            .await
            .is_err()
    );
    s.handle(&driver, json!({"action":"world_leave"}))
        .await
        .unwrap();
    s.handle(
        &driver,
        json!({"action":"character_select","character_id":owner}),
    )
    .await
    .unwrap();
    s.disconnect(&driver).await;
    s.disconnect(&master).await;
    let mut restarted = server(4, 8);
    restarted.accounts = Some(AccountAccess::default());
    restarted.staff.master = s.staff.master.clone();
    restarted.path = s.path.clone();
    *restarted.data.lock().await =
        database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    let (back, _, _) = test_socket(&restarted).await;
    restarted
        .handle(
            &back,
            json!({"action":"identify","token":registered["token"]}),
        )
        .await
        .unwrap();
    assert_eq!(restarted.handle(&back, housing()).await.unwrap()["housing"]["residence_id"], ib.id(),
        "Garage before world admission restores the confirmed move");
    join(&restarted, &back, world_id).await;
    let restored = restarted.handle(&back, get.clone()).await.unwrap();
    assert_eq!(restored["parking"]["bay"]["id"], "lower");
    assert!(
        restored["parking"]["residences"].as_array().is_some_and(
            |sites| sites.len() == 2 && sites.iter().all(|site| site["reserved"] == true)
        )
    );
    for (home, x) in [(logan, -12.), (ib, -24.)] {
        park(&restarted, &back, -6., 0.).await;
        assert_eq!(
            restarted
                .handle(&back, request("parking_get", home))
                .await
                .unwrap()["parking"]["return_ready"],
            true
        );
        restarted
            .handle(&back, request("parking_return", home))
            .await
            .unwrap();
        let runtime = restarted.runtime(&back).await.unwrap();
        let room = runtime.lock().await;
        assert!(
            (room.physics.bodies[room.physics.vehicles[&back].body]
                .translation()
                .x
                - x)
                .abs()
                < 0.01
        );
    }
    restarted
        .handle(&back, request("parking_release", logan))
        .await
        .unwrap();
    let remains = restarted
        .handle(&back, request("parking_get", ib))
        .await
        .unwrap();
    assert_eq!(remains["parking"]["bay"]["id"], ib.marker());
    assert!(
        restarted
            .handle(&back, request("parking_get", logan))
            .await
            .unwrap()["parking"]["bay"]
            .is_null()
    );
    assert_eq!(
        restarted.handle(&back, get).await.unwrap()["parking"]["bay"]["id"],
        "lower"
    );
    let (admin_back, _, _) = test_socket(&restarted).await;
    restarted
        .handle(
            &admin_back,
            json!({"action":"identify","token":admin_credentials["token"]}),
        )
        .await
        .unwrap();
    join(&restarted, &admin_back, world_id).await;
    restarted
        .handle(&admin_back, request("residence_revoke", ib))
        .await
        .unwrap();
    assert!(
        restarted
            .handle(&back, request("parking_get", ib))
            .await
            .is_err()
    );
    let disk = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    assert_eq!(disk.authored.residences[&world_id].len(), 1);
    assert_eq!(restarted.handle(&back, housing()).await.unwrap()["housing"],
        json!({"career_id":owner, "owned":[logan], "residence_id":null}),
        "revocation returns to family without silently moving into another house");
    assert_eq!(disk.parking[&world_id][owner], "lower");
    assert!(!disk.profiles[owner].world_resumes.contains_key(owner));
    // Only an explicit new title transfers Imperial Beach. Each owner now sees one site.
    let mut grant_second = request("residence_grant", ib);
    grant_second["owner_id"] = admin["profile_id"].clone();
    grant_second["career_id"] = admin["profile_id"].clone();
    restarted.handle(&admin_back, grant_second).await.unwrap();
    assert_eq!(restarted.handle(&admin_back, json!({"action":"residence_get","career_id":admin["profile_id"]})).await.unwrap()["housing"]["residence_id"],
        Value::Null, "new owner does not inherit the previous move");
    let lookup = |home| json!({"action":"parking_get","world_id":world_id,"residence_id":home});
    assert_eq!(
        restarted.handle(&back, lookup(logan)).await.unwrap()["parking"]["residences"][0]["id"],
        "logan_home"
    );
    assert_eq!(
        restarted.handle(&admin_back, lookup(ib)).await.unwrap()["parking"]["residences"][0]["id"],
        "imperial_beach"
    );
    assert!(restarted.handle(&admin_back, lookup(logan)).await.is_err());
    assert!(restarted.handle(&back, lookup(ib)).await.is_err());
    cleanup(restarted).await;
}
