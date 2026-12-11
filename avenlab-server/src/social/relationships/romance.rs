//! Text-only NPC story endings. The owner sees the journal. Only a title
//! deliberately equipped by the owner can enter a social roster.
use super::{Harbor, Resident};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::BTreeMap, sync::LazyLock};

static STORIES: LazyLock<Vec<Value>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("stories.json")).expect("valid Harbor stories")
});

#[derive(Clone, Default, Serialize, Deserialize)]
struct Ending {
    // Only the first accepted ending records a tone and a partner.
    partner: Option<Resident>,
    playful: bool,
    declined: bool,
}

#[derive(Clone, Default, Serialize, Deserialize)]
pub(super) struct Journal {
    endings: BTreeMap<String, Ending>,
    pending: BTreeMap<Resident, (String, bool)>,
    equipped: Option<String>,
}

#[derive(Deserialize, PartialEq, Eq, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Op {
    Open, Playful, Sincere, Accept, Decline, Cancel, Equip,
}

#[derive(Deserialize)]
pub(crate) struct Turn {
    pub career: String,
    pub revision: u64,
    pub resident: Resident,
    pub op: Op,
    #[serde(default)]
    pub id: String,
}

#[derive(Serialize)]
struct Award {
    id: &'static str,
    name: &'static str,
    goal: &'static str,
    count: usize,
    target: usize,
}

impl Journal {
    pub(super) fn cancel(&mut self, npc: Resident) {
        self.pending.remove(&npc);
    }

    fn awards(&self) -> Vec<Award> {
        let mut dates = 0;
        let mut declined = 0;
        let mut playful = 0;
        let mut partners = BTreeMap::new();
        let mut themes = BTreeMap::new();
        for story in STORIES.iter() {
            let Some(entry) = self.endings.get(story["id"].as_str().unwrap()) else { continue };
            declined += usize::from(entry.declined);
            if let Some(partner) = entry.partner {
                dates += 1;
                playful += usize::from(entry.playful);
                *partners.entry(partner).or_insert(0usize) += 1;
                *themes.entry(story["theme"].as_str().unwrap()).or_insert(0usize) += 1;
            }
        }
        let theme = |name: &str| themes.get(name).copied().unwrap_or(0);
        let mut awards = Vec::new();
        let mut add = |id, name, goal, count, target| {
            awards.push(Award { id, name, goal, count, target });
        };
        add("first-spark", "First Spark", "Finish one date", dates, 1);
        add("hopeless-romantic", "Hopeless Romantic", "Finish five dates", dates, 5);
        for (id, name) in [("player", "Player"), ("chad", "Chad"), ("baddie", "Baddie")] {
            add(id, name, "Finish ten different dates", dates, 10);
        }
        add("love-legend", "Love Legend", "Finish all twelve dates", dates, 12);
        add("heartbreaker", "Heartbreaker", "Turn down five different NPC date offers", declined, 5);
        add("comic-relief", "Comic Relief", "Finish three dates with a joke", playful, 3);
        add("smooth-talker", "Smooth Talker", "Finish six dates with a joke", playful, 6);
        add("open-heart", "Open Heart", "Finish three dates with a sincere reply", dates - playful, 3);
        add("old-soul", "Old Soul", "Finish six dates with a sincere reply", dates - playful, 6);
        add("steady", "Going Steady", "Finish five dates with one partner",
            partners.values().copied().max().unwrap_or(0), 5);
        add("sunset-chaser", "Sunset Chaser", "Finish all three coastal dates", theme("coast"), 3);
        for (id, name) in [("girl-next-door","Girl Next Door"), ("boy-next-door","Boy Next Door"),
            ("local-sweetheart","Local Sweetheart")] {
            add(id, name, "Finish all three neighborhood dates", theme("neighborhood"), 3);
        }
        add("mixtape", "Mixtape Muse", "Finish all three music dates", theme("music"), 3);
        add("match", "Perfect Match", "Finish all three rivalry dates", theme("rivalry"), 3);
        add("city-lights", "City Lights", "Finish a date in each theme", themes.len(), 4);
        awards
    }

    fn equip(&mut self, id: &str) -> Result<(), String> {
        self.equipped = if id.is_empty() {
            None
        } else {
            let earned = self.awards().into_iter()
                .find(|item| item.id == id && item.count >= item.target)
                .ok_or("Earn that title first.")?;
            Some(earned.name.to_owned())
        };
        Ok(())
    }
}

impl Harbor {
    pub(crate) fn title(&self, career: &str) -> Option<&str> {
        self.books.get(career)?.journal.equipped.as_deref()
    }

    pub(crate) fn romance(&mut self, turn: Turn, now: u64) -> Result<Value, String> {
        use Op::*;
        let Turn { career, revision, resident, op, id } = turn;
        // Keep raw departure timestamps here. The ordinary contact transaction
        // owns expiry, gossip and release of exclusive partner reservations.
        let mut book = self.books.get(&career).cloned().unwrap_or_default();
        if book.revision != revision {
            return Err("That conversation changed. Refresh Contacts.".into());
        }
        let journal = &mut book.journal;
        let mut ending = None;
        match op {
            Open => {}
            Equip => journal.equip(&id)?,
            Cancel => journal.cancel(resident),
            Playful | Sincere | Accept | Decline => {
                let bond = book.bonds.get_mut(&resident)
                    .filter(|b| b.dating && !b.away && b.departure(resident).is_some_and(|(until, _)| now < until))
                    .ok_or("Start dating this contact or catch up first.")?;
                let story = STORIES.iter().find(|s| s["id"].as_str() == Some(id.as_str()))
                    .ok_or("Unknown date story.")?;
                if matches!(op, Playful | Sincere) {
                    if journal.pending.contains_key(&resident) {
                        return Err("Finish or leave the current story first.".into());
                    }
                    if journal.endings.get(&id).is_some_and(|e| e.partner.is_some() && e.declined) {
                        return Err("Both endings are already recorded.".into());
                    }
                    journal.pending.insert(resident, (id, op == Playful));
                } else {
                    let (_, playful) = journal.pending.remove(&resident)
                        .filter(|(active, _)| active == &id)
                        .ok_or("Answer this story's opening first.")?;
                    let record = journal.endings.entry(id).or_default();
                    if op == Accept && record.partner.is_none() {
                        record.partner = Some(resident);
                        record.playful = playful;
                        ending = Some(&story["together"]);
                    } else if op == Decline && !record.declined {
                        record.declined = true;
                        ending = Some(&story["solo"]);
                    } else {
                        return Err("That ending is already recorded.".into());
                    }
                    // A conversation counts as time together regardless of the answer.
                    bond.check_in(now);
                }
            }
        }
        let pending = journal.pending.get(&resident).map(|(id, playful)| json!({"id":id, "playful":playful}));
        let history: BTreeMap<_,_> = journal.endings.iter().map(|(id, e)|
            (id.clone(), json!({"accepted":e.partner.is_some(), "declined":e.declined}))).collect();
        let awards = journal.awards();
        if op != Open {
            book.revision += 1;
            self.books.insert(career.clone(), book);
        }
        Ok(json!({"relationships":self.view(&career,now), "awards":awards,
            "pending":pending, "history":history, "stories":&*STORIES, "ending":ending}))
    }
}
