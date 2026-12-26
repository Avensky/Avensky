import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";

export function WardrobeBackArrow({ parent, onBack, body }: { parent: string; onBack: () => void; body?: boolean }) {
  return <GameButton variant="custom" className="wardrobe-body-back" data-body-back={body || undefined}
    data-wardrobe-back data-controller-row aria-label={"Back to " + parent} onPress={onBack}><MenuIcon name="back" /></GameButton>;
}

export type ItemActions = { label?: string; hint?: string; onEquip?: () => void; onDiscard: () => void };
export function ItemPreviewActions({ label, hint, onEquip, onDiscard }: ItemActions) {
  return <div className="dressing-preview-actions wardrobe-item-actions" data-controller-row>
    <button type="button" className="menu-control" data-equip-item disabled={!onEquip} onClick={onEquip}>{label ?? "Equip"}</button>
    <button type="button" className="menu-control" data-discard-item-preview onClick={onDiscard}>Discard</button>
    {hint && <small role="status">{hint}</small>}
  </div>;
}
