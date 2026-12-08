//! Derived once on equip/spawn. Gameplay never fits or replicates wardrobe meshes.
use super::{hex_color, CharacterChoice, WardrobeRemoval, APPEARANCES, CAST, WARDROBE};
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverAppearance {
    pub body: String,
    pub skin: String,
    pub hair: String,
    pub hair_style: String,
    pub headwear: String,
    pub headwear_color: String,
    pub top: String,
    pub bottom: String,
}

impl Default for DriverAppearance {
    fn default() -> Self {
        Self { body: "female".into(), skin: "#d49673".into(), hair: "#7c573c".into(),
            hair_style: "long".into(), headwear: "hat".into(), headwear_color: "#e7cda0".into(),
            top: "#223451".into(), bottom: "#223451".into() }
    }
}

impl CharacterChoice {
    pub fn driver_appearance(&self) -> Option<DriverAppearance> {
        let character = CAST.iter().find(|item| item.id == self.id)?;
        let outfit = character.outfits.iter().find(|item| item.id == self.outfit)?;
        let female = self.id != "jules-okafor";
        let appearance = self.appearance.as_ref();
        let requires_bonnet = self.id == "mara-vega" && appearance.is_some_and(|a| a.hair == "Village_Braid_01");
        let option_color = |field: &str, id: Option<&str>, fallback: &str| -> String {
            let color = id.filter(|id| *id != "original").and_then(|id| {
                if field == "color" && hex_color(id) { return Some(id); }
                APPEARANCES.get(field)?.iter().find(|item| item.id == id)?.color.as_deref()
            });
            color.unwrap_or(fallback).into()
        };
        let fabric = option_color("color", appearance.map(|a| a.color.as_str()), outfit.jacket.as_deref().unwrap_or("#223451"));
        let authored = self.wardrobe.as_ref().filter(|_| appearance.is_none_or(|a| a.color == "original"))
            .and_then(|choice| WARDROBE.iter().find(|item| item.id == choice.set)).and_then(|item| item.gameplay_colors.as_ref());
        let variant = self.wardrobe.as_ref().map(|w| w.set.as_str()).unwrap_or(&self.outfit);
        let piece_color = |piece: &str, fallback: &str| -> String {
            let key = if requires_bonnet && piece == "hat" { "village-bonnet:hat".into() } else { format!("{variant}:{piece}") };
            appearance.and_then(|a| a.item_colors.as_ref()).and_then(|colors| colors.get(&key))
                .and_then(|colors| colors.color.as_deref()).filter(|color| hex_color(color)).unwrap_or(fallback).into()
        };
        let dress = female && self.wardrobe.is_none() && !matches!(self.outfit.as_str(), "dockwear" | "shop-crew");
        // Match the browser's Classic-only bonnet exception for the effective full gown.
        let outfit_hood = self.outfit == "medieval-05"
            && !self.wardrobe.as_ref().is_some_and(|choice| WARDROBE.iter().any(|set| set.id == choice.set && !set.retired))
            && self.wardrobe_trial.is_none()
            && self.garments.as_ref().is_none_or(|garments| !["top", "skirt", "pants", "dress"].iter().any(|slot| garments.contains_key(*slot)));
        let hood = (self.garments.as_ref().is_some_and(|garments| garments.get("dress").is_some_and(|id| id == "medieval-05")) || outfit_hood)
            && self.removed_clothing.as_ref().is_none_or(|removed| !removed.iter().any(|slot|
                matches!(slot, WardrobeRemoval::Dress | WardrobeRemoval::Top | WardrobeRemoval::Skirt | WardrobeRemoval::OuterSkirt)));
        let hat = if requires_bonnet { !hood } else { !dress && (self.id == "mara-vega" || appearance.is_some_and(|a| a.headwear == "hat")) };
        let top = piece_color(if dress { "dress" } else if female { "corset" } else { "coat" }, authored.map(|colors| colors.top.as_str()).unwrap_or(&fabric));
        Some(DriverAppearance {
            body: if female { "female" } else { "male" }.into(),
            skin: option_color("skin", appearance.map(|a| a.skin.as_str()), if female { "#d49673" } else { "#95553d" }),
            hair: appearance.and_then(|a| a.hair_palette.as_ref()).map(|p| p.base.clone()).unwrap_or_else(||
                option_color("hair_color", appearance.map(|a| a.hair_color.as_str()), if female { "#7c573c" } else { "#2b2127" })),
            hair_style: if female && !appearance.is_some_and(|a| a.hair == "cropped") { "long" } else { "short" }.into(),
            headwear: if hat { "hat" } else { "none" }.into(),
            headwear_color: piece_color("hat", "#e7cda0"),
            // Match the full actor's starter-shirt / legacy-coat color alias.
            top: if female { top } else { self.rook_wardrobe.as_ref().and_then(|w| w.driver_dye(true))
                .unwrap_or_else(|| piece_color("shirt", &top)) },
            bottom: self.rook_wardrobe.as_ref().and_then(|w| w.driver_dye(false)).unwrap_or_else(|| piece_color(if dress { "dress" } else if female { "skirt" } else { "pants" }, authored.map(|colors| colors.bottom.as_str()).unwrap_or(&fabric))),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gameplay_palette_matches_the_browser_without_fitting_assets() {
        let cases: serde_json::Value = serde_json::from_str(include_str!("../../../../frontend/tests/fixtures/driver-appearance.json")).unwrap();
        for case in cases.as_array().unwrap() {
            let choice: CharacterChoice = serde_json::from_value(case["choice"].clone()).unwrap();
            assert!(choice.is_equippable(), "{}", case["name"]);
            assert_eq!(serde_json::to_value(choice.driver_appearance()).unwrap(), case["driver"], "{}", case["name"]);
        }
        assert_eq!(serde_json::to_value(DriverAppearance::default()).unwrap(), cases[0]["driver"]);
    }
}
