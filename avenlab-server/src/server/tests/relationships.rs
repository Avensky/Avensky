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
