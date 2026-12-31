//! Pure, persisted economy. Called only by a trusted authoritative match-result
//! adapter. There is deliberately no WebSocket action for awarding XP or wins.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use super::character::CharacterChoice;

// Vehicle IDs, not hero aliases. Only approved complete builds can be added
// to an existing career. This catalog never grants a base vehicle.
static GARAGE_BUILDS: std::sync::LazyLock<std::collections::BTreeMap<String, Vec<String>>> =
    std::sync::LazyLock::new(|| {
        serde_json::from_str(include_str!("../assets/garage-builds.json")).expect("garage build catalog")
    });

const TACOMA: &str = "review-tacoma-single-cab";

pub(super) fn tacoma_upgrade(id: &str) -> bool {
    matches!(id, "review-tacoma-baja-sprint" | "review-tacoma-baja")
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Progression {
    pub career: super::career::CareerSummary,
    pub level: u32,
    pub prestige: u32,
    pub xp: u64,
    pub competitive_wins: u32,
    pub quickplay_wins: u32,
    pub matches: u32,
    pub credits: u32,
    /// World job money is separate from existing milestone Credits.
    pub cash: u64,
    pub harbor_delivery: crate::harbor_delivery::Career,
    #[serde(skip_serializing_if = "crate::hauling::Career::is_empty")]
    pub(crate) hauling: crate::hauling::Career,
    #[serde(skip_serializing_if = "crate::career_jobs::Career::is_empty")]
    pub(crate) driving_jobs: crate::career_jobs::Career,
    pub(crate) freight_jobs: u32,
    pub(crate) rideshare_jobs: u32,
    /// Only the last committed freight receipt survives a world exit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub freight_receipt: Option<crate::server::freight::Receipt>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rideshare_receipt: Option<crate::server::rideshare::Receipt>,
    pub uri_loan: Option<crate::uri::Loan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) rookie_cup_title: Option<crate::rookie_cup::Title>,
    // Freeze pre-ownership saves before the first garage edit. A developer
    // preview or a later change of favorite must never add or erase access.
    #[serde(skip_serializing_if = "Option::is_none")]
    garage_legacy_access: Option<BTreeSet<String>>,
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    garage_builds: BTreeSet<String>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub(crate) garage_suspension: std::collections::BTreeMap<String, BTreeSet<String>>,
    /// Running gear choices are saved per career and numbered car. The spawn
    /// path validates each request separately and never grants parts or titles.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub(crate) garage_gear: BTreeMap<String, serde_json::Value>,
    pub(crate) garage_revision: u64,
    pub(crate) collection: super::collection::Collection,
    pub owned: BTreeSet<String>,
    pub equipped: String,
    pub default_hero: String,
    pub hero_loadouts: std::collections::BTreeMap<String, super::appearance::HeroAppearance>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub character: Option<CharacterChoice>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub character_presets: std::collections::BTreeMap<String, CharacterChoice>,
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub character_outfits: std::collections::BTreeMap<String, CharacterChoice>,
    pub cosmetics_revision: u64,
}
impl Default for Progression {
    fn default() -> Self {
        Self {
            career: Default::default(),
            level: 1,
            prestige: 0,
            xp: 0,
            competitive_wins: 0,
            quickplay_wins: 0,
            matches: 0,
            credits: 0,
            cash: 0,
            harbor_delivery: Default::default(),
            hauling: Default::default(),
            driving_jobs: Default::default(),
            freight_jobs: 0,
            rideshare_jobs: 0,
            freight_receipt: None,
            rideshare_receipt: None,
            uri_loan: None,
            rookie_cup_title: None,
            garage_legacy_access: None,
            garage_builds: Default::default(),
            garage_suspension: Default::default(),
            garage_gear: Default::default(),
            garage_revision: 0,
            collection: Default::default(),
            owned: BTreeSet::from(["factory".into()]),
            equipped: "factory".into(),
            default_hero: "brz".into(), hero_loadouts: Default::default(),
            character: None, character_presets: Default::default(), character_outfits: Default::default(),
            cosmetics_revision: 0,
        }
    }
}
pub const SKINS: [(&str, &str, u32, &str); 4] = [
    ("factory", "FACTORY", 0, "#a9c6d8"),
    ("midnight", "MIDNIGHT", 50, "#687bcd"),
    ("ember", "EMBER", 75, "#ff9365"),
    ("arctic", "ARCTIC", 100, "#8fe1df"),
];
impl Progression {
    pub fn required_xp(&self) -> u64 {
        (100 + (self.level.saturating_sub(1) as u64) * 10) * (4 + self.prestige.min(1000) as u64)
            / 4
    }
    pub fn tier(&self) -> &'static str {
        match self.competitive_wins {
            0..=4 => "BRONZE",
            5..=14 => "SILVER",
            15..=29 => "GOLD",
            30..=59 => "PLATINUM",
            60..=99 => "DIAMOND",
            100..=149 => "MASTER",
            _ => "GRANDMASTER",
        }
    }
    pub fn color(&self) -> &'static str {
        [
            "#b8cad8", "#72c8ec", "#8fd6a5", "#cca2f4", "#ffb562", "#ee8fa7",
        ][(self.prestige as usize) % 6]
    }
    pub fn award(&mut self, competitive: bool, won: bool) {
        self.matches = self.matches.saturating_add(1);
        if won {
            if competitive {
                self.competitive_wins = self.competitive_wins.saturating_add(1)
            } else {
                self.quickplay_wins = self.quickplay_wins.saturating_add(1)
            }
        }
        self.xp = self.xp.saturating_add(if won { 200 } else { 100 });
        while self.xp >= self.required_xp() {
            self.xp -= self.required_xp();
            if self.level >= 100 {
                self.level = 1;
                self.prestige = self.prestige.saturating_add(1);
                self.credits = self.credits.saturating_add(25)
            } else {
                self.level += 1;
                if self.level % 10 == 0 {
                    self.credits = self.credits.saturating_add(5)
                }
            }
        }
    }
    pub fn redeem(&mut self, id: &str) -> Result<(), String> {
        let skin = SKINS
            .iter()
            .find(|skin| skin.0 == id)
            .ok_or("Unknown skin.")?;
        if self.owned.contains(id) {
            return Err("You already own this skin.".into());
        }
        if self.credits < skin.2 {
            return Err("Earn more milestone credits before redeeming this skin.".into());
        }
        self.credits -= skin.2;
        self.owned.insert(id.into());
        Ok(())
    }
    pub fn equip(&mut self, id: &str) -> Result<(), String> {
        if !self.owned.contains(id) {
            return Err("Redeem this skin first.".into());
        }
        self.equipped = id.into();
        Ok(())
    }
    pub fn showcase_hero(&self) -> &str {
        super::policy::hero(&self.default_hero).map(|h| h.id).unwrap_or("brz")
    }
    fn previous_garage(&self) -> BTreeSet<String> {
        super::policy::HEROES.iter()
            .filter(|hero| hero.id == self.default_hero || self.hero_loadouts.contains_key(hero.vehicle))
            .map(|hero| hero.vehicle.to_owned())
            .collect()
    }
    pub(crate) fn preserve_garage(&mut self) {
        if self.garage_legacy_access.is_none() {
            self.garage_legacy_access = Some(self.previous_garage());
        }
    }
    fn garage_bases(&self) -> BTreeSet<String> {
        let mut vehicles = self.garage_legacy_access.clone().unwrap_or_else(|| self.previous_garage());
        vehicles.insert(crate::rookie_cup::LOANER_ID.into());
        vehicles.extend(self.collection.counts.keys().cloned());
        if let Some(title) = &self.rookie_cup_title {
            if title.vehicle_id == crate::rookie_cup::VEHICLE_ID {
                vehicles.insert(title.vehicle_id.clone());
            }
        }
        vehicles
    }
    pub(crate) fn garage_vehicles(&self) -> BTreeSet<String> {
        let bases = self.garage_bases();
        if self.garage_builds.is_empty() {
            return bases;
        }
        // A retired option remains in the save but cannot turn into a title
        // for another family, or grant the next family in a chain.
        let mut vehicles = bases.clone();
        for base in &bases {
            if let Some(options) = GARAGE_BUILDS.get(base) {
                vehicles.extend(options.iter().filter(|id| self.garage_builds.contains(*id)).cloned());
            }
        }
        vehicles
    }
    // A fitted Tacoma conversion belongs to the selected base truck's copy.
    pub(crate) fn running_gear_copy(&self, vehicle: &str) -> u32 {
        let base = if tacoma_upgrade(vehicle) && self.fitted_builds().get(TACOMA).copied() == Some(vehicle) {
            TACOMA
        } else { vehicle };
        self.collection.active(base)
    }

    pub(super) fn fitted_builds(&self) -> BTreeMap<&str, &str> {
        let mut selected = BTreeMap::new();
        let copy = self.collection.active(TACOMA);
        if let Some(id) = self.collection.fitted.get(TACOMA).and_then(|by_copy| by_copy.get(&copy)) {
            // A retired option or an old title alone cannot grant a fitted rig.
            if tacoma_upgrade(id) && self.garage_builds.contains(id)
                && self.garage_bases().contains(TACOMA)
                && GARAGE_BUILDS.get(TACOMA).is_some_and(|options| options.contains(id)) {
                selected.insert(TACOMA, id.as_str());
            }
        }
        selected
    }

    pub(crate) fn claim_garage_build(&mut self, base: &str, vehicle: &str, revision: u64) -> Result<(), String> {
        self.update_garage_build(base, vehicle, revision, None)
    }

    /// The unlock belongs to the career. Only the requested, still active
    /// copy receives the fit. A first unlock and fit consume one revision.
    pub(crate) fn update_garage_build(
        &mut self, base: &str, vehicle: &str, revision: u64, copy: Option<u32>,
    ) -> Result<(), String> {
        let stock = copy.is_some() && base == vehicle;
        if !self.garage_bases().contains(base)
            || (!stock && !GARAGE_BUILDS.get(base).is_some_and(|options| options.iter().any(|id| id == vehicle)))
        {
            return Err("Choose a build for a vehicle you own.".into());
        }
        let already = if let Some(number) = copy {
            if base != TACOMA || (!stock && !tacoma_upgrade(vehicle)) {
                return Err("Choose an available Tacoma build.".into());
            }
            if number == 0 || number != self.collection.active(base)
                || number > self.collection.counts.get(base).copied().unwrap_or(1) {
                return Err("That car is no longer selected. Reopen the garage.".into());
            }
            self.fitted_builds().get(base).copied().unwrap_or(base) == vehicle
        } else {
            self.garage_builds.contains(vehicle)
        };
        // A replay can acknowledge the same state, never undo a later edit.
        if already && revision <= self.garage_revision {
            return Ok(());
        }
        if revision != self.garage_revision {
            return Err("Your garage changed. Review this build again.".into());
        }
        let next = revision.checked_add(1).ok_or("Garage revision limit reached.")?;
        self.preserve_garage();
        if !stock {
            self.garage_builds.insert(vehicle.into());
        }
        if let Some(number) = copy {
            let fits = self.collection.fitted.entry(base.into()).or_default();
            if stock {
                fits.remove(&number);
                if fits.is_empty() { self.collection.fitted.remove(base); }
            } else {
                fits.insert(number, vehicle.into());
            }
        }
        self.garage_revision = next;
        Ok(())
    }
    pub fn equipped_character(&self) -> Option<&CharacterChoice> {
        self.character.as_ref().filter(|choice| choice.is_equippable())
    }
    fn available_character_presets(&self) -> std::collections::BTreeMap<&str, &CharacterChoice> {
        self.character_presets.iter()
            .filter(|(id, choice)| *id == &choice.id && choice.is_equippable())
            .map(|(id, choice)| (id.as_str(), choice))
            .collect()
    }
    pub fn cosmetics_view(&self) -> serde_json::Value {
        serde_json::json!({
            "default_hero": self.showcase_hero(), "hero_loadouts": self.hero_loadouts,
            "character": self.equipped_character(), "character_presets": self.available_character_presets(),
            "character_outfits": self.character_outfits,
            "cosmetics_revision": self.cosmetics_revision,
        })
    }
    pub fn view(&self) -> serde_json::Value {
        serde_json::json!({"career":self.career,"default_hero":self.showcase_hero(),"hero_loadouts":self.hero_loadouts,"character":self.equipped_character(),"character_presets":self.available_character_presets(),"character_outfits":self.character_outfits,"cosmetics_revision":self.cosmetics_revision,"level":self.level,"prestige":self.prestige,"xp":self.xp,"required_xp":self.required_xp(),"tier":self.tier(),"competitive_wins":self.competitive_wins,"quickplay_wins":self.quickplay_wins,"matches":self.matches,"credits":self.credits,"cash":self.cash,"hauling":self.hauling,"freight_jobs":self.freight_jobs.max(u32::from(self.freight_receipt.is_some())),"rideshare_jobs":self.rideshare_jobs.max(u32::from(self.rideshare_receipt.is_some())),"owned":self.owned,"equipped":self.equipped,"color":self.color(),"next_milestone":if self.level<100{((self.level/10)+1)*10}else{100}})
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn garage_builds_require_an_independent_title_and_survive_legacy_save_migration() {
        use serde_json::json;
        let mut ids = BTreeSet::new();
        for (base, options) in GARAGE_BUILDS.iter() {
            assert_ne!(base, "ae86");
            assert!(!options.is_empty());
            for id in options {
                assert!(!GARAGE_BUILDS.contains_key(id) && ids.insert(id), "{id}");
                assert!(Progression::default().claim_garage_build(base, id, 0).is_err());
            }
        }
        let mut p: Progression = serde_json::from_value(json!({"default_hero":"mechanic"})).unwrap();
        p.claim_garage_build("fortuner", "review-fortuner-sigma4", 0).unwrap();
        p.default_hero = "supra".into();
        let mut saved = json!(p);
        saved["garage_builds"] = json!(["review-fortuner-sigma4", "review-gr-supra-a91-cf", "unknown"]);
        let restored: Progression = serde_json::from_value(saved).unwrap();
        assert_eq!(json!(restored.garage_vehicles()), json!(["brz", "fortuner", "review-fortuner-sigma4"]));
    }
    #[test]
    fn truck_bodies_stay_on_their_own_chassis_and_keep_distinct_build_ids() {
        let tacoma = "review-tacoma-single-cab";
        let sprint = "review-tacoma-baja-sprint";
        let trophy = "review-tacoma-baja";
        let hd = "review-sierra-2500-hd-double-cab";
        let mut p = Progression::default();
        p.garage_legacy_access = Some(BTreeSet::from([tacoma.into(), "sierra".into()]));
        assert!(p.claim_garage_build("sierra", trophy, 0).is_err());
        assert!(p.claim_garage_build(tacoma, hd, 0).is_err());
        p.claim_garage_build(tacoma, sprint, 0).unwrap();
        assert!(!p.garage_vehicles().contains(trophy));
        p.claim_garage_build(tacoma, trophy, 1).unwrap();
        p.claim_garage_build("sierra", hd, 2).unwrap();
        let restored: Progression = serde_json::from_value(serde_json::json!(p)).unwrap();
        for id in [tacoma, sprint, trophy, "sierra", hd] {
            assert!(restored.garage_vehicles().contains(id));
        }
    }
    #[test]
    fn garage_survives_old_saves_favorite_changes_and_developer_previews() {
        use serde_json::json;
        let mut p: Progression = serde_json::from_value(json!({
            "default_hero":"mechanic", "hero_loadouts":{"supra":{}, "retired":{}}
        })).unwrap();
        let expected = json!(["brz", "fortuner", "supra"]);
        assert_eq!(json!(p.garage_vehicles()), expected);
        p.preserve_garage();
        p.default_hero = "mini".into();
        p.hero_loadouts.insert("mini".into(), Default::default());
        p.preserve_garage();
        let mut restored: Progression = serde_json::from_value(json!(p)).unwrap();
        assert_eq!(json!(restored.garage_vehicles()), expected);
        assert!(restored.hero_loadouts.contains_key("retired"));
        crate::rookie_cup::award(&mut restored, "rookie-heat", 90000, 500);
        assert_eq!(json!(restored.garage_vehicles()), json!(["ae86", "brz", "fortuner", "supra"]));
    }
    #[test]
    fn retired_favorite_resolves_without_erasing_saved_progress() {
        let mut profile = Progression::default();
        for id in ["unknown", ""] {
            profile.default_hero = id.into();
            assert_eq!(profile.view()["default_hero"], "brz");
            assert_eq!(profile.default_hero, id);
        }
        profile.default_hero = "mini".into();
        assert_eq!(profile.showcase_hero(), "mini");
    }
    #[test]
    fn prestige_rolls_level_and_increases_cost() {
        let mut p = Progression {
            level: 100,
            xp: 1080,
            ..Progression::default()
        };
        p.award(false, false);
        assert_eq!(p.level, 1);
        assert_eq!(p.prestige, 1);
        assert_eq!(p.credits, 25);
        assert_eq!(p.required_xp(), 125)
    }
    #[test]
    fn win_tier_is_independent_and_redemption_cannot_overspend() {
        let mut p = Progression::default();
        for _ in 0..5 {
            p.award(true, true)
        }
        assert_eq!(p.tier(), "SILVER");
        assert!(p.redeem("ember").is_err());
        p.credits = 75;
        p.redeem("ember").unwrap();
        assert_eq!(p.credits, 0);
        assert!(p.redeem("ember").is_err());
        p.equip("ember").unwrap();
        assert!(p.equip("arctic").is_err());
        assert_eq!(p.equipped, "ember");
    }
}
