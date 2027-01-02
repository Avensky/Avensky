use super::*;
use crate::alpha::character::{CharacterChoice, STARTER_STYLES};

const MAX_CHARACTERS: usize = 4;

fn character_name(raw: &str) -> Result<String, String> {
    let name = raw.split(' ').filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" ");
    if (2..=24).contains(&name.len())
        && name.as_bytes()[0].is_ascii_alphabetic()
        && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b" -'".contains(&byte))
    {
        Ok(name)
    } else {
        Err("Use 2 to 24 letters, numbers, spaces, apostrophes or hyphens. Start with a letter.".into())
    }
}

fn style_choice(style: &str, body: &str) -> Result<CharacterChoice, String> {
    let rig = match body {
        "female" => "mara-vega",
        "male" => "jules-okafor",
        _ => return Err("Choose a body for your character.".into()),
    };
    let entry = STARTER_STYLES.iter().find(|entry| entry["id"] == style)
        .ok_or("Choose a starter style.")?;
    let outfit = &entry[body];
    let mut draft = json!({
        "id": rig, "identity": body, "outfit": outfit["outfit"],
        "appearance": {
            "hair": "natural", "hair_color": "original", "skin": "original", "headwear": "none",
            "color": outfit["color"], "accent": outfit["accent"], "personality": entry["attitude"]
        }
    });
    if outfit["outfit"] == "dorian-original-06" && outfit["color"] != "original" {
        draft["appearance"]["item_colors"] = json!({
            "dorian-original-06:shirt": { "color": outfit["color"] },
            "dorian-original-06:collar": { "color": outfit["accent"] }
        });
    }
    let choice: CharacterChoice = serde_json::from_value(draft).map_err(|_| "The starter style is unavailable.")?;
    if !choice.is_equippable() { return Err("The starter style is unavailable.".into()); }
    Ok(choice)
}

fn creator_draft(value: &Value, style: &str, starter: &CharacterChoice) -> Result<CharacterChoice, String> {
    let mut draft = value.clone();
    // Cached creators still send the previous outfit for this exact personality.
    // The adopted "original" look and existing wardrobe saves never use this mapping.
    if starter.outfit == "dorian-original-06" && STARTER_STYLES.iter().any(|entry|
        entry["id"] == style && entry["male"]["previousOutfit"].as_str().is_some_and(|old| draft["outfit"] == old)) {
        draft["outfit"] = json!(starter.outfit);
        if let Some(appearance) = draft["appearance"].as_object_mut() {
            let kit = json!(starter);
            if let Some(colors) = kit["appearance"].get("item_colors") {
                appearance.entry("item_colors").or_insert_with(|| colors.clone());
            }
        }
    }
    let choice: CharacterChoice = serde_json::from_value(draft)
        .map_err(|_| "Choose an available character appearance.")?;
    if !choice.is_equippable() || !choice.has_starter_identity(starter) {
        return Err("The character appearance does not match the selected starter.".into());
    }
    Ok(choice)
}

fn delete_character(profile: &mut Profile, slot_id: &str, confirmation: &str) -> Result<(), String> {
    let slot = profile.characters.get(slot_id).ok_or("Choose one of your saved characters.")?;
    if confirmation.is_empty() || slot.name != confirmation {
        return Err("Type the character’s name exactly as shown.".into());
    }
    if profile.active_character.as_deref() == Some(slot_id) {
        let remaining = profile.characters.iter_mut().find(|(id, _)| id.as_str() != slot_id);
        if let Some((next_id, next)) = remaining {
            profile.progression = next.inactive.take().ok_or("Your other saved character is unavailable.")?;
            profile.active_character = Some(next_id.clone());
        } else {
            profile.progression = Default::default();
            profile.active_character = None;
            profile.next_character_id = Some(id());
        }
    }
    profile.characters.remove(slot_id);
    profile.world_resumes.remove(slot_id);
    Ok(())
}

fn equip_voice(profile: &mut Profile, requested: &str, value: &Value) -> Result<(), String> {
    if profile.active_character.as_deref() != Some(requested) {
        return Err("Select the character whose voice you want to equip.".into());
    }
    let voice: CharacterVoiceProfile = serde_json::from_value(value["voice_profile"].clone())
        .map_err(|_| "Choose an available character voice.")?;
    let pace: CharacterVoicePace = serde_json::from_value(value["voice_pace"].clone())
        .map_err(|_| "Choose an available voice pace.")?;
    let choice = profile.progression.equipped_character().ok_or("Your active character is unavailable.")?;
    if !voice.matches_character(&choice.id) {
        return Err("Choose a voice for the selected character body.".into());
    }
    let slot = profile.characters.get_mut(requested).ok_or("Your active character is unavailable.")?;
    slot.voice_profile = Some(voice);
    slot.voice_pace = Some(pace);
    Ok(())
}

impl Server {
    pub(super) async fn handle_character_slots(&self, player: &str, value: &Value) -> Result<Value, String> {
        if !self.player_accounts_enabled() { return Err("Saved characters are unavailable on this server.".into()); }
        let actor = self.actor(player).await?;
        let text = |field: &str| value[field].as_str().unwrap_or_default();
        let action = text("action");
        let creating = matches!(action, "character_create" | "character_create_styled");
        let requested = text("character_id");
        if action == "character_select" {
            let data = self.data.lock().await;
            let profile = data.profile(&actor)?;
            if profile.active_character.as_deref() == Some(requested) {
                return Ok(json!({ "profile": profile.player_view(true), "world_resume": data.world_resume_for(profile) }));
            }
        }
        let in_world = self.connections.lock().await.get(player).is_some_and(|client| client.world_id.is_some());
        let busy = {
            let alpha = self.alpha.lock().await;
            alpha.queue.iter().any(|ticket| ticket.player == player)
                || alpha.reservations.get(&actor).is_some_and(|lease| lease.expires > timestamp())
        };
        if in_world || busy { return Err("Leave your active world or queue before changing characters.".into()); }

        let mut data = self.data.lock().await;
        let previous = data.clone();
        let new_slot = if creating {
            let profile = data.profile(&actor)?;
            let limit = if profile.account.is_some() { MAX_CHARACTERS } else { 1 };
            if profile.characters.len() >= limit {
                return Err(if limit == 1 { "Register to create another character." } else { "All four character slots are in use." }.into());
            }
            let name = character_name(text("name"))?;
            if data.profiles.values().flat_map(|profile| profile.characters.values())
                .any(|slot| slot.name.eq_ignore_ascii_case(&name))
            {
                return Err("That character name is already in use on this server.".into());
            }
            let style = text("style").to_owned();
            let first = profile.active_character.is_none();
            let starter = if first && style == "original" {
                profile.progression.equipped_character().cloned().ok_or("Choose a starter style.")?
            } else {
                style_choice(&style, text("body"))?
            };
            // Validate the entire draft before switching slots. The previous client
            // sends no preview and still uses the server's original preset.
            let choice = if action == "character_create_styled" {
                creator_draft(&value["character"], &style, &starter)?
            } else {
                starter
            };
            let voice_profile = if action == "character_create_styled" {
                value.get("voice_profile")
                    .map(|voice| serde_json::from_value::<CharacterVoiceProfile>(voice.clone()))
                    .transpose()
                    .map_err(|_| "Choose an available character voice.")?
            } else {
                None
            };
            let voice_pace = if action == "character_create_styled" {
                value.get("voice_pace")
                    .map(|pace| serde_json::from_value::<CharacterVoicePace>(pace.clone()))
                    .transpose()
                    .map_err(|_| "Choose an available voice pace.")?
            } else {
                None
            };
            // Clients with the pace control submit a voice from their rig's current list.
            if voice_pace.is_some() && !voice_profile.is_some_and(|voice| voice.matches_character(&choice.id)) {
                return Err("Choose a voice for the selected character body.".into());
            }
            let slot_id = if first { profile.career_id().to_owned() } else { id() };
            Some((slot_id, SavedCharacter { name, style, voice_profile, voice_pace, inactive: None }, choice))
        } else {
            None
        };
        let profile = data.profiles.get_mut(&actor).ok_or("Profile unavailable.")?;
        let revision = profile.progression.cosmetics_revision.saturating_add(1);
        if let Some((slot_id, slot, choice)) = new_slot {
            if let Some(active) = profile.active_character.as_ref() {
                let old = profile.characters.get_mut(active).ok_or("Your active character is unavailable.")?;
                old.inactive = Some(std::mem::take(&mut profile.progression));
            }
            profile.progression.character = Some(choice);
            profile.characters.insert(slot_id.clone(), slot);
            profile.active_character = Some(slot_id);
            profile.next_character_id = None;
        } else if action == "character_voice_equip" {
            equip_voice(profile, requested, value)?;
        } else if action == "character_delete" {
            delete_character(profile, requested, text("confirmation_name"))?;
        } else {
            let next = profile.characters.get_mut(requested).and_then(|slot| slot.inactive.take())
                .ok_or("Choose one of your saved characters.")?;
            let active = profile.active_character.as_ref().and_then(|id| profile.characters.get_mut(id))
                .ok_or("Your active character is unavailable.")?;
            active.inactive = Some(std::mem::replace(&mut profile.progression, next));
            profile.active_character = Some(requested.to_owned());
        }
        profile.progression.cosmetics_revision = revision;
        let mut response = json!({ "profile": profile.player_view(true) });
        if action == "character_select" {
            response["world_resume"] = json!(data.world_resume_for(data.profile(&actor)?));
        }
        if action == "character_delete" {
            data.relationships.remove(requested);
            data.authored.residences.retain(|_, titles| {
                titles.retain(|_, title| title.owner != actor || title.career != requested);
                !titles.is_empty()
            });
        }
        drop(data);
        self.commit(previous).await?;
        Ok(response)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn male_starter_uses_original_shirt_and_tie_for_all_personalities() {
        for style in STARTER_STYLES.iter() {
            let choice = style_choice(style["id"].as_str().unwrap(), "male").unwrap();
            assert_eq!(choice.outfit, "dorian-original-06");
            let mut cached = json!(choice);
            cached["outfit"] = style["male"]["previousOutfit"].clone();
            cached["appearance"].as_object_mut().unwrap().remove("item_colors");
            let style_id = style["id"].as_str().unwrap();
            assert_eq!(creator_draft(&cached, style_id, &choice).unwrap(), choice);
            assert!(creator_draft(&cached, "original", &choice).is_err());
            cached["outfit"] = json!("dorian-original-03");
            assert!(creator_draft(&cached, style_id, &choice).is_err());
            let appearance = &json!(choice)["appearance"];
            if style["male"]["color"] == "original" {
                assert!(appearance.get("item_colors").is_none());
            } else {
                assert_eq!(appearance["item_colors"]["dorian-original-06:shirt"]["color"], style["male"]["color"]);
                assert_eq!(appearance["item_colors"]["dorian-original-06:collar"]["color"], style["male"]["accent"]);
            }
        }
    }

    #[test]
    fn staging_character_voice_equip_saves_only_the_active_character_voice() {
        for (body, voice, previous, other, expected) in [
            ("female", "yui", "hana", "ren", CharacterVoiceProfile::Yui),
            ("male", "ren", "grounded", "yui", CharacterVoiceProfile::Ren),
            ("male", "sora", "ren", "yui", CharacterVoiceProfile::Sora),
            ("male", "daichi", "ren", "yui", CharacterVoiceProfile::Daichi),
            ("male", "mateo", "ren", "yui", CharacterVoiceProfile::Mateo),
            ("male", "gael", "ren", "yui", CharacterVoiceProfile::Gael),
            ("male", "pablo", "ren", "yui", CharacterVoiceProfile::Pablo),
            ("female", "mio", "hana", "ren", CharacterVoiceProfile::Mio),
            ("female", "luz", "hana", "ren", CharacterVoiceProfile::Luz),
            ("female", "alma", "hana", "ren", CharacterVoiceProfile::Alma),
            ("female", "irene", "hana", "ren", CharacterVoiceProfile::Irene),
        ] {
            let mut data = SocialData::default();
            let (owner, _) = data.authenticate(None, "Voice Test").unwrap();
            let profile = data.profiles.get_mut(&owner).unwrap();
            let choice = style_choice("street", body).unwrap();
            profile.progression.character = Some(choice.clone());
            profile.active_character = Some(owner.clone());
            profile.characters.insert(owner.clone(), SavedCharacter {
                name: "Voice Test".into(), style: "street".into(), voice_profile: None, voice_pace: None, inactive: None,
            });
            let request = |voice: &str, pace: &str| json!({ "voice_profile": voice, "voice_pace": pace });
            assert!(equip_voice(profile, "another-slot", &request(voice, "brisk")).is_err());
            assert!(equip_voice(profile, &owner, &request(other, "brisk")).is_err());
            assert!(equip_voice(profile, &owner, &request(voice, "unknown")).is_err());
            equip_voice(profile, &owner, &request(previous, "natural")).unwrap();
            equip_voice(profile, &owner, &request(voice, "brisk")).unwrap();
            assert_eq!(profile.player_view(true)["progression"]["character"], json!(choice));
            let path = std::env::temp_dir().join(format!("avensky-voice-test-{}.sqlite3", id()));
            database::save(&path, &data).unwrap();
            let restored = database::load_or_import(&path, &path.with_extension("json")).unwrap();
            assert_eq!(restored.profiles[&owner].characters[&owner].voice_profile, Some(expected));
            assert_eq!(restored.profiles[&owner].characters[&owner].voice_pace, Some(CharacterVoicePace::Brisk));
            std::fs::remove_file(path).unwrap();
        }
    }
}
