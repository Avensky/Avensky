import { GameButton } from "../components/GameButton";
import { useMenuPressOwner } from "../components/menus/useMenuPressOwner";
import { usePreferencesStore } from "../store/preferences/preferencesStore";

/** A presentation preference shared by the world and private garage. */
export function DrivingHintDismiss() {
  const pressOwner = useMenuPressOwner(".driving-hints-clear");
  return <GameButton {...pressOwner} variant="custom" pressFeedback
    className="driving-hints-clear" aria-label="Clear driving hints"
    title="Clear driving hints. Restore them in Controls."
    onPress={() => usePreferencesStore.getState().update({ drivingHints: false })}>
    Clear
  </GameButton>;
}
