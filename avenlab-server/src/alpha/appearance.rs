//! Small authoritative loadout payload. Rare skins stay entitlement-gated;
//! editable alpha paint is separate from future paid bundles and emotes.
use serde::{Serialize, Deserialize};
use std::collections::BTreeMap;

// Free garage designs use stable IDs. They never grant an owned skin or
// allow a client to choose an asset URL for another player's renderer.
const GARAGE_WRAPS: &[&str] = &[
    "catrina-de-oro", "pixel-crush", "heaven-sent", "midnight-vow",
    "kitsune-fire", "siren-song", "velvet-bite", "rodeo-rose",
    "hellcat-grin", "arctic-wink", "panthera", "frost-kiss",
    "lone-wolf", "jade-dynasty", "el-vaquero", "fallen-halo",
    "sakura-rush", "cherry-bomb", "overboost", "velvet-monarch",
    "madrina-de-terciopelo", "charro-de-plata", "charra-carmesi", "madrina-del-sol",
    "catrina-monarca", "charro-de-animas", "xolo-guardian", "calavera-de-azucar",
    "jaguar-alado", "ajolote-rosa", "venado-azul", "serpiente-emplumada",
];
const RIM_STYLES: &[&str] = &["factory", "five", "mesh", "eight", "turbine", "wire", "bead"];
const HOOD_MODELS: &[&str] = &[
    "camaro", "brz", "ae86", "skyline34", "supra", "supra-1998",
    "cx30", "fortuner", "landcruiser", "sierra",
];
const PANEL_ART: &[&str] = &[
    "factory", "rally", "center", "stinger", "heritage", "velvet-bite", "lone-wolf", "charro-de-plata",
];

const PLATE_MODELS: &[&str] = &[
    "ae86", "brz", "camaro", "charger70", "cx30", "enforcer", "fortuner", "interceptor",
    "landcruiser", "mini", "sierra", "skyline34", "supra", "supra-1998", "timecar",
];

fn is_brz_base(value: &str) -> bool {
    value == "brz"
}

fn is_stock_kit(value: &str) -> bool {
    value == "stock"
}

fn is_factory(value: &str) -> bool {
    value == "factory"
}

fn is_color(value: &str) -> bool {
    is_factory(value) || (value.len() == 7 && value.starts_with('#')
        && value[1..].bytes().all(|b| b.is_ascii_hexdigit()))
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Wheel {
    rim: String,
    tire: String,
    tread: String,
    finish: String,
    wall: String,
    face: String,
    lip: String,
    hardware: String,
    rim_width: u8,
    tire_width: u8,
}

impl Wheel {
    fn valid(&self) -> bool {
        matches!(self.rim.as_str(), "stock" | "brz" | "ae86" | "camaro" | "cx30" | "charger70"
            | "mini" | "skyline34" | "enforcer" | "interceptor" | "sierra" | "supra"
            | "wire" | "aero" | "trident" | "rally" | "mesh" | "turbine" | "steel")
        && matches!(self.tire.as_str(), "stock" | "brz" | "ae86" | "cx30")
        && matches!(self.tread.as_str(), "donor" | "street" | "sport" | "tour" | "rain"
            | "semi" | "slick" | "at" | "mud" | "snow")
        && matches!(self.finish.as_str(), "cut" | "gloss" | "satin" | "chrome")
        && matches!(self.wall.as_str(), "black" | "white" | "red" | "gold")
        && [&self.face, &self.lip, &self.hardware].iter().all(|s| !is_factory(s) && is_color(s))
        && [self.rim_width, self.tire_width].iter().all(|n| (75..=125).contains(n) && n % 5 == 0)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WheelSet {
    front: Wheel,
    rear: Wheel,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct HeroAppearance {
    pub body: String,
    pub finish: String,
    pub metallic: f32,
    pub seats: String,
    pub skin: String,
    #[serde(skip_serializing_if = "is_factory")]
    pub wrap: String,
    #[serde(rename = "wrapCrop", skip_serializing_if = "is_factory")]
    pub wrap_crop: String,
    #[serde(rename = "hoodCrop", skip_serializing_if = "is_factory")]
    pub hood_crop: String,
    #[serde(rename = "trunkCrop", skip_serializing_if = "is_factory")]
    pub trunk_crop: String,
    #[serde(rename = "rimStyle", skip_serializing_if = "is_factory")]
    pub rim_style: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wheels: Option<Box<WheelSet>>,
    #[serde(rename = "rimColor", skip_serializing_if = "is_factory")]
    pub rim_color: String,
    #[serde(rename = "hoodColor", skip_serializing_if = "is_factory")]
    pub hood_color: String,
    #[serde(rename = "trunkColor", skip_serializing_if = "is_factory")]
    pub trunk_color: String,
    #[serde(rename = "hoodAccent", skip_serializing_if = "is_factory")]
    pub hood_accent: String,
    #[serde(rename = "trunkAccent", skip_serializing_if = "is_factory")]
    pub trunk_accent: String,
    #[serde(rename = "hoodArt", skip_serializing_if = "is_factory")]
    pub hood_art: String,
    #[serde(rename = "hoodShell", skip_serializing_if = "is_factory")]
    pub hood_shell: String,
    #[serde(rename = "hoodVents", skip_serializing_if = "is_factory")]
    pub hood_vents: String,
    #[serde(skip_serializing_if = "is_factory")]
    pub spoiler: String,
    #[serde(rename = "frontBumper", skip_serializing_if = "is_factory")]
    pub front_bumper: String,
    #[serde(rename = "rearBumper", skip_serializing_if = "is_factory")]
    pub rear_bumper: String,
    #[serde(skip_serializing_if = "is_factory")]
    pub exhaust: String,
    #[serde(rename = "trunkArt", skip_serializing_if = "is_factory")]
    pub trunk_art: String,
    #[serde(rename = "trunkProp", skip_serializing_if = "is_factory")]
    pub trunk_prop: String,
    #[serde(rename = "trailKit", skip_serializing_if = "is_factory")]
    pub trail_kit: String,
    #[serde(skip_serializing_if = "is_brz_base")]
    pub coast_base: String,
    #[serde(skip_serializing_if = "is_stock_kit")]
    pub coast_kit: String,
    // Independent cosmetic replacements. The chassis and performance
    // settings always come from the existing AE86 hero.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub ae86_parts: BTreeMap<String, String>,
    #[serde(rename = "plateText", skip_serializing_if = "String::is_empty")]
    pub plate_text: String,
    #[serde(rename = "plateColor", skip_serializing_if = "is_factory")]
    pub plate_color: String,
    #[serde(rename = "plateInk", skip_serializing_if = "is_factory")]
    pub plate_ink: String,
    #[serde(rename = "leftDoorColor", skip_serializing_if = "is_factory")]
    pub left_door_color: String,
    #[serde(rename = "rightDoorColor", skip_serializing_if = "is_factory")]
    pub right_door_color: String,
    #[serde(rename = "frontBumperColor", skip_serializing_if = "is_factory")]
    pub front_bumper_color: String,
    #[serde(rename = "rearBumperColor", skip_serializing_if = "is_factory")]
    pub rear_bumper_color: String,
    #[serde(rename = "mirrorCapsColor", skip_serializing_if = "is_factory")]
    pub mirror_caps_color: String,
    #[serde(rename = "spoilerColor", skip_serializing_if = "is_factory")]
    pub spoiler_color: String,
    #[serde(rename = "roofColor", skip_serializing_if = "is_factory")]
    pub roof_color: String,
    #[serde(rename = "roofStyle", skip_serializing_if = "is_factory")]
    pub roof_style: String,
}
impl Default for HeroAppearance {
    fn default() -> Self {
        Self {
            body: "factory".into(), finish: "gloss".into(), metallic: 0.42,
            seats: "factory".into(), skin: "factory".into(), wrap: "factory".into(),
            wheels: None,
            rim_style: "factory".into(), rim_color: "factory".into(),
            hood_color: "factory".into(), trunk_color: "factory".into(),
            hood_accent: "factory".into(), trunk_accent: "factory".into(),
            wrap_crop: "factory".into(), hood_crop: "factory".into(), trunk_crop: "factory".into(),
            spoiler: "factory".into(), exhaust: "factory".into(),
            front_bumper: "factory".into(), rear_bumper: "factory".into(),
            hood_shell: "factory".into(), hood_vents: "factory".into(),
            hood_art: "factory".into(), trunk_art: "factory".into(),
            trunk_prop: "factory".into(),
            trail_kit: "factory".into(),
            coast_base: "brz".into(),
            coast_kit: "stock".into(),
            ae86_parts: BTreeMap::new(),
            plate_text: String::new(), plate_color: "factory".into(), plate_ink: "factory".into(),
            left_door_color: "factory".into(), right_door_color: "factory".into(),
            front_bumper_color: "factory".into(), rear_bumper_color: "factory".into(),
            mirror_caps_color: "factory".into(), spoiler_color: "factory".into(), roof_color: "factory".into(),
            roof_style: "factory".into(),
        }
    }
}
impl HeroAppearance {
    // Server-owned saved profile only. Keep the same factory-relative
    // ceiling as the road tuning budget, even with gearing and aero fitted.
    pub fn wing_speed(&self, vehicle: &str, stock: f32, tuned: f32) -> f32 {
        let gain = match (vehicle, self.spoiler.as_str()) {
            ("brz" | "camaro", "sport") => 0.005,
            ("brz" | "camaro", "track") => 0.01,
            _ => return tuned,
        };
        tuned.max((tuned + stock * gain).min(stock * 1.2))
    }

    pub fn validate(&self, vehicle: &str, owned: &std::collections::BTreeSet<String>) -> Result<(),String> {
        if self.ae86_parts.iter().any(|(slot, donor)| vehicle != "ae86" || !matches!(
            (slot.as_str(), donor.as_str()),
            ("wing" | "skirts" | "arches", "pandem") | ("fogs" | "hood", "mesa")
        )) {
            return Err("Choose parts that fit the AE86.".into());
        }
        if self.trail_kit != "factory"
            && (!HOOD_MODELS.contains(&vehicle)
                || !matches!(self.trail_kit.as_str(), "rally" | "baja")
                || self.ae86_parts.contains_key("hood"))
        {
            return Err("Choose trail equipment that fits this hood.".into());
        }
        if !matches!((vehicle, self.coast_base.as_str()), (_, "brz") | ("brz", "gt86" | "frs"))
            || !matches!((vehicle, self.coast_kit.as_str()), (_, "stock") | ("brz", "v1" | "v2")) {
            return Err("Choose a compatible Coast 86 body and kit.".into());
        }
        if !matches!((vehicle, self.roof_style.as_str()),
            (_, "factory") | ("camaro", "solid") | ("sierra", "single-cab")) {
            return Err("Choose a roof that fits this vehicle.".into());
        }
        let full_kit = matches!(vehicle, "brz" | "camaro");
        let bumpers = full_kit || vehicle == "supra-1998";
        for (choice, supported) in [(&self.spoiler, full_kit), (&self.exhaust, full_kit),
            (&self.front_bumper, bumpers), (&self.rear_bumper, bumpers)] {
            if !is_factory(choice) && (!supported || !matches!(choice.as_str(), "sport" | "track")) {
                return Err("Choose a compatible body kit part.".into());
            }
        }
        if !matches!(self.hood_shell.as_str(), "factory" | "cowl" | "power")
            || !matches!(self.hood_vents.as_str(), "factory" | "louvers" | "extractors")
            || ((!is_factory(&self.hood_shell) || !is_factory(&self.hood_vents))
                && !HOOD_MODELS.contains(&vehicle)) {
            return Err("Choose a compatible hood and vent set.".into());
        }
        if !is_color(&self.body) { return Err("Choose a valid body color.".into()); }
        if !is_factory(&self.wrap) && !GARAGE_WRAPS.contains(&self.wrap.as_str()) {
            return Err("Choose a known garage wrap.".into());
        }
        if let Some(set) = &self.wheels {
            let widths = [set.front.rim_width, set.front.tire_width, set.rear.rim_width, set.rear.tire_width];
            let range = match vehicle {
                "skyline34" | "supra" | "timecar" | "interceptor" => 75..=100,
                "enforcer" => 95..=120,
                _ => 75..=125,
            };
            if widths.iter().any(|width| !range.contains(width))
                || !matches!(vehicle, "brz" | "camaro" | "mini" | "charger70" | "ae86"
                | "cx30" | "sierra" | "fortuner" | "landcruiser"
                | "skyline34" | "supra" | "timecar" | "enforcer" | "interceptor")
                || (vehicle == "sierra" && set.rear.tire_width > 120)
                || !set.front.valid() || !set.rear.valid() {
                return Err("Choose compatible wheels for both axles.".into());
            }
        }
        if !RIM_STYLES.contains(&self.rim_style.as_str()) {
            return Err("Choose a known rim style.".into());
        }
        if !is_color(&self.rim_color) { return Err("Choose a valid rim color.".into()); }
        if !is_color(&self.hood_color) || !is_color(&self.hood_accent)
            || !is_color(&self.trunk_color) || !is_color(&self.trunk_accent) {
            return Err("Choose a valid hood or trunk color.".into());
        }
        for (art, crop) in [(&self.wrap, &self.wrap_crop), (&self.hood_art, &self.hood_crop),
                            (&self.trunk_art, &self.trunk_crop)] {
            if !is_factory(crop) && (!GARAGE_WRAPS.contains(&art.as_str())
                || !matches!(crop.as_str(), "centerpiece" | "portrait" | "circle" | "diamond")) {
                return Err("Choose a valid artwork crop.".into());
            }
        }
        let known = |id: &str| PANEL_ART.contains(&id) || GARAGE_WRAPS.contains(&id)
            || (vehicle == "camaro" && id == "spear");
        if !known(&self.hood_art) || !known(&self.trunk_art) {
            return Err("Choose a known hood or trunk design.".into());
        }
        if self.plate_text.len() > 8 || self.plate_text.trim() != self.plate_text
            || !self.plate_text.bytes().all(|b| matches!(b, b'A'..=b'Z' | b'0'..=b'9' | b' ' | b'-')) {
            return Err("Use up to eight uppercase letters, numbers, spaces or hyphens.".into());
        }
        if !is_color(&self.plate_color) || !is_color(&self.plate_ink) {
            return Err("Choose valid license plate colors.".into());
        }
        if (!self.plate_text.is_empty() || !is_factory(&self.plate_color) || !is_factory(&self.plate_ink))
            && !PLATE_MODELS.contains(&vehicle) {
            return Err("This vehicle has no customizable license plate.".into());
        }
        let parts = [
            &self.left_door_color, &self.right_door_color, &self.front_bumper_color,
            &self.rear_bumper_color, &self.mirror_caps_color, &self.spoiler_color, &self.roof_color,
        ];
        if parts.iter().any(|color| !is_color(color)) {
            return Err("Choose a valid part color.".into());
        }
        if (parts.iter().any(|color| !is_factory(color)) && !matches!(vehicle, "brz" | "camaro" | "supra-1998"))
            || (!is_factory(&self.spoiler_color) && vehicle != "brz") {
            return Err("This vehicle does not have that paintable part.".into());
        }
        // Cosmetic only. Use the chassis resolved from the hero policy, never a client-supplied model.
        if !matches!((vehicle, self.trunk_prop.as_str()), (_, "factory") | ("brz", "blue-bottle")) {
            return Err("Choose a trunk prop that fits this vehicle.".into());
        }
        // Accept the legacy keys in saves and clients that predate named finishes.
        if !matches!(self.finish.as_str(), "factory" | "gloss" | "satin" | "matte" | "high-gloss" | "metallic" | "frs" | "soft")
            || !matches!(self.seats.as_str(), "factory" | "black" | "red") { return Err("Unknown appearance option.".into()); }
        if !self.metallic.is_finite() || !(0.0..=1.0).contains(&self.metallic) { return Err("Metallic finish must be between 0 and 1.".into()); }
        if !owned.contains(&self.skin) { return Err("This skin is locked.".into()); }
        Ok(())
    }
}
#[cfg(test)]
mod tests {
 use super::*;
 use serde_json::json;

 #[test]
 fn spear_is_valid_on_either_panel_only_for_the_camaro() {
     let owned = std::collections::BTreeSet::from(["factory".to_owned()]);
     let style: HeroAppearance = serde_json::from_value(json!({
         "body":"#f6f5ef", "hoodArt":"spear", "hoodAccent":"#c51226"
     })).unwrap();
     style.validate("camaro", &owned).unwrap();
     assert!(style.validate("brz", &owned).is_err());
     let wire = json!(&style);
     assert_eq!(wire["hoodArt"], "spear");
     assert!(wire.get("trunkArt").is_none());
     assert_eq!(serde_json::from_value::<HeroAppearance>(wire).unwrap(), style);
     let trunk: HeroAppearance = serde_json::from_value(json!({"trunkArt":"spear"})).unwrap();
     trunk.validate("camaro", &owned).unwrap();
     assert!(trunk.validate("brz", &owned).is_err());
     let paired: HeroAppearance = serde_json::from_value(json!({
         "body":"#f6f5ef", "hoodArt":"spear", "hoodAccent":"#c51226",
         "trunkArt":"spear", "trunkAccent":"#c51226"
     })).unwrap();
     paired.validate("camaro", &owned).unwrap();
     assert_eq!(serde_json::from_value::<HeroAppearance>(json!(&paired)).unwrap(), paired);
 }

 #[test]
 fn camaro_solid_roof_is_independent_of_paint_and_omitted_at_stock() {
     let owned = std::collections::BTreeSet::from(["factory".to_owned()]);
     let mut style: HeroAppearance = serde_json::from_value(json!({
         "body":"#f6f5ef", "hoodArt":"rally", "trunkArt":"rally",
         "hoodAccent":"#c51226", "trunkAccent":"#c51226", "roofStyle":"solid"
     })).unwrap();
     assert!(style.validate("camaro", &owned).is_ok());
     assert!(style.validate("brz", &owned).is_err());
     assert_eq!(serde_json::from_value::<HeroAppearance>(json!(&style)).unwrap(), style);
     style.roof_style = "unknown".into();
     assert!(style.validate("camaro", &owned).is_err());
     style.roof_style = "factory".into();
     let wire = json!(&style);
     assert!(wire.get("roofStyle").is_none());
     assert_eq!(wire["hoodArt"], "rally");
     assert_eq!(serde_json::from_value::<HeroAppearance>(wire).unwrap(), style);
 }

 #[test]
 fn sierra_cab_is_optional_and_independent_of_trail_equipment() {
     let owned = std::collections::BTreeSet::from(["factory".to_owned()]);
     for kit in ["factory", "rally", "baja"] {
         let mut style: HeroAppearance = serde_json::from_value(json!({"trailKit": kit})).unwrap();
         style.validate("sierra", &owned).unwrap();
         assert_eq!(style.roof_style, "factory");
         let crew = json!(&style);
         assert!(crew.get("roofStyle").is_none());
         style.roof_style = "single-cab".into();
         style.validate("sierra", &owned).unwrap();
         for other in ["camaro", "brz", "review-sierra-2500-hd-double-cab"] {
             assert!(style.validate(other, &owned).is_err());
         }
         let wire = json!(&style);
         assert_eq!(wire["roofStyle"], "single-cab");
         assert_eq!(serde_json::from_value::<HeroAppearance>(wire).unwrap(), style);
         style.roof_style = "factory".into();
         assert_eq!(json!(&style), crew);
         style.roof_style = "solid".into();
         assert!(style.validate("sierra", &owned).is_err());
     }
 }

 #[test]
 fn ae86_parts_are_independent_cosmetics_and_stock_stays_compatible() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     let slots = [("wing", "pandem"), ("skirts", "pandem"), ("arches", "pandem"),
                  ("fogs", "mesa"), ("hood", "mesa")];
     for mask in 0..(1 << slots.len()) {
         let mut style = HeroAppearance::default();
         for (i, &(slot, donor)) in slots.iter().enumerate() {
             if mask & (1 << i) != 0 {
                 style.ae86_parts.insert(slot.into(), donor.into());
             }
         }
         assert!(style.validate("ae86", &owned).is_ok());
         assert_eq!(style.validate("brz", &owned).is_ok(), mask == 0);
         assert_eq!(style.wing_speed("ae86", 60.0, 61.0), 61.0);
         let wire = json!(&style);
         assert_eq!(wire.get("ae86_parts").is_none(), mask == 0);
         assert_eq!(serde_json::from_value::<HeroAppearance>(wire).unwrap(), style);
     }
 }

 #[test]
 fn trail_hardware_checks_vehicle_and_survives_body_swaps() {
     let owned = std::collections::BTreeSet::from(["factory".to_owned()]);
     assert!(json!(HeroAppearance::default()).get("trailKit").is_none());
     for kit in ["rally", "baja"] {
         let mut look = HeroAppearance { trail_kit: kit.into(), ..Default::default() };
         assert_eq!(json!(&look)["trailKit"], kit);
         assert_eq!(serde_json::from_value::<HeroAppearance>(json!(&look)).unwrap(), look);
         for &model in HOOD_MODELS {
             assert!(look.validate(model, &owned).is_ok(), "{model}");
         }
         assert!(look.validate("timecar", &owned).is_err());
         look.coast_base = "frs".into();
         assert!(look.validate("brz", &owned).is_ok());
         look.trail_kit = "unknown".into();
         assert!(look.validate("brz", &owned).is_err());
     }
 }

 #[test]
 fn coast_choices_are_cosmetic_brz_only_and_omitted_at_stock() {
     let owned = std::collections::BTreeSet::from(["factory".to_owned()]);
     for base in ["brz", "gt86", "frs"] {
         for kit in ["stock", "v1", "v2"] {
             let look = HeroAppearance { coast_base: base.into(), coast_kit: kit.into(), ..Default::default() };
             let wire = json!(&look);
             assert_eq!(wire.get("coast_base").is_none(), base == "brz");
             assert_eq!(wire.get("coast_kit").is_none(), kit == "stock");
             assert_eq!(serde_json::from_value::<HeroAppearance>(wire).unwrap(), look);
             assert!(look.validate("brz", &owned).is_ok());
             assert_eq!(look.wing_speed("brz", 62.0, 62.0), 62.0);
             for other in ["ae86", "camaro", "gt86", "frs", "stage-coast-86-v1", "stage-coast-86-v2"] {
                 assert_eq!(look.validate(other, &owned).is_ok(), base == "brz" && kit == "stock");
             }
         }
     }
 }

 #[test]
 fn saved_wings_respect_road_budget_and_stock_restoration() {
     for (vehicle, stock) in [("brz",62.0_f32),("camaro",65.0)] {
         for (choice, fraction) in [("factory",0.0_f32),("sport",0.005),("track",0.01),("unknown",0.0)] {
             let a = HeroAppearance { spoiler: choice.into(), ..Default::default() };
             assert!((a.wing_speed(vehicle,stock,stock) - stock*(1.0+fraction)).abs()<0.0001);
             assert_eq!(a.wing_speed("supra-1998",stock,stock),stock);
             assert_eq!(a.wing_speed(vehicle,stock,stock*1.2),stock*1.2);
             assert_eq!(a.wing_speed(vehicle,stock,stock*1.3),stock*1.3);
             let tuned = stock * 1.198;
             assert_eq!(a.wing_speed(vehicle,stock,tuned),if fraction>0.0 { stock*1.2 } else { tuned });
         }
     }
 }

 #[test]
 fn body_kit_slots_are_vehicle_specific_and_restore_to_stock() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for key in ["spoiler","exhaust","frontBumper","rearBumper"] {
         for style in ["factory","sport","track","invalid"] {
             let a: HeroAppearance = serde_json::from_value(json!({(key):style})).unwrap();
             for car in ["brz","camaro","supra-1998","mini"] {
                 let fit = car=="brz" || car=="camaro" || (car=="supra-1998" && key.ends_with("Bumper"));
                 assert_eq!(a.validate(car,&owned).is_ok(),style=="factory" || (fit && style!="invalid"));
             }
             let value=serde_json::to_value(a).unwrap();
             assert_eq!(value.get(key).is_none(),style=="factory");
         }
     }
 }

 #[test]
 fn hood_fitments_save_independently() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for shell in ["factory", "cowl", "power"] {
         for vents in ["factory", "louvers", "extractors"] {
             let value = json!({"hoodShell":shell,"hoodVents":vents,"hoodArt":"rally","hoodAccent":"#c51226"});
             let a: HeroAppearance = serde_json::from_value(value).unwrap();
             for model in HOOD_MODELS { a.validate(model, &owned).unwrap(); }
             let saved = serde_json::to_value(&a).unwrap();
             assert_eq!(saved.get("hoodShell").is_some(), shell != "factory");
             assert_eq!(saved.get("hoodVents").is_some(), vents != "factory");
             assert_eq!(a.validate("mini", &owned).is_ok(), shell=="factory" && vents=="factory");
         }
     }
     for invalid in [json!({"hoodShell":"louvers"}),json!({"hoodVents":"cowl"})] {
         let a: HeroAppearance = serde_json::from_value(invalid).unwrap();
         assert!(a.validate("camaro", &owned).is_err());
     }
 }

 #[test]
 fn custom_wheels_require_a_complete_supported_pair() {
     let wheel = json!({"rim":"mesh","tire":"brz","tread":"rain","finish":"cut","wall":"red",
         "face":"#EE3311","lip":"#eeeedd","hardware":"#112233","rimWidth":95,"tireWidth":100});
     let mut value = json!({"wheels":{"front":wheel,"rear":wheel}});
     value["wheels"]["rear"]["rim"] = json!("steel");
     let style: HeroAppearance = serde_json::from_value(value.clone()).unwrap();
     assert!(style.validate("brz", &Default::default()).is_err());
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for car in ["brz","mini","charger70","camaro","ae86","cx30","sierra","fortuner","landcruiser","skyline34","supra","timecar","enforcer","interceptor"] {
         style.validate(car, &owned).unwrap();
     }
     let mut truck = value.clone();
     truck["wheels"]["front"]["tireWidth"] = json!(125);
     for width in [120, 125] {
         truck["wheels"]["rear"]["tireWidth"] = json!(width);
         let appearance: HeroAppearance = serde_json::from_value(truck.clone()).unwrap();
         assert_eq!(appearance.validate("sierra", &owned).is_ok(), width == 120);
         appearance.validate("cx30", &owned).unwrap();
         for car in ["skyline34","supra","timecar","enforcer","interceptor"] {
             assert!(appearance.validate(car, &owned).is_err());
         }
     }
     assert!(style.validate("boat", &owned).is_err());
     assert_eq!(serde_json::to_value(style).unwrap()["wheels"], value["wheels"]);
     for (key, bad) in [("rimWidth",json!(76)),("tireWidth",json!(130)),("lip",json!("factory")),
                        ("rim",json!("unknown")),("tread",json!("invalid"))] {
         let mut payload = value.clone();
         payload["wheels"]["rear"][key] = bad;
         let style: HeroAppearance = serde_json::from_value(payload).unwrap();
         assert!(style.validate("brz", &owned).is_err());
     }
     value["wheels"]["rear"] = json!(null);
     assert!(serde_json::from_value::<HeroAppearance>(value).is_err());
 }

 #[test]
 fn legacy_appearances_default_new_slots_without_changing_the_wire_shape() {
     let old = json!({"body":"#E2bE24","finish":"satin","metallic":0.5,"seats":"black","skin":"factory"});
     let appearance: HeroAppearance = serde_json::from_value(old.clone()).unwrap();
     assert_eq!(appearance.wrap, "factory");
     assert_eq!(appearance.rim_style, "factory");
     assert_eq!(appearance.rim_color, "factory");
     assert_eq!(appearance.trunk_prop, "factory");
     assert_eq!(json!(appearance), old);
     assert!(serde_json::from_value::<HeroAppearance>(json!({"rimColor":22})).is_err());
     assert!(serde_json::from_value::<HeroAppearance>(json!({"unknownSlot":"new"})).is_err());
 }

 #[test]
 fn plate_and_part_paint_use_the_resolved_vehicle_and_reject_invalid_values() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     let valid = |vehicle, value| serde_json::from_value::<HeroAppearance>(value)
         .is_ok_and(|a| a.validate(vehicle, &owned).is_ok());
     let plate = json!({"plateText":"FR-S 086", "plateColor":"#151519", "plateInk":"#FFD45a"});
     for vehicle in PLATE_MODELS {
         assert!(valid(vehicle, plate.clone()));
     }
     for vehicle in ["tank", "louisiana", "unknown"] {
         assert!(!valid(vehicle, plate.clone()));
         assert!(!valid(vehicle, json!({"plateColor":"#ffffff"})));
     }
     for text in ["123456789", "av", "A<BR>", "🏁", "  ", " TRAIL", "END ", "A\nB"] {
         assert!(!valid("brz", json!({"plateText":text})), "{text:?}");
     }
     assert!(!valid("camaro", json!({"plateText":123})));
     for key in ["plateColor", "plateInk", "leftDoorColor", "rightDoorColor", "frontBumperColor",
                 "rearBumperColor", "mirrorCapsColor", "spoilerColor", "roofColor"] {
         for bad in [json!("#ffffff00"), json!("red"), json!("#xyz123"), json!(true)] {
             assert!(!valid("brz", json!({(key):bad})));
         }
         let paint = json!({(key):"#334455"});
         assert!(valid("brz", paint.clone()));
         assert_eq!(valid("camaro", paint.clone()), key != "spoilerColor");
         assert_eq!(valid("supra-1998", paint.clone()), key != "spoilerColor");
         assert_eq!(valid("mini", paint), key.starts_with("plate"));
     }
 }

 #[test]
 fn panel_colors_and_art_round_trip_and_factory_slots_are_omitted() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for &hood in PANEL_ART {
         for &trunk in PANEL_ART {
             let appearance: HeroAppearance = serde_json::from_value(json!({
                 "hoodColor":"#A1b2c3", "trunkColor":"#123456",
                 "hoodAccent":"#ffffff", "trunkAccent":"#000000",
                 "hoodArt":hood, "trunkArt":trunk, "wrap":"pixel-crush"
             })).unwrap();
             appearance.validate("camaro", &owned).unwrap();
             assert_eq!(appearance.hood_art, hood);
             assert_eq!(appearance.trunk_art, trunk);
             let saved = json!(appearance);
             assert_eq!(saved["hoodColor"], "#A1b2c3");
             assert_eq!(saved["trunkColor"], "#123456");
             assert_eq!(saved["hoodAccent"], "#ffffff");
             assert_eq!(saved["trunkAccent"], "#000000");
             assert_eq!(saved["wrap"], "pixel-crush");
             assert_eq!(saved.get("hoodArt").is_none(), hood == "factory");
             assert_eq!(saved.get("trunkArt").is_none(), trunk == "factory");
             assert_eq!(serde_json::from_value::<HeroAppearance>(saved).unwrap(), appearance);
         }
     }
 }

 #[test]
 fn illustration_crops_are_independent_and_require_catalog_art() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     let mut a: HeroAppearance = serde_json::from_value(json!({
         "wrap":"rodeo-rose", "wrapCrop":"portrait", "hoodArt":"pixel-crush", "hoodCrop":"circle",
         "trunkArt":"panthera", "trunkCrop":"diamond"
     })).unwrap();
     assert!(a.validate("brz",&owned).is_ok());
     assert_eq!(serde_json::to_value(&a).unwrap()["hoodCrop"],"circle");
     a.hood_crop = "unknown".into();
     assert!(a.validate("brz",&owned).is_err());
     a.hood_crop = "centerpiece".into();
     a.hood_art = "rally".into();
     assert!(a.validate("brz",&owned).is_err());
 }

 #[test]
 fn panel_slots_reject_invalid_colors_types_and_unlisted_art() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for key in ["hoodColor", "trunkColor", "hoodAccent", "trunkAccent", "hoodArt", "trunkArt"] {
         assert!(serde_json::from_value::<HeroAppearance>(json!({(key):42})).is_err());
         let invalid = if key.ends_with("Art") {
             ["unknown-art", "https://invalid.example/image", "#aabbcc"]
         } else {
             ["#abc", "#00ff0g", "112233"]
         };
         for value in invalid {
             let a: HeroAppearance = serde_json::from_value(json!({(key):value})).unwrap();
             assert!(a.validate("camaro", &owned).is_err(), "{key} accepted {value}");
         }
     }
 }

 #[test]
 fn wraps_rim_styles_and_colors_round_trip_separately_and_keep_skin_ownership() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for &wrap in GARAGE_WRAPS {
         for &rim in RIM_STYLES {
             let payload = json!({"body":"#102030","wrap":wrap,"rimStyle":rim,"rimColor":"#aACc73"});
             let a: HeroAppearance = serde_json::from_value(payload).unwrap();
             a.validate("brz", &owned).unwrap();
             assert_eq!(a.wrap, wrap);
             assert_eq!(a.rim_style, rim);
             assert_eq!(a.rim_color, "#aACc73");
             assert_eq!(a.body, "#102030");
             assert_eq!(serde_json::from_value::<HeroAppearance>(json!(a)).unwrap(), a);
         }
     }
     for invalid in [
         json!({"wrap":"https://invalid.example/image"}), json!({"wrap":"made-up"}),
         json!({"rimStyle":"tire"}), json!({"rimColor":"#abcd"}), json!({"rimColor":"#11223x"}),
         json!({"wrap":"pixel-crush","skin":"secret-rare"}),
     ] {
         let a: HeroAppearance = serde_json::from_value(invalid).unwrap();
         assert!(a.validate("brz", &owned).is_err());
     }
 }

 #[test] fn appearance_rejects_unknown_options_and_unowned_rare_skins() {
  let owned=std::collections::BTreeSet::from(["factory".to_string()]);
  let mut a=HeroAppearance::default();a.body="#f4f5f7".into();assert!(a.validate("brz", &owned).is_ok());
  a.skin="secret-rare".into();assert!(a.validate("brz", &owned).is_err());a.skin="factory".into();
  a.body="not-a-color".into();assert!(a.validate("brz", &owned).is_err());
  a.body="factory".into();a.finish="broken".into();assert!(a.validate("brz", &owned).is_err());
  for finish in ["gloss","satin","matte","high-gloss","metallic","frs","soft"] {
      a.finish=finish.into();
      assert!(a.validate("brz", &owned).is_ok());
  }
 }
}
