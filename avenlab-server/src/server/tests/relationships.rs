use super::*;
fn request(career: &str, revision: u64, intent: &str) -> Value {
    json!({"action":"harbor_contact","resident":"inez","intent":intent,"revision":revision,"career":career})
}
async fn meet(s: &Server, player: &str, name: &str) -> String {
    let created = s
        .handle(
            player,
            json!({"action":"character_create","name":name,"style":"street","body":"female"}),
        )
        .await
        .unwrap();
    let id = created["profile"]["active_character_id"].as_str().unwrap();
    assert!(s.handle(player, request(id, 0, "date")).await.is_err());
    for (revision, action) in [
        "work",
        "story",
        "city",
        "cars",
        "auctionStory",
        "work",
        "flirt",
    ]
    .iter()
    .enumerate()
    {
        s.handle(player, request(id, revision as u64, action))
            .await
            .unwrap();
    }
    id.to_owned()
}

#[tokio::test]
async fn simultaneous_relationships_commit_once_and_restore_the_same_partner() {
    let mut s = server(3, 8);
    s.accounts = Some(AccountAccess::default());
    let (a, _, _) = client(&s, "East").await;
    let (b, _, _) = client(&s, "West").await;
    let x = meet(&s, &a, "East Harbor").await;
    let y = meet(&s, &b, "West Harbor").await;
    assert!(s.handle(&a, request(&y, 7, "date")).await.is_err());
    // Simulate a real failed SQLite commit. Neither the invitation nor its
    // revision can leak into the next request.
    let connection = rusqlite::Connection::open(s.path.with_extension("sqlite3")).unwrap();
    connection
        .execute_batch(
            "CREATE TRIGGER reject_relationship BEFORE UPDATE ON social_state
        BEGIN SELECT RAISE(ABORT, 'test write failure'); END;",
        )
        .unwrap();
    assert!(s.handle(&a, request(&x, 7, "date")).await.is_err());
    connection
        .execute_batch("DROP TRIGGER reject_relationship;")
        .unwrap();
    drop(connection);
    let (one, two) = tokio::join!(
        s.handle(&a, request(&x, 7, "date")),
        s.handle(&b, request(&y, 7, "date"))
    );
    let one = one.unwrap();
    let two = two.unwrap();
    let (winner, id, loser, other, name, refusal) = if one["outcome"] == "ok" {
        (&a, &x, &b, &y, "East Harbor", two)
    } else {
        (&b, &y, &a, &x, "West Harbor", one)
    };
    assert_eq!(refusal["outcome"], "taken");
    assert!(!refusal.to_string().contains(id));
    assert!(!refusal.to_string().contains(name));
    assert!(s.handle(winner, request(id, 7, "date")).await.is_err());
    let db = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    assert_eq!(
        db.relationships.view(id, timestamp())["contacts"]["inez"]["romance"],
        "dating"
    );
    assert_eq!(
        db.relationships.view(other, timestamp())["contacts"]["inez"]["taken"],
        true
    );
    s.handle(
        winner,
        json!({"action":"character_delete","character_id":id,"confirmation_name":name}),
    )
    .await
    .unwrap();
    let accepted = s.handle(loser, request(other, 8, "date")).await.unwrap();
    assert_eq!(accepted["outcome"], "ok");
    let ended = s.handle(loser, request(other, 9, "breakup")).await.unwrap();
    assert_eq!(ended["relationships"]["contacts"]["inez"]["romance"], "ex");
}

#[tokio::test]
async fn harbor_romance_checks_owner_turns_and_persists_earned_titles() {
    for (ending, title, required) in [("accept", "chad", 10), ("decline", "heartbreaker", 5)] {
        let mut s = server(3, 8);
        s.accounts = Some(AccountAccess::default());
        let (a, _, _) = client(&s, "East").await;
        let (b, _, _) = client(&s, "West").await;
        let career = meet(&s, &a, "East Harbor").await;
        let _other = meet(&s, &b, "West Harbor").await;
        let choose = |revision: u64, op: &str, id: &str| {
            json!({"action":"harbor_romance","career":career,"revision":revision,
                "resident":"inez","op":op,"id":id})
        };
        s.handle(&a, request(&career, 7, "date")).await.unwrap();
        let mut rev = 8;
        let open = s.handle(&a, choose(rev, "open", "")).await.unwrap();
        assert_eq!(open["relationships"]["revision"], rev);
        assert!(open["relationships"]["title"].is_null());
        let stories = open["stories"].as_array().unwrap();
        assert!(stories.len() >= required);
        let first = stories[0]["id"].as_str().unwrap();
        assert!(s.handle(&b, choose(rev, "playful", first)).await.is_err());
        assert!(s.handle(&a, choose(rev, ending, first)).await.is_err());

        for (i, story) in stories.iter().take(required).enumerate() {
            let id = story["id"].as_str().unwrap();
            let approach = if i % 2 == 0 { "playful" } else { "sincere" };
            if i + 1 == required {
                assert!(s.handle(&a, choose(rev, "equip", title)).await.is_err());
            }
            let pending = s.handle(&a, choose(rev, approach, id)).await.unwrap();
            rev += 1;
            assert_eq!(pending["relationships"]["revision"], rev);
            let finish = choose(rev, ending, id);
            let done = s.handle(&a, finish.clone()).await.unwrap();
            rev += 1;
            assert_eq!(done["relationships"]["revision"], rev);
            if i == 0 {
                assert!(s.handle(&a, finish).await.is_err());
                // A replay may explore the other ending, never mint the same one twice.
                s.handle(&a, choose(rev, approach, id)).await.unwrap();
                rev += 1;
                assert!(s.handle(&a, choose(rev, ending, id)).await.is_err());
                s.handle(&a, choose(rev, "cancel", "")).await.unwrap();
                rev += 1;
            }
        }
        let result = s.handle(&a, choose(rev, "equip", title)).await.unwrap();
        rev += 1;
        let book = &result["relationships"];
        assert_eq!(book["revision"], rev);
        assert_eq!(book["title"].as_str().unwrap().to_lowercase(), title);
        let db = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
        let saved = db.relationships.view(&career, timestamp());
        assert_eq!(saved["revision"], rev);
        assert_eq!(saved["title"], book["title"]);
        let removed = s.handle(&a, choose(rev, "equip", "")).await.unwrap();
        assert!(removed["relationships"]["title"].is_null());
        assert_eq!(removed["relationships"]["revision"], rev + 1);
        s.handle(&a, request(&career, rev + 1, "breakup")).await.unwrap();
        assert!(s.handle(&a, choose(rev + 2, "sincere", first)).await.is_err());
        s.handle(&a, choose(rev + 2, "equip", title)).await.unwrap();
        cleanup(s).await;
    }
}
