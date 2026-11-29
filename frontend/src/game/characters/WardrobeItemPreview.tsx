import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { characterAppearance, type CharacterChoice } from "./characterCatalog";
import { clothingColorKey } from "./clothingPieces";

export type PreviewSlot = "hairstyle" | "prop";

// An item can be inspected over a clothing trial. Only its own fields may enter the save.
export function applyWardrobeItem(base: CharacterChoice, source: CharacterChoice, slot: PreviewSlot): CharacterChoice {
  const appearance = characterAppearance(base);
  const item = characterAppearance(source);
  if (slot === "hairstyle") {
    return { ...base, appearance: { ...appearance, hair: item.hair, hair_groom: item.hair_groom } };
  }
  const key = clothingColorKey(source, "bag");
  const colors = { ...appearance.item_colors };
  if (item.item_colors?.[key]) colors[key] = item.item_colors[key];
  else delete colors[key];
  return { ...base, prop: source.prop, appearance: { ...appearance,
    item_colors: Object.keys(colors).length ? colors : undefined } };
}

export function WardrobeBackArrow({ parent, onBack, body }: { parent: string; onBack: () => void; body?: boolean }) {
  return <GameButton variant="custom" className="wardrobe-body-back" data-body-back={body || undefined}
    data-wardrobe-back data-controller-row aria-label={"Back to " + parent} onPress={onBack}><MenuIcon name="back" /></GameButton>;
}

export type ItemActions = { onEquip?: () => void; onDiscard: () => void };
export function ItemPreviewActions({ onEquip, onDiscard }: ItemActions) {
  return <div className="dressing-preview-actions wardrobe-item-actions" data-controller-row>
    <button type="button" className="menu-control" data-equip-item disabled={!onEquip} onClick={onEquip}>Equip item</button>
    <button type="button" className="menu-control" data-discard-item-preview onClick={onDiscard}>Discard preview</button>
  </div>;
}
