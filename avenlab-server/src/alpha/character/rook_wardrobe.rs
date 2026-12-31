use super::hex_color;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::LazyLock;

#[derive(Deserialize)]
struct LayerPiece {
    id: String,
    slot: String,
    channels: Vec<String>,
    // A vest can stand alone. Its complete preset still requires the matching tunic.
    #[serde(rename = "presetTop")]
    preset_top: Option<String>,
    #[serde(default)]
    requires: BTreeMap<String, Vec<String>>,
}

static PIECES: LazyLock<BTreeMap<String, LayerPiece>> = LazyLock::new(|| {
    let pieces: Vec<LayerPiece> = serde_json::from_str(
        include_str!("../../../../packages/wardrobe-catalog/rook-layer-pieces.json"),
    ).expect("valid Rook clothing catalog");
    pieces.into_iter().map(|piece| (piece.id.clone(), piece)).collect()
});

/// An explicit loadout is complete. An empty slot stays empty across save and restore.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
pub struct RookWardrobe {
    pub slots: BTreeMap<String, String>,
    #[serde(default, deserialize_with = "present", skip_serializing_if = "Option::is_none")]
    pub dyes: Option<BTreeMap<String, BTreeMap<String, String>>>,
}

// A missing field is optional. Explicit null is malformed on the hub and device too.
pub(super) fn present<'de, T: Deserialize<'de>, D: serde::Deserializer<'de>>(de: D) -> Result<Option<T>, D::Error> {
    T::deserialize(de).map(Some)
}

impl RookWardrobe {
    pub(super) fn driver_dye(&self, top: bool) -> Option<String> {
        let id = if top { self.slots.get("outer").or_else(|| self.slots.get("top")) } else { self.slots.get("pants") }?;
        let channel = PIECES.get(id)?.channels.first()?;
        self.dyes.as_ref()?.get(id)?.get(channel).cloned()
    }

    pub fn is_valid(&self) -> bool {
        self.slots.iter().all(|(slot, id)| PIECES.get(id).is_some_and(|piece| {
            &piece.slot == slot
                && piece.preset_top.as_ref().is_none_or(|top| self.slots.get("top").is_none_or(|worn| worn == top))
                && piece.requires.iter().all(|(required, options)|
                    self.slots.get(required).is_some_and(|worn| options.contains(worn)))
        })) && self.dyes.as_ref().is_none_or(|dyes| dyes.iter().all(|(id, colors)|
            PIECES.get(id).is_some_and(|piece| colors.iter().all(|(channel, color)|
                piece.channels.contains(channel) && hex_color(color)))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_catalog_item_and_dye_channel_survives_its_required_layers() {
        fn add_with_prerequisites(id: &str, slots: &mut BTreeMap<String, String>) {
            let piece = &PIECES[id];
            if slots.insert(piece.slot.clone(), id.to_owned()).is_some() { return; }
            for (slot, options) in &piece.requires {
                let parent = &options[0];
                assert_eq!(&PIECES[parent].slot, slot);
                add_with_prerequisites(parent, slots);
            }
        }
        for (id, piece) in PIECES.iter() {
            let mut slots = BTreeMap::new();
            add_with_prerequisites(id, &mut slots);
            let colors = piece.channels.iter().map(|channel| (channel.clone(), "#a9b8c7".to_owned())).collect();
            let wardrobe = RookWardrobe { slots, dyes: Some([(id.clone(), colors)].into_iter().collect()) };
            assert!(wardrobe.is_valid(), "{id}");
            let json = serde_json::to_value(&wardrobe).unwrap();
            assert_eq!(serde_json::from_value::<RookWardrobe>(json).unwrap(), wardrobe);
        }
    }
}
