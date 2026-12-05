use super::*;

#[tokio::test]
async fn radio_ratings_are_personal_persistent_and_anonymous() {
    let s = server(3, 8);
    let (a, _, va) = client(&s, "East").await;
    let (b, _, vb) = client(&s, "West").await;
    let id = "meng-zhong-de-ni";
    let vote = |n| json!({"action":"radio_rate","track":id,"vote":n});
    for n in [1, 1] {
        s.handle(&a, vote(n)).await.unwrap();
    }
    s.handle(&b, vote(-1)).await.unwrap();
    for (rx, mine) in [(va, 1), (vb, -1)] {
        let view: Value = serde_json::from_str(rx.borrow().as_ref().unwrap()).unwrap();
        assert_eq!(
            view["data"]["radio_ratings"][id],
            json!({"mine":mine,"hearts":1,"dislikes":1})
        );
    }
    assert!(s.handle(&a, vote(2)).await.is_err());
    assert!(
        s.handle(&a, json!({"action":"radio_rate","track":"fake","vote":1}))
            .await
            .is_err()
    );
    s.handle(&a, vote(-1)).await.unwrap();
    s.handle(&b, vote(0)).await.unwrap();
    let db = database::load_or_import(&s.path.with_extension("sqlite3"), &s.path).unwrap();
    assert_eq!(
        db.radio.view(&s.actor(&a).await.unwrap())[id],
        json!({"mine":-1,"hearts":0,"dislikes":1})
    );
    cleanup(s).await;
}
