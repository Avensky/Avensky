import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import "./appearanceHeading.css";

/** The same appearance section header in creation and the live wardrobe. */
export function AppearanceHeading({ title, parent, onBack, busy = false, creator = false, hairBack = false, section = "body", backClass }: {
  backClass?: string; section?: "apparel" | "body" | "root"; title: string; parent?: string; onBack?: () => void; busy?: boolean; creator?: boolean; hairBack?: boolean;
}) {
  return <header className="appearance-heading" data-controller-row>
    {onBack && <GameButton variant="custom" className={backClass ? "appearance-back " + backClass : "appearance-back"}
      data-creator-option={creator ? "appearance-back" : undefined}
      data-creator-hair-back={hairBack || undefined}
      data-body-back={(!creator && section === "body") || undefined} data-wardrobe-back={!creator || undefined}
      disabled={busy} aria-label={`Back to ${parent ?? "appearance"}`} onPress={onBack}>
      <MenuIcon name="back" />
    </GameButton>}
    {creator ? <h1 className="creator-panel-title">{title}</h1>
      : <h2 data-body-title={section === "body" || undefined} data-apparel-title={section === "apparel" || undefined}
          className={section === "apparel" ? "apparel-page-title" : undefined} tabIndex={-1}>{title}</h2>}
  </header>;
}
