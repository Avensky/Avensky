use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::LazyLock;

mod driver;
mod rook_wardrobe;
use rook_wardrobe::RookWardrobe;
pub use driver::DriverAppearance;

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CharacterChoice {
    pub id: String,
    pub outfit: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub driver_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub identity: Option<CharacterIdentity>,
    #[serde(default, deserialize_with = "read_appearance", skip_serializing_if = "Option::is_none")]
    pub appearance: Option<CharacterAppearance>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prop: Option<CharacterProp>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wardrobe: Option<WardrobeChoice>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub garments: Option<BTreeMap<String, String>>,
    #[serde(rename = "rookWardrobe", default, deserialize_with = "rook_wardrobe::present", skip_serializing_if = "Option::is_none")]
    pub rook_wardrobe: Option<RookWardrobe>,
    #[serde(rename = "wardrobeTrial", default, skip_serializing_if = "Option::is_none")]
    pub wardrobe_trial: Option<WardrobeChoice>,
    #[serde(rename = "wardrobeEase", default, skip_serializing_if = "Option::is_none")]
    pub wardrobe_ease: Option<u8>,
    #[serde(rename = "removedClothing", default, skip_serializing_if = "Option::is_none")]
    pub removed_clothing: Option<Vec<WardrobeRemoval>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bra: Option<bool>,
}

/// Renderable, server-validated cosmetics only. Construction is deliberately
/// private so a profile or a full saved character cannot enter the hub lane.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct PublicCharacterChoice(CharacterChoice);

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum WardrobeRemoval { Top, Corset, Skirt, Shoes, Socks, Hat, Bow, BonnetBow, Harness, Bracer, Dress, Sleeves, Belt, Underskirt, VillageSkirt, OuterSkirt, Coat }

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct WardrobeChoice {
    pub set: String,
    #[serde(deserialize_with = "ShirtLayer::deserialize_legacy")]
    pub shirt: ShirtLayer,
    pub waist: WaistLayer,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cut: Option<WardrobeCut>,
}

impl WardrobeChoice {
    fn has_valid_cut(&self) -> bool {
        self.cut.is_none() || (self.set == "gothic-04" && self.waist == WaistLayer::Over)
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum WardrobeCut { Original }

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ShirtLayer { None, Under, Over }

impl ShirtLayer {
    fn deserialize_legacy<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::deserialize(deserializer).map(|_| Self::None)
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum WaistLayer { Tucked, Over }

#[derive(Deserialize)]
struct WardrobeSet {
    id: String,
    #[serde(default)]
    retired: bool,
    #[serde(rename = "extraDyeFields", default)]
    extra_dye_fields: Vec<String>,
    #[serde(rename = "gameplayColors", default)]
    gameplay_colors: Option<GameplayColors>,
}

#[derive(Deserialize)]
struct GameplayColors { top: String, bottom: String }

pub(crate) static STARTER_STYLES: LazyLock<Vec<serde_json::Value>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/character-styles.json"))
        .expect("valid starter character styles")
});

static WARDROBE: LazyLock<Vec<WardrobeSet>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/character-wardrobe.json"))
        .expect("the built-in wardrobe catalog is valid")
});

#[derive(Deserialize)]
struct Garment {
    id: String,
    slot: String,
    piece: String,
    #[serde(default)]
    retired: bool,
}

static GARMENTS: LazyLock<Vec<Garment>> = LazyLock::new(|| {
    let mut garments: Vec<Garment> = serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/character-garments.json"))
        .expect("the built-in garment catalog is valid");
    let village: Vec<Garment> = serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/character-village-pieces.json"))
        .expect("the Village garment catalog is valid");
    garments.extend(village);
    let discovered: Vec<Garment> = serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/discovered-wardrobe-garments.json"))
        .expect("the generated garment catalog is valid");
    garments.extend(discovered);
    let fitted: Vec<Garment> = serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/fitted-garments.json"))
        .expect("the fitted garment catalog is valid");
    garments.extend(fitted);
    let swimwear: Vec<Garment> = serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/swimwear-exports.json"))
        .expect("the fitted swimwear catalog is valid");
    garments.extend(swimwear);
    garments
});

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CharacterIdentity {
    Male,
    Female,
    Nonbinary,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CharacterProp { ShopBag }

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum BraStyle {
    PushUp,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum BriefsStyle {
    Briefs,
    BoxerBriefs,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CharacterAppearance {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    item_colors: Option<std::collections::BTreeMap<String, ClothingColors>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    personality: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    animation_fit: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    bra_style: Option<BraStyle>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    briefs_style: Option<BriefsStyle>,
    hair: String,
    hair_color: String,
    skin: String,
    headwear: String,
    color: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    accent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eye_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eye_effect: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eye_shape: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    brow_style: Option<String>,
    #[serde(default, deserialize_with = "BrowAdjustments::present", skip_serializing_if = "Option::is_none")]
    brow_adjustments: Option<BrowAdjustments>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eye_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    brow_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    glasses: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tattoo: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    makeup: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eyeshadow: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    eyeliner: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    blush: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    face_shape: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    hair_palette: Option<HairPalette>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    hair_groom: Option<HairGroom>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct BrowAdjustments {
    thickness: serde_json::Number,
    height: serde_json::Number,
    spacing: serde_json::Number,
    curvature: serde_json::Number,
}

impl BrowAdjustments {
    // A derived struct also accepts a positional array. Match the named fields
    // required by the browser, and distinguish a missing key from explicit null.
    fn present<'de, D: serde::Deserializer<'de>>(de: D) -> Result<Option<Self>, D::Error> {
        let fields = serde_json::Map::deserialize(de)?;
        Self::deserialize(serde_json::Value::Object(fields)).map(Some).map_err(serde::de::Error::custom)
    }

    fn is_valid(&self) -> bool {
        [&self.thickness, &self.height, &self.spacing, &self.curvature].into_iter()
            .all(|value| value.as_f64().is_some_and(|v| (-1.0..=1.0).contains(&v)))
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct HairPalette {
    base: String,
    roots: String,
    highlights: String,
    tips: String,
    highlight_strength: serde_json::Number,
    tip_blend: serde_json::Number,
}

impl HairPalette {
    fn is_valid(&self) -> bool {
        [&self.base, &self.roots, &self.highlights, &self.tips].into_iter().all(|value| hex_color(value))
            && [&self.highlight_strength, &self.tip_blend].into_iter()
                .all(|value| value.as_f64().is_some_and(|value| (0.0..=1.0).contains(&value)))
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct HairGroom {
    pieces: BTreeMap<String, HairPalette>,
    volume: serde_json::Number,
    thickness: serde_json::Number,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    bangs: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    crown_braid: Option<bool>,
}

fn read_appearance<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Option<CharacterAppearance>, D::Error> {
    let mut appearance = Option::<CharacterAppearance>::deserialize(deserializer)?;
    if let Some(look) = appearance.as_mut() {
        if let Some(replacement) = RETIRED_HAIR.get(&look.hair) {
            look.hair_groom = (look.hair == "hair-07").then(|| HairGroom { pieces: BTreeMap::new(),
                volume: 0.into(), thickness: 0.into(), bangs: Some(false), crown_braid: Some(false) });
            look.hair = replacement.clone();
        }
    }
    Ok(appearance)
}

impl HairGroom {
    fn is_valid(&self) -> bool {
        const PIECES: [&str; 9] = ["crown", "bangs", "left-side", "right-side", "left-braid", "right-braid", "nape", "bun", "ponytail"];
        self.volume.as_f64().is_some_and(|v| (0.0..=1.0).contains(&v))
            && self.thickness.as_f64().is_some_and(|v| (-1.0..=1.0).contains(&v))
            && self.pieces.iter().all(|(piece, palette)| PIECES.contains(&piece.as_str()) && palette.is_valid())
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ClothingColors {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    accent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    panel: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    lining: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    hardware: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    laces: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    closure: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    finish: Option<FabricFinish>,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum FabricFinish {
    Original,
    Matte,
    Satin,
    Glossy,
}

#[derive(Deserialize)]
struct ClothingPiece { id: String }
static CLOTHING_PIECES: LazyLock<Vec<ClothingPiece>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/character-clothing-pieces.json")).expect("valid clothing pieces")
});

#[derive(Deserialize)]
struct Character {
    id: String,
    outfits: Vec<Outfit>,
}

#[derive(Deserialize)]
struct Outfit {
    id: String,
    #[serde(rename = "characterId", default)]
    character_id: Option<String>,
    #[serde(default)]
    color: Option<String>,
    #[serde(default)]
    jacket: Option<String>,
}

static APPEARANCES: LazyLock<std::collections::HashMap<String, Vec<Outfit>>> =
    LazyLock::new(|| {
        serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/character-appearance.json"))
            .expect("the built-in character appearance catalog is valid")
    });

static CAST: LazyLock<Vec<Character>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/characters.json"))
        .expect("the built-in character catalog is valid")
});

#[derive(Deserialize)]
struct FittedHair {
    id: String,
    #[serde(default)]
    deferred: bool,
    #[serde(rename = "characterId", default)]
    character_id: Option<String>,
    #[serde(rename = "alsoFits", default)]
    also_fits: Option<String>,
    #[serde(rename = "editableGroom", default)]
    editable_groom: bool,
}

static RETIRED_HAIR: LazyLock<BTreeMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/retired-hair.json"))
        .expect("the retired hairstyle replacements are valid")
});

static FITTED_HAIR: LazyLock<Vec<FittedHair>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/fitted-hair.json"))
        .expect("the fitted hairstyle catalog is valid")
});

static DRIVER_VEHICLES: LazyLock<BTreeMap<String, serde::de::IgnoredAny>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../packages/wardrobe-catalog/vehicle-drivers.json"))
        .expect("the built-in vehicle driver catalog is valid")
});

fn hex_color(value: &str) -> bool {
    value
        .strip_prefix('#')
        .is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

pub fn builtin_driver(id: &str, gender: &str) -> bool {
    id.rsplit_once('-').is_some_and(|(vehicle, rig)| rig == gender && DRIVER_VEHICLES.contains_key(vehicle))
}

pub fn validate_driver(driver: &crate::social::authoring::Driver) -> Result<(), String> {
    let rig = match driver.gender.as_str() { "female" => "mara-vega", "male" => "jules-okafor", _ => return Err("Choose an available rig.".into()) };
    if !DRIVER_VEHICLES.contains_key(&driver.vehicle) || !hex_color(&driver.color) || !hex_color(&driver.accent)
        || !CAST.iter().any(|c| c.id == rig && c.outfits.iter().any(|o| o.id == driver.outfit)) {
        return Err("Choose an available vehicle, rig outfit and valid colors.".into());
    }
    Ok(())
}

impl CharacterChoice {
    pub fn public_cosmetics(&self) -> Option<PublicCharacterChoice> {
        if !self.is_equippable() { return None; }
        Some(PublicCharacterChoice(Self {
            id: self.id.clone(), outfit: self.outfit.clone(), driver_id: self.driver_id.clone(),
            identity: None,
            appearance: self.appearance.as_ref().map(|look| CharacterAppearance {
                item_colors: look.item_colors.clone(), personality: None,
                animation_fit: look.animation_fit.clone(), bra_style: look.bra_style,
                briefs_style: look.briefs_style, hair: look.hair.clone(),
                hair_color: look.hair_color.clone(), skin: look.skin.clone(),
                headwear: look.headwear.clone(), color: look.color.clone(),
                accent: look.accent.clone(), eye_type: look.eye_type.clone(), eye_color: look.eye_color.clone(),
                eye_effect: look.eye_effect.clone(), eye_shape: look.eye_shape.clone(), brow_style: look.brow_style.clone(),
                brow_adjustments: look.brow_adjustments.clone(),
                brow_color: look.brow_color.clone(), glasses: look.glasses.clone(),
                tattoo: look.tattoo.clone(), makeup: look.makeup.clone(),
                eyeshadow: look.eyeshadow.clone(), eyeliner: look.eyeliner.clone(),
                blush: look.blush.clone(),
                face_shape: look.face_shape.clone(), hair_palette: look.hair_palette.clone(),
                hair_groom: look.hair_groom.clone(),
            }),
            prop: self.prop.clone(), wardrobe: self.wardrobe.clone(), garments: self.garments.clone(),
            rook_wardrobe: self.rook_wardrobe.clone(),
            wardrobe_trial: self.wardrobe_trial.clone(), wardrobe_ease: self.wardrobe_ease,
            removed_clothing: self.removed_clothing.clone(), bra: self.bra,
        }))
    }

    pub(crate) fn personality(&self) -> Option<&str> {
        self.appearance.as_ref().and_then(|look| look.personality.as_deref())
    }

    // Match characterAppearance on older saves. Retired cuts are already
    // migrated by read_appearance; deferred Rook cuts display as Natural.
    pub(crate) fn hairstyle(&self) -> &str {
        let hair = self.appearance.as_ref().map_or("natural", |look| look.hair.as_str());
        if self.id == "jules-okafor" && FITTED_HAIR.iter().any(|style| style.deferred && style.id == hair) {
            return "natural";
        }
        hair
    }

    pub fn has_starter_identity(&self, starter: &Self) -> bool {
        self.id == starter.id && self.identity == starter.identity && self.driver_id == starter.driver_id
            && self.outfit == starter.outfit && self.personality() == starter.personality()
            && self.garments == starter.garments && self.wardrobe_trial == starter.wardrobe_trial
            && self.rook_wardrobe == starter.rook_wardrobe
            && self.wardrobe_ease == starter.wardrobe_ease && self.removed_clothing == starter.removed_clothing
            && self.bra == starter.bra
    }

    pub fn retain_character_details(&mut self, wearer: &Self) {
        self.identity = wearer.identity;
        if let Some(appearance) = &mut self.appearance {
            appearance.personality = wearer.personality().map(str::to_owned);
        } else {
            // A legacy outfit can carry only an outfit ID.
            self.appearance.clone_from(&wearer.appearance);
        }
    }

    pub fn known_driver(&self, drivers: &BTreeMap<String, crate::social::authoring::Driver>) -> bool {
        self.driver_id.as_ref().is_none_or(|id| !id.starts_with("custom-") || drivers.contains_key(id))
    }

    pub fn is_equippable(&self) -> bool {
        self.is_available()
    }

    fn has_valid_garments(&self) -> bool {
        if !self.rook_wardrobe.as_ref().is_none_or(|wardrobe| self.id == "jules-okafor" && wardrobe.is_valid()) {
            return false;
        }
        let top = self.garments.as_ref().is_some_and(|garments| garments.contains_key("top"));
        let dress = self.garments.as_ref().is_some_and(|garments| garments.contains_key("dress"));
        let pants = self.garments.as_ref().is_some_and(|garments| garments.contains_key("pants"));
        let skirt = self.garments.as_ref().is_some_and(|garments| garments.contains_key("skirt"));
        let armor = self.garments.as_ref().and_then(|garments| garments.get("top")).is_some_and(|id| {
            GARMENTS.iter().any(|garment| &garment.id == id && garment.piece == "armor")
        });
        if (dress && (top || skirt || pants || self.wardrobe_trial.is_some()))
            || (pants && self.garments.as_ref().is_some_and(|g| g.contains_key("skirt") || g.contains_key("underskirt")))
            || (armor && self.wardrobe_trial.is_some())
        {
            return false;
        }
        if !self.garments.as_ref().is_none_or(|garments| {
            self.id == "mara-vega" && garments.iter().all(|(slot, id)| {
                GARMENTS.iter().any(|garment| !garment.retired && &garment.id == id && &garment.slot == slot)
            })
        }) {
            return false;
        }
        if !self.wardrobe_trial.as_ref().is_none_or(|trial| {
            self.id == "mara-vega" && trial.has_valid_cut() && WARDROBE.iter().any(|set| set.id == trial.set)
        }) {
            return false;
        }
        if !self.removed_clothing.as_ref().is_none_or(|removed| {
            (removed.is_empty() || self.id == "mara-vega")
                && removed.iter().enumerate().all(|(i, slot)| !removed[..i].contains(slot))
        }) {
            return false;
        }
        self.wardrobe_ease.is_none_or(|ease| {
            matches!(ease, 1 | 2) && self.wardrobe_trial.as_ref().or_else(|| {
                self.wardrobe.as_ref().filter(|wardrobe| {
                    WARDROBE.iter().any(|set| !set.retired && set.id == wardrobe.set)
                })
            }).is_some_and(|wardrobe| wardrobe.waist == WaistLayer::Over)
        })
    }

    pub fn is_available(&self) -> bool {
        self.driver_id.as_ref().is_none_or(|driver| {
            let Some((vehicle, gender)) = driver.rsplit_once('-') else { return false; };
            (DRIVER_VEHICLES.contains_key(vehicle) || vehicle.strip_prefix("custom-").is_some_and(|s| s.len() == 32 && s.bytes().all(|c| c.is_ascii_hexdigit())))
                && matches!((gender, self.id.as_str()), ("female", "mara-vega") | ("male", "jules-okafor"))
        }) && CAST.iter().any(|character| {
            character.id == self.id
                && character
                    .outfits
                    .iter()
                    .any(|outfit| outfit.id == self.outfit)
        }) && self.wardrobe.as_ref().is_none_or(|wardrobe| {
            self.id == "mara-vega" && wardrobe.has_valid_cut() && WARDROBE.iter().any(|set| set.id == wardrobe.set)
        }) && (self.bra.is_none() || self.id == "mara-vega") && self.has_valid_garments() && self.appearance.as_ref().is_none_or(|appearance| {
            if (appearance.bra_style.is_some() || appearance.briefs_style.is_some()) && self.id != "mara-vega" {
                return false;
            }
            if !appearance.personality.as_deref().is_none_or(|value| STARTER_STYLES.iter().any(|entry| entry["attitude"] == value))
                || !appearance.animation_fit.as_deref().is_none_or(|value| ["auto", "full", "fitted"].contains(&value)) {
                return false;
            }
            if !appearance.item_colors.as_ref().is_none_or(|items| items.len() <= 128 && items.iter().all(|(key, colors)| {
                let Some((variant, piece)) = key.split_once(':') else { return false; };
                let known_piece = CLOTHING_PIECES.iter().any(|entry| entry.id == piece);
                let wardrobe_set = WARDROBE.iter().find(|set| set.id == variant);
                let known_variant = match piece {
                    "bra" | "briefs" => self.id == "mara-vega" && (variant == "underwear"
                        || GARMENTS.iter().any(|garment| garment.id == variant && garment.slot == piece && garment.piece == piece)),
                    _ => CAST.iter().filter(|entry| entry.id == self.id).any(|entry| entry.outfits.iter().any(|outfit| outfit.id == variant))
                        || (self.id == "mara-vega" && wardrobe_set.is_some())
                        || (self.id == "mara-vega" && GARMENTS.iter().any(|garment| garment.id == variant && garment.piece == piece))
                        || (piece == "glasses" && ["round", "aviator"].contains(&variant))
                        || (piece == "bag" && variant == "shop-bag"),
                };
                let supports = |field: &str| piece == "corset"
                    && wardrobe_set.is_some_and(|set| set.extra_dye_fields.iter().any(|key| key == field));
                known_piece && known_variant && colors.color.as_deref().is_none_or(hex_color) && colors.accent.as_deref().is_none_or(hex_color)
                    && [("panel", &colors.panel), ("hardware", &colors.hardware), ("lining", &colors.lining),
                        ("laces", &colors.laces), ("closure", &colors.closure)].into_iter()
                        .all(|(field, group)| group.as_deref().is_none_or(|color| supports(field) && hex_color(color)))
                    && (colors.finish.is_none() || supports("finish"))
            })) { return false; }
            if let Some(groom) = &appearance.hair_groom {
                if !FITTED_HAIR.iter().any(|style| style.id == appearance.hair && style.editable_groom) || !groom.is_valid()
                    || (appearance.hair != "Flora_01" && (groom.bangs.is_some() || groom.crown_braid.is_some())) {
                    return false;
                }
            }
            if !appearance.accent.as_deref().is_none_or(hex_color)
                || !appearance.hair_palette.as_ref().is_none_or(HairPalette::is_valid)
                || !appearance.brow_adjustments.as_ref().is_none_or(BrowAdjustments::is_valid) {
                return false;
            }
            [
                ("hair", Some(appearance.hair.as_str())),
                ("hair_color", Some(appearance.hair_color.as_str())),
                ("skin", Some(appearance.skin.as_str())),
                ("headwear", Some(appearance.headwear.as_str())),
                ("color", Some(appearance.color.as_str())),
                ("eye_type", appearance.eye_type.as_deref()),
                ("eye_shape", appearance.eye_shape.as_deref()),
                ("eye_effect", appearance.eye_effect.as_deref()),
                ("brow_style", appearance.brow_style.as_deref()),
                ("eye_color", appearance.eye_color.as_deref()),
                ("brow_color", appearance.brow_color.as_deref()),
                ("glasses", appearance.glasses.as_deref()),
                ("tattoo", appearance.tattoo.as_deref()),
                ("makeup", appearance.makeup.as_deref()),
                ("eyeshadow", appearance.eyeshadow.as_deref()),
                ("eyeliner", appearance.eyeliner.as_deref()),
                ("blush", appearance.blush.as_deref()),
                ("face_shape", appearance.face_shape.as_deref()),
            ]
            .into_iter()
            .all(|(field, value)| value.is_none_or(|value| {
                (field == "color" && hex_color(value))
                    || (field == "hair" && FITTED_HAIR.iter().any(|style| {
                        style.id == value && (style.character_id.as_deref().unwrap_or("mara-vega") == self.id
                            || style.also_fits.as_deref() == Some(self.id.as_str()))
                    }))
                    || APPEARANCES
                        .get(field)
                        .is_some_and(|options| options.iter().any(|option| option.id == value
                            && option.character_id.as_deref().is_none_or(|character| character == self.id)))
            }))
        })
    }
}

#[cfg(test)]
mod wardrobe_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hub_characters_public_projection_keeps_visuals_without_private_identity() {
        let saved: CharacterChoice = serde_json::from_value(json!({
            "id":"mara-vega","outfit":"dockwear","driver_id":"brz-female","identity":"nonbinary",
            "appearance":{"hair":"Flora_01","hair_color":"original","skin":"mahogany",
                "headwear":"none","color":"#123456","personality":"friendly","animation_fit":"fitted",
                "hair_groom":{"pieces":{},"volume":0.3,"thickness":-0.2,"bangs":false,"crown_braid":true},
                "item_colors":{"dockwear:skirt":{"color":"#654321"}}},
            "garments":{"shoes":"local-wave-wedges"},"removedClothing":["hat"],"prop":"shop-bag"
        })).unwrap();
        let public = serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap();
        assert_eq!(public["garments"]["shoes"], "local-wave-wedges");
        assert_eq!(public["appearance"]["hair_groom"]["volume"], 0.3);
        assert_eq!(public["appearance"]["item_colors"]["dockwear:skirt"]["color"], "#654321");
        assert_eq!(public["driver_id"], "brz-female");
        assert!(public.get("identity").is_none());
        assert!(public["appearance"].get("personality").is_none());
        assert_eq!(saved.identity, Some(CharacterIdentity::Nonbinary));
        assert_eq!(saved.personality(), Some("friendly"), "projection never changes the save");
        let mut invalid = saved;
        invalid.outfit = "not-installed-in-the-catalog".into();
        assert!(invalid.public_cosmetics().is_none());
    }

    #[test]
    fn blush_round_trips_independently_of_other_makeup() {
        for (body, outfit) in [("mara-vega", "dockwear"), ("jules-okafor", "race-crew")] {
            let mut entry = json!({"id":body,"outfit":outfit,"appearance":{
                "hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original",
                "makeup":"mocha","eyeshadow":"champagne","eyeliner":"kohl"
            }});
            for shade in ["peach", "rose", "apricot", "berry", "terracotta", "mauve", "none"] {
                entry["appearance"]["blush"] = json!(shade);
                let saved: CharacterChoice = serde_json::from_value(entry.clone()).unwrap();
                assert!(saved.is_equippable(), "{body}/{shade}");
                assert_eq!(serde_json::to_value(&saved).unwrap(), entry);
                assert_eq!(serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap(), entry);
            }
            entry["appearance"]["blush"] = json!("champagne");
            let invalid: CharacterChoice = serde_json::from_value(entry).unwrap();
            assert!(!invalid.is_equippable());
            assert!(invalid.public_cosmetics().is_none());
        }
    }

    #[test]
    fn cosmetics_and_hair_zones_validate_and_round_trip() {
        let palette = json!({"base":"#38261b","roots":"#110f15","highlights":"#b08c43","tips":"#a84c69",
            "highlightStrength":0.42,"tipBlend":0.77});
        for (body, outfit) in [("mara-vega", "dockwear"), ("jules-okafor", "race-crew")] {
            let entry = json!({"id":body,"outfit":outfit,"appearance":{
                "hair":"natural","hair_color":"original","skin":"pearl","headwear":"none","color":"original",
                "brow_color":"blond","eye_color":"hazel","makeup":"soft-rose",
                "eyeshadow":"smoke","eyeliner":"cat-eye","hair_palette":palette
            }});
            let saved: CharacterChoice = serde_json::from_value(entry.clone()).unwrap();
            assert!(saved.is_equippable());
            assert_eq!(saved.driver_appearance().unwrap().hair, "#38261b");
            assert_eq!(serde_json::to_value(&saved).unwrap()["appearance"], entry["appearance"]);
            let public = serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap();
            for field in ["skin", "brow_color", "eye_color", "makeup", "eyeshadow", "eyeliner"] {
                assert_eq!(public["appearance"][field], entry["appearance"][field], "{body}/{field} reaches other players");
                let mut bad = entry.clone();
                bad["appearance"][field] = json!("unknown");
                assert!(!serde_json::from_value::<CharacterChoice>(bad).unwrap().is_equippable());
            }
            for eye in ["original", "dorian-eye-16"] {
                let mut textured = entry.clone();
                textured["appearance"]["eye_color"] = json!(eye);
                let saved: CharacterChoice = serde_json::from_value(textured.clone()).unwrap();
                assert!(saved.is_equippable());
                assert_eq!(serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap()["appearance"], textured["appearance"]);
            }
            for makeup in ["none", "rose", "black"] {
                let mut existing = entry.clone();
                existing["appearance"]["makeup"] = json!(makeup);
                let saved: CharacterChoice = serde_json::from_value(existing.clone()).unwrap();
                assert!(saved.is_equippable(), "existing {body}/{makeup} remains valid");
                assert_eq!(serde_json::to_value(&saved).unwrap()["appearance"], existing["appearance"]);
            }
            for (field, invalid) in [("highlights", json!("yellow")), ("highlightStrength", json!(-0.1)), ("tipBlend", json!(1.1))] {
                let mut bad = entry.clone();
                bad["appearance"]["hair_palette"][field] = invalid;
                assert!(!serde_json::from_value::<CharacterChoice>(bad).unwrap().is_equippable());
            }
        }
    }

    #[test]
    fn eye_type_and_color_persist_independently_without_rewriting_legacy_eyes() {
        for (body, outfit) in [("mara-vega", "dockwear"), ("jules-okafor", "race-crew")] {
            let base = json!({"id":body,"outfit":outfit,"appearance":{
                "hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original"
            }});
            for eye_type in ["original", "rook-native", "vesper-native", "dorian-eye-02", "dorian-eye-17"] {
                for eye_color in ["original", "blue", "obsidian"] {
                    let mut value = base.clone();
                    value["appearance"]["eye_type"] = json!(eye_type);
                    value["appearance"]["eye_color"] = json!(eye_color);
                    let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
                    assert!(saved.is_equippable(), "{body}/{eye_type}/{eye_color} is a supported combination");
                    assert_eq!(serde_json::to_value(&saved).unwrap()["appearance"], value["appearance"]);
                    assert_eq!(serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap()["appearance"], value["appearance"]);
                }
            }
            for legacy in [None, Some("blue"), Some("dorian-eye-16")] {
                let mut value = base.clone();
                if let Some(color) = legacy { value["appearance"]["eye_color"] = json!(color); }
                let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
                assert!(saved.is_equippable());
                assert_eq!(serde_json::to_value(&saved).unwrap(), value, "legacy saves keep their exact fields");
            }
            for shape in ["original", "round", "hooded"] {
                for brow in ["original", "arched", "straight"] {
                    for effect in ["none", "soft-glow"] {
                        let mut value = base.clone();
                        for (field, id) in [("eye_shape", shape), ("brow_style", brow), ("eye_effect", effect)] {
                            value["appearance"][field] = json!(id);
                        }
                        let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
                        assert!(saved.is_equippable(), "{body}/{shape}/{brow}/{effect}");
                        assert_eq!(serde_json::to_value(&saved).unwrap(), value);
                        assert_eq!(serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap()["appearance"], value["appearance"]);
                    }
                }
            }
            for field in ["eye_type", "eye_color", "eye_shape", "eye_effect", "brow_style"] {
                let mut value = base.clone();
                value["appearance"][field] = json!("not-an-installed-eye");
                assert!(!serde_json::from_value::<CharacterChoice>(value).unwrap().is_equippable());
            }
        }
    }

    #[test]
    fn eyebrow_presets_and_adjustments_survive_saves_and_public_projection() {
        for (body, outfit) in [("mara-vega", "dockwear"), ("jules-okafor", "race-crew")] {
            for style in ["original", "arched", "straight", "rounded", "angled", "lifted", "tapered", "bold", "slim"] {
                let value = json!({"id":body,"outfit":outfit,"appearance":{
                    "hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original",
                    "brow_style":style,"brow_color":"espresso","eye_shape":"hooded",
                    "brow_adjustments":{"thickness":1,"height":-1,"spacing":0.3,"curvature":-0.6}
                }});
                let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
                assert!(saved.is_equippable(), "{body}/{style}");
                assert_eq!(serde_json::to_value(&saved).unwrap(), value);
                assert_eq!(serde_json::to_value(saved.public_cosmetics().unwrap()).unwrap(), value);
            }
        }
    }

    #[test]
    fn eyebrow_adjustments_require_four_bounded_numbers() {
        let base = json!({"id":"mara-vega","outfit":"dockwear","appearance":{
            "hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original",
            "brow_adjustments":{"thickness":0,"height":0,"spacing":0,"curvature":0}
        }});
        for key in ["thickness", "height", "spacing", "curvature"] {
            for invalid in [json!(-1.01), json!(1.01), json!("0"), json!(null)] {
                let mut bad = base.clone();
                bad["appearance"]["brow_adjustments"][key] = invalid;
                if let Ok(choice) = serde_json::from_value::<CharacterChoice>(bad) {
                    assert!(!choice.is_equippable());
                    assert!(choice.public_cosmetics().is_none());
                }
            }
            let mut missing = base.clone();
            missing["appearance"]["brow_adjustments"].as_object_mut().unwrap().remove(key);
            assert!(serde_json::from_value::<CharacterChoice>(missing).is_err());
        }
        for invalid in [json!(null), json!([0, 0, 0, 0])] {
            let mut bad = base.clone();
            bad["appearance"]["brow_adjustments"] = invalid;
            assert!(serde_json::from_value::<CharacterChoice>(bad).is_err());
        }
        let mut extra = base;
        extra["appearance"]["brow_adjustments"]["extra"] = json!(0);
        assert!(serde_json::from_value::<CharacterChoice>(extra).is_err());
    }

    #[test]
    fn fitted_hair_saves_only_on_its_target_rig() {
        let mut value = json!({"id":"mara-vega","outfit":"dockwear","appearance":{
            "hair":"Amber_01","hair_color":"original","skin":"original","headwear":"none","color":"original"
        }});
        let equippable = |v| serde_json::from_value::<CharacterChoice>(v).unwrap().is_equippable();
        assert!(equippable(value.clone()));
        value["appearance"]["hair"] = json!("RCut_01");
        assert!(!equippable(value.clone()));
        value["appearance"]["hair"] = json!("RCut_08");
        value["appearance"]["hair_color"] = json!("black");
        assert!(equippable(value.clone()), "Tied Locs has a Vesper bind fit");
        value["appearance"]["hair"] = json!("hair-99");
        assert!(!equippable(value.clone()));
        value["id"] = json!("jules-okafor");
        value["outfit"] = json!("night-run");
        value["appearance"]["hair"] = json!("RCut_01");
        assert!(equippable(value.clone()));
        value["appearance"]["hair"] = json!("Amber_01");
        assert!(!equippable(value.clone()));
        value["appearance"]["hair"] = json!("natural");
        assert!(equippable(value));
    }

    #[test]
    fn retired_hair_loads_on_existing_characters_and_preserves_their_dye() {
        for (old, replacement) in RETIRED_HAIR.iter() {
            assert!(!FITTED_HAIR.iter().any(|cut| cut.id == *old));
            let saved: CharacterChoice = serde_json::from_value(json!({
                "id":"mara-vega","outfit":"dockwear","appearance":{
                    "hair":old,"hair_color":"copper","skin":"deep","headwear":"hat","color":"original"
                }
            })).unwrap();
            assert!(saved.is_equippable(), "{old}");
            let look = saved.appearance.unwrap();
            assert_eq!(&look.hair, replacement);
            assert_eq!(look.hair_color, "copper");
            assert_eq!(look.hair_groom.is_some(), old == "hair-07");
        }
    }

    #[test]
    fn long_waves_load_as_flora_and_optional_styling_round_trips() {
        let legacy = json!({"id":"mara-vega","outfit":"dockwear","appearance":{
            "hair":"hair-07","hair_color":"copper","skin":"original","headwear":"hat","color":"original"
        }});
        let saved: CharacterChoice = serde_json::from_value(legacy).unwrap();
        assert!(saved.is_equippable());
        let mut updated = serde_json::to_value(saved).unwrap();
        assert_eq!(updated["appearance"]["hair"], "Flora_01");
        assert_eq!(updated["appearance"]["hair_color"], "copper");
        for field in ["bangs", "crown_braid"] {
            assert_eq!(updated["appearance"]["hair_groom"][field], false);
            updated["appearance"]["hair_groom"][field] = true.into();
            let styled: CharacterChoice = serde_json::from_value(updated.clone()).unwrap();
            assert!(styled.is_equippable());
            assert_eq!(serde_json::to_value(styled).unwrap(), updated);
        }
        updated["appearance"]["hair"] = "Mia_01".into();
        assert!(!serde_json::from_value::<CharacterChoice>(updated).unwrap().is_equippable());
    }

    #[test]
    fn vesper_trousers_round_trip_and_replace_other_bottoms() {
        for n in 1..=5 {
            let mut value = json!({"id":"mara-vega","outfit":"dockwear",
                "garments":{"pants":format!("pants-{n:02}"),"shoes":"local-wave-wedges"}});
            let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
            assert!(saved.is_equippable());
            assert_eq!(serde_json::to_value(saved).unwrap()["garments"], value["garments"]);
            for (slot, id) in [("skirt", "village-skirt"), ("dress", "local-tennis-dress"), ("underskirt", "village-petticoat")] {
                value["garments"][slot] = json!(id);
                assert!(!serde_json::from_value::<CharacterChoice>(value.clone()).unwrap().is_equippable());
                value["garments"].as_object_mut().unwrap().remove(slot);
            }
        }
    }

    #[test]
    fn fitted_swimwear_saves_independent_layers_and_only_matching_dyes() {
        let mut value = json!({"id":"mara-vega","outfit":"dockwear",
            "garments":{"bra":"vesper-swim-11-top","briefs":"vesper-swim-15-bottom","pants":"pants-01"},
            "appearance":{"hair":"natural","hair_color":"original","skin":"original","headwear":"hat","color":"original",
                "item_colors":{"vesper-swim-11-top:bra":{"color":"#664488"},"underwear:briefs":{"color":"#222222"}}}});
        let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(saved.is_equippable());
        assert_eq!(serde_json::to_value(saved).unwrap(), value);
        value["appearance"]["item_colors"]["vesper-swim-15-bottom:bra"] = json!({"color":"#664488"});
        assert!(!serde_json::from_value::<CharacterChoice>(value).unwrap().is_equippable());
    }

    #[test]
    fn equipped_groom_and_fitted_garments_round_trip() {
        let palette = json!({"base":"#302118","roots":"#110908","highlights":"#654c41","tips":"#75504c",
            "tipBlend":0.5,"highlightStrength":0.7});
        let groom = json!({"volume":0.4,"thickness":-0.3,"pieces":{"left-braid":palette}});
        let value = json!({"id":"mara-vega","outfit":"dockwear","garments":{"dress":"local-tennis-dress","shoes":"local-wave-wedges"},
            "appearance":{"hair":"Mia_01","hair_color":"original","skin":"original","headwear":"hat","color":"original","hair_groom":groom}});
        let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(saved.is_equippable());
        assert_eq!(serde_json::to_value(saved).unwrap(), value);
        for (key, invalid) in [("volume",json!(-0.1)), ("thickness",json!(1.1)), ("pieces",json!({"bad-piece":palette}))] {
            let mut bad = value.clone();
            bad["appearance"]["hair_groom"][key] = invalid;
            assert!(!serde_json::from_value::<CharacterChoice>(bad).unwrap().is_equippable());
        }
        let mut wrong_style = value;
        wrong_style["appearance"]["hair"] = json!("natural");
        assert!(!serde_json::from_value::<CharacterChoice>(wrong_style).unwrap().is_equippable());
    }

    #[test]
    fn alternate_face_round_trips_only_on_vespers_rig() {
        let mut value = json!({"id":"mara-vega","outfit":"dockwear","appearance":{
            "hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original",
            "face_shape":"vesper-soft-contour"
        }});
        let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(saved.is_equippable());
        assert_eq!(serde_json::to_value(saved).unwrap(), value);
        value["appearance"]["face_shape"] = json!("invalid");
        assert!(!serde_json::from_value::<CharacterChoice>(value.clone()).unwrap().is_equippable());
        value["appearance"]["face_shape"] = json!("vesper-soft-contour");
        value["id"] = json!("jules-okafor");
        value["outfit"] = json!("night-run");
        assert!(!serde_json::from_value::<CharacterChoice>(value).unwrap().is_equippable());
    }

    #[test]
    fn all_identity_contours_round_trip_only_on_their_own_rig() {
        for (id, outfit, looks, wrong) in [
            ("mara-vega", "dockwear", ["original", "vesper-soft-contour", "vesper-defined-contour"], "rook-defined-contour"),
            ("jules-okafor", "night-run", ["original", "rook-soft-contour", "rook-defined-contour"], "vesper-defined-contour"),
        ] {
            for face in looks {
                let value = json!({"id":id,"outfit":outfit,"appearance":{
                    "hair":"natural","hair_color":"original","skin":"umber","headwear":"none","color":"original",
                    "face_shape":face
                }});
                let saved: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
                assert!(saved.is_equippable(), "{id}: {face}");
                assert_eq!(serde_json::to_value(saved).unwrap(), value);
            }
            let wrong_rig = json!({"id":id,"outfit":outfit,"appearance":{
                "hair":"natural","hair_color":"original","skin":"original","headwear":"none","color":"original",
                "face_shape":wrong
            }});
            assert!(!serde_json::from_value::<CharacterChoice>(wrong_rig).unwrap().is_equippable());
        }
    }

    #[test]
    fn body_tattoo_is_optional_and_only_accepts_catalog_styles() {
        let mut value = json!({"id":"mara-vega","outfit":"dockwear","appearance":{
            "hair":"natural","hair_color":"original","skin":"warm","headwear":"none","color":"original"
        }});
        let legacy: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(legacy.is_equippable());
        value["appearance"]["tattoo"] = json!("twin-band");
        let equipped: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(equipped.is_equippable());
        assert_eq!(serde_json::to_value(equipped).unwrap()["appearance"]["tattoo"], "twin-band");
        value["appearance"]["tattoo"] = json!("unknown");
        let unknown: CharacterChoice = serde_json::from_value(value).unwrap();
        assert!(!unknown.is_equippable());
    }

    #[test]
    fn roster_choices_match_valid_rigs_and_outfits() {
        let roster: serde_json::Value = serde_json::from_str(
            include_str!("../../../packages/wardrobe-catalog/vehicle-drivers.json")
        ).unwrap();
        for (key, drivers) in roster.as_object().unwrap() {
            for (gender, rig) in [("female","mara-vega"),("male","jules-okafor")] {
                let preset = &drivers[gender];
                let mut choice: CharacterChoice = serde_json::from_value(json!({
                    "id":rig, "outfit":preset["outfit"], "identity":gender, "driver_id":format!("{key}-{gender}"),
                    "appearance":{"hair":"natural","hair_color":"original","skin":"original","headwear":"none",
                        "color":preset["color"],"accent":preset["accent"]}
                })).unwrap();
                assert!(choice.is_equippable(), "{key}-{gender}");
                choice.driver_id = Some(format!("{key}-unknown"));
                assert!(!choice.is_equippable());
            }
        }
    }

    fn choice(wardrobe: serde_json::Value) -> CharacterChoice {
        let outfit = CAST.iter().find(|c| c.id == "mara-vega").unwrap().outfits[0].id.clone();
        serde_json::from_value(json!({"id":"mara-vega", "outfit":outfit, "wardrobe":wardrobe})).unwrap()
    }

    #[test]
    fn optional_bra_round_trips_in_saved_looks() {
        let mut look = choice(serde_json::Value::Null);
        assert!(look.bra.is_none() && look.is_equippable());
        for on in [false, true] {
            look.bra = Some(on);
            let encoded = serde_json::to_value(&look).unwrap();
            assert_eq!(encoded["bra"], json!(on));
            let restored = serde_json::from_value::<CharacterChoice>(encoded).unwrap();
            assert_eq!(restored, look);
            assert!(restored.is_available());
            assert!(restored.is_equippable());
        }
    }

    #[test]
    fn briefs_styles_round_trip_on_vesper_and_default_with_legacy_looks() {
        let mut value = serde_json::to_value(choice(serde_json::Value::Null)).unwrap();
        value["appearance"] = json!({"hair": "natural", "hair_color": "original", "skin": "original", "headwear": "hat", "color": "original"});
        let legacy: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(legacy.is_equippable());
        assert!(serde_json::to_value(legacy).unwrap()["appearance"].get("briefs_style").is_none());
        for style in ["briefs", "boxer-briefs"] {
            value["appearance"]["briefs_style"] = json!(style);
            let look: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
            assert!(look.is_equippable());
            assert_eq!(serde_json::to_value(look).unwrap()["appearance"]["briefs_style"], style);
        }
        let rook = CAST.iter().find(|character| character.id == "jules-okafor").unwrap();
        value["id"] = json!(rook.id);
        value["outfit"] = json!(rook.outfits[0].id);
        assert!(!serde_json::from_value::<CharacterChoice>(value).unwrap().is_available());
    }

    #[test]
    fn wardrobe_round_trips_and_preserves_legacy_profiles() {
        assert!(choice(serde_json::Value::Null).is_available());
        for set in WARDROBE.iter() {
            for shirt in ["none", "under", "over"] {
                for waist in ["tucked", "over"] {
                    let c = choice(json!({"set":set.id,"shirt":shirt,"waist":waist}));
                    assert!(c.is_available());
                    let saved = serde_json::to_value(&c).unwrap();
                    assert_eq!(saved["wardrobe"], json!({"set":set.id,"shirt":"none","waist":waist}));
                    assert_eq!(serde_json::from_value::<CharacterChoice>(saved).unwrap(), c);
                }
            }
        }
    }

    #[test]
    fn wardrobe_rejects_unknown_sets_and_wrong_base_body() {
        assert!(!choice(json!({"set":"../unknown","shirt":"under","waist":"over"})).is_available());
        let mut c = choice(json!({"set":"gothic-01","shirt":"under","waist":"tucked"}));
        let male = CAST.iter().find(|c| c.id == "jules-okafor").unwrap();
        c.id = male.id.clone(); c.outfit = male.outfits[0].id.clone();
        assert!(!c.is_available());
        assert!(serde_json::from_value::<WardrobeChoice>(json!({"set":"gothic-01","shirt":"invisible","waist":"over"})).is_err());
        assert!(serde_json::from_value::<WardrobeChoice>(json!({"set":"gothic-01","shirt":"under","waist":"over","shorts":false})).is_err());
    }

    #[test]
    fn original_underbust_cut_round_trips_only_with_over_fit() {
        let mut value = serde_json::to_value(choice(serde_json::Value::Null)).unwrap();
        value["wardrobeTrial"] = json!({"set":"gothic-04","shirt":"none","waist":"over","cut":"original"});
        let trial: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(trial.is_available());
        assert_eq!(serde_json::to_value(&trial).unwrap()["wardrobeTrial"], value["wardrobeTrial"]);

        value["wardrobeTrial"]["waist"] = json!("tucked");
        assert!(!serde_json::from_value::<CharacterChoice>(value.clone()).unwrap().is_available());
        value["wardrobeTrial"]["waist"] = json!("over");
        value["wardrobeTrial"]["set"] = json!("gothic-01");
        assert!(!serde_json::from_value::<CharacterChoice>(value).unwrap().is_available());
    }
    #[test]
    fn piece_colors_personality_and_fit_round_trip_and_validate() {
        let mut value = serde_json::to_value(choice(serde_json::Value::Null)).unwrap();
        value["appearance"] = json!({ "hair":"natural", "hair_color":"original", "skin":"original",
            "headwear":"hat", "color":"original", "personality":"tsundere", "animation_fit":"fitted",
            "item_colors": {"gothic-01:skirt":{"color":"#123aBC","accent":"#abcdef"}, "aviator:glasses":{"color":"#112233"},
                "underwear:bra":{"color":"#445566"}, "underwear:briefs":{"accent":"#778899"},
                "gothic-01:corset":{"color":"#112233","panel":"#443322","laces":"#f1e2d3","hardware":"#ccbbaa","closure":"#998877","finish":"satin"},
                "gothic-02:corset":{"color":"#ad444d","panel":"#4b79a4","laces":"#5f8962","hardware":"#262630","closure":"#ffffff"},
                "gothic-04:corset":{"color":"#ffffff","accent":"#223344","panel":"#005588","lining":"#445533","hardware":"#886644"}} });
        let good: CharacterChoice = serde_json::from_value(value.clone()).unwrap();
        assert!(good.is_available());
        assert_eq!(serde_json::from_value::<CharacterChoice>(serde_json::to_value(&good).unwrap()).unwrap(), good);
        for (field, bad) in [("personality", json!("unknown")), ("animation_fit", json!("invisible")),
            ("item_colors", json!({"gothic-01:skin":{"color":"#112233"}})),
            ("item_colors", json!({"gothic-01:bra":{"color":"#112233"}})),
            ("item_colors", json!({"unknown:skirt":{"color":"#112233"}})),
            ("item_colors", json!({"gothic-01:skirt":{"color":"transparent"}})),
            ("item_colors", json!({"gothic-04:corset":{"panel":"transparent"}})),
            ("item_colors", json!({"gothic-01:corset":{"laces":"transparent"}})),
            ("item_colors", json!({"gothic-01:corset":{"lining":"#112233"}})),
            ("item_colors", json!({"gothic-02:corset":{"closure":"transparent"}})),
            ("item_colors", json!({"gothic-02:skirt":{"closure":"#998877"}})),
            ("item_colors", json!({"gothic-04:corset":{"finish":"glossy"}})),
            ("item_colors", json!({"gothic-01:skirt":{"panel":"#112233"}}))] {
            let mut invalid = value.clone(); invalid["appearance"][field] = bad;
            assert!(!serde_json::from_value::<CharacterChoice>(invalid).unwrap().is_available());
        }
        let mut invalid_finish = value.clone();
        invalid_finish["appearance"]["item_colors"]["gothic-01:corset"]["finish"] = json!("unknown");
        assert!(serde_json::from_value::<CharacterChoice>(invalid_finish).is_err());
        value["appearance"]["item_colors"]["gothic-01:skirt"]["opacity"] = json!(0);
        assert!(serde_json::from_value::<CharacterChoice>(value).is_err());
        let mut male = serde_json::to_value(good).unwrap();
        male["id"] = json!("jules-okafor");
        male["outfit"] = json!("race-crew");
        male["appearance"]["item_colors"] = json!({"underwear:bra":{"color":"#445566"}});
        assert!(!serde_json::from_value::<CharacterChoice>(male).unwrap().is_available());
    }

}
