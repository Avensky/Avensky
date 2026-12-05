//! One mutually exclusive vote per profile and catalog song. Only counts and
//! the listener's own choice cross the wire.
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Default, Serialize, Deserialize)]
struct Votes {
    hearts: BTreeSet<String>,
    dislikes: BTreeSet<String>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Ratings(BTreeMap<String, Votes>);

impl Ratings {
    pub fn set(&mut self, actor: &str, track: &str, vote: i64) -> Result<(), String> {
        if !(-1..=1).contains(&vote)
            || !include_str!("radio_tracks.txt")
                .lines()
                .any(|id| id == track)
        {
            return Err("Choose a catalog song and a valid rating.".into());
        }
        let votes = self.0.entry(track.to_owned()).or_default();
        votes.hearts.remove(actor);
        votes.dislikes.remove(actor);
        match vote {
            1 => {
                votes.hearts.insert(actor.to_owned());
            }
            -1 => {
                votes.dislikes.insert(actor.to_owned());
            }
            _ if votes.hearts.is_empty() && votes.dislikes.is_empty() => {
                self.0.remove(track);
            }
            _ => {}
        }
        Ok(())
    }

    pub fn view(&self, actor: &str) -> Value {
        let mut result = serde_json::Map::new();
        for (id, votes) in &self.0 {
            let mine =
                i8::from(votes.hearts.contains(actor)) - i8::from(votes.dislikes.contains(actor));
            result.insert(
                id.clone(),
                json!({"mine":mine,"hearts":votes.hearts.len(),"dislikes":votes.dislikes.len()}),
            );
        }
        Value::Object(result)
    }
}
