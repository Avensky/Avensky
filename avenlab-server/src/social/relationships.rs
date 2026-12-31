//! Only the shared Harbor has these residents. Private maps and temporary
//! matchmaking rooms never mint another copy. No per-frame relationship work.
pub(crate) mod romance;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const DAY: u64 = 86_400;
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Resident {
    Inez,
    Ren,
    Dev,
    Sol,
}
use Resident::*;
const ALL: [Resident; 4] = [Inez, Ren, Dev, Sol];
impl Resident {
    fn exclusive(self) -> bool {
        matches!(self, Inez | Ren)
    }
    fn patience(self) -> u64 {
        match self {
            Inez => 45,
            Ren => 30,
            Dev => 40,
            Sol => 60,
        }
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Intent {
    Cars,
    City,
    Work,
    Story,
    AuctionStory,
    Challenge,
    Flirt,
    Date,
    Breakup,
    CatchUp,
    Away,
    Open,
    Exclusive,
}
use Intent::*;
#[derive(Deserialize)]
pub struct Request {
    pub career: String,
    pub revision: u64,
    pub resident: Resident,
    pub intent: Intent,
}
#[derive(Default, Clone, Serialize, Deserialize)]
struct Bond {
    rapport: u8,
    rivalry: u8,
    reciprocated: bool,
    last: Option<Intent>,
    dating: bool,
    ex: bool,
    contact: u64,
    away: bool,
    reconsider: Option<u64>,
    left: Option<Reason>,
}
#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Reason {
    Silence,
    MovedOn,
}
impl Bond {
    fn departure(&self, npc: Resident) -> Option<(u64, Reason)> {
        if !self.dating {
            return None;
        }
        let normal = self
            .contact
            .saturating_add((npc.patience() + if self.away { 30 } else { 0 }) * DAY);
        Some(match self.reconsider {
            Some(t) if t < normal => (t, Reason::MovedOn),
            _ => (normal, Reason::Silence),
        })
    }
    fn end(&mut self, reason: Option<Reason>) {
        self.dating = false;
        self.ex = true;
        self.reciprocated = false;
        self.left = reason;
        self.reconsider = None;
        self.away = false;
    }
    fn check_in(&mut self, now: u64) {
        self.contact = now;
        self.reconsider = None;
        self.away = false;
    }
}
#[derive(Clone, Default, Serialize, Deserialize)]
struct Book {
    #[serde(default)]
    journal: romance::Journal,
    revision: u64,
    open: bool,
    bonds: BTreeMap<Resident, Bond>,
}
impl Book {
    fn current(&self, now: u64) -> Self {
        let mut book = self.clone();
        for (&npc, bond) in &mut book.bonds {
            if let Some((_, why)) = bond.departure(npc).filter(|(end, _)| now >= *end) {
                bond.end(Some(why));
                book.journal.cancel(npc);
            }
        }
        book
    }
}
#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum News {
    Together,
    Split,
    MovedOn,
}
#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Harbor {
    books: BTreeMap<String, Book>,
    // Only exclusive residents have an index entry. Never scan the population.
    partners: BTreeMap<Resident, String>,
    gossip: BTreeMap<Resident, (u64, News)>,
}

impl Harbor {
    fn book(&self, career: &str, now: u64) -> Book {
        self.books
            .get(career)
            .map(|b| b.current(now))
            .unwrap_or_default()
    }
    fn holder(&self, npc: Resident) -> Option<(&str, &Bond)> {
        let id = self.partners.get(&npc)?;
        Some((id, self.books.get(id)?.bonds.get(&npc)?))
    }
    pub fn remove(&mut self, career: &str) {
        self.books.remove(career);
        self.partners.retain(|_, owner| owner != career);
    }
    pub fn view(&self, career: &str, now: u64) -> Value {
        let book = self.book(career, now);
        let mut contacts = BTreeMap::new();
        let mut news = Vec::new();
        for npc in ALL {
            let mut rumor = self.gossip.get(&npc).copied();
            let mut taken = false;
            if let Some((owner, other)) = self.holder(npc) {
                if let Some((end, why)) = other.departure(npc) {
                    if now >= end {
                        rumor = Some((
                            end,
                            match why {
                                Reason::MovedOn => News::MovedOn,
                                Reason::Silence => News::Split,
                            },
                        ));
                    } else {
                        taken = owner != career;
                    }
                }
            }
            if let Some((at, kind)) = rumor.filter(|(t, _)| now.saturating_sub(*t) < 3 * DAY) {
                news.push(json!({"resident":npc,"kind":kind,"retold":now.saturating_sub(at)>=DAY,"at":at}));
            }
            let b = book.bonds.get(&npc).cloned().unwrap_or_default();
            let days = now.saturating_sub(b.contact) / DAY;
            let mood = if !b.dating {
                "none"
            } else if b.away {
                "away"
            } else if b.reconsider.is_some() {
                "reconsidering"
            } else if days >= 14 {
                "distant"
            } else if days >= 7 {
                "missing"
            } else {
                "close"
            };
            contacts.insert(npc,json!({"rapport":b.rapport,"rivalry":b.rivalry,"reciprocated":b.reciprocated,
                "lastAction":b.last,"romance":if b.dating {"dating"} else if b.ex {"ex"} else {"none"},
                "taken":taken,"mood":mood,"left":b.left,"until":b.departure(npc).map(|x|x.0)}));
        }
        json!({"career":career,"title":self.title(career),"revision":book.revision,"preference":if book.open {"open"} else {"exclusive"},
            "contacts":contacts,"news":news})
    }

    // Called under Server::operations. Validate the entire turn before touching
    // the shared index. Old snapshots cannot award a second turn.
    pub fn act(
        &mut self,
        req: Request,
        personality: &str,
        now: u64,
    ) -> Result<(&'static str, bool), String> {
        let Request {
            career,
            revision,
            resident: npc,
            intent,
        } = req;
        let mut book = self.book(&career, now);
        if revision != book.revision {
            return Err("That conversation changed. Refresh Contacts.".into());
        }
        let others = book
            .bonds
            .iter()
            .filter(|(id, b)| **id != npc && b.dating)
            .map(|(id, _)| *id)
            .collect::<Vec<_>>();
        let b = book.bonds.entry(npc).or_default();
        let repeat = b.last == Some(intent);
        let playful = matches!(personality, "playful" | "racer" | "performer");
        let reserved = matches!(personality, "shy" | "stoic");
        let mut outcome = "ok";
        let mut shared = false;
        let mut gain = 0;
        match intent {
            Open | Exclusive => {
                if intent == Exclusive && others.len() + usize::from(b.dating) > 1 {
                    return Err("End one relationship before switching to exclusive dating.".into());
                }
                book.open = intent == Open;
            }
            Away => {
                if !b.dating || b.away {
                    return Err("A break requires a current partner and a new conversation.".into());
                }
                b.check_in(now);
                b.away = true;
            }
            Breakup => {
                if !b.dating {
                    return Err("You are no longer dating.".into());
                }
                b.end(None);
                book.journal.cancel(npc);
                if npc.exclusive() {
                    self.partners.remove(&npc);
                    self.gossip.insert(npc, (now, News::Split));
                    shared = true;
                }
            }
            Date => {
                if b.dating || !b.reciprocated || b.rapport < 52 {
                    return Err("Build mutual interest first.".into());
                }
                if !others.is_empty()
                    && (!book.open || npc.exclusive() || others.iter().any(|r| r.exclusive()))
                {
                    return Err("Someone wants an exclusive relationship.".into());
                }
                if npc.exclusive() {
                    let occupied = self
                        .holder(npc)
                        .filter(|(_, bond)| bond.departure(npc).is_some_and(|(end, _)| now < end));
                    if let Some((owner, partner)) = occupied {
                        // A serious new connection can prompt a decision, never an immediate transfer.
                        let interested = partner.reconsider.is_none()
                            && !partner.away
                            && now.saturating_sub(partner.contact) >= 14 * DAY
                            && b.rapport >= 75
                            && b.rivalry < 36;
                        if interested {
                            let owner = owner.to_owned();
                            let prior = self.books.get_mut(&owner).unwrap();
                            prior.bonds.get_mut(&npc).unwrap().reconsider =
                                Some(now.saturating_add(7 * DAY));
                            prior.revision += 1;
                            shared = true;
                        }
                        outcome = "taken";
                    } else {
                        self.partners.insert(npc, career.clone());
                        self.gossip.insert(npc, (now, News::Together));
                        shared = true;
                    }
                }
                if outcome == "ok" {
                    b.dating = true;
                    b.ex = false;
                    b.left = None;
                    b.check_in(now);
                }
            }
            Flirt => {
                if b.rapport < 36 {
                    return Err("Get to know each other first.".into());
                }
                let chemistry = match npc {
                    Sol => reserved,
                    Dev => playful,
                    _ => !reserved && !playful,
                };
                if !b.reciprocated && !chemistry && b.rapport < 60 {
                    outcome = "slow";
                } else {
                    b.reciprocated = true;
                    gain = 9;
                }
            }
            CatchUp => {}
            Cars | City | Work => {
                gain = if matches!(
                    (npc, intent),
                    (Inez, Work) | (Ren | Dev, Cars) | (Sol, City)
                ) {
                    14
                } else {
                    8
                }
            }
            Story => gain = if playful { 14 } else { 10 },
            AuctionStory => gain = if npc == Dev { 14 } else { 9 },
            Challenge => {
                if !repeat {
                    b.rivalry = (b.rivalry + 18).min(100);
                }
                gain = if npc == Ren { 10 } else { 4 };
            }
        }
        if !matches!(intent, Open | Exclusive | Away) {
            if !repeat {
                b.rapport = (b.rapport + gain).min(100);
            }
            if b.dating && (intent == CatchUp || (!repeat && gain > 0)) {
                b.check_in(now);
            }
            if intent != CatchUp {
                b.last = Some(intent);
            }
        }
        // A returning partner can settle an already elapsed deadline before
        // anyone else asks. Never clear a later partner’s reservation.
        for resident in [Inez, Ren] {
            if let Some((owner, old)) = self.holder(resident) {
                if owner == career && !book.bonds.get(&resident).is_some_and(|link| link.dating) {
                    if let Some((end, reason)) =
                        old.departure(resident).filter(|(end, _)| now >= *end)
                    {
                        self.gossip.insert(
                            resident,
                            (
                                end,
                                match reason {
                                    Reason::Silence => News::Split,
                                    Reason::MovedOn => News::MovedOn,
                                },
                            ),
                        );
                        self.partners.remove(&resident);
                        shared = true;
                    }
                }
            }
        }
        book.revision += 1;
        self.books.insert(career, book);
        Ok((outcome, shared))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn turn(
        h: &mut Harbor,
        id: &str,
        npc: Resident,
        action: Intent,
        day: u64,
    ) -> Result<&'static str, String> {
        let revision = h.book(id, day * DAY).revision;
        h.act(
            Request {
                career: id.into(),
                revision,
                resident: npc,
                intent: action,
            },
            "direct",
            day * DAY,
        )
        .map(|r| r.0)
    }
    fn connect(h: &mut Harbor, id: &str, npc: Resident) {
        for intent in [
            Cars,
            City,
            Work,
            Story,
            AuctionStory,
            Cars,
            Work,
            City,
            Flirt,
        ] {
            turn(h, id, npc, intent, 0).unwrap();
        }
    }
    #[test]
    fn rival_cannot_displace_a_partner_and_a_check_in_repairs_distance() {
        let mut h = Harbor::default();
        for id in ["a", "b"] {
            connect(&mut h, id, Inez);
        }
        turn(&mut h, "a", Inez, Date, 0).unwrap();
        assert_eq!(turn(&mut h, "b", Inez, Date, 7).unwrap(), "taken");
        assert_eq!(h.view("a", 7 * DAY)["contacts"]["inez"]["mood"], "missing");
        assert_eq!(turn(&mut h, "b", Inez, Date, 14).unwrap(), "taken");
        assert_eq!(
            h.view("a", 15 * DAY)["contacts"]["inez"]["mood"],
            "reconsidering"
        );
        turn(&mut h, "a", Inez, CatchUp, 20).unwrap();
        assert_eq!(
            h.view("a", 21 * DAY)["contacts"]["inez"]["romance"],
            "dating"
        );
        turn(&mut h, "b", Inez, Date, 34).unwrap();
        assert_eq!(
            h.view("a", 41 * DAY)["contacts"]["inez"]["left"],
            "moved_on"
        );
        assert_eq!(h.view("b", 41 * DAY)["contacts"]["inez"]["romance"], "none");
        assert_eq!(turn(&mut h, "b", Inez, Date, 41).unwrap(), "ok");
        turn(&mut h, "a", Inez, CatchUp, 42).unwrap();
        assert_eq!(h.view("a", 42 * DAY)["contacts"]["inez"]["taken"], true);
        assert_eq!(
            h.view("a", 42 * DAY)["contacts"]["inez"]["reciprocated"],
            false
        );
    }
    #[test]
    fn away_and_expiration_are_per_resident_and_rumors_fade() {
        let mut h = Harbor::default();
        connect(&mut h, "a", Ren);
        turn(&mut h, "a", Ren, Date, 0).unwrap();
        turn(&mut h, "a", Ren, Away, 1).unwrap();
        assert!(turn(&mut h, "a", Ren, Away, 2).is_err());
        assert_eq!(h.view("a", 60 * DAY)["contacts"]["ren"]["mood"], "away");
        assert_eq!(h.view("a", 61 * DAY)["contacts"]["ren"]["left"], "silence");
        turn(&mut h, "a", Sol, Work, 61).unwrap();
        let rumor = h.view("someone", 62 * DAY);
        assert_eq!(rumor["news"][0]["retold"], true);
        assert_eq!(rumor["news"][0]["kind"], "split");
        assert_eq!(h.view("someone", 64 * DAY)["news"], json!([]));
        assert_eq!(h.view("a", 64 * DAY)["contacts"]["ren"]["romance"], "ex");
        assert!(turn(&mut h, "a", Ren, Date, 64).is_err());
    }
    #[test]
    fn open_partners_require_compatible_preferences() {
        let mut h = Harbor::default();
        for npc in [Dev, Sol, Ren] {
            connect(&mut h, "a", npc);
        }
        turn(&mut h, "a", Dev, Date, 0).unwrap();
        assert!(turn(&mut h, "a", Sol, Date, 0).is_err());
        turn(&mut h, "a", Sol, Open, 0).unwrap();
        turn(&mut h, "a", Sol, Date, 0).unwrap();
        assert!(turn(&mut h, "a", Ren, Date, 0).is_err());
        assert!(turn(&mut h, "a", Sol, Exclusive, 0).is_err());
        assert_eq!(h.view("a", 41 * DAY)["contacts"]["dev"]["romance"], "ex");
        assert_eq!(
            h.view("a", 41 * DAY)["contacts"]["sol"]["romance"],
            "dating"
        );
    }
}

#[cfg(test)]
mod journal_tests {
    use super::*;

    #[test]
    fn old_relationship_saves_default_to_an_empty_journal() {
        let old = json!({"revision":7,"open":false,"bonds":{}});
        let mut h = Harbor::default();
        h.books.insert("old".into(), serde_json::from_value(old).unwrap());
        assert!(h.title("old").is_none());
        assert_eq!(h.view("old", 100)["revision"], 7);
    }
}
