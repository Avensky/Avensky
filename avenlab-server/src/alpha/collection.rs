//! The chassis still chooses physics and admission. Only the active car
//! occupies hero_loadouts, keeping the existing world and save formats.
use super::{appearance::HeroAppearance, policy::HEROES, progression::Progression, veyrite::veyrite_earned};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::{BTreeMap, BTreeSet}, sync::LazyLock};

pub(crate) static MARKET: LazyLock<BTreeMap<String,u64>> = LazyLock::new(||
    serde_json::from_str(include_str!("../assets/garage-market.json")).expect("road vehicle prices"));

#[derive(Serialize, Deserialize, PartialEq, Eq, Clone, Copy)]
#[serde(rename_all="lowercase")]
pub(crate) enum Kind { Buy, Select, Tideglass, Nightfall }

#[derive(Serialize, Deserialize, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub(crate) struct Order {
    pub kind: Kind,
    pub vehicle: String,
    pub number: u32,
    pub avb: u64,
    pub veyrite: u64,
    pub revision: u64,
    pub cosmetics: u64,
}

#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Collection {
    pub counts: BTreeMap<String, u32>,
    active: BTreeMap<String, u32>,
    parked: BTreeMap<String, BTreeMap<u32, HeroAppearance>>,
    finishes: BTreeMap<String, BTreeSet<String>>,
    // Each numbered copy can wear a different unlocked rig. An absent
    // entry is the base truck, including saves from before fitment.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub(super) fitted: BTreeMap<String, BTreeMap<u32, String>>,
    spent: u64,
    last: Option<Order>,
}
impl Collection {
    pub fn active(&self, id: &str) -> u32 {
        self.active.get(id).copied().unwrap_or(1)
    }
    pub fn allows(&self, id: &str, finish: &str) -> bool {
        self.finishes.get(id).is_some_and(|owned| owned.contains(finish))
    }
    pub fn check_save(&self, id: &str, number: Option<&Value>) -> bool {
        match number {
            Some(n) => n.as_u64() == Some(self.active(id) as u64),
            None => self.counts.get(id).copied().unwrap_or(1) == 1,
        }
    }
}

impl Progression {
    pub(crate) fn collection_view(&self) -> Value {
        let c = &self.collection;
        json!({"counts":c.counts, "active":c.active, "finishes":c.finishes,
            "fitted":self.fitted_builds(),
            "veyrite":veyrite_earned(self).saturating_sub(c.spent)})
    }

    pub(crate) fn garage_order(&mut self, order: &Order) -> Result<bool,String> {
        let id = order.vehicle.as_str();
        let c = &self.collection;
        if c.last.as_ref() == Some(order) { return Ok(false); }
        if order.revision != self.garage_revision || order.cosmetics != self.cosmetics_revision {
            return Err("Your garage changed. Review the order again.".into());
        }
        let known = self.garage_vehicles().contains(id);
        let count = c.counts.get(id).copied().unwrap_or(u32::from(known));
        let current = c.active(id);
        let hero = HEROES.iter().any(|h| h.vehicle == id);
        let stock = MARKET.get(id).copied();
        let new_car = matches!(order.kind,Kind::Buy | Kind::Nightfall);
        // Existing separately owned variants may still be selected.
        if new_car && super::progression::tacoma_upgrade(id) {
            return Err("Buy another Single Cab and fit the Baja upgrade to it.".into());
        }
        if !known && (stock.is_none() || id == "ae86") {
            return Err("Earn this vehicle first.".into());
        }
        if new_car && count.checked_add(1) != Some(order.number) {
            return Err("Review the next car number.".into());
        }
        let price = match order.kind {
            Kind::Buy => (stock.unwrap_or(16000),0),
            Kind::Select if order.number > 0 && order.number <= count && order.number != current => (0,0),
            Kind::Tideglass if known && current == order.number && hero &&
                    !c.allows(id,"tideglass") && (id != "brz" || current != 1) => (0,1),
            Kind::Nightfall if hero && stock.is_some() && !c.allows(id,"nightfall") => (0,3),
            _ => return Err("Choose an available car or finish.".into()),
        };
        if (order.avb,order.veyrite) != price { return Err("Review the current price.".into()); }
        let cash = self.cash.checked_sub(price.0).ok_or("Not enough AVB.")?;
        let spent = c.spent.checked_add(price.1).filter(|n| *n <= veyrite_earned(self)).ok_or("Not enough Veyrite.")?;
        let revision = self.garage_revision.checked_add(1).ok_or("Garage revision limit.")?;
        let cosmetics = self.cosmetics_revision.checked_add(1).ok_or("Appearance revision limit.")?;
        // Preserve the original registration and installed parts. A new car
        // stays parked until the driver chooses its own number.
        self.preserve_garage();
        let c = &mut self.collection;
        if new_car { c.counts.insert(id.into(), order.number); }
        match order.kind {
            Kind::Select => {
                let parked = c.parked.entry(id.into()).or_default();
                if let Some(look) = self.hero_loadouts.remove(id) {
                    parked.insert(current,look);
                }
                if let Some(look) = parked.remove(&order.number) {
                    self.hero_loadouts.insert(id.into(),look);
                }
                c.active.insert(id.into(),order.number);
                self.cosmetics_revision = cosmetics;
            }
            Kind::Tideglass => {
                c.finishes.entry(id.into()).or_default().insert("tideglass".into());
            }
            Kind::Buy | Kind::Nightfall => {
                if !known {
                    self.hero_loadouts.remove(id);
                    self.cosmetics_revision = cosmetics;
                }
                if order.kind == Kind::Nightfall {
                    c.finishes.entry(id.into()).or_default().insert("nightfall".into());
                    let look = HeroAppearance { skin:"nightfall".into(), body:"#342965".into(),
                        finish:"metallic".into(), metallic:0.56, rim_color:"#dba763".into(),
                        ..Default::default() };
                    if known { c.parked.entry(id.into()).or_default().insert(order.number,look); }
                    else { self.hero_loadouts.insert(id.into(),look); }
                }
            }
        }
        c.spent = spent;
        c.last = Some(order.clone());
        self.cash = cash;
        self.garage_revision = revision;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order(p:&Progression, kind:Kind, number:u32, avb:u64, veyrite:u64) -> Order {
        Order { kind, vehicle:"supra".into(), number, avb, veyrite,
            revision:p.garage_revision, cosmetics:p.cosmetics_revision }
    }

    #[test]
    fn regional_work_fleet_purchases_are_separate_base_titles() {
        let mut p = Progression::default();
        let trucks = [
            ("review-f450-platinum", 16_000),
            ("review-cars3-2021-ram-1500-trx", 28_000),
            ("review-colorado-z71", 8_000),
            ("review-silverado-centennial", 16_000),
            ("review-f150-raptor-crew", 28_000),
            ("review-lightbody-85", 8_000),
            ("review-valley-32", 16_000),
            ("review-tactical-44", 28_000),
            ("review-s730-2016", 28_000),
            ("review-vito-ambulance", 16_000),
            ("review-shvan-92", 8_000),
        ];
        p.cash = trucks.iter().map(|(_, price)| *price).sum();
        for (id, price) in trucks {
            assert!(!p.garage_vehicles().contains(id));
            let mut buy = order(&p, Kind::Buy, 1, price, 0);
            buy.vehicle = id.into();
            let mut free = buy.clone();
            free.avb = 0;
            assert!(p.garage_order(&free).is_err());
            assert!(p.garage_order(&buy).unwrap());
            p = serde_json::from_value(json!(p)).unwrap();
            assert!(!p.garage_order(&buy).unwrap());
            assert_eq!(p.collection.counts[id], 1);
            assert!(p.garage_vehicles().contains(id));
        }
        assert_eq!(p.cash, 0);
        assert_eq!(p.collection.counts.len(), trucks.len());
        assert!(!p.garage_vehicles().contains("review-w09-trx-recovery"));
        assert!(!p.garage_vehicles().contains("review-cars3-ford-f-150-raptor"));
        assert!(!p.garage_vehicles().contains(crate::emergency_vehicle::AMBULANCE_ID));
    }

    #[test]
    fn copies_survive_saves_and_never_spend_on_retry() {
        let mut p:Progression = serde_json::from_value(json!({
            "cash":56000, "credits":31, "default_hero":"supra",
            "hero_loadouts":{"supra":{"body":"#630618","plateText":"COAST","trailKit":"baja"}}
        })).unwrap();
        let purchase = order(&p,Kind::Buy,2,28000,0);
        let mut forged = purchase.clone();
        forged.avb = 1;
        assert!(p.garage_order(&forged).is_err());
        assert!(p.garage_order(&purchase).unwrap());
        assert!(!p.garage_order(&purchase).unwrap());
        assert_eq!(p.cash,28000);
        assert_eq!(p.hero_loadouts["supra"].body,"#630618");
        assert!(p.garage_order(&order(&p,Kind::Buy,3,28000,0)).unwrap());
        assert!(p.garage_order(&order(&p,Kind::Buy,4,28000,0)).is_err());
        assert!(p.garage_order(&order(&p,Kind::Select,2,0,0)).unwrap());
        assert!(!p.hero_loadouts.contains_key("supra"));
        assert!(!p.collection.check_save("supra",None));
        assert!(!p.collection.check_save("supra",Some(&json!(1))));
        assert!(p.collection.check_save("supra",Some(&json!(2))));
        p.hero_loadouts.insert("supra".into(),HeroAppearance {body:"#106060".into(),..Default::default()});
        let mut p:Progression = serde_json::from_value(json!(p)).unwrap();
        assert!(p.garage_order(&purchase).is_err());
        assert!(p.garage_order(&order(&p,Kind::Select,1,0,0)).unwrap());
        let first = &p.hero_loadouts["supra"];
        assert_eq!((&first.body[..],&first.plate_text[..],&first.trail_kit[..]),("#630618","COAST","baja"));
        assert!(p.garage_order(&order(&p,Kind::Select,2,0,0)).unwrap());
        assert_eq!(p.hero_loadouts["supra"].body,"#106060");
        assert_eq!((p.cash,p.credits,p.collection.counts["supra"]),(0,31,3));
    }

    #[test]
    fn rare_paint_is_chassis_bound_and_edition_adds_a_separate_car() {
        let mut p:Progression = serde_json::from_value(json!({
            "default_hero":"supra","cash":500,"driving_jobs":{"diagnostic_done":true,"lap_done":true,"gig":"racing"}
        })).unwrap();
        assert!(p.garage_order(&order(&p,Kind::Nightfall,2,0,3)).is_err());
        assert!(p.garage_order(&order(&p,Kind::Tideglass,1,0,1)).unwrap());
        assert!(p.collection.allows("supra","tideglass") && !p.collection.allows("brz","tideglass"));
        assert!(p.garage_order(&order(&p,Kind::Tideglass,1,0,1)).is_err());
        p.harbor_delivery.receipt=Some(crate::harbor_delivery::Receipt{
            key:crate::harbor_delivery::REWARD_KEY.into(),attempt:"a".into(),world_id:5,
            generation:1,revision:"old".into(),amount:500,committed_at:42});
        assert!(crate::rookie_cup::award(&mut p,"cup",50000,25).is_some());
        let bundle = order(&p,Kind::Nightfall,2,0,3);
        assert!(p.garage_order(&bundle).unwrap());
        let mut p:Progression=serde_json::from_value(json!(p)).unwrap();
        assert!(!p.garage_order(&bundle).unwrap());
        assert_eq!(p.collection_view()["veyrite"],0);
        assert_eq!(p.collection.active("supra"),1);
        assert!(p.garage_order(&order(&p,Kind::Select,2,0,0)).unwrap());
        assert_eq!(p.hero_loadouts["supra"].skin,"nightfall");
        assert_eq!(p.cash,700);
    }
}
