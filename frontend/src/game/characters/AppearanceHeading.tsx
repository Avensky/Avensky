import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import "./appearanceHeading.css";

/** The same appearance section header in creation and the live wardrobe. */
export function AppearanceHeading({ title, parent, onBack, busy = false, creator = false, hairBack = false }: {
  title: string; parent?: string; onBack?: () => void; busy?: boolean; creator?: boolean; hairBack?: boolean;
}) {
  return <header className="appearance-heading" data-controller-row>
    {onBack && <GameButton variant="custom" className="appearance-back"
      data-creator-option={creator ? "appearance-back" : undefined}
      data-creator-hair-back={hairBack || undefined}
      data-body-back={!creator || undefined} data-wardrobe-back={!creator || undefined}
      disabled={busy} aria-label={`Back to ${parent ?? "appearance"}`} onPress={onBack}>
      <MenuIcon name="back" />
    </GameButton>}
    {creator ? <h1 className="creator-panel-title">{title}</h1>
      : <h2 data-body-title tabIndex={-1}>{title}</h2>}
  </header>;
}
