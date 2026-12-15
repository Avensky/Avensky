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
}
impl Default for HeroAppearance {
    fn default() -> Self {
        Self {
            body: "factory".into(), finish: "gloss".into(), metallic: 0.42,
            seats: "factory".into(), skin: "factory".into(), wrap: "factory".into(),
            rim_style: "factory".into(), rim_color: "factory".into(),
        }
    }
}
impl HeroAppearance {
    pub fn validate(&self, owned: &std::collections::BTreeSet<String>) -> Result<(),String> {
        if !is_color(&self.body) { return Err("Choose a valid body color.".into()); }
        if !is_factory(&self.wrap) && !GARAGE_WRAPS.contains(&self.wrap.as_str()) {
            return Err("Choose a known garage wrap.".into());
        }
        if !RIM_STYLES.contains(&self.rim_style.as_str()) {
            return Err("Choose a known rim style.".into());
        }
        if !is_color(&self.rim_color) { return Err("Choose a valid rim color.".into()); }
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
     assert_eq!(json!(appearance), old);
     assert!(serde_json::from_value::<HeroAppearance>(json!({"rimColor":22})).is_err());
     assert!(serde_json::from_value::<HeroAppearance>(json!({"unknownSlot":"new"})).is_err());
 }

 #[test]
 fn wraps_rim_styles_and_colors_round_trip_separately_and_keep_skin_ownership() {
     let owned = std::collections::BTreeSet::from(["factory".to_string()]);
     for &wrap in GARAGE_WRAPS {
         for &rim in RIM_STYLES {
             let payload = json!({"body":"#102030","wrap":wrap,"rimStyle":rim,"rimColor":"#aACc73"});
             let a: HeroAppearance = serde_json::from_value(payload).unwrap();
             a.validate(&owned).unwrap();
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
         assert!(a.validate(&owned).is_err());
     }
 }

 #[test] fn appearance_rejects_unknown_options_and_unowned_rare_skins() {
  let owned=std::collections::BTreeSet::from(["factory".to_string()]);
  let mut a=HeroAppearance::default();a.body="#f4f5f7".into();assert!(a.validate(&owned).is_ok());
  a.skin="secret-rare".into();assert!(a.validate(&owned).is_err());a.skin="factory".into();
  a.body="not-a-color".into();assert!(a.validate(&owned).is_err());
  a.body="factory".into();a.finish="broken".into();assert!(a.validate(&owned).is_err());
  for finish in ["gloss","satin","matte","high-gloss","metallic","frs","soft"] {
      a.finish=finish.into();
      assert!(a.validate(&owned).is_ok());
  }
 }
}
