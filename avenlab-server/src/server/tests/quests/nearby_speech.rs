use super::*;

async fn set_voice(s: &Server, identity: &Value, voice: CharacterVoiceProfile) {
    let mut data = s.data.lock().await;
    let profile = data
        .profiles
        .get_mut(identity["profile_id"].as_str().unwrap())
        .unwrap();
    let career = profile.career_id().to_owned();
    let slot = profile
        .characters
        .entry(career)
        .or_insert_with(|| SavedCharacter {
            name: "Driver".into(),
            style: "street".into(),
            voice_profile: None,
            voice_pace: None,
            inactive: None,
        });
    slot.voice_profile = Some(voice);
}

async fn observe(s: &Server, player: &str) -> crate::outbox::Receiver {
    let (tx, rx) = crate::outbox::channel();
    s.connections.lock().await.get_mut(player).unwrap().tx = tx;
    rx
}

#[test]
fn shortlisted_voices_round_trip_through_the_roster() {
    for id in ["spark", "echo", "fable"] {
        let voice: CharacterVoiceProfile = serde_json::from_value(json!(id)).unwrap();
        assert!(voice.matches_character("jules-okafor"));
        assert!(!voice.matches_character("mara-vega"));
        assert_eq!(voice.language(), "en");
        assert_eq!(serde_json::to_value(voice).unwrap(), json!(id));
    }
}

#[tokio::test]
async fn nearby_speech_keeps_the_speaker_and_uses_one_shared_language() {
    use CharacterVoiceProfile::*;
    let (s, world, a, a_profile, b, b_profile) = fixture().await;
    let (c, c_profile, _) = client(&s, "Third driver").await;
    join(&s, &c, world).await;
    let p = anchor(&s, &a, true).await;
    for actor in [&a, &b, &c] {
        stand(&s, actor, p, true).await;
    }
    let mut first = observe(&s, &a).await;
    let mut second = observe(&s, &b).await;
    let mut third = observe(&s, &c).await;
    set_voice(&s, &a_profile, Mateo).await;
    set_voice(&s, &b_profile, Irene).await;
    set_voice(&s, &c_profile, Mio).await;
    let speak = |listeners: Value| {
        json!({"action":"nearby_speech","world_id":world,"intent":"thanks",
        "listeners":listeners, "voice":"dry", "language":"ja", "speaker":"fake"})
    };

    s.handle(&a, speak(json!([b]))).await.unwrap();
    let original = first.try_recv().unwrap();
    assert_eq!(original, second.try_recv().unwrap());
    assert!(third.try_recv().is_err());
    let line: Value = serde_json::from_str(&original).unwrap();
    assert_eq!(
        (&line["voice"], &line["language"], &line["speaker"]),
        (&json!("mateo"), &json!("es"), &json!(a))
    );

    s.handle(&a, speak(json!([b, c]))).await.unwrap();
    let mixed = first.try_recv().unwrap();
    assert_eq!(mixed, second.try_recv().unwrap());
    assert_eq!(mixed, third.try_recv().unwrap());
    let line: Value = serde_json::from_str(&mixed).unwrap();
    assert_eq!(
        (&line["voice"], &line["language"]),
        (&json!("mateo"), &json!("en"))
    );

    set_voice(&s, &a_profile, Daichi).await;
    s.handle(&a, speak(json!([c]))).await.unwrap();
    let japanese = first.try_recv().unwrap();
    assert_eq!(japanese, third.try_recv().unwrap());
    let line: Value = serde_json::from_str(&japanese).unwrap();
    assert_eq!(
        (&line["voice"], &line["language"]),
        (&json!("daichi"), &json!("ja"))
    );
    assert!(second.try_recv().is_err());

    stand(&s, &c, [p[0], p[1] + 4., p[2]], true).await;
    assert!(s.handle(&b, speak(json!([c]))).await.is_err());
    assert!(s.handle(&b, speak(json!([b]))).await.is_err());
    assert!(third.try_recv().is_err());
    cleanup(s).await;
}
