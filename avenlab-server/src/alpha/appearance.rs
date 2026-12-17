//! Small authoritative loadout payload. Rare skins stay entitlement-gated;
//! editable alpha paint is separate from future paid bundles and emotes.
use serde::{Serialize, Deserialize};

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
const PANEL_ART: &[&str] = &[
    "factory", "rally", "center", "stinger", "heritage", "velvet-bite", "lone-wolf", "charro-de-plata",
];

fn is_factory(value: &str) -> bool {
    value == "factory"
}

fn is_color(value: &str) -> bool {
    is_factory(value) || (value.len() == 7 && value.starts_with('#')
        && value[1..].bytes().all(|b| b.is_ascii_hexdigit()))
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
    #[serde(rename = "rimStyle", skip_serializing_if = "is_factory")]
    pub rim_style: String,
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
    #[serde(rename = "trunkArt", skip_serializing_if = "is_factory")]
    pub trunk_art: String,
    #[serde(rename = "trunkProp", skip_serializing_if = "is_factory")]
    pub trunk_prop: String,
}
impl Default for HeroAppearance {
    fn default() -> Self {
        Self {
            body: "factory".into(), finish: "gloss".into(), metallic: 0.42,
            seats: "factory".into(), skin: "factory".into(), wrap: "factory".into(),
            rim_style: "factory".into(), rim_color: "factory".into(),
            hood_color: "factory".into(), trunk_color: "factory".into(),
            hood_accent: "factory".into(), trunk_accent: "factory".into(),
            hood_art: "factory".into(), trunk_art: "factory".into(),
            trunk_prop: "factory".into(),
        }
    }
}
impl HeroAppearance {
    pub fn validate(&self, vehicle: &str, owned: &std::collections::BTreeSet<String>) -> Result<(),String> {
        if !is_color(&self.body) { return Err("Choose a valid body color.".into()); }
        if !is_factory(&self.wrap) && !GARAGE_WRAPS.contains(&self.wrap.as_str()) {
            return Err("Choose a known garage wrap.".into());
        }
        if !RIM_STYLES.contains(&self.rim_style.as_str()) {
            return Err("Choose a known rim style.".into());
        }
        if !is_color(&self.rim_color) { return Err("Choose a valid rim color.".into()); }
        if !is_color(&self.hood_color) || !is_color(&self.hood_accent)
            || !is_color(&self.trunk_color) || !is_color(&self.trunk_accent) {
            return Err("Choose a valid hood or trunk color.".into());
        }
        if !PANEL_ART.contains(&self.hood_art.as_str()) || !PANEL_ART.contains(&self.trunk_art.as_str()) {
            return Err("Choose a known hood or trunk design.".into());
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
 fn panel_slots_reject_invalid_colors_types_and_unlisted_art() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for key in ["hoodColor", "trunkColor", "hoodAccent", "trunkAccent", "hoodArt", "trunkArt"] {
         assert!(serde_json::from_value::<HeroAppearance>(json!({(key):42})).is_err());
         let invalid = if key.ends_with("Art") {
             ["pixel-crush", "https://invalid.example/image", "#aabbcc"]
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
